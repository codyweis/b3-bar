// Back of house per the revised permit plan: A.D.A. restroom, the L-shaped existing unisex restroom (with the tank water
// heater E11 in its SW corner), the office (which now also holds the undercounter ice machine E8 and the floor mop sink E10
// — owner's decision, the permit plan draws them in storage / the rear alcove), storage (stainless shelving E9), the rear
// alcove (loose items only), and the code / safety items (panel, extinguishers, exit signs, restroom plaques).
// Every direct child of the returned group is one unit. Geometry inside a unit is merged per material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const PI = Math.PI;

export function build(ctx) {
  const { C, L, M } = ctx, FT = C.FT, B = L.BOH, CEIL = L.CEIL;
  const root = new THREE.Group();
  const rnd = C.rng(4711);
  const room = id => L.ROOMS.find(r => r.id === id).rect;
  const wallRect = id => L.WALLS.find(w => w.id === id).rect;

  // ---- local materials (same muted palette as the shared library)
  const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }); PAINT.name = 'bohPaint';
  const COPPER = new THREE.MeshStandardMaterial({ color: 0xb4703c, roughness: 0.35, metalness: 1 }); COPPER.name = 'bohCopper';
  const P = M.porcelain, CH = M.chrome, ST = M.steel, BR = M.brass, BM = M.blackMetal;
  const WHITE = 0xe8e6e0, DARK = 0x1c1c1e, GREY = 0x8d9194, RED = 0xa8231c, YEL = 0xd6a419, BLUE = 0x2c4f73,
    PAPER = 0xf3efe4, WOOD = 0xb9925a, BRASSY = 0xb08a3e;

  function paintGeo(g, hex) {
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  }
  function flipGeo(g) {             // turn a closed-outward surface into an inward-facing one
    const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; }
    const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i]; return g;
  }
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  /** A unit builder. Coordinates are FEET.
   *  local mode: (r, u, f) = right / up / front of a piece whose origin is at plan (x,y), height z, facing `facing`.
   *  plan  mode: absolute plan (x, y, z-up); the unit origin sits at (x, y, z).
   *  `mat` may be a material or a hex number (= vertex-coloured paint, all merged into one mesh). */
  function kit(name, stage, anim, x, y, facing = 'S', z = 0, plan = false) {
    const u = C.unit(name, stage, anim);
    C.place(u, x, y, plan ? 'S' : facing, z);
    const groups = new Map();
    const pt = plan ? (a, b, c) => new THREE.Vector3((a - x) * FT, (c - z) * FT, -(b - y) * FT)
      : (a, b, c) => new THREE.Vector3(a * FT, b * FT, c * FT);
    const up = (A, h) => plan ? [A[0], A[1], A[2] + h] : [A[0], A[1] + h, A[2]];
    const push = (mat, g) => {
      if (typeof mat === 'number') { paintGeo(g, mat); mat = PAINT; }
      if (!groups.has(mat)) groups.set(mat, []);
      groups.get(mat).push(g); return g;
    };
    const k = {
      u, pt, up,
      bx(mat, a0, b0, c0, a1, b1, c1, rad = 0) {
        const p = pt(a0, b0, c0), q = pt(a1, b1, c1);
        const sx = Math.abs(q.x - p.x), sy = Math.abs(q.y - p.y), sz = Math.abs(q.z - p.z);
        const g = rad > 0 ? new RoundedBoxGeometry(sx, sy, sz, rad >= 0.05 ? 2 : 1, Math.min(rad * FT, Math.min(sx, sy, sz) * 0.49))
          : new THREE.BoxGeometry(sx, sy, sz);
        g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
        return push(mat, g);
      },
      /** box [w (east / right), h, d] standing on point A, turned by yaw about the vertical; off = offset in its own frame */
      obx(mat, s, A, yaw = 0, off = [0, 0, 0], rad = 0) {
        const g = rad > 0 ? new RoundedBoxGeometry(s[0] * FT, s[1] * FT, s[2] * FT, 1, rad * FT) : new THREE.BoxGeometry(s[0] * FT, s[1] * FT, s[2] * FT);
        g.translate(off[0] * FT, off[1] * FT, off[2] * FT); g.rotateY(yaw);
        const p = pt(...A); g.translate(p.x, p.y + s[1] * FT / 2, p.z);
        return push(mat, g);
      },
      /** cylinder / cone between two points (radius r at A, r1 at B) */
      tube(mat, A, Bp, r, seg = 8, r1 = r, open = false) {
        const a = pt(...A), b = pt(...Bp), d = b.clone().sub(a), len = d.length();
        const g = new THREE.CylinderGeometry(r1 * FT, r * FT, len, seg, 1, open);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
        g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        return push(mat, g);
      },
      vt(mat, A, h, r, seg = 8, r1 = r) { return k.tube(mat, A, up(A, h), r, seg, r1); },
      ball(mat, A, r, seg = 8) {
        const g = new THREE.SphereGeometry(r * FT, seg, Math.max(5, (seg * 0.6) | 0)); const p = pt(...A); g.translate(p.x, p.y, p.z);
        return push(mat, g);
      },
      pipe(mat, pts, r, seg = 8) {
        for (let i = 0; i < pts.length - 1; i++) { k.tube(mat, pts[i], pts[i + 1], r, seg); if (i) k.ball(mat, pts[i], r * 1.02, seg); }
      },
      hose(mat, pts, r, n = 24, seg = 7) {
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => pt(...p))), n, r * FT, seg, false);
        return push(mat, g);
      },
      /** box of length |AB| along AB, `w` wide (horizontal, perpendicular to AB), `t` thick */
      slab(mat, A, Bp, w, t, rad = 0) {
        const a = pt(...A), b = pt(...Bp), d = b.clone().sub(a), len = d.length(); d.normalize();
        const xa = new THREE.Vector3().crossVectors(d, UP); if (xa.lengthSq() < 1e-8) xa.set(1, 0, 0); xa.normalize();
        const za = new THREE.Vector3().crossVectors(xa, d);
        const g = rad > 0 ? new RoundedBoxGeometry(w * FT, len, t * FT, 1, Math.min(rad * FT, t * FT * 0.49)) : new THREE.BoxGeometry(w * FT, len, t * FT);
        g.applyMatrix4(new THREE.Matrix4().makeBasis(xa, d, za).setPosition(a.add(b).multiplyScalar(0.5)));
        return push(mat, g);
      },
      /** vertical lathe: profile [[radius, height], ...] going UP the outside (and down the inside) */
      lathe(mat, prof, A, seg = 16, sx = 1, sz = 1) {
        const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r * FT, h * FT)), seg);
        if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
        const p = pt(...A); g.translate(p.x, p.y, p.z);
        return push(mat, g);
      },
      /** open curved patch of a vertical cylinder (labels, bands). theta 0 = front / south, +PI/2 = right / east */
      band(mat, A, r, h, th0 = 0, len = PI * 2, seg = 8) {
        const g = new THREE.CylinderGeometry(r * FT, r * FT, h * FT, seg, 1, true, th0, len);
        const p = pt(...A); g.translate(p.x, p.y + h * FT / 2, p.z);
        return push(mat, g);
      },
      /** convex solid lofted between two polygons with the same vertex count */
      loft(mat, A, Bp) {
        const a = A.map(p => pt(...p)), b = Bp.map(p => pt(...p)), n = a.length, pos = [];
        const cen = new THREE.Vector3(); for (const p of a) cen.add(p); for (const p of b) cen.add(p); cen.multiplyScalar(0.5 / n);
        const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cc = new THREE.Vector3();
        const tri = (p, q, r) => {
          e1.subVectors(q, p); e2.subVectors(r, p); e1.cross(e2);
          cc.copy(p).add(q).add(r).multiplyScalar(1 / 3).sub(cen);
          if (e1.dot(cc) < 0) { const t = q; q = r; r = t; }
          pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
        };
        for (let i = 1; i < n - 1; i++) { tri(a[0], a[i], a[i + 1]); tri(b[0], b[i], b[i + 1]); }
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(a[i], a[j], b[j]); tri(a[i], b[j], b[i]); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        return push(mat, g);
      },
      /** raw geometry authored in native feet (x right/east, y up, z front/south), moved to point A */
      geo(mat, g, A) { g.scale(FT, FT, FT); const p = pt(...A); g.translate(p.x, p.y, p.z); return push(mat, g); },
      /** separate (textured) flat mesh facing the front — local mode only */
      flat(mat, g, A) { const m = new THREE.Mesh(g, mat); m.position.copy(pt(...A)); m.receiveShadow = true; m.userData.keep = true; u.add(m); return m; },
      done(cast = true) {
        for (const [mat, list] of groups) {
          const non = list.some(g => !g.index);
          const src = non ? list.map(g => (g.index ? g.toNonIndexed() : g)) : list;
          const geo = src.length > 1 ? mergeGeometries(src, false) : src[0];
          if (!geo) throw new Error('boh: merge failed in ' + name);
          const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; u.add(m);
        }
        root.add(u); return u;
      },
    };
    return k;
  }
  // d = stand-off (ft) along `facing`, so wall-mounted pieces sit on the shell's finish skin, not inside it
  const DIR = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] };
  const K = (name, stage, anim, x, y, facing, z = 0, d = 0) => kit(name, stage, anim, x + DIR[facing][0] * d, y + DIR[facing][1] * d, facing, z, false);
  // finish-skin thicknesses used by shell.js (tile to 5', full-height FOH clay plaster, painted BOH walls)
  const SK = { boh: 0.03, tile: 0.045, tileCap: 0.062, foh: 0.052, frame: 0.12 };
  const KP = (name, stage, anim, x, y, z = 0) => kit(name, stage, anim, x, y, 'S', z, true);
  const rect4 = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];

  // =====================================================================================================
  // RESTROOM FIXTURES (local mode: origin on the wall face, +f into the room, +r = viewer's right)
  // =====================================================================================================
  function toilet(name, t, ada) {
    const k = K(name, 'fixture', 'rise', t.x, t.y, t.facing, 0, SK.tile + 0.005);
    const H = ada ? 1.38 : 1.22;            // rim; seat top = H + 0.08  (ADA: 17.5")
    const fc = 1.5, sz = 1.36, lev = -1;    // bowl centre, elongation, flush lever on the open (wide) side
    k.bx(P, -0.68, H - 0.05, 0.04, 0.68, H + 1.15, 0.66, 0.06);            // tank
    k.bx(P, -0.71, H + 1.15, 0.02, 0.71, H + 1.24, 0.69, 0.035);           // tank lid
    k.bx(P, -0.3, 0, 0.3, 0.3, H - 0.1, 1.1, 0.08);                         // trapway column
    k.bx(P, -0.45, H - 0.28, 0.55, 0.45, H, 1.0, 0.06);                     // rear deck
    k.lathe(P, [[0.37, 0], [0.37, 0.1], [0.3, 0.32], [0.3, H - 0.6]], [0, 0, 1.4], 16, 0.9, 1.45);   // skirted base
    k.lathe(P, [[0.28, H - 0.64], [0.42, H - 0.46], [0.54, H - 0.22], [0.585, H - 0.04], [0.585, H], [0.5, H],
      [0.46, H - 0.07], [0.4, H - 0.3], [0.2, H - 0.5], [0, H - 0.52]], [0, 0, fc], 20, 1, sz);      // bowl, in + out
    k.lathe(0x8fa6ad, [[0.27, H - 0.42], [0, H - 0.42]], [0, 0, fc], 14, 1, sz);                      // water
    const ring = new THREE.Shape(); ring.absellipse(0, 0, 0.6, 0.8, 0, PI * 2, false);
    const hole = new THREE.Path(); hole.absellipse(0, 0, 0.37, 0.54, 0, PI * 2, true); ring.holes.push(hole);
    const seat = new THREE.ExtrudeGeometry(ring, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 18 });
    seat.rotateX(-PI / 2); k.geo(P, seat, [0, H + 0.015, fc]);
    const lidS = new THREE.Shape(); lidS.absellipse(0, 0.75, 0.58, 0.75, 0, PI * 2, false);
    const lid = new THREE.ExtrudeGeometry(lidS, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 18 });
    lid.rotateX(-0.07); k.geo(P, lid, [0, H + 0.09, 0.77]);                                            // lid up, leaning on the tank
    for (const s of [-1, 1]) { k.tube(CH, [s * 0.3, H + 0.07, 0.74], [s * 0.14, H + 0.07, 0.74], 0.035, 8); k.ball(P, [s * 0.34, 0.03, 1.25], 0.05, 6); }
    k.tube(CH, [lev * 0.48, H + 0.95, 0.66], [lev * 0.48, H + 0.95, 0.69], 0.06, 12);                  // flush lever
    k.tube(CH, [lev * 0.48, H + 0.95, 0.705], [lev * 0.2, H + 0.93, 0.73], 0.02, 8);
    k.ball(CH, [lev * 0.2, H + 0.93, 0.73], 0.035, 8);
    k.tube(CH, [lev * 0.5, 0.55, 0], [lev * 0.5, 0.55, 0.02], 0.09, 12);                               // supply stop
    k.tube(CH, [lev * 0.5, 0.55, 0.02], [lev * 0.5, 0.55, 0.16], 0.03, 8);
    k.ball(CH, [lev * 0.5, 0.55, 0.16], 0.045, 8);
    k.tube(CH, [lev * 0.5, 0.55, 0.16], [lev * 0.5, H - 0.05, 0.3], 0.015, 6);
    return k.done();
  }

  function sink(name, s, R) {                 // wall-hung lavatory, rim at R, open knee space below
    const k = K(name, 'fixture', 'rise', s.x, s.y, s.facing, 0, SK.tile + 0.005);
    const w = 0.8, d = 1.5, cr = 0.38, by = 0.88;
    const sh = new THREE.Shape();
    sh.moveTo(-w, 0.02); sh.lineTo(w, 0.02); sh.lineTo(w, d - cr); sh.absarc(w - cr, d - cr, cr, 0, PI / 2, false);
    sh.lineTo(-w + cr, d); sh.absarc(-w + cr, d - cr, cr, PI / 2, PI, false); sh.lineTo(-w, 0.02);
    const hole = new THREE.Path(); hole.absellipse(0, by, 0.6, 0.44, 0, PI * 2, true); sh.holes.push(hole);
    const rim = new THREE.ExtrudeGeometry(sh, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 14 });
    rim.rotateX(PI / 2); k.geo(P, rim, [0, R - 0.02, 0]);
    const hemi = () => new THREE.SphereGeometry(1, 18, 6, 0, PI * 2, PI / 2, PI / 2);
    k.geo(P, hemi().scale(0.7, 0.42, 0.52), [0, R - 0.14, by]);              // underside of the bowl
    k.geo(P, flipGeo(hemi()).scale(0.6, 0.38, 0.44), [0, R - 0.1, by]);      // inside of the bowl
    k.bx(P, -0.8, R - 0.17, 0, 0.8, R + 0.2, 0.07, 0.03);                    // upstand at the wall
    k.bx(P, -0.5, R - 0.62, 0, 0.5, R - 0.15, 0.3, 0.05);                    // carrier shroud
    k.vt(CH, [0, R, 0.24], 0.03, 0.13, 14);                                  // lever faucet
    k.vt(CH, [0, R + 0.03, 0.24], 0.27, 0.07, 12);
    k.ball(CH, [0, R + 0.3, 0.24], 0.07, 10);
    k.tube(CH, [0, R + 0.2, 0.26], [0, R + 0.3, 0.66], 0.038, 10);
    k.tube(CH, [0, R + 0.31, 0.66], [0, R + 0.23, 0.67], 0.042, 10);
    k.slab(CH, [0, R + 0.3, 0.24], [0, R + 0.54, 0.12], 0.07, 0.03, 0.01);
    k.vt(CH, [0, R - 0.478, by], 0.008, 0.07, 12);                           // drain
    k.tube(CH, [0, R - 0.95, by], [0, R - 0.5, by], 0.045, 8);               // tailpiece
    k.pipe(P, [[0, R - 0.9, by], [0, R - 1.22, by], [0, R - 1.22, 0.6], [0, R - 1.02, 0.6], [0, R - 1.02, 0.03]], 0.06, 10);  // insulated trap cover
    k.tube(CH, [0, R - 1.02, 0], [0, R - 1.02, 0.03], 0.12, 14);
    for (const q of [-1, 1]) {
      k.tube(CH, [q * 0.35, R - 1.15, 0], [q * 0.35, R - 1.15, 0.02], 0.08, 12);
      k.tube(CH, [q * 0.35, R - 1.15, 0.02], [q * 0.35, R - 1.15, 0.16], 0.03, 8);
      k.ball(CH, [q * 0.35, R - 1.15, 0.16], 0.045, 8);
      k.pipe(P, [[q * 0.35, R - 1.15, 0.16], [q * 0.35, R - 0.75, 0.18], [q * 0.14, R - 0.45, 0.26]], 0.025, 8);
    }
    return k.done();
  }

  function mirror(name, x, y, facing, zc, w, h) {
    const k = K(name, 'decor', 'pop', x, y, facing, zc, SK.tileCap), t = 0.05;
    k.bx(M.mirror, -w / 2 + t / 2, -h / 2 + t / 2, 0.01, w / 2 - t / 2, h / 2 - t / 2, 0.04);
    k.bx(BR, -w / 2, -h / 2, 0, -w / 2 + t, h / 2, 0.07); k.bx(BR, w / 2 - t, -h / 2, 0, w / 2, h / 2, 0.07);
    k.bx(BR, -w / 2, h / 2 - t, 0, w / 2, h / 2, 0.07); k.bx(BR, -w / 2, -h / 2, 0, w / 2, -h / 2 + t, 0.07);
    return k.done(false);
  }
  function vanityLight(name, x, y, facing, z) {     // emissive only — lighting.js owns the real light
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.boh);
    k.bx(BR, -0.7, -0.1, 0, 0.7, 0.1, 0.05, 0.02);
    for (const s of [-1, 1]) { k.tube(BR, [s * 0.45, 0, 0.05], [s * 0.45, 0, 0.25], 0.025, 8); k.tube(BR, [s * 0.86, 0, 0.25], [s * 0.78, 0, 0.25], 0.085, 12); }
    k.tube(M.ledWarm, [-0.78, 0, 0.25], [0.78, 0, 0.25], 0.07, 12);
    return k.done(false);
  }
  function soap(name, x, y, facing, z) {
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.tile);
    k.bx(WHITE, -0.17, -0.3, 0, 0.17, 0.3, 0.27, 0.05);
    k.bx(0x4a5055, -0.1, -0.02, 0.265, 0.1, 0.2, 0.278);
    k.bx(0x3a3d40, -0.13, -0.33, 0.12, 0.13, -0.2, 0.3, 0.02);
    return k.done(false);
  }
  function towelDisp(name, x, y, facing, z) {
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.tile);
    k.bx(ST, -0.46, -0.6, 0, 0.46, 0.6, 0.33, 0.03);
    k.bx(DARK, -0.33, -0.612, 0.06, 0.33, -0.59, 0.27);
    k.bx(PAPER, -0.25, -0.8, 0.15, 0.25, -0.6, 0.165);
    k.bx(DARK, -0.03, 0.4, 0.325, 0.03, 0.46, 0.338);
    return k.done(false);
  }
  function bin(name, x, y) {
    const k = K(name, 'decor', 'rise', x, y, 'S');
    k.lathe(ST, [[0, 0], [0.4, 0], [0.42, 0.03], [0.46, 1.9], [0.43, 1.9], [0.4, 0.1], [0, 0.1]], [0, 0, 0], 18);
    k.lathe(DARK, [[0.468, 1.62], [0.472, 1.93], [0.42, 1.93], [0.4, 1.2], [0, 1.15]], [0, 0, 0], 18);
    k.ball(PAPER, [0.1, 1.25, 0.05], 0.16, 6);
    return k.done();
  }
  function tpHolder(name, x, y, facing, z) {
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.tile);
    k.bx(CH, -0.5, -0.07, 0, 0.5, 0.07, 0.03);
    for (const s of [-0.47, 0, 0.47]) k.tube(CH, [s, 0, 0.03], [s, 0, 0.26], 0.025, 8);
    k.tube(CH, [-0.47, 0, 0.24], [0.47, 0, 0.24], 0.02, 8);
    for (const s of [-1, 1]) k.tube(M.paper, [s * 0.05, 0, 0.24], [s * 0.42, 0, 0.24], s < 0 ? 0.19 : 0.15, 14);
    k.bx(M.paper, -0.42, -0.42, 0.42, -0.05, -0.02, 0.428);
    return k.done(false);
  }
  function hook(name, x, y, facing, z) {
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.tile);
    k.tube(CH, [0, 0, 0], [0, 0, 0.03], 0.09, 12);
    k.tube(CH, [0, 0, 0.03], [0, 0.02, 0.2], 0.025, 8);
    k.tube(CH, [0, 0.02, 0.2], [0, 0.13, 0.26], 0.025, 8);
    k.ball(CH, [0, 0.02, 0.2], 0.026, 8); k.ball(CH, [0, 0.13, 0.26], 0.04, 8);
    return k.done(false);
  }
  function grabBar(name, x, y, facing, z, len) {     // 1-1/2" stainless bar, 1-1/2" clear of the wall
    const k = K(name, 'fixture', 'pop', x, y, facing, z, SK.tile), h = len / 2, r = 0.0625, off = 0.19;
    k.tube(ST, [-h, 0, off], [h, 0, off], r, 10);
    for (const s of [-1, 1]) {
      k.ball(ST, [s * h, 0, off], r, 10); k.tube(ST, [s * h, 0, 0.02], [s * h, 0, off], r, 10);
      k.tube(ST, [s * h, 0, 0], [s * h, 0, 0.025], 0.13, 14);
    }
    return k.done(false);
  }

  const noticeTex = canvasTex(256, 192, (c, W, H) => {
    c.fillStyle = '#f2efe6'; c.fillRect(0, 0, W, H); c.fillStyle = '#24507a'; c.fillRect(0, 0, W, 52);
    c.fillStyle = '#f2efe6'; c.font = 'bold 30px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('NOTICE', W / 2, 28);
    c.fillStyle = '#1c1c1e'; c.font = 'bold 25px Arial, Helvetica, sans-serif'; c.fillText('EMPLOYEES MUST', W / 2, 92); c.fillText('WASH HANDS', W / 2, 124);
    c.font = '15px Arial, Helvetica, sans-serif'; c.fillText('before returning to work', W / 2, 160);
  });
  const noticeMat = new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.6 });
  function notice(name, x, y, facing, z) {
    const k = K(name, 'decor', 'pop', x, y, facing, z, SK.tile);
    k.bx(WHITE, -0.34, -0.26, 0, 0.34, 0.26, 0.012);
    k.flat(noticeMat, new THREE.PlaneGeometry(0.64 * FT, 0.48 * FT), [0, 0, 0.014]);
    return k.done(false);
  }

  // ---- 1. A.D.A. restroom
  {
    const [x0, y0, x1, y1] = room('ada'), a = B.ada;
    toilet('adaToilet', a.toilet, true);
    grabBar('adaGrabSide', x0 + 2.75, y1, 'S', 2.83, 3.5);                 // 42" side bar, 12"..54" from the rear wall
    grabBar('adaGrabRear', x0, a.toilet.y - 0.5, 'E', 2.83, 3.0);          // 36" rear bar, 12" / 24" about the centreline
    sink('adaSink', a.sink, 2.83);                                         // rim 34"
    mirror('adaMirror', x0, a.sink.y, 'E', 4.63, 1.6, 2.6);                // reflecting edge at 40"
    vanityLight('adaVanityLight', x0, a.sink.y, 'E', 6.35);
    soap('adaSoap', x0, a.sink.y + 1.15, 'E', 3.6);
    notice('adaNotice', x0, a.sink.y + 1.25, 'E', 4.55);
    // towels + bin by the door, in the NE corner: outside the 60" turning circle, the 30"x48" lavatory space and the toilet clearance
    towelDisp('adaTowels', x1, y1 - 1.6, 'W', 4.3);
    bin('adaBin', x1 - 0.52, y1 - 1.6);
    tpHolder('adaTP', x0 + 3.0, y1, 'S', 1.9);
    hook('adaHook', x1, y0 + 0.65, 'W', 4.0);
  }
  // ---- 2. existing unisex restroom: L-shaped, lavatory on the east wall of the wide south end, toilet at the north end,
  {
    const [x0, y0, , y1] = room('wc'), al = room('wcAlcove'), w = B.wc, s = w.sink;
    toilet('wcToilet', w.toilet, false);
    sink('wcSink', s, 2.75);
    mirror('wcMirror', s.x, s.y, s.facing, 4.7, 1.5, 2.3);
    vanityLight('wcVanityLight', s.x, s.y, s.facing, 6.25);
    soap('wcSoap', s.x, s.y - 1.03, s.facing, 3.7);
    notice('wcNotice', (al[0] + al[2]) / 2, y0, 'N', 4.6);
    const tx = (x0 + s.x - 1.5) / 2;                                        // middle of the south wall
    towelDisp('wcTowels', tx, y0, 'N', 4.3);
    bin('wcBin', tx, y0 + 0.57);
    tpHolder('wcTP', x0 + 2.9, y1, 'S', 2.0);
    hook('wcHook', x0, w.toilet.y - 2.6, 'E', 4.6);

  }

  // ---------------- E11: electric tank water heater (20" jacket in a 24" drain pan). Owner: back in the rear alcove,
  // where the first drawing had it. It stands against the alcove's south wall and is strapped to it.
  function waterHeater(wh, y0) {
    const wx = wh.x, wy = wh.y, R = wh.r, hh = wh.h, tr = R - 0.14;
    const TOP = 9.0 + 0.04;                           // shell.js puts a 9' lid over the non-FOH rooms; risers stop just inside it
    const F = PI * 0.75;                              // the front (labels, element covers) faces north-east, into the room
    const at = (th, r, z) => [wx + Math.sin(th) * r, wy - Math.cos(th) * r, z];
    const JK = 0x9aa1a5, CAP = 0x33373a, GALV = 0xa9adb0;
    {
      const k = KP('waterHeater', 'fixture', 'rise', wx, wy);
      k.lathe(ST, [[0, 0], [R - 0.01, 0], [R - 0.01, 0.2], [R - 0.04, 0.2], [R - 0.04, 0.03], [0, 0.03]], [wx, wy, 0], 24);        // drain pan
      for (let i = 0; i < 3; i++) k.vt(CAP, at(i * 2.094 + 0.5, 0.55, 0.03), 0.2, 0.07, 8);
      k.lathe(JK, [[0, 0.22], [tr - 0.02, 0.22], [tr, 0.25], [tr, hh - 0.14], [tr - 0.03, hh - 0.08], [0, hh - 0.08]], [wx, wy, 0], 24);   // jacket
      k.lathe(CAP, [[tr + 0.008, hh - 0.34], [tr + 0.008, hh - 0.1], [tr - 0.03, hh - 0.04], [0.25, hh - 0.01], [0, hh - 0.01]], [wx, wy, 0], 24);   // top pan
      k.band(CAP, [wx, wy, 0.25], tr + 0.008, 0.32, 0, PI * 2, 24);                                                                // base ring
      for (const z of [0.95, 3.15]) {                                                                                              // element / thermostat covers
        k.obx(CAP, [0.52, 0.62, 0.06], [wx, wy, z], F, [0, 0, tr - 0.015]);
        k.obx(WHITE, [0.3, 0.1, 0.006], [wx, wy, z + 0.42], F, [0, 0, tr + 0.017]);
        for (const q of [-0.21, 0.21]) k.obx(GALV, [0.035, 0.035, 0.01], [wx, wy, z + 0.05], F, [q, 0, tr + 0.018]);
      }
      k.band(0xe2c21a, [wx, wy, 2.0], tr + 0.006, 0.78, F + 0.42, 0.5, 5); k.band(DARK, [wx, wy, 2.52], tr + 0.009, 0.16, F + 0.47, 0.4, 4);   // EnergyGuide
      k.band(WHITE, [wx, wy, 1.95], tr + 0.006, 0.8, F - 0.95, 0.52, 5); k.band(DARK, [wx, wy, 2.56], tr + 0.009, 0.1, F - 0.9, 0.42, 4);       // rating plate
      k.band(0x1f3a5a, [wx, wy, 4.2], tr + 0.006, 0.32, F - 0.4, 0.8, 6); k.band(WHITE, [wx, wy, 4.31], tr + 0.009, 0.09, F - 0.25, 0.5, 4);    // badge
      for (const z of [1.68, 3.9]) {                                                                                               // seismic straps to the west wall
        k.band(GALV, [wx, wy, z], tr + 0.012, 0.1, 0, PI * 2, 24);
        for (const q of [-1, 1]) {
          const xx = wx + q * (tr + 0.014), yv = y0 + SK.boh;
          k.slab(GALV, [xx, wy, z + 0.05], [xx, yv, z + 0.05], 0.012, 0.1);
          k.bx(GALV, xx - 0.09, yv - 0.005, z - 0.03, xx + 0.09, yv + 0.02, z + 0.13); k.ball(CAP, [xx, yv + 0.02, z + 0.05], 0.028, 6);
        }
      }
      k.tube(BRASSY, at(F, tr - 0.02, 0.66), at(F, tr + 0.16, 0.66), 0.04, 8); k.tube(BRASSY, at(F, tr + 0.16, 0.66), at(F, tr + 0.2, 0.66), 0.055, 8);   // drain valve
      k.vt(BRASSY, at(F, tr + 0.08, 0.66), 0.12, 0.02, 6); k.ball(RED, at(F, tr + 0.08, 0.8), 0.045, 6);
      k.done();
    }
    {
      const k = KP('whPipes', 'fixture', 'rise', wx, wy), c = [wx - 0.26, wy + 0.26], h = [wx + 0.26, wy - 0.26], th = PI * 0.92;
      [c, h].forEach(([x, y], i) => {
        k.vt(BRASSY, [x, y, hh - 0.04], 0.2, 0.055, 8);                                                                            // dielectric nipple
        k.vt(BRASSY, [x, y, hh + 0.16], 0.07, 0.075, 6); k.vt(COPPER, [x, y, hh + 0.23], 0.9, 0.05, 8); k.vt(BRASSY, [x, y, hh + 1.13], 0.07, 0.075, 6);   // flex connector
        k.vt(COPPER, [x, y, hh + 1.2], TOP - hh - 1.2, 0.035, 8);                                                                  // riser into the ceiling
        k.band(i ? RED : BLUE, [x, y, 7.75], 0.04, 0.12, 0, PI * 2, 8);
        k.vt(CH, [x, y, 8.975], 0.025, 0.1, 12);                                                                                   // escutcheon at the lid
      });
      k.ball(BRASSY, [c[0], c[1], 6.6], 0.08, 8); k.slab(BLUE, [c[0] + 0.02, c[1] + 0.09, 6.62], [c[0] + 0.34, c[1] + 0.09, 6.68], 0.06, 0.02);   // cold shut-off
      k.pipe(COPPER, [[c[0], c[1], 7.15], [c[0], c[1] + 0.55, 7.15], [c[0], c[1] + 0.55, 7.36]], 0.03, 8);                         // expansion tank
      k.lathe(0x5f7f96, [[0, 0], [0.22, 0.02], [0.3, 0.12], [0.3, 0.9], [0.22, 1.0], [0, 1.02]], [c[0], c[1] + 0.55, 7.34], 14);
      k.tube(BRASSY, at(th, tr - 0.02, 4.45), at(th, tr + 0.1, 4.45), 0.06, 8);                                                    // T&P relief valve
      k.vt(BRASSY, at(th, tr + 0.03, 4.45), 0.15, 0.035, 6); k.tube(GALV, at(th, tr - 0.02, 4.63), at(th, tr + 0.2, 4.6), 0.015, 5);
      k.ball(BRASSY, at(th, tr + 0.08, 4.45), 0.045, 8); k.tube(COPPER, at(th, tr + 0.08, 4.45), at(th, tr + 0.08, 0.38), 0.03, 8);   // its drain line, ending over the pan
      k.done(false);
    }
    {                                                   // fused disconnect on the south wall, EMT up, flexible whip to the heater
      const yw = y0 + SK.boh, bx0 = wx + R + 0.04, jx = wx + 0.47, jy = wy - 0.47, k = KP('whDisconnect', 'fixture', 'rise', bx0 + 0.22, y0 + 0.15);
      k.bx(GREY, bx0, y0, 5.4, bx0 + 0.45, yw + 0.28, 6.1, 0.012);
      k.bx(0x9a9ea1, bx0 + 0.03, yw + 0.27, 5.44, bx0 + 0.42, yw + 0.3, 6.06);
      k.bx(DARK, bx0 + 0.45, yw + 0.1, 5.8, bx0 + 0.5, yw + 0.17, 6.08, 0.01);                                                     // pull handle
      k.bx(WHITE, bx0 + 0.1, yw + 0.3, 5.82, bx0 + 0.35, yw + 0.305, 5.95); k.bx(0xd9a514, bx0 + 0.1, yw + 0.3, 5.55, bx0 + 0.35, yw + 0.305, 5.7);
      k.vt(ST, [bx0 + 0.22, yw + 0.12, 6.1], TOP - 6.1, 0.04, 8); k.vt(ST, [bx0 + 0.22, yw + 0.12, 6.1], 0.08, 0.06, 8);
      k.bx(ST, bx0 + 0.13, y0, 7.6, bx0 + 0.31, yw + 0.17, 7.66);
      k.bx(CAP, jx - 0.1, jy - 0.1, hh - 0.03, jx + 0.1, jy + 0.1, hh + 0.09, 0.01);                                               // junction cover on the tank top
      k.vt(GALV, [bx0 + 0.12, yw + 0.14, 5.32], 0.08, 0.05, 6); k.vt(GALV, [jx, jy, hh + 0.09], 0.07, 0.05, 6);
      k.hose(0x7d8184, [[bx0 + 0.12, yw + 0.14, 5.34], [bx0 + 0.08, yw + 0.2, 5.1], [bx0 - 0.16, yw + 0.5, 5.2], [jx + 0.1, jy - 0.1, 5.4], [jx, jy, hh + 0.14]], 0.035, 20, 6);
      k.done(false);
    }
  }

  // 12-bottle wine carton (label on its west face at yaw 0) — used in the office and the storage room
  const brand = [0x6b2f25, 0x24405a, 0x1f3a34, 0x222325, 0x8a6a2a];
  function caseBox(k, x, y, z, yaw = (rnd() - 0.5) * 0.08) {
    k.obx(M.cardboard, [1.15, 1.02, 0.9], [x, y, z], yaw);
    k.obx(0xbfa77a, [1.15, 0.006, 0.17], [x, y, z + 1.02], yaw);
    k.obx(PAPER, [0.01, 0.42, 0.5], [x, y, z + 0.3], yaw, [-0.578, 0, 0]);
    k.obx(brand[(rnd() * brand.length) | 0], [0.012, 0.13, 0.4], [x, y, z + 0.5], yaw, [-0.581, 0, 0]);
  }

  // =====================================================================================================
  // 3. OFFICE (plan mode unless noted).  The door swings in over x 3.2..6.2, y 38..41 — nothing stands there.
  //    The owner moved the ice machine E8 (south-east corner) and the floor mop sink E10 (north-west corner) in here.
  // =====================================================================================================
  {
    const of = room('office'), yS = of[1], O = B.office;         // west face x = of[0], south face y = yS
    const xw = of[0] + SK.boh, xe = of[2] - SK.boh, ysw = yS + SK.boh, yn = of[3] - SK.boh;    // finished wall faces
    const [dx0, dy0, dx1, dy1] = O.desk.rect, dh = O.desk.h;
    if (dy0 - yS > 1.1) {                               // a delivery waiting to be checked in: wine cartons in the dead corner south of the desk
      const x = dx1 - 0.7, y = ysw + 0.52, k = KP('officeCases', 'decor', 'rise', x, y);
      caseBox(k, x, y, 0, PI + 0.03); caseBox(k, x - 0.02, y + 0.01, 1.02, PI - 0.05); caseBox(k, x + 0.01, y, 2.04, PI + 0.06);
      k.done();
    }
    // ---------------- desk + contents
    {
      const k = KP('desk', 'furniture', 'rise', (dx0 + dx1) / 2, (dy0 + dy1) / 2);
      k.bx(M.walnut, dx0 + 0.01, dy0, dh - 0.13, dx1, dy1, dh, 0.02);
      k.bx(M.walnut, dx0 + 0.01, dy0 + 0.2, dh - 0.4, dx0 + 0.07, dy1 - 0.2, dh - 0.13);       // wall cleat
      for (const y of [dy0 + 0.1, dy1 - 0.1]) {
        k.bx(BM, dx0, y - 0.035, dh - 1.35, dx0 + 0.07, y + 0.035, dh - 0.13);
        k.bx(BM, dx0, y - 0.035, dh - 0.2, dx1 - 0.25, y + 0.035, dh - 0.13);
        k.slab(BM, [dx0 + 0.05, y, dh - 1.3], [dx1 - 0.4, y, dh - 0.18], 0.07, 0.05);
      }
      k.done();
    }
    {
      const yc = B.office.chair.y, lx0 = 0.78, lx1 = 1.55, k = KP('laptop', 'decor', 'pop', 1.15, yc, dh);
      k.bx(0x9a9da1, lx0, yc - 0.53, dh, lx1, yc + 0.53, dh + 0.045, 0.012);
      k.bx(DARK, lx0 + 0.12, yc - 0.45, dh + 0.045, lx1 - 0.3, yc + 0.45, dh + 0.05);
      k.bx(0x77797c, lx1 - 0.24, yc - 0.2, dh + 0.045, lx1 - 0.04, yc + 0.2, dh + 0.048);
      const A = [lx0 + 0.01, dh + 0.04], Bq = [lx0 - 0.18, dh + 0.74], Ls = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]);
      const d = [(Bq[0] - A[0]) / Ls, (Bq[1] - A[1]) / Ls], n = [d[1], -d[0]];
      k.slab(0x9a9da1, [A[0], yc, A[1]], [Bq[0], yc, Bq[1]], 1.06, 0.03);
      k.slab(M.screen, [A[0] + d[0] * 0.04 + n[0] * 0.018, yc, A[1] + d[1] * 0.04 + n[1] * 0.018],
        [Bq[0] - d[0] * 0.04 + n[0] * 0.018, yc, Bq[1] - d[1] * 0.04 + n[1] * 0.018], 0.98, 0.006);
      k.done(false);
    }
    {
      const k = KP('safe', 'furniture', 'rise', 0.9, dy0 + 0.85);
      k.bx(0x2a2d30, 0.25, dy0 + 0.25, 0.02, 1.55, dy0 + 1.45, 1.45, 0.03);
      k.bx(0x34383c, 1.55, dy0 + 0.33, 0.1, 1.59, dy0 + 1.37, 1.37);
      for (const z of [0.3, 1.15]) k.vt(0x34383c, [1.57, dy0 + 1.4, z], 0.16, 0.03, 6);         // hinges
      k.tube(BR, [1.59, dy0 + 1.05, 0.85], [1.64, dy0 + 1.05, 0.85], 0.1, 16); k.tube(BR, [1.64, dy0 + 1.05, 0.85], [1.68, dy0 + 1.05, 0.85], 0.05, 12);
      k.tube(BR, [1.59, dy0 + 0.62, 0.85], [1.67, dy0 + 0.62, 0.85], 0.04, 10); k.tube(BR, [1.67, dy0 + 0.62, 0.7], [1.67, dy0 + 0.62, 1.0], 0.02, 8);
      k.done();
    }
    {
      const k = KP('deskPapers', 'decor', 'pop', 1.0, dy0 + 0.7, dh);
      k.bx(0x6b2f25, 0.15, dy0 + 0.2, dh, 1.1, dy0 + 1.15, dh + 0.16, 0.012);                  // binders, flat
      k.bx(0x24405a, 0.2, dy0 + 0.28, dh + 0.16, 1.12, dy0 + 1.2, dh + 0.3, 0.012);
      k.obx(PAPER, [0.72, 0.02, 0.93], [1.5, dy0 + 0.7, dh], 0.12);                            // loose paperwork
      k.obx(0xe9e4d6, [0.72, 0.012, 0.93], [1.46, dy0 + 0.78, dh + 0.02], -0.2);
      k.obx(0xd8c66a, [0.25, 0.008, 0.25], [1.5, dy0 + 0.62, dh + 0.032], 0.3);
      const mx = 0.86, my = dy1 - 0.33, cy = dy1 - 0.42;
      k.vt(0x1f3a34, [mx, my, dh], 0.32, 0.12, 12);                                            // mug of pens
      for (let i = 0; i < 4; i++) k.tube([DARK, RED, BLUE, 0xe9e4d6][i], [mx - 0.02 + i * 0.02, my - 0.02 + (i % 2) * 0.05, dh + 0.1], [mx - 0.08 + i * 0.05, my - 0.05 + (i % 2) * 0.1, dh + 0.62], 0.014, 5);
      k.obx(DARK, [0.34, 0.045, 0.55], [1.45, cy, dh], -0.15);                                 // calculator
      k.obx(0x9a9da1, [0.26, 0.01, 0.3], [1.45, cy, dh + 0.045], -0.15, [0, 0, 0.09]);
      k.obx(0x6f8796, [0.26, 0.012, 0.14], [1.45, cy, dh + 0.045], -0.15, [0, 0, -0.17]);
      k.done(false);
    }
    {
      const lx = 0.4, ly = dy1 - 0.42, k = KP('taskLamp', 'decor', 'pop', lx, ly, dh);
      k.vt(BM, [lx, ly, dh], 0.06, 0.22, 16); k.tube(BM, [lx, ly, dh + 0.06], [lx - 0.14, ly, dh + 1.0], 0.025, 6);
      k.ball(BM, [lx - 0.14, ly, dh + 1.0], 0.04, 8); k.tube(BM, [lx - 0.14, ly, dh + 1.0], [lx + 0.5, ly - 0.25, dh + 1.55], 0.025, 6);
      k.ball(BM, [lx + 0.5, ly - 0.25, dh + 1.55], 0.045, 8);
      k.tube(BM, [lx + 0.47, ly - 0.24, dh + 1.59], [lx + 0.7, ly - 0.35, dh + 1.3], 0.08, 12, 0.21);
      k.ball(M.bulb, [lx + 0.69, ly - 0.345, dh + 1.31], 0.09, 10);                            // emissive bulb only
      k.done(false);
    }
    {
      const c = B.office.chair, sh = c.seatH, k = K('officeChair', 'furniture', 'rise', c.x, c.y, c.facing), F = M.fabricCharcoal;
      k.u.rotation.y += 0.28;                                   // pushed back at an angle; everything stays within 1' of the centre (door swing)
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * PI * 2 + 0.3, x = Math.sin(a) * 0.8, z = Math.cos(a) * 0.8;
        k.tube(BM, [0, 0.3, 0], [x, 0.17, z], 0.04, 6); k.ball(BM, [x, 0.085, z], 0.085, 8);
      }
      k.vt(BM, [0, 0.2, 0], 0.25, 0.09, 10); k.vt(BM, [0, 0.45, 0], sh - 0.65, 0.05, 8);
      k.bx(BM, -0.4, sh - 0.24, -0.4, 0.4, sh - 0.17, 0.4); k.tube(BM, [0.38, sh - 0.21, 0.1], [0.72, sh - 0.25, 0.12], 0.02, 6);
      k.bx(F, -0.68, sh - 0.17, -0.6, 0.68, sh, 0.7, 0.07);
      k.slab(BM, [0, sh - 0.2, -0.42], [0, sh + 0.6, -0.64], 0.16, 0.05);
      k.slab(F, [0, sh + 0.4, -0.6], [0, sh + 1.55, -0.7], 1.1, 0.12, 0.05);
      k.done();
    }
    {
      const k = KP('officeShelf', 'furniture', 'pop', dx0, (dy0 + dy1) / 2, 5.6), y0 = dy0 + 0.3, y1 = dy1 - 0.3;
      k.bx(M.walnut, dx0 + 0.01, y0, 5.6, dx0 + 0.9, y1, 5.68, 0.015);
      for (const y of [y0 + 0.3, (y0 + y1) / 2, y1 - 0.3]) {
        k.bx(BM, dx0, y - 0.03, 5.1, dx0 + 0.05, y + 0.03, 5.6); k.bx(BM, dx0, y - 0.03, 5.54, dx0 + 0.8, y + 0.03, 5.6);
        k.slab(BM, [dx0 + 0.04, y, 5.15], [dx0 + 0.7, y, 5.56], 0.06, 0.04);
      }
      const cols = [0x24405a, 0x6b2f25, 0x2f5a3c, 0x222325, 0xc9c2b0, 0x8a6a2a, 0x24405a, 0x3a3d40, 0x6b2f25, 0xc9c2b0];
      let yy = y0 + 0.12;
      for (let i = 0; i < 10 && yy < y1 - 1.5; i++) {  // books stop short of the archive box
        const tk = 0.14 + rnd() * 0.1, hh = 0.92 + rnd() * 0.1;
        k.bx(cols[i], dx0 + 0.04, yy, 5.68, dx0 + 0.86, yy + tk, 5.68 + hh, 0.01);
        k.bx(PAPER, dx0 + 0.86, yy + 0.03, 6.08, dx0 + 0.866, yy + tk - 0.03, 6.36);
        yy += tk + 0.012;
      }
      k.bx(0x9a7448, dx0 + 0.06, y1 - 1.05, 5.68, dx0 + 0.85, y1 - 0.15, 6.28);                // archive box
      k.bx(PAPER, dx0 + 0.85, y1 - 0.8, 5.85, dx0 + 0.856, y1 - 0.4, 6.05);
      k.done(false);
    }
    {                                                   // cork board with the staff schedule
      const w = 2.9, h = 1.85, k = K('corkBoard', 'decor', 'pop', dx0, (dy0 + dy1) / 2, 'E', 4.12, SK.boh), fr = 0.07;
      k.bx(M.oak, -w / 2, -h / 2, 0, -w / 2 + fr, h / 2, 0.06); k.bx(M.oak, w / 2 - fr, -h / 2, 0, w / 2, h / 2, 0.06);
      k.bx(M.oak, -w / 2, h / 2 - fr, 0, w / 2, h / 2, 0.06); k.bx(M.oak, -w / 2, -h / 2, 0, w / 2, -h / 2 + fr, 0.06);
      const r2 = C.rng(99);
      const tex = canvasTex(512, 328, (c, W, H) => {
        c.fillStyle = '#a8824c'; c.fillRect(0, 0, W, H);
        for (let i = 0; i < 2600; i++) { c.fillStyle = r2() < 0.5 ? 'rgba(70,45,20,0.22)' : 'rgba(225,190,130,0.2)'; c.fillRect(r2() * W, r2() * H, 2, 2); }
        const sheet = (x, y, w2, h2, rot, col, fn) => {
          c.save(); c.translate(x + w2 / 2, y + h2 / 2); c.rotate(rot); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-w2 / 2 + 3, -h2 / 2 + 4, w2, h2);
          c.fillStyle = col; c.fillRect(-w2 / 2, -h2 / 2, w2, h2); if (fn) fn(-w2 / 2, -h2 / 2, w2, h2);
          c.fillStyle = '#b3201a'; c.beginPath(); c.arc(0, -h2 / 2 + 8, 4.5, 0, 7); c.fill(); c.restore();
        };
        const lines = n => (x, y, w2, h2) => { c.fillStyle = 'rgba(40,40,45,0.55)'; for (let i = 0; i < n; i++) c.fillRect(x + 10, y + 22 + i * 11, (w2 - 20) * (0.55 + r2() * 0.45), 3); };
        sheet(24, 28, 250, 190, -0.015, '#f3efe4', (x, y, w2, h2) => {
          c.fillStyle = '#1f3a34'; c.fillRect(x, y, w2, 30); c.fillStyle = '#f3efe4'; c.font = 'bold 19px Arial, Helvetica, sans-serif'; c.textBaseline = 'middle'; c.fillText('SCHEDULE', x + 12, y + 16);
          c.strokeStyle = 'rgba(30,30,30,0.5)'; c.lineWidth = 1;
          for (let i = 0; i <= 7; i++) { c.beginPath(); c.moveTo(x + 40 + i * 30, y + 30); c.lineTo(x + 40 + i * 30, y + h2); c.stroke(); }
          for (let j = 0; j <= 6; j++) { c.beginPath(); c.moveTo(x, y + 30 + j * 26.6); c.lineTo(x + w2, y + 30 + j * 26.6); c.stroke(); }
          const cc = ['#c9a25a', '#6b8f7a', '#8a5a4a', '#5f7f96'];
          for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) if (r2() < 0.55) { c.fillStyle = cc[(r2() * 4) | 0]; c.fillRect(x + 42 + i * 30, y + 33 + j * 26.6, 26, 20); }
        });
        sheet(300, 22, 110, 140, 0.04, '#efe9dc', lines(9));
        sheet(420, 40, 70, 70, -0.06, '#e2c94f', lines(3));
        sheet(296, 180, 96, 120, -0.03, '#f3efe4', (x, y, w2, h2) => { c.fillStyle = '#2f5a3c'; c.fillRect(x, y, w2, 22); lines(6)(x, y + 10, w2, h2); });
        sheet(404, 130, 86, 110, 0.05, '#d9b0a8', lines(6));
        sheet(60, 232, 130, 78, 0.02, '#e9e4d6', lines(4));
        sheet(206, 240, 70, 64, -0.05, '#9fc3cf', lines(3));
      });
      k.bx(0x8a6a3c, -w / 2 + 0.02, -h / 2 + 0.02, 0, w / 2 - 0.02, h / 2 - 0.02, 0.025);
      k.flat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), new THREE.PlaneGeometry((w - fr) * FT, (h - fr) * FT), [0, 0, 0.03]);
      k.done(false);
    }
    {                                                   // wall clock (south wall, over the coat rail)
      const k = K('officeClock', 'decor', 'pop', (dx1 + O.iceMaker.rect[0]) / 2, yS, 'N', 7.25, SK.boh);
      k.tube(BM, [0, 0, 0], [0, 0, 0.12], 0.55, 28);
      const tex = canvasTex(256, 256, (c, W) => {
        const o = W / 2; c.fillStyle = '#efe9dc'; c.beginPath(); c.arc(o, o, o, 0, 7); c.fill();
        c.strokeStyle = '#1a1a1a'; c.lineCap = 'round';
        for (let i = 0; i < 60; i++) { const a = i / 60 * PI * 2, r0 = i % 5 ? 112 : 100; c.lineWidth = i % 5 ? 2 : 6; c.beginPath(); c.moveTo(o + Math.sin(a) * r0, o - Math.cos(a) * r0); c.lineTo(o + Math.sin(a) * 120, o - Math.cos(a) * 120); c.stroke(); }
        c.fillStyle = '#1a1a1a'; c.font = 'bold 30px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        [[12, 0], [3, 1], [6, 2], [9, 3]].forEach(([n, q]) => c.fillText(String(n), o + Math.sin(q * PI / 2) * 80, o - Math.cos(q * PI / 2) * 80 + 2));
        const hand = (a, len, lw, col) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(o - Math.sin(a) * 12, o + Math.cos(a) * 12); c.lineTo(o + Math.sin(a) * len, o - Math.cos(a) * len); c.stroke(); };
        hand(10.17 / 12 * PI * 2, 62, 9, '#1a1a1a'); hand(10 / 60 * PI * 2, 96, 6, '#1a1a1a'); hand(37 / 60 * PI * 2, 100, 2, '#b3201a');
        c.fillStyle = '#1a1a1a'; c.beginPath(); c.arc(o, o, 7, 0, 7); c.fill();
      });
      k.flat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), new THREE.CircleGeometry(0.5 * FT, 28), [0, 0, 0.124]);
      k.done(false);
    }
    {                                                   // first-aid kit on the east wall, between the ice machine and the door
      const door = L.WALLS.find(w => w.id === 'corridorW').openings.find(o => o.id === 'office');
      const k = K('firstAidKit', 'decor', 'pop', of[2], (O.iceMaker.rect[3] + door.from - 0.25) / 2, 'W', 4.9, SK.boh);
      k.bx(WHITE, -0.45, -0.35, 0, 0.45, 0.35, 0.3, 0.03);
      k.bx(0x2f8a4a, -0.07, -0.2, 0.3, 0.07, 0.2, 0.306); k.bx(0x2f8a4a, -0.2, -0.07, 0.3, 0.2, 0.07, 0.306);
      k.bx(GREY, -0.06, -0.37, 0.2, 0.06, -0.33, 0.32); k.bx(0xbfc3c6, -0.45, 0.1, 0.148, 0.45, 0.115, 0.152);
      k.done(false);
    }
    {
      const k = KP('officeBasket', 'decor', 'rise', 0.85, dy1 - 0.55);
      k.lathe(DARK, [[0, 0], [0.27, 0], [0.34, 0.95], [0.32, 0.95], [0.26, 0.04], [0, 0.04]], [0.85, dy1 - 0.55, 0], 14);
      k.ball(PAPER, [0.8, dy1 - 0.5, 0.62], 0.16, 6); k.ball(0xe2dccb, [0.95, dy1 - 0.62, 0.7], 0.12, 6);
      k.done(false);
    }
    {                                                   // coat rail on the south wall, between the desk and the ice machine: apron + canvas tote
      const k = K('coatHooks', 'decor', 'pop', (dx1 + O.iceMaker.rect[0]) / 2, yS, 'N', 5.6, SK.boh), AP = 0x2b2f33, CV = 0xc9bd9f, LE = 0x8a5a34;
      k.bx(M.oak, -0.75, -0.1, 0, 0.75, 0.1, 0.06, 0.015);
      for (const r of [-0.52, -0.17, 0.17, 0.52]) {
        k.tube(BR, [r, 0, 0.06], [r, -0.02, 0.2], 0.022, 6); k.tube(BR, [r, -0.02, 0.2], [r, 0.09, 0.26], 0.022, 6);
        k.ball(BR, [r, -0.02, 0.2], 0.023, 6); k.ball(BR, [r, 0.09, 0.26], 0.035, 8);
      }
      const a = -0.52, b = 0.52;                        // local +r is WEST here (the rail faces north)
      for (const s of [-1, 1]) {
        k.tube(LE, [a, 0, 0.2], [a + s * 0.2, -0.55, 0.13], 0.018, 5);                           // neck strap
        k.tube(LE, [a + s * 0.31, -1.4, 0.12], [a + s * 0.35, -2.3, 0.14], 0.015, 5);            // waist ties
        k.tube(LE, [b, 0, 0.2], [b + s * 0.2, -1.0, 0.16], 0.02, 5);                              // tote handles
      }
      k.bx(AP, a - 0.24, -1.35, 0.07, a + 0.24, -0.5, 0.15, 0.03); k.bx(AP, a - 0.32, -2.9, 0.06, a + 0.32, -1.3, 0.17, 0.04);   // bib + skirt
      k.bx(0x32373c, a - 0.2, -2.15, 0.165, a + 0.2, -1.75, 0.18); k.bx(LE, a - 0.2, -1.77, 0.165, a + 0.2, -1.74, 0.184);     // pocket, leather edge
      k.bx(CV, b - 0.36, -2.0, 0.07, b + 0.36, -0.98, 0.25, 0.04);                               // canvas tote bag
      k.bx(0x1f3a34, b - 0.17, -1.62, 0.25, b + 0.17, -1.3, 0.256);                              // its print
      k.done(false);
    }

    // ---------------- E8: undercounter ice machine in the south-east corner, backed onto the south wall, front (bin door +
    //                  condenser grille) facing north.  q = +1 if the back wall is north of the machine, -1 if south.
    const im = O.iceMaker, q = im.facing === 'N' ? -1 : 1, backW = q > 0 ? yn : ysw;
    const mo = (im.rect[0] + im.rect[2]) / 2 > (of[0] + of[2]) / 2 ? -1 : 1;                    // x direction from the room corner to the machine's open side
    const ix0 = Math.max(im.rect[0], xw) + 0.03, ix1 = Math.min(im.rect[2], xe) - 0.03, ixc = (ix0 + ix1) / 2;
    const iF = (q > 0 ? im.rect[1] : im.rect[3]) + q * 0.12, iB = (q > 0 ? Math.min(im.rect[3], yn) : Math.max(im.rect[1], ysw)) - q * 0.14, top = im.h;   // front and back planes
    {
      const k = KP('iceMaker', 'fixture', 'rise', ixc, (im.rect[1] + im.rect[3]) / 2);
      const legH = 0.5, s0 = 1.62, zt = top - 0.22, set = 0.38, yh = iF + q * set;
      for (const x of [ix0 + 0.18, ix1 - 0.18]) for (const y of [iF + q * 0.2, iB - q * 0.18]) { k.vt(ST, [x, y, 0], 0.06, 0.1, 10, 0.07); k.vt(ST, [x, y, 0.06], legH - 0.04, 0.06, 10); }
      k.bx(ST, ix0, iF, legH, ix1, iB, s0, 0.03);                                             // lower cabinet (condenser)
      k.loft(ST, [[ix0, iF, s0 - 0.03], [ix0, iB, s0 - 0.03], [ix0, iB, zt], [ix0, yh, zt]],
        [[ix1, iF, s0 - 0.03], [ix1, iB, s0 - 0.03], [ix1, iB, zt], [ix1, yh, zt]]);          // ice bin, sloped front
      k.bx(ST, ix0, yh, zt - 0.02, ix1, iB, top, 0.02);                                       // top + control fascia
      const Ls = Math.hypot(set, zt - s0), dy = set / Ls, dz = (zt - s0) / Ls, ny = -dz, nz = dy;   // slope direction + outward normal
      const sp = (a, n) => [iF + q * (dy * a + ny * n), s0 + dz * a + nz * n];
      const g0 = sp(0.05, 0.012), g1 = sp(Ls - 0.05, 0.012), d0 = sp(0.08, 0.035), d1 = sp(Ls - 0.08, 0.035), hd = sp(0.17, 0.13), hs = sp(0.17, 0.05), hg = sp(Ls - 0.07, 0.05);
      k.slab(M.plastic, [ixc, g0[0], g0[1]], [ixc, g1[0], g1[1]], ix1 - ix0 - 0.14, 0.03);     // gasket shadow line
      k.slab(ST, [ixc, d0[0], d0[1]], [ixc, d1[0], d1[1]], ix1 - ix0 - 0.22, 0.05, 0.02);      // lift-up bin door
      k.tube(ST, [ix0 + 0.35, hd[0], hd[1]], [ix1 - 0.35, hd[0], hd[1]], 0.03, 8);             // door pull
      for (const x of [ix0 + 0.4, ix1 - 0.4]) k.tube(ST, [x, hs[0], hs[1]], [x, hd[0], hd[1]], 0.02, 6);
      for (const x of [ix0 + 0.3, ix1 - 0.55]) k.tube(ST, [x, hg[0], hg[1]], [x + 0.25, hg[0], hg[1]], 0.035, 8);   // hinges
      k.bx(M.plastic, ix0 + 0.12, iF - q * 0.008, legH + 0.1, ix1 - 0.12, iF + q * 0.01, s0 - 0.22);   // condenser grille
      for (let i = 0; i < 6; i++) { const z = legH + 0.15 + i * 0.13; k.bx(ST, ix0 + 0.14, iF - q * 0.03, z, ix1 - 0.14, iF - q * 0.004, z + 0.06); }
      k.bx(BLUE, ixc - 0.3, iF - q * 0.01, s0 - 0.16, ixc + 0.3, iF + q * 0.01, s0 - 0.05);    // badge
      k.bx(M.plastic, ix0 + 0.15, yh - q * 0.008, zt + 0.04, ix1 - 0.15, yh + q * 0.01, top - 0.05);   // control strip
      k.bx(M.exitGreen, ix1 - 0.45, yh - q * 0.016, zt + 0.08, ix1 - 0.39, yh - q * 0.006, top - 0.09); k.bx(M.exitGreen, ix1 - 0.33, yh - q * 0.016, zt + 0.08, ix1 - 0.27, yh - q * 0.006, top - 0.09);
      k.lathe(0x7fa9c9, [[0, 0], [0.38, 0], [0.46, 1.0], [0.43, 1.0], [0.36, 0.04], [0, 0.04]], [ixc + mo * (ixc - ix0 - 0.62), iB - q * 0.62, top], 14);   // ice tote, on the open side
      const sx = d => ixc - mo * (ixc - ix0 - d);
      k.tube(ST, [sx(0.25), yh + q * 0.55, top + 0.075], [sx(0.68), yh + q * 0.68, top + 0.075], 0.075, 8); k.tube(ST, [sx(0.68), yh + q * 0.68, top + 0.075], [sx(0.98), yh + q * 0.77, top + 0.1], 0.025, 6);   // scoop
      k.done();
    }
    {                                                   // water filter on the wall behind the machine, supply down behind it, drain into the wall on the open side
      const m = mo, xo = m < 0 ? ix0 : ix1, fx = (m < 0 ? ix1 : ix0) + m * 0.55, W = backW, PVC = 0xe6e4dc, k = KP('iceLines', 'fixture', 'rise', fx, W - q * 0.1);
      k.tube(BRASSY, [fx, W, 5.35], [fx, W - q * 0.14, 5.35], 0.04, 8); k.ball(BRASSY, [fx, W - q * 0.14, 5.35], 0.055, 8);
      k.slab(RED, [fx - m * 0.03, W - q * 0.19, 5.38], [fx + m * 0.24, W - q * 0.19, 5.42], 0.05, 0.02);
      k.tube(COPPER, [fx, W - q * 0.14, 5.35], [fx, W - q * 0.14, 5.0], 0.02, 6);
      k.bx(BLUE, fx - 0.14, W - q * 0.28, 4.88, fx + 0.14, W, 5.02, 0.02);                     // filter head + bracket
      k.vt(WHITE, [fx, W - q * 0.14, 3.95], 0.93, 0.12, 14); k.band(BLUE, [fx, W - q * 0.14, 4.3], 0.124, 0.3, 0, PI * 2, 14);
      k.pipe(COPPER, [[fx + m * 0.12, W - q * 0.14, 4.95], [fx + m * 0.32, W - q * 0.14, 4.95], [fx + m * 0.32, W - q * 0.14, 3.7], [fx + m * 0.32, W - q * 0.06, 3.5], [fx + m * 0.32, W - q * 0.06, 2.6]], 0.02, 6);
      k.pipe(PVC, [[xo - m * 0.02, iB - q * 0.3, 0.95], [xo + m * 0.13, iB - q * 0.3, 0.95], [xo + m * 0.13, W, 0.8]], 0.055, 8);
      k.tube(CH, [xo + m * 0.13, W - q * 0.02, 0.8], [xo + m * 0.13, W, 0.8], 0.11, 12);
      k.done(false);
    }

    // ---------------- E10: floor mop sink in the north-west corner (splash panels on the west + north walls), janitorial kit
    const ms = O.mopSink, mh = ms.h, T = M.terrazzo, t = 0.2, SP = SK.boh + 0.02;               // SP = splash-panel face
    const mx0 = Math.max(ms.rect[0], of[0]), my0 = ms.rect[1], mx1 = ms.rect[2], my1 = Math.min(ms.rect[3], of[3]), mcx = (mx0 + mx1) / 2, mcy = (my0 + my1) / 2;
    {                                                   // basin against the west + north walls, stainless guards on the two open rims
      const k = KP('mopBasin', 'fixture', 'rise', mcx, mcy), gy = my0 + 0.012, gx = mx1 - 0.012;   // open rims, inset so the guards stay inside the layout rect
      k.bx(T, mx0, gy, 0, mx0 + t, my1, mh, 0.03); k.bx(T, gx - t, gy, 0, gx, my1, mh, 0.03);
      k.bx(T, mx0 + t - 0.03, gy, 0, gx - t + 0.03, gy + t, mh, 0.03); k.bx(T, mx0 + t - 0.03, my1 - t, 0, gx - t + 0.03, my1, mh, 0.03);
      k.bx(T, mx0 + t - 0.03, gy + t - 0.03, 0, gx - t + 0.03, my1 - t + 0.03, 0.22);
      k.bx(ST, mx0, gy - 0.012, mh, gx + 0.012, gy + t + 0.01, mh + 0.015); k.bx(ST, mx0, gy - 0.012, mh - 0.12, gx + 0.012, gy, mh + 0.015);
      k.bx(ST, gx - t - 0.01, gy - 0.012, mh, gx + 0.012, my1, mh + 0.015); k.bx(ST, gx, gy - 0.012, mh - 0.12, gx + 0.012, my1, mh + 0.015);
      k.vt(ST, [mcx, mcy, 0.22], 0.015, 0.17, 16); k.vt(ST, [mcx, mcy, 0.235], 0.055, 0.12, 12, 0.05);   // drain + dome strainer
      k.done();
    }
    {
      const k = KP('mopSplash', 'fixture', 'rise', mx0 + 0.3, my1 - 0.3), xr = mx1, ys = my0;
      k.bx(ST, mx0, ys, mh, mx0 + SP, my1, 4.6); k.bx(ST, mx0 + SP, my1 - SP, mh, xr, my1, 4.6);
      k.bx(ST, mx0, ys, 4.6, mx0 + SP + 0.015, my1, 4.64); k.bx(ST, mx0 + SP + 0.015, my1 - SP - 0.015, 4.6, xr, my1, 4.64);
      k.done(false);
    }
    {                                                   // service faucet on the north wall: vacuum breaker, pail hook, wall brace, hose
      const yw = my1 - SP, z = 3.0, k = KP('mopFaucet', 'fixture', 'pop', mcx, my1, z);
      for (const s of [-1, 1]) {
        k.tube(CH, [mcx + s * 0.33, yw, z], [mcx + s * 0.33, yw - 0.03, z], 0.09, 12);
        k.tube(CH, [mcx + s * 0.33, yw - 0.03, z], [mcx + s * 0.33, yw - 0.2, z], 0.045, 8);
        k.tube(CH, [mcx + s * 0.42, yw - 0.2, z], [mcx + s * 0.42, yw - 0.36, z], 0.035, 8);   // valve stems
        k.tube(CH, [mcx + s * 0.42, yw - 0.36, z - 0.13], [mcx + s * 0.42, yw - 0.36, z + 0.13], 0.022, 6);
      }
      k.tube(CH, [mcx - 0.46, yw - 0.2, z], [mcx + 0.46, yw - 0.2, z], 0.055, 10);
      k.pipe(CH, [[mcx, yw - 0.2, z], [mcx, yw - 0.45, z + 0.12], [mcx, yw - 0.78, z + 0.05], [mcx, yw - 0.82, z - 0.18]], 0.045, 10);
      k.vt(CH, [mcx, yw - 0.45, z + 0.12], 0.2, 0.065, 10);                                    // vacuum breaker
      k.tube(CH, [mcx, yw - 0.6, z + 0.1], [mcx, yw - 0.03, z + 0.75], 0.018, 6);              // wall brace
      k.tube(CH, [mcx, yw, z + 0.75], [mcx, yw - 0.03, z + 0.75], 0.06, 10);
      k.vt(CH, [mcx, yw - 0.7, z - 0.16], 0.2, 0.014, 6);                                      // pail hook
      k.hose(M.rubber, [[mcx, yw - 0.82, z - 0.14], [mcx, yw - 0.84, 2.0], [mcx + 0.05, yw - 0.9, 1.1], [mcx + 0.2, yw - 1.05, 0.45], [mcx + 0.45, yw - 1.3, 0.3]], 0.04);
      k.done(false);
    }
    {                                                   // wall rack on the west wall over the basin: broom + dust pan
      const wx = mx0 + SP, k = KP('broomRack', 'decor', 'pop', mx0, mcy, 5.3), yb = my0 + 0.45, yd = mcy + 0.3;
      k.bx(GREY, mx0, my0 + 0.1, 5.22, wx + 0.05, my1 - 0.5, 5.38);
      for (const y of [yb, (yb + yd) / 2, yd]) k.bx(DARK, wx + 0.05, y - 0.09, 5.2, wx + 0.17, y + 0.09, 5.4, 0.02);
      k.tube(WOOD, [wx + 0.11, yb, 5.8], [wx + 0.11, yb, 1.95], 0.04, 8); k.ball(WOOD, [wx + 0.11, yb, 5.8], 0.042, 8);
      k.bx(BLUE, wx + 0.03, yb - 0.5, 1.8, wx + 0.2, yb + 0.5, 1.98, 0.02);
      k.bx(0xa8894a, wx + 0.045, yb - 0.48, 1.3, wx + 0.185, yb + 0.48, 1.8);
      k.tube(DARK, [wx + 0.11, yd, 5.5], [wx + 0.11, yd, 4.4], 0.035, 8);
      k.bx(DARK, wx + 0.03, yd - 0.4, 3.6, wx + 0.11, yd + 0.4, 4.4, 0.02);
      k.bx(0x34383c, wx + 0.03, yd - 0.42, 3.55, wx + 0.16, yd + 0.42, 3.62);
      k.done(false);
    }
    {                                                   // yellow bucket + wringer + mop, parked against the west wall between the desk and the basin
      const X = d => xw + 0.12 + d, bc = (dy1 + my0) / 2, b0 = bc - 0.5, b1 = bc + 0.5;        // d = distance from the wringer (wall) end
      const k = KP('mopBucket', 'decor', 'rise', X(0.72), bc);
      k.loft(YEL, rect4(X(0.07), b0 + 0.07, X(1.35), b1 - 0.08, 0.22), rect4(X(0), b0, X(1.45), b1, 1.4));
      k.bx(0x39454a, X(0.06), b0 + 0.06, 1.36, X(1.39), b1 - 0.06, 1.405);
      k.bx(0xc9960f, X(0), b0 + 0.02, 1.4, X(0.62), b1 - 0.02, 1.95, 0.03);
      k.bx(0x2a2a2a, X(0.06), b0 + 0.08, 1.9, X(0.56), b1 - 0.08, 1.955);
      k.tube(0x2a2a2a, [X(0.3), b1 - 0.02, 1.7], [X(0.12), b1 + 0.01, 3.0], 0.035, 8); k.tube(RED, [X(0.12), b1 + 0.01, 3.0], [X(0.08), b1 + 0.02, 3.3], 0.045, 8);
      for (const x of [X(0.18), X(1.23)]) for (const y of [b0 + 0.17, b1 - 0.17]) { k.ball(DARK, [x, y, 0.1], 0.1, 8); k.vt(DARK, [x, y, 0.1], 0.13, 0.03, 6); }
      k.bx(0xd8d2c0, X(0.08), b0 + 0.15, 1.75, X(0.54), b1 - 0.15, 2.15, 0.1);                // mop head in the wringer
      k.bx(BLUE, X(0.17), bc - 0.22, 2.1, X(0.47), bc + 0.22, 2.2);
      k.tube(WOOD, [X(0.32), bc, 2.0], [xw + 0.06, bc - 0.12, 5.95], 0.04, 8);                 // handle leaning on the west wall
      k.done();
    }
    {                                                   // chemical shelf on the north wall, above the splash panel
      const sx0 = mx0 + 0.42, sx1 = sx0 + 1.4, zs = 5.3, k = KP('chemShelf', 'decor', 'pop', (sx0 + sx1) / 2, my1, zs);
      k.bx(ST, sx0, my1, zs, sx1, yn - 0.75, zs + 0.05); k.bx(ST, sx0, my1, zs + 0.05, sx1, yn - 0.02, zs + 0.23);
      for (const x of [sx0 + 0.15, sx1 - 0.15]) { k.bx(ST, x - 0.015, my1, zs - 0.65, x + 0.015, yn - 0.03, zs); k.slab(ST, [x, yn - 0.03, zs - 0.6], [x, yn - 0.68, zs - 0.02], 0.03, 0.05); }
      [[0x3f7fae, 0.2], [0xc9a23a, 0.47], [0x7f4f8a, 0.74]].forEach(([c, dx]) => {            // spray bottles
        const x = sx0 + dx, y = yn - 0.4, z = zs + 0.05;
        k.vt(c, [x, y, z], 0.5, 0.1, 8); k.vt(c, [x, y, z + 0.5], 0.1, 0.1, 8, 0.04); k.vt(WHITE, [x, y, z + 0.6], 0.1, 0.04, 6);
        k.bx(WHITE, x - 0.04, y - 0.2, z + 0.7, x + 0.04, y + 0.04, z + 0.8, 0.015); k.tube(DARK, [x, y - 0.19, z + 0.74], [x, y - 0.26, z + 0.73], 0.018, 5);
        k.band(WHITE, [x, y, z + 0.12], 0.103, 0.25, -0.9, 1.8, 4);
      });
      k.bx(0xe9e6dc, sx1 - 0.48, yn - 0.66, zs + 0.05, sx1 - 0.08, yn - 0.12, zs + 0.85, 0.06); k.vt(RED, [sx1 - 0.28, yn - 0.5, zs + 0.85], 0.08, 0.07, 8);   // gallon jug
      k.bx(0x6f8796, sx1 - 0.42, yn - 0.665, zs + 0.17, sx1 - 0.14, yn - 0.6, zs + 0.55);
      k.done(false);
    }
  }

  // =====================================================================================================
  // 4. STORAGE — stainless shelving E9 along the east wall; the floor in front of the north bay stays clear
  // =====================================================================================================
  {
    const st = room('storage'), shs = B.storage.shelves, xE = st[2] - SK.boh, yN = st[3] - SK.boh, xW = st[0] + SK.boh;
    const X0 = shs[0].rect[0] + 0.05, X1 = Math.min(shs[0].rect[2], xE) - 0.04, xc = (X0 + X1) / 2;
    const tiers = [0, 1, 2, 3, 4].map(i => 0.5 + i * (shs[0].h - 0.6) / 4), S = i => tiers[i] + 0.004;
    const bays = shs.map(s => [Math.max(s.rect[1], st[1] + SK.boh) + 0.05, Math.min(s.rect[3], yN) - 0.05]);
    shs.forEach((s, bi) => {                            // welded stainless units: square posts, five solid shelves with turned-down edges
      const [ya, yb] = bays[bi], k = KP('shelving' + (bi + 1), 'furniture', 'rise', xc, (ya + yb) / 2), ys = [ya + 0.03, yb - 0.03];
      if (yb - ya > 5.5) ys.splice(1, 0, (ya + yb) / 2);
      for (const x of [X0 + 0.03, X1 - 0.03]) for (const y of ys) { k.bx(ST, x - 0.06, y - 0.06, 0.1, x + 0.06, y + 0.06, s.h); k.vt(ST, [x, y, 0], 0.1, 0.05, 8, 0.04); }
      for (const z of tiers) {
        k.bx(ST, X0, ya, z - 0.045, X1, yb, z);
        k.bx(ST, X0, ya, z - 0.15, X0 + 0.03, yb, z - 0.045); k.bx(ST, X1 - 0.03, ya, z - 0.15, X1, yb, z - 0.045);
        k.bx(ST, X0 + 0.03, ya, z - 0.15, X1 - 0.03, ya + 0.03, z - 0.045); k.bx(ST, X0 + 0.03, yb - 0.03, z - 0.15, X1 - 0.03, yb, z - 0.045);
      }
      k.done();
    });
    const A0 = bays[0][0], B0 = bays[1][0], B1 = bays[1][1];

    {                                                   // wine cartons, bay 1 (two lower shelves) + a pair of wooden six-bottle crates
      const k = KP('storCasesA', 'decor', 'rise', xc, A0 + 2.2);
      for (const yy of [0.55, 1.55, 2.55, 3.55, 4.55]) caseBox(k, xc - 0.1, A0 + yy + (rnd() - 0.5) * 0.05, S(0));
      for (const yy of [0.58, 1.58, 2.6, 3.62]) caseBox(k, xc - 0.08, A0 + yy + (rnd() - 0.5) * 0.05, S(1));
      for (let i = 0; i < 2; i++) {
        const yaw = i ? -0.06 : 0.03, zz = S(0) + i * 0.62;
        k.obx(WOOD, [1.2, 0.62, 0.8], [xc - 0.05, A0 + 5.4, zz], yaw);
        k.obx(0x8f6c3c, [0.012, 0.05, 0.8], [xc - 0.05, A0 + 5.4, zz + 0.285], yaw, [-0.602, 0, 0]);
        k.obx(0x4a2f1c, [0.012, 0.2, 0.42], [xc - 0.05, A0 + 5.4, zz + 0.06], yaw, [-0.603, 0, 0]);
      }
      k.done();
    }
    {
      const k = KP('storCasesB', 'decor', 'rise', xc, B0 + 1.6);
      for (const yy of [0.55, 1.55, 2.55]) caseBox(k, xc - 0.1, B0 + yy + (rnd() - 0.5) * 0.05, S(0));
      for (const yy of [0.58, 1.6]) caseBox(k, xc - 0.07, B0 + yy + (rnd() - 0.5) * 0.05, S(1));
      k.done();
    }
    const bottleProf = [[0, 0], [0.115, 0], [0.125, 0.02], [0.125, 0.58], [0.11, 0.67], [0.055, 0.76], [0.043, 0.82], [0.043, 0.96], [0.05, 0.965], [0.05, 1.0], [0, 1.0]];
    const bmats = [M.bottleGreen, M.bottleGreen, M.bottleGreen, M.bottleGreen, M.bottleGreen, M.bottleClear, M.bottleClear, M.bottleAmber], foil = [0x5a1d22, 0x1c1c1e, 0xa88a3c, 0x5a1d22];
    {                                                   // loose wine bottles standing on the shelves
      const k = KP('storBottles', 'decor', 'rise', xc, A0 + 1.4);
      const rows = (ya, yb, z) => {
        for (let x = X0 + 0.3; x <= X1 - 0.25; x += 0.39) for (let y = ya; y <= yb; y += 0.32) {
          if (rnd() < 0.12) continue; const s = 0.94 + rnd() * 0.12, f = 0.94 + rnd() * 0.1, px = x + (rnd() - 0.5) * 0.05, py = y + (rnd() - 0.5) * 0.05;
          k.lathe(bmats[(rnd() * bmats.length) | 0], bottleProf.map(([r, h]) => [r * f, h * s]), [px, py, z], 8);
          k.vt(foil[(rnd() * foil.length) | 0], [px, py, z + 0.81 * s], 0.195 * s, 0.05 * f, 6);
        }
      };
      rows(A0 + 0.25, A0 + 2.6, S(2)); rows(A0 + 4.4, A0 + 5.65, S(1)); rows(B1 - 1.75, B1 - 0.25, S(1));
      k.done(false);
    }
    function rackStack(k, y, z, n, c0) {                 // stacked stemware racks
      const cols = [0x5f7f96, 0x8d9aa0, 0xb9ac8f], xa = X0 + 0.1, xb = X1 - 0.07;
      for (let i = 0; i < n; i++) {
        const zz = z + i * 0.36;
        k.bx(cols[(i + c0) % 3], xa, y - 0.8, zz, xb, y + 0.8, zz + 0.33, 0.02);
        k.bx(0x1e2428, xa - 0.008, y - 0.28, zz + 0.12, xa + 0.01, y + 0.28, zz + 0.22);
        if (i < n - 1) k.bx(0x1e2428, xa + 0.03, y - 0.77, zz + 0.32, xb - 0.03, y + 0.77, zz + 0.37);
      }
      const zt = z + n * 0.36 - 0.03, c = cols[(n - 1 + c0) % 3];
      k.bx(0x1e2428, xa + 0.04, y - 0.76, zt - 0.004, xb - 0.04, y + 0.76, zt + 0.004);
      for (let j = 1; j < 5; j++) {
        const yy = y - 0.76 + 1.52 * j / 5, xx = xa + 0.04 + (xb - xa - 0.08) * j / 5;
        k.bx(c, xa + 0.04, yy - 0.012, zt, xb - 0.04, yy + 0.012, zt + 0.014); k.bx(c, xx - 0.012, y - 0.76, zt, xx + 0.012, y + 0.76, zt + 0.014);
      }
    }
    { const k = KP('storRacksA', 'decor', 'rise', xc, A0 + 2.0); rackStack(k, A0 + 1.0, S(3), 3, 0); rackStack(k, A0 + 2.8, S(3), 2, 1); k.done(); }
    { const k = KP('storRacksB', 'decor', 'rise', xc, B0 + 2.0); rackStack(k, B0 + 1.0, S(2), 3, 2); rackStack(k, B0 + 2.8, S(2), 2, 0); k.done(); }
    {                                                   // bar towels, folded stacks (bay 1, middle shelf)
      const k = KP('storTowels', 'decor', 'rise', xc, A0 + 4.0);
      for (let s = 0; s < 3; s++) {
        const y = A0 + 3.35 + s * 0.68, n = 5 + ((rnd() * 5) | 0);
        for (let i = 0; i < n; i++) {
          const zz = S(2) + i * 0.115, j = (rnd() - 0.5) * 0.05;
          k.bx(0xe9e6dc, X0 + 0.14 + j, y - 0.3, zz, X1 - 0.15 + j, y + 0.3, zz + 0.11, 0.035);
          k.bx(0x3a5f8a, X0 + 0.134 + j, y - 0.06, zz + 0.02, X0 + 0.145 + j, y + 0.06, zz + 0.09);
        }
      }
      k.done(false);
    }
    {                                                   // light cartons on the top shelves
      const k = KP('storBoxesTop', 'decor', 'rise', xc, B0), z = S(4);
      [[A0 + 1.05, 1.2, 1.1, 1.6], [A0 + 2.75, 1.1, 0.8, 1.3], [A0 + 4.3, 1.2, 1.3, 1.5], [A0 + 5.4, 1.0, 0.6, 0.8],
        [B0 + 1.0, 1.2, 0.9, 1.7], [B0 + 2.85, 1.1, 1.2, 1.4], [B0 + 4.2, 1.0, 0.7, 1.0]].forEach(([y, w, h, d]) => {
        const yaw = (rnd() - 0.5) * 0.1;
        k.obx(M.cardboard, [w, h, d], [xc - 0.03, y, z], yaw);
        k.obx(0xbfa77a, [0.16, 0.006, d], [xc - 0.03, y, z + h], yaw);
        k.obx(PAPER, [0.01, 0.3, 0.5], [xc - 0.03, y, z + h * 0.35], yaw, [-w / 2 - 0.003, 0, 0]);
      });
      k.done();
    }
    {                                                   // paper goods, chemicals, bus tub
      const k = KP('storSupplies', 'decor', 'rise', xc, B0 + 2.2), z3 = S(3);
      k.bx(0xe9e6dc, X0 + 0.12, A0 + 4.1, z3, X1 - 0.12, A0 + 5.1, z3 + 0.44, 0.05); k.bx(0xb9a07a, X0 + 0.16, A0 + 4.15, z3 + 0.44, X1 - 0.16, A0 + 5.05, z3 + 0.84, 0.05);
      k.obx(M.cardboard, [1.1, 0.8, 0.8], [xc - 0.02, A0 + 5.4, S(2)], 0.04); k.obx(PAPER, [0.01, 0.3, 0.45], [xc - 0.02, A0 + 5.4, S(2) + 0.25], 0.04, [-0.553, 0, 0]);
      k.bx(0xe9e6dc, X0 + 0.12, B0 + 0.2, z3, X1 - 0.12, B0 + 1.7, z3 + 0.9, 0.07); k.bx(BLUE, X0 + 0.115, B0 + 0.7, z3 + 0.02, X1 - 0.115, B0 + 1.2, z3 + 0.905);
      [[YEL, WHITE], [0x2f5f8f, WHITE], [0x2f5f8f, RED]].forEach(([c, cap], i) => {
        const y = B0 + 2.1 + i * 0.55;
        for (const x of [X0 + 0.4, X0 + 0.97]) { k.bx(c, x - 0.22, y - 0.2, z3, x + 0.22, y + 0.2, z3 + 0.82, 0.05); k.vt(cap, [x - 0.08, y, z3 + 0.82], 0.08, 0.07, 8); }
      });
      for (let i = 0; i < 3; i++) k.bx(i % 2 ? 0x6f8796 : 0x9fb0b8, X0 + 0.17, B0 + 3.8, z3 + i * 0.3, X1 - 0.3, B0 + 4.6, z3 + i * 0.3 + 0.29, 0.01);
      k.loft(0x5d6266, rect4(X0 + 0.16, B0 + 3.52, X1 - 0.16, B0 + 4.17, S(0)), rect4(X0 + 0.1, B0 + 3.45, X1 - 0.09, B0 + 4.24, S(0) + 0.45));
      k.bx(0x24282b, X0 + 0.13, B0 + 3.49, S(0) + 0.44, X1 - 0.13, B0 + 4.2, S(0) + 0.455);
      k.vt(0x3a5f8a, [xc - 0.2, B0 + 3.82, S(0) + 0.45], 0.25, 0.1, 8); k.vt(WHITE, [xc + 0.2, B0 + 3.87, S(0) + 0.45], 0.35, 0.08, 8);
      k.done(false);
    }
    {                                                   // cartons stacked on the floor by the west wall (clear of the door swing)
      const x = xW + 0.6, y = st[1] + 4.4, k = KP('storFloorCases', 'decor', 'rise', x, y);
      caseBox(k, x, y, 0, Math.PI + 0.02); caseBox(k, x + 0.02, y - 0.02, 1.02, Math.PI - 0.05); caseBox(k, x - 0.01, y + 0.03, 2.04, Math.PI + 0.08);
      k.done();
    }
    {                                                   // folding step stool
      const x = xW + 0.57, y = st[1] + 6.0, k = KP('stepStool', 'furniture', 'rise', x, y);
      for (const s of [-1, 1]) {
        k.tube(ST, [x + 0.52, y + s * 0.55, 0.03], [x - 0.02, y + s * 0.5, 2.05], 0.03, 6);
        k.tube(ST, [x - 0.42, y + s * 0.55, 0.03], [x - 0.02, y + s * 0.5, 2.05], 0.03, 6);
        k.tube(ST, [x - 0.02, y + s * 0.5, 2.05], [x - 0.14, y + s * 0.5, 2.95], 0.03, 6);
        k.ball(DARK, [x + 0.52, y + s * 0.55, 0.04], 0.045, 6); k.ball(DARK, [x - 0.42, y + s * 0.55, 0.04], 0.045, 6);
      }
      k.tube(ST, [x - 0.14, y - 0.5, 2.95], [x - 0.14, y + 0.5, 2.95], 0.03, 6);
      k.tube(ST, [x - 0.26, y - 0.53, 0.8], [x - 0.26, y + 0.53, 0.8], 0.02, 6);
      k.bx(DARK, x + 0.14, y - 0.52, 0.72, x + 0.58, y + 0.52, 0.78, 0.01);
      k.bx(DARK, x - 0.2, y - 0.5, 1.47, x + 0.36, y + 0.5, 1.54, 0.01);
      k.done();
    }
  }

  // =====================================================================================================
  // 5. REAR ALCOVE — water heater E11 (owner: back where the first drawing had it), refuse, recycling, hand truck
  // =====================================================================================================
  {
    const ut = room('utility'), yw = ut[1] + SK.boh;
    if (B.utility.waterHeater) waterHeater(B.utility.waterHeater, ut[1]);
    {                                                   // empty hand truck parked against the east wall, by the south-east corner
      const F0 = 0.1, lean = z => F0 + 0.22 * (1 - z / 4.25), k = K('handTruck', 'furniture', 'rise', ut[2], ut[1] + 1.2, 'W', 0, SK.boh);
      for (const s of [-1, 1]) k.tube(RED, [s * 0.5, 0.05, lean(0.05)], [s * 0.5, 4.25, F0], 0.035, 8);
      for (const z of [0.9, 2.2, 3.5, 4.25]) k.tube(RED, [-0.5, z, lean(z)], [0.5, z, lean(z)], z > 4 ? 0.035 : 0.028, 8);
      k.tube(DARK, [-0.28, 4.25, F0], [0.28, 4.25, F0], 0.045, 8);
      k.bx(GREY, -0.6, 0, F0 + 0.22, 0.6, 0.035, F0 + 0.85); k.bx(GREY, -0.6, 0, F0 + 0.2, 0.6, 0.45, F0 + 0.235);                 // toe plate
      k.tube(0x2a2a2a, [-0.7, 0.25, F0 + 0.16], [0.7, 0.25, F0 + 0.16], 0.03, 6);
      for (const s of [-1, 1]) { k.tube(DARK, [s * 0.62, 0.25, F0 + 0.16], [s * 0.72, 0.25, F0 + 0.16], 0.25, 16); k.tube(GREY, [s * 0.72, 0.25, F0 + 0.16], [s * 0.73, 0.25, F0 + 0.16], 0.1, 10); }
      k.done();
    }
    {                                                   // folding wet-floor sign
      const sx = ut[2] - 1.9, sy = yw + 0.78, k = KP('wetFloorSign', 'decor', 'rise', sx, sy);
      for (const s of [-1, 1]) {
        const q = f => [sx + s * (0.42 - 0.39 * f), sy, 0.02 + 2.08 * f];
        k.slab(YEL, q(0), q(1), 0.95, 0.04, 0.012);
        k.slab(DARK, q(0.34), q(0.43), 0.68, 0.05); k.slab(RED, q(0.56), q(0.8), 0.4, 0.05); k.slab(DARK, q(0.18), q(0.22), 0.5, 0.05);
      }
      k.tube(DARK, [sx, sy - 0.42, 2.1], [sx, sy + 0.42, 2.1], 0.04, 6);
      k.done();
    }
    {                                                   // refuse can + recycling bin with empties, under the rear window
      const yN = ut[3] - SK.boh, cx = ut[2] - 1.15, cy = yN - 1.0, rx = cx - 1.9, ry = yN - 0.62, k = KP('trashBins', 'decor', 'rise', cx - 0.9, cy);
      k.lathe(0x62676a, [[0, 0], [0.72, 0], [0.75, 0.04], [0.9, 2.25], [0.93, 2.25], [0.93, 2.32], [0.86, 2.32], [0.72, 0.1], [0, 0.1]], [cx, cy, 0], 18);
      k.lathe(0x151617, [[0.936, 2.0], [0.94, 2.34], [0.86, 2.34], [0.8, 1.7], [0, 1.6]], [cx, cy, 0], 18);
      for (const s of [-1, 1]) k.bx(0x62676a, cx - 0.2, cy + s * 0.9 - 0.06, 1.9, cx + 0.2, cy + s * 0.9 + 0.06, 2.05, 0.02);          // handles
      const RB = 0x2f5f8f, bw = 0.75, bd = 0.42, tw = 0.85, td = 0.5, wt = 0.05, zr = 2.4;    // open-topped bin: four splayed walls
      for (const q of [-1, 1]) {
        k.loft(RB, rect4(rx + q * bw, ry - bd, rx + q * (bw - wt), ry + bd, 0.02), rect4(rx + q * tw, ry - td, rx + q * (tw - wt), ry + td, zr));
        k.loft(RB, rect4(rx - bw, ry + q * bd, rx + bw, ry + q * (bd - wt), 0.02), rect4(rx - tw, ry + q * td, rx + tw, ry + q * (td - wt), zr));
      }
      k.bx(RB, rx - bw, ry - bd, 0.02, rx + bw, ry + bd, 0.08);
      k.bx(0x16191c, rx - bw - 0.02, ry - bd - 0.02, 1.5, rx + bw + 0.02, ry + bd + 0.02, 1.56);                                       // liner full of empties
      k.bx(WHITE, rx - 0.3, ry - td + 0.025, 1.2, rx + 0.3, ry - td + 0.05, 1.7);
      [[-0.5, 0.1, 0.12, -0.05], [-0.1, -0.12, -0.1, 0.06], [0.3, 0.15, 0.06, 0.1], [0.55, -0.1, -0.12, -0.04]].forEach(([dx, dy, lx, ly], i) => {
        const z = 1.5 + (i % 2) * 0.12, A = [rx + dx, ry + dy, z], Bq = [rx + dx + lx, ry + dy + ly, z + 0.6], C2 = [rx + dx + lx * 1.15, ry + dy + ly * 1.15, z + 0.69], D = [rx + dx + lx * 1.45, ry + dy + ly * 1.45, z + 0.95];
        k.tube(M.bottleGreen, A, Bq, 0.125, 8); k.tube(M.bottleGreen, Bq, C2, 0.125, 8, 0.045); k.tube(M.bottleGreen, C2, D, 0.045, 8);
      });
      k.done();
    }
  }

  // =====================================================================================================
  // 6. CODE / SAFETY
  // =====================================================================================================
  {                                                     // electrical panel, surface mounted, conduits up
    // kept clear of the restroom door casing (3") to its south and of the rear wall to its north
    const wcOp = L.WALLS.find(w => w.id === 'wcDoor').openings.find(o => o.id === 'wc');
    const e = B.elecPanel, hw = Math.min(e.w / 2, e.y - wcOp.to - 0.31, L.ROOM.d - 0.1 - e.y), hh = 1.25, cz = e.z;
    const k = K('elecPanel', 'fixture', 'pop', e.x, e.y, e.facing, cz, SK.foh);
    k.bx(GREY, -hw, -hh, 0, hw, hh, 0.3);
    k.bx(0x9a9ea1, -hw + 0.06, -hh + 0.07, 0.3, hw - 0.06, hh - 0.07, 0.33, 0.01);
    k.bx(0x34383c, hw - 0.2, -0.12, 0.33, hw - 0.12, 0.12, 0.345);                               // latch
    for (const u of [-0.8, 0.8]) k.vt(0x7a7e81, [-hw + 0.05, u - 0.1, 0.32], 0.2, 0.025, 6);     // hinges
    k.bx(WHITE, -0.3, 0.62, 0.33, 0.3, 0.9, 0.335); k.bx(DARK, -0.25, 0.78, 0.335, 0.25, 0.84, 0.337);
    k.bx(0xd9a514, -0.3, 0.3, 0.33, 0.0, 0.54, 0.335); k.bx(RED, 0.06, 0.3, 0.33, 0.3, 0.54, 0.335);
    for (const r of [-0.36, -0.08, 0.33]) { k.vt(ST, [r, hh, 0.15], CEIL - cz - hh, 0.05, 8); k.vt(ST, [r, hh, 0.15], 0.1, 0.07, 8); }
    for (const u of [2.6, 4.9]) k.bx(ST, -0.47, u, 0, 0.44, u + 0.1, 0.1);                       // strut straps
    k.done(false);
  }
  function extinguisher(k, u0, f, r = 0.165) {           // local: stands at height u0, axis f off the wall
    const R = M.red;
    k.vt(R, [0, u0, f], 1.05, r, 14); k.lathe(R, [[r, 0], [r - 0.02, 0.1], [0.09, 0.18], [0.05, 0.2]], [0, u0 + 1.05, f], 14);
    k.vt(GREY, [0, u0 + 1.24, f], 0.13, 0.05, 8);
    k.slab(DARK, [0.02, u0 + 1.37, f], [-0.24, u0 + 1.45, f], 0.06, 0.025); k.slab(GREY, [0, u0 + 1.31, f], [-0.22, u0 + 1.29, f], 0.06, 0.02);
    k.tube(WHITE, [0, u0 + 1.31, f + 0.04], [0, u0 + 1.31, f + 0.085], 0.05, 10);                 // gauge
    k.tube(DARK, [0.03, u0 + 1.3, f], [r + 0.04, u0 + 1.22, f], 0.03, 6); k.tube(DARK, [r + 0.04, u0 + 1.22, f], [r + 0.04, u0 + 0.5, f], 0.033, 6);
    k.band(WHITE, [0, u0 + 0.38, f], r + 0.004, 0.42, -0.75, 1.5, 6); k.band(YEL, [0, u0 + 0.25, f], r + 0.004, 0.09, -0.75, 1.5, 6);
  }
  B.fireExt.forEach((fe, i) => {
    const k = K('fireExt' + (i + 1), 'fixture', 'pop', fe.x, fe.y, fe.facing, fe.z, SK.foh), R = M.red;
    if (i === 0) {                                      // bar: bracket-mounted, with a wall sign
      k.bx(DARK, -0.07, -0.55, 0, 0.07, 0.55, 0.03); k.bx(DARK, -0.14, -0.74, 0, 0.14, -0.7, 0.36);
      k.vt(DARK, [0, 0.05, 0.2], 0.07, 0.178, 14);
      extinguisher(k, -0.7, 0.2);
      k.bx(R, -0.27, 0.95, 0, 0.27, 1.6, 0.02); k.bx(WHITE, -0.06, 1.08, 0.02, 0.06, 1.38, 0.026); k.bx(WHITE, -0.1, 1.38, 0.02, 0.1, 1.44, 0.026);
      k.bx(WHITE, -0.2, 1.0, 0.02, 0.2, 1.04, 0.026);
    } else {                                            // corridor (east face of the restroom wall): red cabinet, glass front
      const D = 0.5;
      k.bx(R, -0.45, -1.0, 0, 0.45, 1.0, 0.08);
      k.bx(R, -0.45, -1.0, 0, -0.41, 1.0, D - 0.02); k.bx(R, 0.41, -1.0, 0, 0.45, 1.0, D - 0.02);
      k.bx(R, -0.45, 0.96, 0, 0.45, 1.0, D - 0.02); k.bx(R, -0.45, -1.0, 0, 0.45, -0.96, D - 0.02);
      k.bx(R, -0.47, -1.02, D - 0.04, -0.36, 1.02, D + 0.01); k.bx(R, 0.36, -1.02, D - 0.04, 0.47, 1.02, D + 0.01);
      k.bx(R, -0.47, 0.91, D - 0.04, 0.47, 1.02, D + 0.01); k.bx(R, -0.47, -1.02, D - 0.04, 0.47, -0.91, D + 0.01);
      k.bx(WHITE, -0.41, -0.96, 0.08, 0.41, 0.96, 0.09);
      k.bx(M.glass, -0.36, -0.91, D - 0.02, 0.36, 0.91, D - 0.01);
      k.bx(GREY, 0.39, -0.12, D + 0.01, 0.44, 0.12, D + 0.04);
      extinguisher(k, -0.9, 0.29);
    }
    k.done(false);
  });

  {                                                     // illuminated EXIT signs
    const tex = canvasTex(256, 128, (c, W, H) => {
      c.fillStyle = '#3c3c3c'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = 'bold 104px Arial, Helvetica, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', W / 2, H / 2 + 6);
    });
    const face = M.exitGreen.clone(); face.emissiveMap = tex; face.name = 'exitFace';
    const overGlass = s => L.WALLS.some(w => w.axis === 'x' && (Math.abs(s.y - w.rect[1]) < 0.05 || Math.abs(s.y - w.rect[3]) < 0.05) &&
      w.openings.some(o => o.kind === 'window' && s.x > o.from && s.x < o.to && s.z > o.sill && s.z < o.head));
    B.exitSigns.forEach((s, i) => {
      const glass = overGlass(s), k = K('exitSign' + (i + 1), 'fixture', 'pop', s.x, s.y, s.facing, s.z, glass ? SK.frame : SK.foh);
      k.bx(WHITE, -0.52, -0.34, 0.02, 0.52, 0.34, 0.19, 0.02);
      if (glass) k.bx(WHITE, -0.16, -0.56, 0, 0.16, -0.3, 0.12);     // stands on the transom bar instead of hanging on glass
      else k.bx(WHITE, -0.3, -0.2, 0, 0.3, 0.2, 0.03);                      // wall back-plate
      k.bx(M.exitGreen, 0.4, -0.31, 0.19, 0.44, -0.27, 0.195);              // charge LED
      k.flat(face, new THREE.PlaneGeometry(0.94 * FT, 0.56 * FT), [0, 0.02, 0.192]);
      k.done(false);
    });
  }

  {                                                     // restroom plaques on the corridor wall
    const person = (c, x, y, skirt) => {
      c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill();
      if (skirt) { c.beginPath(); c.moveTo(x - 8, y + 15); c.lineTo(x + 8, y + 15); c.lineTo(x + 22, y + 68); c.lineTo(x - 22, y + 68); c.closePath(); c.fill(); c.fillRect(x - 10, y + 68, 8, 30); c.fillRect(x + 2, y + 68, 8, 30); }
      else { c.fillRect(x - 15, y + 15, 30, 46); c.fillRect(x - 13, y + 61, 11, 38); c.fillRect(x + 2, y + 61, 11, 38); }
    };
    const plaque = ada => canvasTex(256, 352, (c, W, H) => {
      c.fillStyle = '#19191a'; c.fillRect(0, 0, W, H); c.strokeStyle = '#b8914a'; c.lineWidth = 4; c.strokeRect(11, 11, W - 22, H - 22);
      c.fillStyle = '#f2efe6'; c.strokeStyle = '#f2efe6';
      if (ada) {
        person(c, 50, 62, false); person(c, 116, 62, true);
        const x = 178, y = 62; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill();
        c.lineWidth = 11; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(x, y + 20); c.lineTo(x + 2, y + 58); c.lineTo(x + 30, y + 58); c.lineTo(x + 42, y + 92); c.stroke();
        c.beginPath(); c.moveTo(x + 1, y + 36); c.lineTo(x + 26, y + 36); c.stroke();
        c.lineWidth = 8; c.beginPath(); c.arc(x + 4, y + 70, 28, 0.45 * PI, 1.55 * PI); c.stroke();
      } else { person(c, 88, 62, false); person(c, 168, 62, true); c.fillRect(126, 56, 4, 104); }
      c.font = 'bold 33px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RESTROOM', W / 2, 228);
      c.font = '17px Arial, Helvetica, sans-serif'; c.fillText(ada ? 'ACCESSIBLE  ·  ALL GENDER' : 'ALL GENDER', W / 2, 262);
      const r3 = C.rng(ada ? 5 : 6);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) if (r3() < 0.6) { c.beginPath(); c.arc(46 + i * 19 + (j % 2) * 6, 296 + ((j / 2) | 0) * 7, 2.2, 0, 7); c.fill(); }
    });
    // ADA: latch side of its door on the corridor wall.  Existing unisex: its latch side is taken by the electrical panel,
    // so the plaque hangs on the corridor face of the restroom wall, just before the door lobby.
    const cw = wallRect('corridorW'), we = wallRect('wcE');
    const adaDoor = L.WALLS.find(w => w.id === 'corridorW').openings.find(o => o.id === 'ada');
    [['signADA', cw[2], adaDoor.from - 0.62, true], ['signWC', we[2], we[3] - 0.55, false]].forEach(([name, xE, y, ada]) => {
      const k = K(name, 'decor', 'pop', xE, y, 'E', 5.0, SK.foh);
      k.bx(BM, -0.27, -0.36, 0, 0.27, 0.36, 0.03, 0.008);
      k.flat(new THREE.MeshStandardMaterial({ map: plaque(ada), roughness: 0.55 }), new THREE.PlaneGeometry(0.5 * FT, 0.6875 * FT), [0, 0, 0.032]);
      k.done(false);
    });
  }

  return root;
}
