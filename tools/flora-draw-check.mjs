// Draws the watercolour vegetation for real through the engine's MeshRenderer (geometry + instance buffer
// upload, bind groups, instanced indexed draws) on Dawn's validating null backend: the shadow cascades and
// a main colour pass. Catches draw-time validation errors (buffer sizes, strides, index formats, layouts).
import { createRequire } from 'node:module';
const req = createRequire( ( process.env.WEBGPU_NODE_DIR || '/tmp/wg' ) + '/' );
const { create, globals } = req( 'webgpu' );
Object.assign( globalThis, globals );
Object.defineProperty( globalThis, 'navigator', { value: { gpu: create( [ 'backend=null' ] ) }, configurable: true } );
const problems = [];
const origErr = console.error;
console.error = ( ...a ) => { problems.push( a.join( ' ' ).slice( 0, 400 ) ); origErr( ...a ); };
const E = await import( '../src/isle/engine/webgpu.js' );
const X = await import( '../src/isle/engine/index.js' );
await E.GPU.init( { headless: true } );
const { IslandFlora } = await import( '../src/isle/vegetation/IslandFlora.js' );
const { GrassCover } = await import( '../src/isle/vegetation/GrassCover.js' );
const scene = new X.Scene();
const data = { seed: 7, offsetX: 0, offsetZ: 0, origin: - 1024, texel: 2, res: 1024, descriptorAt: () => null, worldHeightAt: () => - 10, heightAt: () => - 10 };
const flora = new IslandFlora( { scene, data, terrainGPU: null, quality: 'balanced' } );
const grass = new GrassCover( { scene, data, terrainGPU: null, quality: 'balanced' } );
// plant a ring of every mesh by hand
let planted = 0;
const layers = [ ...Object.values( flora.layers ), grass.nearLayer, grass.farLayer ];
layers.forEach( ( l, k ) => {

	const p = l.mesh.drawParams, d = ( p[ 0 ] + Math.min( p[ 1 ], p[ 0 ] + 30 ) ) / 2 + 2;
	for ( let i = 0; i < 5; i ++ ) {

		const a = k * 0.7 + i * 1.3;
		l.data.set( [ Math.cos( a ) * d, 0, Math.sin( a ) * d, 1, 0, Math.sin( a / 2 ), 0, Math.cos( a / 2 ), 0.9, 1, 0.8, 1 ], i * 12 );

	}
	l.n = 5;
	l.geometry.instanceCount = 5;
	l.mesh.visible = true;
	l.buffer.needsUpdate = true;
	planted += 5;

} );
const cam = new X.PerspectiveCamera( 60, 16 / 9, 0.1, 5000 );
cam.position.set( 0, 2, 0 );
cam.updateMatrixWorld();
flora.kit.update( 0.016, cam, data );
const mr = new E.MeshRenderer();
const shadows = new E.SunShadows( { size: 512, splits: [ 10, 60, 400 ], lightMargin: 200, normalBias: [ 0.015, 0.06, 0.3 ], bias: 0.00002 } );
shadows.enabled = true;
shadows.layerMask = 0xffffffff;
const run = async ( label, fn ) => {

	E.GPU.device.pushErrorScope( 'validation' );
	let thrown = null;
	try { fn(); E.GPU.submit(); } catch ( e ) { thrown = e; }
	await new Promise( ( r ) => setTimeout( r, 150 ) );
	const err = await E.GPU.device.popErrorScope();
	if ( thrown ) problems.push( label + ': ' + ( thrown.stack || thrown.message ).split( '\n' ).slice( 0, 4 ).join( ' | ' ) );
	if ( err ) problems.push( label + ': ' + err.message.slice( 0, 500 ) );
	console.log( `${ label.padEnd( 26 ) } ${ thrown || err ? 'FAILED' : 'ok' }   draws ${ mr.stats.draws }, triangles ${ mr.stats.triangles }` );

};
for ( let f = 0; f < 2; f ++ ) await run( 'shadow cascades, frame ' + f, () => { E.GPU.beginFrame(); shadows.render( scene, mr, shadows.update( cam, new X.Vector3( 0.3, 0.8, 0.5 ).normalize() ) ); } );
if ( process.env.FLORA_MAIN !== '0' ) {

	const color = E.GPU.device.createTexture( { size: [ 256, 144 ], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT } );
	const depth = E.GPU.device.createTexture( { size: [ 256, 144 ], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT } );
	for ( let f = 0; f < 2; f ++ ) await run( 'main colour pass, frame ' + f, () => {

		E.GPU.beginFrame();
		E.setFrameCamera( cam, 256, 144 );
		mr.render( scene, { label: 'main', kind: 'main', camera: cam, colorViews: [ color.createView() ], colorFormats: [ 'rgba16float' ], depthView: depth.createView(), depthFormat: 'depth32float', clearDepth: 0, clearColor: [ 0, 0, 0, 1 ], depthCompare: 'greater', layerMask: 0xffffffff } );

	} );

}
console.log( `${ planted } plants in ${ layers.length } meshes; ` + ( problems.length ? problems.length + ' problem(s):\n' + problems.join( '\n' ) : 'no validation errors' ) );
process.exit( problems.length ? 1 : 0 );
