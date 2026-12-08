// WatercolorMaterial.js — the one material every land plant and every grass tuft is painted with.
//
// Light on the GPU by construction:
//   - no textures, no alpha test, no discard: opaque triangles only. The main pass keeps early depth
//     rejection, and the shadow pass runs without a fragment stage at all.
//   - one material = one pipeline per pass for the whole of the island's vegetation.
//   - the wind is three sines per vertex (no noise lookups), the wash of the pigment one more.
//   - sun shadows use the 5-tap filter in every cascade (never the 21-load contact-hardening search).
//
// The look is a gouache / watercolour illustration rather than a photograph:
//   - light falls in flat washes: shade, light and a warm highlight, split by a soft edge whose position
//     wanders like a brush stroke (a slow wobble in world space);
//   - pigment pools where a wash dried: a slightly darker line follows the edge of the light;
//   - shadows are painted cooler and the lights warmer (the classic warm light / cool shade of plein-air
//     painting), on top of the real sky and sun colours of the hour, so dusk, storm and moonlight carry over;
//   - thin leaves glow from behind;
//   - each plant carries a slow drift of its hue from one vertex to the next (a wash never dries evenly).
//
// It is lit by the scene's own light (sun colour, cloud / hill shadow, cascaded sun shadows, sky
// irradiance, ground bounce, the underwater hooks), so the plants sit in the same light as the terrain,
// the boat and the water.
//
// Instances are 12 floats: aPosScale ( root xyz, scaleY ), aQuat, aColorScale ( tint rgb, scaleXZ ).
// Each mesh draws a distance band of its instances, given by mesh.drawParams:
//   [ lodIn, lodOut, outBand, inBand ]  (metres from the eye on the ground plane)
//   the band starts at lodIn (0 = at the eye) and ends at lodOut; with a band width of 0 the hand-over to
//   the neighbouring level of detail is a cut, staggered from plant to plant (no ring to be seen); with a
//   width the plants grow in / shrink away over that many metres (grass, the outer rim of the forest).
import {
	Vector2, Vector3, InstancedBufferGeometry, Float32BufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute,
} from '../engine/index.js';
import { ShaderModule, UniformBlock, Material, commonModule } from '../engine/webgpu.js';
import { G } from '../core/Globals.js';

const TAU = Math.PI * 2;

const WC_WGSL = /* wgsl */`
fn wcQuatRotate( q: vec4f, v: vec3f ) -> vec3f {
	let t = 2.0 * cross( q.xyz, v );
	return v + q.w * t + cross( q.xyz, t );
}
`;

const WC_VERTEX = /* wgsl */`
	let wcRoot = v.aPosScale.xyz;
	let wcScale = vec3f( v.aColorScale.w, v.aPosScale.w, v.aColorScale.w );
	// one number per plant, the same in every level of detail (they share the instance record)
	let wcRnd = fract( dot( v.aQuat, vec4f( 17.13, 31.71, 47.37, 61.93 ) ) + v.aColorScale.g * 91.17 + v.aColorScale.r * 53.9 );
	let wcDist = distance( wcParams.camPos.xz, wcRoot.xz ) * ( 0.955 + 0.09 * wcRnd );
	// this mesh's distance band (see the header)
	var wcGrow = 1.0;
	if ( draw.params.y > 0.0 ) {
		let k = clamp( ( wcDist - draw.params.y ) / max( draw.params2.x, 0.001 ), 0.0, 1.0 );
		wcGrow = k * k * ( 3.0 - 2.0 * k );
	}
	if ( draw.params.z > 0.0 ) {
		let k = clamp( ( draw.params.z - wcDist ) / max( draw.params.w, 0.001 ), 0.0, 1.0 );
		wcGrow *= k * k * ( 3.0 - 2.0 * k );
	}
	if ( wcGrow <= 0.002 ) {
		// outside the band: the whole plant collapses to a point under the ground (no pixels, no shadow)
		v.useWorld = true;
		v.worldPos = vec3f( wcRoot.x, -9999.0, wcRoot.z );
		v.worldNormal = vec3f( 0.0, 1.0, 0.0 );
		o.vAlb = vec3f( 0.0 );
		o.vMix = vec4f( 0.0 );
		return;
	}
	var wcP = wcRoot + wcQuatRotate( v.aQuat, v.position * wcScale * wcGrow );
	let wcN = normalize( wcQuatRotate( v.aQuat, v.normal / max( wcScale, vec3f( 0.0001 ) ) ) );
	// the trade wind: a gust front travelling downwind, a slow swing of each part against its neighbours
	let wcSway = v.aWc.x;
	if ( wcSway > 0.0001 ) {
		let wXZ = wcRoot.xz + wcParams.worldOffset;
		let wd = wcParams.windDir;
		let perp = vec2f( -wd.y, wd.x );
		let gust = 0.5 + 0.5 * sin( dot( wXZ, wd ) * 0.045 - wcParams.gustPhase + sin( dot( wXZ, perp ) * 0.021 ) * 1.7 );
		let phase = wcParams.time * ( 1.25 + wcParams.windAmt * 0.6 ) + dot( wXZ, vec2f( 0.18, 0.13 ) ) + v.aWc.w * 6.2831853;
		let amp = ( 0.22 + wcParams.windAmt ) * wcSway * wcScale.y * wcGrow;
		let push = ( wd * ( 0.3 + gust * 0.85 + sin( phase ) * 0.3 ) + perp * ( cos( phase * 0.83 ) * 0.22 ) ) * amp;
		wcP = vec3f( wcP.x + push.x, wcP.y - length( push ) * 0.22, wcP.z + push.y );
	}
	// the pigment never dries evenly: one slow wave of warm / cool across the plant, its own on every plant
	let wcWash = sin( dot( v.position, vec3f( 1.31, 0.87, 1.73 ) ) * 0.85 + wcRnd * 6.2831853 );
	let wcLeafCode = v.aWc.y;
	let wcTwoSided = step( 1.5, wcLeafCode );
	v.useWorld = true;
	v.worldPos = wcP;
	v.worldNormal = wcN;
	o.vAlb = v.color.rgb * v.aColorScale.rgb * vec3f( 1.0 + 0.07 * wcWash, 1.0 + 0.02 * wcWash, 1.0 - 0.09 * wcWash );
	o.vMix = vec4f( wcLeafCode - 2.0 * wcTwoSided, v.aWc.z, wcTwoSided, wcWash );
`;

// Runs after the (skipped) standard lighting: the plant is shaded here, in washes.
const WC_OUTPUT = /* wgsl */`
#if !PASS_DEPTH
	let wcLeaf = in.vs.vMix.x;
	let wcAo = in.vs.vMix.y;
	// a volume (crown lobe, trunk, grass clump) keeps its painted normal on both faces; a two-sided blade
	// (frond) shows its underside as a face of its own
	let wcN0 = normalize( in.vs.normal );
	let wcN = select( wcN0, in.N, in.vs.vMix.z > 0.5 );
	let wcL = frame.sunDir;
	let wcBase = in.vs.vAlb;
	// the scene's light hooks take their screen derivatives from here
	lightDPdx = dpdx( in.P );
	lightDPdy = dpdy( in.P );
	// the edge of the light wanders like a brush stroke
	let wcWob = sin( in.P.x * 1.9 + sin( in.P.z * 1.3 + in.P.y * 0.7 ) * 1.6 ) * sin( in.P.y * 2.3 + in.P.z * 1.1 );
	let wcNdl = dot( wcN, wcL ) + wcWob * 0.07;
	var wcSun = frame.sunColor * hookDirectModulation( in.P, wcN );
#if MATERIAL_SUN_MODULATION
	wcSun *= materialSunModulation( in.P, wcN );
#endif
	var wcShadow = 1.0;
	if ( ( wcNdl > -0.2 || wcLeaf > 0.05 ) && any( wcSun > vec3f( 0.0 ) ) ) {
		// Leaf masses are sampled a step toward the sun: a lobe is shaded by its form (the washes below) and
		// by whatever stands between it and the sun, never by its own coarse facets.
		let wcPs = in.P + wcL * ( 0.06 + wcLeaf * wcParams.selfBias );
#if REFRACTION_CLIP
		wcShadow = sunShadowHard( hookShadowPosition( wcPs, wcN, in.pixel ) );
#else
		wcShadow = sunShadowPCF( hookShadowPosition( wcPs, wcN, in.pixel ), wcN, in.pixel );
#endif
	}
	// three washes: shade, light, highlight
	let wcK1 = smoothstep( 0.03, 0.15, wcNdl );
	let wcK2 = smoothstep( 0.56, 0.72, wcNdl );
	let wcLit = wcK1 * wcShadow;
	let wcHi = wcK2 * wcShadow;
	// cool, deeper shade (leaves more than bark and stone, which the sky already cools); warm, paler light
	let wcShadeAlb = wcBase * mix( vec3f( 0.92, 0.96, 1.0 ), vec3f( 0.76, 0.9, 1.08 ), sat( wcLeaf * 2.5 ) );
	let wcLightAlb = mix( wcBase, wcBase * vec3f( 1.3, 1.16, 0.72 ) + vec3f( 0.012, 0.012, 0.0 ), wcHi );
	let wcNa = normalize( wcN + vec3f( 0.0, 0.7, 0.0 ) );
	let wcAmb = ( hookEnvDiffuse( wcNa ) * mix( 0.5, 1.0, wcAo ) + hookBounce( in.P, wcN ) ) * hookAmbientModulation( in.P, wcN );
	let wcDirect = wcSun * INV_PI;
	var wcCol = wcShadeAlb * wcAmb;
	wcCol += wcLightAlb * wcDirect * ( wcLit * 0.66 + wcHi * 0.3 ) * mix( 0.82, 1.0, wcAo );
	// the sun through the leaf: the unlit side of thin foliage glows yellow-green
	wcCol += wcBase * vec3f( 1.25, 1.18, 0.5 ) * wcDirect * ( wcLeaf * ( 1.0 - wcK1 ) * wcShadow * 0.3 );
	// pooled pigment: a darker line where the wash of light ends
	wcCol *= 1.0 - 0.13 * ( 1.0 - abs( 2.0 * wcK1 - 1.0 ) ) * wcShadow;
	( *r ).color = vec4f( wcCol, 1.0 );
#endif
`;

let _kit = null;

// The shared uniform block, shader module and material (one per terrain: the island is built once).
export function getWatercolorKit( terrainGPU ) {

	if ( _kit && _kit.terrainGPU === terrainGPU ) return _kit;

	const params = new UniformBlock( 'WatercolorParams', {
		camPos: [ 'vec3f', new Vector3() ],
		time: [ 'f32', 0 ],
		windDir: [ 'vec2f', new Vector2( 1, 0 ) ],
		worldOffset: [ 'vec2f', new Vector2() ],
		windAmt: [ 'f32', 0.4 ],
		gustPhase: [ 'f32', 0 ],
		selfBias: [ 'f32', 1.5 ],
		pad0: [ 'f32', 0 ],
	}, { label: 'watercolor' } );

	const module = new ShaderModule( {
		name: 'watercolorShared',
		deps: [ commonModule ],
		uniforms: params,
		uniformName: 'wcParams',
		code: WC_WGSL,
	} );

	const modules = [ module ];
	const sunMod = terrainGPU && terrainGPU.sunModulationModule;
	if ( sunMod ) modules.push( sunMod );

	const material = new Material( {
		name: 'WatercolorFlora',
		side: 'double',
		lit: false,
		vertexColors: true,
		modules,
		attributes: {
			aWc: 'vec4f',
			aPosScale: 'vec4f',
			aQuat: 'vec4f',
			aColorScale: 'vec4f',
		},
		varyings: {
			vAlb: 'vec3f',
			vMix: 'vec4f',
		},
		vertex: WC_VERTEX,
		output: WC_OUTPUT,
	} );
	if ( sunMod ) material.defines.MATERIAL_SUN_MODULATION = 1;

	let gust = 0, lastTime = NaN;

	_kit = {
		terrainGPU, params, module, material,
		// once per frame per caller (the flora and the grass both call it; the gust front advances once)
		update( dt, camera, data ) {

			const U = params.fields;
			U.camPos.value.copy( camera.position );
			U.worldOffset.value.set( data.offsetX, data.offsetZ );
			const now = G.time.value;
			if ( now === lastTime ) return;
			lastTime = now;
			const wd = G.windDir.value, ws = G.windSpeed.value;
			U.windDir.value.copy( wd );
			U.windAmt.value = Math.min( 1.4, ws / 12 );
			U.time.value = now;
			gust = ( gust + 0.045 * ( 0.7 * ws + 1.5 ) * Math.max( 0, dt ) ) % TAU;
			U.gustPhase.value = gust;

		},
	};
	return _kit;

}

// ---------------------------------------------------------------------------------- instancing
export const FLORA_RECORD = 12; // aPosScale (4), aQuat (4), aColorScale (4)

// One model (WatercolorGeometry.js) drawn `capacity` times from an interleaved instance buffer.
export function createInstancedFlora( model, capacity ) {

	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( model.pos, 3 ) );
	geometry.setAttribute( 'normal', new Float32BufferAttribute( model.nor, 3 ) );
	geometry.setAttribute( 'color', new Float32BufferAttribute( model.col, 3 ) );
	geometry.setAttribute( 'aWc', new Float32BufferAttribute( model.wc, 4 ) );
	geometry.setIndex( model.idx );
	const data = new Float32Array( capacity * FLORA_RECORD );
	const buffer = new InstancedInterleavedBuffer( data, FLORA_RECORD );
	geometry.setAttribute( 'aPosScale', new InterleavedBufferAttribute( buffer, 4, 0 ) );
	geometry.setAttribute( 'aQuat', new InterleavedBufferAttribute( buffer, 4, 4 ) );
	geometry.setAttribute( 'aColorScale', new InterleavedBufferAttribute( buffer, 4, 8 ) );
	geometry.instanceCount = 0;
	return { geometry, data, buffer, capacity, tris: model.tris };

}
