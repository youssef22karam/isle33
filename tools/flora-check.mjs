// Looks at the watercolour plants without a GPU: prints the triangle count of every model and paints a
// contact sheet of them with a small software rasteriser that mirrors the shading of
// src/isle/vegetation/WatercolorMaterial.js (three washes, wandering edge, pooled pigment, warm light /
// cool shade, back-lit leaves) plus flat shadows thrown on the ground.
//
//   node tools/flora-check.mjs [out.png] [sunAzimuthDeg] [sunElevationDeg]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import { SPECIES, buildModel, buildGrassTuft } from '../src/isle/vegetation/WatercolorGeometry.js';
import { mulberry32 } from '../src/isle/vegetation/FloraUtil.js';

const out = process.argv[ 2 ] || 'artifacts/flora-preview.png';
const az = ( Number( process.argv[ 3 ] ?? 215 ) * Math.PI ) / 180, el = ( Number( process.argv[ 4 ] ?? 42 ) * Math.PI ) / 180;
const scene = process.argv[ 5 ] || 'sheet';

// ---- budget
let total = 0;
for ( const k in SPECIES ) {

	const sp = SPECIES[ k ];
	const row = [];
	for ( let l = 0; l < sp.lods; l ++ ) row.push( sp.seeds.map( ( _, v ) => buildModel( k, v, l ).tris ).join( '/' ) );
	total += buildModel( k, 0, 0 ).tris;
	console.log( k.padEnd( 10 ), row.join( '  |  ' ) );

}
console.log( 'grass tuft'.padEnd( 10 ), buildGrassTuft( 0 ).tris, ' | ', buildGrassTuft( 1 ).tris );

// ---- picture
const W = 1500, H = 840;
const col = new Float32Array( W * H * 3 ), zb = new Float32Array( W * H ).fill( Infinity );
const L = [ Math.cos( el ) * Math.cos( az ), Math.sin( el ), Math.cos( el ) * Math.sin( az ) ];
const SUN = [ 3.3, 3.0, 2.6 ], SKY = [ 0.2, 0.3, 0.5 ], HOR = [ 0.42, 0.46, 0.5 ];
const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const nrm = ( a ) => {

	const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1;
	return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ];

};
const sstep = ( a, b, x ) => {

	const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};
const cam = scene === 'sheet' ? { eye: [ 0, 13, 66 ], at: [ 0, 4.6, 4 ], fov: 44 } : { eye: [ 3, 2.3, 21 ], at: [ 0, 3.4, 0 ], fov: 52 };
const fwd = nrm( sub( cam.at, cam.eye ) ), right = nrm( cross( fwd, [ 0, 1, 0 ] ) ), up = cross( right, fwd );
const focal = ( H / 2 ) / Math.tan( ( cam.fov * Math.PI ) / 360 );
function project( p ) {

	const d = sub( p, cam.eye );
	const z = dot( d, fwd );
	return [ W / 2 + ( dot( d, right ) / z ) * focal, H / 2 - ( dot( d, up ) / z ) * focal, z ];

}
// sky and ground
const ground = scene === 'beach' ? [ 0.58, 0.47, 0.25 ] : [ 0.2, 0.36, 0.1 ];
for ( let y = 0; y < H; y ++ ) {

	for ( let x = 0; x < W; x ++ ) {

		const dir = nrm( [ fwd[ 0 ] + right[ 0 ] * ( x - W / 2 ) / focal + up[ 0 ] * ( H / 2 - y ) / focal, fwd[ 1 ] + right[ 1 ] * ( x - W / 2 ) / focal + up[ 1 ] * ( H / 2 - y ) / focal, fwd[ 2 ] + right[ 2 ] * ( x - W / 2 ) / focal + up[ 2 ] * ( H / 2 - y ) / focal ] );
		const o = ( y * W + x ) * 3;
		if ( dir[ 1 ] >= 0 ) {

			const t = Math.pow( 1 - dir[ 1 ], 3 );
			col[ o ] = 0.25 + 0.5 * t; col[ o + 1 ] = 0.45 + 0.4 * t; col[ o + 2 ] = 0.85 + 0.1 * t;

		} else {

			const tt = - cam.eye[ 1 ] / dir[ 1 ];
			const gx = cam.eye[ 0 ] + dir[ 0 ] * tt, gz = cam.eye[ 2 ] + dir[ 2 ] * tt;
			const patch = 0.9 + 0.12 * Math.sin( gx * 0.31 + Math.sin( gz * 0.23 ) * 2 ) * Math.sin( gz * 0.27 );
			const lit = L[ 1 ] * 0.66;
			for ( let c = 0; c < 3; c ++ ) col[ o + c ] = ground[ c ] * patch * ( SKY[ c ] * 1.0 + SUN[ c ] / Math.PI * lit );

		}

	}

}
const shadowMask = new Uint8Array( W * H );
function raster( P, fn ) {

	const minX = Math.max( 0, Math.floor( Math.min( P[ 0 ][ 0 ], P[ 1 ][ 0 ], P[ 2 ][ 0 ] ) ) ), maxX = Math.min( W - 1, Math.ceil( Math.max( P[ 0 ][ 0 ], P[ 1 ][ 0 ], P[ 2 ][ 0 ] ) ) );
	const minY = Math.max( 0, Math.floor( Math.min( P[ 0 ][ 1 ], P[ 1 ][ 1 ], P[ 2 ][ 1 ] ) ) ), maxY = Math.min( H - 1, Math.ceil( Math.max( P[ 0 ][ 1 ], P[ 1 ][ 1 ], P[ 2 ][ 1 ] ) ) );
	const area = ( P[ 1 ][ 0 ] - P[ 0 ][ 0 ] ) * ( P[ 2 ][ 1 ] - P[ 0 ][ 1 ] ) - ( P[ 2 ][ 0 ] - P[ 0 ][ 0 ] ) * ( P[ 1 ][ 1 ] - P[ 0 ][ 1 ] );
	if ( Math.abs( area ) < 1e-9 ) return;
	for ( let y = minY; y <= maxY; y ++ ) {

		for ( let x = minX; x <= maxX; x ++ ) {

			const px = x + 0.5, py = y + 0.5;
			const w0 = ( ( P[ 1 ][ 0 ] - px ) * ( P[ 2 ][ 1 ] - py ) - ( P[ 2 ][ 0 ] - px ) * ( P[ 1 ][ 1 ] - py ) ) / area;
			const w1 = ( ( P[ 2 ][ 0 ] - px ) * ( P[ 0 ][ 1 ] - py ) - ( P[ 0 ][ 0 ] - px ) * ( P[ 2 ][ 1 ] - py ) ) / area;
			const w2 = 1 - w0 - w1;
			if ( w0 < 0 || w1 < 0 || w2 < 0 ) continue;
			fn( x, y, w0, w1, w2 );

		}

	}

}
// the plants on the sheet: [ species, variant, lod, x, z, scale, yaw ]
const items = [];
if ( scene === 'sheet' ) {

	const trees = [ [ 'palm', 0 ], [ 'palm', 1 ], [ 'bl', 0 ], [ 'bl', 1 ], [ 'bl', 2 ], [ 'mg', 0 ], [ 'mg', 1 ], [ 'cyp', 0 ], [ 'tf', 0 ], [ 'tf', 1 ], [ 'ban', 0 ], [ 'snag', 0 ] ];
	trees.forEach( ( [ k, v ], i ) => items.push( [ k, v, 0, - 33 + i * 6, - 6 - ( i % 2 ) * 2, 1, i * 1.3 ] ) );
	trees.forEach( ( [ k, v ], i ) => items.push( [ k, v, 1, - 31 + i * 5.6, 7, 0.55, i * 1.3 ] ) );
	trees.forEach( ( [ k, v ], i ) => items.push( [ k, v, 2, - 27 + i * 4.9, 15, 0.42, i * 1.3 ] ) );
	const small = [ [ 'shrub', 0 ], [ 'shrub', 1 ], [ 'shrub', 2 ], [ 'fern', 0 ], [ 'fern', 1 ], [ 'fern', 2 ], [ 'sedge', 0 ], [ 'sedge', 1 ], [ 'reed', 0 ], [ 'lily', 0 ], [ 'lily', 1 ], [ 'calamites', 0 ], [ 'knees', 0 ], [ 'log', 0 ], [ 'boulder', 0 ], [ 'boulder', 1 ], [ 'coconut', 0 ] ];
	small.forEach( ( [ k, v ], i ) => items.push( [ k, v, 0, - 16.5 + i * 2.05, 24, 1, i * 0.9 ] ) );
	small.slice( 0, 11 ).forEach( ( [ k, v ], i ) => items.push( [ k, v, 1, - 10 + i * 1.9, 29, 1, i * 0.9 ] ) );
	for ( let i = 0; i < 26; i ++ ) items.push( [ 'grass', 0, i < 16 ? 0 : 1, - 9 + i * 0.7, 33, 0.7 + 0.3 * Math.sin( i ), i * 2.1, [ [ 0.07, 0.13, 0.03 ], [ 0.13, 0.17, 0.035 ], [ 0.2, 0.2, 0.06 ] ][ i % 3 ] ] );

} else {

	// a small grove, as the island plants one
	const rand = mulberry32( scene === 'beach' ? 77 : 4242 );
	const pick = scene === 'beach' ? [ 'palm', 'palm', 'palm', 'bl', 'ban' ] : scene === 'swamp' ? [ 'mg', 'mg', 'cyp', 'snag', 'mg' ] : [ 'bl', 'bl', 'tf', 'ban', 'palm', 'bl' ];
	for ( let i = 0; i < 26; i ++ ) {

		const k = pick[ ( rand() * pick.length ) | 0 ], z = - 26 + rand() * 34, x = ( rand() - 0.5 ) * ( 46 - z * 0.5 );
		if ( Math.hypot( x - cam.eye[ 0 ], z - cam.eye[ 2 ] ) < 8 ) continue;
		items.push( [ k, ( rand() * 3 ) | 0, z > 2 ? 0 : 1, x, z, 0.8 + rand() * 0.45, rand() * 6.28 ] );

	}
	const und = scene === 'beach' ? [ 'sedge', 'shrub', 'sedge', 'coconut', 'boulder' ] : scene === 'swamp' ? [ 'reed', 'reed', 'knees', 'fern', 'lily', 'calamites' ] : [ 'fern', 'shrub', 'fern', 'sedge', 'shrub', 'boulder' ];
	for ( let i = 0; i < 150; i ++ ) {

		const k = und[ ( rand() * und.length ) | 0 ], z = - 14 + rand() * 32, x = ( rand() - 0.5 ) * ( 40 - z * 0.7 );
		items.push( [ k, ( rand() * 3 ) | 0, z > 4 ? 0 : 1, x, z, 0.7 + rand() * 0.7, rand() * 6.28 ] );

	}
	for ( let i = 0; i < 900; i ++ ) {

		const z = - 4 + rand() * 23, x = ( rand() - 0.5 ) * ( 34 - z * 0.8 );
		const g = scene === 'beach' ? [ 0.2, 0.2, 0.07 ] : [ 0.08 + 0.06 * rand(), 0.15 + 0.04 * rand(), 0.035 ];
		items.push( [ 'grass', 0, z > 6 ? 0 : 1, x, z, 0.5 + 0.5 * rand(), rand() * 6.28, g ] );

	}

}
const tris = [];
for ( const [ k, v, lod, x, z, sc, yaw, tint ] of items ) {

	const g = k === 'grass' ? buildGrassTuft( lod ) : buildModel( k, v, lod );
	const cy = Math.cos( yaw ), sy = Math.sin( yaw ), rndI = ( Math.sin( x * 12.9898 + z * 78.233 ) * 43758.5453 ) % 1;
	const WP = [], WN = [], WC = [], MX = [];
	for ( let i = 0; i < g.n; i ++ ) {

		const px = g.pos[ i * 3 ], py = g.pos[ i * 3 + 1 ], pz = g.pos[ i * 3 + 2 ];
		WP.push( [ x + ( px * cy + pz * sy ) * sc, py * sc, z + ( - px * sy + pz * cy ) * sc ] );
		const nx = g.nor[ i * 3 ], ny = g.nor[ i * 3 + 1 ], nz = g.nor[ i * 3 + 2 ];
		WN.push( [ nx * cy + nz * sy, ny, - nx * sy + nz * cy ] );
		const wash = Math.sin( ( px * 1.31 + py * 0.87 + pz * 1.73 ) * 0.85 + rndI * 6.28 );
		const t = tint || [ 1, 1, 1 ];
		WC.push( [ g.col[ i * 3 ] * t[ 0 ] * ( 1 + 0.07 * wash ), g.col[ i * 3 + 1 ] * t[ 1 ] * ( 1 + 0.02 * wash ), g.col[ i * 3 + 2 ] * t[ 2 ] * ( 1 - 0.09 * wash ) ] );
		const code = g.wc[ i * 4 + 1 ], two = code > 1.5 ? 1 : 0;
		MX.push( [ code - 2 * two, g.wc[ i * 4 + 2 ], two ] );

	}
	for ( let i = 0; i < g.idx.length; i += 3 ) tris.push( [ WP, WN, WC, MX, g.idx[ i ], g.idx[ i + 1 ], g.idx[ i + 2 ] ] );

}
// flat shadows on the ground first (the plants are drawn over them)
for ( const [ WP, , , , a, b, c ] of tris ) {

	const S = [ a, b, c ].map( ( i ) => {

		const p = WP[ i ], t = Math.max( 0, p[ 1 ] ) / L[ 1 ];
		return project( [ p[ 0 ] - L[ 0 ] * t, 0, p[ 2 ] - L[ 2 ] * t ] );

	} );
	if ( S.some( ( s ) => s[ 2 ] < 0.5 ) ) continue;
	raster( S, ( x, y ) => {

		shadowMask[ y * W + x ] = 1;

	} );

}
for ( let i = 0; i < W * H; i ++ ) if ( shadowMask[ i ] ) {

	const sh = [ 0.34, 0.42, 0.6 ];
	for ( let c = 0; c < 3; c ++ ) col[ i * 3 + c ] *= sh[ c ];

}
for ( const [ WP, WN, WC, MX, a, b, c ] of tris ) {

	const S = [ project( WP[ a ] ), project( WP[ b ] ), project( WP[ c ] ) ];
	if ( S.some( ( s ) => s[ 2 ] < 0.5 ) ) continue;
	const fn = cross( sub( WP[ b ], WP[ a ] ), sub( WP[ c ], WP[ a ] ) );
	const front = dot( fn, sub( cam.eye, WP[ a ] ) ) > 0;
	raster( S, ( x, y, w0, w1, w2 ) => {

		// perspective-correct weights
		const i0 = w0 / S[ 0 ][ 2 ], i1 = w1 / S[ 1 ][ 2 ], i2 = w2 / S[ 2 ][ 2 ], is = i0 + i1 + i2;
		const u = i0 / is, v = i1 / is, w = i2 / is;
		const z = 1 / is;
		const k = y * W + x;
		if ( z >= zb[ k ] ) return;
		zb[ k ] = z;
		const mixv = ( A ) => [ A[ a ][ 0 ] * u + A[ b ][ 0 ] * v + A[ c ][ 0 ] * w, A[ a ][ 1 ] * u + A[ b ][ 1 ] * v + A[ c ][ 1 ] * w, A[ a ][ 2 ] * u + A[ b ][ 2 ] * v + A[ c ][ 2 ] * w ];
		const P = mixv( WP ), base = mixv( WC ), m = mixv( MX );
		let N = nrm( mixv( WN ) );
		if ( m[ 2 ] > 0.5 && ! front ) N = [ - N[ 0 ], - N[ 1 ], - N[ 2 ] ];
		const leaf = m[ 0 ], ao = m[ 1 ];
		const wob = Math.sin( P[ 0 ] * 1.9 + Math.sin( P[ 2 ] * 1.3 + P[ 1 ] * 0.7 ) * 1.6 ) * Math.sin( P[ 1 ] * 2.3 + P[ 2 ] * 1.1 );
		const ndl = dot( N, L ) + wob * 0.07;
		const k1 = sstep( 0.03, 0.15, ndl ), k2 = sstep( 0.56, 0.72, ndl );
		const Na = nrm( [ N[ 0 ], N[ 1 ] + 0.7, N[ 2 ] ] );
		const o = k * 3;
		const lf = Math.min( 1, Math.max( 0, leaf * 2.5 ) ), shadeT = [ 0.92 + ( 0.76 - 0.92 ) * lf, 0.96 + ( 0.9 - 0.96 ) * lf, 1 + 0.08 * lf ], hiT = [ 1.3, 1.16, 0.72 ], thru = [ 1.25, 1.18, 0.5 ];
		const pool = 1 - 0.13 * ( 1 - Math.abs( 2 * k1 - 1 ) );
		for ( let ch = 0; ch < 3; ch ++ ) {

			const amb = ( HOR[ ch ] * 0.25 + ( SKY[ ch ] - HOR[ ch ] * 0.25 ) * ( Na[ 1 ] * 0.5 + 0.5 ) ) * ( 0.5 + 0.5 * ao ) + ground[ ch ] * 0.1 * Math.max( 0, - N[ 1 ] * 0.5 + 0.5 );
			const direct = SUN[ ch ] / Math.PI;
			const lightAlb = base[ ch ] + ( base[ ch ] * hiT[ ch ] + ( ch < 2 ? 0.012 : 0 ) - base[ ch ] ) * k2;
			let cc = base[ ch ] * shadeT[ ch ] * amb + lightAlb * direct * ( k1 * 0.66 + k2 * 0.3 ) * ( 0.82 + 0.18 * ao ) + base[ ch ] * thru[ ch ] * direct * leaf * ( 1 - k1 ) * 0.3;
			col[ o + ch ] = cc * pool;

		}

	} );

}
// tone map (filmic-ish) and write the PNG
const px = Buffer.alloc( ( W * 3 + 1 ) * H );
for ( let y = 0; y < H; y ++ ) {

	px[ y * ( W * 3 + 1 ) ] = 0;
	for ( let x = 0; x < W; x ++ ) {

		for ( let c = 0; c < 3; c ++ ) {

			const v = col[ ( y * W + x ) * 3 + c ] * 1.15;
			const t = ( v * ( 2.51 * v + 0.03 ) ) / ( v * ( 2.43 * v + 0.59 ) + 0.14 );
			px[ y * ( W * 3 + 1 ) + 1 + x * 3 + c ] = Math.round( 255 * Math.pow( Math.min( 1, Math.max( 0, t ) ), 1 / 2.2 ) );

		}

	}

}
const crcT = new Uint32Array( 256 ).map( ( _, n ) => {

	let c = n;
	for ( let k = 0; k < 8; k ++ ) c = c & 1 ? 0xedb88320 ^ ( c >>> 1 ) : c >>> 1;
	return c >>> 0;

} );
const crc = ( buf ) => {

	let c = 0xffffffff;
	for ( const b of buf ) c = crcT[ ( c ^ b ) & 255 ] ^ ( c >>> 8 );
	return ( c ^ 0xffffffff ) >>> 0;

};
const chunk = ( type, data ) => {

	const len = Buffer.alloc( 4 ), body = Buffer.concat( [ Buffer.from( type ), data ] ), sum = Buffer.alloc( 4 );
	len.writeUInt32BE( data.length );
	sum.writeUInt32BE( crc( body ) );
	return Buffer.concat( [ len, body, sum ] );

};
const head = Buffer.alloc( 13 );
head.writeUInt32BE( W, 0 );
head.writeUInt32BE( H, 4 );
head[ 8 ] = 8;
head[ 9 ] = 2;
mkdirSync( dirname( out ), { recursive: true } );
writeFileSync( out, Buffer.concat( [ Buffer.from( [ 137, 80, 78, 71, 13, 10, 26, 10 ] ), chunk( 'IHDR', head ), chunk( 'IDAT', deflateSync( px ) ), chunk( 'IEND', Buffer.alloc( 0 ) ) ] ) );
console.log( `painted ${ tris.length } triangles of ${ items.length } plants -> ${ out }` );
