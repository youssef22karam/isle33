import { GPU } from '../gpu/GPU.js';
import { RenderTarget } from '../gpu/Texture.js';
import { Material } from './Material.js';
import { FullscreenPass } from './FullscreenPass.js';
import { Mesh } from '../scene/Mesh.js';
import { Scene } from '../scene/Scene.js';
import { Frustum, Matrix4, Sphere, Vector3 } from '../math/index.js';

const _local = new Vector3();
const _sphere = new Sphere();
const _frustum = new Frustum();
const _vp = new Matrix4();
const _inv = new Matrix4();

export const LAYERS = {
	OPAQUE: 0,
	WATER: 1,
	TRANSPARENT: 2,
	REFLECT_ONLY: 3,
};

export const SCENE_FORMATS = [ 'rgba16float' ];
export const DEPTH_FORMAT = 'depth32float';

// Scene renderer:
//   1. opaque layer -> sceneRT (HDR color, reversed-Z float depth), then the background (sky)
//   2. the opaque frame for the water's refraction / absorption: colour blitted to HALF resolution,
//      depth copied at full resolution (opaqueCopy below is the facade the water binds)
//   3. hull masks (closed volumes the sea is not drawn inside)
//   4. water + transparent layers -> sceneRT on top.
export class SceneRenderer {

	constructor( meshRenderer, scene, camera ) {

		this.meshRenderer = meshRenderer;
		this.scene = scene;
		this.camera = camera;
		this.scale = 1;
		this.width = 1;
		this.height = 1;
		// HDR scene format: rg11b10ufloat where the device can render into it — half the memory traffic
		// of rgba16float, and nothing downstream reads the scene target's alpha (the present pass and
		// the water sample .rgb only, and no blend state uses destination alpha). rgba16float where the
		// 'rg11b10ufloat-renderable' feature is absent. Decided here, before anything builds a pipeline
		// against SCENE_FORMATS (the sky's background pass is lazy; the marine reads it after this).
		const sceneFormat = ( GPU.features && GPU.features.has( 'rg11b10ufloat-renderable' ) ) ? 'rg11b10ufloat' : 'rgba16float';
		SCENE_FORMATS[ 0 ] = sceneFormat;
		this.sceneRT = new RenderTarget( 1, 1, { colors: [ { format: sceneFormat, name: 'color' } ], depth: DEPTH_FORMAT, label: 'scene' } );
		this.velocityTexture = null;
		this.waterMaskTexture = null;
		// The water's refraction source, split in two: the opaque COLOUR at half resolution (filled by a
		// blit in render()) and the opaque DEPTH at full resolution (a plain copy — the water's depth
		// differences drive absorption, so it keeps its precision). opaqueCopy stays as the facade the
		// water bindings read: { texture, depthTexture }.
		this.opaqueColor = new RenderTarget( 1, 1, { colors: [ sceneFormat ], label: 'opaqueColor' } );
		this.opaqueDepth = new RenderTarget( 1, 1, { colors: [], depth: DEPTH_FORMAT, label: 'opaqueDepth' } );
		this.opaqueCopy = { texture: this.opaqueColor.texture, depthTexture: this.opaqueDepth.depthTexture };
		this._colorCopyPass = null;
		// the opaque depth again as half float (reversed-Z keeps its relative precision): optional
		this.opaqueDepthHalf = new RenderTarget( 1, 1, { colors: [ 'r16float' ], label: 'opaqueDepthHalf' } );
		this._depthHalfPass = null;
		// false: the half-float depth copy is not made (a full-screen pass saved when nothing reads it)
		this.depthHalf = true;
		this.hullMaskRT = new RenderTarget( 1, 1, { colors: [ 'r16float' ], depth: DEPTH_FORMAT, label: 'hullMask' } );
		this.hullMaskScene = new Scene();
		this.hullMaskMaterial = new Material( { name: 'hullMask', lit: false, side: 'double', surface: 's.albedo = vec3f( length( in.P - frame.cameraPos ), 0.0, 0.0 ); s.emissive = vec3f( 0.0 );' } );
		this.hullMasks = [];
		this.hullMaskActive = { value: 0 };
		// background: an object with draw( renderPassEncoder ) using SCENE_FORMATS + DEPTH_FORMAT,
		// depth compare 'equal' at depth 0 (see Sky)
		this.background = null;
		this.clearColor = [ 0, 0, 0, 1 ];
		// drawn FIRST inside the opaque pass (before scene meshes): writes depth early so hardware
		// early-Z rejects hidden seabed fragments before their shader runs
		this.onOpaqueEarly = null;
		// drawn inside the opaque pass after scene opaques and before the sky background (e.g. additive glints)
		this.onOpaquePass = null;
		this.onBeforeWater = null;
		this.onAfterOpaque = null;

	}

	setSize( w, h ) {

		this.width = w;
		this.height = h;
		this.sceneRT.setSize( w, h );
		this.opaqueColor.setSize( Math.max( 1, Math.ceil( w / 2 ) ), Math.max( 1, Math.ceil( h / 2 ) ) );
		this.opaqueDepth.setSize( w, h );
		this.opaqueDepthHalf.setSize( w, h );
		this.hullMaskRT.setSize( w, h );

	}

	// register a closed volume that follows `object`
	addHullMask( geometry, object ) {

		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		const mesh = new Mesh( geometry, this.hullMaskMaterial );
		mesh.matrixAutoUpdate = false;
		mesh.frustumCulled = false;
		this.hullMaskScene.add( mesh );
		this.hullMasks.push( { mesh, object, box: geometry.boundingBox.clone().expandByScalar( 0.05 ), sphere: geometry.boundingSphere } );
		return mesh;

	}

	_renderHullMasks( camera ) {

		let active = 0;
		_frustum.setFromProjectionMatrix( _vp.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse ) );
		for ( const h of this.hullMasks ) {

			h.object.updateWorldMatrix( true, false );
			h.mesh.matrix.copy( h.object.matrixWorld );
			h.mesh.matrixWorld.copy( h.object.matrixWorld );
			_local.setFromMatrixPosition( camera.matrixWorld ).applyMatrix4( _inv.copy( h.object.matrixWorld ).invert() );
			const on = ! h.box.containsPoint( _local ) && _frustum.intersectsSphere( _sphere.copy( h.sphere ).applyMatrix4( h.object.matrixWorld ) );
			h.mesh.visible = on;
			if ( on ) active ++;

		}

		this.hullMaskActive.value = active > 0 ? 1 : 0;
		if ( ! active ) return;
		const rt = this.hullMaskRT;
		this.meshRenderer.render( this.hullMaskScene, {
			label: 'hull mask', kind: 'color', camera, colorViews: [ rt.texture.view() ], colorFormats: rt.formats,
			clearColors: [ [ 0, 0, 0, 0 ] ], depthView: rt.depthTexture.view(), depthFormat: DEPTH_FORMAT, clearDepth: 0, cull: false,
		} );

	}

	render() {

		const { scene, camera, meshRenderer: mr } = this;
		const rt = this.sceneRT;
		const views = rt.textures.map( ( t ) => t.view() );
		const common = { camera, colorViews: views, colorFormats: rt.formats, depthView: rt.depthTexture.view(), depthFormat: DEPTH_FORMAT, kind: 'main' };

		// 1. opaques + background
		mr.render( scene, {
			...common, label: 'opaque', layerMask: 1 << LAYERS.OPAQUE,
			clearColors: [ this.clearColor ], clearDepth: 0,
			before: this.onOpaqueEarly ? ( rp ) => this.onOpaqueEarly( rp ) : null,
			after: ( this.onOpaquePass || this.background ) ? ( rp ) => {
				if ( this.onOpaquePass ) this.onOpaquePass( rp );
				if ( this.background ) this.background.draw( rp );
			} : null,
		} );

		if ( this.onAfterOpaque ) this.onAfterOpaque( rt );

		// 2. copies for refraction: depth at full resolution (a plain copy — a copy cannot change size),
		// colour as a half-resolution blit (the water samples it in normalised UV, so the smaller
		// texture needs no shader change and a quarter of the copy's memory traffic)
		const enc = GPU.getEncoder();
		const size = { width: rt.width, height: rt.height };
		enc.copyTextureToTexture( { texture: rt.depthTexture.getGPU() }, { texture: this.opaqueDepth.depthTexture.getGPU() }, size );
		if ( ! this._colorCopyPass ) this._colorCopyPass = new FullscreenPass( {
			label: 'opaque color half', colorFormats: rt.formats,
			bindings: { srcColor: { texture: () => this.sceneRT.texture } },
			code: 'fn fragment( in: FSIn ) -> vec4f { return textureSampleLevel( srcColor, smpLinearClamp, in.uv, 0.0 ); }',
		} );
		this._colorCopyPass.render( { colorViews: [ this.opaqueColor.texture ], clear: [ 0, 0, 0, 0 ] } );
		if ( this.depthHalf && ! this._depthHalfPass ) this._depthHalfPass = new FullscreenPass( {
			label: 'opaque depth half', colorFormats: [ 'r16float' ],
			bindings: { srcDepth: { texture: () => this.opaqueCopy.depthTexture } },
			code: 'fn fragment( in: FSIn ) -> vec4f { return vec4f( textureLoad( srcDepth, vec2i( in.pos.xy ), 0 ), 0.0, 0.0, 1.0 ); }',
		} );
		if ( this.depthHalf ) this._depthHalfPass.render( { colorViews: [ this.opaqueDepthHalf.texture ], clear: [ 0, 0, 0, 0 ] } );

		// 3. hull interiors
		if ( this.hullMasks.length > 0 ) this._renderHullMasks( camera );
		if ( this.onBeforeWater ) this.onBeforeWater();

		// 4. water + transparents
		mr.render( scene, { ...common, label: 'water + transparent', late: true, layerMask: ( 1 << LAYERS.WATER ) | ( 1 << LAYERS.TRANSPARENT ) } );

	}

}
