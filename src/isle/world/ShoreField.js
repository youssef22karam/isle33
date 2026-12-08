import { GRAVITY } from '../engine/render/Frame.js';

// Offline wave-propagation field for shoreline waves.
//
// Solves the Eikonal equation |grad T| = 1 / c(x) with the Fast Marching Method, where
// c = sqrt(g * depth) is the shallow-water wave speed (capped offshore). Sources are the
// domain borders initialized with a plane wave travelling along `swellDir`, so wave fronts
// refract naturally around headlands and align with the depth contours near the beach.
//
// Output texture (RGBA float, res x res over the terrain domain):
//   r = arrival time T (s), g,b = propagation direction * exposure (length = exposure 0..1),
//   a = arrival time at the nearest shoreline (extended onto land for swash timing)
//
// On LAND, r - a (x 1.5) is how far the swash has to travel to get there (m): the way over the sand from the
// still water line, plus what a rise in between costs it. The swash is judged against that as well as against
// the sand's own height, so it runs a wave's reach up a flat beach and no further, and never turns up in a
// hollow behind the berm (or among the trees) that no water has run into.

class MinHeap {

	constructor( cap ) {

		this.keys = new Float64Array( cap );
		this.vals = new Int32Array( cap );
		this.size = 0;

	}

	push( k, v ) {

		let i = this.size ++;
		const keys = this.keys, vals = this.vals;
		while ( i > 0 ) {

			const p = ( i - 1 ) >> 1;
			if ( keys[ p ] <= k ) break;
			keys[ i ] = keys[ p ]; vals[ i ] = vals[ p ];
			i = p;

		}

		keys[ i ] = k; vals[ i ] = v;

	}

	pop() {

		const keys = this.keys, vals = this.vals;
		const top = vals[ 0 ];
		const k = keys[ -- this.size ], v = vals[ this.size ];
		let i = 0;
		const n = this.size;
		while ( true ) {

			let c = 2 * i + 1;
			if ( c >= n ) break;
			if ( c + 1 < n && keys[ c + 1 ] < keys[ c ] ) c ++;
			if ( keys[ c ] >= k ) break;
			keys[ i ] = keys[ c ]; vals[ i ] = vals[ c ];
			i = c;

		}

		keys[ i ] = k; vals[ i ] = v;
		return top;

	}

}

// separable box blur of a res x res field, radius r cells (two passes of it are close to a gaussian)
function boxBlur( F, res, r ) {

	const tmp = new Float32Array( res * res ), w = 1 / ( 2 * r + 1 );
	const at = ( a, o, i, st ) => a[ o + Math.min( res - 1, Math.max( 0, i ) ) * st ];
	for ( let pass = 0; pass < 2; pass ++ ) {

		const src = pass ? tmp : F, dst = pass ? F : tmp;
		for ( let j = 0; j < res; j ++ ) {

			// pass 0 runs along rows, pass 1 along columns
			const o = pass ? j : j * res, st = pass ? res : 1;
			let sum = 0;
			for ( let i = - r; i <= r; i ++ ) sum += at( src, o, i, st );
			for ( let i = 0; i < res; i ++ ) {

				dst[ o + i * st ] = sum * w;
				sum += at( src, o, i + r + 1, st ) - at( src, o, i - r, st );

			}

		}

	}

}

export function computeShoreField( terrain, { res = 512, swellDir = [ 0, - 1 ], seaLevel = 0, maxDepth = 25, minDepth = 0.25, beachSlope = 0.066, swashReach = 64 } = {} ) {

	const size = terrain.size;
	const origin = terrain.origin;
	const h = size / res;
	const N = res * res;

	const depth = new Float32Array( N );
	const speed = new Float32Array( N );
	for ( let j = 0; j < res; j ++ ) {

		const z = origin + ( j + 0.5 ) * h;
		for ( let i = 0; i < res; i ++ ) {

			const x = origin + ( i + 0.5 ) * h;
			const d = seaLevel - terrain.heightAt( x, z );
			depth[ j * res + i ] = d;
			speed[ j * res + i ] = d > 0 ? Math.sqrt( GRAVITY * Math.min( Math.max( d, minDepth ), maxDepth ) ) : 0;

		}

	}

	const T = new Float32Array( N ).fill( Infinity );
	const state = new Uint8Array( N ); // 0 far, 1 trial, 2 known
	const heap = new MinHeap( N * 4 );
	const [ sdx, sdz ] = swellDir;
	const c0 = Math.sqrt( GRAVITY * maxDepth );

	// plane-wave initial condition on the border water cells
	for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

		if ( i !== 0 && j !== 0 && i !== res - 1 && j !== res - 1 ) continue;
		const k = j * res + i;
		if ( speed[ k ] <= 0 ) continue;
		const x = origin + ( i + 0.5 ) * h, z = origin + ( j + 0.5 ) * h;
		T[ k ] = ( x * sdx + z * sdz ) / c0 + size; // offset keeps T positive
		state[ k ] = 1;
		heap.push( T[ k ], k );

	}

	const solve = ( i, j ) => {

		const k = j * res + i;
		const c = speed[ k ];
		if ( c <= 0 ) return Infinity;
		const f = h / c;
		const tx = Math.min(
			i > 0 && state[ k - 1 ] === 2 ? T[ k - 1 ] : Infinity,
			i < res - 1 && state[ k + 1 ] === 2 ? T[ k + 1 ] : Infinity );
		const tz = Math.min(
			j > 0 && state[ k - res ] === 2 ? T[ k - res ] : Infinity,
			j < res - 1 && state[ k + res ] === 2 ? T[ k + res ] : Infinity );
		const a = Math.min( tx, tz ), b = Math.max( tx, tz );
		if ( ! isFinite( b ) || b - a >= f ) return a + f;
		return 0.5 * ( a + b + Math.sqrt( 2 * f * f - ( a - b ) * ( a - b ) ) );

	};

	while ( heap.size > 0 ) {

		const k = heap.pop();
		if ( state[ k ] === 2 ) continue;
		state[ k ] = 2;
		const i = k % res, j = ( k / res ) | 0;
		const nb = [ [ i - 1, j ], [ i + 1, j ], [ i, j - 1 ], [ i, j + 1 ] ];
		for ( const [ ni, nj ] of nb ) {

			if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
			const nk = nj * res + ni;
			if ( state[ nk ] === 2 || speed[ nk ] <= 0 ) continue;
			const t = solve( ni, nj );
			if ( t < T[ nk ] ) {

				T[ nk ] = t;
				state[ nk ] = 1;
				heap.push( t, nk );

			}

		}

	}

	// Extend a field onto land one ring of cells per pass (average of the known neighbours + inc).
	// Each pass reads the previous pass only: filling in place while scanning would let values from
	// far away (e.g. the other side of the island) sweep across the land in a single pass.
	const extend = ( F, passes, inc ) => {

		const prev = new Float32Array( N );
		for ( let pass = 0; pass < passes; pass ++ ) {

			prev.set( F );
			let changed = false;
			for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

				const k = j * res + i;
				if ( isFinite( prev[ k ] ) ) continue;
				let s = 0, n = 0;
				if ( i > 0 && isFinite( prev[ k - 1 ] ) ) { s += prev[ k - 1 ]; n ++; }
				if ( i < res - 1 && isFinite( prev[ k + 1 ] ) ) { s += prev[ k + 1 ]; n ++; }
				if ( j > 0 && isFinite( prev[ k - res ] ) ) { s += prev[ k - res ]; n ++; }
				if ( j < res - 1 && isFinite( prev[ k + res ] ) ) { s += prev[ k + res ]; n ++; }
				if ( n > 0 ) { F[ k ] = s / n + inc; changed = true; }

			}

			if ( ! changed ) break;

		}

	};

	// extend T onto land (so the swash zone has a continuous phase), continuing slowly up the beach
	const Tfilled = new Float32Array( T );
	extend( Tfilled, 24, h / 1.5 );

	// smooth to remove first-order FMM kinks (keeps phase monotonic)
	let Ts = Tfilled;
	for ( let it = 0; it < 3; it ++ ) {

		const out = new Float32Array( N );
		for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

			const k = j * res + i;
			if ( ! isFinite( Ts[ k ] ) ) { out[ k ] = Ts[ k ]; continue; }
			let s = Ts[ k ] * 4, w = 4;
			for ( const [ di, dj ] of [ [ - 1, 0 ], [ 1, 0 ], [ 0, - 1 ], [ 0, 1 ] ] ) {

				const ni = i + di, nj = j + dj;
				if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
				const v = Ts[ nj * res + ni ];
				if ( isFinite( v ) ) { s += v; w ++; }

			}

			out[ k ] = s / w;

		}

		Ts = out;

	}

	// arrival time at the nearest shoreline, extended unchanged onto land (swash timing). In the water it is the
	// (smoothed) arrival time itself, so "how far inland" below is exactly 0 everywhere the sea stands.
	const isSea = ( k ) => speed[ k ] > 0 && isFinite( T[ k ] );
	const Tshore = new Float32Array( N ).fill( Infinity );
	for ( let k = 0; k < N; k ++ ) if ( isSea( k ) ) Tshore[ k ] = Ts[ k ];
	extend( Tshore, 40, 0 );

	// ---- how far the swash has to travel to reach a land cell (m)
	// A shortest-path walk from the still water line over the land. Its cost is the way travelled, never less
	// than the height of the ground under it at the beach's nominal slope: on a beach steeper than that the
	// height rules (as the shader's own exact comparison does, pixel by pixel), on a flatter one the distance —
	// a wave does not flood a wide flat merely because it is low — and ground behind a rise costs what the
	// rise cost: a hollow behind the berm stays dry until the berm itself is overrun.
	// What is stored leaves the cell's OWN height out (the shader has it exactly): the way there, plus what a
	// higher rise on that way adds. Next to the water that is just the distance, so the phase of the waves
	// standing against a cliff is as smooth as ever.
	const cost = new Float32Array( N ).fill( Infinity );
	const way = new Float32Array( N );
	const rise = new Float32Array( N );
	const settled = new Uint8Array( N );
	const NB8 = [ [ - 1, 0, 1 ], [ 1, 0, 1 ], [ 0, - 1, 1 ], [ 0, 1, 1 ], [ - 1, - 1, Math.SQRT2 ], [ 1, - 1, Math.SQRT2 ], [ - 1, 1, Math.SQRT2 ], [ 1, 1, Math.SQRT2 ] ];
	const up = ( k ) => Math.max( - depth[ k ], 0 );
	heap.size = 0;
	for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

		const k = j * res + i;
		if ( isSea( k ) ) continue;
		const hl = up( k );
		let d0 = Infinity;
		for ( const [ di, dj, w ] of NB8 ) {

			const ni = i + di, nj = j + dj;
			if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
			const nk = nj * res + ni;
			if ( ! isSea( nk ) ) continue;
			// where the still water line crosses between the two cell centres
			d0 = Math.min( d0, w * h * hl / ( hl + Math.max( depth[ nk ], 1e-3 ) ) );

		}

		if ( d0 === Infinity ) continue;
		cost[ k ] = Math.max( d0, hl / beachSlope );
		way[ k ] = d0;
		rise[ k ] = hl;
		heap.push( cost[ k ], k );

	}

	while ( heap.size > 0 ) {

		const k = heap.pop();
		if ( settled[ k ] ) continue;
		settled[ k ] = 1;
		if ( cost[ k ] > swashReach ) continue;
		const i = k % res, j = ( k / res ) | 0;
		for ( const [ di, dj, w ] of NB8 ) {

			const ni = i + di, nj = j + dj;
			if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
			const nk = nj * res + ni;
			if ( settled[ nk ] || isSea( nk ) ) continue;
			const hn = up( nk );
			const c = Math.max( cost[ k ] + w * h, hn / beachSlope );
			if ( c < cost[ nk ] ) {

				cost[ nk ] = c;
				way[ nk ] = way[ k ] + w * h;
				rise[ nk ] = Math.max( rise[ k ], hn );
				heap.push( c, nk );

			}

		}

	}

	const inlandOf = ( k ) => Math.min( cost[ k ], way[ k ] + ( rise[ k ] - up( k ) ) / beachSlope, swashReach * 1.5 );

	// ---- fresh water: how much of the sea's swell is left, as a smooth field
	// (the body codes come in blocks; read cell by cell they ended the surf on a ruled line across a river's
	// mouth. Blurred over some ten metres the breakers fade out as they run into the estuary instead.)
	const inlandBody = terrain.fBody || null, inlandRes = terrain.res;
	let shelter = null;
	if ( inlandBody ) {

		shelter = new Float32Array( N );
		let any = false;
		for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

			const b = inlandBody[ Math.min( inlandRes - 1, Math.floor( ( j + 0.5 ) / res * inlandRes ) ) * inlandRes + Math.min( inlandRes - 1, Math.floor( ( i + 0.5 ) / res * inlandRes ) ) ];
			if ( b >= 2 ) { shelter[ j * res + i ] = b === 6 ? 0.35 : 1; any = true; }

		}

		if ( any ) { const r = Math.max( 1, Math.round( 9 / h ) ); boxBlur( shelter, res, r ); boxBlur( shelter, res, r ); }
		else shelter = null;

	}

	// directions + exposure
	const data = new Float32Array( N * 4 );
	const sl = Math.hypot( sdx, sdz );
	for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

		const k = j * res + i;
		const t = Ts[ k ];
		const g = ( a, b ) => ( isFinite( a ) && isFinite( b ) ) ? ( a - b ) : 0;
		const tl = i > 0 ? Ts[ k - 1 ] : t, tr = i < res - 1 ? Ts[ k + 1 ] : t;
		const td = j > 0 ? Ts[ k - res ] : t, tu = j < res - 1 ? Ts[ k + res ] : t;
		let gx = g( tr, tl ), gz = g( tu, td );
		if ( gx === 0 && isFinite( tr ) && isFinite( t ) ) gx = tr - t;
		if ( gz === 0 && isFinite( tu ) && isFinite( t ) ) gz = tu - t;
		const len = Math.hypot( gx, gz ) || 1;
		const dx = gx / len, dz = gz / len;
		// exposure: how directly the local wave direction faces the incoming swell
		const align = ( dx * sdx + dz * sdz ) / sl;
		let exposure = Math.min( 1, Math.max( 0.02, align * 1.4 + 0.1 ) );
		// lakes, rivers and wetlands are sheltered fresh water: the swell never reaches them, so no surf,
		// breakers or swash on their shores. An estuary keeps a little, and the surf dies out INTO it.
		if ( shelter ) {

			const m = shelter[ k ];
			if ( m > 0 ) {

				const u = Math.min( 1, Math.max( 0, ( m - 0.04 ) / 0.58 ) ), open = 1 - u * u * ( 3 - 2 * u );
				exposure = Math.max( 0.003, exposure * open * open );

			}

		}

		// direction scaled by exposure (length = exposure), alpha = shoreline arrival time
		// (land: the shoreline's arrival time + the swash's way there at 1.5 m/s — see above)
		const sea = isSea( k );
		const landT = ! sea && cost[ k ] < Infinity && isFinite( Tshore[ k ] ) ? Tshore[ k ] + inlandOf( k ) / 1.5 : Infinity;
		const t0 = sea ? t : landT;
		data[ k * 4 ] = isFinite( t0 ) ? t0 : 1e5;
		// (a cell with no arrival time carries no wave: nothing bleeds out of it into its neighbours)
		const live = isFinite( t0 ) ? exposure : 0;
		data[ k * 4 + 1 ] = dx * live;
		data[ k * 4 + 2 ] = dz * live;
		data[ k * 4 + 3 ] = isFinite( Tshore[ k ] ) ? Tshore[ k ] : ( isFinite( t ) ? t : 1e5 );

	}

	return { data, res, cellSize: h, origin, size, depth };

}
