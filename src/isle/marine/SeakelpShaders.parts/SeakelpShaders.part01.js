// ============================================================================
// seakelp2 WGSL Shaders Adapted to isle19's Endless Archipelago & Heightfield
// ============================================================================

import { SEA_N, SEA_TROUGH_SHARE } from '../water/SeaState.js';

// ============================================================================
// The sea over the kelp — inextensible, arc-length-preserving surface bending
// ============================================================================
// Real kelp stipes and seagrass blades are rooted at their holdfasts and cannot stretch on a wave crest or
// shrink like an accordion inside a trough. Every kelp column, stem strand, attached leaf, standalone ribbon
// weed, glint and cross-plane imposter is integrated along a strictly unit-speed curve (||dP/ds|| === 1):
//
//   1. Exact Eulerian wave surface: ALL SEA_N (22) Gerstner wave trains are uploaded in struct G (wa, wb),
//      so omitted-wave margin drops to zero even in shallow 4 m water during a full storm. A single exact 2x2
//      Newton Jacobian inversion maps any horizontal world point back to the water parcel standing over it,
//      matching WaterSheets._seaAt and WaveWGSL.js to centimetres.
//   2. Under a wave crest (surface above the plant's natural height): the plant NEVER stretches vertically
//      above its grown length. It stands upright to its true length, swaying gently sideways along a unit-speed
//      arc driven by depth-decayed orbital surge (displacement + velocity) and soft ambient underwater motion.
//   3. Under a wave trough (surface drops below the plant's natural height): the lower stem rises naturally
//      from its bolted rock holdfast (even on elevated 3D reef mesas and arches), sweeps through a smooth C1
//      bending knee, and the full excess length trails gracefully along the underside of the actual curved 3D
//      wave surface — sampled via lazy C1 cubic Hermite spline stations along the trailing direction so every
//      vertex on a column follows the exact same continuous curve with zero stretching, zero shrinking, and
//      zero 180-degree directional flipping when orbital flow reverses.
//   4. Individual blades and standalone ribbon weeds preserve 100% exact row-by-row arc length and width via
//      orthogonal Rodrigues rotation onto the bent spine tangent plus bladeSurfaceWalk, rolling flat under the
//      meniscus so neither tips nor edges breach the wave and sunlight/caustics illuminate the canopy cleanly.
export const KELP_SEA_K = SEA_N;
export const KELP_UB_FLOATS = 68 + KELP_SEA_K * 8 + 12 + 4;
export const KELP_G_WGSL = `struct G { vp: mat4x4f, sm: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, sun: vec4f, res: vec4f, mis: vec4f, fogc: vec4f, fogp: vec4f,
  wa: array<vec4f, ${ KELP_SEA_K }>, wb: array<vec4f, ${ KELP_SEA_K }>, wt: array<vec4f, 3>, wd: vec4f };`;
export const KELP_SEA_WGSL = /* wgsl */`
const KSEA_N = ${ KELP_SEA_K };
const KSEA_SWAY = ${ Math.min( 8, KELP_SEA_K ) };
const KSEA_TROUGH = ${ SEA_TROUGH_SHARE };

struct KSurf { h: f32, gx: f32, gz: f32 };
struct KSpine { p: vec3f, t: vec3f, canopy: f32, ux: f32, uz: f32, cEnd: f32, gx: f32, gz: f32 };
struct KBlade { p: vec3f, t: vec3f, canopy: f32 };

// Fast tabulated upper bound of all wave amplitudes over still water this deep (for early exit).
fn kseaSum(depth: f32) -> f32 {
  let t = sqrt(clamp(depth, 0., 36.) / 36.) * 8.;
  let i = min(u32(t), 7u); let j = i + 1u;
  return mix(g.wt[i >> 2u][i & 3u], g.wt[j >> 2u][j & 3u], t - f32(i));
}

// Shortest-arc orthogonal rotation (SO(3)) mapping (0, 1, 0) -> unit vector T (preserves exact length).
fn kseaTurnUp(v: vec3f, T: vec3f) -> vec3f {
  let k = 1. / max(1. + T.y, .02);
  let a = vec3f(T.z, 0., -T.x);
  return v * T.y + cross(a, v) + a * (dot(a, v) * k);
}

// Shortest-arc orthogonal rotation (SO(3)) mapping unit vector a -> unit vector b.
fn kseaRotBetween(a: vec3f, b: vec3f, v: vec3f) -> vec3f {
  let c = dot(a, b);
  if (c > .9999) { return v; }
  let ax = cross(a, b);
  let k = 1. / max(1. + c, .02);
  return v * c + cross(ax, v) + ax * (dot(ax, v) * k);
}

// Exact Eulerian wave surface height & slope at local horizontal point xz via 1-step 2x2 Newton Gerstner inverse.
fn kseaSurf(xz: vec2f, att: array<f32, KSEA_N>, lim: f32) -> KSurf {
  if (lim <= 1e-5) { return KSurf(0., 0., 0.); }
  var dx = 0.; var dz = 0.;
  var sxx = 0.; var szz = 0.; var sxz = 0.;
  for (var i = 0; i < KSEA_N; i++) {
    let ck = g.wb[i].y * att[i];
    if (ck <= 1e-4) { continue; }
    let A = g.wa[i];
    let th = dot(xz, A.xy) + A.z;
    let sn = sin(th) * ck; let cs = cos(th) * ck;
    dx -= A.x * sn; dz -= A.y * sn;
    sxx += A.x * A.x * cs; szz += A.y * A.y * cs; sxz += A.x * A.y * cs;
  }
  dx *= lim; dz *= lim; sxx *= lim; szz *= lim; sxz *= lim;
  let jac0 = max((1. - sxx) * (1. - szz) - sxz * sxz, .25);
  let rx = xz.x - (dx * (1. - szz) + dz * sxz) / jac0;
  let rz = xz.y - (dz * (1. - sxx) + dx * sxz) / jac0;
  let rp = vec2f(rx, rz);

  var h = 0.; var hx = 0.; var hz = 0.;
  var jxx = 0.; var jzz = 0.; var jxz = 0.;
  for (var i = 0; i < KSEA_N; i++) {
    let a = att[i];
    let amp = g.wa[i].w * a;
    if (amp <= 1e-5) { continue; }
    let A = g.wa[i];
    let th = dot(rp, A.xy) + A.z;
    let sn = sin(th); let cs = cos(th);
    let q = g.wb[i].y * cs * a;
    h += amp * cs;
    hx -= A.x * amp * sn; hz -= A.y * amp * sn;
    jxx += A.x * A.x * q; jzz += A.y * A.y * q; jxz += A.x * A.y * q;
  }
  hx *= lim; hz *= lim; jxx *= lim; jzz *= lim; jxz *= lim;
  let jac = max((1. - jxx) * (1. - jzz) - jxz * jxz, .2);
  return KSurf(h * lim, (hx * (1. - jzz) + hz * jxz) / jac, (hz * (1. - jxx) + hx * jxz) / jac);
}

// Cohesive horizontal wave orbital surge slope from the top KSEA_SWAY dominant trains (same in deep & shallow water -> zero seam).
fn kseaSurge(xz: vec2f, depth: f32, lim: f32) -> vec2f {
  if (lim <= 1e-5) { return vec2f(0.); }
  var s = vec2f(0.);
  for (var i = 0; i < KSEA_SWAY; i++) {
    let a = ss(0., g.wb[i].x, depth);
    let A = g.wa[i];
    let th = dot(xz, A.xy) + A.z;
    // Blend orbital particle displacement (-sin * ck) with phase-leading orbital velocity (+cos * omega*amp/k)
    let f = -sin(th) * g.wb[i].y * a * .11 + cos(th) * g.wb[i].w * a * .09;
    s += A.xy * f;
  }
  s *= lim;
  let sl = length(s);
  if (sl <= 1e-5) { return vec2f(0.); }
  let cap = (sl / sqrt(1. + sl * sl)) * .52;
  return s * (cap / sl);
}

// Harmonic ocean wave sway displacement matching seakelp2: dual-frequency wave with spatial propagation
fn kseaSway(p: vec2f, h: f32, t: f32) -> vec2f {
  let ph = dot(p, vec2f(.031, .017));
  let u = max(h, 0.);
  let a = .024 * pow(u, 1.25);
  return a * (vec2f(sin(t * .5 + ph + u * .09), cos(t * .37 + ph * 1.3 + u * .07))
            + .35 * vec2f(sin(t * 1.3 + ph * 3. + u * .3), cos(t * 1.1 + ph * 2. + u * .23)));
}

// Exact derivative of kseaSway with respect to height h: yields the instantaneous unit-speed tangent slope
// that integrates to seakelp2 wave sway without ever stretching or shrinking the stem.
fn kseaSwaySlope(p: vec2f, h: f32, t: f32) -> vec2f {
  let u = max(h, 0.);
  let ph = dot(p, vec2f(.031, .017));
  let a = .024 * pow(u, 1.25);
  let da = select(.030 * pow(u, .25), 0., u <= 1e-4);
  let th1x = t * .5 + ph + u * .09;
  let th1z = t * .37 + ph * 1.3 + u * .07;
  let th2x = t * 1.3 + ph * 3. + u * .3;
  let th2z = t * 1.1 + ph * 2. + u * .23;
  let w1 = vec2f(sin(th1x), cos(th1z));
  let w2 = vec2f(sin(th2x), cos(th2z));
  let dw1 = vec2f(.09 * cos(th1x), -.07 * sin(th1z));
  let dw2 = vec2f(.30 * cos(th2x), -.23 * sin(th2z));
  let raw = da * (w1 + .35 * w2) + a * (dw1 + .35 * dw2);
  let sl = length(raw);
  if (sl <= 1e-5) { return vec2f(0.); }
  let cap = (sl / sqrt(1. + sl * sl * .6)) * .78;
  return raw * (cap / sl);
}

// Gentle underwater ambient sway slope (integrated as unit tangent so it never stretches tall kelp).
fn kseaAmbientTilt(vxz: vec2f, sig: f32, t: f32) -> vec2f {
  let rootAtten = ss(0., 1.0, sig);
  return kseaSwaySlope(vxz, sig, t) * rootAtten;
}

// Free-water unit tangent at arc height sig along a stem (depends ONLY on sig & root, never on query s).
fn kseaFreeTan(sig: f32, rootDepth: f32, lean: vec2f, vxz: vec2f, swayOn: f32, t: f32) -> vec3f {
  let below = max(rootDepth - sig, 0.);
  let env = exp(-.055 * below) * ss(0., min(3., max(.5 * rootDepth, .25)), sig);
  var tx = lean.x * env;
  var tz = lean.y * env;
  if (swayOn > .5) {
    let atilt = kseaAmbientTilt(vxz, sig, t);
    tx += atilt.x; tz += atilt.y;
  }
  let inv = 1. / sqrt(1. + tx * tx + tz * tz);
  return vec3f(tx * inv, inv, tz * inv);
}

// Smooth, non-singular canopy trailing direction: dominant swell Stokes drift (varied smoothly by virtual-world
// patch curl so floating-origin shifts never twitch it) plus bounded orbital surge (never flips 180 deg).
fn kseaTrailDir(vxz: vec2f, lean: vec2f) -> vec2f {
  let turn = .52 * sin(vxz.x * .043 + vxz.y * .061) + .24 * cos(vxz.x * .11 - vxz.y * .083);
  let ct = cos(turn); let st = sin(turn);
  let hdg = select(vec2f(1., 0.), g.wd.xy, dot(g.wd.xy, g.wd.xy) > 1e-4);
  let baseD = vec2f(hdg.x * ct - hdg.y * st, hdg.x * st + hdg.y * ct);
  let raw = baseD + lean * .65;
  let rl = length(raw);
  return select(baseD, raw / rl, rl > 1e-4);
}

// C1 cubic Hermite spline returning (value, derivative) across [0, L].
fn kseaHermite(r: f32, L: f32, h0: f32, m0: f32, h1: f32, m1: f32) -> vec2f {
  let t = clamp(r / L, 0., 1.);
  let t2 = t * t; let t3 = t2 * t;
  let h = (2. * t3 - 3. * t2 + 1.) * h0 + (t3 - 2. * t2 + t) * (m0 * L)
        + (-2. * t3 + 3. * t2) * h1 + (t3 - t2) * (m1 * L);
  let dh = ((6. * t2 - 6. * t) * h0 + (3. * t2 - 4. * t + 1.) * (m0 * L)
         + (-6. * t2 + 6. * t) * h1 + (3. * t2 - 2. * t) * (m1 * L)) / L;
  return vec2f(h, dh);
}

// Fixed-stride free-water unit-speed walk from 0 to sEnd: identical polyline for all queries on the same stem.
fn kseaWalkFree(root: vec3f, sEnd: f32, rootDepth: f32, lean: vec2f, vxz: vec2f, swayOn: f32, t: f32) -> vec4f {
  var p = root;
  var sig = 0.;
  let step = max(rootDepth * .125, .5);
  var rem = sEnd;
  for (var i = 0; i < 10; i++) {
    if (rem <= 1e-5) { break; }
    let ds = select(min(rem, step), rem, i == 9);
    let tc = kseaFreeTan(sig + step * .5, rootDepth, lean, vxz, swayOn, t);
    p += tc * ds;
    sig += ds;
    rem -= ds;
  }
  return vec4f(p, sig);
}

// Exact inextensible unit-speed kelp spine anchored at true rock holdfast root (local) / rootVirt (virtual).
// s: arc-length distance up the stem from the holdfast (m). seaDepth: still water depth over terrain baseY (m).
fn kelpSpine(root: vec3f, rootVirt: vec3f, s: f32, seaDepth: f32, swayOn: f32) -> KSpine {
  let sea = g.mis.w;
  let time = g.cam.w;
  if (s <= 1e-4) {
    let u0 = kseaTrailDir(rootVirt.xz, vec2f(0.));
    return KSpine(root, vec3f(0., 1., 0.), 0., u0.x, u0.y, sea - .18, 0., 0.);
  }
  let rootDepth = max(sea - root.y, .1);
  let topDepth = sea - (root.y + s);

  // Static still-water path (shadow map bake or inland dive): zero wave evaluation, still strictly inextensible.
  if (g.wd.w < .5) {
    let uS = kseaTrailDir(rootVirt.xz, vec2f(0.));
    let cStill = sea - .18;
    if (root.y + s <= cStill - .35) {
      let wf = kseaWalkFree(root, s, rootDepth, vec2f(0.), rootVirt.xz, swayOn, time);
      let tf = kseaFreeTan(s, rootDepth, vec2f(0.), rootVirt.xz, swayOn, time);
      return KSpine(wf.xyz, tf, 0., uS.x, uS.y, cStill, 0., 0.);
    }
    let availS = max(cStill - root.y, 0.);
    let rS = clamp(availS * .28, .22, 1.4);
    let sSafeS = min(s, max(availS - rS - .3, 0.));
    var ps = root;
    var ts = vec3f(0., 1., 0.);
    if (sSafeS > 1e-4) {
      ps = kseaWalkFree(root, sSafeS, rootDepth, vec2f(0.), rootVirt.xz, swayOn, time).xyz;
      ts = kseaFreeTan(sSafeS, rootDepth, vec2f(0.), rootVirt.xz, swayOn, time);
    }
    var sigS = sSafeS; var remS = s - sigS; var canS = 0.;
    let dsS = clamp(rS * .22, .10, .35);
    let bedS = root.y + .04;
    for (var it = 0; it < 20; it++) {
      if (remS <= 1e-5) { break; }
      let stride = select(dsS, dsS * 2.5, it >= 12);
      let ds = select(min(remS, stride), remS, it == 19);
      let tf = kseaFreeTan(sigS, rootDepth, vec2f(0.), rootVirt.xz, swayOn, time);
      let room = cStill - ps.y;
      let bend = 1. - ss(0., rS, room);
      canS = max(canS, bend);
      var tc = tf;
      if (bend > 0.) {
        let slE = clamp(min(room, 0.) * 3.2, -1.5, 1.5);
        let tSurf = normalize(vec3f(uS.x, slE, uS.y));
        let b = bend * bend * (2. - bend);
        tc = normalize(mix(tf, tSurf, b));
      }
      if (ps.y < bedS + .12 && tc.y < 0.) {
        let bL = 1. - ss(0., .12, ps.y - bedS);
        let tyN = mix(tc.y, 0., bL);
        let hN = sqrt(max(1. - tyN * tyN, 0.));
        let hC = length(tc.xz);
        let hd = select(uS, tc.xz / hC, hC > 1e-4);
        tc = vec3f(hd.x * hN, tyN, hd.y * hN);
      }
      ps += tc * ds; ts = tc; sigS += ds; remS -= ds;
    }
    return KSpine(ps, ts, canS, uS.x, uS.y, cStill, 0., 0.);
  }

  let sumTab = kseaSum(seaDepth);
  let limTab = min(1., KSEA_TROUGH * seaDepth / (sumTab + 1e-3));
  let maxT = sumTab * limTab;
  // Tidewater's shore breaker envelope dies out completely by depth = 14 m (WaveWGSL.js SHORE_DEEP);
  // keep full surf trough clearance through 11 m and fade smoothly to 16 m for sloping beds.
  let surfMargin = g.wd.z * (1. - ss(11., 16., seaDepth));

  var lean = vec2f(0.);
  if (topDepth < 48.) {
    lean = kseaSurge(root.xz, seaDepth, limTab);
  }
  let uDir = kseaTrailDir(rootVirt.xz, lean);

  // Early exit 1: safely below the deepest possible wave trough + bending knee (zero kseaSurf evaluations).
  if (topDepth >= maxT + surfMargin + 2.8) {
    let wf = kseaWalkFree(root, s, rootDepth, lean, rootVirt.xz, swayOn, time);
    let tf = kseaFreeTan(s, rootDepth, lean, rootVirt.xz, swayOn, time);
    return KSpine(wf.xyz, tf, 0., uDir.x, uDir.y, sea - maxT - surfMargin - .18, 0., 0.);
  }

  // Exact shoaling weights and exact trough limiter across all KSEA_N trains (matches WaveWGSL / _seaAt).
  var att: array<f32, KSEA_N>;
  var sumSel = 0.;
  for (var i = 0; i < KSEA_N; i++) {
    let a = ss(0., g.wb[i].x, seaDepth);
    att[i] = a;
    sumSel += g.wa[i].w * a;
  }
  let lim = min(1., KSEA_TROUGH * seaDepth / (sumSel + 1e-3));
  let m = .18 + surfMargin;

  let sf0 = kseaSurf(root.xz, att, lim);
  let c0 = sea + sf0.h - m;
  let sl0 = sf0.gx * uDir.x + sf0.gz * uDir.y;
  let bedFloor = root.y + .04;

  // Knee radius R depends ONLY on available room at the root (never on query s -> identical stem curve!).
  let avail0 = max(c0 - root.y, 0.);
  let R = clamp(avail0 * .28, .22, 1.65);

  // Early exit 2: currently under a wave crest with full clearance below the bending knee (1 kseaSurf call).
  let gMag0 = length(vec2f(sf0.gx, sf0.gz));
  let sSafeMax = max(avail0 - R - .8 - gMag0 * 1.8, 0.);
  if (s <= sSafeMax) {
    let wf = kseaWalkFree(root, s, rootDepth, lean, rootVirt.xz, swayOn, time);
    let tf = kseaFreeTan(s, rootDepth, lean, rootVirt.xz, swayOn, time);
    let cAt = c0 + sf0.gx * (wf.x - root.x) + sf0.gz * (wf.z - root.z);
    return KSpine(wf.xyz, tf, 0., uDir.x, uDir.y, cAt, sf0.gx, sf0.gz);
  }

  // Lazy C1 cubic Hermite spline stations along root.xz + r * uDir (0, 5.5, 12.5, 22 m).
  // Fixed station distances guarantee every vertex along a column traces the exact same curved wave ceiling!
  let L1 = 5.5; let L2 = 12.5; let L3 = 22.0;
  let sf1 = kseaSurf(root.xz + uDir * L1, att, lim);
  let c1 = sea + sf1.h - m; let sl1 = sf1.gx * uDir.x + sf1.gz * uDir.y;
  var has2 = false; var has3 = false;
  var c2 = c1; var sl2 = sl1;
  var c3 = c1; var sl3 = sl1;
  let perpU = vec2f(-uDir.y, uDir.x);
  let gPerp0 = sf0.gx * perpU.x + sf0.gz * perpU.y;

  // Walk the free-water trunk up to exact sSafeMax (seamless C1 match across s == sSafeMax).
  var p = root;
  var tCur = vec3f(0., 1., 0.);
  if (sSafeMax > 1e-4) {
    p = kseaWalkFree(root, sSafeMax, rootDepth, lean, rootVirt.xz, swayOn, time).xyz;
    tCur = kseaFreeTan(sSafeMax, rootDepth, lean, rootVirt.xz, swayOn, time);
  }

  var sig = sSafeMax;
  var rem = s - sig;
  var canopy = 0.;
  let dsFine = clamp(R * .20, .08, .30);
  var cLoc = c0; var slU = sl0;

  // Canonical fixed-grid unit-speed march through the bending knee and along the curved wave surface.
  // Tangent tc depends strictly on the node state (never on partial final ds), guaranteeing ||dP/ds|| === 1.
  for (var it = 0; it < 34; it++) {
    if (rem <= 1e-5) { break; }
    let stride = select(select(dsFine, dsFine * 2.2, it >= 16), dsFine * 4.5, it >= 24);
    let ds = select(min(rem, stride), rem, it == 33);

    let dpxz = p.xz - root.xz;
    let r = dot(dpxz, uDir);
    let rp = dot(dpxz, perpU);
    if (r <= 0.) {
      cLoc = c0 + sl0 * r; slU = sl0;
    } else if (r <= L1) {
      let hm = kseaHermite(r, L1, c0, sl0, c1, sl1);
      cLoc = hm.x; slU = hm.y;
    } else if (r <= L2) {
      if (!has2) {
        has2 = true;
        let sf2 = kseaSurf(root.xz + uDir * L2, att, lim);
        c2 = sea + sf2.h - m; sl2 = sf2.gx * uDir.x + sf2.gz * uDir.y;
      }
      let hm = kseaHermite(r - L1, L2 - L1, c1, sl1, c2, sl2);
      cLoc = hm.x; slU = hm.y;
    } else {
      if (!has2) {
        has2 = true;
        let sf2 = kseaSurf(root.xz + uDir * L2, att, lim);
        c2 = sea + sf2.h - m; sl2 = sf2.gx * uDir.x + sf2.gz * uDir.y;
      }
      if (!has3) {
        has3 = true;
        let sf3 = kseaSurf(root.xz + uDir * L3, att, lim);
        c3 = sea + sf3.h - m; sl3 = sf3.gx * uDir.x + sf3.gz * uDir.y;
      }
      let hm = kseaHermite(r - L2, L3 - L2, c2, sl2, c3, sl3);
      cLoc = hm.x + max(r - L3, 0.) * sl3; slU = hm.y;
    }
    cLoc += gPerp0 * rp;

    let tf = kseaFreeTan(sig, rootDepth, lean, rootVirt.xz, swayOn, time);
    let room = cLoc - p.y;
    let bend = 1. - ss(0., R, room);
    canopy = max(canopy, bend);

    var tc = tf;
    if (bend > 0.) {
      let slEff = clamp(slU + min(room, 0.) * 3.2, -1.7, 1.7);
      let invSU = 1. / sqrt(1. + slEff * slEff);
      let tSurf = vec3f(uDir.x * invSU, slEff * invSU, uDir.y * invSU);
      let b = bend * bend * (2. - bend);
      let rawT = mix(tf, tSurf, b);
      let tl = length(rawT);
      tc = select(tSurf, rawT / tl, tl > 1e-4);
    }

    // Tangent-level seabed/rock holdfast guard: drapes flat along the bed while preserving exact unit length.
    let aboveBed = p.y - bedFloor;
    if (aboveBed < .14 && tc.y < 0.) {
      let bLock = 1. - ss(0., .14, aboveBed);
      let tyN = mix(tc.y, 0., bLock);
      let hN = sqrt(max(1. - tyN * tyN, 0.));
      let hC = length(tc.xz);
      let hd = select(uDir, tc.xz / hC, hC > 1e-4);
      tc = vec3f(hd.x * hN, tyN, hd.y * hN);
    }

    p += tc * ds;
    tCur = tc;
    sig += ds;
    rem -= ds;
  }

  // Exact ceiling & gradient at final endpoint for attached leaf folding and flat canopy normals.
  let fdxz = p.xz - root.xz;
  let fr = dot(fdxz, uDir);
  let frp = dot(fdxz, perpU);
  var cEnd = c0; var slEnd = sl0;
  if (fr <= 0.) {
    cEnd = c0 + sl0 * fr; slEnd = sl0;
  } else if (fr <= L1) {
    let hm = kseaHermite(fr, L1, c0, sl0, c1, sl1);
    cEnd = hm.x; slEnd = hm.y;
  } else if (fr <= L2) {
    if (!has2) {
      has2 = true;
      let sf2 = kseaSurf(root.xz + uDir * L2, att, lim);
      c2 = sea + sf2.h - m; sl2 = sf2.gx * uDir.x + sf2.gz * uDir.y;
    }
    let hm = kseaHermite(fr - L1, L2 - L1, c1, sl1, c2, sl2);
    cEnd = hm.x; slEnd = hm.y;
  } else {
    if (!has2) {
      has2 = true;
      let sf2 = kseaSurf(root.xz + uDir * L2, att, lim);
      c2 = sea + sf2.h - m; sl2 = sf2.gx * uDir.x + sf2.gz * uDir.y;
    }
    if (!has3) {
      has3 = true;
      let sf3 = kseaSurf(root.xz + uDir * L3, att, lim);
      c3 = sea + sf3.h - m; sl3 = sf3.gx * uDir.x + sf3.gz * uDir.y;
    }
    let hm = kseaHermite(fr - L2, L3 - L2, c2, sl2, c3, sl3);
    cEnd = hm.x + max(fr - L3, 0.) * sl3; slEnd = hm.y;
  }
  cEnd += gPerp0 * frp;
  let gOut = uDir * slEnd + perpU * gPerp0;
  return KSpine(p, tCur, canopy, uDir.x, uDir.y, cEnd, gOut.x, gOut.y);
}

// Standalone inextensible point mapper (used by tools/water-check.mjs): maps a grown point p over engineBaseY
// along the exact unit-speed kelpSpine so holdfasts stay fixed, stems never stretch or shrink, and crowns
// smoothly bend along the wave surface without ever breaching it.
fn seaOrbit(p: vec3f, vp: vec3f) -> vec3f {
  let sea = g.mis.w;
  let by = engineBaseY(p, vp);
  let depth = max(sea - by, 0.);
  let py = min(p.y, sea - .18);
  let s = max(py - by, 0.);
  let sp = kelpSpine(vec3f(p.x, by, p.z), vec3f(vp.x, by, vp.z), s, depth, 0.);
  return sp.p;
}

// Exact fixed-stride unit-speed arc-length walk for an individual leaf or standalone ribbon weed approaching the
// water surface. Preserves exact row-by-row arc length (zero knee stretch, zero vertical squash).
fn bladeSurfaceWalk(
  base: vec3f, len: f32, v: f32, dW: vec3f, peW: vec3f, ka: f32,
  cSafe: f32, grad: vec2f, uDir: vec2f, floorY: f32, useFloor: bool
) -> KBlade {
  let s = v * len;
  if (s <= 1e-4) { return KBlade(base, dW, 0.); }
  let hRaw = dW.xz + uDir * .55;
  let hLen = length(hRaw);
  let hDir = select(uDir, hRaw / hLen, hLen > 1e-4);
  let sl = dot(grad, hDir);
  let band = clamp(max(cSafe - base.y, 0.) * .42, .14, .55);
  let stride = max(len * .1, .12);
  let invLen = 1. / max(len, 1e-4);
  var p = base;
  var tCur = dW;
  var sig = 0.;
  var rem = s;
  var canopy = 0.;
  for (var it = 0; it < 12; it++) {
    if (rem <= 1e-5) { break; }
    let ds = select(min(rem, stride), rem, it == 11);
    let vr = min(sig + stride * .5, len) * invLen;
    let tf = normalize(dW * cos(ka * vr) + peW * sin(ka * vr));
    let cLoc = cSafe + dot(grad, p.xz - base.xz);
    let room = cLoc - p.y;
    let bend = 1. - ss(0., band, room);
    canopy = max(canopy, bend);
    var tc = tf;
    if (bend > 0.) {
      let slEff = clamp(sl + min(room, 0.) * 4.8, -1.7, 1.7);
      let invS = 1. / sqrt(1. + slEff * slEff);
      let tSurf = vec3f(hDir.x * invS, slEff * invS, hDir.y * invS);
      let b = bend * bend * (2. - bend);
      let rawT = mix(tf, tSurf, b);
      let tl = length(rawT);
      tc = select(tSurf, rawT / tl, tl > 1e-4);
    }
    if (useFloor && p.y < floorY + .1 && tc.y < 0.) {
      let bL = 1. - ss(0., .1, p.y - floorY);
      let tyN = mix(tc.y, 0., bL);
      let hN = sqrt(max(1. - tyN * tyN, 0.));
      let hC = length(tc.xz);
      let hd = select(hDir, tc.xz / hC, hC > 1e-4);
      tc = vec3f(hd.x * hN, tyN, hd.y * hN);
    }
    p += tc * ds;
    tCur = tc;
    sig += ds;
    rem -= ds;
  }
  return KBlade(p, tCur, canopy);
}

// Rigid center-sampled wave clearance for swimming wildlife (fish & manta rays): never stretches or squashes bodies.
fn seaSwimClamp(center: vec3f, centerVirt: vec3f, clearance: f32) -> vec3f {
  let sea = g.mis.w;
  var c = vec3f(center.x, min(center.y, sea - clearance), center.z);
  if (g.wd.w < .5) { return c; }
  let by = engineBaseY(c, centerVirt);
  let depth = max(sea - by, 0.);
  let sumTab = kseaSum(depth);
  let limTab = min(1., KSEA_TROUGH * depth / (sumTab + 1e-3));
  let surfMargin = g.wd.z * (1. - ss(11., 16., depth));
  if (sea - c.y >= sumTab * limTab + surfMargin + clearance + .6) { return c; }
  var att: array<f32, KSEA_N>;
  var sumSel = 0.;
  for (var i = 0; i < KSEA_N; i++) {
    let a = ss(0., g.wb[i].x, depth);
    att[i] = a;
    sumSel += g.wa[i].w * a;
  }
  let lim = min(1., KSEA_TROUGH * depth / (sumSel + 1e-3));
  let sf = kseaSurf(c.xz, att, lim);
  let top = sea + sf.h - clearance - surfMargin;
  c.y = max(min(c.y, top), min(center.y, by + .35));
  return c;
}
`;

export function createSeakelpShaders( { LV = 0, SHADOW = 2048, SHADOWS = SHADOW > 0 } = {} ) {
	const SH_SIZE = SHADOW > 0 ? SHADOW : 1024;

	const W_NOISE = /* wgsl */`
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
fn h31(p: vec3f) -> f32 { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h33(p: vec3f) -> vec3f { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn vn(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3f(1., 0., 0.)), u.x), mix(h31(i + vec3f(0., 1., 0.)), h31(i + vec3f(1., 1., 0.)), u.x), u.y),
             mix(mix(h31(i + vec3f(0., 0., 1.)), h31(i + vec3f(1., 0., 1.)), u.x), mix(h31(i + vec3f(0., 1., 1.)), h31(i + vec3f(1., 1., 1.)), u.x), u.y), u.z);
}
fn fbm(p: vec3f, n: i32) -> f32 {
  var a = .5; var s = 0.; var q = p;
  for (var i = 0; i < n; i++) { s += a * vn(q); q = q * 2.03 + vec3f(17.1, 31.7, 5.3); a *= .5; }
  return s / (1. - 2. * a);
}
fn wor(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); var d = 9.;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) {
    let o = vec3f(f32(x), f32(y), f32(z)); let r = o + h33(i + o) - f; d = min(d, dot(r, r));
  } } }
  return sqrt(d);
}
fn seaFloorBase(x: f32, z: f32) -> f32 {
  let u = sin(x * .0045 + cos(z * .0038) * 1.5) * .5 + cos(z * .0041 - sin(x * .0033) * 1.5) * .5;
  let v = sin(x * .013 - z * .011 + 1.7) * .5 + cos(x * .009 + z * .015 - .8) * .5;
  let w = sin(x * .029 + sin(z * .025)) * .5 + cos(z * .027 - cos(x * .021)) * .5;
  let tr = max(0., 1. - abs(sin(x * .0027 + z * .0021 + sin(x * .0045) * .8)) * 4.2);
  let trench = tr * tr * -68.;
  let pk = max(0., u * .6 + v * .4 - .15);
  let peak = pk * pk * 48.;
  let raw = -62. + u * 64. + v * 28. + w * 11. + trench + peak;
  if (raw <= -18.) { return raw; }
  return -6. - 12. * exp(-(raw + 18.) / 12.);
}
`;

	// ---------------------------------------------------------------- terrain density (compute, per streaming chunk, driven by engine heightfield H)
	const W_DENS = W_NOISE + /* wgsl */`
struct U { n: vec4u, o: vec4f, c: vec4u, misc: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> D: array<f32>;
@group(0) @binding(2) var<storage, read> P: array<vec4f>;
@group(0) @binding(3) var<storage, read> H: array<vec2f>;
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
fn smin(a: f32, b: f32, k: f32) -> f32 { return -smax(-a, -b, k); }
fn seg2(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn seg3(p: vec3f, a: vec3f, b: vec3f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn dens(p: vec3f, baseY: f32, seaMask: f32, seaLevel: f32) -> f32 {
  let depth = max(seaLevel - baseY, 0.);
  let relief = ss(1.7, 9.5, depth) * seaMask;
  if (relief <= .001) {
    return baseY - p.y;
  }
  let pr = vec3f(p.x, p.y - baseY - 45.5, p.z);
  let w = vec3f(fbm(pr * .04 + 11., 3), fbm(pr * .04 + 47., 3), fbm(pr * .04 + 83., 3)) - .5;
  let q = p + w * vec3f(15., 6., 15.) * relief;
  let g0 = baseY + relief * (7. * (fbm(vec3f(q.xz * .011, 3.), 4) - .5) + 1.6 * (fbm(vec3f(q.xz * .07, 9.), 3) - .5));
  let tn = 3. * relief * (fbm(vec3f(q.xz * .09, 2.), 3) - .5);
  let maxRise = max(depth - 2.3, 0.) * relief;
  var dm = -1e3; var de = 1e3;
  var k = 0u;
  for (var i = 0u; i < u.c.x; i++) {
    let a = P[k]; let b = P[k + 1u]; k += 2u;
    let topY = baseY + min(b.y * relief, maxRise);
    let yr = clamp((p.y - g0) / max(topY - g0, 4.), 0., 1.3);
    var e = seg2(q.xz, a.xy, a.zw) - b.x;
    e -= (b.z * ss(.3, .92, yr) + 3. * (1. - yr) * (1. - yr) - b.w * ss(.0, .5, yr) * (1. - ss(.5, 1., yr))) * relief;
    dm = smax(dm, smin(-e, topY + tn - p.y, 3.), 2.5);
    de = min(de, e);
  }
  var clr = 0.;
  let kc = (u.c.x + u.c.y + u.c.z) * 2u;
  for (var i = 0u; i < u.c.w; i++) {
    let a = P[kc + i * 2u]; let b = P[kc + i * 2u + 1u];
    clr = max(clr, 1. - ss(0., b.y, seg2(q.xz, a.xy, a.zw) - b.x));
  }
  let n = fbm(vec3f(q.xz * .0125, 1.7), 4);
  let plat = ss(.50, .565, n) * (1. - clr);
  let th = g0 + plat * min((24. + 17. * fbm(vec3f(q.xz * .03, 5.), 2)) * relief, maxRise);
  var d = smax(g0 + 4.5 * relief * ss(10., 0., de) - p.y, mix(-1e3, dm, ss(.08, .35, relief)), 3. * relief + .2);
