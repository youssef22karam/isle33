// Compiles the watercolour vegetation's pipelines exactly as the game does (engine MeshRenderer ->
// buildMeshShader -> composeShader), on Dawn's validating null backend under Node — no GPU, no browser.
// Every WGSL error, vertex-layout mismatch or bind-group problem shows up here.
//
//   npm i --prefix /tmp/wg webgpu     (once; any directory, pass it as WEBGPU_NODE_DIR)
//   node tools/flora-gpu-check.mjs
import { createRequire } from 'node:module';
const req = createRequire( ( process.env.WEBGPU_NODE_DIR || '/tmp/wg' ) + '/' );
const { create, globals } = req( 'webgpu' );
Object.assign( globalThis, globals );
Object.defineProperty( globalThis, 'navigator', { value: { gpu: create( [ 'backend=null' ] ) }, configurable: true } );
const errors = [];
const origErr = console.error;
console.error = ( ...a ) => { errors.push( a.join( ' ' ) ); origErr( ...a ); };

const E = await import( '../src/isle/engine/webgpu.js' );
await E.GPU.init( { headless: true } );
new E.SunShadows( { size: 512, splits: [ 10, 60, 400 ], lightMargin: 200, normalBias: [ 0.015, 0.06, 0.3 ], bias: 0.00002 } );
const { IslandFlora } = await import( '../src/isle/vegetation/IslandFlora.js' );
const { GrassCover } = await import( '../src/isle/vegetation/GrassCover.js' );

const sunMod = new E.ShaderModule( { name: 'stubSunModulation', deps: [ E.commonModule ], code: 'fn materialSunModulation( P: vec3f, N: vec3f ) -> vec3f { return vec3f( 1.0 ); }' } );
const scene = { children: [], add( m ) { this.children.push( m ); } };
const data = { seed: 1234, offsetX: 0, offsetZ: 0, origin: - 1024, texel: 2, res: 1024, descriptorAt: () => null, worldHeightAt: () => - 10, heightAt: () => - 10 };
const terrainGPU = { sunModulationModule: sunMod };
const flora = new IslandFlora( { scene, data, terrainGPU, quality: 'high' } );
const grass = new GrassCover( { scene, data, terrainGPU, quality: 'high' } );
// FLORA_SELFTEST=1 breaks the shader on purpose: the check must then fail
if ( process.env.FLORA_SELFTEST ) flora.kit.material.output += '\n\tlet wcBroken: vec3f = 1.0;\n';
console.log( `meshes: ${ scene.children.length }, materials: ${ new Set( scene.children.map( ( m ) => m.material.id ) ).size }` );

const mr = new E.MeshRenderer();
const passes = [
	{ kind: 'main', colorFormats: [ 'rgba16float' ], depthFormat: 'depth32float', depthCompare: 'greater', passKey: 'main' },
	{ kind: 'main', colorFormats: [ 'rgba16float' ], depthFormat: 'depth32float', depthCompare: 'greater', passKey: 'refraction', defines: { REFRACTION_CLIP: 1, REFRACTION_CLIP_MARGIN: 0.5 } },
	{ kind: 'color', colorFormats: [ 'rgba16float' ], depthFormat: 'depth32float', depthCompare: 'greater', passKey: 'color' },
	{ kind: 'depth', depthFormat: 'depth32float', depthCompare: 'less', passKey: 'shadow', depthBias: 2, depthBiasSlopeScale: 2 },
];
const keys = new Set();
for ( const mesh of [ flora.layers.palmNear0.mesh, flora.layers.blFar.mesh, flora.layers.boulder0.mesh, grass.nearLayer.mesh, grass.farLayer.mesh ] ) {

	const vl = mr._layout( mesh, mesh.geometry, mesh.material );
	keys.add( vl.key );
	for ( const pass of passes ) {

		E.GPU.device.pushErrorScope( 'validation' );
		const p = mr._createPipeline( mesh.material, vl, pass, mesh.name + '|' + pass.passKey );
		await new Promise( ( r ) => setTimeout( r, 60 ) );
		const err = await E.GPU.device.popErrorScope();
		if ( err ) errors.push( `${ mesh.name } / ${ pass.passKey }: ${ err.message }` );
		const h = p.handle;
		console.log( `${ mesh.name.padEnd( 18 ) } ${ pass.passKey.padEnd( 11 ) } ${ err ? 'FAILED' : h && h.failed ? 'FAILED (async)' : 'ok' }` );
		if ( err ) console.log( err.message.split( '\n' ).slice( 0, 14 ).join( '\n' ) );

	}

}
console.log( `vertex layouts in use: ${ keys.size } (one layout + one material = one pipeline per pass)` );
await new Promise( ( r ) => setTimeout( r, 300 ) );
console.log( errors.length ? `\n${ errors.length } problem(s)` : '\nall pipelines valid' );
process.exit( errors.length ? 1 : 0 );
