// The waves, as WGSL: the open sea's Gerstner trains and the surf that runs up the beach. Numbers: SeaState.js.
//
//   seaDisplace( p, depth, spacing )   vertex: where the trains move the water parcel that rests at p. Each train
//                                      is dropped where the mesh there is too coarse to carry it (spacing), dies
//                                      out toward the beach over its own shoaling depth, and the sum is held to
//                                      a share of the water's depth: the bed is never uncovered.
//   seaSurface( p, depth, foot )       fragment: the same trains' exact slope at p, the Jacobian of their
//                                      horizontal motion (crests about to fold: whitecaps) and the slope
//                                      variance the pixel can no longer show (comes back as roughness).
//   seaDisplaceV / seaSurfaceF         the same surface as the two above, shared out between the mesh and the
//                                      pixels: the long trains' slope is summed by the vertices that take their
//                                      sines anyway and carried to the pixels, which add only the short trains
//                                      (next to the eye: none). These two are what the sheets draw with.
//   shoreWave( p, depth, detail )      Tidewater's shore wave (ocean/ShoreWaves.js, term for term): phase from
//                                      the baked travel-time field, sets, Green's-law shoaling, breaking at
//                                      H > gamma d, the plunging face, the bore. detail: also its slope, its
//                                      whitewater and the lace a bore leaves behind (fragment).
//   shoreSwashAt( p, y )               the thin sheet that runs up the sand and drains back, at a point of the
//                                      GROUND: its thickness and leading edge, the foam riding that edge, and
//                                      the trail the last three waves left: wet sand drying over half a
//                                      minute, its sheen, and the foam line stranded at each wave's high-water mark.
//
// Everything is a closed-form function of place and of one clock: nothing is simulated, so nothing can appear
// out of nowhere, and the surf is the same from every angle and at every frame rate.
import { SEA_N, SEA_WAVES, SEA_TROUGH_SHARE, SHORE, SHORE_INVALID, GRAV } from './SeaState.js';
const f = ( x ) => Number( x ).toFixed( 6 );
export const WAVES_WGSL = /* wgsl */`
const SEA_N: i32 = ${ SEA_N };
// 1.0 for the wind sea's trains, 0.0 for the swell's (SeaState.js SEA_WAVES, in list order): the distance
// band in seaSurface / seaSurfaceF retires the wind sea's trains per pixel, never the swell's
const SEA_WIND: array<f32, ${ SEA_N }> = array<f32, ${ SEA_N }>( ${ SEA_WAVES.map( ( w ) => w.sys === 1 ? '1.0' : '0.0' ).join( ', ' ) } );
const SEA_TROUGH: f32 = ${ f( SEA_TROUGH_SHARE ) };
const SHORE_G: f32 = ${ f( GRAV ) };
const SHORE_TAU: f32 = 6.283185307;
const SHORE_HALF_PI: f32 = 1.570796327;
const SHORE_SLOPE: f32 = ${ f( SHORE.beachSlope ) };
const SHORE_UP: f32 = ${ f( SHORE.swashUp ) };
const SHORE_DOWN: f32 = ${ f( SHORE.swashDown ) };
const SHORE_DEEP: f32 = ${ f( SHORE.deep ) };
const SHORE_WRAP: f32 = ${ f( SHORE.wrap ) };
const SHORE_INVALID: f32 = ${ f( SHORE_INVALID ) };
const SHORE_RUNUP_K: f32 = ${ f( 1 / ( SHORE.runupMax * SHORE.runupMax ) ) };
// No trough takes more than this share of the still water's depth (from SEA_FLOOR_FROM .. SEA_FLOOR_FULL m of
// water on; on the lower beach face the backwash may draw the sea right off the sand — the swash film covers it)
fn seaTroughFloor( y: f32, depth: f32 ) -> f32 {
	return max( y, -max( depth, 0.0 ) * mix( 4.0, ${ f( 0.8 ) }, smoothstep( 0.6, 1.6, depth ) ) );
}

// ================================================================ the open sea: Gerstner trains
// water.waveA[ i ] = ( kx, kz, phase, amplitude m ), water.waveB[ i ] = ( length m, shoaling depth m,
// chop * amplitude / k, amplitude * k ) — written each frame by WaterSheets._advance, whose surfaceAt() is the
// processor's copy of this function.
fn seaDisplace( p: vec2f, depth: f32, spacing: f32 ) -> vec3f {
	var d = vec3f( 0.0 );
	var sumA = 0.0;
	for ( var i = 0; i < SEA_N; i++ ) {
		let A = water.waveA[ i ];
		let B = water.waveB[ i ];
		let att = smoothstep( 0.0, B.y, depth );
		let w = att * smoothstep( 2.5, 6.0, B.x / spacing );
		let th = dot( p, A.xy ) + A.z;
		let s = sin( th ) * B.z * w;
		d += vec3f( -A.x * s, A.w * cos( th ) * w, -A.y * s );
		sumA += A.w * att;
	}
	return d * min( 1.0, SEA_TROUGH * max( depth, 0.0 ) / ( sumA + 1e-3 ) );
}
struct SeaSurf { slope: vec2f, jac: f32, lost: f32, height: f32 };
fn seaSurface( p: vec2f, depth: f32, foot: f32 ) -> SeaSurf {
	var h = vec2f( 0.0 );
	var sxx = 0.0;
	var szz = 0.0;
	var sxz = 0.0;
	var sumA = 0.0;
	var lost = 0.0;
	var y = 0.0;
	// the wind sea is a near thing: inside ~90 m a pixel draws all of it, by ~150 m none of it — what it
	// stops drawing goes to 'lost' below, so the total slope variance (and the trough limiter, which reads
	// sumA only) is the same on both sides of the band. The swell's trains run at every distance.
	let farK = smoothstep( 90.0, 150.0, length( p - frame.cameraPos.xz ) );
	for ( var i = 0; i < SEA_N; i++ ) {
		let A = water.waveA[ i ];
		let B = water.waveB[ i ];
		let att = smoothstep( 0.0, B.y, depth );
		// a train shorter than a few pixels is not drawn as a slope: it is roughness
		let px = 1.0 - smoothstep( 0.25, 0.9, foot / B.x );
		let keep = 1.0 - farK * SEA_WIND[ i ];
		let th = dot( p, A.xy ) + A.z;
		let sn = sin( th );
		let cs = cos( th );
		let w = att * px * keep;
		h -= A.xy * ( A.w * sn * w );
		let q = B.z * cs * w;
		sxx += A.x * A.x * q;
		szz += A.y * A.y * q;
		sxz += A.x * A.y * q;
		sumA += A.w * att;
		lost += 0.5 * B.w * B.w * att * att * ( 1.0 - px * px * keep * keep );
		y += A.w * cs * att;
	}
	let lim = min( 1.0, SEA_TROUGH * max( depth, 0.0 ) / ( sumA + 1e-3 ) );
	h *= lim;
	sxx *= lim;
	szz *= lim;
	sxz *= lim;
	var o: SeaSurf;
	o.jac = ( 1.0 - sxx ) * ( 1.0 - szz ) - sxz * sxz;
	// the normal of the displaced surface is ( -hx ( 1 - szz ) - hz sxz, jac, -hz ( 1 - sxx ) - hx sxz )
	o.slope = vec2f( h.x * ( 1.0 - szz ) + h.y * sxz, h.y * ( 1.0 - sxx ) + h.x * sxz ) / max( o.jac, 0.2 );
	o.lost = lost * lim * lim;
	o.height = y * lim;
	return o;
}

// ---------------------------------------------------------------- the same surface, shared out between the mesh and the pixels
// A pixel of the sea used to take the sine and the cosine of all SEA_N trains to find its own slope — on every
// pixel of the water, every frame — although the vertices round it (a few centimetres apart next to the eye) had
// just taken the very same ones to move it. So the slope is shared out. A train long enough to have SEA_VTX_FULL
// vertices along each of its waves is the MESH's: the vertex stage sums its part of the height's gradient ( h )
// and of the gradient of the sideways motion ( s: xx, zz, xz ) from the sines it takes anyway, and the rasteriser
// carries the sums to the pixels. A train with fewer than SEA_VTX_FROM is the PIXEL's, as before. Between the two
// they hand over. Mesh share + pixel share is seaSurface()'s sum, train for train (tools/water-check.mjs holds
// one against the other); what it saves is nearly all of the open sea's cost per pixel.
const SEA_VTX_FROM: f32 = 10.0;
const SEA_VTX_FULL: f32 = 20.0;
struct SeaVert { d: vec3f, h: vec2f, s: vec3f, lim: f32 };
// vertex: seaDisplace() — the same parcel — and the mesh's share of the slope. lim: the trough limiter.
fn seaDisplaceV( p: vec2f, depth: f32, spacing: f32 ) -> SeaVert {
	var d = vec3f( 0.0 );
	var h = vec2f( 0.0 );
	var s = vec3f( 0.0 );
	var sumA = 0.0;
	for ( var i = 0; i < SEA_N; i++ ) {
		let A = water.waveA[ i ];
		let B = water.waveB[ i ];
		let att = smoothstep( 0.0, B.y, depth );
		sumA += A.w * att;
		let r = B.x / spacing;
		// (a train this mesh is too coarse to move: nothing to carry either — it is all the pixels')
		if ( r <= 2.5 ) { continue; }
		let w = att * smoothstep( 2.5, 6.0, r );
		let th = dot( p, A.xy ) + A.z;
		let sn = sin( th );
		let cs = cos( th );
		let sd = sn * B.z * w;
		d += vec3f( -A.x * sd, A.w * cs * w, -A.y * sd );
		let wv = att * smoothstep( SEA_VTX_FROM, SEA_VTX_FULL, r );
		h -= A.xy * ( A.w * sn * wv );
		s += vec3f( A.x * A.x, A.y * A.y, A.x * A.y ) * ( B.z * cs * wv );
	}
	var o: SeaVert;
	o.lim = min( 1.0, SEA_TROUGH * max( depth, 0.0 ) / ( sumA + 1e-3 ) );
	o.d = d * o.lim;
	o.h = h * o.lim;
	o.s = s * o.lim;
	return o;
}
// fragment: the pixels' share, added to the mesh's ( vH, vS, lim: seaDisplaceV's h, s and lim, interpolated ).
// The trains are listed longest first (SeaState.js), so the walk starts at the short end and stops at the first
// train that is all the mesh's and that this pixel shows whole — every longer one is too. Next to the eye that
// is at once: those pixels take no sine at all.
fn seaSurfaceF( p: vec2f, depth: f32, foot: f32, spacing: f32, vH: vec2f, vS: vec3f, lim: f32 ) -> SeaSurf {
	var h = vec2f( 0.0 );
	var s = vec3f( 0.0 );
	var lost = 0.0;
	let whole = max( SEA_VTX_FULL * spacing, 4.0 * foot );
	// the same distance band as seaSurface's: the wind sea's trains fade out of the pixels' share between
	// ~90 m and ~150 m (their variance lands in 'lost', so roughness and the limiter see no step), and past
	// the band a wind train's weight is exactly 0 — the loop's continue skips its sine and cosine outright.
	// The swell's trains, and the mesh's carried share ( vH, vS ), are untouched at every distance.
	let farK = smoothstep( 90.0, 150.0, length( p - frame.cameraPos.xz ) );
	for ( var i = SEA_N - 1; i >= 0; i-- ) {
		let B = water.waveB[ i ];
		if ( B.x >= whole ) { break; }
		let att = smoothstep( 0.0, B.y, depth );
		// a train shorter than a few pixels is not drawn as a slope: it is roughness
		let px = 1.0 - smoothstep( 0.25, 0.9, foot / B.x );
		// what of this train the mesh does not carry here
		let mine = 1.0 - smoothstep( SEA_VTX_FROM, SEA_VTX_FULL, B.x / spacing );
		let keep = 1.0 - farK * SEA_WIND[ i ];
		lost += 0.5 * B.w * B.w * att * att * ( 1.0 - px * px * keep * keep ) * mine;
		let w = att * px * mine * keep;
		if ( w <= 0.0 ) { continue; }
		let A = water.waveA[ i ];
		let th = dot( p, A.xy ) + A.z;
		let sn = sin( th );
		let cs = cos( th );
		h -= A.xy * ( A.w * sn * w );
		s += vec3f( A.x * A.x, A.y * A.y, A.x * A.y ) * ( B.z * cs * w );
	}
	h = h * lim + vH;
	s = s * lim + vS;
	var o: SeaSurf;
	o.jac = ( 1.0 - s.x ) * ( 1.0 - s.y ) - s.z * s.z;
	// the normal of the displaced surface is ( -hx ( 1 - szz ) - hz sxz, jac, -hz ( 1 - sxx ) - hx sxz )
	o.slope = vec2f( h.x * ( 1.0 - s.y ) + h.y * s.z, h.y * ( 1.0 - s.x ) + h.x * s.z ) / max( o.jac, 0.2 );
	o.lost = lost * lim * lim;
	o.height = 0.0;
	return o;
}

// ================================================================ the surf: Tidewater's shore waves
// water.shoreA = ( period s, offshore amplitude m, variation, gamma ), shoreB = ( break span, curl, run-up,
// enabled ), shoreC = ( clock s, origin x, origin z, highest swash m ), shoreD = ( half a shore-field cell m, drying s, the swell's crest axis x, z )
struct ShoreBreak {
	db: f32, b: f32, Ash: f32, p: f32, meanP: f32, crestPeak: f32, yc: f32, yt: f32,
	H: f32, wBore: f32, Xi: f32, Hb: f32, ycB: f32, ytB: f32, Xc: f32, Wt: f32,
};
struct ShoreXY { x: f32, y: f32, face: f32 };
struct ShorePhase { T: f32, Ts: f32, dir: vec2f, exposure: f32, along: f32, s: f32, bar: vec2f };
struct ShoreWave { x: f32, y: f32, env: f32, lam: f32, u: f32, dir: vec2f, slope: f32, foam: f32, face: f32, trail: f32 };
struct ShoreSwash { thick: f32, front: f32, tau: f32, foam: f32, wet: f32, gloss: f32, mark: f32 };

// per-wave random number. (Not Tidewater's fract( sin( x ) * 43758 ): that one depends on the last bits of the
// sine, so a 32-bit shader and the 64-bit physics would disagree on how tall each wave is. This one is exact in both.)
fn shoreHash1( x: f32 ) -> f32 { return fract( x * 0.6180339887 + 0.371 ); }
// the wave number, wrapped: every per-wave value repeats after SHORE_WRAP waves, so the clock may wrap too
fn shoreWrap( m: f32 ) -> f32 { return m - SHORE_WRAP * floor( m / SHORE_WRAP ); }

// Bathymetry along the beach that the travel-time field doesn't resolve: a bar with rip channels cut through
// it every ~100 m. ( 1 over the bar, less in a channel; the channel mask )
fn shoreBar( along: f32 ) -> vec2f {
	let w = sin( along * 0.021 + 1.9 ) * 1.4 + sin( along * 0.009 + 0.3 ) * 0.9;
	let r = sin( along * 0.059 + w );
	let width = 0.8 + sin( along * 0.017 + 4.1 ) * 0.08;
	let rip = smoothstep( width, 0.985, r );
	let bar = 0.9 + ( sin( along * 0.031 + 7.3 ) * 0.6 + sin( along * 0.083 + 1.1 ) * 0.4 ) * 0.14;
	return vec2f( bar * ( 1.0 - rip * 0.58 ), rip );
}
// along-shore phase wobble (in periods): crests bend over the uneven bottom
// (...B: with the bar of this place already worked out — a pixel asks for it once, not once per function)
fn shoreWobbleB( along: f32, rip: f32 ) -> f32 {
	return sin( along * 0.029 + 0.7 ) * 0.07 + sin( along * 0.083 + 2.1 ) * 0.035
		+ sin( along * 0.19 + 0.4 ) * 0.022 + sin( along * 0.37 + 2.6 ) * 0.011
		+ rip * 0.045;
}
fn shoreWobble( along: f32 ) -> f32 { return shoreWobbleB( along, shoreBar( along ).y ); }
// height of wave m at a place along the beach: sets of ~7 with the larger ones in the middle, per-wave
// randomness, and peaks ~40-50 m wide with lower shoulders, so a wave peels instead of closing out
fn shoreWaveAmpB( m0: f32, along: f32, bar: f32 ) -> f32 {
	let m = shoreWrap( m0 );
	let waveSet = abs( sin( m * ${ f( Math.PI / 7 ) } ) ) * 0.6 + 0.55;
	let rnd = ( shoreHash1( m ) - 0.5 ) * 2.0;
	let warp = sin( along * 0.016 + m * 0.9 ) * 1.6;
	let a1 = sin( along * 0.062 + m * 1.7 + warp );
	let a2 = sin( along * 0.13 + m * 4.1 + 1.3 - warp * 0.7 );
	let a3 = sin( along * 0.29 + m * 2.3 + warp * 0.5 ) * 0.6 + sin( along * 0.47 + m * 5.9 + 0.8 ) * 0.4;
	let alongV = a1 * 0.6 + a2 * 0.4 + a3 * 0.28;
	let v = water.shoreA.z;
	return max( water.shoreA.y * waveSet * ( 1.0 + rnd * v * 0.5 + alongV * v * 0.7 ) * bar, 0.02 );
}
fn shoreWaveAmp( m0: f32, along: f32 ) -> f32 { return shoreWaveAmpB( m0, along, shoreBar( along ).x ); }
fn shoreBreakParams( A: f32, d: f32 ) -> ShoreBreak {
	var P: ShoreBreak;
	// break depth for this wave (Green's law shoaling, H = gamma d)
	P.db = pow( A * 3.556 / water.shoreA.w, 0.8 );
	P.b = ( P.db - d ) / ( P.db * water.shoreB.x ); // < 0 shoaling, 0..1 plunging, > 1 bore
	let shoal = pow( 10.0 / clamp( d, 0.35, 10.0 ), 0.25 );
	P.Ash = A * shoal;
	P.p = mix( 1.0, 3.0, smoothstep( -2.5, 0.0, P.b ) );
	P.meanP = 1.0 / sqrt( ( P.p + 0.25 ) * PI );
	P.crestPeak = 1.0 + smoothstep( -1.0, 0.3, P.b ) * 0.22;
	P.yc = P.Ash * 2.0 * ( 1.0 - P.meanP ) * P.crestPeak; // crest height
	P.yt = P.Ash * -2.0 * P.meanP * P.crestPeak; // trough level
	P.H = P.yc - P.yt;
	P.wBore = smoothstep( 0.85, 1.35, P.b );
	P.Xi = P.H * 0.8; // lip throw at impact
	// bore height, limited by the depth and fading out in the last few decimetres
	P.Hb = min( P.H * 0.6, max( d, 0.0 ) * 0.75 ) * ( smoothstep( 0.0, 0.3, d ) * 0.7 + 0.3 );
	P.ycB = mix( P.yc, P.yt * 0.6 + P.Hb, P.wBore );
	P.ytB = mix( P.yt, P.yt * 0.6, P.wBore );
	P.Xc = mix( 0.0, P.Xi - P.Hb * 0.55, P.wBore ) * smoothstep( 0.03, 0.3, P.Hb );
	P.Wt = mix( P.H * mix( 0.25, 0.55, smoothstep( 0.1, 0.9, P.b ) ), P.Hb * 0.6 + 0.08, P.wBore );
	return P;
}
// whitewater over the face after the plunge: s = 0 at the crest .. 1 at the foot of the face
fn shoreFaceFill( b: f32, s: f32 ) -> f32 {
	let k = ( 1.0 - s ) * 0.45;
	return smoothstep( k + 0.9, k + 1.08, b );
}
// Whitewater made by the breaking wave at xi (m shoreward of the crest's rest position): nothing while the lip
// is in the air; it appears where the lip lands and spreads; the collapsed tube becomes the roller.
fn shoreWhitewater( xi: f32, lam: f32, P: ShoreBreak ) -> f32 {
	let landed = smoothstep( 0.86, 0.99, P.b );
	let spread = sat( ( P.b - 0.9 ) / 0.45 );
	let reach = max( P.Xi * 0.25 + spread * ( P.Xi * 0.9 + 1.0 ), 1e-3 );
	let impact = landed * ( 1.0 - smoothstep( reach * 0.6, reach, abs( xi - P.Xi ) ) ) * ( 1.0 - smoothstep( 1.4, 1.9, P.b ) );
	let toe = P.Xc + P.Wt;
	let faceFill = shoreFaceFill( P.b, sat( ( xi - P.Xc ) / max( P.Wt, 0.05 ) ) );
	let ahead = exp( min( ( xi - toe ) * -3.0, 0.0 ) ) * P.wBore;
	let behind = exp( min( ( P.Xc - xi ) / lam * -16.0, 0.0 ) ) * P.wBore;
	let roller = select( select( max( faceFill, P.wBore ), behind, xi < P.Xc ), ahead, xi > toe );
	return sat( max( impact, roller ) );
}
// The cross-section. u: local phase in [-0.5, 0.5], crest at 0, u < 0 in front (shoreward) of the crest.
// x: shoreward displacement of the parcel, y: height above the mean, face: 1 on the clear face of a plunging wave.
fn shoreProfile( u: f32, lam: f32, P: ShoreBreak ) -> ShoreXY {
	// Well outside the break (b <= -3: water deeper than ~1.4 break depths — most of a surf zone's width) every
	// term below that shapes a breaker is exactly zero and what is left is the plain trochoid: the same numbers
	// for a fraction of the work, on most of the pixels of the water round an island.
	if ( P.b <= -3.0 ) {
		var q: ShoreXY;
		q.x = sin( u * SHORE_TAU ) * P.Ash * 0.1;
		q.y = P.Ash * 2.0 * ( max( ( cos( u * SHORE_TAU ) + 1.0 ) * 0.5, 0.0 ) - P.meanP ) * P.crestPeak;
		return q;
	}
	// shoaling: a trochoid with a peaked crest, the front compressed by a phase skew
	let skew = smoothstep( -3.0, 0.0, P.b ) * 0.55;
	let phi = u - skew * ( 1.0 - cos( u * SHORE_TAU ) ) / SHORE_TAU;
	let c = max( ( cos( phi * SHORE_TAU ) + 1.0 ) * 0.5, 0.0 );
	let yPre = P.Ash * 2.0 * ( pow( c, P.p ) - P.meanP ) * P.crestPeak;
	let Q = smoothstep( -3.0, 0.0, P.b ) * 0.25 + 0.1;
	let xPre = sin( u * SHORE_TAU ) * P.Ash * Q;
	// plunging / bore: the upper uf of the front is an arc from the crest down to the trough (concave face ->
	// convex roller front), the rest of the front is trough; the back decays behind the bore
	let uf = 0.09;
	let inFace = u > -uf;
	let th = clamp( -u / uf, 0.0, 1.0 ) * SHORE_HALF_PI;
	let fx = mix( 1.0 - cos( th ), sin( th ), P.wBore );
	let fy = mix( 1.0 - sin( th ), cos( th ), P.wBore );
	let sTr = clamp( ( -u - uf ) / ( 0.5 - uf ), 0.0, 1.0 );
	let xFront = select( mix( P.Xc + P.Wt, lam * 0.5, sTr ), P.Xc + P.Wt * fx, inFace ) + u * lam;
	let yFront = select( P.ytB, P.ytB + ( P.ycB - P.ytB ) * fy, inFace );
	let cb = pow( max( ( cos( u * ( SHORE_TAU * 0.85 ) ) + 1.0 ) * 0.5, 0.0 ), P.p );
	let yBack = P.ytB + ( P.ycB - P.ytB ) * mix( cb, exp( u * -7.0 ), P.wBore );
	let xBack = P.Xc * exp( u * -6.0 ) * ( 1.0 - smoothstep( 0.35, 0.5, u ) ) + xPre * ( 1.0 - P.wBore );
	let front = u < 0.0;
	let wC = smoothstep( -0.35, 0.25, P.b ) * water.shoreB.y;
	var r: ShoreXY;
	r.x = mix( xPre, select( xBack, xFront, front ), wC );
	r.y = mix( yPre, select( yBack, yFront, front ), wC );
	r.face = select( 0.0, 1.0, front && inFace ) * smoothstep( -0.4, 0.0, P.b ) * ( 1.0 - shoreFaceFill( P.b, fx ) );
	return r;
}
// The depth that sets the breaking state of a wave is the depth under ITS CREST, not under the parcel: a
// parcel ahead of the crest is in shallower water and would "break" first. Hands over at the troughs.
fn shoreBreakDepth( xz: vec2f, dir: vec2f, u: f32, lam: f32, d: f32 ) -> f32 {
	let dc = frame.seaLevel - terrainHeightAt( xz + dir * ( u * lam ) );
	return mix( dc, d, smoothstep( 0.3, 0.5, abs( u ) ) );
}
// the wave's phase at a place, from the baked travel-time field ( T, dir * exposure, T at the nearest shoreline )
fn shorePhaseAt( xz: vec2f ) -> ShorePhase {
	let sh = terrainShoreSample( xz );
	var ph: ShorePhase;
	ph.T = sh.x;
	ph.Ts = sh.w;
	let e = length( sh.yz );
	ph.exposure = select( 0.0, e, sh.x < SHORE_INVALID );
	ph.dir = sh.yz / max( e, 1e-4 );
	// (water the swell never reaches — a lee shore, a bay: there is no wave to place, and shoreWave leaves at once)
	if ( ph.exposure <= 0.0 ) { return ph; }
	// Which part of the crest this is: its place along the INCOMING swell's crest (a fixed axis), not Tidewater's
	// dot( place, perp( local direction ) ) — on a curved shore that one turns with the refracting wave while the
	// place acts as a lever arm: the along-shore pattern is squeezed into streaks and torn where two refracted
	// families meet. This one is a continuous function of place, the same whatever the origin.
	ph.along = dot( xz + water.shoreC.yz, water.shoreD.zw );
	ph.bar = shoreBar( ph.along );
	ph.s = ( water.shoreC.x - sh.x ) / water.shoreA.x + shoreWobbleB( ph.along, ph.bar.y );
	return ph;
}
// The shore wave where the parcel resting at xz is, over still water of this depth. Fades in from 14 m to 10 m
// of water (SHORE.deep: past that the surf's shaping is negligible and the open sea's trains carry the surface)
// and out on dry land (the swash takes over).
fn shoreWave( xz: vec2f, depth: f32, detail: bool ) -> ShoreWave {
	var o: ShoreWave;
	o.dir = vec2f( 1.0, 0.0 );
	o.lam = 30.0;
	if ( depth >= SHORE_DEEP || depth <= -0.25 || water.shoreB.w <= 0.0 ) { return o; }
	let ph = shorePhaseAt( xz );
	let env = ( 1.0 - smoothstep( 10.0, SHORE_DEEP, depth ) ) * smoothstep( -0.25, 0.05, depth ) * sat( ph.exposure * 1.4 ) * water.shoreB.w;
	if ( env <= 0.0 ) { return o; }
	let Tp = water.shoreA.x;
	let lam = sqrt( clamp( depth, 0.3, 25.0 ) * SHORE_G ) * Tp;
	let m = floor( ph.s + 0.5 );
	let u = ph.s - m;
	// wave height with a smooth hand-over between consecutive waves at the trough
	// (the next wave's height is asked for only where the two are blended: a third of the phase, toward the trough)
	var A = shoreWaveAmpB( m, ph.along, ph.bar.x );
	let toNext = smoothstep( 0.32, 0.5, abs( u ) ) * 0.5;
	if ( toNext > 0.0 ) { A = mix( A, shoreWaveAmpB( m + sign( u ), ph.along, ph.bar.x ), toNext ); }
	let P = shoreBreakParams( A, shoreBreakDepth( xz, ph.dir, u, lam, depth ) );
	let s0 = shoreProfile( u, lam, P );
	o.x = s0.x * env;
	o.y = s0.y * env;
	o.env = env;
	o.lam = lam;
	o.u = u;
	o.dir = ph.dir;
	if ( detail ) {
		// slope along the wave's heading, by a finite difference 15 cm shoreward
		let e = 0.15;
		let s1 = shoreProfile( u - e / lam, lam, P );
		o.slope = clamp( ( s1.y - s0.y ) * env / max( e + ( s1.x - s0.x ) * env, 0.03 ), -6.0, 6.0 );
		// whitewater, uneven along the crest: dense in some stretches, torn into patches in others
		// (a wave that has not broken has none: every term of shoreWhitewater is exactly zero up to b = 0.85)
		var ww = 0.0;
		if ( P.b > 0.85 ) { ww = shoreWhitewater( s0.x - u * lam, lam, P ); }
		var patchy = 1.0;
		if ( ww > 0.0 ) { patchy = mix( 0.3, 1.0, smoothstep( -0.5, 0.45, perlin2( vec2f( ph.along * 0.06 + frame.time * 0.05, shoreWrap( m ) * 2.9 + 0.4 ) ) ) ); }
		o.foam = ww * env * patchy;
		o.face = s0.face * env;
		// the lace a bore leaves on the water it has passed over: dense foam collapses in a second or two,
		// the lace lingers. Time since the last crest passed here = the phase behind it.
		let since = select( u + 1.0, u, u >= 0.0 ) * Tp;
		let broke = smoothstep( 0.85, 1.35, ( P.db - depth ) / ( P.db * water.shoreB.x ) );
		if ( broke > 0.0 ) { o.trail = broke * env * ( 0.6 * exp( -since / 1.3 ) + 0.4 * exp( -since / 4.5 ) ); }
	}
	return o;
}
// How high a wave of offshore amplitude a climbs the beach (m, vertical): Tidewater's 2.1 a for its own small
// surf, bent over toward SHORE.runupMax for a storm's (SeaState.js swashRunup: the same numbers). The swash is
// the last metre of a beach; it does not go through the forest behind it.
fn shoreRunup( a: f32 ) -> f32 {
	let r = a * 2.1 * water.shoreB.z;
	return r * inverseSqrt( 1.0 + r * r * SHORE_RUNUP_K );
}
// The swash at a point of the ground (xz, its height y): Tidewater's run-up R(t) compared against the height of
// the sand, so the leading edge is exact at the water line and follows the contours of the beach.
fn shoreSwashAt( xz: vec2f, y: f32 ) -> ShoreSwash {
	var o: ShoreSwash;
	o.front = -1e3;
	// (nothing above the highest the swash can climb: most of the ground the stand-in covers is asked no more than this)
	if ( y - frame.seaLevel > water.shoreC.w ) { return o; }
	let sh = terrainShoreSample( xz );
	if ( sh.x >= SHORE_INVALID || water.shoreB.w <= 0.0 ) { return o; }
	let e = length( sh.yz );
	let expo = sat( e * 1.4 );
	let pv = xz + water.shoreC.yz;
	let along = dot( pv, water.shoreD.zw );
	let Tp = water.shoreA.x;
	// how far up the beach this point is: by its height (the nominal slope), and never less than most of its
	// true distance from the still water line — a hollow behind the berm is not flooded through the sand
	// (below the still water line the distance is negative: the film there is seaward of any leading edge —
	// it only thickens, it never breaks up, so the lower beach face a trough pulls the sea off stays under water)
	let hRaw = clamp( y - frame.seaLevel, -3.0, 1e4 ) / SHORE_SLOPE;
	let hIn = max( hRaw, 0.0 );
	// ... and by the way the water has to take to get here (world/ShoreField.js: the distance over the sand from
	// the still water line, plus what any rise in between costs). Height alone flooded every low flat at once:
	// with nothing left to tell one point from the next but the lobes — a function of the place along the
	// swell's crest only — the sheet came out as ruled stripes across a flat beach, as puddles in hollows no
	// water had run into, and as lines along the contours under the first trees.
	let dH = max( ( sh.x - sh.w ) * 1.5, 0.0 );
	// (the field knows the water line to a fraction of its cell: half a cell of slack, so the film always joins the sea)
	let inland = max( hIn, dH - water.shoreD.x );
	let bar = shoreBar( along );
	let ss = ( water.shoreC.x - sh.w ) / Tp + shoreWobbleB( along, bar.y );
	let ms = floor( ss );
	let tau = ss - ms; // 0..1: time since this wave's bore reached the shoreline
	var wet = 0.0;
	var gloss = 0.0;
	var mark = 0.0;
	var front = -1e3;
	var rt0 = 0.35;
	var over = 0.0;
	for ( var j = 0; j < 3; j++ ) {
		let mj = ms - f32( j );
		let tj = tau + f32( j );
		let mw = shoreWrap( mj );
		// the wave's run-up (bent over for a storm's waves: shoreRunup), as a horizontal excursion on this gentle beach
		let RhMax = shoreRunup( shoreWaveAmpB( mj, along, bar.x ) ) * expo / SHORE_SLOPE;
		// the front is lobed: each wave runs up a little differently along the beach
		let lobes = sin( along * 0.61 + mw * 2.3 ) * 0.5 + sin( along * 1.73 + mw * 5.1 ) * 0.3 + sin( along * 4.3 + mw * 1.7 ) * 0.2;
		// decelerating uprush, then a backwash that starts slowly and accelerates as the sheet drains
		let su = sat( tj / SHORE_UP );
		let sb = sat( ( tj - SHORE_UP ) / SHORE_DOWN );
		let Rh = select( 1.0 - pow( sb, 1.6 ), 1.0 - pow( 1.0 - su, 1.5 ), tj < SHORE_UP ) * RhMax - 0.3;
		// (a film always covers the first decimetres past the shoreline: the sea never meets dry sand)
		let Rt = max( Rh + lobes * ( max( Rh, 0.0 ) * 0.07 + 0.35 ), 0.35 );
		let RhP = RhMax - 0.3;
		let RtMax = max( RhP + lobes * ( max( RhP, 0.0 ) * 0.07 + 0.35 ), 0.35 );
		if ( j == 0 ) { front = Rt - select( inland, hRaw, hRaw < 0.0 ); rt0 = Rt; }
		// (a wave's trail has gone by the time the wave drops out of the three kept here: nothing pops)
		let kept = 1.0 - smoothstep( 2.2, 3.0, tj );
		// foam stranded where the water leaves it: a line at the wave's high-water mark, lace below it — and
		// none of it where a NEWER wave has since run over the sand (it took the old foam with it)
		let line = 1.0 - smoothstep( 0.05, 0.45, abs( inland - ( RtMax - 0.15 ) ) );
		let sinceTop = max( tj - SHORE_UP, 0.0 ) * Tp;
		let strand = smoothstep( 0.6, 2.0, RtMax ) * kept * smoothstep( over - 0.3, over, inland );
		if ( Rt > inland ) {
			wet = 1.0;
			gloss = 1.0;
			// (still under the draining sheet: the foam it is about to leave is there already as it thins, so
			// nothing switches on when its edge passes)
			let turned = smoothstep( 0.36, 0.40, tj );
			mark = max( mark, ( line * exp( -sinceTop / 7.0 ) + 0.4 * ( 1.0 - smoothstep( 0.0, 0.8, Rt - inland ) ) ) * strand * turned );
		} else if ( inland < RtMax && tj > SHORE_UP ) {
			// when did this wave's front draw back past here? Rt( sb ) = inland, solved for sb
			let RhU = ( inland - 0.35 * lobes ) / ( 1.0 + 0.07 * lobes );
