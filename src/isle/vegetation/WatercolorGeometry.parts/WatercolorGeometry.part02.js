			: [ node( - 0.2, 0.72, 0, 0 ), node( H * 0.88, 0.14, 0, 0.88 ) ];
	tube( g, path, [ 8, 5, 3 ][ lod ] );
	const nT = [ 4, 3, 2 ][ lod ];
	for ( let k = 0; k < nT; k ++ ) {

		const u = nT > 1 ? k / ( nT - 1 ) : 1;
		const rx = lerp( 3.5, 1.4, u ) * rnd( rand, 0.9, 1.1 ) * ( lod === 2 ? 1.15 : 1 );
		const a = rand() * TAU, off = rx * 0.14;
		blob( g, [ Math.cos( a ) * off, H * lerp( 0.5, 0.95, u ), Math.sin( a ) * off ], [ rx, rx * lerp( 0.5, 0.8, u ), rx ], lod === 0 ? 1 : 0, {
			rand, top: mixC( K.cyp, K.cypHi, 0.25 + 0.55 * u ), bottom: mixC( K.cyp, K.cypLo, 0.85 ), bump: 0.12, flat: 0.6,
			leaf: 0.4, sway: 0.14 + 0.2 * u, swayR: 0.1, ao0: 0.4, ao1: 1, phase: rand(),
		} );

	}
	return g.done();

}

// Dead snag: a bleached, broken trunk with a few crooked limbs.
function buildSnag( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const H = rnd( rand, 6.5, 9.5 );
	const pts = [];
	const n = [ 4, 2, 1 ][ lod ];
	let x = 0, z = 0;
	for ( let i = 0; i <= n; i ++ ) {

		const t = i / n;
		pts.push( { p: [ x, H * t - 0.2, z ], r: 0.36 - 0.26 * t, c: mixC( K.snagLo, K.snag, 0.3 + 0.7 * t ), sway: 0.04 * t, ao: 0.55 + 0.45 * Math.min( 1, t * 3 ) } );
		x += rnd( rand, - 0.35, 0.35 );
		z += rnd( rand, - 0.35, 0.35 );

	}
	tube( g, pts, [ 5, 4, 3 ][ lod ], { cap: true } );
	const nb = [ 3, 2, 0 ][ lod ];
	for ( let i = 0; i < nb; i ++ ) {

		const t = 0.45 + 0.4 * i / Math.max( 1, nb - 1 ), a = rand() * TAU, L = rnd( rand, 1.5, 2.6 );
		const b = [ Math.sin( t * 2 ) * 0.2, H * t, 0 ];
		const e = [ b[ 0 ] + Math.cos( a ) * L * 0.6, b[ 1 ] + L * 0.35, b[ 2 ] + Math.sin( a ) * L * 0.6 ];
		const path = [ { p: b, r: 0.1, c: K.snag, ao: 0.8 }, { p: e, r: 0.055, c: K.snag, ao: 1 } ];
		if ( lod === 0 ) path.push( { p: [ e[ 0 ] + Math.cos( a + 0.8 ) * L * 0.3, e[ 1 ] + L * 0.5, e[ 2 ] + Math.sin( a + 0.8 ) * L * 0.3 ], r: 0.025, c: mulC( K.snag, 1.08 ), ao: 1 } );
		tube( g, path, 3, { cap: true } );

	}
	return g.done();

}

// ---------------------------------------------------------------------------------- understory (lod 0 near, 1 far)
function buildShrub( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const mk = ( c, r, lift, detail = 0 ) => blob( g, c, [ r, r * 0.82, r ], detail, {
		rand, top: mixC( K.shrub, K.shrubHi, 0.18 + 0.42 * lift ), bottom: mixC( K.shrub, K.shrubLo, 0.85 ), bump: 0.14, flat: 0.55,
		leaf: 0.4, sway: 0.05 + 0.08 * lift, swayR: 0.05, ao0: 0.4, ao1: 1, phase: rand(), core: [ 0, 0.2, 0 ], coreMix: 0.3,
	} );
	if ( lod ) {

		mk( [ 0, 0.5, 0 ], 1.12, 0.6 );
		return g.done();

	}
	const R = rnd( rand, 0.72, 0.92 );
	mk( [ 0, R * 0.66, 0 ], R, 0.8, 1 );
	const n = 2 + ( seed % 2 ), a0 = rand() * TAU;
	for ( let i = 0; i < n; i ++ ) {

		const a = a0 + i * TAU / n + ( rand() - 0.5 ) * 0.6, r = R * rnd( rand, 0.55, 0.72 ), d = R * rnd( rand, 0.7, 0.92 );
		mk( [ Math.cos( a ) * d, r * 0.55, Math.sin( a ) * d ], r, 0.3 * rand() );

	}
	if ( seed % 3 === 0 ) {

		// a few blossoms, as dabs of pure colour
		const col = seed % 2 ? K.blossom : K.blossomW;
		for ( let i = 0; i < 7; i ++ ) {

			const a = rand() * TAU, e = rnd( rand, 0.25, 1.1 );
			const d = [ Math.cos( a ) * Math.cos( e ), Math.sin( e ), Math.sin( a ) * Math.cos( e ) ];
			fleck( g, [ d[ 0 ] * R * 1.02, R * 0.66 + d[ 1 ] * R * 0.84, d[ 2 ] * R * 1.02 ], d, 0.06, col );

		}

	}
	return g.done();

}

function buildFern( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const fam = seed % 3;
	const lo = fam === 1 ? K.tealLo : K.fernLo, mid = fam === 1 ? K.teal : K.fern, hi = fam === 1 ? K.tealHi : fam === 2 ? K.sun : K.fernHi;
	const nF = lod ? 4 : 7, y0 = rand() * TAU;
	for ( let i = 0; i < nF; i ++ ) {

		const len = rnd( rand, 0.9, 1.35 );
		frond( g, {
			base: [ 0, 0.04, 0 ], yaw: y0 + i * TAU / nF + ( rand() - 0.5 ) * 0.4, elev: rnd( rand, 0.72, 1.08 ), len, width: lod ? 0.32 : 0.21, segs: lod ? 2 : 4,
			droop: len * rnd( rand, 0.34, 0.6 ), fold: 0.2, teeth: lod ? 0.25 : 0.5, cBase: mixC( lo, mid, 0.35 ), cTip: mixC( mid, hi, 0.4 + 0.6 * rand() ),
			sway0: 0.01, sway1: 0.16, leaf: 0.6, ao0: 0.45, phase: rand(),
		} );

	}
	return g.done();

}

// a tuft of blades: n blades leaning outward from a small foot
function tuft( g, rand, o ) {

	const a0 = rand() * TAU;
	for ( let i = 0; i < o.n; i ++ ) {

		const a = a0 + i * TAU / o.n + ( rand() - 0.5 ) * 0.7;
		const d = o.foot * Math.sqrt( rand() );
		const tall = i < o.tall;
		const h = ( tall ? rnd( rand, 0.8, 1 ) : rnd( rand, 0.45, 0.75 ) ) * o.h;
		blade( g, {
			root: [ Math.cos( a ) * d, - 0.02, Math.sin( a ) * d ], dir: a + ( rand() - 0.5 ) * 0.5, h, w: o.w * rnd( rand, 0.8, 1.2 ),
			bend: h * rnd( rand, o.bend * 0.5, o.bend ), segs: tall ? o.segs : 1, cBase: o.cBase, cTip: mixC( o.cTip, o.cTip2 ?? o.cTip, rand() ),
			sway: o.sway * h, leaf: 0.5, phase: rand(), nUp: o.nUp,
		} );

	}

}

function buildSedge( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	tuft( g, rand, { n: lod ? 5 : 9, tall: lod ? 0 : 3, foot: 0.12, h: 0.92, w: lod ? 0.085 : 0.05, bend: 0.42, segs: 2, cBase: K.sedgeLo, cTip: K.sedge, cTip2: seed % 2 ? K.sedgeHi : K.sedge, sway: 0.2 } );
	return g.done();

}

function buildReed( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	tuft( g, rand, { n: lod ? 6 : 10, tall: lod ? 0 : 5, foot: 0.42, h: 2.3, w: lod ? 0.1 : 0.055, bend: 0.22, segs: 2, cBase: K.reedLo, cTip: K.reed, cTip2: K.reedHi, sway: 0.16, nUp: 0.55 } );
	if ( ! lod ) {

		for ( let i = 0; i < 3; i ++ ) {

			const a = rand() * TAU, d = 0.3 * rand(), h = rnd( rand, 1.5, 2.1 );
			const x = Math.cos( a ) * d, z = Math.sin( a ) * d;
			tube( g, [ { p: [ x, 0, z ], r: 0.016, c: K.reedLo, ao: 0.5 }, { p: [ x + 0.04, h, z ], r: 0.012, c: K.reed, sway: 0.3 } ], 3 );
			tube( g, [ { p: [ x + 0.04, h, z ], r: 0.042, c: K.cattail, sway: 0.3 }, { p: [ x + 0.05, h + 0.24, z ], r: 0.04, c: mulC( K.cattail, 1.25 ), sway: 0.36 } ], 3, { cap: true } );

		}

	}
	return g.done();

}

function buildLily( seed, lod ) {

	const rand = mulberry32( seed ), g = new Paint();
	const nP = lod ? 3 : 5;
	let fx = 0, fz = 0;
	for ( let i = 0; i < nP; i ++ ) {

		const a = rand() * TAU, d = i === 0 ? 0 : rnd( rand, 0.45, 1.15 ), r = rnd( rand, 0.3, 0.52 );
		const c = [ Math.cos( a ) * d, 0.018 + i * 0.004, Math.sin( a ) * d ];
		pad( g, c, r, rand() * TAU, lod ? 5 : 7, mixC( K.lily, K.lilyHi, 0.5 + 0.5 * rand() ), mulC( K.lily, 0.85 + 0.2 * rand() ), rand() );
		if ( i === 1 ) {

			fx = c[ 0 ] + r * 0.5;
			fz = c[ 2 ] + r * 0.3;

		}

	}
	if ( ! lod ) {

		// a lotus: a cup of six petals
		const col = seed % 2 ? K.petalW : K.petal;
		const base = g.v( [ fx, 0.03, fz ], [ 0, 1, 0 ], mulC( col, 0.8 ), 0.02, 0.6, 0.9, 0 );
		const tips = [];
		for ( let i = 0; i <= 6; i ++ ) {

			const a = i * TAU / 6, rr = i % 2 ? 0.15 : 0.11;
			tips.push( g.v( [ fx + Math.cos( a ) * rr, 0.15 + ( i % 2 ) * 0.03, fz + Math.sin( a ) * rr ], [ Math.cos( a ) * 0.5, 0.85, Math.sin( a ) * 0.5 ], col, 0.03, 0.6, 1, 0 ) );

		}
		for ( let i = 0; i < 6; i ++ ) g.tri( base, tips[ i ], tips[ i + 1 ] );
		fleck( g, [ fx, 0.09, fz ], [ 0, 1, 0 ], 0.04, K.pollen );

	}
	return g.done();

}

// horsetails: jointed stalks with whorls of needle leaves
function buildCalamites( seed ) {

	const rand = mulberry32( seed ), g = new Paint();
	for ( let i = 0; i < 4; i ++ ) {

		const a = rand() * TAU, d = 0.34 * Math.sqrt( rand() ), h = rnd( rand, 1.1, 1.9 );
		const x = Math.cos( a ) * d, z = Math.sin( a ) * d, lx = ( rand() - 0.5 ) * 0.2, lz = ( rand() - 0.5 ) * 0.2;
		tube( g, [ { p: [ x, - 0.05, z ], r: 0.036, c: K.horsetailLo, ao: 0.5 }, { p: [ x + lx, h, z + lz ], r: 0.014, c: K.horsetail, sway: 0.22 } ], 3, { cap: true } );
		for ( const t of [ 0.45, 0.75 ] ) {

			const w0 = rand() * TAU;
			for ( let k = 0; k < 3; k ++ ) {

				blade( g, { root: [ x + lx * t, h * t, z + lz * t ], dir: w0 + k * TAU / 3, h: 0.2, w: 0.022, bend: 0.2, segs: 1, cBase: K.horsetailLo, cTip: K.horsetail, sway: 0.25 + 0.1 * t, leaf: 0.5, phase: rand(), ao0: 0.9 } );

			}

		}

	}
	return g.done();

}

function buildKnees( seed ) {

	const rand = mulberry32( seed ), g = new Paint();
	for ( let i = 0; i < 6; i ++ ) {

		const a = rand() * TAU, d = 0.7 * Math.sqrt( rand() ), h = rnd( rand, 0.25, 0.68 ), r = rnd( rand, 0.07, 0.12 );
		const x = Math.cos( a ) * d, z = Math.sin( a ) * d;
		tube( g, [ { p: [ x, - 0.12, z ], r, c: K.cypBarkLo, ao: 0.45 }, { p: [ x + ( rand() - 0.5 ) * 0.06, h, z + ( rand() - 0.5 ) * 0.06 ], r: r * 0.3, c: K.cypBark, ao: 1 } ], 3, { cap: true } );

	}
	return g.done();

}

function buildLog( seed ) {

	const rand = mulberry32( seed ), g = new Paint();
	const L = rnd( rand, 3, 4.2 ), r = rnd( rand, 0.26, 0.33 ), sag = rnd( rand, 0.05, 0.18 );
	tube( g, [
		{ p: [ - L / 2, r * 0.8, 0 ], r, c: K.wood, ao: 0.75 },
		{ p: [ 0, r * 0.8 - sag, rnd( rand, - 0.15, 0.15 ) ], r: r * 0.94, c: mixC( K.woodLo, K.wood, 0.6 ), ao: 0.7 },
		{ p: [ L / 2, r * 0.74, 0 ], r: r * 0.8, c: K.wood, ao: 0.75 },
	], 6, { capFlat: [ K.woodCut, K.woodCut ] } );
	const bx = rnd( rand, - L * 0.2, L * 0.25 );
	tube( g, [ { p: [ bx, r, 0 ], r: 0.09, c: K.wood, ao: 0.8 }, { p: [ bx + 0.25, r + 0.55, rnd( rand, - 0.3, 0.3 ) ], r: 0.05, c: K.woodLo, ao: 1 } ], 3, { cap: true } );
	return g.done();

}

function buildBoulder( seed ) {

	const rand = mulberry32( seed ), g = new Paint();
	rock( g, [ 0, 0.3, 0 ], [ 1, 0.74, 0.86 ], rand );
	if ( seed % 5 < 2 ) rock( g, [ 0.85, 0.12, 0.3 ], [ 0.5, 0.4, 0.46 ], rand );
	return g.done();

}

function buildCoconut( seed ) {

	const rand = mulberry32( seed ), g = new Paint();
	blob( g, [ 0, 0.13, 0 ], [ 0.15, 0.17, 0.15 ], 0, { rand, top: K.coconut, bottom: mulC( K.coconut, 0.55 ), bump: 0.05, leaf: 0, ao0: 0.5 } );
	return g.done();

}

// ---------------------------------------------------------------------------------- grass (GrassCover)
// The tuft is painted in greys: the colour of the sward comes from each tuft's instance tint, the vertex
// colours only run the wash from a dark foot to a pale, warm tip.
export function buildGrassTuft( lod, seed = 11 ) {

	const rand = mulberry32( seed ), g = new Paint();
	const foot = [ 0.5, 0.56, 0.5 ], tip = [ 1.2, 1.14, 0.86 ], tip2 = [ 1.36, 1.24, 0.8 ];
	if ( lod === 0 ) tuft( g, rand, { n: 7, tall: 3, foot: 0.2, h: 1, w: 0.05, bend: 0.4, segs: 2, cBase: foot, cTip: tip, cTip2: tip2, sway: 0.24 } );
	else tuft( g, rand, { n: 3, tall: 0, foot: 0.24, h: 1.25, w: 0.15, bend: 0.5, segs: 1, cBase: foot, cTip: tip, cTip2: tip2, sway: 0.24 } );
	return g.done();

}

// ---------------------------------------------------------------------------------- registry
// species key (the key the scatter rules of IslandFlora.js write) -> seeds of its variants and its builder.
// lods: 3 = near / mid / far (trees), 2 = near / far (understory), 1 = one model (props).
export const SPECIES = {
	palm: { build: buildPalm, seeds: [ 211, 264, 317, 358 ], lods: 3 },
	tf: { build: buildTreeFern, seeds: [ 1402, 1419, 1438 ], lods: 3 },
	bl: { build: buildBroadleaf, seeds: [ 101, 138, 175 ], lods: 3 },
	ban: { build: buildBanana, seeds: [ 411, 439, 467 ], lods: 3 },
	mg: { build: buildMangrove, seeds: [ 1201, 1237, 1263 ], lods: 3 },
	cyp: { build: buildCypress, seeds: [ 1601, 1637, 1679 ], lods: 3 },
	snag: { build: buildSnag, seeds: [ 1301, 1318 ], lods: 3 },
	shrub: { build: buildShrub, seeds: [ 501, 536, 571 ], lods: 2 },
	fern: { build: buildFern, seeds: [ 601, 632, 666 ], lods: 2 },
	sedge: { build: buildSedge, seeds: [ 701, 734 ], lods: 2 },
	reed: { build: buildReed, seeds: [ 1101, 1132 ], lods: 2 },
	lily: { build: buildLily, seeds: [ 1151, 1177 ], lods: 2 },
	calamites: { build: buildCalamites, seeds: [ 801, 833 ], lods: 1 },
	knees: { build: buildKnees, seeds: [ 1501, 1533 ], lods: 1 },
	log: { build: buildLog, seeds: [ 1001, 1037 ], lods: 1 },
	boulder: { build: buildBoulder, seeds: [ 901, 937, 973 ], lods: 1 },
	coconut: { build: buildCoconut, seeds: [ 951 ], lods: 1 },
};

export function buildModel( species, variant, lod ) {

	const sp = SPECIES[ species ];
	return sp.build( sp.seeds[ variant % sp.seeds.length ], Math.min( lod, sp.lods - 1 ) );

}
