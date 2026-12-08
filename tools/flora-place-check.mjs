// Plants the real island (the game's own generator and scatter rules) under Node and reports what the
// watercolour vegetation would draw at a few stops: instances and triangles per band, and the busiest meshes.
//   node tools/flora-place-check.mjs [quality]
import { createRequire } from 'node:module';
const req = createRequire( ( process.env.WEBGPU_NODE_DIR || '/tmp/wg' ) + '/' );
const { create, globals } = req( 'webgpu' );
Object.assign( globalThis, globals );
Object.defineProperty( globalThis, 'navigator', { value: { gpu: create( [ 'backend=null' ] ) }, configurable: true } );
const E = await import( '../src/isle/engine/webgpu.js' );
await E.GPU.init( { headless: true } );
const { ArchipelagoData } = await import( '../src/isle/islands/ArchipelagoData.js' );
const Gen = await import( '../src/isle/islands/IslandGen.js' );
const { IslandFlora } = await import( '../src/isle/vegetation/IslandFlora.js' );
const { GrassCover } = await import( '../src/isle/vegetation/GrassCover.js' );
const quality = process.argv[ 2 ] || 'high';
const t0 = Date.now();
const data = new ArchipelagoData( 2048, 1024, Gen.WORLD_SEED );
const SETUP = process.env.FLORA_SETUP;
const home = Gen.islandDescriptor( 0, 0, Gen.WORLD_SEED );
await data.generateIslandAsync( home, () => {} );
const spawn = data.findSpawn( home );
const beachV = { x: home.cx + spawn.beach.x, z: home.cz + spawn.beach.z };
data.setOffset( Math.round( beachV.x ), Math.round( beachV.z + 45 ) );
data.refill();
console.log( `island generated in ${ ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 ) } s; beach at ${ beachV.x.toFixed( 0 ) }, ${ beachV.z.toFixed( 0 ) } (island centre ${ home.cx }, ${ home.cz }, half ${ home.half })` );

const scene = { add() {} };
const flora = new IslandFlora( { scene, data, terrainGPU: null, quality, spawnPos: { x: beachV.x - data.offsetX, z: beachV.z - data.offsetZ } } );
const grass = new GrassCover( { scene, data, terrainGPU: null, quality } );
const ident = { elements: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ] };

function drawn( layer, cam ) {

	// instances inside the mesh's distance band (what the vertex shader lets through)
	const p = layer.mesh.drawParams, d = layer.data;
	let n = 0;
	for ( let i = 0; i < layer.n; i ++ ) {

		const dist = Math.hypot( d[ i * 12 ] - cam.x, d[ i * 12 + 2 ] - cam.z );
		if ( dist >= p[ 0 ] && dist < p[ 1 ] ) n ++;
		for ( let j = 0; j < 12; j ++ ) if ( ! Number.isFinite( d[ i * 12 + j ] ) ) throw new Error( 'bad record in ' + layer.mesh.name );

	}
	return n;

}
const dirX = home.cx - beachV.x, dirZ = home.cz - beachV.z, dl = Math.hypot( dirX, dirZ );
for ( const [ label, along ] of [ [ 'on the beach', 0 ], [ '60 m inland', 60 ], [ '160 m inland', 160 ], [ 'island centre', dl ] ] ) {

	const vx = beachV.x + dirX / dl * along, vz = beachV.z + dirZ / dl * along;
	const cam = { x: vx - data.offsetX, y: 0, z: vz - data.offsetZ };
	cam.y = Math.max( 0, data.heightAt( cam.x, cam.z ) ) + 1.7;
	const camera = { position: cam, matrixWorld: ident };
	const t1 = Date.now();
	for ( let i = 0; i < 400 && ( i < 8 || flora.macroQueue.length || flora.microQueue.length || grass.queue.length ); i ++ ) {

		flora.update( 0.016, camera, false, 500 );
		grass.update( 0.016, camera, false, 500 );

	}
	const sum = { 'trees near': [ 0, 0 ], 'trees mid': [ 0, 0 ], 'trees far': [ 0, 0 ], 'understory near': [ 0, 0 ], 'understory far': [ 0, 0 ], props: [ 0, 0 ], grass: [ 0, 0 ] };
	const full = [], busy = [];
	let shadowTris = 0;
	for ( const k in flora.layers ) {

		const l = flora.layers[ k ], n = drawn( l, cam );
		const tree = /^(palm|tf|bl|ban|mg|cyp|snag)/.test( k );
		const band = tree ? ( /Near/.test( k ) ? 'trees near' : /Mid/.test( k ) ? 'trees mid' : 'trees far' ) : /Near/.test( k ) ? 'understory near' : /Far/.test( k ) ? 'understory far' : 'props';
		sum[ band ][ 0 ] += n;
		sum[ band ][ 1 ] += n * l.tris;
		if ( l.mesh.castShadow ) shadowTris += n * l.tris;
		if ( l.n >= l.capacity ) full.push( k );
		busy.push( [ k, n, n * l.tris ] );

	}
	for ( const l of [ grass.nearLayer, grass.farLayer ] ) {

		const n = drawn( l, cam );
		sum.grass[ 0 ] += n;
		sum.grass[ 1 ] += n * l.tris;
		if ( l.n >= l.capacity ) full.push( l.mesh.name );
		busy.push( [ l.mesh.name, n, n * l.tris ] );

	}
	let tris = 0;
	console.log( `\n== ${ label } (ground ${ ( cam.y - 1.7 ).toFixed( 1 ) } m) — streamed in ${ Date.now() - t1 } ms` );
	for ( const k in sum ) {

		tris += sum[ k ][ 1 ];
		console.log( `   ${ k.padEnd( 16 ) } ${ String( sum[ k ][ 0 ] ).padStart( 6 ) } plants ${ String( sum[ k ][ 1 ] ).padStart( 8 ) } tris` );

	}
	busy.sort( ( a, b ) => b[ 2 ] - a[ 2 ] );
	console.log( `   TOTAL ${ tris } triangles (${ shadowTris } of them also cast sun shadows); busiest: ${ busy.slice( 0, 4 ).map( ( b ) => `${ b[ 0 ] } ${ b[ 1 ] }x` ).join( ', ' ) }` );
	if ( full.length ) console.log( '   meshes at capacity: ' + full.join( ', ' ) );

}
process.exit( 0 );
