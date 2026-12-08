    let below = max(sea - localAnchor.y, 0.);
    let swayW = clamp(hA * .28 + .45, .35, 1.25);
    let sigV = max(hA * .5 + v * len * max(d.y, .2), .08);
    let ambT = kseaAmbientTilt(virtXZ, sigV, t) * (1.2 + .5 * s1);
    var waveLean = vec2f(0.);
    var sumTab = 0.;
    var limTab = 0.;
    var surfMargin = 0.;
    if (g.wd.w > .5) {
      sumTab = kseaSum(seaDepth);
      limTab = min(1., KSEA_TROUGH * seaDepth / (sumTab + 1e-3));
      surfMargin = g.wd.z * (1. - ss(11., 16., seaDepth));
      if (below < 48.) {
        waveLean = kseaSurge(localAnchor.xz, seaDepth, limTab) * (exp(-.055 * below) * (.7 + .35 * s1));
      }
    }
    let totLean = ambT + waveLean;
    // Progressive arc-length-preserving curvature flex in the wave surge direction (exact circle length === len)
    let kFlex = kq + dot(pe.xz, totLean) * .75;
    let kaB = select(kFlex, .06, abs(kFlex) < .06);
    let sKB = sin(kaB * v); let cKB = cos(kaB * v);
    let lSgn = select(-1., 1., d.y >= -.15);
    let tLean = normalize(vec3f(totLean.x * lSgn * .72, 1., totLean.y * lSgn * .72));
    let dW = kseaTurnUp(d, tLean);
    let peW = kseaTurnUp(pe, tLean);
    let sdW = kseaTurnUp(sd, tLean);
    let tArc = normalize(dW * cKB + peW * sKB);
    let nArc = normalize(peW * cKB - dW * sKB);
    let uDir = kseaTrailDir(virtXZ, waveLean + ambT * .5);
    if (d.y > .35) { floorGuard = localAnchor.y + .02; }

    var cSurf = sea - .18;
    var grad = vec2f(0.);
    var maybeSurf = localAnchor.y + len > cSurf - .45;
    if (g.wd.w > .5 && sea - (localAnchor.y + len) < sumTab * limTab + surfMargin + 1.2) {
      var att: array<f32, KSEA_N>;
      var sumSel = 0.;
      for (var k2 = 0; k2 < KSEA_N; k2++) {
        let a2 = ss(0., g.wb[k2].x, seaDepth);
        att[k2] = a2;
        sumSel += g.wa[k2].w * a2;
      }
      let lim = min(1., KSEA_TROUGH * seaDepth / (sumSel + 1e-3));
      let sf = kseaSurf(localAnchor.xz, att, lim);
      cSurf = sea + sf.h - .18 - surfMargin;
      grad = vec2f(sf.gx, sf.gz);
      maybeSurf = true;
    }

    if (maybeSurf && d.y >= -.15) {
      let cSafe = cSurf - .04 - .03 * len;
      let bandB = clamp(max(cSafe - localAnchor.y, 0.) * .42, .14, .55);
      if (localAnchor.y + len > cSafe - bandB - len * length(grad) - .08) {
        let bl = bladeSurfaceWalk(localAnchor, len, v, dW, peW, kaB, cSafe, grad, uDir, localAnchor.y + .02, d.y > .35);
        cPos = bl.p;
        T0W = bl.t;
        Nbase = kseaRotBetween(tArc, bl.t, nArc);
        Sdbase = kseaRotBetween(tArc, bl.t, sdW);
        canopyK = bl.canopy;
        checkEdge = true;
      } else {
        cPos = localAnchor + len * (dW * (sKB / kaB) + peW * ((1. - cKB) / kaB));
        T0W = tArc; Nbase = nArc; Sdbase = sdW;
      }
    } else {
      cPos = localAnchor + len * (dW * (sKB / kaB) + peW * ((1. - cKB) / kaB));
      T0W = tArc; Nbase = nArc; Sdbase = sdW;
      if (maybeSurf && d.y < -.15) {
        // Hanging arch weed: stays rooted to overhead rock, safely tucked below extreme storm trough
        cPos.y = min(cPos.y, cSurf - .04);
        checkEdge = true;
      }
    }

    // Dynamic wave sway displacement matching seakelp2, with exact arc-length preservation
    // (chord distance from root is strictly <= v * len, so weed never stretches or shrinks)
    if (canopyK <= .001 && v > 1e-4) {
      let swV = kseaSway(virtXZ, sigV, t) * (1.2 + .5 * s1);
      let sw0 = kseaSway(virtXZ, max(hA * .5, .08), t) * (1.2 + .5 * s1);
      let dsw = swV - sw0;
      let r0 = cPos - localAnchor;
      let sArc = v * len;
      let rxz = r0.xz + dsw;
      let rDist = length(rxz);
      let rMax = sArc * .995;
      let rClamped = min(rDist, rMax);
      let hNorm = select(vec2f(1., 0.), rxz / max(rDist, 1e-4), rDist > 1e-4);
      let newXZ = hNorm * rClamped;
      let newY = select(r0.y, sign(r0.y) * sqrt(max(sArc * sArc - rClamped * rClamped, 0.)), sArc > 1e-4);
      cPos = localAnchor + vec3f(newXZ.x, newY, newXZ.y);
      if (maybeSurf && d.y >= -.15 && cPos.y > cSurf - .04) {
        cPos.y = cSurf - .04;
        checkEdge = true;
      }
    }

    let ripDamp = 1. - .68 * canopyK;
    cPos += Nbase * (wv * v * len * ripDamp);
    let tRip = normalize(T0W + Nbase * (wvSlope * ripDamp * .7));
    Nbase = normalize(Nbase - T0W * (wvSlope * ripDamp * .7));
    T0W = tRip;
    cCeil = cSurf;
    cGrad = grad;
    baseRef = localAnchor;
    midRef = localAnchor + T0W * (len * .5);
  }

  var S = Sdbase * cos(tw) + Nbase * sin(tw);
  var N2 = Nbase * cos(tw) - Sdbase * sin(tw);
  // As a blade bends under the water surface, roll its ribbon cross-section flat into the wave plane
  // (keeping ||S|| === 1 so exact blade width is preserved and edges never breach the meniscus)
  if (canopyK > .02) {
    let surfN = normalize(vec3f(-cGrad.x, 1., -cGrad.y));
    let sfRaw = cross(surfN, T0W);
    let sfL = length(sfRaw);
    if (sfL > 1e-4) {
      var sFlat = sfRaw / sfL;
      if (dot(sFlat, S) < 0.) { sFlat = -sFlat; }
      let flatW = ss(.06, .85, canopyK);
      let sMix = mix(S, sFlat, flatW);
      let sML = length(sMix);
      S = select(sFlat, sMix / sML, sML > 1e-4);
      var nFlat = cross(T0W, S);
      let nFL = length(nFlat);
      if (nFL > 1e-4) {
        nFlat /= nFL;
        if (dot(nFlat, N2) < 0.) { nFlat = -nFlat; }
        N2 = nFlat;
      }
    }
  }

  let farK = select((1. - ss(far * .8, far, cd)) * ss(.6, 2.2, distance(cPos, g.cam.xyz)) * ss(len * 1.1 + .5, len * 2.2 + 1.2, distance(midRef, g.cam.xyz)), 1., shp_);
  let ruf = sin(v * 10. + s2 * 30. + t * .6) * i.b.z * .36 * u * shape2(v) * nearK * (1. - .68 * canopyK);
  var p = cPos + S * (u * farK * halfWid) + N2 * ruf;
  if (checkEdge) {
    let cEdge = cCeil + dot(cGrad, p.xz - baseRef.xz) - .015;
    p.y = min(p.y, max(cEdge, floorGuard));
  }
  o.cp = g.vp * vec4f(p, 1.);
  o.wp = p;
  o.vw = p + virtOff;
  let vo = vol(p + vec3f(0., .8, 0.), o.vw + vec3f(0., .8, 0.));
  o.zv = vec3f(zone(vec3f(virtXZ.x, p.y, virtXZ.y)), vo.x, vo.y);
  let rufN = cos(v * 10. + s2 * 30. + t * .6) * u * .7 * nearK * (1. - .55 * canopyK);
  o.n = normalize(N2 + S * u * .55 - T0W * rufN);
  o.uv = vec2f(u, v);
  o.col = col; o.pr = pr; o.sd = vec2f(s1, s2); o.spc = spc;
  return o;
}
struct GO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) col: vec3f };
@vertex fn vsGl(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f) -> GO {
  var o: GO; let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.; let t = g.cam.w;
  let virtXZ = a.xz + chU.zw;
  let baseP = a.xyz + vec3f(chU.x, 0., chU.y);
  let nearTop = baseP.y > g.mis.w - .2;
  let jit = .08 * vec3f(sin(t * .7 + b.x * 50.), sin(t * .9 + b.x * 70.), cos(t * .8 + b.x * 90.));
  var p = baseP + jit;
  if (a.w > .01) {
    // Column glint: rides the exact same inextensible kelpSpine as the leaves it sits among
    let colRoot = vec3f(baseP.x, baseP.y - a.w, baseP.z);
    let colRootV = vec3f(virtXZ.x, colRoot.y, virtXZ.y);
    let seaDepth = max(g.mis.w - engineBaseY(colRoot, colRootV), 0.);
    let sp = kelpSpine(colRoot, colRootV, a.w, seaDepth, 1.);
    p = sp.p + jit * vec3f(1., 1. - .7 * sp.canopy, 1.);
    p.y = min(p.y, max(sp.cEnd + dot(vec2f(sp.gx, sp.gz), p.xz - sp.p.xz) - .02, colRoot.y + .04));
  } else {
    // Standalone weed glint: rides the wave sway
    let sigG = clamp(b.x * 2.8, .3, 3.5);
    let swG = kseaSway(virtXZ, sigG, t) * .75;
    p.x += swG.x; p.z += swG.y;
    p = seaSwimClamp(p, vec3f(virtXZ.x, p.y, virtXZ.y), .22);
  }
  let d = length(p - g.cam.xyz);
  let gFar = 76. * g.mis.z;
  if (d > gFar || dot(p - g.cam.xyz, g.fwd.xyz) < -1. || nearTop) { o.cp = vec4f(0., 0., -2., 1.); return o; }
  let tw = pow(.5 + .5 * sin(t * (.35 + .9 * hs(b.x)) + b.x * 100.), 4.);
  let sz = min(max(b.z, d * .0026), d * .0045);
  let w = p + (g.right.xyz * q.x + g.up.xyz * q.y) * sz;
  o.cp = g.vp * vec4f(w, 1.); o.uv = q;
  let vp = p + vec3f(chU.z - chU.x, 0., chU.w - chU.y);
  let z = zone(vp);
  let lit = .3 + 1.8 * shadow1(p) * sunE(vp.y, z).g;
  let e = b.z / sz;
  o.col = pal(b.y) * (.12 + tw * 1.7) * lit * e * e * ss(gFar, gFar * .38, d) * ss(.4, 1.5, d) * 14. * murkT(d);
  return o;
}
@fragment fn fsGl(i: GO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  return vec4f(min(i.col * exp(-r * 7.) * (1. - ss(.7, 1., r)), vec3f(10.)), 0.);
}
@fragment fn fs(i: LO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let dist = length(i.wp - g.cam.xyz);
  let ca = caus2(i.vw, dist);
  var n = normalize(i.n); if (!ff) { n = -n; }
  let V = normalize(g.cam.xyz - i.wp); let L = g.sun.xyz;
  let z = i.zv.x;
  let lt = textureSample(tD, sR, vec2f(i.uv.x * .13 + i.sd.x * 3.7, i.uv.y * .8 + i.sd.y * 5.3));
  let vv = vec4f(i.zv.y, i.zv.z, 0., 1.);
  let E = sunE(i.vw.y, z) * shadow1(i.wp + L * .3);
  let ndl = dot(n, L);
  var alb = i.col * (.72 + .28 * ss(0., .25, abs(i.uv.x))) * mix(.5, 1.12, i.uv.y) * (1. - .45 * ss(30., 8., dist) * ss(.6, 1., sin(i.uv.y * 40. - abs(i.uv.x) * 7. + i.sd.x * 40.))) * (.58 + .42 * ss(0., .13, abs(i.uv.x))) * (.5 + 1.0 * lt.b) * (.65 + .7 * lt.a);
  let ndv = sat(dot(n, V));
  let ir = .5 + .5 * cos(TAU * (vec3f(0., .33, .67) + ndv * 1.1 + i.sd.x * .22 + i.uv.y * .5 + .55));
  alb = mix(alb, alb * .5 + ir * vec3f(.15, .13, .30), i.pr.z * (1. - ndv) * .8);
  let tr = (max(-ndl, 0.) * .85 + .15) * i.pr.y;
  let trc = alb * mix(vec3f(1.), vec3f(1.5, 1.4, .75), sat(i.pr.y) * (1. - i.pr.z));
  let aov = sat((vv.r - .35) * 2.2) * mix(.45, 1., i.uv.y);
  let am = (amb(i.vw, n, vv.g, z) + amb(i.vw, -n, vv.g, z) * i.pr.y * .55 * vec3f(1.1, 1.15, .7) + side(i.vw, n, sat((vv.r - .35) * 1.8), z) * .6) * (.35 + .65 * aov);
  var c = E * (.06 + ca * 1.5) * (alb * max(ndl, 0.) + trc * tr) + alb * am;
  let H = normalize(V + L);
  c += E * (pow(sat(dot(n, H)), 40.) * (.45 + ir * i.pr.z * 2.) + pow(sat(dot(n, H)), 9.) * .07) + am * ir * i.pr.z * pow(1. - ndv, 3.) * 1.5;
  c += E * trc * i.pr.y * pow(sat(dot(-V, L)), 3.) * 1.2;
  c += alb * i.pr.w * (.5 + 3. * dot(am + E * .3, vec3f(.1, .5, .5)));
  let tw = pow(.5 + .5 * sin(g.cam.w * (.5 + i.sd.y * 1.4) + i.sd.x * 90.), 5.);
  let m = ss(.2, .0, abs(i.uv.y - (.35 + .45 * i.sd.y))) * (1. - i.uv.x * i.uv.x);
  let lit = .35 + E.g * 1.2;
  c += i.spc * i.pr.x * (.1 + tw) * m * lit * .6;
  return fin(fog(c, i.wp, z));
}

// ---- kelp-column imposters: two crossed planes, 6 curved vertical segments each (24 tris per column)
// bending smoothly along the exact same inextensible kelpSpine as the 3D leaves they replace, with
// smooth rotated normals and horizontal canopy flattening so neither plane ever stretches or breaches a wave.
const IMP_SEGS: u32 = 6u;
const IMP_VP: u32 = IMP_SEGS * 6u;
struct IO {
  @builtin(position) cp: vec4f,
  @location(0) wp: vec3f,
  @location(1) pl: vec2f,
  @location(2) @interpolate(flat) prm: vec4f,
  @location(3) @interpolate(flat) kd: vec4f,
  @location(4) n: vec3f,
  @location(5) vw: vec3f,
  @location(6) zv: vec3f,
};
@vertex fn vsImp(@builtin(vertex_index) vi: u32, i: LI) -> IO {
  var o: IO;
  let plane = f32(vi / IMP_VP);
  let lv = vi % IMP_VP; let seg = lv / 6u; let cn = lv % 6u;
  let cu = select(0., 1., cn == 1u || cn == 2u || cn == 4u);
  let cr = select(0., 1., cn == 2u || cn == 4u || cn == 5u);
  // Slightly concentrate segment resolution toward the upper surface-bending knee while covering mid-stem troughs
  let vt = (f32(seg) + cr) / f32(IMP_SEGS);
  let v = mix(vt, 1. - (1. - vt) * (1. - vt), .42);
  let H = i.a.w; let ph = i.b.x; let sr = i.b.y; let la = i.b.z; let lm = i.b.w;
  let kind = i.c.x * 255.; let full = i.c.y * 1.4; let rs = i.c.z; let sc = i.c.w * 1.4;
  let root = i.a.xyz + vec3f(chU.x, 0., chU.y);
  let virtXZ = i.a.xz + chU.zw;
  let dh = distance(root.xz, g.cam.xz);
  let far = FAR * g.mis.z;
  let fade = ss((XF - XB) * g.mis.z, (XF + XB) * g.mis.z, dh) * (1. - ss(far * .82, far, dh));
  if (fade <= .002) { o.cp = vec4f(0., 0., -2., 1.); return o; }
  let a = ph + plane * 1.5708;
  let rgt0 = vec3f(cos(a), 0., sin(a));
  let nrm0 = vec3f(-sin(a), 0., cos(a));
  let wl = sc * .78 + .25;
  let W = sr + wl + .12;
  let h = v * H;
  let x = (cu * 2. - 1.) * W;
  let ln = lm * h * h / max(H, .1);
  // Apply the column's small static lean at the root offset so it shares the same curved wave profile
  let rootL = vec3f(root.x + cos(la) * ln, root.y, root.z + sin(la) * ln);
  let rootLV = vec3f(virtXZ.x + cos(la) * ln, root.y, virtXZ.y + sin(la) * ln);
  let seaDepth = max(g.mis.w - engineBaseY(rootL, rootLV), 0.);
  let sp = kelpSpine(rootL, rootLV, h, seaDepth, 1.);

  var rgt = kseaTurnUp(rgt0, sp.t);
  var nrm = kseaTurnUp(nrm0, sp.t);
  var yStag = 0.;
  // When trailing flat under a wave trough, roll both crossed planes gracefully into the wave surface plane
  // (with tiny vertical stagger to avoid z-fighting) so the vertical plane never sticks W metres out of the sea!
  if (sp.canopy > .02) {
    let flatW = ss(.05, .82, sp.canopy);
    let surfN = normalize(vec3f(-sp.gx, 1., -sp.gz));
    let rawT = cross(surfN, sp.t);
    let rawL = length(rawT);
    var rFlat = select(vec3f(-sp.uz, 0., sp.ux), rawT / rawL, rawL > 1e-4);
    if (dot(rFlat, rgt) < 0.) { rFlat = -rFlat; }
    let rMix = mix(rgt, rFlat, flatW);
    let rML = length(rMix);
    rgt = select(rFlat, rMix / rML, rML > 1e-4);
    let nMix = mix(nrm, surfN, flatW);
    let nML = length(nMix);
    nrm = select(surfN, nMix / nML, nML > 1e-4);
    yStag = -(plane * .06 + .04) * flatW;
  }
  var p = sp.p + rgt * x + vec3f(0., yStag, 0.);
  if (sp.canopy > .005 || p.y > sp.cEnd - .2) {
    let cEdge = sp.cEnd + sp.gx * (p.x - sp.p.x) + sp.gz * (p.z - sp.p.z) - .02;
    p.y = min(p.y, max(cEdge, root.y + .04));
  }
  o.cp = g.vp * vec4f(p, 1.);
  o.wp = p;
  o.vw = p + vec3f(chU.z - chU.x, 0., chU.w - chU.y);
  let vo = vol(p + vec3f(0., .8, 0.), o.vw + vec3f(0., .8, 0.));
  o.zv = vec3f(zone(vec3f(virtXZ.x, p.y, virtXZ.y)), vo.x, vo.y);
  o.pl = vec2f(x, h);
  o.prm = vec4f(H, sr, wl, full);
  o.kd = vec4f(kind, rs, fade, plane);
  o.n = nrm;
  return o;
}
fn bay4(p: vec2f) -> f32 {
  let q = vec2u(p);
  let x0 = q.x & 1u; let x1 = (q.x >> 1u) & 1u; let y0 = q.y & 1u; let y1 = (q.y >> 1u) & 1u;
  return (f32(((x0 ^ y0) << 3u) | (y0 << 2u) | ((x1 ^ y1) << 1u) | y1) + .5) / 16.;
}
@fragment fn fsImp(i: IO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let H = i.prm.x; let sr = i.prm.y; let wl = i.prm.z; let full = i.prm.w;
  let kind = i32(i.kd.x + .5); let rs = i.kd.y; let pln = i.kd.w;
  let x = i.pl.x; let h = i.pl.y; let tN = sat(h / max(H, .1));
  let ax = abs(x); let sd = select(-1., 1., x >= 0.);
  let core = sr * (1. - .6 * tN);
  var strand = false;
  for (var k = 0; k < 3; k++) {
    let sx = core * sin(rs * 40. + f32(k) * 2.094 + pln * 1.571 + h * (.1 + .18 * rs));
    if (abs(x - sx) < .065 && h < H - .4) { strand = true; }
  }
  let rowH = .2 / max(full, .35);
  let reach = wl * (1. - .5 * tN * tN);
  var leafV = -1.; var hc = 0.;
  let r0 = floor(h / rowH);
  for (var r = 0; r < 3; r++) {
    let row = r0 - f32(r);
    let hr = hs(row * 13.13 + sd * 7.7 + rs * 91.3 + pln * 3.1);
    if (hs(hr * 31.7 + row) > full * .95 + .2) { continue; }
    let e = core * .5 + reach * (.4 + .6 * hr);
    let q = (ax - core * .3) / max(e, .05);
    if (q < 0. || q > 1.) { continue; }
    let y0 = (row + hs(row * 3.7 + rs * 17. + sd) * .5) * rowH;
    let rise = q * (.3 + .55 * hr) * reach;
    let wb = (.07 + .07 * hr) * pow(max(sin(3.14159 * pow(max(q, 1e-4), .6)), 1e-4), .6);
    if (abs(h - (y0 + rise)) < wb) { leafV = max(leafV, q); hc = hr; }
  }
  let cov = leafV >= 0. || strand;
  if (!cov || bay4(i.cp.xy) >= i.kd.z) { discard; }
  var col = vec3f(.10, .11, .035); var trn = .2; var irid = 0.;
  if (leafV >= 0.) {
    let pick = fract(hc * 7.31);
    let green = mix(mix(vec3f(.11, .125, .022), vec3f(.04, .10, .04), hc), vec3f(.25, .17, .025), step(.72, fract(hc * 3.7)));
    let gold = mix(vec3f(.30, .15, .02), vec3f(.42, .25, .04), hc);
    let violet = mix(mix(vec3f(.02, .05, .065), vec3f(.05, .03, .08), hc), vec3f(.09, .03, .09), step(.8, fract(hc * 5.3)));
    if (kind == 1) { col = select(gold, violet, pick < .8); irid = select(0., .55, pick < .8); trn = select(1., .85, pick < .8); }
    else if (kind == 2) { col = select(green, gold, pick < .5); trn = select(.9, 1., pick < .5); }
    else { col = green; trn = .9; }
    col *= mix(.55, 1.08, leafV);
  }
  let alb = col * mix(.62, 1., sat(ax / max(core + wl * .6, .1))) * .9;
  let nIn = normalize(i.n);
  let rgt = vec3f(nIn.z, 0., -nIn.x);
  var nf = nIn; if (!ff) { nf = -nf; }
  let n = normalize(nf * .75 + vec3f(0., .45, 0.) + rgt * sd * .35);
  let dist = length(i.wp - g.cam.xyz);
  let ca = caus2(i.vw, dist);
  let V = normalize(g.cam.xyz - i.wp); let L = g.sun.xyz;
  let z = i.zv.x;
  let E = sunE(i.vw.y, z) * shadow1(i.wp + L * .3);
  let ndl = dot(n, L);
  let ndv = sat(dot(n, V));
  let ir = .5 + .5 * cos(TAU * (vec3f(0., .33, .67) + ndv * 1.1 + hc * .22 + tN * .5 + .55));
  let albI = mix(alb, alb * .5 + ir * vec3f(.15, .13, .30), irid * (1. - ndv) * .8);
  let tr = (max(-ndl, 0.) * .85 + .15) * trn;
  let trc = albI * mix(vec3f(1.), vec3f(1.5, 1.4, .75), trn * (1. - irid));
  let aov = sat((i.zv.y - .35) * 2.2) * mix(.45, 1., max(leafV, .3));
  let am = (amb(i.vw, n, i.zv.z, z) + amb(i.vw, -n, i.zv.z, z) * trn * .55 * vec3f(1.1, 1.15, .7) + side(i.vw, n, sat((i.zv.y - .35) * 1.8), z) * .6) * (.35 + .65 * aov);
  var c = E * (.06 + ca * 1.5) * (albI * max(ndl, 0.) + trc * tr) + albI * am;
  c += E * trc * trn * pow(sat(dot(-V, L)), 3.) * 1.2;
  return fin(fog(c, i.wp, z));
}
`;

	// ---------------------------------------------------------------- fish + mantas
	const W_ANIM = S_B + /* wgsl */`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f };
struct VO {
  @builtin(position) cp: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) op: vec3f,
  @location(3) @interpolate(flat) sd: f32,
  @location(4) lt: f32,
  @location(5) vw: vec3f,
};
@vertex fn vsFish(i: VI) -> VO {
  var o: VO;
  let s = i.b.x; let h = vec3f(hs(s), hs(s + .37), hs(s + .71));
  let R = i.a.w; let t = g.cam.w;
  let ta = t * i.b.y + i.b.w * 6.3 + (h.x - .5) * (26. / R);
  let ph = i.b.w * 17.;
  let ampY = 2.2 * min(1., R / 14.);
  let sScale = min(1., R / 12.);
  let localCenter = i.a.xyz + vec3f(chU.x, 0., chU.y);
  let P = localCenter + vec3f(R * cos(ta), ampY * sin(3. * ta + ph), R * .6 * sin(ta));
  let T = normalize(vec3f(-R * sin(ta), 3. * ampY * cos(3. * ta + ph), R * .6 * cos(ta))) * sign(i.b.y);
  let S = normalize(cross(vec3f(0., 1., 0.), T)); let Up = cross(T, S);
  let off = S * (((h.y - .5) * 5. + sin(t * .6 + s * 40.) * .5) * sScale) + Up * (((h.z - .5) * 3.2 + cos(t * .5 + s * 31.) * .4) * sScale);
  var l = i.p * i.b.z * (.75 + .5 * h.z);
  l.z += sin(t * 9. + s * 50. + l.x * 5.) * .22 * (.25 * i.b.z - l.x);
  let cRaw = P + off;
  let cSafe = seaSwimClamp(cRaw, cRaw + vec3f(chU.z - chU.x, 0., chU.w - chU.y), .65);
  let w = cSafe + T * l.x + Up * l.y + S * l.z;
  o.cp = g.vp * vec4f(w, 1.);
  o.wp = w;
  o.vw = w + vec3f(chU.z - chU.x, 0., chU.w - chU.y);
  o.n = T * i.n.x + Up * i.n.y + S * i.n.z;
  o.op = i.p;
  o.sd = s;
  o.lt = shadow1(w);
  return o;
}
@fragment fn fsFish(i: VO) -> @location(0) vec4f {
  let n = normalize(i.n); let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let z = zone(i.vw); let vv = vol(i.wp, i.vw);
  var alb = mix(vec3f(.50, .68, .80), vec3f(.10, .22, .40), ss(-.05, .2, i.op.y));
  alb = mix(alb, vec3f(.95, .8, .3), step(.86, fract(i.sd * 7.7)) * .6);
  let E = sunE(i.vw.y, z) * i.lt;
  var c = alb * (E * (.25 + .75 * sat(dot(n, L))) + amb(i.vw, n, vv.g, z) * 1.3);
  c += E * pow(sat(dot(n, normalize(V + L))), 24.) * 1.6 + vec3f(.3, .6, .7) * pow(1. - sat(dot(n, V)), 3.) * .25 * vv.g;
  return fin(fog(c, i.wp, z));
}
@vertex fn vsManta(i: VI) -> VO {
  var o: VO;
  let t = g.cam.w; let R = i.a.w; let sz = i.b.z;
  let ta = t * i.b.y + i.b.x;
  let ampY = 2.5 * min(1., R / 16.);
  let localCenter = i.a.xyz + vec3f(chU.x, 0., chU.y);
  let P = localCenter + vec3f(R * cos(ta), ampY * sin(2. * ta + i.b.w), R * .75 * sin(ta));
  let T = normalize(vec3f(-R * sin(ta), 2. * ampY * cos(2. * ta + i.b.w), R * .75 * cos(ta))) * sign(i.b.y);
  var S = normalize(cross(vec3f(0., 1., 0.), T)); var Up = cross(T, S);
  let bank = -.28 * sign(i.b.y);
  let S2 = S * cos(bank) + Up * sin(bank); Up = Up * cos(bank) - S * sin(bank); S = S2;
  let u = i.n.w; let au = abs(u);
  let fp = t * 1.25 + i.b.w * 5. - au * 1.2;
  let amp = .36 * pow(au, 1.6);
  var l = i.p;
  l.y += amp * sin(fp) - .1 * sin(t * 1.25 + i.b.w * 5.);
  let tail = ss(-.5, -1.9, l.z) * step(au, .001);
  l.x += tail * sin(t * .8 + l.z * 2.) * .12;
  let sl = (.576 * pow(au, .6) * sin(fp) - .43 * pow(au, 1.6) * cos(fp)) * sign(u);
  let ln = normalize(vec3f(i.n.x - sl * i.n.y, i.n.y + sl * i.n.x, i.n.z));
  let cSafe = seaSwimClamp(P, P + vec3f(chU.z - chU.x, 0., chU.w - chU.y), max(1.1, .35 * sz));
  let w = cSafe + (S * l.x + Up * l.y + T * l.z) * sz;
  o.cp = g.vp * vec4f(w, 1.);
  o.wp = w;
  o.vw = w + vec3f(chU.z - chU.x, 0., chU.w - chU.y);
  o.n = S * ln.x + Up * ln.y + T * ln.z;
  o.op = i.p;
  o.sd = i.b.w;
  o.lt = 1.;
  return o;
}
@fragment fn fsManta(i: VO) -> @location(0) vec4f {
  let dist = length(i.wp - g.cam.xyz);
  let ca = caus(i.vw, dist);
  let tx = textureSample(tD, sR, i.op.xz * .9 + i.sd);
  let n = normalize(i.n + (vec3f(tx.r, 0., tx.g) - vec3f(.5, 0., .5)) * .5); let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let z = zone(i.vw); let vv = vol(i.wp, i.vw);
  let top = ss(-.2, .25, normalize(i.n).y);
  let au = abs(i.op.x);
  let gill = ss(.25, .0, abs(au - .13) * 8.) * ss(.04, .12, i.op.z) * ss(.34, .26, i.op.z) * ss(.2, .8, sin(i.op.z * 110.));
  var belly = vec3f(.13, .17, .21) * (.6 + .6 * tx.b) * (1. - .7 * gill);
  belly = mix(belly, vec3f(.05, .08, .11), sat(ss(.45, .9, au + tx.a * .35) + ss(-.1, -.4, i.op.z + tx.b * .2) * .7));
  var back = vec3f(.04, .065, .10) + vec3f(.10, .16, .2) * ss(.5, .75, tx.a);
  back = mix(back, vec3f(.36, .46, .52), ss(.25, .0, abs(au - .26) * 3.5 + abs(i.op.z - .12) * 5.) * .8);
  let alb = mix(belly, back, top);
  let E = sunE(i.vw.y, z) * shadow4(i.wp + n * .3);
  let ndv = sat(dot(n, V));
  let ir = .5 + .5 * cos(TAU * (vec3f(0., .33, .67) + ndv * 1.1 + tx.a * 1.5 + .55));
  let fillN = vec3f(n.x, abs(n.y) * .55 + .25, n.z);
  var c = alb * (E * sat(dot(n, L)) * (.3 + ca) + amb(i.vw, fillN, vv.g, z) * 1.1 + side(i.vw, n, 1., z) * .8);
  c += ir * vec3f(.35, .16, .6) * (.07 + .22 * tx.b) * (.4 + E.g * .2 * ca.g) * (1. - top * .3);
  c += E * pow(sat(dot(n, normalize(V + L))), 30.) * .5 * (.3 + ca);
  let sky = amb(i.vw, vec3f(0., 1., 0.), vv.g, z);
  c += alb * sky * ca * .45 * (1. - top) + sky * pow(1. - ndv, 3.) * .35;
  return fin(fog(c, i.wp, z));
}
`;

	return { W_DENS, W_DETAIL, W_MIP, W_SOLID, W_LEAF, W_ANIM };

}
