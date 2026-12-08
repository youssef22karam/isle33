// The water sheets' material: isle23's water optics (ocean/WaterMaterial.js), on a sea that now really moves.
//
//   waves      THE SEA. vertex: the open sea's Gerstner trains (sea1's wind sea + swell, SeaState.js) and
//              Tidewater's shore waves on the baked travel-time field (WaveWGSL.js) displace the sheet — sideways
//              as well as up, so crests are sharp and breakers stand up as walls. Each train is carried as far
//              out as the mesh can carry it, dies out toward the beach over the depth it feels the bottom at,
//              and the sum is limited to a share of the depth: no trough ever uncovers the bed.
//              fragment: the same functions again, exactly, per pixel — the trains' analytic normal and the
//              Jacobian of their motion (whitecaps where a crest is about to fold), the shore wave's slope,
//              whitewater and trailing lace — over the baked wind-sea ripples (3 layers, WaterBake.js).
//              FRESH WATER keeps its three small sine trains, stilled by kind; where a river meets the sea the
//              two sheets hand over to one another at the same height — and with the same ripples, roughness
//              and (no) foam: both sheets work the surface out by one expression across the line (waterHandOver).
//   the beach  Thin water cannot be drawn as a mesh a few centimetres above the sand: it would cut in and out
//              of the terrain along its triangles. So from the surf up to the highest the swash can climb the
//              sheet is lifted clear of the ground and acts as a stand-in: each of its pixels finds the point of
//              the GROUND behind it (the frame's own depth copy) and asks the swash function there — is this
//              sand under the run-up sheet, how thick, where is its leading edge and the foam riding it; or was
//              it under one of the last three waves, and how long ago (wet sand, its sheen, the foam line
//              stranded at the high-water mark). Pixels with neither are discarded. The leading edge is exact
//              to the pixel at any distance and nothing depends on the mesh.
//   reflection the sky from the scene's own environment probe (1 cube lookup, blurred by roughness), the sun's
//              glint (GGX), and the land: the reflected ray is walked over the terrain's height texture in 5
//              widening steps and, where it lands, shows that hill's own image from the frame.
//   the body   SceneRenderer already copies the opaque colour and depth before the water pass. The bed, the
//              kelp and the hull are read from that copy at the refracted ray's end point, dimmed per colour
//              channel along the path through the water (Beer-Lambert, each water's own absorption and
//              scattering: islands/InlandWater.js), and the light the water scatters back toward the eye is
//              added in closed form — isle23's single-scattering integral. No colour is painted on.
//   swamps     blackwater mirror and floating algae mats, from two lookups of the baked fx texture.
//   below      seen from under water: Snell's window onto the sky with the sun in it, what stands above the
//              water inside the window, and total internal reflection of the water's own colour round it.
//
// No pass, no target, no compute: closed-form waves, two baked textures, the frame's own opaque copy.
// This revision (README.md): the long trains' slope is worked out by the vertices that take their sines anyway
// and carried to the pixels — the pixels next to the eye take none; a pixel of the beach stand-in with neither
// water nor trail under it leaves before the optics, not after them; whitecaps are whole where dense and lace at
// their edge (the veil of dots over the tops of storm waves is gone); and the swash is the sea's alone — none of
// it on the banks of lakes and rivers — and climbs a beach, not the island.
import { Material } from '../engine/render/Material.js';
import { ShaderModule, UniformBlock } from '../engine/gpu/Shader.js';
import { commonModule } from '../engine/render/wgsl/common.js';
import { shadowModule } from '../engine/render/wgsl/lighting.js';
import { Vector2, Vector4 } from '../engine/math/index.js';
import { getWaterTextures, waterFxModule, SLOPE_MAX } from './WaterBake.js';
import { SEA_N } from './SeaState.js';
import { WAVES_WGSL } from './WaveWGSL.js';
// ---- fresh water's swell: three sine trains. angle: off the wind (rad); length: m; share: of its amplitude
export const SWELL_TRAINS = [
	{ angle: 0.12, length: 37, share: 0.46 },
	{ angle: - 0.58, length: 21, share: 0.32 },
	{ angle: 0.86, length: 12.5, share: 0.22 },
];
export const SWELL_SPEED = 0.85; // of a deep-water wave's own phase speed
// ---- the baked wind sea, laid on the water at these sizes. tile: m to one repeat; angle: off the wind (rad);
// speed: how fast it slides downwind (m/s in a fresh breeze); gain: how much of its slope it lends
export const SEA_LAYERS = [
	{ tile: 7, angle: 0.31, speed: 1.1, gain: 0.5 },
	{ tile: 29, angle: - 0.42, speed: 2.3, gain: 0.8 },
	{ tile: 113, angle: 0.09, speed: 4.6, gain: 0.95 },
];
export const FRESH_LAYERS = [
	{ tile: 3.7, angle: 0.5, speed: 0.22, gain: 0.55 },
	{ tile: 13, angle: - 0.35, speed: 0.5, gain: 0.7 },
];
// ---- how much of the swell (disp) and of the ripples (slope) each fresh water keeps
export const STILL = {
	disp: { lake: 0.05, river: 0.09, swamp: 0.01 },
	slope: { lake: 0.34, river: 0.6, swamp: 0.1 },
};
// the swell shoals: this share of it is left where the water meets the sand, all of it from SHOAL_DEEP m down
export const SHOAL_MIN = 0.25, SHOAL_FROM = 0.3, SHOAL_DEEP = 3.0;
// the beach stand-in: how far the sheet is lifted clear of the sand (m, + per metre of mesh spacing)
export const BEACH_LIFT = 0.3, BEACH_LIFT_SPACING = 0.06;
// what each Quality tier spends on the water. spokes / growth: the sea sheet's fan (vertices round a ring, each
// ring this much wider than the last, out to SEA_MESH_NEAR): they set how short a wave the mesh can carry
export const WATER_TIERS = {
	light: { layers: 2, sampler: 'smpLinearRepeat', landReflect: 0, cloudShadow: 0, sunShadow: 0, spokes: 160, growth: 1.040 },
	balanced: { layers: 3, sampler: 'smpAniso4Repeat', landReflect: 1, cloudShadow: 1, sunShadow: 1, spokes: 224, growth: 1.029 },
	high: { layers: 3, sampler: 'smpAnisoRepeat', landReflect: 1, cloudShadow: 1, sunShadow: 1, spokes: 288, growth: 1.022 },
};
const f = ( x ) => Number( x ).toFixed( 6 );
const WATER_WGSL = /* wgsl */`
const WATER_IOR: f32 = 1.333;
// a refracted sample is usable when it lies this far behind the water surface (view depth, m)
const WATER_BEHIND: f32 = 0.05;
const WATER_SLOPE_MAX: f32 = ${ f( SLOPE_MAX ) };

// The ground under the water and whose water it is, in ONE bilinear lookup of the terrain's height texture
// (rgba: height, lake, river, swamp — islands/InlandWater.js): terrainHeightAt() and terrainInland() together.
struct WaterGround { h: f32, inl: vec4f };
fn waterGround( xz: vec2f ) -> WaterGround {
	let res = terrainParams.res;
	let fc = clamp( ( xz - terrainParams.origin ) / terrainParams.size * res - 0.5, vec2f( 0.0 ), vec2f( res - 1.001 ) );
	let t = fract( fc );
	let ii = vec2i( floor( fc ) );
	let a = textureLoad( terrainHeightTex, ii, 0 );
	let b = textureLoad( terrainHeightTex, ii + vec2i( 1, 0 ), 0 );
	let c = textureLoad( terrainHeightTex, ii + vec2i( 0, 1 ), 0 );
	let d = textureLoad( terrainHeightTex, ii + vec2i( 1, 1 ), 0 );
	let m = mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
	let inside = all( xz >= vec2f( terrainParams.origin ) ) && all( xz <= vec2f( terrainParams.origin + terrainParams.size ) );
	var o: WaterGround;
	// (beyond the terrain window: the open ocean, deep)
	o.h = select( -120.0, m.x, inside );
	let fresh = select( vec3f( 0.0 ), m.yzw, inside );
	o.inl = vec4f( fresh, clamp( fresh.x + fresh.y + fresh.z, 0.0, 1.0 ) );
	return o;
}
// a per-kind value, by the weights of the fresh water here
fn waterKind( inl: vec4f, lake: f32, river: f32, swamp: f32 ) -> f32 {
	return ( inl.x * lake + inl.y * river + inl.z * swamp ) / max( inl.x + inl.y + inl.z, 1e-3 );
}
// the same, running from 1 on the open sea to the kind's value on fresh water
fn waterStill( inl: vec4f, lake: f32, river: f32, swamp: f32 ) -> f32 {
	return mix( 1.0, waterKind( inl, lake, river, swamp ), inl.w );
}
// how much of the swell stands over water this deep, of this kind
fn waterSwellAmp( depth: f32, inl: vec4f ) -> f32 {
	return ( ${ f( SHOAL_MIN ) } + ${ f( 1 - SHOAL_MIN ) } * smoothstep( ${ f( SHOAL_FROM ) }, ${ f( SHOAL_DEEP ) }, depth ) ) * waterStill( inl, ${ f( STILL.disp.lake ) }, ${ f( STILL.disp.river ) }, ${ f( STILL.disp.swamp ) } );
}
// Fresh water's swell: three sine trains ( kx, kz, phase, amplitude m ), written each frame by WaterSheets.update()
// (the sea's own waves are in WaveWGSL.js).
fn waterSwell( p: vec2f ) -> f32 {
	return water.swell0.w * sin( dot( p, water.swell0.xy ) + water.swell0.z )
		+ water.swell1.w * sin( dot( p, water.swell1.xy ) + water.swell1.z )
		+ water.swell2.w * sin( dot( p, water.swell2.xy ) + water.swell2.z );
}
fn waterSwellSlope( p: vec2f ) -> vec2f {
	return water.swell0.xy * ( water.swell0.w * cos( dot( p, water.swell0.xy ) + water.swell0.z ) )
		+ water.swell1.xy * ( water.swell1.w * cos( dot( p, water.swell1.xy ) + water.swell1.z ) )
		+ water.swell2.xy * ( water.swell2.w * cos( dot( p, water.swell2.xy ) + water.swell2.z ) );
}
// A layer of the baked wind sea: l = ( cos, sin of its heading, 1 / tile, gain ), off = where it has slid to.
fn waterLayerUV( p: vec2f, l: vec4f, off: vec2f ) -> vec2f {
	return vec2f( l.x * p.x + l.y * p.y, l.x * p.y - l.y * p.x ) * l.z + off;
}
// its slope, turned back from the layer's heading into the world's
fn waterLayerSlope( t: vec4f, l: vec4f ) -> vec2f {
	let s = ( t.xy * 2.0 - 1.0 ) * WATER_SLOPE_MAX;
	return vec2f( l.x * s.x - l.y * s.y, l.y * s.x + l.x * s.y ) * l.w;
}
// exact unpolarized dielectric Fresnel, cosI > 0, eta = n2 / n1
fn waterFresnel( cosI: f32, eta: f32 ) -> f32 {
	let c = clamp( cosI, 0.0, 1.0 );
	let g2 = eta * eta - 1.0 + c * c;
	let g = sqrt( max( g2, 0.0 ) );
	let a = ( g - c ) / ( g + c );
	let b = ( c * ( g + c ) - 1.0 ) / ( c * ( g - c ) + 1.0 );
	return select( 0.5 * ( a * a ) * ( b * b + 1.0 ), 1.0, g2 < 0.0 );
}
fn waterPhaseHG( cosT: f32, g: f32 ) -> f32 {
	let g2 = g * g;
	return ( ( 1.0 - g2 ) / ( 4.0 * PI ) ) / pow( max( 1.0 + g2 - cosT * 2.0 * g, 1e-4 ), 1.5 );
}
fn waterDGGX( NdH: f32, a2: f32 ) -> f32 {
	let d = NdH * NdH * ( a2 - 1.0 ) + 1.0;
	return a2 / ( d * d * PI );
}
fn waterVSmith( NdL: f32, NdV: f32, a2: f32 ) -> f32 {
	let gv = NdL * sqrt( NdV * NdV * ( 1.0 - a2 ) + a2 );
	let gl = NdV * sqrt( NdL * NdL * ( 1.0 - a2 ) + a2 );
	return 0.5 / max( gv + gl, 1e-5 );
}
// the opaque scene's depth (the frame's own copy), by exact texel load
fn waterSceneDepthAt( uv: vec2f ) -> f32 {
	let size = vec2f( textureDimensions( waterSceneDepth ) );
	return textureLoad( waterSceneDepth, vec2i( clamp( uv, vec2f( 0.0 ), vec2f( 0.9999 ) ) * size ), 0 ).x;
}
// view-space position of the scene point at uv, vz metres along the view axis
fn waterViewPos( uv: vec2f, vz: f32 ) -> vec3f {
	return vec3f( ( uv.x * 2.0 - 1.0 ) / frame.proj[ 0 ][ 0 ], ( 1.0 - uv.y * 2.0 ) / frame.proj[ 1 ][ 1 ], -1.0 ) * vz;
}
// how far apart the sea fan's vertices are, this far from the eye (m): what the mesh can carry there
fn waterMeshSpacing( camD: f32 ) -> f32 {
	return max( camD * mix( water.mesh.x, water.mesh.y, smoothstep( water.mesh.z * 0.6, water.mesh.z, camD ) ), 0.2 );
}
// how much of the foam lace n shows for an amount of foam fo: its cell walls first, then all of it
fn waterFoamCover( fo: f32, n: f32 ) -> f32 {
	return sat( ( n + fo * 1.35 - 1.0 ) * 3.2 );
}
// ---- where a river runs into the sea
// The sea's sheet draws the water up to inl.w = 0.5 and fresh water's sheet draws it from there. Each used to lay
// its OWN ripples on it, at its own strength, and the sea kept half its foam right up to the line: the line showed.
// Now both sheets ask for both waters' ripples wherever the two mix and weigh them by one number, a half exactly
// where they meet; and what is the sea's alone (foam, the glow through its crests) has run out before the line.
// On either side of it every term of the surface is the same expression of the same numbers.
fn waterHandOver( inl: vec4f ) -> f32 { return smoothstep( 0.2, 0.8, inl.w ); }
fn waterSeaShare( inl: vec4f ) -> f32 { return 1.0 - smoothstep( 0.0, 0.45, inl.w ); }
// the baked wind sea at a place, as each water wears it: ( slope x, slope z, breaking crests, height )
fn waterSeaRipples( p: vec2f, dPx: vec2f, dPy: vec2f ) -> vec4f {
	let ta = textureSampleGrad( waterWaveTex, WATER_SMP, waterLayerUV( p, water.layer0, water.layerOff01.xy ), waterLayerUV( dPx, water.layer0, vec2f( 0.0 ) ), waterLayerUV( dPy, water.layer0, vec2f( 0.0 ) ) );
	let tb = textureSampleGrad( waterWaveTex, WATER_SMP, waterLayerUV( p, water.layer1, water.layerOff01.zw ), waterLayerUV( dPx, water.layer1, vec2f( 0.0 ) ), waterLayerUV( dPy, water.layer1, vec2f( 0.0 ) ) );
	var slope = waterLayerSlope( ta, water.layer0 ) + waterLayerSlope( tb, water.layer1 );
#if WATER_LAYERS == 3
	let tc = textureSampleGrad( waterWaveTex, WATER_SMP, waterLayerUV( p, water.layer2, water.layerOff2.xy ), waterLayerUV( dPx, water.layer2, vec2f( 0.0 ) ), waterLayerUV( dPy, water.layer2, vec2f( 0.0 ) ) );
	slope += waterLayerSlope( tc, water.layer2 );
	return vec4f( slope, tb.w * 0.55 + tc.w * 0.75, tb.z + tc.z - 1.0 );
#else
	return vec4f( slope, ta.w * 0.45 + tb.w * 0.85, ta.z + tb.z - 1.0 );
#endif
}
fn waterFreshRipples( p: vec2f, dPx: vec2f, dPy: vec2f ) -> vec4f {
	let ta = textureSampleGrad( waterWaveTex, WATER_SMP, waterLayerUV( p, water.fresh0, water.freshOff.xy ), waterLayerUV( dPx, water.fresh0, vec2f( 0.0 ) ), waterLayerUV( dPy, water.fresh0, vec2f( 0.0 ) ) );
	let tb = textureSampleGrad( waterWaveTex, WATER_SMP, waterLayerUV( p, water.fresh1, water.freshOff.zw ), waterLayerUV( dPx, water.fresh1, vec2f( 0.0 ) ), waterLayerUV( dPy, water.fresh1, vec2f( 0.0 ) ) );
	return vec4f( waterLayerSlope( ta, water.fresh0 ) + waterLayerSlope( tb, water.fresh1 ), 0.0, ta.z + tb.z - 1.0 );
}
#if WATER_LAND_REFLECT
// The land in the water. The reflected ray is walked over the terrain's height texture in five widening steps
// (9 m .. 480 m); where it first runs under the land's skyline — the ground, and what stands on it above the
// beach — the hill there is what the water mirrors: its own image from the frame where it is on screen, a
// forest-dark stand-in where it is not. Returns ( colour, how much of the reflection it takes ).
fn waterLandReflection( P: vec3f, R: vec3f, light: vec3f ) -> vec4f {
	let hl = max( length( R.xz ), 1e-3 );
	let dir = R.xz / hl;
	let rise = max( R.y, 0.0 ) / hl;
	var t = 9.0;
	var tPrev = 0.0;
	var gapPrev = -1.0;
	var hitT = -1.0;
	var pen = 0.0;
	for ( var i = 0; i < 5; i++ ) {
		let ground = terrainHeightAt( P.xz + dir * t );
		let top = ground + smoothstep( 1.5, 6.0, ground ) * 7.0;
		let gap = top - ( P.y + rise * t );
		if ( gap > 0.0 ) {
			hitT = mix( tPrev, t, sat( -gapPrev / max( gap - gapPrev, 1e-3 ) ) );
			pen = gap / t;
			break;
		}
		tPrev = t;
		gapPrev = gap;
		t *= 2.7;
	}
	if ( hitT < 0.0 ) { return vec4f( 0.0 ); }
	let hp = vec3f( P.x + dir.x * hitT, P.y + rise * hitT, P.z + dir.y * hitT );
	var col = vec3f( 0.05, 0.085, 0.036 ) * ( light * ( max( frame.sunDir.y, 0.0 ) * 0.7 * INV_PI ) + frame.skyIrradiance );
	let c = frame.viewProj * vec4f( hp, 1.0 );
	if ( c.w > 0.0 ) {
		let uv = c.xy / c.w * vec2f( 0.5, -0.5 ) + 0.5;
		let edge = smoothstep( 0.0, 0.08, uv.x ) * smoothstep( 1.0, 0.92, uv.x ) * smoothstep( 0.0, 0.08, uv.y ) * smoothstep( 1.0, 0.92, uv.y );
		if ( edge > 0.0 ) { col = mix( col, min( textureSampleLevel( waterSceneColor, smpLinearClamp, uv, 0.0 ).rgb, vec3f( 40.0 ) ), edge ); }
	}
	// far hills stand in haze
	col = mix( col, frame.horizonColor, ( 1.0 - exp( -hitT * 0.0012 ) ) * 0.6 );
	return vec4f( col, smoothstep( 0.0, 0.035, pen ) );
}
#endif
`;
// Vertex: the sheet is moved to where the water is.
const VERTEX = /* wgsl */`
	let wpos = ( v.model * vec4f( v.position, 1.0 ) ).xyz;
	let gnd = waterGround( wpos.xz );
#if SHEET_FRESH
	let hgt = waterSwell( wpos.xz ) * waterSwellAmp( wpos.y - gnd.h, gnd.inl );
	v.worldOffset = vec3f( 0.0, hgt, 0.0 );
	v.prevWorldOffset = v.worldOffset;
	o.vWave = hgt;
	o.vSurf = wpos.y + hgt;
	o.vDepth = wpos.y - gnd.h;
	o.vRest = wpos.xz;
	o.vSeaH = vec4f( 0.0 );
	o.vSeaS = vec2f( 0.0, 1.0 );
#else
	// the parcel of water that rests here (the sheet is flat, at sea level, round the eye)
	let rest = wpos.xz;
	let depth = frame.seaLevel - gnd.h;
	// how far apart the fan's vertices are here: a wave shorter than a few of them is left to the pixels
	let spacing = waterMeshSpacing( length( rest - frame.cameraPos.xz ) );
	// where a river runs into the sea, the sea's waves give way to fresh water's small swell
	let fresh = smoothstep( 0.0, 0.5, gnd.inl.w );
	let seaK = 1.0 - fresh;
	// ---- the open sea's trains, and the shore wave over them
	// (one walk over the trains: where the parcel goes and, from the same sines, the long trains' share of the
	// slope, which the mesh carries to the pixels — WaveWGSL.js seaDisplaceV)
	let sv = seaDisplaceV( rest, depth, spacing );
	var disp = sv.d * seaK;
	if ( seaK > 0.0 ) {
		let sw = shoreWave( rest, depth, false );
		if ( sw.env > 0.0 ) {
			// the wall of a breaker needs a fine mesh: its sideways motion goes first with distance, its height last
			let rel = spacing / sw.lam;
			let kx = ( 1.0 - smoothstep( 0.03, 0.1, rel ) ) * seaK;
			let ky = ( 1.0 - smoothstep( 0.1, 0.3, rel ) ) * seaK;
			disp += vec3f( sw.dir.x * sw.x * kx, sw.y * ky, sw.dir.y * sw.x * kx );
		}
	}
	// whatever the bars say, no trough goes through the bed
	disp.y = seaTroughFloor( disp.y, depth );
	disp.y += waterSwell( rest ) * waterSwellAmp( depth, gnd.inl ) * fresh;
	var pos = vec3f( rest.x + disp.x, frame.seaLevel + disp.y, rest.y + disp.z );
	let surf = pos.y;
	// ---- the beach: from the sea bed up to the highest the swash can climb, the sheet never goes under the
	// ground — it stands clear of it, and its pixels draw the thin water and the wet sand on the ground behind
	let g1 = terrainHeightAt( pos.xz );
	let top = frame.seaLevel + water.shoreC.w;
	let zone = ( 1.0 - smoothstep( top, top + 0.6, g1 ) ) * seaK;
	if ( zone > 0.0 ) { pos.y = mix( pos.y, max( pos.y, g1 + min( water.mesh.w + ${ f( BEACH_LIFT_SPACING ) } * spacing, 3.0 ) ), zone ); }
	v.worldOffset = pos - wpos;
	v.prevWorldOffset = v.worldOffset;
	o.vWave = disp.y;
	o.vSurf = surf;
	o.vDepth = depth;
	o.vRest = rest;
	o.vSeaH = vec4f( sv.h, sv.s.xy );
	o.vSeaS = vec2f( sv.s.z, sv.lim );
#endif
`;
const OUTPUT = /* wgsl */`
	// ---- 1. where this pixel's water is. Screen derivatives first, in uniform control flow.
	let dPx = dpdx( in.P.xz );
	let dPy = dpdy( in.P.xz );
	let foot = max( length( abs( dPx ) + abs( dPy ) ), 1e-4 );
	let toCam = frame.cameraPos - in.P;
	let dist = length( toCam );
	let V = toCam / max( dist, 1e-4 );
	let screenUV = in.pixel * frame.invResolution;
	let below = frame.cameraUnderwater > 0.5;
	let posV = ( frame.view * vec4f( in.P, 1.0 ) ).xyz;
	let gN = cross( dpdx( in.P ), dpdy( in.P ) );
	var pxz = in.P.xz;
	var film = 0.0;
	var G = in.P;
	var onSea = true;
	var hide = false;
#if SHEET_FRESH
#else
	// The beach stand-in (see the vertex stage): where the sheet stands above the true surface, the water of
	// this pixel is further along the view ray — on the sea's surface under the sheet if the ray gets down to
	// it, else on the ground (G, from the frame's own depth copy), where the swash is.
	let lifted = max( in.P.y - in.vs.vSurf, 0.0 );
	if ( lifted > 1e-4 && ! below ) {
		// (a stand-in is only ever meant to be looked down on: an eye that got under it does not see it)
		hide = dot( gN * sign( gN.y ), V ) <= 0.0;
		let dS = waterSceneDepthAt( screenUV );
		if ( dS > 0.0 ) {
			let tG = dist * max( viewDepth( dS ) / max( -posV.z, 1e-3 ) - 1.0, 0.0 );
			let tS = lifted / max( V.y, 0.02 );
			G = in.P - V * tG;
			onSea = tS < tG;
			pxz = ( in.P - V * min( tS, tG ) ).xz;
			film = sat( lifted * 25.0 );
		}
	}
#endif
	// ---- 2. the ground under this water and whose water it is: one bilinear lookup
	let gnd = waterGround( pxz );
	let inl = gnd.inl;
	let colDepth0 = in.P.y - gnd.h;
	let depthFw = fwidth( colDepth0 );
	if ( hide ) { discard; }
#if SHEET_FRESH
	if ( inl.w <= 0.5 ) { discard; } // no lake, river or marsh here: this water is the sea sheet's
#else
	if ( inl.w > 0.5 ) { discard; } // a lake, river or marsh: its own sheet draws this water
#endif
	// no sea inside a hull: the water behind the nearest face of the boat's hull volume is water the hull keeps out
	if ( water.hullActive > 0.5 && ! below ) {
		let hullDist = textureLoad( waterHullMask, vec2i( in.pixel ), 0 ).x;
		if ( hullDist > 0.01 && dist > hullDist - 0.02 ) { discard; }
	}
	// ---- 3. how deep the water stands here — and, on the beach, whether there is any at all
#if SHEET_FRESH
	let colDepth = colDepth0;
#else
	var colDepth = colDepth0;
	var swash: ShoreSwash;
	swash.front = -1e3;
	if ( film > 0.0 ) {
		// On the beach: the run-up sheet on the ground behind the stand-in, or the sea over it. The sheet is
		// judged against the SAND's height there; something standing on the sand (a leg, a rock, a trunk) is
		// not the sand — the water is on the ground round it, never painted up it. No run-up sheet on steep
		// rock: waves break against it (the rock is left wet). And the swash is the SEA's: there is none on
		// the bank of a river, a lake or a marsh, however near the beach it lies (the ground behind the
		// stand-in and whose water is there come from one lookup).
		let gg = waterGround( G.xz );
		let tol = 0.12 + 0.004 * dist;
		let keep = ( 1.0 - smoothstep( tol, tol * 1.7, G.y - gg.h ) ) * ( 1.0 - smoothstep( 0.02, 0.3, gg.inl.w ) );
		if ( keep > 0.0 ) {
			let gentle = 1.0 - smoothstep( 0.25, 0.45, length( terrainNormalRockLevel( G.xz, 0.0 ).xy ) );
			swash = shoreSwashAt( G.xz, gg.h );
			swash.thick *= keep * gentle;
			swash.foam *= keep * gentle;
			swash.mark *= keep * gentle;
			swash.wet *= keep;
			swash.gloss *= keep;
		}
		var tF = swash.thick;
		if ( onSea ) { tF = max( in.vs.vSurf - gnd.h, tF ); }
		colDepth = mix( colDepth0, tF, film );
	}
	// foam lace (12.8 m to a tile), adrift downwind
	let lace = textureSampleGrad( waterFxTex, smpLinearRepeat, pxz * ( 1.0 / 12.8 ) + water.foamDrift, dPx * ( 1.0 / 12.8 ), dPy * ( 1.0 / 12.8 ) ).a;
	// the trail the water leaves on the beach: sand it has just drawn back from is dark and wet (above the
	// terrain's own damp band, which is always so), mirrors the sky until the film on it has drained, and keeps
	// the foam the wave stranded at its high-water mark
	let damp = 1.0 - smoothstep( 0.25, 1.0, G.y - frame.seaLevel );
	let wetDark = swash.wet * ( 1.0 - damp ) * film;
	let sheen = swash.gloss * film;
	let strand = waterFoamCover( sat( swash.mark ), lace ) * film;
#endif
	// the water ends on the sand without a hard line: faded in over its last millimetres of depth
	let wcover = smoothstep( 0.0, mix( max( depthFw * 1.5, 0.004 ), 0.012, film ), colDepth );
#if SHEET_FRESH
#else
	// A pixel of the stand-in with neither water nor trail under it shows the beach as it is — and most of a
	// beach is such pixels. They leave HERE, before the waves, the reflections and the water's optics are worked
	// out for nothing (they used to leave after all of it).
	if ( ! below && wcover < 0.003 && wetDark < 0.01 && sheen < 0.01 && strand < 0.01 ) { discard; }
#endif
	// ---- 4. the baked maps, at that place (explicit gradients: the place may jump at a silhouette)
	// (open sea: the sea's layers only; a lake: fresh water's only; a river's mouth: both — see waterHandOver)
	let hand = waterHandOver( inl );
	var ripSea = vec4f( 0.0 );
	var ripFresh = vec4f( 0.0 );
	if ( hand < 1.0 ) { ripSea = waterSeaRipples( pxz, dPx, dPy ); }
	if ( hand > 0.0 ) { ripFresh = waterFreshRipples( pxz, dPx, dPy ); }
	let crestSum = ripSea.z;
	let waveTex = mix( ripSea.w, ripFresh.w, hand );
#if SHEET_FRESH
	// the algae of still water: where the mats lie (64 m to a tile), and their clumps and fronds (8 m)
	let fxMat = textureSampleGrad( waterFxTex, smpLinearRepeat, pxz * ( 1.0 / 64.0 ), dPx * ( 1.0 / 64.0 ), dPy * ( 1.0 / 64.0 ) ).g;
	let fxFine = textureSampleGrad( waterFxTex, smpLinearRepeat, pxz * ( 1.0 / 8.0 ), dPx * ( 1.0 / 8.0 ), dPy * ( 1.0 / 8.0 ) );
	let lace = fxFine.a;
#endif
	// ---- 5. the surface: its slope
	// the ripples, stilled by kind — the same sum in both sheets (a film of water on the sand carries little of
	// the wind's ripple)
	let still = waterStill( inl, ${ f( STILL.slope.lake ) }, ${ f( STILL.slope.river ) }, ${ f( STILL.slope.swamp ) } );
	let stillFresh = waterKind( inl, ${ f( STILL.slope.lake ) }, ${ f( STILL.slope.river ) }, ${ f( STILL.slope.swamp ) } );
	let thin = mix( 0.3, 1.0, smoothstep( 0.03, 0.6, colDepth ) );
	var slope = mix( ripSea.xy * ( still * thin ), ripFresh.xy * stillFresh, hand );
#if SHEET_FRESH
	slope += waterSwellSlope( pxz ) * waterSwellAmp( colDepth, inl );
	let lostVar = 0.0;
	let seaK = 0.0;
	let crestLift = sat( in.vs.vWave * 1.4 + waveTex * 0.9 + 0.3 );
#else
	let seaK = 1.0 - smoothstep( 0.0, 0.5, inl.w );
	// the trains' own slope — the mesh's share of it, carried here by the rasteriser, plus this pixel's own
	// (WaveWGSL.js seaSurfaceF) — and the shore wave's, exactly as the vertex stage moved the water
	let ss = seaSurfaceF( in.vs.vRest, in.vs.vDepth, foot, waterMeshSpacing( length( in.vs.vRest - frame.cameraPos.xz ) ), in.vs.vSeaH.xy, vec3f( in.vs.vSeaH.zw, in.vs.vSeaS.x ), in.vs.vSeaS.y );
	// the surf's detail — its slope, its whitewater and the lace it leaves — is a near thing: full inside
	// ~70 m, faded to nothing by ~100 m, and past that shoreWave is not even asked for it (its height and
	// heading still run: the vertex stage moved the water by them, near or far)
	let shoreDetailK = 1.0 - smoothstep( 70.0, 100.0, dist );
	var sw = shoreWave( in.vs.vRest, in.vs.vDepth, shoreDetailK > 0.0 );
	sw.slope *= shoreDetailK;
	sw.foam *= shoreDetailK;
	sw.face *= shoreDetailK;
	sw.trail *= shoreDetailK;
	slope += ( ss.slope + sw.dir * sw.slope ) * seaK
		+ waterSwellSlope( pxz ) * ( waterSwellAmp( colDepth, inl ) * ( 1.0 - seaK ) );
	let lostVar = ss.lost * seaK;
	let crestLift = sat( in.vs.vWave * water.sea.z * 1.8 + waveTex * 0.9 + 0.3 ) + sw.face * 0.9;
#endif
	let Nup = normalize( vec3f( -slope.x, 1.0, -slope.y ) );
	let L = frame.sunDir;
	// (what is the sea's alone — its foam, the sun through its crests: gone before the sheets meet)
	let inlandOpen = waterSeaShare( inl );
	let swampMirror = inl.z;
	// the sun on the water: under the island's own shadow, the clouds', and near the eye the shadow map's
	var sunLight = frame.sunColor * terrainSunShadowAt( in.P );
#if WATER_CLOUD_SHADOW
	sunLight *= cloudsShadow( pxz );
#endif
#if WATER_SUN_SHADOW
	if ( dist < 120.0 ) { sunLight *= sunShadowHard( in.P ); }
#endif
	// ---- 6. foam
#if SHEET_FRESH
	let foam = 0.0;
#else
	// whitecaps: where two baked crest maps meet (the wind's chop), and where a train's crest is about to fold
	// (the Jacobian of its motion). A cap is whole where it is dense and breaks up into lace toward its edge —
	// the foam's own cell walls first, as the surf's does. (There used to be a third kind, laid over the upper
	// part of every tall wave in a storm at one fixed thinness: that was the veil of dots on the big waves' tips.)
	let capTh = mix( 1.28, 0.44, water.caps );
	let capBaked = smoothstep( capTh, capTh + 0.24, crestSum + ( lace - 0.5 ) * 0.3 );
	let fold = 1.0 - smoothstep( water.sea.w - 0.3, water.sea.w, ss.jac );
	let capFoam = waterFoamCover( max( capBaked, fold * 0.85 ) * smoothstep( 0.8, 3.5, colDepth ) * seaK, lace );
	// the surf: the whitewater of a breaking wave and its bore, the lace it leaves behind (dissolving through
	// the foam texture's cell walls), and the foam riding the swash's leading edge
	let surfFoam = waterFoamCover( sat( sw.foam + sw.trail * 0.8 * ( 1.0 - sw.face * 0.72 ) ), lace );
	let edgeFoam = waterFoamCover( sat( swash.foam ), lace );
