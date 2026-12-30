// The wine bar: front bar (cast cement die and top, brass inlay and foot rail, a modest stainless under-bar),
// back bar (stainless undercounter equipment run E2..E7 under one cast-cement counter, slim blackened-steel
// shelving over an antiqued mirror, mostly wine), wall-hung hand sink E1, overhead stemware racks, the stools
// and the prop clusters.  Everything is built in FEET in plan coordinates through a small "kit"
// that merges geometry per material per unit (one draw call per material per unit).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;

export function build(ctx) {
  const { C, L, M } = ctx;
  const FT = C.FT;
  const root = new THREE.Group();

  // ------------------------------------------------------------------ local materials (same muted palette)
  const MV = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); MV.name = 'barPaint';
  const ICE = new THREE.MeshStandardMaterial({ color: 0xe9f2f6, roughness: 0.16, emissive: 0x8fa6b4, emissiveIntensity: 0.1 }); ICE.name = 'barIce';
  const coolGlow = M.glow(0xffe6c0, 0.6); coolGlow.name = 'coolerGlow';
  const lampGlow = M.glow(0xffb060, 1.8); lampGlow.name = 'barLampGlow';
  // antiqued mirror: the shared M.mirror, smoked and slightly foxed so light fixtures read as a soft glow, not a hard image
  const MIRROR = M.mirror.clone(); MIRROR.name = 'barMirrorAntique'; MIRROR.color.set(0x9a9486); MIRROR.roughness = 0.2;
  const COL = { rubber: 0x0d0d0d, plastic: 0x1d1d1f, paper: 0xdcd6c8, cream: 0xe6dcc4, red: 0x8f1f1a, gold: 0xb08a3a,
    navy: 0x1c2b4a, green: 0x1f4a2e, wood: 0x7a5230, lemon: 0xe8c93a, lime: 0x6f9a2c, orange: 0xd9781f,
    cherry: 0xa3122a, olive: 0x6b6a2a, mint: 0x3f7a3a, steel: 0xa6a9ad, grey: 0x55585c, liner: 0xc9ccce,
    whiskey: 0x7a3608, rose: 0xd98a7a, citrine: 0xd9c46a, bitters: 0x4a200c, crate: 0x4a5a66, coaster: 0x3a2416 };

  // ------------------------------------------------------------------ geometry kit
  const tint = new THREE.Color();
  function paint(geo, hex) {
    const n = geo.attributes.position.count, a = new Float32Array(n * 3); tint.set(hex);
    for (let i = 0; i < n; i++) { a[i * 3] = tint.r; a[i * 3 + 1] = tint.g; a[i * 3 + 2] = tint.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
  }
  const lathe = (pts, seg = 12) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
  const UP = new THREE.Vector3(0, 1, 0);

  /** unit + geometry bins.  Coordinates passed to the helpers are ABSOLUTE plan feet (x east, y north, z up);
   *  for a `facing` unit (stools) they are local: x = local X, y = -local Z (so the FRONT is -y), z up. */
  function kit(name, stage, anim, ox, oy, oz = 0, facing = null) {
    const u = C.unit(name, stage, anim);
    if (facing) C.place(u, ox, oy, facing, oz); else u.position.copy(C.P(ox, oy, oz));
    const inner = new THREE.Group(); inner.scale.setScalar(FT); u.add(inner);
    const gx = facing ? 0 : ox, gy = facing ? 0 : oy, gz = facing ? 0 : oz;
    const bins = new Map();
    const add = (mat, geo, col) => {
      if (mat.vertexColors) paint(geo, col === undefined ? 0xffffff : col);
      let b = bins.get(mat); if (!b) bins.set(mat, b = []); b.push(geo); return geo;
    };
    const k = {
      u, inner, add,
      /** geometry modelled around its own origin (y up) -> moved to plan point */
      put: (mat, geo, x, y, z, col) => add(mat, geo.translate(x - gx, z - gz, -(y - gy)), col),
      box: (mat, x0, y0, x1, y1, z0, z1, col) => add(mat, new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0)
        .translate((x0 + x1) / 2 - gx, (z0 + z1) / 2 - gz, -((y0 + y1) / 2 - gy)), col),
      cyl: (mat, x, y, z0, z1, r, seg = 12, rTop = r, col, open = false) => add(mat,
        new THREE.CylinderGeometry(rTop, r, z1 - z0, seg, 1, open).translate(x - gx, (z0 + z1) / 2 - gz, -(y - gy)), col),
      rodY: (mat, x, z, y0, y1, r, seg = 10, col) => add(mat, new THREE.CylinderGeometry(r, r, y1 - y0, seg).rotateX(PI / 2)
        .translate(x - gx, z - gz, -((y0 + y1) / 2 - gy)), col),
      rodX: (mat, y, z, x0, x1, r, seg = 10, col) => add(mat, new THREE.CylinderGeometry(r, r, x1 - x0, seg).rotateZ(PI / 2)
        .translate((x0 + x1) / 2 - gx, z - gz, -(y - gy)), col),
      sph: (mat, x, y, z, r, col, ws = 10, hs = 7) => k.put(mat, new THREE.SphereGeometry(r, ws, hs), x, y, z, col),
      lathe: (mat, pts, x, y, z, seg = 12, col) => k.put(mat, lathe(pts, seg), x, y, z, col),
      /** tapered rod between two plan points a=[x,y,z] (radius r) and b (radius rTop) */
      strut: (mat, a, b, r, seg = 8, rTop = r, col) => {
        const A = new THREE.Vector3(a[0] - gx, a[2] - gz, -(a[1] - gy)), B = new THREE.Vector3(b[0] - gx, b[2] - gz, -(b[1] - gy));
        const d = B.clone().sub(A), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
        const mid = A.add(B).multiplyScalar(0.5);
        return add(mat, new THREE.CylinderGeometry(rTop, r, len, seg).applyQuaternion(q).translate(mid.x, mid.y, mid.z), col);
      },
      /** prism: profile [[x,z],...] in plan x / height, extruded along plan y from y0 to y1 */
      prismY: (mat, pts, y0, y1, col) => {
        const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0] - gx, p[1] - gz) : s.moveTo(p[0] - gx, p[1] - gz));
        return add(mat, new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).translate(0, 0, -(y1 - gy)), col);
      },
      /** flat plan shape (built relative to the kit origin by the caller) extruded UP from z0 to z1 with a rounded edge */
      slab: (mat, shape, z0, z1, bevel = 0.03, col) => add(mat, new THREE.ExtrudeGeometry(shape, {
        depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
      }).rotateX(-PI / 2).translate(0, z0 + bevel - gz, 0), col),
      rel: (x, y) => [x - gx, y - gy],
      m4: (x, y, z, rotY = 0, flip = false, s = 1) => new THREE.Matrix4().compose(
        new THREE.Vector3(x - gx, z - gz, -(y - gy)), new THREE.Quaternion().setFromEuler(new THREE.Euler(flip ? PI : 0, rotY, 0)),
        new THREE.Vector3(s, s, s)),
      inst: (mat, geo, list) => {
        if (!list.length) return null;
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
        im.castShadow = false; im.receiveShadow = false; inner.add(im); return im;
      },
      /** cast: true (everything opaque casts), false, or an array of the materials that should cast shadows */
      done: (cast = true) => {
        for (const [mat, gs] of bins) {
          let list = gs; if (list.some(g => !g.index)) list = list.map(g => (g.index ? g.toNonIndexed() : g));
          const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
          if (!geo) throw new Error(`bar.js: merge failed in ${name} / ${mat.name}`);
          const mesh = new THREE.Mesh(geo, mat); mesh.name = name + ':' + mat.name;
          mesh.castShadow = (Array.isArray(cast) ? cast.includes(mat) : !!cast) && !mat.transparent && !(mat.emissiveIntensity > 0.5 && mat.color.getHex() === 0);
          mesh.receiveShadow = true; inner.add(mesh);
        }
        bins.clear(); root.add(u); return u;
      },
    };
    return k;
  }
  /** rounded rectangle shape, radii [sw, se, ne, nw] */
  function rrShape(x0, y0, x1, y1, r) {
    const s = new THREE.Shape(); const [a, b, c, d] = r;
    s.moveTo(x0 + a, y0); s.lineTo(x1 - b, y0); s.absarc(x1 - b, y0 + b, b, -PI / 2, 0, false);
    s.lineTo(x1, y1 - c); s.absarc(x1 - c, y1 - c, c, 0, PI / 2, false);
    s.lineTo(x0 + d, y1); s.absarc(x0 + d, y1 - d, d, PI / 2, PI, false);
    s.lineTo(x0, y0 + a); s.absarc(x0 + a, y0 + a, a, PI, PI * 1.5, false); return s;
  }

  // ------------------------------------------------------------------ dimensions (all from the layout)
  const B = L.BAR, F = B.front, K = B.back;
  const [fx0, by0, fx1, by1] = F.rect;            // front bar footprint
  const [dx0, dx1] = F.dieX;                      // die 5..6, top overhangs to fx1
  const LEN = by1 - by0;
  const TOPZ = F.topH, TOPU = TOPZ - 2 / 12;      // top 42", cement 2" thick
  const BR = M.brass, S = M.steel, BM = M.blackMetal;
  const CM = M.cement, CD = M.cementDark;         // cast cement (owner's direction); no wood anywhere on the bar
  Object.assign(COL, { slate: 0x2a2b2d, wineRed: 0x3d0a14, wineWhite: 0xcdbb62, wineRose: 0xd98f7e, bubbly: 0xe0cf8a,
    burgundy: 0x4a0d18, cheese: 0xe3c66b, tub: 0xd8d5cb, carton: 0x9a7448, towel: 0xe9e4d8, fridgeGreen: 0x16321c, soap: 0xdad7cf });
  // the app stands a scale model on this part of the bar top: nothing of ours may sit on it or hang over it
  const KEEP = [5.6, 19.7, 6.95, 21.0];
  const clear = (x, y, m = 0.2) => !(x > KEEP[0] - m && x < KEEP[2] + m && y > KEEP[1] - m && y < KEEP[3] + m);

  // ------------------------------------------------------------------ glassware + bottle silhouettes
  const G = {
    wine: lathe([[0, 0], [0.115, 0], [0.02, 0.02], [0.012, 0.04], [0.012, 0.3], [0.07, 0.34], [0.128, 0.42], [0.14, 0.5], [0.126, 0.6], [0.105, 0.7]], 12),
    wineS: lathe([[0, 0], [0.115, 0], [0.014, 0.025], [0.012, 0.3], [0.11, 0.39], [0.14, 0.5], [0.105, 0.7]], 8),
    coupe: lathe([[0, 0], [0.11, 0], [0.11, 0.012], [0.014, 0.03], [0.012, 0.28], [0.08, 0.34], [0.15, 0.42], [0.16, 0.48]], 12),
    coupeS: lathe([[0, 0], [0.11, 0], [0.014, 0.025], [0.012, 0.28], [0.08, 0.34], [0.15, 0.42], [0.16, 0.48]], 8),
    wineHang: lathe([[0, 0], [0.11, 0], [0.015, 0.025], [0.012, 0.27], [0.1, 0.36], [0.125, 0.47], [0.105, 0.62]], 8),
    coupeHang: lathe([[0, 0], [0.11, 0], [0.014, 0.025], [0.012, 0.3], [0.085, 0.36], [0.13, 0.43], [0.135, 0.5]], 8),
    decanter: () => lathe([[0, 0], [0.25, 0], [0.3, 0.05], [0.28, 0.13], [0.075, 0.5], [0.055, 0.7], [0.095, 0.8]], 12),
    bucket: () => lathe([[0, 0], [0.2, 0], [0.27, 0.5], [0.285, 0.52], [0.25, 0.5], [0.19, 0.03], [0, 0.03]], 14),
  };
  const SEG = 8;
  const flaskGeo = mergeGeometries([
    new THREE.BoxGeometry(0.13, 0.52, 0.25).translate(0, 0.26, 0),
    new THREE.CylinderGeometry(0.045, 0.085, 0.1, SEG).scale(0.75, 1, 1).translate(0, 0.57, 0),
    new THREE.CylinderGeometry(0.042, 0.042, 0.16, SEG).translate(0, 0.7, 0)], false);
  const CAPS = [COL.plastic, COL.plastic, COL.gold, COL.red, COL.cream];
  const FOILS = [COL.burgundy, COL.plastic, COL.plastic, COL.gold, COL.red, COL.cream, COL.navy];   // wine capsules
  const BT = {
    // wine: bordeaux (high shoulder), burgundy (sloped), sparkling (heavy, long foil), hock (slim flute)
    wine:  { w: 0.27, r: 0.125, capY: 0.8, capH: 0.18, capR: 0.047, lab: [0.129, 0.12, 0.4], caps: FOILS,
      geo: lathe([[0, 0], [0.125, 0], [0.125, 0.5], [0.1, 0.62], [0.055, 0.74], [0.042, 0.84], [0.042, 0.97]], SEG) },
    burg:  { w: 0.29, r: 0.135, capY: 0.8, capH: 0.19, capR: 0.049, lab: [0.139, 0.1, 0.36], caps: FOILS,
      geo: lathe([[0, 0], [0.135, 0], [0.135, 0.4], [0.115, 0.56], [0.062, 0.74], [0.044, 0.84], [0.044, 0.98]], SEG) },
    champ: { w: 0.31, r: 0.145, capY: 0.72, capH: 0.3, capR: 0.058, lab: [0.149, 0.12, 0.34], caps: [COL.gold, COL.gold, COL.plastic, COL.cream],
      geo: lathe([[0, 0], [0.145, 0], [0.145, 0.38], [0.125, 0.54], [0.068, 0.72], [0.05, 0.82], [0.05, 1.0]], SEG) },
    hock:  { w: 0.23, r: 0.105, capY: 0.9, capH: 0.17, capR: 0.043, lab: [0.109, 0.14, 0.38], caps: FOILS,
      geo: lathe([[0, 0], [0.105, 0], [0.105, 0.4], [0.085, 0.6], [0.048, 0.84], [0.04, 0.92], [0.04, 1.06]], SEG) },
    // the spirits minority
    tall:  { w: 0.27, capY: 0.9, capH: 0.07, capR: 0.052, lab: [0.129, 0.14, 0.46], caps: CAPS,
      geo: lathe([[0, 0], [0.125, 0], [0.125, 0.58], [0.1, 0.68], [0.046, 0.76], [0.042, 0.92], [0, 0.93]], SEG) },
    squat: { w: 0.36, capY: 0.62, capH: 0.1, capR: 0.072, lab: [0.169, 0.08, 0.3], caps: CAPS,
      geo: lathe([[0, 0], [0.165, 0], [0.165, 0.36], [0.14, 0.45], [0.06, 0.52], [0.055, 0.63], [0, 0.64]], SEG) },
    bulb:  { w: 0.39, capY: 0.68, capH: 0.08, capR: 0.055, lab: [0.19, 0.12, 0.24], caps: CAPS,
      geo: lathe([[0, 0], [0.1, 0], [0.17, 0.08], [0.185, 0.18], [0.16, 0.3], [0.07, 0.4], [0.042, 0.5], [0.04, 0.7]], SEG) },
    flask: { w: 0.3, capY: 0.76, capH: 0.07, capR: 0.05, lab: [0, 0.14, 0.42], flat: true, caps: CAPS, geo: flaskGeo },
  };
  const LABELS = [COL.cream, COL.cream, COL.paper, COL.paper, COL.plastic, COL.burgundy, COL.gold, COL.navy, COL.green];
  const rb = C.rng(7771);
  const pickB = arr => arr[Math.min(arr.length - 1, Math.floor(rb() * arr.length))];
  /** one bottle standing at plan (x,y), base at z; label faces +x turned by `rot`; `tilt` leans it (ice bucket) */
  function bottle(k, type, mat, x, y, z, rot = 0, labCol, capCol, tilt = 0) {
    const T = BT[type], tf = g => (tilt ? g.rotateZ(tilt) : g).rotateY(rot);
    k.put(mat, tf(T.geo.clone()), x, y, z);
    if (labCol !== null) {
      const [r, a, b] = T.lab;
      const lg = T.flat ? new THREE.BoxGeometry(0.008, b - a, 0.19).translate(0.067, (a + b) / 2, 0)
        : new THREE.CylinderGeometry(r, r, b - a, 5, 1, true, PI / 2 - 1.1, 2.2).translate(0, (a + b) / 2, 0);
      k.put(MV, tf(lg), x, y, z, labCol === undefined ? pickB(LABELS) : labCol);
    }
    if (capCol !== null) k.put(MV, tf(new THREE.CylinderGeometry(T.capR, T.capR, T.capH, 6).translate(0, T.capY + T.capH / 2, 0)), x, y, z, capCol === undefined ? pickB(T.caps) : capCol);
    if (T.r && mat === M.bottleClear)                 // white / rose showing through clear glass
      k.put(MV, tf(new THREE.CylinderGeometry(T.r * 0.86, T.r * 0.86, 0.44, 8, 1, true).translate(0, 0.25, 0)), x, y, z, rb() < 0.55 ? COL.wineRose : COL.wineWhite);
  }
  const wineType = () => { const r = rb(); return r < 0.45 ? 'wine' : r < 0.72 ? 'burg' : r < 0.86 ? 'champ' : 'hock'; };
  const spiritType = () => { const r = rb(); return r < 0.4 ? 'tall' : r < 0.65 ? 'squat' : r < 0.85 ? 'flask' : 'bulb'; };
  const wineMat = t => { const r = rb(); return t === 'champ' ? (r < 0.85 ? M.bottleGreen : M.bottleClear) : t === 'hock' ? (r < 0.5 ? M.bottleGreen : M.bottleAmber)
    : r < 0.7 ? M.bottleGreen : r < 0.78 ? M.bottleAmber : M.bottleClear; };
  const spiritMat = () => { const r = rb(); return r < 0.55 ? M.bottleAmber : r < 0.9 ? M.bottleClear : M.bottleGreen; };
  /** a row of bottles along y from s0 to s1, in short runs of the same label, as a bar faces them */
  function fillRow(k, x, z, s0, s1, gapP, kind = 'wine') {
    let y = s0 + 0.02, run = 0, type, mat, lab, cap;
    for (let guard = 0; guard < 40; guard++) {
      if (run <= 0) {
        type = kind === 'wine' ? wineType() : spiritType(); mat = kind === 'wine' ? wineMat(type) : spiritMat();
        lab = pickB(LABELS); cap = pickB(BT[type].caps); run = 1 + Math.floor(rb() * (kind === 'wine' ? 3.4 : 2.2));
      }
      const T = BT[type];
      if (y + T.w > s1) { if (type === 'hock' || y + BT.hock.w > s1) break; type = 'hock'; mat = M.bottleGreen; continue; }
      if (rb() < gapP) { y += T.w * 0.9; run = 0; continue; }
      bottle(k, type, mat, x + (rb() - 0.5) * 0.04, y + T.w / 2, z, (rb() - 0.5) * 0.5, lab, cap);
      y += T.w + 0.02 + rb() * 0.035; run--;
    }
  }
  /** an upright wine glass with a pour in it (instanced glass + a painted fill) */
  function pour(k, list, x, y, z, col) {
    list.push(k.m4(x, y, z));
    k.lathe(MV, [[0, 0.348], [0.066, 0.348], [0.12, 0.42], [0.132, 0.475], [0, 0.475]], x, y, z, 10, col);
  }

  // ================================================================== 1. FRONT BAR
  const DIE0 = by0 + 0.15, DIE1 = by1 - 0.15;       // die is inset 0.15' from each end of the top
  const FLX = dx1 - 0.06;                           // face panel plane
  const RAILX = dx1 + 0.45, RAILZ = F.railH, RAILR = 1 / 12;
  const RY0 = by0 + 0.5, RY1 = by1 - 0.5;
  const UX0 = dx0 + 0.04, UX1 = dx0 + 0.7;          // under-bar zone (bartender side), back of the die at UX1
  const UZ = 2.5;

  function basin(k, x0, y0, x1, y1, z0, z1, t = 0.03) {
    k.box(S, x0, y0, x0 + t, y1, z0, z1); k.box(S, x1 - t, y0, x1, y1, z0, z1);
    k.box(S, x0 + t, y0, x1 - t, y0 + t, z0, z1); k.box(S, x0 + t, y1 - t, x1 - t, y1, z0, z1);
    k.box(S, x0 + t, y0 + t, x1 - t, y1 - t, z0, z0 + t);
  }
  function legs(k, x0, y0, x1, y1, z, r = 0.035) {
    for (const x of [x0, x1]) for (const y of [y0, y1]) { k.cyl(S, x, y, 0.04, z, r, 8); k.cyl(S, x, y, 0, 0.04, r * 1.5, 8); }
  }
  // Now that the equipment lives on the back bar, the bartender side of the front bar only carries a work ledge,
  // one speed rail and a small drainboard.  Spans are fractions of the bar length.
  const re = C.rng(303);
  const UNDER = {
    ledge(k, y0, y1) {                                     // work ledge, glass racks on the shelves below
      k.box(S, UX0, y0, UX1, y1, UZ - 0.06, UZ);
      legs(k, UX0 + 0.06, y0 + 0.06, UX0 + 0.06, y1 - 0.06, UZ - 0.06);
      for (const z of [0.55, 1.45]) {
        k.box(S, UX0 + 0.03, y0 + 0.03, UX1, y1 - 0.03, z, z + 0.03);
        const n = 2, w = (y1 - y0 - 0.2) / n;
        for (let i = 0; i < n; i++) {
          k.box(MV, UX0 + 0.06, y0 + 0.1 + i * w + 0.03, UX1 - 0.06, y0 + 0.1 + (i + 1) * w - 0.03, z + 0.03, z + 0.4, COL.crate);
          k.box(MV, UX0 + 0.08, y0 + 0.1 + i * w + 0.05, UX1 - 0.08, y0 + 0.1 + (i + 1) * w - 0.05, z + 0.4, z + 0.405, COL.plastic);
        }
      }
      k.box(MV, UX0 + 0.05, y0 + 0.15, UX1 - 0.05, y1 - 0.9, UZ, UZ + 0.03, COL.rubber);      // bar mat
      for (let i = 0; i < 3; i++) k.box(MV, UX0 + 0.12, y1 - 0.7, UX1 - 0.12, y1 - 0.2, UZ + i * 0.07, UZ + i * 0.07 + 0.06, COL.towel);   // folded cloths
    },
    rail(k, y0, y1) {                                      // speed rail hung on the back of the die
      const sx1 = UX1, sx0 = sx1 - 0.36, sz = 1.75;
      k.box(S, sx1 - 0.015, y0, sx1, y1, sz, sz + 0.55); k.box(S, sx0, y0, sx0 + 0.015, y1, sz, sz + 0.38);
      k.box(S, sx0, y0, sx1, y1, sz, sz + 0.015);
      k.box(S, sx0, y0, sx1, y0 + 0.015, sz, sz + 0.38); k.box(S, sx0, y1 - 0.015, sx1, y1, sz, sz + 0.38);
      const n = Math.floor((y1 - y0 - 0.06) / 0.3), bx = (sx0 + sx1) / 2;
      for (let i = 0; i < n; i++) {                        // open wines for the by-the-glass list, two well spirits
        const y = y0 + 0.03 + (i + 0.5) * (y1 - y0 - 0.06) / n, spirit = i % 4 === 3;
        const type = spirit ? 'tall' : ['wine', 'burg', 'wine'][i % 3];
        bottle(k, type, spirit ? M.bottleClear : i % 5 === 1 ? M.bottleClear : M.bottleGreen, bx, y, sz + 0.015, PI + (re() - 0.5), undefined, spirit ? COL.plastic : null);
        if (spirit) k.cyl(MV, bx, y, sz + 0.99, sz + 1.1, 0.012, 5, 0.007, COL.steel);       // pour spout
        else k.cyl(MV, bx, y, sz + 0.97, sz + 1.04, 0.048, 6, 0.04, COL.plastic);            // stopper
      }
    },
    drain(k, y0, y1) {                                     // small drainboard
      k.box(S, UX0, y0, UX1, y1, UZ - 0.06, UZ);
      k.box(S, UX0, y0, UX0 + 0.02, y1, UZ, UZ + 0.05);
      for (let i = 0; i < 6; i++) { const y = y0 + 0.12 + i * (y1 - y0 - 0.24) / 5; k.box(S, UX0 + 0.05, y - 0.012, UX1 - 0.03, y + 0.012, UZ, UZ + 0.012); }
      legs(k, UX0 + 0.06, y0 + 0.06, UX0 + 0.06, y1 - 0.06, UZ - 0.06);
      k.box(S, UX0 + 0.03, y0 + 0.03, UX1, y1 - 0.03, 0.85, 0.88);
      k.box(MV, UX0 + 0.05, y0 + 0.08, UX1 - 0.05, y1 - 0.08, 0.88, 1.2, COL.crate);         // glass rack on the undershelf
      k.box(MV, UX0 + 0.07, y0 + 0.1, UX1 - 0.07, y1 - 0.1, 1.2, 1.205, COL.plastic);
    },
  };
  const RUN = [['ledge', 0.025, 0.17], ['rail', 0.25, 0.41], ['drain', 0.44, 0.53], ['ledge', 0.72, 0.865]]
    .map(([t, a, b]) => [t, by0 + a * LEN, by0 + b * LEN]);

  const NSEC = Math.max(2, Math.round(LEN / 4.25)), secLen = LEN / NSEC;     // the die is poured in ~4' lifts
  const hookYs = B.stools.map(s => Math.min(s.y + 0.62, by1 - 0.4));
  const nBr = Math.max(1, Math.round((RY1 - RY0 - 0.6) / 3.1));
  const bracketYs = Array.from({ length: nBr + 1 }, (_, i) => RY0 + 0.3 + i * (RY1 - RY0 - 0.6) / nBr);
  for (let i = 0; i < NSEC; i++) {
    const ya = by0 + i * secLen, yb = ya + secLen, y0 = Math.max(ya, DIE0), y1 = Math.min(yb, DIE1);
    const inSec = y => y >= ya && y < yb;
    const k = kit('frontBar' + (i + 1), 'fixture', 'rise', (dx0 + dx1) / 2 + 0.5, (ya + yb) / 2);
    // die wall: cast cement, poured in lifts with a shadow reveal between them
    const g0 = i === 0 ? y0 : y0 + 0.012, g1 = i === NSEC - 1 ? y1 : y1 - 0.012;
    k.box(CD, dx0 + 0.7, y0, FLX, y1, 0.36, TOPU - 0.05);              // core (shows in the reveals)
    k.box(CM, FLX, g0, dx1, g1, 0.55, 3.02);                           // cast face panel
    k.box(CD, dx0 + 0.72, y0, dx1 - 0.1, y1, 0, 0.36);                 // recessed toe-kick
    k.box(CM, FLX - 0.02, y0, dx1, y1, 0.36, 0.52);                    // base course (these start inside the core: nothing coplanar on the bartender face)
    k.box(BR, FLX - 0.02, y0, dx1 + 0.004, y1, 0.52, 0.55);            // brass inlay
    k.box(BR, FLX - 0.02, y0, dx1 + 0.004, y1, 3.02, 3.05);
    k.box(CM, FLX - 0.02, y0, dx1, y1, 3.05, TOPU - 0.06);             // apron under the top
    for (const y of [g0 + 0.5, g1 - 0.5]) for (const z of [1.05, 2.5]) // form-tie holes
      k.put(CD, new THREE.CylinderGeometry(0.035, 0.035, 0.012, 10).rotateZ(PI / 2), dx1 + 0.001, y, z);
    // foot rail + brackets
    const r0 = Math.max(ya, RY0), r1 = Math.min(yb, RY1);
    k.rodY(BR, RAILX, RAILZ, r0, r1, RAILR, 12);
    for (const [end, ye] of [[i === 0, RY0], [i === NSEC - 1, RY1]]) if (end) {
      k.sph(BR, RAILX, ye, RAILZ, RAILR, undefined, 12, 8);
      k.rodX(BR, ye, RAILZ, dx1 - 0.08, RAILX, RAILR, 12);
      k.rodX(BR, ye, RAILZ, dx1 - 0.1, dx1 - 0.07, RAILR + 0.035, 12);
    }
    for (const y of bracketYs) if (inSec(y)) {
      k.cyl(BR, RAILX, y, 0, 0.03, 0.13, 12); k.cyl(BR, RAILX, y, 0.03, RAILZ, 0.04, 8);
      k.rodY(BR, RAILX, RAILZ, y - 0.07, y + 0.07, RAILR + 0.022, 12);
      k.rodX(BR, y, RAILZ, dx1 - 0.08, RAILX, 0.03, 8);
      k.rodX(BR, y, RAILZ, dx1 - 0.1, dx1 - 0.075, 0.07, 10);
    }
    // purse hooks under the overhang
    for (const y of hookYs) if (inSec(y)) {
      k.rodX(BR, y, 3.16, dx1, dx1 + 0.02, 0.04, 8);
      k.put(BR, new THREE.TorusGeometry(0.06, 0.013, 5, 8, PI).rotateZ(PI), dx1 + 0.075, y, 3.16);
      k.sph(BR, dx1 + 0.135, y, 3.165, 0.02, undefined, 6, 5);
    }
    // finished end caps
    //   [is this section an end?, panel y0..y1, plinth y0..y1, raised frame y0..y1]
    const ET = TOPU - 0.05;
    for (const [end, p0, p1, q0, q1, f0, f1] of [[i === 0, by0 + 0.05, DIE0, by0 + 0.08, DIE0, by0 + 0.03, by0 + 0.05],
      [i === NSEC - 1, DIE1, by1 - 0.05, DIE1, by1 - 0.08, by1 - 0.05, by1 - 0.03]]) if (end) {
      k.box(CM, dx0, p0, dx1, p1, 0.4, ET);
      k.box(CD, dx0 + 0.02, q0, dx1 - 0.1, q1, 0, 0.36);
      k.box(BR, dx0, Math.min(p0, f0), dx1 + 0.004, Math.max(p1, f1), 0.36, 0.4);
      k.box(CM, dx0, f0, dx0 + 0.16, f1, 0.4, ET); k.box(CM, dx1 - 0.16, f0, dx1, f1, 0.4, ET);
      k.box(CM, dx0 + 0.16, f0, dx1 - 0.16, f1, 0.4, 0.62); k.box(CM, dx0 + 0.16, f0, dx1 - 0.16, f1, 3.02, ET);
    }
    for (const [type, a, b] of RUN) if (inSec((a + b) / 2)) UNDER[type](k, a, b);
    k.done([CM, CD, BR, S]);
  }

  // cast cement top (one piece, the full length of the bar)
  {
    const k = kit('barTop', 'fixture', 'rise', (fx0 + fx1) / 2, (by0 + by1) / 2);
    const bv = 0.035, [ax, ay] = k.rel(fx0 + bv, by0 + bv), [bx, byy] = k.rel(fx1 - bv, by1 - bv);
    k.slab(M.barTop, rrShape(ax, ay, bx, byy, [0.03, 0.12, 0.12, 0.03]), TOPU, TOPZ, bv);
    // cement arm-rail lip under the customer edge, soffit and sub-top
    const lipZ = TOPU - 0.145;
    k.prismY(CM, [[fx1 - 0.34, TOPU], [fx1 - 0.02, TOPU], [fx1 - 0.008, TOPU - 0.03], [fx1 - 0.008, TOPU - 0.09], [fx1 - 0.04, lipZ + 0.012],
      [fx1 - 0.1, lipZ], [fx1 - 0.34, lipZ]], by0 + 0.012, by1 - 0.012);
    k.box(CM, dx1 - 0.02, by0 + 0.012, fx1 - 0.34, by0 + 0.3, lipZ, TOPU); k.box(CM, dx1 - 0.02, by1 - 0.3, fx1 - 0.34, by1 - 0.012, lipZ, TOPU);
    k.box(CM, dx1 - 0.06, by0 + 0.3, fx1 - 0.34, by1 - 0.3, TOPU - 0.06, TOPU);
    k.box(CM, fx0 + 0.03, by0 + 0.03, dx1 - 0.06, by1 - 0.03, TOPU - 0.05, TOPU);
    k.box(M.ledWarm, dx1 + 0.07, by0 + 0.45, dx1 + 0.1, by1 - 0.45, TOPU - 0.075, TOPU - 0.06);   // LED wash line over the cement die
    k.done(true);
  }

  // owner: the bar is closed at its entrance (south) end by a cast cement return between the front bar and the
  // back bar, so the only way behind the bar is round the north end. Guests stand on its south side.
  if (B.returnS) {
    const [rx0, ry0, rx1, ry1] = B.returnS.rect, [dy0, dy1] = B.returnS.dieY, fy = dy0 + 0.06;   // fy = face-panel plane
    const k = kit('barReturn', 'fixture', 'rise', (rx0 + rx1) / 2, (ry0 + ry1) / 2);
    const x1 = fx0 + 0.035;                                              // butts against the front bar top
    k.box(CD, rx0, dy0 + 0.3, rx1, dy1, 0.36, TOPU - 0.05);              // core (bartender face)
    k.box(CM, rx0 + 0.012, dy0, rx1 - 0.012, fy + 0.26, 0.55, 3.02);     // cast face panel, guest side
    k.box(CD, rx0, dy0 + 0.1, rx1, dy1 - 0.02, 0, 0.36);                 // recessed toe-kick
    k.box(CM, rx0, dy0, rx1, fy + 0.26, 0.36, 0.52);                     // base course
    k.box(BR, rx0, dy0 - 0.004, rx1, fy + 0.26, 0.52, 0.55);             // brass inlays
    k.box(BR, rx0, dy0 - 0.004, rx1, fy + 0.26, 3.02, 3.05);
    k.box(CM, rx0, dy0, rx1, fy + 0.26, 3.05, TOPU - 0.06);              // apron under the top
    for (const x of [rx0 + 0.5, rx1 - 0.5]) for (const z of [1.05, 2.5]) // form-tie holes
      k.put(CD, new THREE.CylinderGeometry(0.035, 0.035, 0.012, 10).rotateX(PI / 2), x, dy0 - 0.001, z);
    k.box(M.barTop, rx0, ry0 + 0.035, x1, ry1, TOPU, TOPZ);              // cement top, flush with the front bar top
    k.box(CM, rx0, ry0 + 0.05, x1, dy0, TOPU - 0.05, TOPU);              // sub-top under the guest overhang
    k.box(M.ledWarm, rx0 + 0.3, dy0 - 0.1, rx1 - 0.3, dy0 - 0.07, TOPU - 0.075, TOPU - 0.06);   // LED wash line over the die
    k.done(true);
  }

  // ================================================================== 2. ON THE BAR TOP
  // POS terminal (bartender side, south end)
  {
    const py = by0 + 1.0, px = dx0 + 0.34;
    const k = kit('pos', 'decor', 'pop', px, py, TOPZ);
    k.box(MV, px - 0.2, py - 0.25, px + 0.2, py + 0.25, TOPZ, TOPZ + 0.03, COL.plastic);
    k.strut(MV, [px + 0.05, py, TOPZ + 0.03], [px + 0.12, py, TOPZ + 0.5], 0.035, 8, 0.03, COL.plastic);
    k.put(MV, new THREE.BoxGeometry(0.06, 0.62, 0.92).rotateZ(-0.32), px + 0.1, py, TOPZ + 0.56, COL.plastic);
    k.put(M.screen, new THREE.BoxGeometry(0.012, 0.52, 0.8).translate(-0.034, 0, 0).rotateZ(-0.32), px + 0.1, py, TOPZ + 0.56);
    k.box(MV, px - 0.2, py + 0.42, px + 0.22, py + 0.82, TOPZ, TOPZ + 0.4, COL.plastic);     // receipt printer
    k.box(MV, px - 0.1, py + 0.5, px - 0.08, py + 0.74, TOPZ + 0.4, TOPZ + 0.62, COL.paper);
    k.put(MV, new THREE.BoxGeometry(0.22, 0.05, 0.4).rotateZ(0.25), px - 0.02, py - 0.52, TOPZ + 0.05, COL.plastic);   // card reader
    k.done(false);
  }
  // wine service 1 (over the speed rail): bar mat, decanter, two open bottles, corkscrew, napkins
  {
    const y0 = RUN[1][1], cx = dx0 + 0.33;
    const k = kit('service1', 'decor', 'pop', cx, y0 + 1.3, TOPZ);
    k.box(MV, dx0 + 0.08, y0 + 0.1, dx0 + 0.6, y0 + 1.9, TOPZ, TOPZ + 0.03, COL.rubber);
    k.box(MV, dx0 + 0.1, y0 + 0.12, dx0 + 0.58, y0 + 1.88, TOPZ + 0.03, TOPZ + 0.034, COL.plastic);
    const mz = TOPZ + 0.034;
    k.put(M.bottleClear, G.decanter(), cx, y0 + 0.5, mz);
    k.lathe(MV, [[0, 0.012], [0.24, 0.012], [0.285, 0.05], [0.27, 0.12], [0.22, 0.2], [0, 0.2]], cx, y0 + 0.5, mz, 12, COL.wineRed);
    bottle(k, 'wine', M.bottleGreen, cx - 0.04, y0 + 1.05, mz, PI + 0.4, COL.cream, null);
    bottle(k, 'burg', M.bottleGreen, cx + 0.04, y0 + 1.42, mz, PI - 0.3, COL.paper, null);
    k.put(MV, new THREE.BoxGeometry(0.4, 0.035, 0.07).rotateY(0.5), cx, y0 + 1.72, mz + 0.018, COL.plastic);   // waiter's corkscrew
    for (const [dx, dy] of [[-0.12, 2.12], [0.02, 2.2]]) k.cyl(MV, cx + dx, y0 + dy, TOPZ, TOPZ + 0.11, 0.035, 7, 0.04, COL.cream);   // pulled corks
    const ny = y0 + 2.45, nx = dx0 + 0.72;
    k.box(MV, nx, ny, nx + 0.42, ny + 0.45, TOPZ, TOPZ + 0.2, COL.plastic);                  // napkin caddy
    k.box(MV, nx + 0.03, ny + 0.03, nx + 0.39, ny + 0.42, TOPZ + 0.2, TOPZ + 0.29, COL.paper);
    k.done(false);
  }
  // wine service 2 (north half): chiller with sparkling on ice, water carafe, coasters
  {
    const y0 = RUN[3][1], cx = dx0 + 0.36;
    const k = kit('service2', 'decor', 'pop', cx, y0 + 1.0, TOPZ);
    k.put(S, G.bucket().scale(1.15, 1.25, 1.15), cx, y0 + 0.5, TOPZ);
    k.box(ICE, cx - 0.17, y0 + 0.33, cx + 0.17, y0 + 0.67, TOPZ + 0.4, TOPZ + 0.56);
    for (let i = 0; i < 12; i++) { const s = 0.06 + re() * 0.04; k.put(ICE, new THREE.BoxGeometry(s, s, s).rotateY(re() * 3).rotateX(re() * 3), cx - 0.16 + re() * 0.32, y0 + 0.34 + re() * 0.32, TOPZ + 0.56 + re() * 0.03); }
    bottle(k, 'champ', M.bottleGreen, cx - 0.05, y0 + 0.44, TOPZ + 0.08, PI, null, COL.gold, 0.16);
    bottle(k, 'hock', M.bottleGreen, cx + 0.06, y0 + 0.6, TOPZ + 0.06, PI, null, COL.cream, -0.14);
    k.box(MV, dx0 + 0.08, y0 + 1.05, dx0 + 0.6, y0 + 2.3, TOPZ, TOPZ + 0.03, COL.rubber);
    k.box(MV, dx0 + 0.1, y0 + 1.07, dx0 + 0.58, y0 + 2.28, TOPZ + 0.03, TOPZ + 0.034, COL.plastic);
    k.lathe(M.bottleClear, [[0, 0], [0.16, 0], [0.17, 0.3], [0.09, 0.52], [0.085, 0.72], [0.11, 0.78]], cx, y0 + 1.4, TOPZ + 0.034, 12);   // water carafe
    bottle(k, 'wine', M.bottleClear, cx - 0.02, y0 + 1.95, TOPZ + 0.034, PI + 0.2, COL.paper, null);
    for (let i = 0; i < 6; i++) k.cyl(MV, dx0 + 0.9, y0 + 0.5, TOPZ + i * 0.014, TOPZ + i * 0.014 + 0.012, 0.15, 12, 0.15, i % 2 ? COL.coaster : COL.plastic);
    k.done(false);
  }
  // table lamps + votives (emissive only), in the gaps between stools
  const st = B.stools.map(s => s.y);
  const gaps = st.slice(0, -1).map((y, i) => (y + st[i + 1]) / 2).filter(y => clear(dx1 + 0.3, y, 0.35));
  const lampYs = gaps.length >= 4 ? [gaps[1], gaps[gaps.length - 1]] : gaps.slice(0, 1);
  const votiveYs = gaps.filter(y => !lampYs.includes(y));
  lampYs.forEach((ly, i) => {
    const lx = dx1 + 0.18;
    const k = kit('lamp' + (i + 1), 'decor', 'pop', lx, ly, TOPZ);
    k.lathe(BR, [[0, 0], [0.14, 0], [0.14, 0.02], [0.04, 0.06], [0.022, 0.1], [0.02, 0.5], [0, 0.5]], lx, ly, TOPZ, 14);
    k.lathe(lampGlow, [[0, 0.43], [0.21, 0.42], [0.2, 0.52], [0.15, 0.6], [0.07, 0.65], [0, 0.66]], lx, ly, TOPZ, 16);
    k.cyl(BR, lx, ly, TOPZ + 0.405, TOPZ + 0.425, 0.215, 16); k.sph(BR, lx, ly, TOPZ + 0.675, 0.024, undefined, 8, 6);
    const mine = votiveYs.filter(vy => lampYs.reduce((b, y) => (Math.abs(y - vy) < Math.abs(b - vy) ? y : b), lampYs[0]) === ly);
    for (const vy of mine) {
      const vx = dx1 + 0.42;
      k.lathe(BR, [[0, 0], [0.07, 0], [0.085, 0.12], [0.075, 0.12], [0.062, 0.02], [0, 0.02]], vx, vy, TOPZ, 10);
      k.cyl(lampGlow, vx, vy, TOPZ + 0.02, TOPZ + 0.075, 0.06, 10); k.sph(lampGlow, vx, vy, TOPZ + 0.1, 0.02, undefined, 6, 5);
      // the wine list, a folded card standing by the candle
      k.prismY(MV, [[vx - 0.33, TOPZ], [vx - 0.24, TOPZ + 0.48], [vx - 0.15, TOPZ], [vx - 0.165, TOPZ], [vx - 0.24, TOPZ + 0.44], [vx - 0.315, TOPZ]], vy - 0.14, vy + 0.14, COL.cream);
    }
    k.done(false);
  });
  // glasses left on the bar: mostly wine, one or two coupes of sparkling (kept off the director's clear rect)
  {
    const k = kit('drinks', 'decor', 'pop', dx1 + 0.4, (by0 + by1) / 2, TOPZ);
    const KIND = ['red', 'white', 'red', 'rose', 'red', 'bubbly', 'white'], FILL = { red: COL.wineRed, white: COL.wineWhite, rose: COL.wineRose, bubbly: COL.bubbly };
    const wines = [], coupes = [];
    B.stools.forEach((s, i) => {
      const kind = KIND[i % KIND.length], spots = [[dx1 + 0.42 + (i % 3) * 0.04, s.y + (i % 2 ? 0.24 : -0.26)]];
      if (i % 3 === 1) spots.push([dx1 + 0.3, s.y - 0.3]);
      spots.forEach(([x, y], j) => {
        if (!clear(x, y, 0.25) || lampYs.concat(votiveYs).some(g => Math.abs(g - y) < 0.3)) return;
        k.cyl(MV, x, y, TOPZ, TOPZ + 0.012, 0.15, 14, 0.15, COL.coaster);
        if (kind === 'bubbly' && j === 0) {
          coupes.push(k.m4(x, y, TOPZ + 0.01)); k.cyl(MV, x, y, TOPZ + 0.365, TOPZ + 0.44, 0.085, 12, 0.142, FILL.bubbly);
        } else pour(k, wines, x, y, TOPZ + 0.012, FILL[j ? 'red' : kind === 'bubbly' ? 'white' : kind]);
      });
    });
    k.inst(M.glass, G.wine, wines); k.inst(M.glass, G.coupe, coupes);
    k.done(false);
  }

  // ================================================================== 3. BACK BAR
  // An undercounter equipment run (plan tags E2..E7) under one continuous cast-cement counter; above it slim
  // blackened-steel shelving in front of an antiqued mirror.  No timber.
  const CH = K.counterH, SHT = K.shelfTop, [kx0, ky0, kx1, ky1] = K.rect;
  const CT = 2 / 12, CU = CH - CT, ETOP = CU - 0.02;    // counter 2" thick; equipment tops just under it
  const EQ = {}; for (const e of K.equipment || []) EQ[e.id] = e.rect;
  const rc = C.rng(9090);
  const WF = kx0 + 0.032;                               // finished face of the plaster on the west wall (shell skin is 0.03' proud)
  // the cocktail ice bin is a drop-in well: its opening comes up through the counter
  const WELL = EQ.iceBin ? [EQ.iceBin[0] + 0.52, EQ.iceBin[1] + 0.24, EQ.iceBin[2] - 0.2, EQ.iceBin[3] - 0.24] : null;
  const MW = EQ.prep ? { y0: (EQ.prep[1] + EQ.prep[3]) / 2 - 0.85 + 0.2, y1: (EQ.prep[1] + EQ.prep[3]) / 2 + 0.85 + 0.2, x0: kx0 + 0.16, x1: kx0 + 1.4, h: 1.02 } : null;

  {
    const k = kit('backCounter', 'fixture', 'rise', (kx0 + kx1) / 2, (ky0 + ky1) / 2);
    const bv = 0.02, [ax, ay] = k.rel(kx0 + bv, ky0 + bv), [bx, byy] = k.rel(kx1 - bv, ky1 - bv);
    const shp = rrShape(ax, ay, bx, byy, [0.01, 0.05, 0.05, 0.01]);
    if (WELL) {
      const [a, b] = k.rel(WELL[0] - bv, WELL[1] - bv), [c, d] = k.rel(WELL[2] + bv, WELL[3] + bv), h = new THREE.Path();
      h.moveTo(a, b); h.lineTo(c, b); h.lineTo(c, d); h.lineTo(a, d); h.closePath(); shp.holes.push(h);
    }
    k.slab(M.barTop, shp, CU, CH, bv);
    k.box(M.barTop, kx0, ky0 + 0.01, WF + 0.06, ky1 - 0.01, CH - 0.01, CH + 0.33);          // cast upstand against the wall
    k.box(CD, kx0, ky0 + 0.15, kx0 + 0.085, ky1 - 0.15, 0, CU);                               // dark backing behind the equipment
    k.box(CM, kx0, ky0 + 0.02, kx1 - 0.06, ky0 + 0.15, 0, CU); k.box(CM, kx0, ky1 - 0.15, kx1 - 0.06, ky1 - 0.02, 0, CU);   // cast end piers
    k.done([M.barTop, CM]);
  }

  const eqLegs = (k, x0, y0, x1, y1, z, r = 0.05) => {
    for (const x of [x0, x1]) for (const y of [y0, y1]) { k.cyl(S, x, y, 0.06, z, r, 8); k.cyl(S, x, y, 0, 0.06, r * 0.75, 8, r * 1.15); }
  };
  const louvers = (k, x, y0, y1, z0, z1, n, col = COL.grey) => {
    for (let i = 0; i < n; i++) { const z = z0 + (i + 0.5) * (z1 - z0) / n; k.box(MV, x, y0, x + 0.008, y1, z - 0.018, z + 0.018, col); }
  };

  // ---- E7: 36" stainless food-prep counter (open base, two drawers, undershelf)
  if (EQ.prep) {
    const [x0, y0, x1, y1] = EQ.prep, k = kit('eqPrep', 'fixture', 'rise', (x0 + x1) / 2, (y0 + y1) / 2);
    k.box(S, x0, y0, x1, y1, ETOP - 0.1, ETOP);                                              // work top
    k.box(S, x0 + 0.05, y0 + 0.05, x1 - 0.05, y1 - 0.05, ETOP - 0.2, ETOP - 0.1);            // hat-channel frame
    const dw = (y1 - y0 - 0.46) / 2;
    for (let i = 0; i < 2; i++) {
      const a = y0 + 0.2 + i * (dw + 0.06), b = a + dw, m = (a + b) / 2;
      k.box(S, x0 + 0.35, a + 0.02, x1 - 0.03, b - 0.02, ETOP - 0.66, ETOP - 0.2);
      k.box(S, x1 - 0.03, a, x1, b, ETOP - 0.68, ETOP - 0.22);                                // drawer front
      k.rodY(S, x1 + 0.05, ETOP - 0.36, m - 0.3, m + 0.3, 0.016, 6);
      for (const s of [-0.25, 0.25]) k.rodX(S, m + s, ETOP - 0.36, x1, x1 + 0.05, 0.012, 6);
    }
    eqLegs(k, x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1, ETOP - 0.1, 0.055);
    k.box(S, x0 + 0.05, y0 + 0.05, x1 - 0.05, y1 - 0.05, 0.78, 0.82);                        // undershelf
    k.box(S, x1 - 0.07, y0 + 0.05, x1 - 0.05, y1 - 0.05, 0.74, 0.86);
    const ty = y0 + 0.22;                                                                    // food tubs + a case of wine below
    for (let i = 0; i < 2; i++) {
      k.box(MV, x0 + 0.3, ty + i * 0.98, x1 - 0.2, ty + i * 0.98 + 0.9, 0.82, 1.42, COL.tub);
      k.box(MV, x0 + 0.28, ty + i * 0.98 - 0.02, x1 - 0.18, ty + i * 0.98 + 0.92, 1.42, 1.47, COL.crate);
    }
    k.box(MV, x0 + 0.45, y1 - 1.05, x1 - 0.22, y1 - 0.2, 0.82, 1.8, COL.carton);
    k.box(MV, x1 - 0.22, y1 - 0.85, x1 - 0.215, y1 - 0.4, 1.15, 1.5, COL.paper);
    k.done([S]);
  }

  // ---- E6: commercial microwave on the counter over the prep table
  if (MW) {
    const { x0, x1, y0, y1, h } = MW, z = CH + 0.05, pw = 0.42;
    const k = kit('microwave', 'fixture', 'pop', (x0 + x1) / 2, (y0 + y1) / 2, CH);
    k.box(S, x0, y0, x1, y1, z, z + h);
    for (const x of [x0 + 0.12, x1 - 0.12]) for (const y of [y0 + 0.12, y1 - 0.12]) k.cyl(MV, x, y, CH, z, 0.05, 6, 0.05, COL.rubber);
    k.box(S, x1, y0 + 0.01, x1 + 0.03, y1 - pw, z + 0.01, z + h - 0.01);                      // door
    k.box(MV, x1 + 0.03, y0 + 0.14, x1 + 0.036, y1 - pw - 0.16, z + 0.17, z + h - 0.17, COL.plastic);   // window
    k.cyl(S, x1 + 0.09, y1 - pw - 0.07, z + 0.16, z + h - 0.16, 0.02, 6);                    // pull handle
    for (const dz of [0.2, h - 0.2]) k.rodX(S, y1 - pw - 0.07, z + dz, x1 + 0.03, x1 + 0.09, 0.014, 6);
    k.box(MV, x1, y1 - pw + 0.02, x1 + 0.03, y1 - 0.01, z + 0.01, z + h - 0.01, COL.plastic);   // control panel
    k.box(MV, x1 + 0.03, y1 - pw + 0.07, x1 + 0.034, y1 - 0.06, z + h - 0.27, z + h - 0.12, 0x6fd39a);   // display
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++)
      k.box(MV, x1 + 0.03, y1 - pw + 0.08 + c * 0.1, x1 + 0.036, y1 - pw + 0.15 + c * 0.1, z + 0.14 + r * 0.115, z + 0.22 + r * 0.115, r === 0 && c === 2 ? COL.green : COL.grey);
    for (let i = 0; i < 5; i++) k.box(MV, x0 + 0.2 + i * 0.16, y1, x0 + 0.28 + i * 0.16, y1 + 0.004, z + 0.5, z + 0.8, COL.plastic);     // side vents
    k.done([S]);
  }

  // ---- E5: 24" cocktail ice bin (insulated stainless bin, drop-in well through the counter)
  if (EQ.iceBin) {
    const [x0, y0, x1, y1] = EQ.iceBin, xm = (x0 + x1) / 2 + 0.1, ym = (y0 + y1) / 2;
    const k = kit('eqIceBin', 'fixture', 'rise', (x0 + x1) / 2, ym);
    k.box(S, x0 + 0.2, y0, x1 - 0.02, y1, 1.15, ETOP);
    k.box(S, x1 - 0.02, y0 + 0.14, x1 - 0.008, y1 - 0.14, 1.3, ETOP - 0.32);                 // pressed front panel
    k.rodY(S, x1 - 0.04, ETOP - 0.05, y0, y1, 0.045, 8);                                     // rolled front rim
    eqLegs(k, x0 + 0.32, y0 + 0.12, x1 - 0.14, y1 - 0.12, 1.15);
    k.rodY(S, x1 - 0.14, 0.45, y0 + 0.12, y1 - 0.12, 0.022, 6); k.rodY(S, x0 + 0.32, 0.45, y0 + 0.12, y1 - 0.12, 0.022, 6);
    k.cyl(S, xm, ym, 0.3, 1.15, 0.045, 8); k.rodX(S, ym, 0.3, x0, xm + 0.045, 0.045, 8);     // drain to the wall
    const [wx0, wy0, wx1, wy1] = WELL, t = 0.035;
    k.box(S, wx0, wy0, wx0 + t, wy1, ETOP, CH + 0.012); k.box(S, wx1 - t, wy0, wx1, wy1, ETOP, CH + 0.012);
    k.box(S, wx0 + t, wy0, wx1 - t, wy0 + t, ETOP, CH + 0.012); k.box(S, wx0 + t, wy1 - t, wx1 - t, wy1, ETOP, CH + 0.012);
    k.box(ICE, wx0 + t, wy0 + t, wx1 - t, wy1 - t, ETOP, CH - 0.1);
    for (let i = 0; i < 40; i++) {
      const s = 0.05 + re() * 0.04;
      const g = new THREE.BoxGeometry(s, s, s).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(re() * 3, re() * 3, re() * 3)));
      k.put(ICE, g, wx0 + 0.1 + re() * (wx1 - wx0 - 0.2), wy0 + 0.1 + re() * (wy1 - wy0 - 0.2), CH - 0.1 + re() * 0.03);
    }
    const ly = wy0 + (wy1 - wy0) * 0.42;                                                    // sliding lid, pushed half open
    k.box(S, wx0 - 0.02, wy0 - 0.02, wx1 + 0.02, ly, CH + 0.012, CH + 0.03);
    k.rodX(S, ly - 0.12, CH + 0.055, (wx0 + wx1) / 2 - 0.2, (wx0 + wx1) / 2 + 0.2, 0.014, 6);
    for (const s of [-0.18, 0.18]) k.cyl(S, (wx0 + wx1) / 2 + s, ly - 0.12, CH + 0.03, CH + 0.055, 0.012, 6);
    k.strut(S, [wx0 + 0.3, wy1 - 0.45, CH - 0.08], [wx0 + 0.16, wy1 - 0.16, CH + 0.2], 0.035, 6, 0.018);   // scoop handle
    k.done([S]);
  }

  // ---- E4: 48" two-door beverage refrigerator (stainless, glass doors, lit, stocked with whites and sparkling)
  if (EQ.bevFridge) {
    const [x0, c0, x1, c1] = EQ.bevFridge, ym = (c0 + c1) / 2, z0 = 0.42, z1 = ETOP, fx = x1 - 0.06, t = 0.07;
    const k = kit('eqBevFridge', 'fixture', 'rise', (x0 + x1) / 2, ym);
    k.box(S, x0, c0, x0 + 0.06, c1, z0, z1); k.box(S, x0, c0, fx, c0 + t, z0, z1); k.box(S, x0, c1 - t, fx, c1, z0, z1);
    k.box(S, x0, c0, fx, c1, z0, z0 + 0.24); k.box(S, x0, c0, fx, c1, z1 - 0.1, z1);
    k.box(S, fx - 0.08, ym - 0.05, fx, ym + 0.05, z0, z1);
    eqLegs(k, x0 + 0.14, c0 + 0.14, x1 - 0.2, c1 - 0.14, z0, 0.045);
    louvers(k, fx, c0 + 0.12, c1 - 0.12, z0 + 0.03, z0 + 0.21, 4);
    k.box(coolGlow, x0 + 0.06, c0 + t, x0 + 0.075, c1 - t, z0 + 0.24, z1 - 0.1);             // lit back wall
    k.box(coolGlow, fx - 0.22, c0 + t, fx - 0.16, c1 - t, z1 - 0.125, z1 - 0.1);             // top LED
    k.box(MV, x0 + 0.06, c0 + t, fx - 0.08, c0 + t + 0.01, z0 + 0.24, z1 - 0.1, COL.liner);
    k.box(MV, x0 + 0.06, c1 - t - 0.01, fx - 0.08, c1 - t, z0 + 0.24, z1 - 0.1, COL.liner);
    k.box(MV, x0 + 0.075, c0 + t, fx - 0.08, c1 - t, z0 + 0.24, z0 + 0.25, COL.liner);
    const lv = [z0 + 0.25, z0 + 1.3];
    k.box(MV, x0 + 0.075, c0 + t, fx - 0.1, c1 - t, lv[1] - 0.02, lv[1], COL.grey);          // wire shelf
    const coldGeo = lathe([[0, 0], [0.12, 0], [0.12, 0.47], [0.052, 0.7], [0.042, 0.93], [0, 0.93]], 6);
    const STOCK = [[COL.fridgeGreen, COL.gold], [0x8f8a4e, COL.cream], [0xb9796a, COL.plastic], [COL.fridgeGreen, COL.cream], [0x2f4a22, COL.plastic], [0x9a9458, COL.gold]];
    [[c0 + t, ym - 0.05], [ym + 0.05, c1 - t]].forEach(([a, b], d) => {
      const dz0 = z0 + 0.24, dz1 = z1 - 0.1, fw = 0.1;
      k.box(S, fx - 0.02, a, fx + 0.04, a + fw, dz0, dz1); k.box(S, fx - 0.02, b - fw, fx + 0.04, b, dz0, dz1);
      k.box(S, fx - 0.02, a + fw, fx + 0.04, b - fw, dz0, dz0 + fw); k.box(S, fx - 0.02, a + fw, fx + 0.04, b - fw, dz1 - fw, dz1);
      k.box(M.glassTint, fx, a + fw, fx + 0.015, b - fw, dz0 + fw, dz1 - fw);
      const hy = d === 0 ? b - fw / 2 : a + fw / 2;
      k.cyl(S, fx + 0.09, hy, 1.2, 2.1, 0.02, 6);                                            // door pulls
      for (const hz of [1.26, 2.04]) k.rodX(S, hy, hz, fx + 0.04, fx + 0.09, 0.014, 6);
      lv.forEach((z, li) => {
        const pitch = 0.27, n = Math.floor((b - a - 0.1) / pitch);
        for (let row = 0; row < 2; row++) for (let j = 0; j < n; j++) {
          if (row === 1 && j % 2) continue;
          if (rc() < 0.08) continue;
          const [col, foil] = STOCK[(li * 2 + d * 3 + Math.floor(j / 2)) % STOCK.length];
          const x = fx - 0.26 - row * 0.3, y = a + 0.05 + (j + 0.5) * (b - a - 0.1) / n;
          k.put(MV, coldGeo.clone(), x, y, z, col);
          k.cyl(MV, x, y, z + 0.72, z + 0.94, 0.046, 6, 0.046, foil, true);
          if (row === 0) k.put(MV, new THREE.CylinderGeometry(0.124, 0.124, 0.26, 4, 1, true, PI / 2 - 0.9, 1.8).translate(0, 0.27, 0), x, y, z, (j + li) % 3 ? COL.cream : COL.paper);
        }
      });
    });
    k.done([S]);
  }

  // ---- E3: undercounter food refrigerator (solid door)
  if (EQ.foodFridge) {
    const [x0, y0, x1, y1] = EQ.foodFridge, fx = x1 - 0.07, z0 = 0.42;
    const k = kit('eqFoodFridge', 'fixture', 'rise', (x0 + x1) / 2, (y0 + y1) / 2);
    k.box(S, x0, y0, fx, y1, z0, ETOP);
    eqLegs(k, x0 + 0.14, y0 + 0.14, x1 - 0.2, y1 - 0.14, z0, 0.045);
    k.box(MV, fx, y0 + 0.03, fx + 0.012, y1 - 0.03, z0 + 0.02, ETOP - 0.02, COL.plastic);    // gasket shadow line
    k.box(S, fx + 0.012, y0 + 0.03, x1, y1 - 0.03, z0 + 0.36, ETOP - 0.04);                  // door
    k.box(MV, x1, y0 + 0.12, x1 + 0.006, y1 - 0.12, ETOP - 0.34, ETOP - 0.2, COL.plastic);   // recessed pull
    k.box(S, x1, y0 + 0.12, x1 + 0.03, y1 - 0.12, ETOP - 0.2, ETOP - 0.17);
    for (const z of [z0 + 0.5, ETOP - 0.2]) k.cyl(S, x1 - 0.01, y1 - 0.045, z - 0.07, z + 0.07, 0.022, 6);   // hinges
    k.box(S, fx + 0.012, y0 + 0.03, x1 - 0.02, y1 - 0.03, z0 + 0.02, z0 + 0.33);             // compressor grille panel
    louvers(k, x1 - 0.02, y0 + 0.5, y1 - 0.1, z0 + 0.05, z0 + 0.3, 5);
    k.box(MV, x1 - 0.02, y0 + 0.1, x1 - 0.014, y0 + 0.42, z0 + 0.12, z0 + 0.26, COL.plastic);   // thermostat
    k.box(MV, x1 - 0.014, y0 + 0.15, x1 - 0.011, y0 + 0.33, z0 + 0.16, z0 + 0.22, 0xd94a3a);
    k.done([S]);
  }

  // ---- E2: high-temp undercounter glasswasher
  if (EQ.glasswasher) {
    const [x0, y0, x1, y1] = EQ.glasswasher, fx = x1 - 0.06, z0 = 0.28, ym = (y0 + y1) / 2;
    const k = kit('eqGlasswasher', 'fixture', 'rise', (x0 + x1) / 2, ym);
    k.box(S, x0, y0, fx, y1, z0, ETOP);
    for (const x of [x0 + 0.15, fx - 0.12]) for (const y of [y0 + 0.14, y1 - 0.14]) k.cyl(S, x, y, 0, z0, 0.06, 8, 0.045);
    k.box(S, fx, y0, x1 - 0.02, y1, ETOP - 0.4, ETOP);                                       // control fascia
    k.box(MV, x1 - 0.02, y0 + 0.08, x1 - 0.012, y1 - 0.08, ETOP - 0.34, ETOP - 0.07, COL.plastic);
    k.box(MV, x1 - 0.012, y0 + 0.16, x1 - 0.008, y0 + 0.6, ETOP - 0.27, ETOP - 0.14, 0xe0a13a);   // temperature display
    [COL.green, COL.grey, COL.grey].forEach((c, i) => k.put(MV, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 10).rotateZ(PI / 2), x1 - 0.008, y1 - 0.22 - i * 0.2, ETOP - 0.2, c));
    k.box(MV, fx, y0 + 0.02, fx + 0.012, y1 - 0.02, z0 + 0.3, ETOP - 0.4, COL.plastic);      // door gap
    k.box(S, fx + 0.012, y0 + 0.02, x1 - 0.01, y1 - 0.02, z0 + 0.32, ETOP - 0.43);           // drop-down door
    k.box(S, x1 - 0.01, y0 + 0.14, x1 - 0.002, y1 - 0.14, z0 + 0.45, ETOP - 0.85);           // pressed panel
    k.rodY(S, x1 + 0.06, ETOP - 0.6, y0 + 0.12, y1 - 0.12, 0.024, 8);                        // full-width handle
    for (const s of [y0 + 0.2, y1 - 0.2]) k.rodX(S, s, ETOP - 0.6, x1 - 0.01, x1 + 0.06, 0.016, 6);
    k.box(S, fx, y0 + 0.04, x1 - 0.04, y1 - 0.04, z0, z0 + 0.28);                            // kick panel
    k.done([S]);
  }

  // ---- display: antiqued mirror on the wall, blackened-steel uprights and thin steel shelves in front of it
  const NB = Math.max(1, Math.round((ky1 - ky0) / 3.75)), bayLen = (ky1 - ky0) / NB;
  const ST = [CH + 1.35, CH + 2.6, CH + 3.85].filter(z => z < SHT - 0.9);     // shelf top surfaces
  const PT = 0.07, SX0 = WF + 0.055, SX1 = kx0 + 0.98;                        // post size, shelf back / front edge
  const postY = j => (j === 0 ? ky0 + 0.04 + PT / 2 : j === NB ? ky1 - 0.04 - PT / 2 : ky0 + j * bayLen);
  {
    const k = kit('backMirror', 'fixture', 'rise', kx0 + 0.03, (ky0 + ky1) / 2);
    k.box(MIRROR, kx0, ky0 + 0.05, WF + 0.02, ky1 - 0.05, CH + 0.33, SHT - 0.06);
    k.box(BM, kx0, ky0 + 0.01, WF + 0.045, ky0 + 0.05, CH + 0.33, SHT); k.box(BM, kx0, ky1 - 0.05, WF + 0.045, ky1 - 0.01, CH + 0.33, SHT);
    k.box(BM, kx0, ky0 + 0.05, WF + 0.035, ky1 - 0.05, CH + 0.33, CH + 0.37);
    k.done(false);
  }
  for (let i = 0; i < NB; i++) {
    const ya = postY(i), yb = postY(i + 1);
    const k = kit('backShelf' + (i + 1), 'fixture', 'rise', (SX0 + SX1) / 2, (ya + yb) / 2);
    for (const j of (i === NB - 1 ? [i, i + 1] : [i])) {
      const y = postY(j);
      k.box(BM, SX1 - PT + 0.012, y - PT / 2, SX1 + 0.012, y + PT / 2, CH, SHT - 0.06);       // front upright
      k.box(BM, WF + 0.02, y - PT / 2, SX0, y + PT / 2, CH + 0.33, SHT - 0.06);               // wall standard (divides the mirror)
      k.box(BM, SX1 - PT - 0.02, y - 0.08, SX1 + 0.035, y + 0.08, CH, CH + 0.02);             // base plate
      for (const z of ST) k.box(BM, SX0, y - 0.018, SX1 - PT, y + 0.018, z - 0.11, z - 0.035);   // shelf bearers
    }
    for (const z of ST) {
      k.box(BM, SX0, ya, SX1, yb, z - 0.035, z);                                             // 3/8" steel shelf
      k.box(BM, SX1 - 0.025, ya + PT / 2, SX1, yb - PT / 2, z - 0.075, z + 0.035);           // front edge bar
      k.box(M.ledWarm, SX1 - 0.15, ya + 0.1, SX1 - 0.11, yb - 0.1, z - 0.05, z - 0.035);     // LED strip under each shelf
    }
    k.box(BM, kx0, ya - (i === 0 ? PT / 2 + 0.03 : 0), SX1 + 0.05, yb + (i === NB - 1 ? PT / 2 + 0.03 : 0), SHT - 0.06, SHT);   // canopy plate
    k.box(BM, SX1 + 0.03, ya - (i === 0 ? PT / 2 + 0.03 : 0), SX1 + 0.05, yb + (i === NB - 1 ? PT / 2 + 0.03 : 0), SHT - 0.16, SHT - 0.06);
    k.box(M.ledWarm, SX1 - 0.12, ya + 0.1, SX1 - 0.08, yb - 0.1, SHT - 0.075, SHT - 0.06);
    k.done([BM]);
  }

  // ---- what stands on it: wine first, a spirits minority, stemware
  const SLOTS = [['wine', 'coupe', 'wine'], ['stem', 'wine', 'wine'], ['wine', 'spirit', 'stem'], ['spirit', 'wine', 'wine']];   // [bay][tier]
  const cut = (a, b, blocks) => {                       // [a,b] minus the blocked intervals
    let out = [[a, b]];
    for (const [c, d] of blocks) out = out.flatMap(([p, q]) => (d <= p || c >= q ? [[p, q]] : [[p, Math.min(q, c)], [Math.max(p, d), q]])).filter(([p, q]) => q - p > 0.35);
    return out;
  };
  const backBlocks = MW ? [[MW.y0 - 0.12, MW.y1 + 0.12]] : [];
  const frontBlocks = backBlocks.concat(WELL && WELL[0] < kx0 + 0.9 ? [[WELL[1] - 0.12, WELL[3] + 0.12]] : []);
  for (let i = 0; i < NB; i++) {
    const ya = postY(i) + PT / 2 + 0.06, yb = postY(i + 1) - PT / 2 - 0.06;
    const kb = kit('bottles' + (i + 1), 'decor', 'pop', kx0 + 0.55, (ya + yb) / 2, CH);
    const stems = [], coupes = [];
    ST.forEach((z, t) => {
      const kind = SLOTS[i % SLOTS.length][t % 3];
      if (kind === 'stem' || kind === 'coupe') {
        const n = Math.floor((yb - ya) / 0.335), list = kind === 'stem' ? stems : coupes;
        for (let row = 0; row < 2; row++) for (let j = 0; j < n; j++) list.push(kb.m4(kx0 + 0.34 + row * 0.37, ya + (j + 0.5) * (yb - ya) / n, z));
        return;
      }
      fillRow(kb, kx0 + 0.72, z, ya, yb, 0.05, kind);
      fillRow(kb, kx0 + 0.36, z, ya, yb, 0.42, kind);
    });
    for (const [a, b] of cut(ya, yb, frontBlocks)) fillRow(kb, kx0 + 0.74, CH, a, b, 0.22, 'wine');      // open bottles on the counter
    for (const [a, b] of cut(ya, yb, backBlocks)) fillRow(kb, kx0 + 0.36, CH, a, b, 0.4, 'wine');
    kb.inst(M.glass, G.wineS, stems); kb.inst(M.glass, G.coupeS, coupes);
    kb.done(false);
  }

  // ---- back-counter props (working strip in front of the uprights)
  const PX = (SX1 + kx1) / 2 + 0.02;
  if (MW) {                                          // cheese board south of the microwave, side plates north of it
    const y = (ky0 + 0.15 + MW.y0) / 2, k = kit('prepBoard', 'decor', 'pop', PX, y, CH);
    k.box(MV, PX - 0.36, y - 0.48, PX + 0.36, y + 0.48, CH, CH + 0.05, COL.slate);
    k.put(MV, new THREE.CylinderGeometry(0.24, 0.24, 0.16, 3, 1).rotateY(0.4), PX - 0.08, y - 0.2, CH + 0.13, COL.cheese);
    k.put(MV, new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), PX + 0.12, y + 0.22, CH + 0.1, COL.cream);
    k.box(MV, PX + 0.2, y - 0.4, PX + 0.26, y - 0.02, CH + 0.05, CH + 0.058, COL.steel);
    k.box(MV, PX + 0.2, y - 0.02, PX + 0.26, y + 0.2, CH + 0.05, CH + 0.085, COL.plastic);
    const py = Math.min(MW.y1 + 0.42, ky1 - 0.5);
    for (let j = 0; j < 7; j++) k.cyl(MV, PX + 0.05, py, CH + j * 0.035, CH + j * 0.035 + 0.028, 0.2, 14, 0.3, COL.cream);
    k.done(false);
  }
  if (EQ.bevFridge) {                                // polished stems drying on a mat, two decanters
    const y = EQ.bevFridge[1] + 1.0, k = kit('stemMat', 'decor', 'pop', PX, y, CH), list = [];
    k.box(MV, PX - 0.4, y - 0.8, PX + 0.4, y + 0.8, CH, CH + 0.02, COL.towel);                // linen polishing cloth
    for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) list.push(k.m4(PX - 0.19 + a * 0.38, y - 0.57 + b * 0.38, CH + 0.02 + 0.7, 0, true));
    k.inst(M.glass, G.wineS, list);
    k.put(M.bottleClear, G.decanter(), PX - 0.05, y + 1.5, CH); k.put(M.bottleClear, G.decanter().scale(0.85, 1.15, 0.85), PX + 0.05, y + 2.2, CH);
    k.lathe(MV, [[0, 0.012], [0.24, 0.012], [0.285, 0.05], [0.27, 0.12], [0.2, 0.24], [0, 0.24]], PX - 0.05, y + 1.5, CH, 12, COL.wineRed);
    k.done(false);
  }
  if (EQ.foodFridge) {                               // chiller with a bottle on ice, folded cloths over the glasswasher
    const y = (EQ.foodFridge[1] + EQ.foodFridge[3]) / 2, k = kit('backProps', 'decor', 'pop', PX, y, CH);
    k.put(S, G.bucket().scale(1.1, 1.2, 1.1), PX, y, CH);
    k.box(ICE, PX - 0.16, y - 0.16, PX + 0.16, y + 0.16, CH + 0.38, CH + 0.54);
    for (let i = 0; i < 10; i++) { const s = 0.06 + re() * 0.04; k.put(ICE, new THREE.BoxGeometry(s, s, s).rotateY(re() * 3).rotateX(re() * 3), PX - 0.15 + re() * 0.3, y - 0.15 + re() * 0.3, CH + 0.54 + re() * 0.03); }
    bottle(k, 'burg', M.bottleClear, PX + 0.03, y - 0.02, CH + 0.07, 0.3, null, COL.cream, -0.15);
    const ty = EQ.glasswasher ? (EQ.glasswasher[1] + EQ.glasswasher[3]) / 2 : y + 2;
    for (let i = 0; i < 5; i++) k.box(MV, PX - 0.3, ty - 0.25 + (i % 2) * 0.015, PX + 0.3, ty + 0.25, CH + i * 0.055, CH + i * 0.055 + 0.05, i === 4 ? 0x9fb0a4 : COL.towel);
    k.done(false);
  }

  // ================================================================== 3b. HAND SINK (E1): wall-hung stainless
  if (B.handSink) {
    const hs = B.handSink, xw = hs.x, x1 = xw + hs.d, y0 = hs.y - hs.w / 2, y1 = hs.y + hs.w / 2, ym = hs.y, RIM = 2.83;
    const k = kit('handSink', 'fixture', 'rise', xw + hs.d / 2, ym);
    k.box(S, xw, y0, xw + 0.07, y1, RIM - 0.62, RIM + 0.72);                                 // wall plate + backsplash
    basin(k, xw + 0.07, y0, x1 - 0.02, y1, RIM - 0.5, RIM, 0.05);                            // bowl
    k.rodY(S, x1 - 0.045, RIM - 0.03, y0, y1, 0.045, 8);                                     // rolled front rim
    k.box(S, xw + 0.07, y0, x1 - 0.25, y0 + 0.025, RIM, RIM + 0.72);                         // side splash toward the glasswasher
    for (const y of [y0 + 0.02, y1 - 0.05]) k.prismY(S, [[xw + 0.07, RIM - 0.5], [x1 - 0.2, RIM - 0.5], [xw + 0.07, RIM - 1.25]], y, y + 0.03);   // wall brackets
    k.cyl(MV, xw + 0.72, ym, RIM - 0.47, RIM - 0.455, 0.07, 10, 0.07, COL.grey);             // strainer
    // gooseneck faucet with wrist blades, on the backsplash deck
    const fx = xw + 0.2, fz = RIM;
    k.cyl(S, fx, ym, fz, fz + 0.6, 0.03, 8);
    k.put(S, new THREE.TorusGeometry(0.19, 0.026, 6, 10, PI), fx + 0.19, ym, fz + 0.6);
    k.cyl(S, fx + 0.38, ym, fz + 0.47, fz + 0.6, 0.026, 8); k.cyl(S, fx + 0.38, ym, fz + 0.44, fz + 0.47, 0.034, 8);
    k.rodY(S, fx, fz + 0.09, ym - 0.3, ym + 0.3, 0.022, 6);
    for (const s of [-1, 1]) {
      k.cyl(S, fx, ym + s * 0.3, fz, fz + 0.16, 0.04, 8);
      k.box(S, fx, ym + s * 0.3 - 0.03, fx + 0.32, ym + s * 0.3 + 0.03, fz + 0.16, fz + 0.185);
    }
    // waste: tailpiece, P-trap, arm to the wall; two supply stops
    const tx = xw + 0.72, tz = RIM - 1.0;
    k.cyl(S, tx, ym, tz, RIM - 0.5, 0.045, 8);
    k.put(S, new THREE.TorusGeometry(0.11, 0.045, 6, 10, PI).rotateZ(PI), tx - 0.11, ym, tz);
    k.cyl(S, tx - 0.22, ym, tz, tz + 0.14, 0.045, 8); k.rodX(S, ym, tz + 0.14, xw, tx - 0.22 + 0.045, 0.045, 8);
    k.put(S, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 10).rotateZ(PI / 2), xw + 0.045, ym, tz + 0.14);
    for (const s of [-0.28, 0.28]) { k.rodX(S, ym + s, tz - 0.1, xw, xw + 0.14, 0.02, 6); k.cyl(S, xw + 0.14, ym + s, tz - 0.1, RIM - 0.5, 0.014, 6); k.cyl(S, xw + 0.14, ym + s, tz - 0.13, tz - 0.05, 0.032, 6); }
    // soap dispenser and paper-towel dispenser on the wall above
    const sy = ym + hs.w * 0.27, sz = RIM + 1.25;
    k.box(MV, xw, sy - 0.17, xw + 0.27, sy + 0.17, sz, sz + 0.62, COL.soap);
    k.box(MV, xw + 0.27, sy - 0.09, xw + 0.275, sy + 0.09, sz + 0.26, sz + 0.5, COL.plastic);
    k.box(MV, xw + 0.04, sy - 0.14, xw + 0.31, sy + 0.14, sz, sz + 0.16, COL.grey);          // push bar
    k.cyl(MV, xw + 0.2, sy, sz - 0.05, sz, 0.02, 6, 0.02, COL.plastic);
    const py = ym - hs.w * 0.2, pz = RIM + 1.3;
    k.box(S, xw, py - 0.46, xw + 0.33, py + 0.46, pz, pz + 1.15);
    k.box(MV, xw + 0.33, py - 0.38, xw + 0.335, py + 0.38, pz + 0.06, pz + 0.14, COL.plastic);
    k.box(MV, xw + 0.25, py - 0.32, xw + 0.34, py + 0.32, pz - 0.14, pz + 0.1, COL.paper);
    k.cyl(MV, xw + 0.33, py + 0.3, pz + 0.94, pz + 0.95, 0.04, 8, 0.04, COL.plastic);
    k.done([S]);
  }

  // ================================================================== 4. OVERHEAD STEMWARE RACKS
  // Two racks hung on rods from the closed ceiling plane (L.CEIL) over the bartender edge of the front bar,
  // with a gap left over the director's model spot.
  {
    const RZ = 7.42, x0 = dx0 + 0.05, x1 = dx0 + 0.95;
    const g0 = KEEP[1] - 0.5, g1 = KEEP[3] + 0.5;
    const spans = [[by0 + 1.4, Math.min(g0, by1 - 0.8), G.wineHang], [Math.max(g1, by0 + 1.4), by1 - 0.8, G.coupeHang]].filter(s => s[1] - s[0] > 2.5);
    spans.forEach(([y0, y1, geo], i) => {
      const k = kit('glassRack' + (i + 1), 'fixture', 'drop', (x0 + x1) / 2, (y0 + y1) / 2, L.CEIL);
      const ym = (y0 + y1) / 2;
      k.box(BM, x0, y0, x0 + 0.06, y1, RZ, RZ + 0.08); k.box(BM, x1 - 0.06, y0, x1, y1, RZ, RZ + 0.08);
      k.box(BM, x0 + 0.06, y0, x1 - 0.06, y0 + 0.06, RZ, RZ + 0.08); k.box(BM, x0 + 0.06, y1 - 0.06, x1 - 0.06, y1, RZ, RZ + 0.08);
      k.box(BM, x0 + 0.06, ym - 0.03, x1 - 0.06, ym + 0.03, RZ + 0.02, RZ + 0.08);
      for (const y of (y1 - y0 > 6 ? [y0 + 0.5, ym, y1 - 0.5] : [y0 + 0.5, y1 - 0.5])) for (const x of [x0 + 0.03, x1 - 0.03]) {
        k.cyl(BM, x, y, RZ + 0.08, L.CEIL, 0.02, 6); k.cyl(BR, x, y, L.CEIL - 0.04, L.CEIL, 0.07, 10); k.cyl(BR, x, y, RZ + 0.08, RZ + 0.14, 0.035, 8);
      }
      const n = Math.floor((y1 - y0 - 0.3) / 0.33), list = [];
      for (let r = 0; r < n; r++) {
        const y = y0 + 0.15 + (r + 0.5) * (y1 - y0 - 0.3) / n;
        if (Math.abs(y - ym) < 0.16) continue;
        k.box(BR, x0 + 0.06, y - 0.05, x1 - 0.06, y - 0.03, RZ - 0.02, RZ + 0.005); k.box(BR, x0 + 0.06, y + 0.03, x1 - 0.06, y + 0.05, RZ - 0.02, RZ + 0.005);
        for (let c = 0; c < 3; c++) if ((r * 7 + c * 3 + i) % 11 !== 0) list.push(k.m4(x0 + 0.17 + c * 0.28, y, RZ + 0.018, 0, true));
      }
      k.inst(M.glass, geo, list);
      k.inner.userData.hideFromAbove = true;                 // keep plan / iso views of the bar top readable
      k.done(false);
    });
  }

  // ================================================================== 5. STOOLS
  for (const s of B.stools) {
    const k = kit(s.id, 'furniture', 'rise', s.x, s.y, 0, s.facing);       // local: front = -y, back = +y
    const H = s.seatH, BM = M.blackMetal, LE = M.leatherCognac;
    k.lathe(LE, [[0, H - 0.2], [0.6, H - 0.2], [0.655, H - 0.17], [0.675, H - 0.1], [0.655, H - 0.035], [0.56, H - 0.005], [0, H + 0.01]], 0, 0, 0, 28);
    k.cyl(BM, 0, 0, H - 0.26, H - 0.2, 0.6, 20, 0.62);
    k.cyl(BM, 0, 0, H - 0.42, H - 0.26, 0.16, 12, 0.22);
    for (let n = 0; n < 4; n++) {
      const a = PI / 4 + n * PI / 2, c = Math.cos(a), sn = Math.sin(a);
      k.strut(BM, [c * 0.6, sn * 0.6, 0.2], [c * 0.26, sn * 0.26, H - 0.26], 0.03, 8, 0.04);
      k.strut(BR, [c * 0.628, sn * 0.628, 0.02], [c * 0.6, sn * 0.6, 0.2], 0.034, 8, 0.034);      // brass sabot
      k.cyl(BM, c * 0.63, sn * 0.63, 0, 0.02, 0.045, 8);                                         // floor glide
    }
    const ringZ = 0.95, ringR = 0.6 - 0.34 * (ringZ - 0.2) / (H - 0.46) + 0.012;
    k.put(BR, new THREE.TorusGeometry(ringR, 0.03, 8, 28).rotateX(PI / 2), 0, 0, ringZ);
    k.put(BM, new THREE.TorusGeometry(0.6 - 0.34 * (1.75 - 0.2) / (H - 0.46), 0.018, 6, 20).rotateX(PI / 2), 0, 0, 1.75);
    // low curved back
    const bz0 = H + 0.24, bz1 = H + 0.74, ri = 0.575, ro = 0.68, cr = 0.035, span = 0.84;
    k.add(LE, new THREE.LatheGeometry([[ri + cr, bz0], [ro - cr, bz0], [ro - 0.01, bz0 + 0.01], [ro, bz0 + cr], [ro, bz1 - cr], [ro - 0.01, bz1 - 0.01],
      [ro - cr, bz1], [ri + cr, bz1], [ri + 0.01, bz1 - 0.01], [ri, bz1 - cr], [ri, bz0 + cr], [ri + 0.01, bz0 + 0.01], [ri + cr, bz0]]
      .map(p => new THREE.Vector2(p[0], p[1])), 16, PI - span, span * 2));
    for (const a of [PI / 2 - span, PI / 2 + span]) {
      const rm = (ri + ro) / 2, c = Math.cos(a), sn = Math.sin(a);
      k.cyl(LE, c * rm, sn * rm, bz0 + 0.03, bz1 - 0.03, (ro - ri) / 2, 10);
      k.sph(LE, c * rm, sn * rm, bz1 - 0.035, (ro - ri) / 2, undefined, 10, 6); k.sph(LE, c * rm, sn * rm, bz0 + 0.035, (ro - ri) / 2, undefined, 10, 6);
    }
    for (const a of [PI / 2 - 0.42, PI / 2 + 0.42]) {                          // two straps up the back of the pad
      const c = Math.cos(a), sn = Math.sin(a), rs = ro + 0.018;
      k.strut(BM, [c * 0.56, sn * 0.56, H - 0.235], [c * rs, sn * rs, H - 0.12], 0.02, 6);
      k.strut(BM, [c * rs, sn * rs, H - 0.12], [c * rs, sn * rs, H + 0.56], 0.02, 6);
      k.sph(BM, c * rs, sn * rs, H - 0.12, 0.02, undefined, 6, 5);
      k.sph(BR, c * rs, sn * rs, H + 0.56, 0.027, undefined, 8, 6);
    }
    k.done(true);
  }

  if (ctx.dev && ctx.params && ctx.params.has('bartris')) {                      // dev: per-unit triangle tally
    const out = []; let tot = 0;
    for (const u of root.children) { let t = 0, m = 0; u.traverse(o => { if (o.isMesh) { m++; const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } }); out.push(`${u.name}:${m}/${Math.round(t)}`); tot += t; }
    ctx.log('bar tris ' + Math.round(tot) + ' | ' + out.join(' '));
  }
  return root;
}
