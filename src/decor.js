// DECOR — owner's additions that are not on the permit plan: 50" x 50" paintings on the walls and a monstera in a
// cast cement planter in the corner west of the front door. Everything is procedural (canvas-painted textures).
import * as THREE from 'three';

export function build(ctx) {
  const { C, L, M } = ctx, FT = C.FT, g = new THREE.Group(), PI = Math.PI;

  // ================================================================== PAINTINGS
  // Abstract canvases in the room's own palette: tan clay, cement grey, bottle green, cognac, ink, cream.
  const INK = '#1d1b19', CREAM = '#e9e1d0', CLAY = '#b89a76', OCHRE = '#c8923f', RUST = '#9c4a2a', GREEN = '#1f4a36',
    SAGE = '#7d8f72', GREY = '#8b8780', BLUE = '#24385a', BLUSH = '#d9b39a';
  const PAINTERS = [
    (c, r, S) => {                                                   // stacked horizons
      wash(c, r, S, CREAM, 0.05);
      const bands = [[0.0, BLUSH], [0.18, CLAY], [0.36, OCHRE], [0.52, RUST], [0.7, GREEN], [0.86, INK]];
      for (const [y0, col] of bands) {
        c.fillStyle = col; c.globalAlpha = 0.92; c.beginPath(); c.moveTo(0, S);
        for (let x = 0; x <= S; x += S / 24) c.lineTo(x, S * (y0 + 0.06 + 0.035 * Math.sin(x / S * (3 + r() * 4) + r() * 6) + 0.02 * (r() - 0.5)));
        c.lineTo(S, S); c.fill();
      }
      c.globalAlpha = 1; sun(c, S * 0.7, S * 0.16, S * 0.09, CREAM);
    },
    (c, r, S) => {                                                   // arches
      wash(c, r, S, CLAY, 0.06);
      const cols = [RUST, CREAM, GREEN, INK, OCHRE];
      for (let i = 0; i < 5; i++) {
        const R = S * (0.46 - i * 0.075), cx = S * 0.5, cy = S * 0.78;
        c.fillStyle = cols[i]; c.beginPath(); c.moveTo(cx - R, S); c.lineTo(cx - R, cy); c.arc(cx, cy, R, PI, 0); c.lineTo(cx + R, S); c.fill();
      }
      sun(c, S * 0.2, S * 0.2, S * 0.07, INK);
    },
    (c, r, S) => {                                                   // ink gesture on cream
      wash(c, r, S, CREAM, 0.04);
      for (let i = 0; i < 5; i++) {
        c.strokeStyle = i === 3 ? RUST : INK; c.lineCap = 'round'; c.globalAlpha = 0.9;
        const x0 = S * (0.1 + r() * 0.2), y0 = S * (0.2 + r() * 0.6);
        for (let k = 0; k < 14; k++) {                               // a dry brush: many thin offset strokes
          c.lineWidth = S * (0.004 + r() * 0.012); const o = (k - 7) * S * 0.006;
          c.beginPath(); c.moveTo(x0, y0 + o);
          c.bezierCurveTo(S * (0.3 + r() * 0.1), y0 + o - S * (0.3 + i * 0.05), S * (0.6 + r() * 0.1), y0 + o + S * (0.35 - i * 0.06), S * (0.86 + r() * 0.06), S * (0.25 + i * 0.13) + o);
          c.stroke();
        }
      }
      c.globalAlpha = 1; sun(c, S * 0.74, S * 0.76, S * 0.06, OCHRE);
    },
    (c, r, S) => {                                                   // two soft colour fields
      wash(c, r, S, '#3a2b22', 0.05);
      for (const [y0, y1, col] of [[0.08, 0.5, RUST], [0.56, 0.92, OCHRE]]) for (let k = 0; k < 22; k++) {
        c.fillStyle = col; c.globalAlpha = 0.09; const e = k * S * 0.0035;
        c.fillRect(S * 0.09 - e + r() * 4, S * y0 - e + r() * 4, S * 0.82 + 2 * e, S * (y1 - y0) + 2 * e);
      }
      c.globalAlpha = 1;
    },
    (c, r, S) => {                                                   // patchwork
      wash(c, r, S, CREAM, 0.05);
      const cols = [GREEN, SAGE, CLAY, OCHRE, RUST, BLUE, GREY, BLUSH, INK]; let y = S * 0.07;
      while (y < S * 0.9) {
        const h = S * (0.1 + r() * 0.12); let x = S * 0.07;
        while (x < S * 0.9) {
          const w = Math.min(S * (0.1 + r() * 0.2), S * 0.93 - x);
          c.fillStyle = cols[Math.floor(r() * cols.length)]; c.globalAlpha = 0.86;
          c.fillRect(x + r() * 3, y + r() * 3, w - S * 0.012, Math.min(h, S * 0.93 - y) - S * 0.012); x += w;
        }
        y += h;
      }
      c.globalAlpha = 1;
    },
    (c, r, S) => {                                                   // botanical cut-outs
      wash(c, r, S, '#22332b', 0.06);
      const cols = [SAGE, CREAM, OCHRE, BLUSH, GREEN];
      for (let i = 0; i < 7; i++) {
        const cx = S * (0.18 + r() * 0.64), cy = S * (0.18 + r() * 0.64), R = S * (0.1 + r() * 0.12), a = r() * PI * 2;
        c.save(); c.translate(cx, cy); c.rotate(a); c.fillStyle = cols[i % cols.length]; c.globalAlpha = 0.9;
        c.beginPath(); c.moveTo(0, -R * 1.5); c.bezierCurveTo(R, -R * 0.8, R, R * 0.8, 0, R * 1.5); c.bezierCurveTo(-R, R * 0.8, -R, -R * 0.8, 0, -R * 1.5); c.fill();
        c.strokeStyle = INK; c.globalAlpha = 0.35; c.lineWidth = S * 0.004; c.beginPath(); c.moveTo(0, -R * 1.4); c.lineTo(0, R * 1.4); c.stroke(); c.restore();
      }
      c.globalAlpha = 1;
    },
    (c, r, S) => {                                                   // moon over green hills (hangs over the couch, picks up the rug)
      wash(c, r, S, '#d9cfb4', 0.05);
      sun(c, S * 0.62, S * 0.34, S * 0.2, OCHRE); sun(c, S * 0.62, S * 0.34, S * 0.12, CREAM);
      const hills = [[0.5, SAGE], [0.62, '#5d7a58'], [0.74, GREEN], [0.87, '#16261d']];
      for (const [y0, col] of hills) {
        c.fillStyle = col; c.globalAlpha = 0.96; c.beginPath(); c.moveTo(0, S); const ph = r() * 6, k = 1.5 + r() * 2;
        for (let x = 0; x <= S; x += S / 32) c.lineTo(x, S * (y0 + 0.07 * Math.sin(x / S * k * PI + ph) + 0.015 * Math.sin(x / S * 9 + ph)));
        c.lineTo(S, S); c.fill();
      }
      c.globalAlpha = 0.5; c.strokeStyle = CREAM; c.lineWidth = S * 0.004;
      for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(S * 0.62, S * 0.34, S * (0.24 + k * 0.035), PI * 1.05, PI * 1.95); c.stroke(); }
      c.globalAlpha = 1;
    },
  ];
  function wash(c, r, S, col, grain) {                                // ground colour + canvas tooth
    c.globalAlpha = 1; c.fillStyle = col; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? '#000' : '#fff'; c.globalAlpha = grain * r(); c.fillRect(r() * S, r() * S, 1 + r() * 2.5, 1 + r() * 2.5); }
    c.globalAlpha = 1;
  }
  function sun(c, x, y, R, col) { c.fillStyle = col; c.globalAlpha = 0.95; c.beginPath(); c.arc(x, y, R, 0, PI * 2); c.fill(); c.globalAlpha = 1; }

  const edge = new THREE.MeshStandardMaterial({ color: 0xd8cfbd, roughness: 0.95 }); edge.name = 'decorCanvasEdge';
  const maxAniso = ctx.renderer ? Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()) : 1;
  (L.ART || []).forEach((a, i) => {
    const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const pi = a.paint !== undefined ? a.paint : i;
    PAINTERS[pi % PAINTERS.length](cv.getContext('2d'), C.rng(4100 + pi * 37), S);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
    const paint = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 }); paint.name = 'decorPainting' + (i + 1);
    const u = C.unit(a.id, 'decor', 'pop'); C.place(u, a.x, a.y, a.facing, a.z);
    const s = a.size * FT, off = 0.05 * FT, dep = 0.13 * FT, fw = 0.045 * FT, gap = 0.035 * FT;   // 1.5" deep canvas in a black float frame
    const body = new THREE.Mesh(new THREE.BoxGeometry(s, s, dep), edge); body.position.z = off + dep / 2;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(s, s), paint); face.position.z = off + dep + 0.0015;
    const fo = s / 2 + gap + fw / 2, fl = s + 2 * (gap + fw), fd = dep + 0.02 * FT, frame = [];
    for (const [w, h, x, y] of [[fl, fw, 0, fo], [fl, fw, 0, -fo], [fw, fl, fo, 0], [fw, fl, -fo, 0]])
      frame.push(new THREE.BoxGeometry(w, h, fd).translate(x, y, off + fd / 2));
    frame.push(new THREE.BoxGeometry(fl, fl, 0.012 * FT).translate(0, 0, off * 0.6));                 // back panel closes the float gap
    const fr = new THREE.Mesh(mergeGeos(frame), M.trim);
    for (const m of [body, face, fr]) { m.castShadow = false; m.receiveShadow = true; u.add(m); }
    g.add(u);
  });
  function mergeGeos(list) {                                          // tiny local merge (positions + normals + uv of box geometries)
    const pos = [], nor = [], uv = [], idx = []; let base = 0;
    for (const q of list) {
      pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); uv.push(...q.attributes.uv.array);
      for (const k of q.index.array) idx.push(k + base); base += q.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx); return out;
  }

  // ================================================================== MONSTERA in a cast cement planter
  const mo = L.LOUNGE && L.LOUNGE.monstera;
  if (mo) {
    const u = C.unit('monstera', 'decor', 'rise'); u.position.copy(C.P(mo.x, mo.y, 0));
    const inner = new THREE.Group(); inner.scale.setScalar(FT); u.add(inner);      // local units: feet; X east, Y up, Z south
    const r = C.rng(7321), pr = mo.potR, ph = mo.potH;
    // planter: straight-sided cast cylinder with a thick rim and a shadow gap at the floor
    const pot = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.05], [pr - 0.09, 0.05], [pr - 0.09, 0], [pr - 0.06, 0], [pr - 0.03, 0.08], [pr, ph - 0.02], [pr, ph], [pr - 0.1, ph], [pr - 0.12, ph - 0.14], [0, ph - 0.14]]
      .map(p => new THREE.Vector2(p[0], p[1])), 36), M.cement);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(pr - 0.11, pr - 0.11, 0.04, 24).translate(0, ph - 0.13, 0),
      new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 1 }));
    pot.castShadow = pot.receiveShadow = true; soil.receiveShadow = true; inner.add(pot, soil);

    // one fenestrated leaf: heart-shaped blade along +Y from its base, deep slits toward the midrib
    const leafShape = () => {
      const W = 0.5, pts = [], half = s => W * Math.pow(Math.sin(PI * Math.pow(s, 0.62)), 0.85) * (1 - 0.12 * s);
      const side = [[0.0, 0.03], [-0.1, 0.2], [-0.06, 0.38]];                       // cordate base lobe (y, x) before the main margin
      const margin = []; for (let k = 0; k <= 34; k++) { const s = 0.02 + 0.98 * k / 34; margin.push([half(s), s * 1.0 - 0.02]); }
      const slits = [0.2, 0.34, 0.48, 0.62, 0.75];
      const right = [[0.03, 0.0], [0.2, -0.1], [0.38, -0.06]];
      for (const [x, y] of right) pts.push([x, y]);
      let si = 0;
      for (const [x, y] of margin) {
        if (si < slits.length && y >= slits[si]) {                                    // cut a narrow wedge in from the edge
          const s0 = slits[si], w = half(s0 + 0.02); pts.push([w, s0 - 0.012], [w * 0.3, s0 - 0.07], [w * 0.98, s0 + 0.022]); si++; continue;
        }
        if (si > 0 && y < slits[si - 1] + 0.03) continue;
        if (x > 0.02 || y > 0.9) pts.push([x, y]);
      }
      pts.push([0, 1.0]);
      const all = pts.concat(pts.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
      const sh = new THREE.Shape(); all.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); sh.closePath(); return sh;
    };
    const lg = new THREE.ShapeGeometry(leafShape(), 1);
    { // fold along the midrib, cup the edges and droop the tip
      const p = lg.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.22 * Math.abs(x) - 0.55 * x * x - 0.16 * y * y); }
      lg.computeVertexNormals();
    }
    const N = 36, leaves = new THREE.InstancedMesh(lg, M.leaf, N), stems = [], span = mo.h - ph - 0.25;   // owner: huge, 3/4 of the way to the ceiling
    const dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), mtx = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      // the plant sits in the south-west corner: lean leaves toward the room (east .. north), a few straight up
      const centre = i < 5, az = (-12 + 114 * ((i * 0.618 + 0.13) % 1)) * PI / 180;
      const lvl = (i * 0.381 + 0.07) % 1;                                        // leaves are spread over the whole height
      const reach = centre ? 0.2 + r() * 0.3 : 0.4 + r() * 0.45, top = ph + span * (centre ? 0.8 + 0.2 * r() : 0.22 + 0.66 * lvl);
      const size = (centre ? 1.25 : 1.35 + r() * 0.4) * (mo.r / 2.0);          // reach + size stays inside the corner, clear of the door
      const dx = Math.cos(az), dz = -Math.sin(az);                              // plan north = -Z
      const base = new THREE.Vector3((r() - 0.5) * 0.4, ph - 0.12, (r() - 0.5) * 0.4), tip = new THREE.Vector3(dx * reach, Math.min(top, mo.h - size * 0.3), dz * reach);
      const mid = new THREE.Vector3(base.x * 0.5 + tip.x * 0.25, base.y * 0.25 + tip.y * 0.85, base.z * 0.5 + tip.z * 0.25);
      const curve = new THREE.QuadraticBezierCurve3(base, mid, tip);
      stems.push(new THREE.TubeGeometry(curve, 10, 0.028, 5, false));
      // blade: length points outward and a little down, face looks up and outward
      const tilt = centre ? 0.5 : -0.15 - r() * 0.45;
      Y.set(dx, tilt, dz).normalize(); Z.copy(up).addScaledVector(Y, -up.dot(Y)).normalize(); X.crossVectors(Y, Z).normalize();
      mtx.makeBasis(X, Y, Z); dummy.quaternion.setFromRotationMatrix(mtx); dummy.rotateY((r() - 0.5) * 0.5);
      dummy.position.copy(tip); dummy.scale.setScalar(size); dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix);
    }
    leaves.castShadow = true; leaves.receiveShadow = true; inner.add(leaves);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 0.7 }); stemMat.name = 'decorMonsteraStem';
    for (const sg of stems) { const m = new THREE.Mesh(sg, stemMat); m.castShadow = true; inner.add(m); }
    // moss pole in the middle
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, span - 0.9, 8).translate(0, ph - 0.15 + (span - 0.9) / 2, 0), new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 1 }));
    pole.castShadow = true; inner.add(pole);
    g.add(u);
  }

  // ================================================================== REAR ALCOVE: arched mirror + plant (owner)
  const ua = L.BOH && L.BOH.utility;
  if (ua && ua.mirror) {
    const m = ua.mirror, u = C.unit('alcoveMirror', 'decor', 'rise'); u.position.copy(C.P(m.x, m.y, 0));
    const inner = new THREE.Group(); inner.scale.setScalar(FT); inner.rotation.y = { S: 0, E: PI / 2, N: PI, W: -PI / 2 }[m.facing]; u.add(inner);
    const arch = (w, h) => { const sh = new THREE.Shape(), r = w / 2; sh.moveTo(-r, 0); sh.lineTo(r, 0); sh.lineTo(r, h - r); sh.absarc(0, h - r, r, 0, PI, false); sh.lineTo(-r, 0); return sh; };
    const f = 0.1, outer = arch(m.w, m.h);
    outer.holes.push(new THREE.Path(arch(m.w - 2 * f, m.h - 2 * f).getPoints(28).map(q => new THREE.Vector2(q.x, q.y + f))));
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.13, bevelEnabled: false, curveSegments: 28 }).translate(0, m.z0, 0.02), M.brass);
    const glass = new THREE.Mesh(new THREE.ShapeGeometry(arch(m.w - 2 * f, m.h - 2 * f), 28).translate(0, m.z0 + f, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xc4c8c6, metalness: 1, roughness: 0.07, envMapIntensity: 2.2, emissive: 0x4a4138, emissiveIntensity: 0.55 }));   // no real reflections here: a soft warm sheen stands in for the lit room
    const back = new THREE.Mesh(new THREE.ShapeGeometry(arch(m.w, m.h), 28).translate(0, m.z0, 0.025), M.trim);
    frame.castShadow = true; for (const q of [frame, glass, back]) { q.receiveShadow = true; inner.add(q); }
    g.add(u);
  }
  if (ua && ua.plant) {
    // bird of paradise: tall paddle leaves on long stalks, leaning away from the corner it stands in
    const p = ua.plant, u = C.unit('alcovePlant', 'decor', 'rise'); u.position.copy(C.P(p.x, p.y, 0));
    const inner = new THREE.Group(); inner.scale.setScalar(FT); u.add(inner);
    const r = C.rng(5153), pr = p.potR, ph = p.potH;
    const pot = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.05], [pr - 0.09, 0.05], [pr - 0.09, 0], [pr - 0.06, 0], [pr - 0.03, 0.08], [pr, ph - 0.02], [pr, ph], [pr - 0.1, ph], [pr - 0.12, ph - 0.14], [0, ph - 0.14]]
      .map(q => new THREE.Vector2(q[0], q[1])), 32), M.cement);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(pr - 0.11, pr - 0.11, 0.04, 20).translate(0, ph - 0.13, 0), new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 1 }));
    pot.castShadow = pot.receiveShadow = true; soil.receiveShadow = true; inner.add(pot, soil);
    const cols = 4, rows = 10, v = [], ix = [];
    for (let a = 0; a <= rows; a++) for (let c = 0; c <= cols; c++) {
      const t = a / rows, sx = c / cols * 2 - 1, wd = 0.2 * Math.pow(Math.sin(PI * Math.pow(t, 0.7)), 0.6) + 0.004, x = sx * wd;
      v.push(x, t, 0.45 * Math.abs(x) - 0.2 * t * t);                                   // folded along the midrib, tip curling back
    }
    for (let a = 0; a < rows; a++) for (let c = 0; c < cols; c++) { const i0 = a * (cols + 1) + c, i1 = i0 + 1, i2 = i0 + cols + 1, i3 = i2 + 1; ix.push(i0, i1, i2, i1, i3, i2); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); bg.setIndex(ix); bg.computeVertexNormals();
    const N = 17, blades = new THREE.InstancedMesh(bg, M.leaf, N), stalks = [];
    const d = new THREE.Object3D(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), mtx = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const centre = i < 4, th = (125 + 140 * ((i * 0.618 + 0.2) % 1)) * PI / 180, dx = Math.cos(th), dz = -Math.sin(th);   // west .. south: into the room
      const len = centre ? 2.5 + 0.3 * r() : 1.9 + 0.7 * r(), lean = centre ? 0.12 + 0.1 * r() : 0.4 + 0.5 * r();
      const reach = centre ? 0.15 + 0.2 * r() : 0.45 + 0.55 * r(), lvl = (i * 0.381 + 0.11) % 1;
      const ty = ph + (p.h - ph - len * 0.9) * (centre ? 0.86 + 0.14 * r() : 0.4 + 0.5 * lvl);
      const base = new THREE.Vector3((r() - 0.5) * 0.3, ph - 0.12, (r() - 0.5) * 0.3), tip = new THREE.Vector3(dx * reach, ty, dz * reach);
      const mid = new THREE.Vector3(base.x * 0.7 + tip.x * 0.15, base.y * 0.35 + tip.y * 0.65, base.z * 0.7 + tip.z * 0.15);
      stalks.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(base, mid, tip), 8, 0.035, 5, false));
      Y.set(dx * lean, 1, dz * lean).normalize(); Z.set(dx, 0.35, dz); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z).normalize();
      mtx.makeBasis(X, Y, Z); d.quaternion.setFromRotationMatrix(mtx); d.rotateY((r() - 0.5) * 0.7);
      d.position.copy(tip); d.scale.setScalar(len); d.updateMatrix(); blades.setMatrixAt(i, d.matrix);
    }
    blades.castShadow = true; blades.receiveShadow = true; blades.frustumCulled = false; inner.add(blades);
    const sm = new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 0.7 }); sm.name = 'decorAlcoveStalk';
    for (const sg of stalks) { const q = new THREE.Mesh(sg, sm); q.castShadow = true; inner.add(q); }
    g.add(u);
  }
  return g;
}
