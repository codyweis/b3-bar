// The bar: 20' front bar (cast cement die and top, brass foot rail, stainless under-bar run),
// back bar (walnut base, glass-door coolers, mirrored liquor display), draft tower, overhead glass racks,
// eight stools and the prop clusters.  Everything is built in FEET in plan coordinates through a small "kit"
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
  const [fx0, by0, fx1, by1] = F.rect;            // 5, 10.37, 7, 30.37
  const [dx0, dx1] = F.dieX;                      // die 5..6
  const TOPZ = F.topH, TOPU = TOPZ - 2 / 12;      // top 42", cement 2" thick
  const W = M.walnut, WD = M.walnutDark, BR = M.brass, S = M.steel;
  const CM = M.cement, CD = M.cementDark;         // front bar is cast cement (owner's direction)

  // ------------------------------------------------------------------ glassware + bottle silhouettes
  const G = {
    rocks: lathe([[0, 0], [0.11, 0], [0.13, 0.3], [0.118, 0.3], [0.1, 0.045], [0, 0.045]], 10),
    coupe: lathe([[0, 0], [0.11, 0], [0.11, 0.012], [0.014, 0.03], [0.012, 0.28], [0.08, 0.34], [0.15, 0.42], [0.16, 0.48]], 12),
    wineHang: lathe([[0, 0], [0.11, 0], [0.015, 0.025], [0.012, 0.27], [0.1, 0.36], [0.125, 0.47], [0.105, 0.62]], 8),
    coupeHang: lathe([[0, 0], [0.11, 0], [0.014, 0.025], [0.012, 0.3], [0.085, 0.36], [0.13, 0.43], [0.135, 0.5]], 8),
    mixing: lathe([[0, 0], [0.13, 0], [0.15, 0.5], [0.135, 0.5], [0.12, 0.04], [0, 0.04]], 12),
    tin: () => lathe([[0, 0], [0.1, 0], [0.145, 0.55], [0.135, 0.55], [0.092, 0.02], [0, 0.02]], 12),
  };
  const SEG = 8;
  const flaskGeo = mergeGeometries([
    new THREE.BoxGeometry(0.13, 0.52, 0.25).translate(0, 0.26, 0),
    new THREE.CylinderGeometry(0.045, 0.085, 0.1, SEG).scale(0.75, 1, 1).translate(0, 0.57, 0),
    new THREE.CylinderGeometry(0.042, 0.042, 0.16, SEG).translate(0, 0.7, 0)], false);
  const BT = {
    tall:  { w: 0.27, capY: 0.9, capH: 0.07, capR: 0.052, lab: [0.129, 0.14, 0.46],
      geo: lathe([[0, 0], [0.125, 0], [0.125, 0.58], [0.1, 0.68], [0.046, 0.76], [0.042, 0.92], [0, 0.93]], SEG) },
    squat: { w: 0.36, capY: 0.62, capH: 0.1, capR: 0.072, lab: [0.169, 0.08, 0.3],
      geo: lathe([[0, 0], [0.165, 0], [0.165, 0.36], [0.14, 0.45], [0.06, 0.52], [0.055, 0.63], [0, 0.64]], SEG) },
    wine:  { w: 0.27, capY: 0.81, capH: 0.17, capR: 0.047, lab: [0.129, 0.12, 0.4],
      geo: lathe([[0, 0], [0.125, 0], [0.125, 0.5], [0.1, 0.62], [0.055, 0.74], [0.042, 0.84], [0.042, 0.97]], SEG) },
    bulb:  { w: 0.39, capY: 0.68, capH: 0.08, capR: 0.055, lab: [0.19, 0.12, 0.24],
      geo: lathe([[0, 0], [0.1, 0], [0.17, 0.08], [0.185, 0.18], [0.16, 0.3], [0.07, 0.4], [0.042, 0.5], [0.04, 0.7]], SEG) },
    flask: { w: 0.3, capY: 0.76, capH: 0.07, capR: 0.05, lab: [0, 0.14, 0.42], flat: true, geo: flaskGeo },
  };
  const LABELS = [COL.cream, COL.cream, COL.paper, COL.plastic, COL.red, COL.gold, COL.navy, COL.green];
  const CAPS = [COL.plastic, COL.plastic, COL.gold, COL.red, COL.cream, COL.wood];
  const rb = C.rng(7771);
  const pickB = arr => arr[Math.min(arr.length - 1, Math.floor(rb() * arr.length))];
  function bottle(k, type, mat, x, y, z, rot = 0, lab = true) {
    const T = BT[type];
    k.put(mat, T.geo.clone().rotateY(rot), x, y, z);
    if (lab) {
      const [r, a, b] = T.lab;
      const lg = T.flat ? new THREE.BoxGeometry(0.008, b - a, 0.19).translate(0.067, (a + b) / 2, 0)
        : new THREE.CylinderGeometry(r, r, b - a, 5, 1, true, PI / 2 - 1.1, 2.2).translate(0, (a + b) / 2, 0);
      k.put(MV, lg.rotateY(rot), x, y, z, pickB(LABELS));
    }
    k.put(MV, new THREE.CylinderGeometry(T.capR, T.capR, T.capH, 6).translate(0, T.capY + T.capH / 2, 0), x, y, z, pickB(CAPS));
  }
  const pickType = () => { const r = rb(); return r < 0.34 ? 'tall' : r < 0.52 ? 'wine' : r < 0.72 ? 'squat' : r < 0.86 ? 'flask' : 'bulb'; };
  const pickGlass = () => { const r = rb(); return r < 0.4 ? M.bottleAmber : r < 0.67 ? M.bottleClear : r < 0.87 ? M.bottleGreen : M.bottleBlue; };

  // ================================================================== 1. FRONT BAR
  const DIE0 = by0 + 0.15, DIE1 = by1 - 0.15;       // die is inset 0.15' from each end of the top
  const FLX = dx1 - 0.06;                           // flute centre plane (crests land on x = 6.0)
  const RAILX = dx1 + 0.45, RAILZ = F.railH, RAILR = 1 / 12;
  const RY0 = by0 + 0.5, RY1 = by1 - 0.5;
  const nFl = Math.round((DIE1 - DIE0) / 0.125), flP = (DIE1 - DIE0) / nFl;
  const UX0 = dx0 + 0.04, UX1 = dx0 + 0.655;        // under-bar run (bartender side), top at 30"
  const UZ = 2.5;

  function basin(k, x0, y0, x1, y1, z0, z1, t = 0.03) {
    k.box(S, x0, y0, x0 + t, y1, z0, z1); k.box(S, x1 - t, y0, x1, y1, z0, z1);
    k.box(S, x0 + t, y0, x1 - t, y0 + t, z0, z1); k.box(S, x0 + t, y1 - t, x1 - t, y1, z0, z1);
    k.box(S, x0 + t, y0 + t, x1 - t, y1 - t, z0, z0 + t);
  }
  function legs(k, x0, y0, x1, y1, z) {
    for (const x of [x0, x1]) for (const y of [y0, y1]) { k.cyl(S, x, y, 0.04, z, 0.035, 8); k.cyl(S, x, y, 0, 0.04, 0.055, 8); }
  }
  function faucet(k, x, y, z) {
    k.cyl(S, x, y, z, z + 0.2, 0.028, 8);
    k.put(S, new THREE.TorusGeometry(0.12, 0.02, 6, 10, PI), x - 0.12, y, z + 0.2);
    k.cyl(S, x - 0.24, y, z + 0.13, z + 0.2, 0.02, 8);
    k.rodY(S, x, z + 0.07, y - 0.13, y + 0.13, 0.014, 6);
  }
  const re = C.rng(303);
  const EQUIP = {
    handSink(k, y0, y1) {
      basin(k, UX0 + 0.16, y0, UX1, y1, 1.95, UZ + 0.03);
      legs(k, UX0 + 0.2, y0 + 0.06, UX0 + 0.2, y1 - 0.06, 1.95);
      faucet(k, UX1 - 0.04, (y0 + y1) / 2, UZ + 0.03);
      k.box(MV, UX1 - 0.12, y1 - 0.3, UX1, y1 - 0.14, UZ + 0.2, UZ + 0.55, COL.liner);        // soap dispenser
      k.box(MV, UX1 - 0.1, y1 - 0.27, UX1 - 0.04, y1 - 0.17, UZ + 0.12, UZ + 0.2, COL.plastic);
    },
    station(k, y0, y1) {                                   // ice well + speed rail
      const wx0 = UX0 + 0.25;
      basin(k, wx0, y0, UX1, y1, 1.45, UZ + 0.03, 0.04);
      legs(k, wx0 + 0.05, y0 + 0.07, UX1 - 0.05, y1 - 0.07, 1.45);
      k.box(ICE, wx0 + 0.04, y0 + 0.04, UX1 - 0.04, y1 - 0.04, 1.5, UZ - 0.12);
      for (let i = 0; i < 46; i++) {                       // loose cubes on top
        const s = 0.05 + re() * 0.04;
        const g = new THREE.BoxGeometry(s, s, s).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(re() * 3, re() * 3, re() * 3)));
        k.put(ICE, g, wx0 + 0.08 + re() * (UX1 - wx0 - 0.16), y0 + 0.1 + re() * (y1 - y0 - 0.2), UZ - 0.12 + re() * 0.03);
      }
      k.strut(S, [wx0 + 0.16, y0 + 0.5, UZ - 0.1], [wx0 + 0.08, y0 + 0.2, UZ + 0.14], 0.03, 6, 0.016);   // scoop handle
      // speed rail hung on the aisle face of the well
      const sx0 = UX0 - 0.01, sx1 = wx0 - 0.005, sy0 = y0 + 0.1, sy1 = y1 - 0.1, sz = 1.58;
      k.box(S, sx0, sy0, sx0 + 0.015, sy1, sz, sz + 0.4); k.box(S, sx1 - 0.015, sy0, sx1, sy1, sz, sz + 0.5);
      k.box(S, sx0, sy0, sx1, sy1, sz, sz + 0.015);
      k.box(S, sx0, sy0, sx1, sy0 + 0.015, sz, sz + 0.4); k.box(S, sx0, sy1 - 0.015, sx1, sy1, sz, sz + 0.4);
      const n = Math.floor((sy1 - sy0 - 0.06) / 0.285), bx = (sx0 + sx1) / 2;
      for (let i = 0; i < n; i++) {
        const y = sy0 + 0.03 + (i + 0.5) * (sy1 - sy0 - 0.06) / n;
        bottle(k, i % 4 === 3 ? 'wine' : 'tall', i % 3 === 0 ? M.bottleClear : M.bottleAmber, bx, y, sz + 0.015, PI + (re() - 0.5), true);
        k.cyl(MV, bx, y, sz + 0.99, sz + 1.1, 0.012, 5, 0.007, COL.steel);                   // pour spout
      }
    },
    drain(k, y0, y1, withMat) {
      k.box(S, UX0, y0, UX1, y1, UZ - 0.06, UZ);
      k.box(S, UX0, y0, UX0 + 0.02, y1, UZ, UZ + 0.05);
      for (let i = 0; i < 6; i++) { const y = y0 + 0.12 + i * (y1 - y0 - 0.24) / 5; k.box(S, UX0 + 0.05, y - 0.012, UX1 - 0.03, y + 0.012, UZ, UZ + 0.012); }
      legs(k, UX0 + 0.06, y0 + 0.06, UX1 - 0.06, y1 - 0.06, UZ - 0.06);
      k.box(S, UX0 + 0.03, y0 + 0.03, UX1 - 0.03, y1 - 0.03, 0.85, 0.88);
      if (withMat) {
        k.box(MV, UX0 + 0.06, y0 + 0.1, UX1 - 0.05, y1 - 0.1, UZ + 0.012, UZ + 0.035, COL.rubber);
        k.put(S, G.tin().rotateX(PI), UX0 + 0.3, y0 + 0.4, UZ + 0.585); k.put(S, G.tin().rotateX(PI), UX0 + 0.34, y0 + 0.78, UZ + 0.585);
      } else {
        k.box(MV, UX0 + 0.05, y0 + 0.08, UX1 - 0.05, y1 - 0.08, 0.88, 1.2, COL.crate);       // glass crate on the undershelf
        k.box(MV, UX0 + 0.07, y0 + 0.1, UX1 - 0.07, y1 - 0.1, 1.2, 1.205, COL.plastic);
      }
    },
    sink3(k, y0, y1) {
      const n = 3, w = (y1 - y0) / n;
      for (let i = 0; i < n; i++) basin(k, UX0 + 0.04, y0 + i * w, UX1, y0 + (i + 1) * w, 1.55, UZ + 0.03);
      k.box(S, UX0, y0, UX0 + 0.04, y1, UZ - 0.05, UZ + 0.05);                               // rolled front rim
      legs(k, UX0 + 0.08, y0 + 0.07, UX1 - 0.06, y1 - 0.07, 1.55);
      k.rodY(S, UX0 + 0.08, 0.5, y0 + 0.07, y1 - 0.07, 0.02, 6); k.rodY(S, UX1 - 0.06, 0.5, y0 + 0.07, y1 - 0.07, 0.02, 6);
      faucet(k, UX1 - 0.04, y0 + w, UZ + 0.03); faucet(k, UX1 - 0.04, y0 + 2 * w, UZ + 0.03);
      for (let i = 0; i < n; i++) k.cyl(S, (UX0 + UX1) / 2, y0 + (i + 0.5) * w, 0.6, 1.55, 0.04, 6);   // wastes
      k.rodY(S, (UX0 + UX1) / 2, 0.6, y0 + 0.5 * w, y0 + 2.5 * w, 0.04, 6);
    },
    draft(k, y0, y1) {                                     // direct-draw keg cooler under the tower
      k.box(S, UX0 + 0.02, y0, UX1, y1, 0.3, UZ);
      k.box(S, UX0, y0 - 0.01, UX1, y1 + 0.01, UZ, UZ + 0.04);
      legs(k, UX0 + 0.1, y0 + 0.1, UX1 - 0.08, y1 - 0.1, 0.3);
      const ym = (y0 + y1) / 2;
      for (const [a, b, hy] of [[y0 + 0.06, ym - 0.03, ym - 0.13], [ym + 0.03, y1 - 0.06, ym + 0.13]]) {
        k.box(S, UX0 + 0.005, a, UX0 + 0.02, b, 0.62, UZ - 0.08);
        k.box(MV, UX0 - 0.02, hy - 0.025, UX0 + 0.005, hy + 0.025, 1.5, 2.05, COL.plastic);
      }
      k.box(MV, UX0 + 0.012, y0 + 0.06, UX0 + 0.02, y1 - 0.06, 0.36, 0.56, COL.plastic);     // compressor grille
    },
    ledge(k, y0, y1) {                                     // work ledge + glass crates
      k.box(S, UX0, y0, UX1, y1, UZ - 0.06, UZ);
      legs(k, UX0 + 0.06, y0 + 0.06, UX1 - 0.06, y1 - 0.06, UZ - 0.06);
      for (const z of [0.55, 1.45]) {
        k.box(S, UX0 + 0.03, y0 + 0.03, UX1 - 0.03, y1 - 0.03, z, z + 0.03);
        const n = 2, w = (y1 - y0 - 0.2) / n;
        for (let i = 0; i < n; i++) {
          k.box(MV, UX0 + 0.06, y0 + 0.1 + i * w + 0.03, UX1 - 0.06, y0 + 0.1 + (i + 1) * w - 0.03, z + 0.03, z + 0.4, COL.crate);
          k.box(MV, UX0 + 0.08, y0 + 0.1 + i * w + 0.05, UX1 - 0.08, y0 + 0.1 + (i + 1) * w - 0.05, z + 0.4, z + 0.405, COL.plastic);
        }
      }
      k.box(MV, UX0 + 0.05, y0 + 0.15, UX1 - 0.05, y1 - 0.5, UZ, UZ + 0.03, COL.rubber);
      k.put(S, G.tin().rotateX(PI), UX0 + 0.3, y0 + 0.5, UZ + 0.58); k.put(S, G.tin().rotateX(PI), UX0 + 0.33, y0 + 0.9, UZ + 0.58);
      k.put(S, G.tin(), UX0 + 0.3, y0 + 1.35, UZ + 0.03);
    },
  };
  const o = by0;
  const RUN = [['handSink', o + 0.25, o + 1.45], ['station', o + 1.58, o + 4.38], ['drain', o + 4.48, o + 5.73, true],
    ['sink3', o + 5.78, o + 9.98], ['drain', o + 10.03, o + 11.28, false], ['station', o + 11.38, o + 14.18],
    ['draft', o + 14.28, o + 17.23], ['ledge', o + 17.33, o + 19.78]];
  const TAPY = (RUN[6][1] + RUN[6][2]) / 2;         // tower sits over the keg cooler

  const NSEC = 4, secLen = (by1 - by0) / NSEC;
  const hookYs = B.stools.map(s => Math.min(s.y + 0.62, by1 - 0.4));
  const bracketYs = Array.from({ length: 6 }, (_, i) => RY0 + 0.3 + i * (RY1 - RY0 - 0.6) / 5);
  for (let i = 0; i < NSEC; i++) {
    const ya = by0 + i * secLen, yb = ya + secLen, y0 = Math.max(ya, DIE0), y1 = Math.min(yb, DIE1);
    const inSec = y => y >= ya && y < yb;
    const k = kit('frontBar' + (i + 1), 'fixture', 'rise', (dx0 + dx1) / 2 + 0.5, (ya + yb) / 2);
    // die wall: cast cement, poured in four lifts with a shadow reveal between them
    const g0 = i === 0 ? y0 : y0 + 0.012, g1 = i === NSEC - 1 ? y1 : y1 - 0.012;
    k.box(CD, dx0 + 0.7, y0, FLX, y1, 0.36, TOPU - 0.05);              // core (shows in the reveals)
    k.box(CM, FLX, g0, dx1, g1, 0.55, 3.02);                           // cast face panel
    k.box(CD, dx0 + 0.72, y0, dx1 - 0.1, y1, 0, 0.36);                 // recessed toe-kick
    k.box(CM, dx0 + 0.7, y0, dx1, y1, 0.36, 0.52);                     // base course
    k.box(BR, dx0 + 0.7, y0, dx1 + 0.004, y1, 0.52, 0.55);             // brass inlay
    k.box(BR, dx0 + 0.7, y0, dx1 + 0.004, y1, 3.02, 3.05);
    k.box(CM, dx0 + 0.7, y0, dx1, y1, 3.05, TOPU - 0.06);              // apron under the top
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
    // stainless under-bar run
    const s0 = Math.max(ya, by0 + 0.2), s1 = Math.min(yb, by1 - 0.2);
    k.box(S, UX1, s0, UX1 + 0.035, s1, 2.3, 3.0);                      // backsplash
    for (const [type, a, b, opt] of RUN) if (inSec((a + b) / 2)) EQUIP[type](k, a, b, opt);
    k.done([CM, CD, BR, S]);
  }

  // cast cement top (one piece, 20' long)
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

  // ================================================================== 2. ON THE BAR TOP
  // draft tower
  {
    const k = kit('taps', 'fixture', 'pop', dx0 + 0.45, TAPY, TOPZ);
    const tx = dx0 + 0.52, bz = TOPZ + 1.0, half = 0.98;
    for (const y of [TAPY - 0.72, TAPY + 0.72]) {
      k.lathe(BR, [[0, 0], [0.15, 0], [0.15, 0.03], [0.1, 0.06], [0.085, 0.1], [0.085, 0.95], [0, 0.95]], tx, y, TOPZ, 14);
    }
    k.rodY(BR, tx, bz, TAPY - half, TAPY + half, 0.1, 14);
    k.sph(BR, tx, TAPY - half, bz, 0.1, undefined, 12, 8); k.sph(BR, tx, TAPY + half, bz, 0.1, undefined, 12, 8);
    const hc = [COL.plastic, COL.cream, COL.red, COL.green, COL.wood, COL.navy];
    for (let i = 0; i < 6; i++) {
      const y = TAPY - 0.75 + i * 0.3, fxp = tx - 0.26;
      k.rodX(BR, y, bz, fxp, tx, 0.032, 8);
      k.cyl(BR, fxp, y, bz - 0.17, bz + 0.07, 0.036, 8);
      k.cyl(BR, fxp - 0.02, y, bz - 0.3, bz - 0.17, 0.02, 8, 0.03);
      k.cyl(BR, fxp, y, bz + 0.07, bz + 0.13, 0.024, 8);
      const h = 0.5 + (i % 3) * 0.05;
      k.put(MV, lathe([[0, 0], [0.022, 0], [0.026, 0.06], [0.045, h - 0.1], [0.04, h], [0, h + 0.02]], 8).rotateZ(0.14), fxp, y, bz + 0.13, hc[i]);
      if (i % 2 === 0) k.put(BR, new THREE.CylinderGeometry(0.047, 0.045, 0.035, 8).translate(0, h - 0.16, 0).rotateZ(0.14), fxp, y, bz + 0.13);
    }
    k.box(S, dx0 + 0.05, TAPY - 0.95, dx0 + 0.42, TAPY + 0.95, TOPZ, TOPZ + 0.05);            // drip tray
    k.box(MV, dx0 + 0.07, TAPY - 0.93, dx0 + 0.4, TAPY + 0.93, TOPZ + 0.05, TOPZ + 0.056, COL.grey);
    for (let i = 0; i < 12; i++) { const y = TAPY - 0.9 + i * (1.8 / 11); k.box(S, dx0 + 0.07, y - 0.012, dx0 + 0.4, y + 0.012, TOPZ + 0.056, TOPZ + 0.062); }
    k.done([BR]);
  }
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
  // cocktail station 1 (over ice well 1): service mat, tins, jiggers, garnish caddy, napkin + straw caddy
  {
    const y0 = RUN[1][1], cx = dx0 + 0.32;
    const k = kit('station1', 'decor', 'pop', cx, y0 + 1.4, TOPZ);
    k.box(MV, dx0 + 0.08, y0 + 0.95, dx0 + 0.58, y0 + 2.45, TOPZ, TOPZ + 0.03, COL.rubber);
    k.box(MV, dx0 + 0.1, y0 + 0.97, dx0 + 0.56, y0 + 2.43, TOPZ + 0.03, TOPZ + 0.034, COL.plastic);
    k.put(S, G.tin(), cx - 0.04, y0 + 1.25, TOPZ + 0.034); k.put(S, G.tin().rotateX(PI), cx + 0.06, y0 + 1.62, TOPZ + 0.584);
    for (const [x, y] of [[cx - 0.08, y0 + 2.0], [cx + 0.1, y0 + 2.2]]) {                     // jiggers
      k.cyl(S, x, y, TOPZ + 0.034, TOPZ + 0.16, 0.06, 10, 0.03); k.cyl(S, x, y, TOPZ + 0.16, TOPZ + 0.33, 0.03, 10, 0.075);
    }
    // garnish caddy
    k.box(MV, dx0 + 0.1, y0 + 0.05, dx0 + 0.56, y0 + 0.75, TOPZ, TOPZ + 0.2, COL.plastic);
    const gc = [COL.lemon, COL.lime, COL.cherry, COL.olive, COL.orange, COL.mint];
    for (let i = 0; i < 6; i++) {
      const x = dx0 + 0.13 + (i % 2) * 0.21, y = y0 + 0.08 + Math.floor(i / 2) * 0.22;
      k.box(MV, x, y, x + 0.19, y + 0.2, TOPZ + 0.2, TOPZ + 0.215, gc[i]);
    }
    // napkin + straw caddy
    const ny = y0 + 2.85, nx = dx0 + 0.75;
    k.box(MV, nx, ny, nx + 0.42, ny + 0.45, TOPZ, TOPZ + 0.22, COL.plastic);
    k.box(MV, nx + 0.03, ny + 0.03, nx + 0.39, ny + 0.25, TOPZ + 0.22, TOPZ + 0.3, COL.paper);
    for (let i = 0; i < 7; i++) k.strut(MV, [nx + 0.08 + (i % 4) * 0.08, ny + 0.36, TOPZ + 0.1], [nx + 0.06 + (i % 4) * 0.09, ny + 0.34 + (i % 3) * 0.03, TOPZ + 0.72], 0.012, 5, 0.012, i % 2 ? COL.plastic : COL.red);
    k.done(false);
  }
  // cocktail station 2 (over ice well 2)
  {
    const y0 = RUN[5][1], cx = dx0 + 0.32;
    const k = kit('station2', 'decor', 'pop', cx, y0 + 1.4, TOPZ);
    k.box(MV, dx0 + 0.08, y0 + 0.75, dx0 + 0.58, y0 + 2.25, TOPZ, TOPZ + 0.03, COL.rubber);
    k.box(MV, dx0 + 0.1, y0 + 0.77, dx0 + 0.56, y0 + 2.23, TOPZ + 0.03, TOPZ + 0.034, COL.plastic);
    k.put(M.glass, G.mixing.clone(), cx, y0 + 1.1, TOPZ + 0.034);
    k.strut(S, [cx + 0.05, y0 + 1.12, TOPZ + 0.08], [cx - 0.1, y0 + 1.02, TOPZ + 0.98], 0.008, 5);   // bar spoon
    k.put(S, G.tin(), cx + 0.02, y0 + 1.55, TOPZ + 0.034);
    k.cyl(S, cx - 0.05, y0 + 1.95, TOPZ + 0.034, TOPZ + 0.16, 0.06, 10, 0.03); k.cyl(S, cx - 0.05, y0 + 1.95, TOPZ + 0.16, TOPZ + 0.33, 0.03, 10, 0.075);
    for (let i = 0; i < 3; i++) {                                                             // bitters
      const x = dx0 + 0.2 + i * 0.13, y = y0 + 0.3 + (i % 2) * 0.1;
      k.lathe(MV, [[0, 0], [0.05, 0], [0.05, 0.22], [0.02, 0.3], [0.02, 0.38], [0, 0.38]], x, y, TOPZ, 8, COL.bitters);
      k.cyl(MV, x, y, TOPZ + 0.04, TOPZ + 0.2, 0.053, 8, 0.053, COL.paper, true); k.cyl(MV, x, y, TOPZ + 0.38, TOPZ + 0.43, 0.024, 6, 0.024, [COL.lemon, COL.orange, COL.red][i]);
    }
    const ny = y0 + 2.55, nx = dx0 + 0.72;
    k.box(MV, nx, ny, nx + 0.42, ny + 0.45, TOPZ, TOPZ + 0.22, COL.plastic);
    k.box(MV, nx + 0.03, ny + 0.03, nx + 0.39, ny + 0.25, TOPZ + 0.22, TOPZ + 0.31, COL.paper);
    for (let i = 0; i < 6; i++) k.strut(MV, [nx + 0.08 + (i % 4) * 0.08, ny + 0.36, TOPZ + 0.1], [nx + 0.07 + (i % 4) * 0.09, ny + 0.33 + (i % 3) * 0.03, TOPZ + 0.72], 0.012, 5, 0.012, i % 2 ? COL.plastic : COL.cream);
    k.done(false);
  }
  // table lamps + votives (emissive only)
  const st = B.stools.map(s => s.y);
  const lampSpots = [[(st[1] + st[2]) / 2, [(st[0] + st[1]) / 2 + 0.1, (st[2] + st[3]) / 2 - 0.2]], [(st[6] + st[7]) / 2, [(st[4] + st[5]) / 2, (st[5] + st[6]) / 2 + 0.1]]];
  lampSpots.forEach(([ly, vs], i) => {
    const lx = dx1 + 0.18;
    const k = kit('lamp' + (i + 1), 'decor', 'pop', lx, ly, TOPZ);
    k.lathe(BR, [[0, 0], [0.14, 0], [0.14, 0.02], [0.04, 0.06], [0.022, 0.1], [0.02, 0.5], [0, 0.5]], lx, ly, TOPZ, 14);
    k.lathe(lampGlow, [[0, 0.43], [0.21, 0.42], [0.2, 0.52], [0.15, 0.6], [0.07, 0.65], [0, 0.66]], lx, ly, TOPZ, 16);
    k.cyl(BR, lx, ly, TOPZ + 0.405, TOPZ + 0.425, 0.215, 16); k.sph(BR, lx, ly, TOPZ + 0.675, 0.024, undefined, 8, 6);
    for (const vy of vs) {
      const vx = dx1 + 0.42;
      k.lathe(BR, [[0, 0], [0.07, 0], [0.085, 0.12], [0.075, 0.12], [0.062, 0.02], [0, 0.02]], vx, vy, TOPZ, 10);
      k.cyl(lampGlow, vx, vy, TOPZ + 0.02, TOPZ + 0.075, 0.06, 10); k.sph(lampGlow, vx, vy, TOPZ + 0.1, 0.02, undefined, 6, 5);
    }
    k.done(false);
  });
  // drinks left on the bar (kept out of the director's clear rect)
  {
    const KEEP = [5.6, 19.7, 6.95, 21.0];
    const clear = (x, y) => !(x > KEEP[0] - 0.2 && x < KEEP[2] + 0.2 && y > KEEP[1] - 0.2 && y < KEEP[3] + 0.2);
    const k = kit('drinks', 'decor', 'pop', dx1 + 0.4, (by0 + by1) / 2, TOPZ);
    const spots = [['rocks', 6.42, st[1] - 0.25, COL.whiskey], ['coupe', 6.4, st[2] + 0.22, COL.rose], ['rocks', 6.46, st[3] - 0.3, COL.whiskey],
      ['coupe', 6.4, st[4] + 0.25, COL.citrine], ['rocks', 6.42, st[5] - 0.22, COL.whiskey], ['coupe', 6.38, st[6] + 0.2, COL.rose],
      ['rocks', 6.52, st[6] - 0.35, COL.whiskey], ['rocks', 6.4, st[7] + 0.2, COL.whiskey]];
    const rocks = [], coupes = [];
    for (const [t, x, y, c] of spots) {
      if (!clear(x, y)) continue;
      k.cyl(MV, x, y, TOPZ, TOPZ + 0.012, 0.15, 14, 0.15, COL.coaster);
      if (t === 'rocks') {
        rocks.push(k.m4(x, y, TOPZ + 0.01)); k.cyl(MV, x, y, TOPZ + 0.06, TOPZ + 0.19, 0.1, 10, 0.108, c);
        k.put(MV, new THREE.BoxGeometry(0.11, 0.11, 0.11).rotateY(0.6), x, y, TOPZ + 0.17, 0xdfe8ec);
      } else {
        coupes.push(k.m4(x, y, TOPZ + 0.01)); k.cyl(MV, x, y, TOPZ + 0.365, TOPZ + 0.44, 0.085, 12, 0.142, c);
        k.cyl(MV, x, y, TOPZ + 0.44, TOPZ + 0.442, 0.142, 12, 0.142, c);
      }
    }
    k.inst(M.glass, G.rocks, rocks); k.inst(M.glass, G.coupe, coupes);
    k.done(false);
  }

  // ================================================================== 3. BACK BAR
  const CH = K.counterH, SHT = K.shelfTop, [kx0, , kx1] = K.rect;
  const ST = [CH + 1.32, CH + 2.56, CH + 3.8];      // shelf top surfaces
  const HZ = SHT - 0.45;                            // underside of the header
  const MX = kx0 + 0.14;                            // mirror face
  const SHX = kx0 + 1.0;                            // shelf front edge
  const CAB = kx1 - 0.12;                           // cabinet face
  const COOLERS = [0, 2, 3];                        // which 5' bays hold a 2-door glass cooler
  const GLASS_SLOTS = [[1, 1, 0, 'rocks'], [3, 2, 1, 'coupe']];   // [bay, tier, sub-bay] shelves that hold glassware
  const beerGeo = lathe([[0, 0], [0.1, 0], [0.1, 0.36], [0.045, 0.56], [0.04, 0.69], [0, 0.7]], 6);
  const CANS = [0xb8bcc0, 0x8f1f1a, 0x1c2b4a, 0xd9b23a, 0x1f4a2e, 0xe6e2d8, 0x2a2a2c, 0xc9601f];
  const rc = C.rng(9090);

  function fillRow(k, x, z, s0, s1, gapP) {
    let y = s0 + 0.03, run = 0, type, mat;
    for (let guard = 0; guard < 40; guard++) {
      if (run <= 0) { type = pickType(); mat = pickGlass(); run = 1 + Math.floor(rb() * 3); }
      const T = BT[type];
      if (y + T.w > s1) { if (type === 'tall' || y + 0.27 > s1) break; type = 'tall'; continue; }
      if (rb() < gapP) { y += T.w * 0.85; run = 0; continue; }
      bottle(k, type, mat, x + (rb() - 0.5) * 0.05, y + T.w / 2, z, (rb() - 0.5) * 0.7);
      y += T.w + 0.015 + rb() * 0.04; run--;
    }
  }

  let cooler = 0;
  for (let i = 0; i < 4; i++) {
    const ya = by0 + i * secLen, yb = ya + secLen, ym = (ya + yb) / 2;
    const k = kit('backBar' + (i + 1), 'fixture', 'rise', (kx0 + kx1) / 2, ym);
    const hasCooler = COOLERS.includes(i), c0 = ya + 0.22, c1 = yb - 0.22;
    // base cabinet
    k.box(M.barTop, kx0, ya, CAB - 0.14, yb, 0, 0.33);
    k.box(M.ledWarm, CAB - 0.14, ya + 0.2, CAB - 0.115, yb - 0.2, 0.285, 0.31);
    k.box(W, kx0, ya + (i === 0 ? 0.022 : 0), CAB, c0, 0.33, CH - 0.13); k.box(W, kx0, c1, CAB, yb - (i === 3 ? 0.022 : 0), 0.33, CH - 0.13);
    k.box(W, kx0, c0, CAB, c1, CH - 0.28, CH - 0.13);
    k.box(W, kx0, c0, MX, c1, 0.33, CH - 0.28);
    if (!hasCooler) {
      k.box(W, MX, c0, CAB - 0.04, c1, 0.33, CH - 0.28);
      const n = 3, gap = 0.03, cw = (c1 - c0 - gap * (n + 1)) / n;
      for (let c = 0; c < n; c++) {
        const y0 = c0 + gap + c * (cw + gap), y1 = y0 + cw, ymid = (y0 + y1) / 2;
        k.box(W, CAB - 0.04, y0, CAB, y1, 2.2, CH - 0.31);              // drawer front
        k.box(W, CAB - 0.04, y0, CAB, y1, 0.37, 2.17);                  // door
        k.box(W, CAB, y0 + 0.14, CAB + 0.012, y1 - 0.14, 0.52, 2.02);   // raised field
        k.rodY(BR, CAB + 0.06, 2.44, ymid - 0.28, ymid + 0.28, 0.018, 6);
        k.rodX(BR, ymid - 0.22, 2.44, CAB, CAB + 0.06, 0.012, 6); k.rodX(BR, ymid + 0.22, 2.44, CAB, CAB + 0.06, 0.012, 6);
        const hy = c === 1 ? y0 + 0.08 : (c === 0 ? y1 - 0.08 : y0 + 0.08);
        k.cyl(BR, CAB + 0.06, hy, 1.5, 2.05, 0.018, 6);
        k.rodX(BR, hy, 1.56, CAB, CAB + 0.06, 0.012, 6); k.rodX(BR, hy, 1.99, CAB, CAB + 0.06, 0.012, 6);
      }
    }
    // counter
    k.box(M.barTop, kx0 + 0.1, ya, kx1, yb, CH - 0.13, CH);
    k.box(M.barTop, MX, ya + 0.1, kx0 + 0.55, yb - 0.1, CH, CH + 0.18);      // cement riser for the back row
    // display: back panel, antiqued mirror, pilasters, shelves, header
    k.box(W, kx0, ya, MX - 0.02, yb, CH, HZ);
    k.box(MIRROR, MX - 0.02, ya + 0.1, MX, yb - 0.1, CH + 0.02, HZ);
    for (const [gab, a, b, fa, fb] of [[i === 0, ya, ya + 0.1, ya + 0.03, ya + 0.1], [i === 3, yb - 0.1, yb, yb - 0.1, yb - 0.03]]) {
      if (!gab) { k.box(W, kx0, a, kx0 + 1.08, b, CH, HZ); continue; }
      const gx = kx0 + 1.08, sw = 0.17, zm = (CH + HZ) / 2;                // exposed gable: stiles, rails, recessed fields
      k.box(W, kx0, a, kx0 + sw, b, CH, HZ); k.box(W, gx - sw, a, gx, b, CH, HZ);
      for (const [z0, z1] of [[CH, CH + 0.22], [zm - 0.09, zm + 0.09], [HZ - 0.2, HZ]]) k.box(W, kx0 + sw, a, gx - sw, b, z0, z1);
      k.box(W, kx0 + sw, fa, gx - sw, fb, CH + 0.22, HZ - 0.2);
      // matching panel on the end of the base cabinet
      const bx = CAB, ba = i === 0 ? ya - 0.0 : yb - 0.022, bb = i === 0 ? ya + 0.022 : yb;
      k.box(W, kx0 + 0.02, ba, kx0 + 0.02 + sw, bb, 0.36, CH - 0.15); k.box(W, bx - sw, ba, bx, bb, 0.36, CH - 0.15);
      k.box(W, kx0 + 0.02 + sw, ba, bx - sw, bb, 0.36, 0.58); k.box(W, kx0 + 0.02 + sw, ba, bx - sw, bb, CH - 0.35, CH - 0.15);
    }
    k.box(BR, kx0 + 1.08, ya, kx0 + 1.088, ya + 0.025, CH, HZ); k.box(BR, kx0 + 1.08, yb - 0.025, kx0 + 1.088, yb, CH, HZ);
    k.box(BR, kx0 + 0.95, ym - 0.02, kx0 + 0.99, ym + 0.02, CH, HZ);        // slim brass mid-bay upright
    for (const z of ST) {
      k.box(W, MX, ya + 0.1, SHX - 0.02, yb - 0.1, z - 0.08, z);
      k.box(BR, SHX - 0.02, ya + 0.1, SHX, yb - 0.1, z - 0.09, z + 0.012);
      k.box(M.ledWarm, kx0 + 0.84, ya + 0.14, kx0 + 0.9, yb - 0.14, z - 0.105, z - 0.08);
      k.box(M.barTop, MX, ya + 0.1, kx0 + 0.55, yb - 0.1, z, z + 0.1);
    }
    k.box(W, kx0, ya, kx0 + 1.16, yb, HZ, SHT - 0.14);
    k.box(M.ledWarm, kx0 + 0.98, ya + 0.14, kx0 + 1.04, yb - 0.14, HZ - 0.025, HZ);
    k.box(BR, kx0 + 1.16, ya, kx0 + 1.168, yb, HZ + 0.06, HZ + 0.085);
    k.box(W, kx0, ya, kx0 + 1.24, yb, SHT - 0.14, SHT - 0.07); k.box(W, kx0, ya, kx0 + 1.32, yb, SHT - 0.07, SHT);
    k.done([W, M.barTop]);

    // ---- glass-door back-bar cooler
    if (hasCooler) {
      cooler++;
      const kc = kit('cooler' + cooler, 'fixture', 'rise', (kx0 + kx1) / 2, ym);
      const BM = M.blackMetal, z0 = 0.33, z1 = CH - 0.28, fx = CAB - 0.02, t = 0.07;
      kc.box(BM, MX, c0, MX + 0.06, c1, z0, z1); kc.box(BM, MX, c0, fx, c0 + t, z0, z1); kc.box(BM, MX, c1 - t, fx, c1, z0, z1);
      kc.box(BM, MX, c0, fx, c1, z0, z0 + 0.14); kc.box(BM, MX, c0, fx, c1, z1 - 0.1, z1);
      kc.box(BM, fx - 0.08, ym - 0.05, fx, ym + 0.05, z0, z1);
      for (let g = 0; g < 9; g++) kc.box(MV, fx, c0 + 0.3 + g * (c1 - c0 - 0.6) / 8 - 0.12, fx + 0.006, c0 + 0.3 + g * (c1 - c0 - 0.6) / 8 + 0.12, z0 + 0.03, z0 + 0.1, COL.grey);
      kc.box(coolGlow, MX + 0.06, c0 + t, MX + 0.075, c1 - t, z0 + 0.14, z1 - 0.1);            // lit back wall
      kc.box(coolGlow, fx - 0.22, c0 + t, fx - 0.16, c1 - t, z1 - 0.125, z1 - 0.1);            // top LED
      kc.box(MV, MX + 0.06, c0 + t, fx - 0.08, c0 + t + 0.01, z0 + 0.14, z1 - 0.1, COL.liner);
      kc.box(MV, MX + 0.06, c1 - t - 0.01, fx - 0.08, c1 - t, z0 + 0.14, z1 - 0.1, COL.liner);
      kc.box(MV, MX + 0.075, c0 + t, fx - 0.08, c1 - t, z0 + 0.14, z0 + 0.15, COL.liner);
      const lv = [z0 + 0.15, z0 + 0.89, z0 + 1.62];
      for (const z of lv.slice(1)) kc.box(MV, MX + 0.075, c0 + t, fx - 0.1, c1 - t, z - 0.02, z, COL.grey);
      const doors = [[c0 + t, ym - 0.05], [ym + 0.05, c1 - t]];
      doors.forEach(([a, b], d) => {
        const dz0 = z0 + 0.14, dz1 = z1 - 0.1, fw = 0.085;
        kc.box(BM, fx - 0.02, a, fx + 0.035, a + fw, dz0, dz1); kc.box(BM, fx - 0.02, b - fw, fx + 0.035, b, dz0, dz1);
        kc.box(BM, fx - 0.02, a + fw, fx + 0.035, b - fw, dz0, dz0 + fw); kc.box(BM, fx - 0.02, a + fw, fx + 0.035, b - fw, dz1 - fw, dz1);
        kc.box(M.glassTint, fx, a + fw, fx + 0.015, b - fw, dz0 + fw, dz1 - fw);
        const hy = d === 0 ? b - fw / 2 : a + fw / 2;
        kc.box(MV, fx + 0.035, hy - 0.02, fx + 0.085, hy + 0.02, 1.25, 1.95, COL.steel);
        // stock
        lv.forEach((z, li) => {
          const kind = li === 2 ? (rc() < 0.6 ? 'can' : 'stubby') : (rc() < 0.3 ? 'can' : rc() < 0.55 ? 'green' : 'amber');
          const pitch = 0.225, n = Math.floor((b - a - 0.1) / pitch);
          for (let row = 0; row < 2; row++) for (let j = 0; j < n; j++) {
            if (row === 1 && j % 2) continue;
            if (rc() < 0.06) continue;
            const x = fx - 0.24 - row * 0.27, y = a + 0.05 + (j + 0.5) * (b - a - 0.1) / n;
            if (kind === 'can') {
              const col = CANS[(li * 3 + d * 2 + cooler + Math.floor(j / 3)) % CANS.length];
              kc.cyl(MV, x, y, z, z + 0.4, 0.1, 7, 0.1, col);
              if (li < 2 && rc() < 0.8) kc.cyl(MV, x, y, z + 0.4, z + 0.8, 0.1, 7, 0.1, col);
            } else {
              const g = beerGeo.clone(); if (kind === 'stubby') g.scale(1.05, 0.84, 1.05);
              kc.put(MV, g, x, y, z, kind === 'green' ? 0x143a1e : 0x5a2c0a);
            }
          }
        });
      });
      kc.done(false);
    }

    // ---- bottles on the display (merged per glass colour per bay)
    const kb = kit('bottles' + (i + 1), 'decor', 'pop', kx0 + 0.6, ym, CH);
    const rocks = [], coupes = [];
    for (let t = 0; t < 4; t++) {
      const z = t === 0 ? CH : ST[t - 1], rh = t === 0 ? 0.18 : 0.1;
      for (let sb = 0; sb < 2; sb++) {
        const s0 = sb === 0 ? ya + 0.12 : ym + 0.04, s1 = sb === 0 ? ym - 0.04 : yb - 0.12;
        const slot = GLASS_SLOTS.find(g => g[0] === i && g[1] === t && g[2] === sb);
        if (slot) {
          const n = Math.floor((s1 - s0 - 0.1) / 0.31);
          for (let row = 0; row < 2; row++) for (let j = 0; j < n; j++) {
            const x = row ? kx0 + 0.36 : kx0 + 0.76, y = s0 + 0.05 + (j + 0.5) * (s1 - s0 - 0.1) / n, zz = z + (row ? rh : 0);
            if (slot[3] === 'rocks' || row === 1) { const hgt = 2 + ((j + row) % 2); for (let h = 0; h < hgt; h++) rocks.push(kb.m4(x, y, zz + h * 0.14)); }
            else coupes.push(kb.m4(x, y, zz));
          }
          continue;
        }
        fillRow(kb, kx0 + 0.35, z + rh, s0, s1, 0.24);
        fillRow(kb, kx0 + 0.76, z, s0, s1, 0.05);
      }
    }
    kb.inst(M.glass, G.rocks, rocks); kb.inst(M.glass, G.coupe, coupes);
    kb.done(false);
  }

  // ---- back-counter props
  const PX = kx0 + 1.45;                             // working strip of the back counter
  {                                                  // prep: cutting board, knife, citrus bowl
    const y = by0 + 7.3, k = kit('prepBoard', 'decor', 'pop', PX, y, CH);
    k.box(MV, PX - 0.35, y - 0.6, PX + 0.35, y + 0.5, CH, CH + 0.07, COL.wood);
    k.box(MV, PX + 0.05, y - 0.45, PX + 0.13, y + 0.05, CH + 0.07, CH + 0.078, COL.steel);
    k.box(MV, PX + 0.06, y + 0.05, PX + 0.12, y + 0.38, CH + 0.07, CH + 0.11, COL.plastic);
    for (const [dx, dy, c] of [[-0.18, -0.3, COL.lemon], [-0.14, 0.0, COL.lemon], [-0.2, 0.28, COL.lime]])
      k.put(MV, new THREE.SphereGeometry(0.1, 10, 5, 0, PI * 2, 0, PI / 2).scale(1, 0.85, 1.15), PX + dx, y + dy, CH + 0.07, c);
    const by = y + 1.45;
    k.lathe(MV, [[0, 0], [0.2, 0], [0.22, 0.03], [0.4, 0.22], [0.42, 0.25], [0.39, 0.25], [0.22, 0.07], [0, 0.06]], PX, by, CH, 16, COL.cream);
    const fr = C.rng(55), fc = [COL.lemon, COL.lemon, COL.lime, COL.orange, COL.lime, COL.orange, COL.lemon];
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4, r = j < 6 ? 0.2 : 0.06, zz = j < 6 ? 0.19 : 0.33;
      k.put(MV, new THREE.SphereGeometry(0.105 + fr() * 0.02, 8, 6).scale(1.12, 0.95, 1), PX + Math.cos(a) * r, by + Math.sin(a) * r, CH + zz, fc[j % fc.length]);
    }
    k.done(false);
  }
  {                                                  // mixing: glasses, bitters, tools, ice bucket
    const y = by0 + 12.3, k = kit('mixingKit', 'decor', 'pop', PX, y, CH);
    k.put(M.glass, G.mixing.clone(), PX - 0.1, y - 0.5, CH); k.put(M.glass, G.mixing.clone(), PX + 0.15, y - 0.15, CH);
    k.strut(S, [PX - 0.07, y - 0.48, CH + 0.06], [PX - 0.2, y - 0.6, CH + 0.95], 0.008, 5);
    k.put(S, G.tin(), PX - 0.12, y + 0.3, CH);
    for (let j = 0; j < 4; j++) k.strut(S, [PX - 0.12 + (j - 1.5) * 0.02, y + 0.3, CH + 0.05], [PX - 0.12 + (j - 1.5) * 0.07, y + 0.3 + (j % 2 ? 0.06 : -0.05), CH + 0.85], 0.008, 5);
    for (let j = 0; j < 4; j++) {
      const x = PX + 0.22, yy = y + 0.2 + j * 0.14;
      k.lathe(MV, [[0, 0], [0.05, 0], [0.05, 0.22], [0.02, 0.3], [0.02, 0.38], [0, 0.38]], x, yy, CH, 8, COL.bitters);
      k.cyl(MV, x, yy, CH + 0.04, CH + 0.2, 0.053, 8, 0.053, j % 2 ? COL.cream : COL.paper, true); k.cyl(MV, x, yy, CH + 0.38, CH + 0.43, 0.024, 6, 0.024, [COL.lemon, COL.orange, COL.red, COL.plastic][j]);
    }
    k.lathe(S, [[0, 0], [0.2, 0], [0.27, 0.5], [0.285, 0.52], [0.25, 0.5], [0.19, 0.03], [0, 0.03]], PX, y + 1.25, CH, 14);   // ice bucket
    k.box(MV, PX - 0.14, y + 1.11, PX + 0.14, y + 1.39, CH + 0.3, CH + 0.44, 0xdfe8ec);
    k.strut(S, [PX + 0.05, y + 1.3, CH + 0.4], [PX + 0.26, y + 1.42, CH + 0.72], 0.012, 5);
    k.done(false);
  }
  {                                                  // stacked rocks glasses on a mat
    const y = by0 + 2.4, k = kit('rocksStack', 'decor', 'pop', PX, y, CH), list = [];
    k.box(MV, PX - 0.38, y - 0.75, PX + 0.38, y + 0.75, CH, CH + 0.025, COL.rubber);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 5; b++) { const h = 2 + ((a + b) % 3 ? 1 : 0) + (b === 2 ? 1 : 0); for (let s = 0; s < h; s++) list.push(k.m4(PX - 0.17 + a * 0.33, y - 0.6 + b * 0.3, CH + 0.025 + s * 0.14)); }
    k.inst(M.glass, G.rocks, list); k.done(false);
  }
  {                                                  // coupes drying upside-down + a tip jar
    const y = by0 + 17.6, k = kit('coupeMat', 'decor', 'pop', PX, y, CH), list = [];
    k.box(MV, PX - 0.4, y - 0.8, PX + 0.4, y + 0.8, CH, CH + 0.025, COL.rubber);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) list.push(k.m4(PX - 0.19 + a * 0.38, y - 0.57 + b * 0.38, CH + 0.025 + 0.48, 0, true));
    k.inst(M.glass, G.coupe, list); k.done(false);
  }

  // ================================================================== 4. OVERHEAD GLASS RACKS
  {
    const RZ = 7.42, x0 = dx0 + 0.05, x1 = dx0 + 0.95, BM = M.blackMetal;
    [[by0 + 1.6, by0 + 8.6, G.wineHang, 0.62], [by0 + 11.5, by0 + 18.5, G.coupeHang, 0.5]].forEach(([y0, y1, geo], i) => {
      const k = kit('glassRack' + (i + 1), 'fixture', 'drop', (x0 + x1) / 2, (y0 + y1) / 2, L.CEIL);
      k.box(BM, x0, y0, x0 + 0.06, y1, RZ, RZ + 0.08); k.box(BM, x1 - 0.06, y0, x1, y1, RZ, RZ + 0.08);
      k.box(BM, x0 + 0.06, y0, x1 - 0.06, y0 + 0.06, RZ, RZ + 0.08); k.box(BM, x0 + 0.06, y1 - 0.06, x1 - 0.06, y1, RZ, RZ + 0.08);
      k.box(BM, x0 + 0.06, (y0 + y1) / 2 - 0.03, x1 - 0.06, (y0 + y1) / 2 + 0.03, RZ + 0.02, RZ + 0.08);
      for (const y of [y0 + 0.5, (y0 + y1) / 2, y1 - 0.5]) for (const x of [x0 + 0.03, x1 - 0.03]) {
        k.cyl(BM, x, y, RZ + 0.08, L.CEIL, 0.02, 6); k.cyl(BR, x, y, L.CEIL - 0.04, L.CEIL, 0.07, 10); k.cyl(BR, x, y, RZ + 0.08, RZ + 0.14, 0.035, 8);
      }
      const n = Math.floor((y1 - y0 - 0.3) / 0.31), list = [];
      for (let r = 0; r < n; r++) {
        const y = y0 + 0.15 + (r + 0.5) * (y1 - y0 - 0.3) / n;
        if (Math.abs(y - (y0 + y1) / 2) < 0.16) continue;
        k.box(BR, x0 + 0.06, y - 0.05, x1 - 0.06, y - 0.03, RZ - 0.02, RZ + 0.005); k.box(BR, x0 + 0.06, y + 0.03, x1 - 0.06, y + 0.05, RZ - 0.02, RZ + 0.005);
        for (let c = 0; c < 3; c++) if ((r * 7 + c * 3) % 11 !== 0) list.push(k.m4(x0 + 0.17 + c * 0.28, y, RZ + 0.018, 0, true));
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
