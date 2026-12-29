// SHELL — architecture of unit B3: floors, walls with real openings + per-room finishes, trim, doors,
// ceilings (closed 10' suspended black-grid ceiling over FOH, BOH lids) and the night street outside.
// Everything is generated from layout.js (plan feet). Geometry is merged per material inside each unit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function build(ctx) {
  const { C, L, M } = ctx;
  const FT = C.FT, CEIL = L.CEIL, DOOR_H = L.DOOR_H, RW = L.ROOM.w, RD = L.ROOM.d;
  const root = new THREE.Group();

  // ------------------------------------------------------------------ local materials (same muted palette)
  const std = (name, color, roughness = 0.85, metalness = 0, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }); m.name = name; return m;
  };
  const X = {
    slab: std('shellSlab', 0x3b3a38, 0.9),
    joint: std('shellFloorJoint', 0x1d1c1b, 0.95),            // saw-cut control joints in the cement floor
    grid: std('shellCeilingGrid', 0x060606, 0.55, 0.0),        // black-painted suspension grid (satin)
    ground: std('shellGround', 0x09090b, 1.0),
    curb: std('shellCurb', 0x6f6f72, 0.85),
    paint: std('shellLanePaint', 0x5f5a48, 0.85),
    darkGlass: std('shellDarkGlass', 0x0c1117, 0.15, 0.5),
    winLit: M.glow(0xffc27a, 0.42),                           // far-side apartment windows
    winDim: M.glow(0xffb070, 0.06),                           // closed shops / neighbours
    lamp: M.glow(0xffcf9a, 2.6),                              // street-lamp lens
  };
  X.winLit.name = 'shellWinLit'; X.winDim.name = 'shellWinDim'; X.lamp.name = 'shellLamp';

  // ------------------------------------------------------------------ geometry bucket: boxes in PLAN FEET -> merged meshes
  class Bucket {
    constructor() { this.m = new Map(); }
    geo(mat, g) { let a = this.m.get(mat); if (!a) this.m.set(mat, a = []); a.push(g); return this; }
    /** box from plan x0..x1 (east), y0..y1 (north), heights z0..z1 — all feet, any order */
    box(mat, x0, y0, x1, y1, z0, z1) {
      const w = Math.abs(x1 - x0), d = Math.abs(y1 - y0), h = Math.abs(z1 - z0);
      if (w < 1e-4 || d < 1e-4 || h < 1e-4) return this;
      const g = new THREE.BoxGeometry(w * FT, h * FT, d * FT);
      g.translate((x0 + x1) / 2 * FT, (z0 + z1) / 2 * FT, -(y0 + y1) / 2 * FT);
      return this.geo(mat, g);
    }
    /** cylinder centred at plan (x,y) height z; axis 'x' (east), 'y' (north) or 'z' (up); r2 = radius at the + end */
    cyl(mat, r, len, axis, x, y, z, seg = 12, r2 = r) {
      const g = new THREE.CylinderGeometry(r2 * FT, r * FT, len * FT, seg);
      if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'y') g.rotateX(-Math.PI / 2);
      g.translate(x * FT, z * FT, -y * FT);
      return this.geo(mat, g);
    }
    /** merge per material into `target`; if origin (plan x,y,z) is given the target is moved there (unit origin) */
    flush(target, ox, oy, oz = 0, cast = true, receive = true) {
      const o = ox === undefined ? null : C.P(ox, oy, oz);
      for (const [mat, geos] of this.m) {
        const g = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
        if (o) g.translate(-o.x, -o.y, -o.z);
        const mesh = new THREE.Mesh(g, mat); mesh.name = (target.name || 'shell') + ':' + (mat.name || 'mat');
        const see = !!mat.transparent;
        mesh.castShadow = cast && !see; mesh.receiveShadow = receive && !see;
        target.add(mesh);
      }
      if (o) target.position.copy(o);
      this.m.clear(); return target;
    }
  }
  const addUnit = (name, stage, anim, bucket, ox, oy, oz, cast, receive, hide) => {
    const u = C.unit(name, stage, anim); bucket.flush(u, ox, oy, oz, cast, receive);
    if (hide) u.userData.hideFromAbove = true;
    root.add(u); return u;
  };

  // ================================================================== FLOORS
  const south = L.WALLS.find(w => w.id === 'south'), north = L.WALLS.find(w => w.id === 'north');
  const west = L.WALLS.find(w => w.id === 'west'), east = L.WALLS.find(w => w.id === 'east');
  const XW = west ? west.rect[0] : -0.38, XE = east ? east.rect[2] : RW + 0.38;      // outer faces of the unit
  const S0 = south ? south.rect[1] : -0.6, N1 = north ? north.rect[3] : RD + 0.6;
  {
    const floorMat = { foh: M.floorCement, boh: M.floorConcrete, wc: M.tileFloor };
    const groupOf = { main: 'floorMain', nook: 'floorMain', corridor: 'floorCorridor', wcLobby: 'floorCorridor',
      storage: 'floorStorage', utility: 'floorStorage' };
    const groups = new Map();
    for (const r of L.ROOMS) { const k = groupOf[r.id] || 'floor_' + r.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const [name, rooms] of groups) {
      const b = new Bucket(); let cx = 0, cy = 0;
      for (const r of rooms) { b.box(floorMat[r.finish] || M.floorConcrete, r.rect[0], r.rect[1], r.rect[2], r.rect[3], -0.1, 0);
        cx += (r.rect[0] + r.rect[2]) / 2 / rooms.length; cy += (r.rect[1] + r.rect[3]) / 2 / rooms.length; }
      addUnit(name, 'shell', 'rise', b, cx, cy, 0, false, true);
    }
    {                                                    // saw-cut control joints in the FOH cement slab (~9' bays)
      const J = new Bucket(), jw = 0.012, main = L.ROOMS.find(r => r.id === 'main'), jz0 = -0.001, jz1 = 0.0035;
      if (main) {
        const [x0, y0, x1, y1] = main.rect, n = Math.round((y1 - y0) / 9);
        for (let i = 1; i < n; i++) { const y = y0 + i * (y1 - y0) / n; J.box(X.joint, x0, y - jw / 2, x1, y + jw / 2, jz0, jz1); }
        J.box(X.joint, (x0 + x1) / 2 - jw / 2, y0, (x0 + x1) / 2 + jw / 2, y1, jz0, jz1);
        addUnit('floorJoints', 'shell', 'rise', J, (x0 + x1) / 2, (y0 + y1) / 2, 0, false, false);
      }
    }
    // structural slab under everything (shows only as the foundation edge outside)
    const b = new Bucket(); b.box(X.slab, XW, S0, XE, N1, -0.9, -0.02);
    addUnit('slab', 'shell', 'rise', b, RW / 2, RD / 2, 0, false, true);
  }

  // ================================================================== WALLS
  // --- prepare: copy, clip overlapping corners, split the two long party walls into FOH / BOH runs
  const walls = L.WALLS.map(w => ({ id: w.id, base: w.id, axis: w.axis, rect: [...w.rect], exterior: !!w.exterior,
    openings: w.openings.map(o => ({ ...o })) }));
  for (let i = 0; i < walls.length; i++) for (let j = 0; j < i; j++) {
    const A = walls[j].rect, B = walls[i].rect, k = walls[i].axis === 'x' ? 0 : 1, t = 1 - k;
    const o0 = [Math.max(A[0], B[0]), Math.max(A[1], B[1])], o1 = [Math.min(A[2], B[2]), Math.min(A[3], B[3])];
    if (o1[0] - o0[0] < 1e-3 || o1[1] - o0[1] < 1e-3) continue;                 // no real overlap
    if (o0[t] > B[t] + 1e-3 || o1[t] < B[t + 2] - 1e-3) continue;               // must span B's thickness
    if (o0[k] <= B[k] + 1e-3) B[k] = o1[k]; else if (o1[k] >= B[k + 2] - 1e-3) B[k + 2] = o0[k];
  }
  const splitAt = (id, at) => {
    const i = walls.findIndex(w => w.id === id); if (i < 0 || at == null) return;
    const w = walls[i], k = w.axis === 'x' ? 0 : 1;
    if (at <= w.rect[k] + 0.5 || at >= w.rect[k + 2] - 0.5) return;
    const a = { ...w, id: id + 'A', rect: [...w.rect], openings: w.openings.filter(o => o.to <= at) };
    const b = { ...w, id: id + 'B', rect: [...w.rect], openings: w.openings.filter(o => o.to > at) };
    a.rect[k + 2] = at; b.rect[k] = at; walls.splice(i, 1, a, b);
  };
  const midOf = (id, k) => { const w = L.WALLS.find(w => w.id === id); return w ? (w.rect[k] + w.rect[k + 2]) / 2 : null; };
  splitAt('west', midOf('officeS', 1)); splitAt('east', midOf('storS', 1));

  const inWall = (x, y, self) => walls.some(w => w !== self && x > w.rect[0] && x < w.rect[2] && y > w.rect[1] && y < w.rect[3]);
  const interior = (x, y) => x > 0 && x < RW && y > 0 && y < RD;
  const finishAt = (x, y, wall) => {
    if (!interior(x, y)) return y < 0 ? 'ext' : 'facade';
    const room = L.ROOMS.find(r => x >= r.rect[0] && x <= r.rect[2] && y >= r.rect[1] && y <= r.rect[3]);
    const f = room ? room.finish : 'foh';
    return f === 'foh' && wall.base === 'east' ? 'brick' : f;               // exposed brick on the whole FOH east wall
  };
  const uniq = a => a.sort((p, q) => p - q).filter((v, i, s) => i === 0 || v - s[i - 1] > 1e-4);
  const XS = uniq([...walls.flatMap(w => [w.rect[0], w.rect[2]]), ...L.ROOMS.flatMap(r => [r.rect[0], r.rect[2]])]);
  const YS = uniq([...walls.flatMap(w => [w.rect[1], w.rect[3]]), ...L.ROOMS.flatMap(r => [r.rect[1], r.rect[3]])]);

  // --- face helpers. A face lies on plane `pa`=plane, runs along the other plan axis (coordinate s), normal = out.
  const pt = (f, s, d) => f.pa === 'y' ? [s, f.plane + f.out * d] : [f.plane + f.out * d, s];
  const skinBox = (B, mat, f, sa, sb, za, zb, d0, d1) => f.pa === 'y'
    ? B.box(mat, sa, f.plane + f.out * d0, sb, f.plane + f.out * d1, za, zb)
    : B.box(mat, f.plane + f.out * d0, sa, f.plane + f.out * d1, sb, za, zb);
  /** rectangle (a..b) x (z0..z1) minus the cut rectangles -> list of [sa, sb, za, zb] */
  const pieces = (a, b, z0, z1, cuts) => {
    const xs = [a, b];
    for (const c of cuts) { if (c.from > a + 1e-4 && c.from < b - 1e-4) xs.push(c.from); if (c.to > a + 1e-4 && c.to < b - 1e-4) xs.push(c.to); }
    xs.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const sa = xs[i], sb = xs[i + 1]; if (sb - sa < 1e-4) continue;
      const m = (sa + sb) / 2; let spans = [[z0, z1]];
      for (const c of cuts) if (m > c.from && m < c.to) {
        const next = [];
        for (const [p, q] of spans) {
          if (c.z1 <= p || c.z0 >= q) next.push([p, q]);
          else { if (c.z0 > p) next.push([p, c.z0]); if (c.z1 < q) next.push([c.z1, q]); }
        }
        spans = next;
      }
      for (const [p, q] of spans) if (q - p > 1e-4) {
        const prev = out.find(o => Math.abs(o[1] - sa) < 1e-6 && Math.abs(o[2] - p) < 1e-6 && Math.abs(o[3] - q) < 1e-6);
        if (prev) prev[1] = sb; else out.push([sa, sb, p, q]);
      }
    }
    return out;
  };

  const BASE = 5 / 12, WAINSCOT = 3.5, TILE_H = 5.0;
  const PROUD = { foh: 0.05, brick: 0.04, boh: 0.03, wc: 0.045, ext: 0.03, facade: 0.03 };   // skin thickness at wainscot height
  const PD = 0.12;            // how far frames stand proud of the wall core
  const FRW = 0.25;           // door casing width (3")
  const FRG = 0.06;           // wall is cut back this much behind a door frame (so nothing is coplanar with the jamb)
  const capB = new Bucket(), guardB = new Bucket(), detailB = new Bucket();

  const applyFinish = (B, face, a, b, f, cuts, ea, eb) => {
    const Lr = (mat, z0, z1, proud, bucket = B) => {
      for (const [sa, sb, za, zb] of pieces(a - (ea ? proud : 0), b + (eb ? proud : 0), z0, z1, cuts)) skinBox(bucket, mat, face, sa, sb, za, zb, 0, proud);
    };
    if (f === 'foh') {
      Lr(M.wallPanel, 0, WAINSCOT, 0.05); Lr(M.wallGreen, WAINSCOT, CEIL, 0.03); Lr(M.trim, 0, BASE, 0.08);
      Lr(M.walnutDark, WAINSCOT, WAINSCOT + 0.1, 0.10, capB);                 // cap rail
      Lr(M.brass, WAINSCOT - 0.08, WAINSCOT - 0.045, 0.065, capB);            // brass inlay line under the cap
      if (b - a > 1.5) for (const [sa, sb, za, zb] of pieces(a, b, BASE, WAINSCOT - 0.1, cuts)) {   // battens on full-height panels
        if (za > BASE + 0.01 || zb < WAINSCOT - 0.11 || sb - sa < 1.2) continue;
        const n = Math.max(1, Math.round((sb - sa) / 2.0)), step = (sb - sa) / n;
        for (let i = 0; i < n; i++) { const c = sa + (i + 0.5) * step; skinBox(B, M.wallPanel, face, c - 0.06, c + 0.06, za, zb, 0, 0.07); }
      }
    } else if (f === 'brick') {
      Lr(M.wallBrick, 0, CEIL, 0.04); Lr(M.trim, 0, BASE, 0.07);
    } else if (f === 'boh') {
      Lr(M.wallBOH, 0, CEIL, 0.03); Lr(M.trim, 0, 0.33, 0.045);                // rubber cove base
    } else if (f === 'wc') {
      Lr(M.tileWall, 0, TILE_H, 0.045); Lr(M.trim, TILE_H, TILE_H + 0.07, 0.06); Lr(M.wallBOH, TILE_H, CEIL, 0.03);
    } else if (f === 'ext') {
      Lr(M.wallExterior, 0, CEIL, 0.03); Lr(M.trim, 0, 0.5, 0.05);            // storefront + plinth course
    } else {
      Lr(M.facade, 0, CEIL, 0.03);
    }
  };

  /** storefront-style sash: 4 members + optional mullions + glass, centred in the wall thickness */
  const sash = (B, wb, s0, s1, z0, z1, cm, hm, vm) => {
    const p = 0.12, d = 0.14;
    wb(M.trim, s0, s0 + p, cm - d, cm + d, z0, z1); wb(M.trim, s1 - p, s1, cm - d, cm + d, z0, z1);
    wb(M.trim, s0 + p, s1 - p, cm - d, cm + d, z0, z0 + p); wb(M.trim, s0 + p, s1 - p, cm - d, cm + d, z1 - p, z1);
    if (hm != null) wb(M.trim, s0 + p, s1 - p, cm - d, cm + d, hm, hm + 0.11);
    if (vm != null) wb(M.trim, vm - 0.055, vm + 0.055, cm - d, cm + d, z0 + p, z1 - p);
    wb(M.glassTint, s0 + p, s1 - p, cm - 0.012, cm + 0.012, z0 + p, z1 - p);
  };

  const buildWall = w => {
    const [x0, y0, x1, y1] = w.rect, ax = w.axis, B = new Bucket();
    const s0 = ax === 'x' ? x0 : y0, s1 = ax === 'x' ? x1 : y1, c0 = ax === 'x' ? y0 : x0, c1 = ax === 'x' ? y1 : x1, cm = (c0 + c1) / 2;
    const wb = (mat, sa, sb, ca, cb, za, zb) => ax === 'x' ? B.box(mat, sa, ca, sb, cb, za, zb) : B.box(mat, ca, sa, cb, sb, za, zb);
    // which side of an exterior wall is indoors (for window stools)
    const inSide = ax === 'x' ? (interior((x0 + x1) / 2, y1 + 0.05) ? 1 : -1) : (interior(x1 + 0.05, (y0 + y1) / 2) ? 1 : -1);

    // ---- openings -> cuts, frames, sashes
    const cuts = [], transoms = new Set();
    for (const o of w.openings) if (o.kind === 'door') {
      const tr = w.openings.find(t => t.kind === 'window' && Math.abs(t.from - o.from) < 0.02 && Math.abs(t.to - o.to) < 0.02 && t.sill >= o.head);
      const top = tr ? tr.head : o.head; if (tr) transoms.add(tr);
      cuts.push({ from: o.from - FRG, to: o.to + FRG, z0: -1, z1: top + FRG });
      wb(M.trim, o.from - FRW, o.from, c0 - PD, c1 + PD, 0, top + FRW);        // jamb casings (full wall depth)
      wb(M.trim, o.to, o.to + FRW, c0 - PD, c1 + PD, 0, top + FRW);
      wb(M.trim, o.from, o.to, c0 - PD, c1 + PD, top, top + FRW);              // head
      if (tr) {
        wb(M.trim, o.from, o.to, c0 - PD, c1 + PD, o.head, tr.sill);          // transom bar
        sash(B, wb, o.from, o.to, tr.sill, tr.head, cm);
      }
    }
    for (const o of w.openings) if (o.kind === 'window' && !transoms.has(o)) {
      cuts.push({ from: o.from, to: o.to, z0: o.sill, z1: o.head });
      const t = 0.07;                                                          // liner returns covering the reveal
      wb(M.trim, o.from, o.from + t, c0 - PD, c1 + PD, o.sill, o.head); wb(M.trim, o.to - t, o.to, c0 - PD, c1 + PD, o.sill, o.head);
      wb(M.trim, o.from + t, o.to - t, c0 - PD, c1 + PD, o.sill, o.sill + t); wb(M.trim, o.from + t, o.to - t, c0 - PD, c1 + PD, o.head - t, o.head);
      const tall = o.head - o.sill > 6, wide = o.to - o.from > 2.5;
      sash(B, wb, o.from + t, o.to - t, o.sill + t, o.head - t, cm, tall ? DOOR_H : null, !tall && wide ? (o.from + o.to) / 2 : null);
      const cf = inSide > 0 ? c1 : c0;                                         // interior stool under the sill
      wb(M.trim, o.from - 0.08, o.to + 0.08, cf, cf + inSide * 0.2, o.sill - 0.07, o.sill);
    }

    if (w.exterior && ax === 'x' && finishAt((x0 + x1) / 2, y0 - 0.05, w) === 'ext') {          // storefront pilasters framing the unit
      for (const xa of [x0, x1 - 0.7]) { B.box(M.trim, xa, y0 - 0.16, xa + 0.7, y0, 0, 9.02); B.box(M.trim, xa - 0.0, y0 - 0.22, xa + 0.7, y0, 0, 0.6); }
    }

    // ---- core (reads as black poche from above)
    for (const [sa, sb, za, zb] of pieces(s0, s1, 0, CEIL, cuts)) wb(M.trim, sa, sb, c0, c1, za, zb);

    // ---- finish skins on the four faces
    const faces = ax === 'x'
      ? [{ pa: 'y', plane: y0, out: -1, s0: x0, s1: x1, long: true }, { pa: 'y', plane: y1, out: 1, s0: x0, s1: x1, long: true },
         { pa: 'x', plane: x0, out: -1, s0: y0, s1: y1 }, { pa: 'x', plane: x1, out: 1, s0: y0, s1: y1 }]
      : [{ pa: 'x', plane: x0, out: -1, s0: y0, s1: y1, long: true }, { pa: 'x', plane: x1, out: 1, s0: y0, s1: y1, long: true },
         { pa: 'y', plane: y0, out: -1, s0: x0, s1: x1 }, { pa: 'y', plane: y1, out: 1, s0: x0, s1: x1 }];
    const free = (p) => !inWall(p[0], p[1], w);
    for (const f of faces) {
      const edges = (f.pa === 'y' ? XS : YS).filter(v => v > f.s0 + 0.01 && v < f.s1 - 0.01);
      const pts = [f.s0, ...edges, f.s1], segs = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1]; if (b - a < 0.01) continue;
        const p = pt(f, (a + b) / 2, 0.05), fin = inWall(p[0], p[1], w) ? null : finishAt(p[0], p[1], w);
        const last = segs[segs.length - 1];
        if (last && last.f === fin && Math.abs(last.b - a) < 1e-6) last.b = b; else segs.push({ a, b, f: fin });
      }
      for (const sg of segs) {
        if (!sg.f) continue;
        let ea = false, eb = false;
        if (!f.long) {                                                         // end caps wrap convex corners
          ea = Math.abs(sg.a - f.s0) < 1e-6 && free(pt(f, sg.a - 0.05, -0.05)) && free(pt(f, sg.a - 0.05, 0.05));
          eb = Math.abs(sg.b - f.s1) < 1e-6 && free(pt(f, sg.b + 0.05, -0.05)) && free(pt(f, sg.b + 0.05, 0.05));
          for (const [on, c, dir] of [[ea, sg.a, -1], [eb, sg.b, 1]]) {         // brass corner guards on interior corners
            if (!on || sg.f === 'ext' || sg.f === 'facade') continue;
            const q = pt(f, c + dir * 0.05, -0.3), fl = finishAt(q[0], q[1], w);
            if (fl === 'ext' || fl === 'facade') continue;
            const pe = PROUD[sg.f], pl = PROUD[fl], t = 0.012, leg = 0.14, zb = BASE + 0.01, zt = WAINSCOT - 0.1;
            skinBox(guardB, M.brassDark, f, c + dir * (pl + t), c - dir * leg, zb, zt, pe, pe + t);
            skinBox(guardB, M.brassDark, f, c + dir * (pl + t), c + dir * pl, zb, zt, -leg, pe + t);
          }
        }
        applyFinish(B, f, sg.a, sg.b, sg.f, f.long ? cuts : [], ea, eb);
      }
    }
    const u = C.unit('wall_' + w.id, 'shell', 'rise');
    B.flush(u, (x0 + x1) / 2, (y0 + y1) / 2, 0, true, true); root.add(u);
  };
  walls.forEach(buildWall);
  addUnit('wainscotCap', 'fixture', 'rise', capB, RW / 2, 20, 0, false, true);
  addUnit('cornerGuards', 'fixture', 'rise', guardB, 9.5, 45, 0, false, true);

  // ================================================================== thresholds, transition strips, entry mat, access panels
  {
    const T = new Bucket();
    for (const w of walls) for (const o of w.openings) if (o.kind === 'door') {
      const [x0, y0, x1, y1] = w.rect, c0 = w.axis === 'x' ? y0 : x0, c1 = w.axis === 'x' ? y1 : x1;
      const e = w.exterior ? 0.12 : 0.07, mat = w.exterior ? M.steel : M.brassDark, top = w.exterior ? 0.02 : 0.015;
      if (w.axis === 'x') T.box(mat, o.from, c0 - e, o.to, c1 + e, -0.03, top); else T.box(mat, c0 - e, o.from, c1 + e, o.to, -0.03, top);
    }
    // wood -> concrete strip where the utility alcove opens onto the corridor
    const util = L.ROOMS.find(r => r.id === 'utility');
    if (util) T.box(M.brassDark, util.rect[0] - 0.08, util.rect[1] + 0.03, util.rect[0] + 0.08, util.rect[3], -0.03, 0.012);
    addUnit('thresholds', 'fixture', 'rise', T, RW / 2, RD / 2, 0, false, true);

    // recessed entry mat inside the front door (rubber with aged-brass tread rails + frame)
    const en = L.WALLS.flatMap(w => w.openings).find(o => o.id === 'entry');
    if (en) {
      const m = new Bucket(), xa = en.from + 0.05, xb = en.to - 0.05, ya = 0.14, yb = 3.25;
      m.box(M.rubber, xa, ya, xb, yb, 0, 0.012);
      m.box(M.brassDark, xa - 0.06, ya - 0.06, xb + 0.06, ya, 0, 0.016); m.box(M.brassDark, xa - 0.06, yb, xb + 0.06, yb + 0.06, 0, 0.016);
      m.box(M.brassDark, xa - 0.06, ya, xa, yb, 0, 0.016); m.box(M.brassDark, xb, ya, xb + 0.06, yb, 0, 0.016);
      for (let y = ya + 0.28; y < yb - 0.1; y += 0.3) m.box(M.brassDark, xa + 0.04, y - 0.03, xb - 0.04, y + 0.03, 0, 0.018);
      addUnit('entryMat', 'fixture', 'rise', m, (xa + xb) / 2, (ya + yb) / 2, 0, false, true);
    }

    // access panels: a stainless one low in the water-heater alcove, a black one high on the corridor wall
    const a = new Bucket();
    const sn = L.WALLS.find(w => w.id === 'storN');
    if (sn) { const y = sn.rect[3], xb = sn.rect[2] - 0.75, xa = xb - 1.5;
      a.box(M.steel, xa - 0.07, y, xb + 0.07, y + 0.045, 0.93, 2.57); a.box(M.steel, xa, y, xb, y + 0.06, 1.0, 2.5);
      a.box(M.blackMetal, xb - 0.2, y, xb - 0.1, y + 0.075, 1.7, 1.8); }
    const cw = L.WALLS.find(w => w.id === 'corridorW');
    if (cw) { const od = cw.openings.find(o => o.id === 'office'), ad = cw.openings.find(o => o.id === 'ada');
      if (od && ad) { const ym = (od.to + ad.from) / 2, x = cw.rect[2];
        a.box(M.blackMetal, x, ym - 0.67, x + 0.045, ym + 0.67, 7.83, 9.17); a.box(M.blackMetal, x, ym - 0.6, x + 0.06, ym + 0.6, 7.9, 9.1);
        a.box(M.steel, x, ym + 0.42, x + 0.075, ym + 0.5, 8.45, 8.55); } }
    addUnit('accessPanels', 'fixture', 'pop', a, 9.5, 50, 0, false, true);
  }

  // ================================================================== DOORS
  for (const def of L.DOORS) {
    const u = C.unit('door_' + def.id, 'fixture', 'rise');
    const pivot = ctx.doors.makePivot(def.id), d = ctx.doors.byId[def.id];
    // The leaf sits on the far side of the hinge line from the swing (like a real butt hinge), so the open leaf
    // lies inside the clear opening instead of inside the jamb. n = distance from the hinge plane, away from the swing.
    const zs = Math.sign(d.a1 - d.a0) || 1;
    const w = def.width, t = def.thick || 0.15, D = new Bucket();
    const lb = (mat, xa, xb, ya, yb, na, nb) => {
      if (xb - xa < 1e-4 || yb - ya < 1e-4 || Math.abs(nb - na) < 1e-4) return;
      const g = new THREE.BoxGeometry((xb - xa) * FT, (yb - ya) * FT, Math.abs(nb - na) * FT);
      g.translate((xa + xb) / 2 * FT, (ya + yb) / 2 * FT, zs * (na + nb) / 2 * FT); D.geo(mat, g);
    };
    const lc = (mat, r, len, axis, x, y, n, seg = 10) => {
      const g = new THREE.CylinderGeometry(r * FT, r * FT, len * FT, seg);
      if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'n') g.rotateX(Math.PI / 2);
      g.translate(x * FT, y * FT, zs * n * FT); D.geo(mat, g);
    };
    const xa = 0.02, xb = w - 0.02, ya = 0.035, yb = DOOR_H - 0.03, na = 0.012, nb = t;
    const hinges = mat => [0.85, DOOR_H / 2, DOOR_H - 0.85].forEach(y => lc(mat, 0.028, 0.36, 'y', 0.035, y, -0.02, 8));
    if (def.style === 'glass') {
      const st = 0.3, bot = 0.8;
      lb(M.blackMetal, xa, xa + st, ya, yb, na, nb); lb(M.blackMetal, xb - st, xb, ya, yb, na, nb);
      lb(M.blackMetal, xa + st, xb - st, yb - st, yb, na, nb); lb(M.blackMetal, xa + st, xb - st, ya, ya + bot, na, nb);
      lb(M.glassTint, xa + st, xb - st, ya + bot, yb - st, (na + nb) / 2 - 0.012, (na + nb) / 2 + 0.012);
      const xp = xb - st / 2;
      for (const [face, dir] of [[na, -1], [nb, 1]]) {                           // vertical brass pull bar, both sides
        const n = face + dir * 0.17;
        lc(M.brass, 0.042, 2.7, 'y', xp, 3.85, n, 12);
        for (const y of [2.9, 4.8]) { lc(M.brass, 0.026, 0.17, 'n', xp, y, face + dir * 0.085, 8); lc(M.brass, 0.05, 0.02, 'n', xp, y, face + dir * 0.01, 10); }
      }
      lb(M.brass, xb - st + 0.06, xb - 0.06, 3.05, 3.3, na - 0.008, nb + 0.008);   // lock escutcheon
    } else if (def.style === 'metal') {
      lb(M.doorMetal, xa, xb, ya, yb, na, nb);
      lb(M.doorMetal, xa + 0.02, xb - 0.02, ya + 0.02, yb - 0.02, na - 0.006, nb + 0.006);   // slight face reveal at the edges
      // panic hardware on the interior (push) face
      const f = nb + 0.006;
      lb(M.steel, xa + 0.22, xb - 0.22, 3.17, 3.43, f, f + 0.06);               // rail
      lb(M.steel, xa + 0.32, xb - 0.62, 3.21, 3.39, f + 0.06, f + 0.15);        // push pad
      lb(M.steel, xb - 0.58, xb - 0.16, 3.07, 3.53, f, f + 0.12);               // latch head
      lb(M.steel, xa + 0.1, xb - 0.1, 0.1, 0.9, f, f + 0.008);                  // kick plate
      lb(M.steel, xb - 0.33, xb - 0.17, 3.9, 4.3, f, f + 0.03);                 // closer / rim cylinder plate
      hinges(M.steel);
      if (def.id === 'rearL') lb(M.steel, xb - 0.08, xb + 0.05, ya, yb, na - 0.022, na - 0.006);   // astragal over the meeting stiles
    } else {
      // 2-panel shaker door: recessed panels inside full-thickness stiles + rails
      const st = 0.4, rec = 0.022;
      lb(M.doorWood, xa + st, xb - st, ya, yb, na + rec, nb - rec);
      lb(M.doorWood, xa, xa + st, ya, yb, na, nb); lb(M.doorWood, xb - st, xb, ya, yb, na, nb);
      lb(M.doorWood, xa + st, xb - st, yb - st, yb, na, nb); lb(M.doorWood, xa + st, xb - st, 2.9, 3.5, na, nb);
      lb(M.doorWood, xa + st, xb - st, ya, 0.85, na, nb);
      const xh = xb - 0.22, yh = 3.2;
      for (const [face, dir] of [[na, -1], [nb, 1]]) {                           // brass lever set + kick plate, both sides
        lc(M.brass, 0.085, 0.024, 'n', xh, yh, face + dir * 0.012, 14);
        lc(M.brass, 0.028, 0.11, 'n', xh, yh, face + dir * 0.07, 8);
        lb(M.brass, xh - 0.36, xh + 0.035, yh - 0.03, yh + 0.03, Math.min(face + dir * 0.105, face + dir * 0.145), Math.max(face + dir * 0.105, face + dir * 0.145));
        lb(M.brass, xa + 0.1, xb - 0.1, 0.1, 0.74, Math.min(face, face + dir * 0.006), Math.max(face, face + dir * 0.006));
      }
      hinges(M.brass);
      if (def.id === 'ada' || def.id === 'wc') lb(M.brass, w / 2 - 0.27, w / 2 + 0.27, 4.75, 5.3, na + rec - 0.012, na + rec);   // blank restroom plate, corridor side
    }
    D.flush(pivot); u.add(pivot); root.add(u);
  }

  // ================================================================== CEILINGS
  {
    // closed suspended ceiling at CEIL: black acoustic tile laid in a black-painted 2' x 2' grid (owner's direction)
    const b = new Bucket(); b.box(M.ceiling, XW + 0.08, S0 + 0.1, XE - 0.08, N1 - 0.08, CEIL, CEIL + 0.3);
    addUnit('ceilingDeck', 'shell', 'drop', b, RW / 2, RD / 2, CEIL, true, true, true);

    const MOD = 2, TEE = 0.078, GZ0 = CEIL - 0.022, GZ1 = CEIL + 0.01;          // 15/16" tee, face 1/4" proud of the tile
    const fit = len => { let n = Math.floor(len / MOD), bd = (len - n * MOD) / 2; if (bd < 0.5) { n--; bd += MOD / 2; } return [n, bd]; };
    const [nx, bx] = fit(RW), [ny, by] = fit(RD);
    const GX = Array.from({ length: nx + 1 }, (_, i) => bx + i * MOD), GY = Array.from({ length: ny + 1 }, (_, i) => by + i * MOD);
    const cellX = i => bx + (i + 0.5) * MOD, cellY = j => by + (j + 0.5) * MOD, rowOf = y => Math.max(0, Math.min(ny - 1, Math.floor((y - by) / MOD)));
    const inFOH = (x, y) => L.ROOMS.some(r => r.finish === 'foh' && x > r.rect[0] + 0.3 && x < r.rect[2] - 0.3 && y > r.rect[1] + 0.3 && y < r.rect[3] - 0.3);
    const third = Math.ceil(GY.length / 3);
    ['ceilingGridFront', 'ceilingGridMid', 'ceilingGridRear'].forEach((name, k) => {
      const ys = GY.slice(k * third, (k + 1) * third); if (!ys.length) return;
      const ya = k === 0 ? 0 : ys[0] - MOD / 2, yb = k === 2 ? RD : ys[ys.length - 1] + MOD / 2;
      const B = new Bucket();
      for (const x of GX) B.box(X.grid, x - TEE / 2, ya, x + TEE / 2, yb, GZ0, GZ1);            // mains, north-south
      for (const y of ys) B.box(X.grid, 0, y - TEE / 2, RW, y + TEE / 2, GZ0, GZ1);             // cross tees
      B.box(X.grid, 0, ya, 0.07, yb, GZ0, GZ1); B.box(X.grid, RW - 0.07, ya, RW, yb, GZ0, GZ1); // wall angle on the long walls
      if (k === 0) B.box(X.grid, 0, 0, RW, 0.07, GZ0, GZ1); if (k === 2) B.box(X.grid, 0, RD - 0.07, RW, RD, GZ0, GZ1);
      addUnit(name, 'shell', 'drop', B, RW / 2, (ya + yb) / 2, CEIL, false, true, true);
    });

    // lay-in air devices and sprinkler heads (the duct, conduit and sprinkler main are above the tile now)
    const A = new Bucket(), k = M.blackMetal;
    const frame = (cx, cy, half, w, z0, z1) => {
      A.box(k, cx - half, cy - half, cx + half, cy - half + w, z0, z1); A.box(k, cx - half, cy + half - w, cx + half, cy + half, z0, z1);
      A.box(k, cx - half, cy - half + w, cx - half + w, cy + half - w, z0, z1); A.box(k, cx + half - w, cy - half + w, cx + half, cy + half - w, z0, z1);
    };
    const supply = (i, y) => {                                                    // 24x24 square-cone supply diffuser
      const cx = cellX(i), cy = cellY(rowOf(y));
      frame(cx, cy, 0.96, 0.1, CEIL - 0.03, CEIL);
      [[0.78, 0.055], [0.56, 0.085], [0.34, 0.115]].forEach(([h, d]) => frame(cx, cy, h, 0.07, CEIL - d - 0.012, CEIL - d + 0.012));
      A.box(k, cx - 0.16, cy - 0.16, cx + 0.16, cy + 0.16, CEIL - 0.145, CEIL - 0.125);
      A.box(X.grid, cx - 0.9, cy - 0.9, cx + 0.9, cy + 0.9, CEIL - 0.004, CEIL + 0.01);   // dark throat behind the cones
    };
    const ret = (i, y) => {                                                       // 24x24 louvred return grille
      const cx = cellX(i), cy = cellY(rowOf(y));
      frame(cx, cy, 0.96, 0.09, CEIL - 0.03, CEIL);
      for (let n = 0; n < 14; n++) { const yy = cy - 0.84 + n * (1.68 / 13); A.box(k, cx - 0.87, yy - 0.02, cx + 0.87, yy + 0.02, CEIL - 0.028, CEIL - 0.006); }
      A.box(X.grid, cx - 0.9, cy - 0.9, cx + 0.9, cy + 0.9, CEIL - 0.004, CEIL + 0.01);
    };
    const SUP = Math.min(nx - 1, 5);                                              // column over the main aisle, clear of the track runs
    for (const y of [8, 16, 24, 35, 44.3]) supply(SUP, y);
    ret(3, 33); ret(4, 52.3);
    for (let j = 1; j < ny; j += 5) for (const i of [1, 6]) {                     // pendent sprinkler heads on ~10' centres
      const x = cellX(i), y = cellY(j); if (!inFOH(x, y)) continue;
      A.cyl(M.chrome, 0.045, 0.14, 'z', x, y, CEIL - 0.07, 8); A.cyl(M.chrome, 0.085, 0.014, 'z', x, y, CEIL - 0.145, 10);
      A.cyl(k, 0.13, 0.012, 'z', x, y, CEIL - 0.006, 12);
    }
    addUnit('ceilingAir', 'shell', 'drop', A, RW / 2, RD / 2, CEIL, false, true, true);

    // plain 9' lids over back-of-house rooms and restrooms
    const LID = 9.0;
    for (const r of L.ROOMS) if (r.finish !== 'foh') {
      const B = new Bucket(); B.box(M.ceilingBOH, r.rect[0], r.rect[1], r.rect[2], r.rect[3], LID, LID + 0.08);
      addUnit('lid_' + r.id, 'shell', 'drop', B, (r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2, LID, false, true, true);
    }
    // bulkhead closing the gap between the corridor's open ceiling and the utility-alcove lid (alcove has no door)
    const util = L.ROOMS.find(r => r.id === 'utility'), sw = L.WALLS.find(w => w.id === 'storW');
    if (util && sw) {
      const B = new Bucket(), xa = sw.rect[0], xb = sw.rect[2], ya2 = util.rect[1], yb2 = util.rect[3], hz = 8.0, xm = (xa + xb) / 2;
      B.box(M.wallGreen, xa - 0.04, ya2, xm, yb2, hz, CEIL - 0.02); B.box(M.wallBOH, xm, ya2, xb + 0.035, yb2, hz, CEIL - 0.02);
      B.box(M.trim, xa - 0.06, ya2, xb + 0.055, yb2, hz - 0.08, hz); B.box(M.trim, xa - 0.04, ya2, xb + 0.035, yb2, CEIL - 0.02, CEIL);
      addUnit('utilityBulkhead', 'shell', 'drop', B, xm, (ya2 + yb2) / 2, CEIL, true, true, true);
    }
  }

  // ================================================================== OUTSIDE (cheap night street)
  {
    const XA = -150, XB = 170;                 // how far the street runs east-west
    const SW_Y = S0 - 10.1, CURB_Y = S0 - 10.6;  // sidewalk edge / curb face
    const FY = S0 - 45.4;                      // face of the buildings across the street
    const FAR_CURB = FY + 7.5;
    const SIDE = -0.03, STREET = -0.5;

    // our sidewalk + curb
    let b = new Bucket();
    b.box(M.sidewalk, XA, SW_Y, XB, S0, -1.0, SIDE); b.box(X.curb, XA, CURB_Y, XB, SW_Y, -1.0, SIDE);
    for (let x = -42; x < 62; x += 6) b.box(X.curb, x - 0.04, SW_Y, x + 0.04, S0 - 0.3, SIDE, SIDE + 0.012);   // score joints
    addUnit('sidewalk', 'shell', 'rise', b, RW / 2, S0 - 5, 0, false, true);

    // street
    b = new Bucket(); b.box(M.asphalt, XA, FAR_CURB, XB, CURB_Y, -1.0, STREET);
    const ym = (FAR_CURB + CURB_Y) / 2;
    for (let x = -66; x < 90; x += 11) b.box(X.paint, x, ym - 0.17, x + 4.5, ym + 0.17, STREET, STREET + 0.012);
    addUnit('street', 'shell', 'rise', b, RW / 2, ym, 0, false, true);

    // far side: sidewalk, a row of dark buildings with a handful of lit windows, street lamps
    b = new Bucket(); const rnd = C.rng(73);
    b.box(M.sidewalk, XA, FY, XB, FAR_CURB, -1.0, SIDE);
    const blocks = [[-96, -58, 31], [-58, -21, 38], [-21, 19, 27], [19, 57, 41], [57, 98, 33]];
    for (const [xa, xb, h] of blocks) {
      b.box(M.facade, xa, FY - 8, xb, FY, -0.2, h); b.box(M.facade, xa + 0.3, FY - 0.3, xb - 0.3, FY + 0.3, h - 1.2, h - 0.6);  // cornice
      b.box(M.facade, xa, FY, xb, FY + 0.25, 9.6, 10.4);                                  // storefront band
      for (let x = xa + 3; x + 8 < xb - 2; x += 11.5) {                               // ground-floor shop windows
        b.box(rnd() < 0.3 ? X.winDim : X.darkGlass, x, FY, x + 8, FY + 0.08, 1.6, 8.6);
      }
      for (let z = 12.5; z + 5.5 < h - 2; z += 10.5) for (let x = xa + 3; x + 3 < xb - 2; x += 6.6) {
        const lit = rnd() < 0.2 && z < 26;
        b.box(lit ? X.winLit : X.darkGlass, x, FY, x + 3, FY + 0.08, z, z + 5.5);
        b.box(M.facade, x - 0.2, FY, x + 3.2, FY + 0.2, z - 0.25, z);                   // sill
      }
    }
    const lampPost = (B, x, y, dir) => {
      B.cyl(M.blackMetal, 0.33, 2.2, 'z', x, y, SIDE + 1.1, 10, 0.24);
      B.cyl(M.blackMetal, 0.18, 12.9, 'z', x, y, SIDE + 2.2 + 6.45, 8, 0.12);
      B.box(M.blackMetal, x - 0.08, y, x + 0.08, y + dir * 3.3, 14.86, 15.06);
      B.box(M.blackMetal, x - 0.45, y + dir * 2.4, x + 0.45, y + dir * 4.3, 14.74, 15.0);
      B.box(X.lamp, x - 0.34, y + dir * 2.56, x + 0.34, y + dir * 4.14, 14.6, 14.74);
    };
    for (const x of [-48, 10.5, 66]) lampPost(b, x, FAR_CURB - 1.3, 1);
    addUnit('farSide', 'shell', 'rise', b, RW / 2, FY, 0, false, true);

    // two street lamps on our side, flanking the storefront
    [[XW - 6.5, 'W'], [XE + 5.5, 'E']].forEach(([x, n]) => { const B = new Bucket(); lampPost(B, x, SW_Y + 0.9, -1);
      addUnit('streetLamp' + n, 'shell', 'rise', B, x, SW_Y + 0.9, 0, false, false); });

    // fascia / blank sign band + parapet above our storefront (hidden in plan / iso views)
    const PAR = 14;
    b = new Bucket();
    b.box(M.wallExterior, XW, S0 - 0.42, XE, S0 - 0.02, 9.02, 12);
    b.box(M.trim, XW, S0 - 0.5, XE, S0 - 0.02, 11.86, 12.04); b.box(M.trim, XW, S0 - 0.47, XE, S0 - 0.02, 9.02, 9.14);
    b.box(M.wallExterior, XW, S0 - 0.03, XE, 0, CEIL, PAR); b.box(M.trim, XW, S0 - 0.12, XE, 0.08, PAR, PAR + 0.15);
    addUnit('fascia', 'shell', 'drop', b, RW / 2, S0, CEIL, false, true, true);

    // neighbouring storefronts continuing the facade line ~20' each side
    const neighbour = (name, xa, xb, wins, door) => {
      const B = new Bucket();
      B.box(M.facade, xa, S0, xb, 0, -0.1, PAR); B.box(M.facade, xa, S0 - 0.12, xb, 0.08, PAR, PAR + 0.15);
      B.box(M.facade, xa, S0 - 0.25, xb, S0, 9.3, 11.6);                                 // their (dark) sign band
      for (const [x0, x1, lit] of wins) { B.box(M.facade, x0 - 0.15, S0 - 0.06, x1 + 0.15, S0, 1.35, 9.15);
        B.box(lit ? X.winDim : X.darkGlass, x0, S0 - 0.09, x1, S0, 1.5, 9.0);
        B.box(M.facade, x0, S0 - 0.13, x1, S0, 6.9, 7.05);
        for (let x = x0 + 3; x < x1 - 1.5; x += 3) B.box(M.facade, x - 0.07, S0 - 0.13, x + 0.07, S0, 1.5, 9.0); }
      B.box(M.facade, door - 0.2, S0 - 0.06, door + 3.2, S0, 0, 9.15); B.box(X.darkGlass, door, S0 - 0.09, door + 3, S0, 0.6, 7.0);
      addUnit(name, 'shell', 'rise', B, (xa + xb) / 2, S0 / 2, 0, false, true, true);
    };
    neighbour('neighbourWest', XW - 20, XW, [[XW - 17.5, XW - 12.2, true], [XW - 4.2, XW - 1.2, false]], XW - 9.4);
    neighbour('neighbourEast', XE, XE + 20, [[XE + 1.4, XE + 4.4, false], [XE + 10.2, XE + 17.6, true]], XE + 5.6);

    // service alley behind the rear wall + blank wall opposite
    b = new Bucket();
    b.box(M.sidewalk, XW - 14, N1, XE + 14, N1 + 8, -0.6, SIDE);
    b.box(M.facade, XW - 14, N1 + 8, XE + 14, N1 + 8.7, -0.1, 13); b.box(M.facade, XW - 14, N1 + 7.92, XE + 14, N1 + 8.78, 13, 13.15);
    b.box(M.sidewalk, XW - 14, N1 + 7.7, XE + 14, N1 + 8, SIDE, 0.35);                      // wheel-stop kerb at the wall
    addUnit('alley', 'shell', 'rise', b, RW / 2, N1 + 4, 0, false, true);

    // the rest of our block + a very large dark ground so nothing floats
    b = new Bucket();
    b.box(X.ground, XA, S0, XB, N1 + 60, -1.0, -0.1);
    b.box(X.ground, -1500, -1500, 1500, 1500, -1.2, STREET - 0.06);
    addUnit('ground', 'shell', 'rise', b, RW / 2, RD / 2, 0, false, true);

    // a few hundred faint stars high up
    const sr = C.rng(11), N = 320, pos = new Float32Array(N * 3), R = 330;
    for (let i = 0; i < N; i++) {
      const az = sr() * Math.PI * 2, el = (0.1 + 0.9 * sr() * sr()) * Math.PI / 2 * 0.95 + 0.06;
      pos[i * 3] = Math.cos(az) * Math.cos(el) * R + RW / 2 * FT; pos[i * 3 + 1] = Math.sin(el) * R; pos[i * 3 + 2] = Math.sin(az) * Math.cos(el) * R - RD / 2 * FT;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xc9d4ff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false }));
    stars.name = 'stars'; stars.frustumCulled = false;
    const su = C.unit('stars', 'shell', 'rise'); su.add(stars); root.add(su);
  }

  if (ctx.dev && ctx.params && ctx.params.has('shellstats')) ctx.log(root.children.map(u => { let n = 0, t = 0; u.traverse(o => { if (o.isMesh) { n++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return u.name + ':' + n + '/' + t; }).join('  '));
  return root;
}
