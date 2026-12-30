// SEATING — all customer furniture except the bar + stools: banquette run, cafe tables + chairs, two-tops,
// the front lounge (sofa, loveseat, armchair, coffee + side tables, rug), the statement plant and the high-top.
// Everything is modelled in FEET in a local frame (front = +Z, origin on the floor at the footprint centre),
// merged per material into a few meshes per unit, then scaled to meters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function build(ctx) {
  const { C, L, M } = ctx, FT = C.FT, PI = Math.PI;
  const root = new THREE.Group();

  // ------------------------------------------------------------------ local materials
  const PROPS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }); PROPS.name = 'seatingProps';
  const FLAME = M.glow(0xffb45e, 3.2); FLAME.name = 'candleFlame';
  const SHADE = new THREE.MeshStandardMaterial({ color: 0xd8c8a6, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffb060, emissiveIntensity: 0.45 }); SHADE.name = 'lampShade';
  const RUGBAND = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); RUGBAND.name = 'rugBorder';
  const FRAME = M.trim;                                   // satin black bentwood
  const NOCAST = new Set([M.glass, PROPS, FLAME, M.paper, M.bulb, SHADE, RUGBAND, M.rug]);
  const NORECV = new Set([M.glass, FLAME, M.bulb]);

  // ------------------------------------------------------------------ tiny geometry toolkit (feet)
  const T = (px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
  const mul = (...ms) => ms.reduce((a, b) => a.clone().multiply(b));
  const latheG = (pts, seg = 20, a0 = 0, a1 = PI * 2) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg, a0, a1);
  const UP = new THREE.Vector3(0, 1, 0);

  class Batch {
    constructor() { this.m = new Map(); }
    add(mat, geo, mtx, color = 0xffffff) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (mtx) g.applyMatrix4(mtx);
      if (mat.vertexColors) {
        const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      }
      if (!this.m.has(mat)) this.m.set(mat, []);
      this.m.get(mat).push(g); return this;
    }
    box(mat, w, h, d, cx = 0, y0 = 0, cz = 0, color, ry = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), T(cx, y0 + h / 2, cz, 0, ry, 0), color); }
    cyl(mat, r, h, cx = 0, y0 = 0, cz = 0, seg = 16, rTop = r, color, open = false) {
      return this.add(mat, new THREE.CylinderGeometry(rTop, r, h, seg, 1, open), T(cx, y0 + h / 2, cz), color);
    }
    rbox(mat, w, h, d, cx = 0, y0 = 0, cz = 0, rad = 0.1, rot = null, seg = 3) {
      const r = rot || [0, 0, 0];
      return this.add(mat, new RoundedBoxGeometry(w, h, d, seg, Math.min(rad, w / 2, h / 2, d / 2)), T(cx, y0 + h / 2, cz, r[0], r[1], r[2]));
    }
    lathe(mat, pts, seg = 20, mtx, color) { return this.add(mat, latheG(pts, seg), mtx, color); }
    rod(mat, ax, ay, az, bx, by, bz, r0, r1 = r0, seg = 8, color) {
      const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a), len = d.length();
      const m = new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1));
      return this.add(mat, new THREE.CylinderGeometry(r1, r0, len, seg), m, color);
    }
    tube(mat, pts, segs, r, radial = 6, mtx, color) {
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
      return this.add(mat, new THREE.TubeGeometry(curve, segs, r, radial, false), mtx, color);
    }
    ring(mat, R, r, cx, y, cz, radial = 6, tubular = 28, color) {
      return this.add(mat, new THREE.TorusGeometry(R, r, radial, tubular), T(cx, y, cz, PI / 2, 0, 0), color);
    }
    geos() {
      const out = [];
      for (const [mat, list] of this.m) { const g = list.length > 1 ? mergeGeometries(list, false) : list[0]; g.scale(FT, FT, FT); out.push([mat, g]); }
      return out;
    }
    build(parent) { stamp(parent, this.geos()); return parent; }
  }
  function stamp(parent, parts) {
    for (const [mat, geo] of parts) {
      const m = new THREE.Mesh(geo, mat); m.castShadow = !NOCAST.has(mat); m.receiveShadow = !NORECV.has(mat); parent.add(m);
    }
    return parent;
  }
  function mk(name, x, y, facing = 'S', stage = 'furniture', anim = 'rise') {
    const u = C.unit(name, stage, anim); C.place(u, x, y, facing); root.add(u); return u;
  }

  // ------------------------------------------------------------------ table-top props (shared base geometry)
  const G = {
    coupe: latheG([[0, 0], [0.105, 0], [0.105, 0.01], [0.02, 0.026], [0.012, 0.06], [0.012, 0.27], [0.05, 0.3], [0.12, 0.35], [0.155, 0.42], [0.16, 0.455],
      [0.152, 0.455], [0.146, 0.42], [0.112, 0.36], [0.04, 0.318], [0, 0.312]], 16),
    coupeLiq: latheG([[0, 0.318], [0.04, 0.323], [0.108, 0.364], [0.138, 0.41], [0, 0.41]], 14),
    rocks: latheG([[0, 0], [0.12, 0], [0.128, 0.012], [0.138, 0.3], [0.128, 0.3], [0.118, 0.035], [0, 0.035]], 16),
    rocksLiq: latheG([[0, 0.037], [0.116, 0.037], [0.121, 0.15], [0, 0.15]], 14),
    highball: latheG([[0, 0], [0.1, 0], [0.105, 0.01], [0.112, 0.5], [0.104, 0.5], [0.098, 0.03], [0, 0.03]], 16),
    highballLiq: latheG([[0, 0.032], [0.096, 0.032], [0.101, 0.4], [0, 0.4]], 14),
    votive: latheG([[0, 0], [0.085, 0], [0.095, 0.012], [0.105, 0.2], [0.097, 0.2], [0.088, 0.02], [0, 0.02]], 14),
    wax: new THREE.CylinderGeometry(0.075, 0.075, 0.08, 12),
    flame: new THREE.SphereGeometry(0.02, 8, 6),
    vase: latheG([[0, 0], [0.07, 0], [0.085, 0.03], [0.09, 0.12], [0.06, 0.24], [0.03, 0.3], [0.03, 0.4], [0.04, 0.42], [0.022, 0.42], [0.02, 0.3], [0, 0.3]], 12),
    cube: new THREE.BoxGeometry(0.085, 0.085, 0.085),
  };
  const LIQ = [0x9a2416, 0xb5651d, 0xd8b24c, 0xd96a2b, 0xc2cf86, 0xd9909a];
  function votive(B, x, y, z) {
    B.add(M.glass, G.votive, T(x, y, z));
    B.add(PROPS, G.wax, T(x, y + 0.06, z), 0xe9dfc4);
    B.add(FLAME, G.flame, T(x, y + 0.135, z, 0, 0, 0, 1, 1.9, 1));
  }
  function drink(B, type, x, y, z, rnd) {
    const m = T(x, y, z, 0, rnd() * 6.28, 0), col = LIQ[Math.floor(rnd() * LIQ.length)];
    if (type === 0) {                                   // coupe
      B.add(M.glass, G.coupe, m); B.add(PROPS, G.coupeLiq, m, col);
    } else if (type === 1) {                            // rocks + big cube
      B.add(M.glass, G.rocks, m); B.add(PROPS, G.rocksLiq, m, rnd() < 0.6 ? 0xb5651d : 0x9a2416);
      B.add(PROPS, G.cube, mul(m, T(0.01, 0.125, 0, 0.25, 0.6, 0.15)), 0xdfe8ea);
    } else {                                            // highball + lime wheel + straw
      B.add(M.glass, G.highball, m); B.add(PROPS, G.highballLiq, m, col);
      B.add(PROPS, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 12), mul(m, T(0.09, 0.5, 0, 0, 0, PI / 2 - 0.25)), 0x9dbf4a);
      B.add(PROPS, new THREE.CylinderGeometry(0.008, 0.008, 0.62, 5), mul(m, T(-0.035, 0.33, 0.02, 0.1, 0, 0.14)), 0x1a1a1a);
    }
  }
  /** folded tent card (M.paper) with a printed header band + text lines (vertex-coloured slivers) */
  function tent(B, x, y, z, ry, w = 0.3, h = 0.45, band = 0x1f4a36) {
    const a = 0.3, b = h * Math.sin(a), base = T(x, y, z, 0, ry, 0);
    for (const s of [1, -1]) {
      const pm = mul(base, T(0, 0, s * b, -s * a, 0, 0));
      B.add(M.paper, new THREE.BoxGeometry(w, h, 0.008), mul(pm, T(0, h / 2, 0)));
      B.add(PROPS, new THREE.BoxGeometry(w * 0.72, h * 0.1, 0.004), mul(pm, T(0, h * 0.78, s * 0.005)), band);
      for (let i = 0; i < 4; i++) B.add(PROPS, new THREE.BoxGeometry(w * (0.62 - 0.08 * (i % 2)), h * 0.028, 0.004), mul(pm, T(0, h * (0.6 - i * 0.12), s * 0.005)), 0x6b6558);
    }
  }
  function budVase(B, x, y, z, rnd) {
    const m = T(x, y, z, 0, rnd() * 6.28, 0);
    B.add(PROPS, G.vase, m, [0x2c4a52, 0x1b1b1d, 0x7a5a26][Math.floor(rnd() * 3)]);
    B.add(PROPS, new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), mul(m, T(0.02, 0.56, 0, 0, 0, -0.12)), 0x3d6a35);
    B.add(PROPS, new THREE.SphereGeometry(0.05, 8, 6), mul(m, T(0.045, 0.78, 0, 0, 0, 0, 1, 0.8, 1)), [0xd9a7a0, 0xe8dcc0, 0xc9772e][Math.floor(rnd() * 3)]);
    B.add(PROPS, new THREE.SphereGeometry(0.035, 6, 5), mul(m, T(-0.03, 0.66, 0.03, 0, 0, 0, 1.6, 0.35, 0.9)), 0x3d6a35);
  }
  function book(B, x, y, z, ry, w, d, h, color) {
    const m = T(x, y, z, 0, ry, 0);
    B.add(PROPS, new THREE.BoxGeometry(w, h, d), mul(m, T(0, h / 2, 0)), color);
    B.add(PROPS, new THREE.BoxGeometry(w - 0.02, h - 0.03, d + 0.006), mul(m, T(0.013, h / 2, 0)), 0xe6dfcd);
    return y + h;
  }

  // ------------------------------------------------------------------ pedestal + cafe table structures
  function pedestal(B, x, z, hTop, rBase) {
    B.cyl(M.brass, rBase + 0.02, 0.035, x, 0, z, 24);                                         // brass foot
    B.lathe(M.blackMetal, [[rBase, 0.035], [rBase, 0.07], [rBase * 0.84, 0.1], [0.2, 0.17], [0.1, 0.27], [0.075, 0.44], [0.075, hTop - 0.52],
      [0.105, hTop - 0.48], [0.075, hTop - 0.44], [0.075, hTop - 0.1], [0.27, hTop - 0.035], [0.27, hTop]], 20, T(x, 0, z));
  }
  const tableCache = new Map();
  /** dark wood top + brass edge band + cast-iron pedestals. w along local X, d along local Z. */
  function tableStruct(w, d, h, nPed) {
    const key = [w.toFixed(2), d.toFixed(2), h, nPed].join('_');
    if (tableCache.has(key)) return tableCache.get(key);
    const B = new Batch();
    B.box(M.tableDark, w - 0.03, 0.1, d - 0.03, 0, h - 0.1, 0);
    B.box(M.brass, w, 0.055, d, 0, h - 0.08, 0);                                              // band stands 1/8" proud of the slab
    if (nPed === 2) {
      B.box(M.blackMetal, w - 1.2, 0.03, 0.25, 0, h - 0.13, 0);                               // steel batten tying the two columns
      for (const s of [-1, 1]) pedestal(B, s * (w / 2 - 0.85), 0, h - 0.1, Math.min(0.48, d / 2 - 0.1));
    } else pedestal(B, 0, 0, h - 0.1, Math.min(0.6, Math.min(w, d) / 2 - 0.2));
    const parts = B.geos(); tableCache.set(key, parts); return parts;
  }

  // ================================================================== 1. BANQUETTE (5 units, south -> north)
  {
    const bq = L.BANQUETTE.bench, [x0, y0, x1, y1] = bq.rect, D = x1 - x0, zB = -D / 2;
    const tr = L.BANQUETTE.tables.map(t => t.rect);
    const cstep = tr.length > 6 ? 2 : 1, cuts = [y0]; for (let i = cstep - 1; i < tr.length - 1; i += cstep) cuts.push((tr[i][3] + tr[i + 1][1]) / 2); cuts.push(y1);   // five bench runs
    const seatH = bq.seatH, backH = bq.backH, ep = 0.13;
    const zApron = D / 2 - 0.075, zToe = D / 2 - 0.34, zCush = D / 2 - 0.03, chanZ = zB + 0.13, chanD = 0.17;
    const chanG = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true, -PI / 2, PI), capG = new THREE.SphereGeometry(1, 8, 3, 0, PI, 0, PI / 2);
    const nSeg = cuts.length - 1;
    for (let i = 0; i < nSeg; i++) {
      const len = cuts[i + 1] - cuts[i], u = mk('banquette' + (i + 1), (x0 + x1) / 2, (cuts[i] + cuts[i + 1]) / 2, bq.facing);
      const B = new Batch(), W = M.cement, G_ = M.leatherGreen;      // owner: less wood - cast cement plinth and cap shelf
      // local +X runs SOUTH for a west-facing piece: the south end panel is at +len/2 on unit 0, the north one at -len/2 on the last
      const endS = i === 0, endN = i === nSeg - 1;
      const xa = -len / 2 + (endN ? ep : 0), xb = len / 2 - (endS ? ep : 0), w = xb - xa, xc = (xa + xb) / 2;
      // plinth with toe recess
      B.box(W, w, 0.3, zToe - zB, xc, 0, (zToe + zB) / 2);
      B.box(W, w, 0.8, zApron - zB, xc, 0.3, (zApron + zB) / 2);
      B.box(M.brass, w, 0.03, 0.012, xc, 0.31, zApron + 0.004);                                 // brass kick strip
      B.box(W, w, 0.035, 0.02, xc, 1.0, zApron + 0.008);                                        // apron bead under the cushion
      // seat cushions (two per unit)
      const cw = w / 2, zs = zB + 0.24;
      for (const s of [-1, 1]) B.rbox(G_, cw - 0.02, 0.44, zCush - zs, xc + s * cw / 2, seatH - 0.44, (zCush + zs) / 2, 0.1);
      // channel-tufted back
      B.box(G_, w, backH - 0.13 - 1.1, 0.13, xc, 1.1, zB + 0.065);
      const n = Math.max(1, Math.round(w / 0.34)), pitch = w / n, capH = pitch * 0.45, chTop = backH - 0.16, chBot = 1.3, hC = chTop - capH - chBot;
      for (let k = 0; k < n; k++) {
        const cx = xa + (k + 0.5) * pitch;
        B.add(G_, chanG, T(cx, chBot + hC / 2, chanZ, 0, 0, 0, pitch * 0.485, hC, chanD));
        B.add(G_, capG, T(cx, chBot + hC, chanZ, 0, 0, 0, pitch * 0.485, capH, chanD));
      }
      // cement cap shelf with a half-round nose + thin brass gallery rail
      B.box(W, len, 0.13, 0.4, 0, backH - 0.13, zB + 0.2);
      B.add(W, new THREE.CylinderGeometry(0.065, 0.065, len, 8), T(0, backH - 0.065, zB + 0.4, 0, 0, PI / 2));
      B.rod(M.brass, -len / 2, backH + 0.13, zB + 0.22, len / 2, backH + 0.13, zB + 0.22, 0.016, 0.016, 6);
      const np = Math.max(2, Math.round(len / 1.3));
      for (let k = 0; k < np; k++) {
        const px = -len / 2 + (k + 0.5) * len / np;
        B.cyl(M.brass, 0.013, 0.13, px, backH, zB + 0.22, 6); B.cyl(M.brass, 0.034, 0.014, px, backH, zB + 0.22, 8);
      }
      // finished end panels
      for (const [on, s] of [[endS, 1], [endN, -1]]) if (on) {
        const px = s * (len / 2 - ep / 2);
        B.box(W, ep, backH - 0.13, 0.5, px, 0, zB + 0.25);
        B.box(W, ep, 2.05, D - 0.5, px, 0, zB + 0.5 + (D - 0.5) / 2);
        B.add(W, new THREE.CylinderGeometry(ep / 2, ep / 2, D - 0.5, 8), T(px, 2.05, zB + 0.5 + (D - 0.5) / 2, PI / 2, 0, 0));   // eased arm top
        if (s > 0) B.box(M.brass, ep + 0.012, 0.03, D + 0.006, px, 0.31, 0);                       // kick strip returns round the exposed south end
        else B.box(M.brass, ep + 0.006, 0.03, D + 0.006, px + 0.003, 0.31, 0);                     // north end dies into the wall
      }
      B.build(u);
    }
  }

  // ================================================================== 2. BANQUETTE TABLES + settings
  const SPOTS = [[1.08, 0.36], [-1.1, 0.36], [1.0, -0.36], [-1.0, -0.36]];     // [local x (south+), local z (west+ = chair side)]
  L.BANQUETTE.tables.forEach((t, i) => {
    const [x0, y0, x1, y1] = t.rect, w = y1 - y0, d = x1 - x0, h = t.h;
    const u = mk('table_' + t.id, (x0 + x1) / 2, (y0 + y1) / 2, 'W');
    const B = new Batch(), rnd = C.rng(4100 + i * 97);
    const side = i % 2 ? 1 : -1;
    if (w < 2.5) {                                                              // owner: single square cocktail table, one pedestal
      stamp(u, tableStruct(w, d, h, 1));
      votive(B, side * 0.36, h, 0.34 * (i % 3 === 0 ? -1 : 1));
      if (i % 3 === 1) tent(B, -side * 0.38, h, 0.3, 0.5 + rnd() * 1.4, 0.26, 0.4);
      if (i % 4 === 2) budVase(B, -side * 0.36, h, -0.3, rnd);
      if (i % 5 !== 3) drink(B, i % 3, (rnd() - 0.5) * 0.2, h, 0.36, rnd);       // bench side
      if (i % 2 === 0) drink(B, (i + 1) % 3, (rnd() - 0.5) * 0.25, h, -0.36, rnd);   // chair side
      B.build(u); return;
    }
    stamp(u, tableStruct(w, d, h, 2));
    votive(B, (rnd() - 0.5) * 0.3, h, (rnd() - 0.5) * 0.12);
    tent(B, side * (0.46 + rnd() * 0.12), h, (rnd() - 0.5) * 0.2, 0.5 + rnd() * 1.4);
    if (i !== 1) budVase(B, -side * (0.42 + rnd() * 0.15), h, (rnd() - 0.5) * 0.24, rnd);
    const spots = SPOTS.slice(); for (let k = spots.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [spots[k], spots[j]] = [spots[j], spots[k]]; }
    const nGlass = 1 + (i * 2 + 1) % 3;                                         // 2,1,3,2,1 ... deterministic mix
    for (let k = 0; k < nGlass; k++) drink(B, (i + k) % 3, spots[k][0] + (rnd() - 0.5) * 0.2, h, spots[k][1] + (rnd() - 0.5) * 0.12, rnd);
    B.build(u);
  });

  // ================================================================== 3. CAFE CHAIRS (one bentwood design, 14 clones sharing geometry)
  const chairParts = (() => {
    const B = new Batch();
    B.cyl(FRAME, 0.655, 0.09, 0, 1.33, 0, 28);                                                 // seat ring
    B.cyl(FRAME, 0.6, 0.04, 0, 1.29, 0, 20, 0.64);
    B.lathe(M.leatherCognac, [[0.625, 1.415], [0.64, 1.45], [0.6, 1.48], [0.48, 1.495], [0.25, 1.5], [0, 1.5]], 28);   // upholstered pad, top at 18"
    for (const s of [-1, 1]) {
      B.rod(FRAME, s * 0.44, 1.34, 0.42, s * 0.56, 0, 0.62, 0.034, 0.05, 8);                   // splayed front legs
      B.cyl(FRAME, 0.04, 0.012, s * 0.56, 0, 0.62, 8);
    }
    // back legs run up into the bentwood hoop in one sweep
    B.tube(FRAME, [[-0.55, 0, -0.66], [-0.49, 0.75, -0.57], [-0.46, 1.38, -0.5], [-0.48, 2.05, -0.57], [-0.4, 2.62, -0.66], [-0.2, 2.9, -0.695], [0, 2.96, -0.7],
      [0.2, 2.9, -0.695], [0.4, 2.62, -0.66], [0.48, 2.05, -0.57], [0.46, 1.38, -0.5], [0.49, 0.75, -0.57], [0.55, 0, -0.66]], 52, 0.042, 8);
    B.tube(FRAME, [[-0.27, 1.36, -0.56], [-0.3, 1.95, -0.59], [-0.24, 2.42, -0.645], [-0.1, 2.64, -0.672], [0, 2.67, -0.676],
      [0.1, 2.64, -0.672], [0.24, 2.42, -0.645], [0.3, 1.95, -0.59], [0.27, 1.36, -0.56]], 28, 0.03, 5);   // inner hoop (splat)
    B.ring(FRAME, 0.655, 0.024, 0, 0.78, -0.02, 6, 28);                                        // leg stretcher ring
    return B.geos();
  })();
  const chair = c => C.sh(stamp(mk('chair_' + c.id, c.x, c.y, c.facing), chairParts));
  L.BANQUETTE.chairs.forEach(chair);

  // ================================================================== 4. TWO-TOPS
  L.TWOTOPS.forEach((t, i) => {
    const [x0, y0, x1, y1] = t.rect, h = t.h, s = Math.min(x1 - x0, y1 - y0) - 0.02;
    const ew = Math.abs(t.chairs[0].x - t.chairs[1].x) > Math.abs(t.chairs[0].y - t.chairs[1].y);
    const u = mk('table_' + t.id, (x0 + x1) / 2, (y0 + y1) / 2, ew ? 'E' : 'N');             // local Z = the axis the two chairs sit on
    stamp(u, tableStruct(s, s, h, 1));
    const B = new Batch(), rnd = C.rng(5200 + i * 131);
    votive(B, 0.38 * (i ? -1 : 1), h, (rnd() - 0.5) * 0.2);
    tent(B, -0.42 * (i ? -1 : 1), h, (rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.8, 0.26, 0.4);
    if (i === 1) budVase(B, 0.05, h, 0.02, rnd);
    drink(B, i ? 0 : 2, (rnd() - 0.5) * 0.3, h, 0.48, rnd);
    drink(B, i ? 1 : 0, (rnd() - 0.5) * 0.3, h, -0.5, rnd);
    B.build(u);
    t.chairs.forEach(chair);
  });

  // ================================================================== 5. LOUNGE
  const LG = L.LOUNGE;
  const legPts = [[0, 0], [0.04, 0], [0.047, 0.03], [0.038, 0.06], [0.058, 0.3], [0.085, 0.36], [0.085, 0.44], [0, 0.44]];

  // ---- rug (first, so it rises before the furniture standing on it)
  {
    const cf = LG.coffee.rect, r = LG.rug ? LG.rug.rect : [cf[0] - 0.8, cf[1] - 1.15, cf[2] + 1.5, cf[3] + 0.9];   // owner: small rug round the coffee table, clear of the walkway
    const w = r[2] - r[0], d = r[3] - r[1], th = 0.4 / 12;
    const u = mk('rug', (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 'S', 'decor');
    const B = new Batch();
    B.box(M.rug, w, th, d, 0, 0, 0);
    const frame = (inset, bw, col) => {                                                        // border inlay: four strips, a hair proud of the pile
      const fw = w - 2 * inset, fd = d - 2 * inset, lift = 0.008;
      for (const s of [-1, 1]) {
        B.box(RUGBAND, fw, lift, bw, 0, th, s * (fd / 2 - bw / 2), col);
        B.box(RUGBAND, bw, lift, fd - 2 * bw, s * (fw / 2 - bw / 2), th, 0, col);
      }
    };
    frame(0.16, 0.03, 0xc9bb93); frame(0.25, 0.16, 0x1d3527); frame(0.47, 0.03, 0xc9bb93);                 // cream lines, deep green band
    B.build(u);
  }

  // ---- sofa + loveseat (same builder)
  function sofa(name, def, seed) {
    const [x0, y0, x1, y1] = def.rect, ew = def.facing === 'E' || def.facing === 'W';
    const Ls = (ew ? y1 - y0 : x1 - x0) - 0.04, D = (ew ? x1 - x0 : y1 - y0) - 0.04;
    const u = mk(name, (x0 + x1) / 2, (y0 + y1) / 2, def.facing);
    const B = new Batch(), V = M.velvetBlue, armW = 0.5, legH = 0.42, zb = -D / 2, n = def.seats, sH = def.seatH, rnd = C.rng(seed);
    B.rbox(V, Ls - 0.1, 0.52, D - 0.08, 0, legH, 0, 0.06);                                     // base rail
    B.rbox(V, Ls - 2 * armW + 0.12, 2.05, 0.5, 0, legH, zb + 0.27, 0.14);                      // back frame
    for (const s of [-1, 1]) {
      B.rbox(V, armW, 1.5, D - 0.02, s * (Ls / 2 - armW / 2), legH, 0, 0.12);                   // track arm
      B.add(V, new THREE.CapsuleGeometry(armW * 0.56, D - 0.04 - armW * 1.12, 4, 12), T(s * (Ls / 2 - armW * 0.56), legH + 1.42, 0, PI / 2, 0, 0));  // rolled top
    }
    const cw = (Ls - 2 * armW) / n, cd = D - 0.52;
    for (let i = 0; i < n; i++) {
      const cx = -Ls / 2 + armW + cw * (i + 0.5);
      B.rbox(V, cw - 0.025, 0.48, cd, cx, sH - 0.48, zb + 0.5 + cd / 2, 0.13);                  // loose seat cushion, top at seatH
      B.rbox(V, cw - 0.035, 1.2, 0.42, cx, sH - 0.05, zb + 0.5 + 0.2, 0.17, [-0.17 - rnd() * 0.03, 0, 0]);   // back cushion, leaning
    }
    for (const s of [-1, 1]) {                                                                 // mustard throw pillows in the corners
      const px = s * (Ls / 2 - armW - 0.62);
      B.rbox(M.fabricMustard, 1.0, 1.0, 0.32, px, sH - 0.03, zb + 1.14, 0.15, [-0.34, -s * (0.2 + rnd() * 0.2), s * 0.1]);
    }
    const lx = Ls / 2 - 0.22, lz = D / 2 - 0.22;
    const legs = [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]]; if (n >= 3) legs.push([0, -lz], [0, lz]);
    for (const [px, pz] of legs) B.lathe(M.brass, legPts, 10, T(px, 0, pz));
    B.build(u);
  }
  sofa('sofa', LG.sofa, 61);
  sofa('loveseat', LG.loveseat, 62);

  // ---- barrel-back armchair
  {
    const def = LG.armchair, [x0, y0, x1, y1] = def.rect, half = Math.min(x1 - x0, y1 - y0) / 2;
    const u = mk('armchair', (x0 + x1) / 2, (y0 + y1) / 2, def.facing);
    const B = new Batch(), F = M.fabricMustard, sH = def.seatH;
    const R = half - 0.04, th = 0.3, yb = 0.42, hBack = 2.62, hArm = 1.95, phiMax = 2.02, Rm = R - th / 2;
    // shell: partial lathe (outer wall up, rounded top, inner wall down), then the top edge is swept down toward the arms
    const hp = hBack - yb, prof = [[R - 0.03, 0], [R, 0.05], [R, hp - 0.15], [R - 0.05, hp - 0.04], [Rm, hp], [R - th + 0.05, hp - 0.04], [R - th, hp - 0.15], [R - th, 0]];
    const shell = latheG(prof, 30, PI - phiMax, 2 * phiMax), pos = shell.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), dphi = Math.atan2(x, -z) / phiMax;              // -1..1 around the back
      const hk = (hArm + (hBack - hArm) * Math.pow(0.5 + 0.5 * Math.cos(PI * Math.min(1, Math.abs(dphi))), 0.8) - yb) / hp;
      pos.setY(i, pos.getY(i) * hk);
    }
    shell.computeVertexNormals();
    B.add(F, shell, T(0, yb, 0));
    for (const s of [-1, 1]) {                                                                 // rounded arm fronts close the open ends
      const ax = s * Rm * Math.sin(phiMax), az = -Rm * Math.cos(phiMax);
      B.add(F, new THREE.CapsuleGeometry(th / 2, hArm - yb - th * 0.62, 4, 12), T(ax, yb + (hArm - yb) / 2 - 0.035, az));
    }
    B.add(F, new THREE.CylinderGeometry(0.93, 0.9, 0.55, 28), T(0, yb + 0.275, 0.1, 0, 0, 0, 1, 1, 1.07));                  // seat drum
    B.lathe(F, [[0.86, 0], [0.9, 0.06], [0.9, 0.36], [0.84, 0.44], [0.7, 0.47], [0, 0.47]], 28, T(0, sH - 0.47, 0.1, 0, 0, 0, 1, 1, 1.07));   // loose seat cushion
    B.rbox(M.velvetBlue, 1.15, 0.72, 0.3, 0, sH - 0.02, -0.52, 0.14, [-0.3, 0, 0]);            // lumbar pillow
    for (const [px, pz] of [[-0.6, -0.58], [0.6, -0.58], [-0.62, 0.66], [0.62, 0.66]]) B.rod(M.walnutDark, px, yb + 0.02, pz, px * 1.12, 0, pz * 1.1, 0.035, 0.065, 8);
    B.build(u);
  }

  // ---- coffee table
  {
    const def = LG.coffee, [x0, y0, x1, y1] = def.rect, w = x1 - x0 - 0.04, d = y1 - y0 - 0.04, h = def.h;
    const u = mk('coffeeTable', (x0 + x1) / 2, (y0 + y1) / 2, 'S');
    const B = new Batch(), br = M.brass, lw = 0.075, ix = w / 2 - lw / 2, iz = d / 2 - lw / 2, shY = 0.38;
    B.rbox(M.walnut, w - 0.03, 0.1, d - 0.03, 0, h - 0.1, 0, 0.02, null, 1);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { B.box(br, lw, h - 0.1, lw, sx * ix, 0, sz * iz); }
    for (const s of [-1, 1]) {                                                                 // brass apron + shelf rails
      B.box(br, w - 2 * lw, 0.06, 0.04, 0, h - 0.16, s * iz); B.box(br, 0.04, 0.06, d - 2 * lw, s * ix, h - 0.16, 0);
      B.box(br, w - 2 * lw, 0.05, 0.04, 0, shY - 0.01, s * iz); B.box(br, 0.04, 0.05, d - 2 * lw, s * ix, shY - 0.01, 0);
    }
    B.box(M.walnut, w - 2 * lw - 0.02, 0.06, d - 2 * lw - 0.02, 0, shY, 0);                   // lower shelf
    const rnd = C.rng(733);
    let y = h; y = book(B, 0.25, y, -1.45, 0.12, 0.95, 0.72, 0.11, 0x24444a); y = book(B, 0.28, y, -1.42, -0.1, 0.85, 0.66, 0.09, 0x6e2a22); book(B, 0.2, y, -1.47, 0.32, 0.7, 0.52, 0.07, 0xb08a3a);
    book(B, -0.35, shY + 0.06, 0.9, 1.45, 0.95, 0.7, 0.09, 0x2b2b2e); book(B, -0.3, shY + 0.15, 0.95, 1.7, 0.8, 0.6, 0.06, 0x8a4b22);
    book(B, 0.3, shY + 0.06, -0.8, 0.05, 0.9, 0.65, 0.05, 0xd8d2c2);
    B.cyl(br, 0.3, 0.02, -0.3, h, 0.1, 20); B.add(br, new THREE.TorusGeometry(0.3, 0.014, 5, 20), T(-0.3, h + 0.024, 0.1, PI / 2, 0, 0));   // little brass tray
    votive(B, -0.3, h + 0.02, 0.1);
    drink(B, 1, 0.55, h, 0.75, rnd); drink(B, 0, -0.5, h, 1.55, rnd);
    B.build(u);
  }

  // ---- side tables, each with a plant (owner: plants instead of the table lamps)
  LG.sideTables.forEach((def, i) => {
    const [x0, y0, x1, y1] = def.rect, h = def.h, r = Math.min(x1 - x0, y1 - y0) / 2 - 0.05;
    const u = mk('sideTable' + (i + 1), (x0 + x1) / 2, (y0 + y1) / 2, 'S');
    const B = new Batch(), br = M.brass;
    B.lathe(M.walnut, [[0, h - 0.085], [r - 0.03, h - 0.085], [r - 0.015, h - 0.07], [r - 0.015, h - 0.012], [r - 0.03, h], [0, h]], 32);
    B.cyl(br, r, 0.045, 0, h - 0.063, 0, 32);                                                  // brass edge band
    const rt = r - 0.22, rf = r - 0.06, shY = 0.6;
    for (let k = 0; k < 3; k++) {
      const a = k * PI * 2 / 3 + 0.5 + i, ca = Math.cos(a), sa = Math.sin(a);
      B.rod(br, ca * rf, 0, sa * rf, ca * rt, h - 0.08, sa * rt, 0.028, 0.028, 8);
      B.cyl(br, 0.045, 0.015, ca * rf, 0, sa * rf, 8);
    }
    const rr = rf - (rf - rt) * (shY / (h - 0.08));
    B.ring(br, rr - 0.015, 0.02, 0, shY, 0, 5, 32);
    B.cyl(M.walnut, rr - 0.03, 0.05, 0, shY - 0.01, 0, 28);                                    // lower shelf
    book(B, 0.05, shY + 0.04, 0, 0.4 + i, 0.75, 0.55, 0.08, i ? 0x6e2a22 : 0x24444a);
    // owner: plants in place of the lamps. A tall snake plant on the table by the window, a low bushy one on the other.
    const tall = (y0 + y1) / 2 < LG.coffee.rect[1], rnd = C.rng(4410 + i), pr = tall ? 0.42 : 0.4, ph = tall ? 0.7 : 0.5;
    B.lathe(M.cement, [[0, 0], [pr * 0.8, 0], [pr * 0.84, 0.03], [pr, ph - 0.05], [pr, ph], [pr - 0.06, ph], [pr - 0.08, ph - 0.08], [0, ph - 0.08]], 24, T(0, h, 0));
    B.cyl(PROPS, pr - 0.08, 0.03, 0, h + ph - 0.1, 0, 16, pr - 0.08, 0x2a1d14);                 // soil
    B.build(u);
    const soilY = h + ph - 0.08;
    if (tall) {                                                                                // snake plant: stiff upright blades, 2' to 3'-4"
      const cols = 2, rows = 7, v = [], ix = [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        const t = r / rows, sx = c / cols * 2 - 1, wd = 0.5 * (0.55 + 0.45 * Math.sin(PI * Math.min(1, t * 1.25))) * (1 - Math.pow(t, 6));
        v.push(sx * wd, t, 0.16 * (1 - sx * sx) * wd + 0.05 * Math.sin(t * 4.2) * t);        // cupped, with a slow twist toward the tip
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; ix.push(a, d, b, b, d, e); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals();
      const n = 24, blades = new THREE.InstancedMesh(g, M.leaf, n);
      for (let k = 0; k < n; k++) {
        const a = k * 2.4 + rnd(), rad = (k < 7 ? 0.07 : 0.1 + 0.14 * rnd()), len = (k < 7 ? 3.5 + 0.6 * rnd() : 2.3 + 1.1 * rnd()), lean = (k < 7 ? 0.05 : 0.1 + 0.17 * rnd());
        blades.setMatrixAt(k, T(Math.sin(a) * rad * FT, soilY * FT, Math.cos(a) * rad * FT, lean, a, 0, 0.36 * FT, len * FT, 0.36 * FT));
      }
      blades.castShadow = true; blades.receiveShadow = true; blades.frustumCulled = false; u.add(blades);
    } else {                                                                                   // low bushy plant: arching stems with paired oval leaves
      const cols = 2, rows = 5, v = [], ix = [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        const t = r / rows, sx = c / cols * 2 - 1, wd = 0.42 * Math.pow(Math.sin(PI * Math.pow(t, 0.8)), 0.7) + 0.008;
        v.push(sx * wd, 0.1 * sx * sx - 0.12 * t * t, t);
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; ix.push(a, d, b, b, d, e); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals();
      const stems = 11, per = 6, leaves = new THREE.InstancedMesh(g, M.leaf, stems * per), SB = new Batch();
      let q = 0;
      for (let k = 0; k < stems; k++) {
        const a = k * 2.4 + rnd(), ca = Math.sin(a), sa = Math.cos(a), out = k < 3 ? 0.25 : 0.55 + 0.45 * rnd(), top = k < 3 ? 1.7 + 0.3 * rnd() : 0.9 + 0.7 * rnd();
        const pts = [[ca * 0.08, soilY, sa * 0.08], [ca * out * 0.45, soilY + top * 0.65, sa * out * 0.45], [ca * out, soilY + top, sa * out]];
        SB.tube(PROPS, pts, 8, 0.018, 5, null, 0x3f6a34);
        const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
        for (let m = 0; m < per; m++, q++) {
          const t = 0.35 + 0.65 * m / (per - 1), pt = curve.getPoint(t), side = m % 2 ? 1 : -1, tip = m === per - 1;
          leaves.setMatrixAt(q, T(pt.x * FT, pt.y * FT, pt.z * FT, -(tip ? 0.5 : 0.15 + 0.3 * rnd()), a + (tip ? 0 : side * 1.15) + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.4, (0.5 + 0.22 * rnd()) * FT));
        }
      }
      SB.build(u);
      leaves.castShadow = true; leaves.receiveShadow = true; leaves.frustumCulled = false; u.add(leaves);
    }
  });

  // ================================================================== 6. PLANT (fiddle-leaf fig)
  {
    const p = LG.plant, u = mk('plant', p.x, p.y, 'S', 'decor');
    const B = new Batch(), rnd = C.rng(909), top = p.h, R = p.potR, H = p.potH, soil = H - 0.16;
    B.lathe(M.cement, [[0, 0], [R * 0.84, 0], [R * 0.88, 0.05], [R, H - 0.12], [R, H], [R - 0.1, H], [R - 0.13, soil], [0, soil]], 36);   // owner: big cast cement planter
    B.cyl(M.cementDark, R * 0.8, 0.04, 0, 0, 0, 28, R * 0.8);                                  // shadow-gap foot
    B.cyl(PROPS, R - 0.13, 0.05, 0, soil - 0.02, 0, 24, R - 0.13, 0x2a1d14);                   // soil
    // owner: a huge fiddle-leaf fig, three quarters of the way to the ceiling. Five trunks fan out of the planter;
    // the spread is held back toward the wall behind it (local +X is east here? no: the unit faces S, so keep it symmetric
    // but capped at `sp`).
    const sp = Math.min(p.r * 0.5, 1.6), stems = [];
    [[0.1, 0.0, 1.0], [2.2, 0.75, 0.9], [4.1, 0.85, 0.82], [5.4, 1.0, 0.72], [0.9, 1.0, 0.64], [3.1, 0.95, 0.56]].forEach(([a, k, hk], n) => {
      const cx = Math.cos(a), cz = Math.sin(a), ht = soil + (top - 0.75 - soil) * hk, pts = [];
      for (let m = 0; m <= 4; m++) { const t = m / 4, w = sp * k * Math.pow(t, 0.8) + 0.07 * Math.sin(t * 5 + n);
        pts.push([cx * (0.12 * k + w), soil + (ht - soil) * t, cz * (0.12 * k + w)]); }
      stems.push(pts);
    });
    stems.forEach((s, n) => B.tube(PROPS, s, 16, n ? 0.065 : 0.09, 6, null, 0x4a3626));
    B.build(u);
    // leaf: obovate "fiddle" blade along +Z, folded along the midrib, drooping at the tip
    const cols = 4, rows = 9, lv = [], li = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const t = r / rows, s = c / cols * 2 - 1, wd = 0.36 * Math.pow(Math.sin(PI * Math.pow(t, 0.72)), 0.6) * (0.6 + 0.5 * t) + 0.012;
      lv.push(s * wd, 0.14 * s * s * wd / 0.3 - 0.24 * t * t + 0.012 * Math.sin(t * 14) * Math.abs(s), t);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; li.push(a, d, b, b, d, e); }
    const leafG = new THREE.BufferGeometry(); leafG.setAttribute('position', new THREE.Float32BufferAttribute(lv, 3)); leafG.setIndex(li); leafG.computeVertexNormals();
    const counts = [40, 34, 32, 28, 26, 22], total = counts.reduce((a, b) => a + b, 0), leaves = new THREE.InstancedMesh(leafG, M.leaf, total);
    let k = 0;
    stems.forEach((s, j) => {
      const curve = new THREE.CatmullRomCurve3(s.map(q => new THREE.Vector3(q[0], q[1], q[2]))), H = s[s.length - 1][1];
      const t0 = Math.max(0.22, (soil + 1.3 - soil) / (H - soil));                          // bare trunk for the first 1.3' above the soil
      for (let i = 0; i < counts[j]; i++, k++) {
        const f = i / (counts[j] - 1), q = curve.getPoint(t0 + (1 - t0) * f), last = i >= counts[j] - 2;
        const yaw = i * 2.4 + j * 1.9 + (rnd() - 0.5) * 0.5, pitch = last ? 1.25 - rnd() * 0.2 : 0.22 + 0.75 * Math.pow(f, 1.4) + (rnd() - 0.5) * 0.2;
        const size = (1.1 + 0.5 * rnd()) * (last ? 0.75 : 1) * FT;
        leaves.setMatrixAt(k, T(q.x * FT, q.y * FT, q.z * FT, -pitch, yaw, (rnd() - 0.5) * 0.5, size));
      }
    });
    leaves.instanceMatrix.needsUpdate = true; leaves.castShadow = true; leaves.receiveShadow = true; leaves.frustumCulled = false;
    u.add(leaves);
  }

  // ================================================================== 7. HIGH-TOP by the entry
  {
    const ht = LG.highTop, h = ht.h, r = ht.r - 0.03, u = mk('highTop', ht.x, ht.y, 'S');
    const B = new Batch(), rnd = C.rng(321);
    B.lathe(M.walnut, [[0, h - 0.17], [r - 0.07, h - 0.17], [r - 0.02, h - 0.155], [r, h - 0.12], [r, h - 0.03], [r - 0.015, h - 0.008], [r - 0.06, h], [0, h]], 48);
    B.cyl(M.brass, r + 0.014, 0.06, 0, h - 0.105, 0, 48);                                      // brass edge band
    const q = Math.min(1, ht.r / 2);                                                           // base and props scale with the top (owner: a small 30" high-top)
    B.cyl(M.brass, 1.12 * q, 0.035, 0, 0, 0, 36);                                              // brass floor trim
    B.lathe(M.blackMetal, [[1.1 * q, 0.035], [1.1 * q, 0.075], [0.95 * q, 0.12], [0.42 * q, 0.2], [0.2, 0.32], [0.15, 0.52], [0.15, h - 0.5], [0.2, h - 0.45], [0.15, h - 0.4],
      [0.15, h - 0.26], [0.8 * q, h - 0.2], [0.8 * q, h - 0.17]], 28);
    B.ring(M.brass, 0.82 * q, 0.035, 0, 0.82, 0, 8, 36);                                       // brass foot ring
    for (let k = 0; k < 3; k++) { const a = k * PI * 2 / 3 + 0.4; B.rod(M.brass, Math.cos(a) * 0.13, 0.82, Math.sin(a) * 0.13, Math.cos(a) * 0.82 * q, 0.82, Math.sin(a) * 0.82 * q, 0.02, 0.02, 6); }
    B.cyl(M.brass, 0.18, 0.07, 0, 0.785, 0, 16);
    for (let k = 0; k < 7; k++) B.cyl(PROPS, 0.165, 0.014, 0.55 * q + (rnd() - 0.5) * 0.02, h + k * 0.014, -0.5 * q + (rnd() - 0.5) * 0.02, 16, 0.165, k === 6 ? 0x1f4a36 : (k % 2 ? 0xb89868 : 0xa98856));   // coaster stack
    B.cyl(M.brass, 0.17, 0.018, -0.15 * q, h, 0.2 * q, 16);
    votive(B, -0.15 * q, h + 0.018, 0.2 * q);
    tent(B, -0.62 * q, h, -0.5 * q, 0.9, 0.4, 0.3, 0x7a2f22);                                  // "reserved" tent card
    if (q > 0.8) tent(B, 0.75, h, 0.55, -0.5, 0.3, 0.45);
    B.build(u);
  }

  // candles breathe a little (shared material, no allocations)
  ctx.onUpdate((dt, t) => { FLAME.emissiveIntensity = 3.1 + 0.45 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1.0) + 0.2 * Math.sin(t * 23.0); });
  return root;
}
