// WatercolorGeometry.js — every land plant of the island as a handful of painted polygons.
//
// The former flora (alpha-tested leaf cards, canvas leaf textures, baked imposter atlases, multi-segment
// grass clumps) is gone. What grows here now is built like a cut-paper / gouache illustration:
//
//   blob    a puffy leaf mass (icosahedron, 20 or 80 triangles) with soft "cloud" normals — a canopy lobe,
//           a bush, a mangrove pad. Lit top, shaded belly: the cel shader turns that into two flat washes.
//   frond   a folded blade along an arching spine (palm, fern, banana): the two halves carry their own flat
//           normals, so one half takes the light and the other falls into shade, like a creased paper leaf.
//   blade   a tapering sliver (grass, sedge, reed) with dome normals, so a tuft shades as one soft clump.
//   tube    trunks, branches, stilt roots, logs: a few rings around a path.
//   rock    a faceted, flat-shaded stone.
//
// Nothing is textured and nothing is alpha tested: every plant is opaque triangles with a colour per
// vertex (the wash runs from one vertex to the next), so the main pass keeps early depth rejection and
// the shadow pass needs no fragment stage at all.
//
// Per vertex: position, normal, colour (linear) and aWc = ( sway [m], leaf, ao, phase ):
//   sway   how far the wind carries the vertex (metres in a fresh breeze, 0 = rigid)
//   leaf   0 = bark / stone, up to 1 = thin leaf the sun shines through; + 2 marks a two-sided blade whose
//          underside is shaded as its own face (fronds) rather than as part of a volume
//   ao     baked occlusion (1 = open, lower inside a crown, under a pad, at the foot of a trunk)
//   phase  0..1, offsets the sway of this part against its neighbours
//
// This file has no engine imports: it also runs under Node (tools/flora-check.mjs).
import { mulberry32 } from './FloraUtil.js';

const TAU = Math.PI * 2;
const lerp = ( a, b, t ) => a + ( b - a ) * t;
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );
const rnd = ( rand, a, b ) => a + ( b - a ) * rand();

// sRGB hex -> linear rgb (the palette is written as a painter would pick it)
function C( hex ) {

	const f = ( c ) => {

		c /= 255;
		return c <= 0.04045 ? c / 12.92 : Math.pow( ( c + 0.055 ) / 1.055, 2.4 );

	};
	return [ f( ( hex >> 16 ) & 255 ), f( ( hex >> 8 ) & 255 ), f( hex & 255 ) ];

}
const mixC = ( a, b, t ) => [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * t ];
const mulC = ( a, k ) => [ a[ 0 ] * k, a[ 1 ] * k, a[ 2 ] * k ];
function norm3( v ) {

	const l = Math.hypot( v[ 0 ], v[ 1 ], v[ 2 ] ) || 1;
	return [ v[ 0 ] / l, v[ 1 ] / l, v[ 2 ] / l ];

}

// ---------------------------------------------------------------------------------- palette
const K = {
	// palms
	palmHi: C( 0x9ccb4c ), palm: C( 0x55a53a ), palmLo: C( 0x2f7d3c ),
	palmBarkHi: C( 0xc0935c ), palmBark: C( 0x93663c ), palmBarkLo: C( 0x5b3d28 ),
	// broadleaf canopy: three families, a sunlit yellow-green for the crown tops
	sun: C( 0xb7cf55 ), leafA: C( 0x5aa63e ), leafB: C( 0x429145 ), leafC: C( 0x2f8a72 ), deep: C( 0x245f47 ),
	bark: C( 0x70503a ), barkHi: C( 0x94704e ), barkLo: C( 0x3d2a23 ),
	// ferns & broad understory leaves
	fern: C( 0x62b048 ), fernHi: C( 0xa4d05a ), fernLo: C( 0x2f7c44 ), teal: C( 0x2fa58c ), tealHi: C( 0x6fd0ae ), tealLo: C( 0x1f6f66 ),
	banana: C( 0x58ad4c ), bananaHi: C( 0xb4d862 ), bananaLo: C( 0x2c8050 ), stem: C( 0x8fa64a ),
	// mangrove & swamp
	mgHi: C( 0x7fae45 ), mg: C( 0x3f8a44 ), mgLo: C( 0x215f44 ), mgBarkHi: C( 0x9a5a33 ), mgBark: C( 0x633a26 ), mgBarkLo: C( 0x2e1c19 ),
	cypHi: C( 0x7fb060 ), cyp: C( 0x3e8558 ), cypLo: C( 0x24604e ), cypBark: C( 0x7a5c44 ), cypBarkLo: C( 0x44302a ),
	snag: C( 0xa39683 ), snagLo: C( 0x5f5347 ),
	// ground plants
	shrubHi: C( 0xa2c84e ), shrub: C( 0x4f9c3c ), shrubLo: C( 0x2a6a40 ),
	sedge: C( 0x86a544 ), sedgeHi: C( 0xc3c35c ), sedgeLo: C( 0x47702f ),
	reed: C( 0xd8b452 ), reedHi: C( 0xf0d57a ), reedLo: C( 0x8c8a3e ), cattail: C( 0x5a3a24 ),
	lily: C( 0x4f9f55 ), lilyHi: C( 0x8fca62 ), petal: C( 0xf4b9cc ), petalW: C( 0xfbf3e4 ), pollen: C( 0xf4c542 ),
	horsetail: C( 0x6aa84a ), horsetailLo: C( 0x3c7440 ),
	blossom: C( 0xf07a8c ), blossomW: C( 0xfde9c8 ),
	// props
	rock: C( 0xaba293 ), rockLo: C( 0x6c6459 ), wood: C( 0x86654a ), woodLo: C( 0x4a3628 ), woodCut: C( 0xc9a878 ), coconut: C( 0x7a5632 ),
};

// ---------------------------------------------------------------------------------- mesh being painted
class Paint {

	constructor() {

		this.pos = [];
		this.nor = [];
		this.col = [];
		this.wc = [];
		this.idx = [];
		this.n = 0;

	}

	v( p, n, c, sway, leaf, ao, phase ) {

		const l = Math.hypot( n[ 0 ], n[ 1 ], n[ 2 ] ) || 1;
		this.pos.push( p[ 0 ], p[ 1 ], p[ 2 ] );
		this.nor.push( n[ 0 ] / l, n[ 1 ] / l, n[ 2 ] / l );
		this.col.push( c[ 0 ], c[ 1 ], c[ 2 ] );
		this.wc.push( sway, leaf, ao, phase );
		return this.n ++;

	}

	// a triangle, wound so that its face looks where its vertex normals look (front faces are the lit side)
	tri( a, b, c ) {

		const P = this.pos, N = this.nor;
		const ax = P[ a * 3 ], ay = P[ a * 3 + 1 ], az = P[ a * 3 + 2 ];
		const ux = P[ b * 3 ] - ax, uy = P[ b * 3 + 1 ] - ay, uz = P[ b * 3 + 2 ] - az;
		const vx = P[ c * 3 ] - ax, vy = P[ c * 3 + 1 ] - ay, vz = P[ c * 3 + 2 ] - az;
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
		const nx = N[ a * 3 ] + N[ b * 3 ] + N[ c * 3 ], ny = N[ a * 3 + 1 ] + N[ b * 3 + 1 ] + N[ c * 3 + 1 ], nz = N[ a * 3 + 2 ] + N[ b * 3 + 2 ] + N[ c * 3 + 2 ];
		if ( fx * nx + fy * ny + fz * nz < 0 ) this.idx.push( a, c, b );
		else this.idx.push( a, b, c );

	}

	done() {

		return {
			pos: new Float32Array( this.pos ), nor: new Float32Array( this.nor ), col: new Float32Array( this.col ),
			wc: new Float32Array( this.wc ), idx: this.idx, n: this.n, tris: this.idx.length / 3,
		};

	}

}

// ---------------------------------------------------------------------------------- icosahedra
function buildIco( detail ) {

	const t = ( 1 + Math.sqrt( 5 ) ) / 2;
	const v = [
		[ - 1, t, 0 ], [ 1, t, 0 ], [ - 1, - t, 0 ], [ 1, - t, 0 ], [ 0, - 1, t ], [ 0, 1, t ],
		[ 0, - 1, - t ], [ 0, 1, - t ], [ t, 0, - 1 ], [ t, 0, 1 ], [ - t, 0, - 1 ], [ - t, 0, 1 ],
	].map( norm3 );
	let f = [
		[ 0, 11, 5 ], [ 0, 5, 1 ], [ 0, 1, 7 ], [ 0, 7, 10 ], [ 0, 10, 11 ], [ 1, 5, 9 ], [ 5, 11, 4 ], [ 11, 10, 2 ], [ 10, 7, 6 ], [ 7, 1, 8 ],
		[ 3, 9, 4 ], [ 3, 4, 2 ], [ 3, 2, 6 ], [ 3, 6, 8 ], [ 3, 8, 9 ], [ 4, 9, 5 ], [ 2, 4, 11 ], [ 6, 2, 10 ], [ 8, 6, 7 ], [ 9, 8, 1 ],
	];
	for ( let d = 0; d < detail; d ++ ) {

		const cache = new Map();
		const mid = ( a, b ) => {

			const key = a < b ? a + '_' + b : b + '_' + a;
			let m = cache.get( key );
			if ( m === undefined ) {

				m = v.length;
				v.push( norm3( [ v[ a ][ 0 ] + v[ b ][ 0 ], v[ a ][ 1 ] + v[ b ][ 1 ], v[ a ][ 2 ] + v[ b ][ 2 ] ] ) );
				cache.set( key, m );

			}
			return m;

		};
		const nf = [];
		for ( const [ a, b, c ] of f ) {

			const ab = mid( a, b ), bc = mid( b, c ), ca = mid( c, a );
			nf.push( [ a, ab, ca ], [ b, bc, ab ], [ c, ca, bc ], [ ab, bc, ca ] );

		}
		f = nf;

	}
	return { v, f };

}
const ICO = [ buildIco( 0 ), buildIco( 1 ) ];

// ---------------------------------------------------------------------------------- primitives
// A leaf mass. c: centre, r: [ rx, ry, rz ]. o: { rand, top, bottom (colours), bump, flat (0..1: how far the
// belly is pressed flat), leaf, sway, swayR (extra sway at the rim), ao0 (belly), ao1 (top), phase,
// core + coreMix (blend the normals toward "away from this point": several blobs then shade as one crown) }
function blob( g, c, r, detail, o ) {

	const mesh = ICO[ detail > 0 ? 1 : 0 ];
	const rand = o.rand;
	const yaw = rand() * TAU, cy = Math.cos( yaw ), sy = Math.sin( yaw );
	const bump = o.bump ?? 0.1, flat = o.flat ?? 0, coreMix = o.core ? ( o.coreMix ?? 0.35 ) : 0;
	const map = [];
	for ( const u0 of mesh.v ) {

		const u = [ u0[ 0 ] * cy - u0[ 2 ] * sy, u0[ 1 ], u0[ 0 ] * sy + u0[ 2 ] * cy ];
		const k = 1 + ( rand() * 2 - 1 ) * bump;
		const uy = u[ 1 ] < 0 ? u[ 1 ] * ( 1 - flat ) : u[ 1 ];
		const p = [ c[ 0 ] + u[ 0 ] * r[ 0 ] * k, c[ 1 ] + uy * r[ 1 ] * k, c[ 2 ] + u[ 2 ] * r[ 2 ] * k ];
		let n = norm3( [ u[ 0 ] / r[ 0 ], u[ 1 ] / r[ 1 ], u[ 2 ] / r[ 2 ] ] );
		if ( coreMix > 0 ) {

			const d = norm3( [ p[ 0 ] - o.core[ 0 ], p[ 1 ] - o.core[ 1 ], p[ 2 ] - o.core[ 2 ] ] );
			n = norm3( [ lerp( n[ 0 ], d[ 0 ], coreMix ), lerp( n[ 1 ], d[ 1 ], coreMix ), lerp( n[ 2 ], d[ 2 ], coreMix ) ] );

		}
		const h = u[ 1 ] * 0.5 + 0.5;
		const hs = h * h * ( 3 - 2 * h );
		const col = mulC( mixC( o.bottom, o.top, hs ), 0.95 + rand() * 0.1 );
		const sway = ( o.sway ?? 0 ) + ( o.swayR ?? 0 ) * Math.hypot( u[ 0 ], u[ 2 ] );
		map.push( g.v( p, n, col, sway, o.leaf ?? 0.4, lerp( o.ao0 ?? 0.5, o.ao1 ?? 1, hs ), o.phase ?? 0 ) );

	}
	for ( const f of mesh.f ) g.tri( map[ f[ 0 ] ], map[ f[ 1 ] ], map[ f[ 2 ] ] );

}

// A tube along a path of nodes { p, r, c, sway, ao, flute }. o: { leaf, phase, cap: close the far end with a
// point, capFlat: [ start colour | null, end colour | null ] flat sawn ends }
function tube( g, path, sides, o = {} ) {

	const rings = [];
	let U = null;
	const tangents = [];
	for ( let i = 0; i < path.length; i ++ ) {

		const a = path[ Math.max( 0, i - 1 ) ].p, b = path[ Math.min( path.length - 1, i + 1 ) ].p;
		const T = norm3( [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ] );
		tangents.push( T );
		// the frame is carried along the path (no twist where the path turns past an axis)
		if ( ! U ) U = Math.abs( T[ 1 ] ) > 0.9 ? [ 1, 0, 0 ] : [ 0, 1, 0 ];
		const d = U[ 0 ] * T[ 0 ] + U[ 1 ] * T[ 1 ] + U[ 2 ] * T[ 2 ];
		U = norm3( [ U[ 0 ] - T[ 0 ] * d, U[ 1 ] - T[ 1 ] * d, U[ 2 ] - T[ 2 ] * d ] );
		const W = [ T[ 1 ] * U[ 2 ] - T[ 2 ] * U[ 1 ], T[ 2 ] * U[ 0 ] - T[ 0 ] * U[ 2 ], T[ 0 ] * U[ 1 ] - T[ 1 ] * U[ 0 ] ];
		const node = path[ i ];
		const ring = [];
		for ( let s = 0; s < sides; s ++ ) {

			const ang = ( s / sides ) * TAU;
			const ca = Math.cos( ang ), sa = Math.sin( ang );
			const n = [ U[ 0 ] * ca + W[ 0 ] * sa, U[ 1 ] * ca + W[ 1 ] * sa, U[ 2 ] * ca + W[ 2 ] * sa ];
			const rr = node.r * ( node.flute ? ( s % 2 ? 1 - node.flute : 1 + node.flute ) : 1 );
			ring.push( g.v( [ node.p[ 0 ] + n[ 0 ] * rr, node.p[ 1 ] + n[ 1 ] * rr, node.p[ 2 ] + n[ 2 ] * rr ], n, node.c, node.sway || 0, o.leaf || 0, node.ao ?? 1, o.phase || 0 ) );

		}
		rings.push( ring );

	}
	for ( let i = 0; i < rings.length - 1; i ++ ) {

		for ( let s = 0; s < sides; s ++ ) {

			const s1 = ( s + 1 ) % sides;
			g.tri( rings[ i ][ s ], rings[ i ][ s1 ], rings[ i + 1 ][ s1 ] );
			g.tri( rings[ i ][ s ], rings[ i + 1 ][ s1 ], rings[ i + 1 ][ s ] );

		}

	}
	const last = path.length - 1;
	if ( o.cap ) {

		const node = path[ last ], T = tangents[ last ];
		const tip = g.v( [ node.p[ 0 ] + T[ 0 ] * node.r * 1.5, node.p[ 1 ] + T[ 1 ] * node.r * 1.5, node.p[ 2 ] + T[ 2 ] * node.r * 1.5 ], T, node.c, node.sway || 0, o.leaf || 0, node.ao ?? 1, o.phase || 0 );
		for ( let s = 0; s < sides; s ++ ) g.tri( rings[ last ][ s ], rings[ last ][ ( s + 1 ) % sides ], tip );

	}
	if ( o.capFlat ) {

		for ( const end of [ 0, 1 ] ) {

			const col = o.capFlat[ end ];
			if ( ! col ) continue;
			const i = end ? last : 0, node = path[ i ];
			const T = end ? tangents[ i ] : [ - tangents[ i ][ 0 ], - tangents[ i ][ 1 ], - tangents[ i ][ 2 ] ];
			const centre = g.v( node.p, T, col, 0, 0, node.ao ?? 1, 0 );
			const rim = rings[ i ].map( ( vi ) => g.v( [ g.pos[ vi * 3 ], g.pos[ vi * 3 + 1 ], g.pos[ vi * 3 + 2 ] ], T, mulC( col, 0.82 ), 0, 0, node.ao ?? 1, 0 ) );
			for ( let s = 0; s < sides; s ++ ) g.tri( centre, rim[ s ], rim[ ( s + 1 ) % sides ] );

		}

	}

}

// A folded leaf blade along an arching spine.
// o: { base, yaw, elev (rad above the horizon), len, width (half width), segs, droop (m at the tip),
//      fold (rad; > 0 the edges rise like a V, < 0 they hang like a roof), teeth (0..1 depth of the zigzag edge),
//      round (profile exponent: lower = blunter), cBase, cTip, split (tone of the second half), sway0, sway1,
//      leaf, ao0, phase }
function frond( g, o ) {

	const segs = Math.max( 2, o.segs );
	const dx = Math.cos( o.yaw ), dz = Math.sin( o.yaw );
	const S = [ - dz, 0, dx ];
	const ce = Math.cos( o.elev ), se = Math.sin( o.elev );
	const pts = [];
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs, a = o.len * t;
		pts.push( [ o.base[ 0 ] + dx * a * ce, o.base[ 1 ] + a * se - o.droop * t * t, o.base[ 2 ] + dz * a * ce ] );

	}
	const cf = Math.cos( o.fold ), sf = Math.sin( o.fold );
	const leaf = ( o.leaf ?? 0.5 ) + 2;
	const rows = [ [], [] ];
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs;
		const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( segs, i + 1 ) ];
		const T = norm3( [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ] );
		const U = norm3( [ - S[ 2 ] * T[ 1 ], S[ 2 ] * T[ 0 ] - S[ 0 ] * T[ 2 ], S[ 0 ] * T[ 1 ] ] );
		const prof = Math.pow( Math.sin( Math.PI * Math.min( 1, 0.07 + 0.93 * t ) ), o.round ?? 0.75 );
		const w = o.width * prof * ( o.teeth && i % 2 === 0 ? 1 - o.teeth : 1 );
		const col = mixC( o.cBase, o.cTip, t );
		const sway = lerp( o.sway0, o.sway1, t * t );
		const ao = lerp( o.ao0 ?? 0.6, 1, Math.min( 1, t * 2.2 ) );
		for ( let s = 0; s < 2; s ++ ) {

			const side = s ? 1 : - 1;
			const N = [ cf * U[ 0 ] - side * sf * S[ 0 ], cf * U[ 1 ], cf * U[ 2 ] - side * sf * S[ 2 ] ];
			const c = mulC( col, s ? 1 : ( o.split ?? 0.84 ) );
			const sp = g.v( pts[ i ], N, c, sway, leaf, ao, o.phase ?? 0 );
			let ed = sp;
			if ( i < segs ) {

				const E = [ S[ 0 ] * side * cf + U[ 0 ] * sf, U[ 1 ] * sf, S[ 2 ] * side * cf + U[ 2 ] * sf ];
				ed = g.v( [ pts[ i ][ 0 ] + E[ 0 ] * w, pts[ i ][ 1 ] + E[ 1 ] * w, pts[ i ][ 2 ] + E[ 2 ] * w ], N, mulC( c, 1.1 ), sway, leaf, ao, o.phase ?? 0 );

			}
			rows[ s ].push( [ sp, ed ] );

		}

	}
	for ( let s = 0; s < 2; s ++ ) {

		for ( let i = 0; i < segs; i ++ ) {

			const [ a, ae ] = rows[ s ][ i ], [ b, be ] = rows[ s ][ i + 1 ];
			if ( i < segs - 1 ) {

				g.tri( a, b, be );
				g.tri( a, be, ae );

			} else g.tri( a, b, ae );

		}

	}

}

// One blade of grass / sedge / reed: a sliver tapering to a point, leaning along `dir` and bending further
// toward its tip. Dome normals (up and outward): a tuft of them shades as one soft clump.
// o: { root, dir, h, w (half width at the foot), bend, segs, cBase, cTip, sway, leaf, phase, nUp, ao0 }
function blade( g, o ) {

	const lx = Math.cos( o.dir ), lz = Math.sin( o.dir );
	const wx = - lz, wz = lx;
	const N = [ lx * 0.6, o.nUp ?? 0.8, lz * 0.6 ];
	const rows = [];
	for ( let i = 0; i <= o.segs; i ++ ) {

		const t = i / o.segs;
		const cx = o.root[ 0 ] + lx * o.bend * t * t, cy = o.root[ 1 ] + o.h * t, cz = o.root[ 2 ] + lz * o.bend * t * t;
		const hw = o.w * ( 1 - t * 0.92 );
		const col = mixC( o.cBase, o.cTip, t );
		const sw = o.sway * t * t;
		const ao = lerp( o.ao0 ?? 0.55, 1, Math.min( 1, t * 2 ) );
		if ( i < o.segs ) {

			rows.push( [
				g.v( [ cx - wx * hw, cy, cz - wz * hw ], N, col, sw, o.leaf ?? 0.5, ao, o.phase ?? 0 ),
				g.v( [ cx + wx * hw, cy, cz + wz * hw ], N, col, sw, o.leaf ?? 0.5, ao, o.phase ?? 0 ),
			] );

		} else rows.push( [ g.v( [ cx, cy, cz ], N, col, sw, o.leaf ?? 0.5, ao, o.phase ?? 0 ) ] );

	}
	for ( let i = 0; i < o.segs; i ++ ) {

		const a = rows[ i ], b = rows[ i + 1 ];
		if ( b.length === 2 ) {

			g.tri( a[ 0 ], a[ 1 ], b[ 1 ] );
			g.tri( a[ 0 ], b[ 1 ], b[ 0 ] );

		} else g.tri( a[ 0 ], a[ 1 ], b[ 0 ] );

	}

}

// A faceted stone: every face its own flat tone.
function rock( g, c, r, rand, o = {} ) {

	const yaw = rand() * TAU, cy = Math.cos( yaw ), sy = Math.sin( yaw );
	const P = ICO[ 0 ].v.map( ( u ) => {

		const k = 1 + ( rand() * 2 - 1 ) * ( o.bump ?? 0.22 );
		const y = u[ 1 ] < 0 ? u[ 1 ] * ( o.sink ?? 0.5 ) : u[ 1 ];
		return [ c[ 0 ] + ( u[ 0 ] * cy - u[ 2 ] * sy ) * r[ 0 ] * k, c[ 1 ] + y * r[ 1 ] * k, c[ 2 ] + ( u[ 0 ] * sy + u[ 2 ] * cy ) * r[ 2 ] * k ];

	} );
	for ( const f of ICO[ 0 ].f ) {

		const A = P[ f[ 0 ] ], B = P[ f[ 1 ] ], D = P[ f[ 2 ] ];
		const ux = B[ 0 ] - A[ 0 ], uy = B[ 1 ] - A[ 1 ], uz = B[ 2 ] - A[ 2 ];
		const vx = D[ 0 ] - A[ 0 ], vy = D[ 1 ] - A[ 1 ], vz = D[ 2 ] - A[ 2 ];
		let n = norm3( [ uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx ] );
		const mx = ( A[ 0 ] + B[ 0 ] + D[ 0 ] ) / 3 - c[ 0 ], my = ( A[ 1 ] + B[ 1 ] + D[ 1 ] ) / 3 - c[ 1 ], mz = ( A[ 2 ] + B[ 2 ] + D[ 2 ] ) / 3 - c[ 2 ];
		if ( n[ 0 ] * mx + n[ 1 ] * my + n[ 2 ] * mz < 0 ) n = [ - n[ 0 ], - n[ 1 ], - n[ 2 ] ];
		const col = mulC( mixC( o.lo ?? K.rockLo, o.hi ?? K.rock, clamp01( n[ 1 ] * 0.6 + 0.5 ) ), 0.92 + rand() * 0.16 );
		const ao = lerp( 0.5, 1, clamp01( my / r[ 1 ] * 0.6 + 0.5 ) );
		g.tri( g.v( A, n, col, 0, 0, ao, 0 ), g.v( B, n, col, 0, 0, ao, 0 ), g.v( D, n, col, 0, 0, ao, 0 ) );

	}

}

// A floating pad: a fan with a notch.
function pad( g, c, r, rot, n, cIn, cRim, phase ) {

	const up = [ 0, 1, 0 ];
	const centre = g.v( c, up, cIn, 0.02, 0.3, 1, phase );
	const gap = 0.6, rim = [];
	for ( let i = 0; i <= n; i ++ ) {

		const a = rot + gap * 0.5 + ( TAU - gap ) * i / n;
		rim.push( g.v( [ c[ 0 ] + Math.cos( a ) * r, c[ 1 ], c[ 2 ] + Math.sin( a ) * r ], up, cRim, 0.02, 0.3, 1, phase ) );

	}
	for ( let i = 0; i < n; i ++ ) g.tri( centre, rim[ i ], rim[ i + 1 ] );

}

// A small flat blossom: a diamond facing `n`.
function fleck( g, p, n, size, col ) {

	const N = norm3( n );
	const A = Math.abs( N[ 1 ] ) > 0.9 ? [ 1, 0, 0 ] : [ 0, 1, 0 ];
	const U = norm3( [ A[ 1 ] * N[ 2 ] - A[ 2 ] * N[ 1 ], A[ 2 ] * N[ 0 ] - A[ 0 ] * N[ 2 ], A[ 0 ] * N[ 1 ] - A[ 1 ] * N[ 0 ] ] );
	const W = [ N[ 1 ] * U[ 2 ] - N[ 2 ] * U[ 1 ], N[ 2 ] * U[ 0 ] - N[ 0 ] * U[ 2 ], N[ 0 ] * U[ 1 ] - N[ 1 ] * U[ 0 ] ];
	const q = ( a, b ) => g.v( [ p[ 0 ] + ( U[ 0 ] * a + W[ 0 ] * b ) * size, p[ 1 ] + ( U[ 1 ] * a + W[ 1 ] * b ) * size, p[ 2 ] + ( U[ 2 ] * a + W[ 2 ] * b ) * size ], N, col, 0.3, 0.6, 1, 0 );
	const a = q( 1, 0 ), b = q( 0, 1 ), c = q( - 1, 0 ), d = q( 0, - 1 );
	g.tri( a, b, c );
	g.tri( a, c, d );

}

// ---------------------------------------------------------------------------------- trees (lod 0 near, 1 mid, 2 far)
// Coconut palm: a banded trunk leaning toward +X, a crown of folded fronds.
function buildPalm( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 8.5, 12.5 ), bend = rnd( rand, 1.6, 3.4 );
	const segs = [ 6, 3, 1 ][ lod ], sides = [ 6, 4, 3 ][ lod ];
	const path = [];
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs;
		const tone = i % 2 ? K.palmBark : K.palmBarkHi;
		path.push( { p: [ bend * Math.pow( t, 1.8 ), H * t, 0 ], r: 0.31 - 0.13 * t + ( i === 0 ? 0.13 : 0 ), c: mixC( K.palmBarkLo, tone, 0.3 + 0.7 * Math.min( 1, t * 2.5 ) ), sway: 0.3 * t * t, ao: 0.55 + 0.45 * Math.min( 1, t * 3 ) } );

	}
	tube( g, path, sides );
	const top = [ bend, H - 0.05, 0 ];
	const nF = [ 9, 6, 4 ][ lod ], fSegs = [ 5, 3, 2 ][ lod ], width = [ 0.88, 1.08, 1.55 ][ lod ];
	const y0 = rand() * TAU;
	for ( let i = 0; i < nF; i ++ ) {

		const u = nF > 1 ? i / ( nF - 1 ) : 0;
		frond( g, {
			base: top, yaw: y0 + i * 2.39996 + ( rand() - 0.5 ) * 0.3, elev: 1.02 - 1.22 * u + ( rand() - 0.5 ) * 0.12,
			len: rnd( rand, 3.3, 4.1 ) * ( 0.86 + 0.28 * Math.sin( Math.PI * u ) ), width, segs: fSegs, droop: 0.7 + 1.5 * u,
			fold: - 0.5, teeth: lod === 0 ? 0.4 : 0.26, cBase: mixC( K.palmLo, K.palm, 0.45 ), cTip: mixC( K.palm, K.palmHi, 1 - u * 0.8 ),
			sway0: 0.3, sway1: 0.82, leaf: 0.5, ao0: 0.55, phase: rand(),
		} );

	}
	if ( lod === 0 ) {

		for ( let i = 0; i < 2; i ++ ) {

			const a = y0 + i * 2.6 + 1.1;
			blob( g, [ top[ 0 ] + Math.cos( a ) * 0.3, top[ 1 ] - 0.28, top[ 2 ] + Math.sin( a ) * 0.3 ], [ 0.17, 0.19, 0.17 ], 0, { rand, top: K.coconut, bottom: mulC( K.coconut, 0.6 ), bump: 0.04, leaf: 0, sway: 0.3, ao0: 0.6 } );

		}

	}
	return g.done();

}

// Broadleaf canopy tree: a forked trunk under a cloud of leaf lobes (yellow-green where the sun lands).
function buildBroadleaf( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 9, 13 ), crownY = H * rnd( rand, 0.6, 0.68 ), R = rnd( rand, 2.6, 3.3 );
	const lean = [ rnd( rand, - 0.7, 0.7 ), rnd( rand, - 0.7, 0.7 ) ];
	const fam = [ K.leafA, K.leafB, K.leafC ][ seed % 3 ];
	const segs = [ 5, 2, 1 ][ lod ], sides = [ 6, 4, 3 ][ lod ];
	const wig = rand() * TAU;
	const path = [];
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs;
		path.push( { p: [ lean[ 0 ] * t * t + Math.sin( t * 3 + wig ) * 0.16 * t, crownY * t, lean[ 1 ] * t * t + Math.cos( t * 2.6 + wig ) * 0.16 * t ], r: 0.36 - 0.17 * t + ( i === 0 ? 0.15 : 0 ), c: mixC( K.barkLo, lod ? K.bark : ( i % 2 ? K.bark : K.barkHi ), 0.25 + 0.75 * Math.min( 1, t * 2 ) ), sway: 0.2 * t * t, ao: 0.5 + 0.5 * Math.min( 1, t * 2.5 ) * ( 1 - 0.35 * Math.max( 0, t - 0.7 ) / 0.3 ) } );

	}
	tube( g, path, sides );
	const tp = path[ segs ].p;
	const core = [ tp[ 0 ], crownY + R * 0.3, tp[ 2 ] ];
	const lobe = ( c, r, lift, detail, squash = 0.8 ) => blob( g, c, [ r, r * squash, r ], detail, {
		rand, top: mixC( fam, K.sun, 0.16 + 0.56 * lift ), bottom: mixC( fam, K.deep, 0.55 + 0.25 * ( 1 - lift ) ), bump: 0.11, flat: 0.25,
		leaf: 0.4, sway: 0.22 + 0.2 * lift, swayR: 0.12, ao0: 0.42, ao1: 1, phase: rand(), core, coreMix: 0.4,
	} );
	if ( lod === 2 ) {

		lobe( [ core[ 0 ], crownY + R * 0.55, core[ 2 ] ], R * 1.5, 0.6, 0, 0.7 );
		return g.done();

	}
	const detail = lod === 0 ? 1 : 0;
	lobe( [ core[ 0 ], crownY + R * 0.42, core[ 2 ] ], R, 0.6, detail );
	const nSide = lod === 0 ? 4 : 3, a0 = rand() * TAU;
	for ( let i = 0; i < nSide; i ++ ) {

		const a = a0 + i * TAU / nSide + ( rand() - 0.5 ) * 0.5;
		const d = R * rnd( rand, 0.78, 0.98 ), r = R * rnd( rand, 0.6, 0.76 );
		const c = [ core[ 0 ] + Math.cos( a ) * d, crownY + R * rnd( rand, - 0.02, 0.3 ), core[ 2 ] + Math.sin( a ) * d ];
		if ( lod === 0 ) {

			tube( g, [
				{ p: [ tp[ 0 ], tp[ 1 ] - R * 0.25, tp[ 2 ] ], r: 0.13, c: K.bark, sway: 0.18, ao: 0.6 },
				{ p: [ c[ 0 ], c[ 1 ] - r * 0.2, c[ 2 ] ], r: 0.06, c: K.barkLo, sway: 0.3, ao: 0.5 },
			], 3 );

		}
		lobe( c, r, 0.2 + 0.3 * rand(), detail );

	}
	const ta = rand() * TAU;
	lobe( [ core[ 0 ] + Math.cos( ta ) * R * 0.35, crownY + R * 1.02, core[ 2 ] + Math.sin( ta ) * R * 0.35 ], R * 0.62, 1, detail );
	return g.done();

}

// Tree fern: a slim dark trunk, a wheel of toothed fronds.
function buildTreeFern( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 4, 6.2 ), lean = rnd( rand, - 0.5, 0.5 );
	const teal = seed % 3 === 1;
	const lo = teal ? K.tealLo : K.fernLo, mid = teal ? K.teal : K.fern, hi = teal ? K.tealHi : K.fernHi;
	const segs = [ 4, 2, 1 ][ lod ], sides = [ 5, 4, 3 ][ lod ];
	const path = [];
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs;
		path.push( { p: [ lean * t * t, H * t, lean * 0.4 * t ], r: 0.17 - 0.05 * t + ( i === 0 ? 0.05 : 0 ), c: mixC( K.barkLo, K.bark, 0.2 + 0.5 * t ), sway: 0.16 * t * t, ao: 0.5 + 0.4 * Math.min( 1, t * 3 ) } );

	}
	tube( g, path, sides );
	const top = [ lean, H - 0.04, lean * 0.4 ];
	const nF = [ 9, 6, 4 ][ lod ], fSegs = [ 6, 3, 2 ][ lod ], width = [ 0.6, 0.74, 1.0 ][ lod ];
	const y0 = rand() * TAU;
	for ( let i = 0; i < nF; i ++ ) {

		const u = nF > 1 ? i / ( nF - 1 ) : 0;
		frond( g, {
			base: top, yaw: y0 + i * 2.39996 + ( rand() - 0.5 ) * 0.25, elev: 0.92 - 0.8 * u, len: rnd( rand, 2.3, 3.0 ), width, segs: fSegs,
			droop: 0.9 + 1.1 * u, fold: 0.22, teeth: lod === 0 ? 0.5 : 0.3, cBase: mixC( lo, mid, 0.4 ), cTip: mixC( mid, hi, 1 - u * 0.7 ),
			sway0: 0.16, sway1: 0.6, leaf: 0.6, ao0: 0.5, phase: rand(),
		} );

	}
	return g.done();

}

// Banana / heliconia fan: broad paddles on a short green stem.
function buildBanana( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const hs = rnd( rand, 1.1, 1.8 );
	tube( g, [
		{ p: [ 0, 0, 0 ], r: 0.24, c: mixC( K.bananaLo, K.stem, 0.4 ), sway: 0, ao: 0.5 },
		...( lod === 0 ? [ { p: [ 0.03, hs * 0.5, 0.02 ], r: 0.18, c: K.stem, sway: 0.03, ao: 0.8 } ] : [] ),
		{ p: [ 0.06, hs, 0.04 ], r: 0.12, c: mixC( K.stem, K.bananaHi, 0.4 ), sway: 0.08, ao: 0.9 },
	], [ 5, 4, 3 ][ lod ] );
	const top = [ 0.06, hs - 0.05, 0.04 ];
	const nF = [ 7, 5, 4 ][ lod ], fSegs = [ 4, 2, 2 ][ lod ], width = [ 0.5, 0.58, 0.72 ][ lod ];
	const y0 = rand() * TAU;
	for ( let i = 0; i < nF; i ++ ) {

		const u = nF > 1 ? i / ( nF - 1 ) : 0;
		frond( g, {
			base: top, yaw: y0 + i * 2.39996 + ( rand() - 0.5 ) * 0.3, elev: 1.28 - 0.85 * u, len: rnd( rand, 2.3, 3.1 ), width, segs: fSegs,
			droop: 0.35 + 0.9 * u, fold: 0.34, teeth: 0, round: 0.45, cBase: mixC( K.bananaLo, K.banana, 0.5 ), cTip: mixC( K.banana, K.bananaHi, 1 - u * 0.7 ),
			sway0: 0.08, sway1: 0.5, leaf: 0.7, ao0: 0.5, phase: rand(),
		} );

	}
	return g.done();

}

// Red mangrove: arching stilt roots lifting an angular trunk, flat-bellied leaf pads in tiers.
function buildMangrove( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 5.6, 7.6 ), hb = rnd( rand, 1.5, 2.1 );
	const nRoots = [ 7, 5, 3 ][ lod ], a0 = rand() * TAU;
	const wet = mixC( K.mgBarkLo, K.mgBark, 0.25 );
	for ( let i = 0; i < nRoots; i ++ ) {

		const a = a0 + i * TAU / nRoots + ( rand() - 0.5 ) * 0.5;
		const R = rnd( rand, 1.5, 2.7 ), ca = Math.cos( a ), sa = Math.sin( a );
		const foot = { p: [ ca * R, - 0.55, sa * R ], r: 0.085, c: wet, ao: 0.45 };
		const kneeH = hb * rnd( rand, 0.6, 0.85 );
		const knee = { p: [ ca * R * 0.74, kneeH, sa * R * 0.74 ], r: 0.105, c: mixC( K.mgBark, K.mgBarkHi, 0.5 ), ao: 0.8 };
		const join = { p: [ ca * 0.1, hb * rnd( rand, 0.9, 1.08 ), sa * 0.1 ], r: 0.14, c: K.mgBark, ao: 0.7 };
		tube( g, lod === 2 ? [ foot, join ] : [ foot, knee, join ], 3 );
		if ( lod === 0 && i % 2 === 0 ) {

			const b = a + rnd( rand, 0.35, 0.7 ) * ( rand() < 0.5 ? - 1 : 1 );
			tube( g, [
				{ p: [ ca * R * 0.5, kneeH + ( join.p[ 1 ] - kneeH ) * 0.45, sa * R * 0.5 ], r: 0.075, c: K.mgBark, ao: 0.75 },
				{ p: [ Math.cos( b ) * R * 1.05, - 0.55, Math.sin( b ) * R * 1.05 ], r: 0.06, c: wet, ao: 0.45 },
			], 3 );

		}

	}
	const tx = rnd( rand, - 0.5, 0.5 ), tz = rnd( rand, - 0.5, 0.5 ), th = H * 0.6;
	const trunk = [
		{ p: [ 0, hb * 0.86, 0 ], r: 0.21, c: K.mgBark, sway: 0.02, ao: 0.6 },
		...( lod < 2 ? [ { p: [ - tx * 0.5, hb + ( th - hb ) * 0.5, tz * 0.6 ], r: 0.17, c: mixC( K.mgBark, K.mgBarkHi, 0.4 ), sway: 0.06, ao: 0.85 } ] : [] ),
		{ p: [ tx, th, tz ], r: 0.12, c: K.mgBark, sway: 0.12, ao: 0.6 },
	];
	tube( g, trunk, [ 5, 4, 3 ][ lod ] );
	const nP = [ 4, 3, 1 ][ lod ], p0 = rand() * TAU;
	for ( let k = 0; k < nP; k ++ ) {

		const u = nP > 1 ? k / ( nP - 1 ) : 1;
		const a = p0 + k * 2.2, d = k === nP - 1 ? rnd( rand, 0.1, 0.5 ) : rnd( rand, 1.1, 2.0 );
		const rx = ( lod === 2 ? 3.3 : rnd( rand, 1.6, 2.3 ) * ( 1 - 0.22 * u ) );
		const c = [ tx + Math.cos( a ) * d, H * ( lod === 2 ? 0.8 : 0.66 + 0.3 * u ), tz + Math.sin( a ) * d ];
		if ( lod === 0 ) {

			tube( g, [
				{ p: [ tx, th - 0.1, tz ], r: 0.09, c: K.mgBark, sway: 0.12, ao: 0.6 },
				{ p: [ c[ 0 ], c[ 1 ] - rx * 0.1, c[ 2 ] ], r: 0.05, c: K.mgBarkLo, sway: 0.2, ao: 0.45 },
			], 3 );

		}
		blob( g, c, [ rx, rx * ( lod === 2 ? 0.58 : 0.44 ), rx * rnd( rand, 0.82, 1 ) ], lod === 0 ? 1 : 0, {
			rand, top: mixC( K.mg, K.mgHi, 0.35 + 0.5 * u ), bottom: mixC( K.mg, K.mgLo, 0.8 ), bump: 0.13, flat: 0.72,
			leaf: 0.4, sway: 0.16 + 0.16 * u, swayR: 0.1, ao0: 0.4, ao1: 1, phase: rand(),
		} );

	}
	return g.done();

}

// Bald cypress: a fluted, flaring butt and a pagoda of flat leaf tiers.
function buildCypress( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 13, 17 );
	const node = ( y, r, flute, t ) => ( { p: [ Math.sin( t * 2.4 + seed ) * 0.2 * t, y, Math.cos( t * 2 + seed ) * 0.2 * t ], r, flute, c: mixC( K.cypBarkLo, K.cypBark, 0.2 + 0.8 * Math.min( 1, t * 4 ) ), sway: 0.22 * t * t, ao: 0.5 + 0.5 * Math.min( 1, t * 5 ) } );
	const path = lod === 0
		? [ node( - 0.2, 1.1, 0.3, 0 ), node( 0.9, 0.64, 0.2, 0.06 ), node( 2.5, 0.43, 0, 0.16 ), node( H * 0.5, 0.33, 0, 0.5 ), node( H * 0.88, 0.14, 0, 0.88 ) ]
		: lod === 1 ? [ node( - 0.2, 0.9, 0, 0 ), node( 2.4, 0.43, 0, 0.16 ), node( H * 0.88, 0.14, 0, 0.88 ) ]
