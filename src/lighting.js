// LIGHTING — every light fixture, every THREE.Light, the neon, and the three lighting moods.
//
// Light plan (forward renderer: every light costs every pixel, so the rig is fixed and small):
//   2 shadow casters
//     street  SpotLight   outside the storefront, cool, throws the window mullions across the lounge
//     wash    SpotLight   under the joists by the bar, pointing straight down, with a procedural HDR "cookie" (SpotLight.map)
//                         that paints the whole front-of-house lighting design in one light: a pool under each
//                         pendant, a pool on every stool / table, and a low even floor + wall wash. Because it is
//                         one shadowed light, every stool, chair and table is grounded by a real shadow.
//   16 others
//     hemi fill · 2 RectAreaLights (bottle-wall wash, under-bar glow) · 5 sconce points · 1 neon point ·
//     2 lounge-lamp points · office · restrooms · corridor/back-of-house core · 2 track spots (entry high-top, nook)
// The lights live in one group added straight to the scene (NOT a unit) so the build animation, which hides units,
// never changes the light count (that would recompile every shader). Moods only change colour / intensity.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export const MOODS = [
  { id: 'evening', label: 'Evening service' },
  { id: 'lastcall', label: 'Last call' },
  { id: 'house', label: 'House lights' },
];

// ------------------------------------------------------------------------------------------------ mood table
// colour, intensity pairs. Points/spots in candela, rect lights in nits, `wash` multiplies the cookie (which is
// authored directly in target illuminance), hemi in lux-ish. glow = emissive scale for [sconce globes, BOH LED
// discs, track / can lenses, pendant glass].
const SPEC = {
  evening: {
    exposure: 1.0, bloom: [0.38, 0.5, 1.0], bg: 0x06070b, env: 0.14,
    hemi: [0xa89c94, 0x241e1a, 0.45],
    street: [0xa9c4ff, 150], wash: [0xffbd80, 1.0], bottle: [0xffa04a, 14], under: [0xff9a40, 25],
    sconce: [0xffa55c, 1.1], neon: [0xff3d7f, 3], lamp: [0xffb673, 2.2],
    office: [0xfff0dc, 6], wc: [0xfff0dc, 6], core: [0xffc890, 10], spot: [0xffb878, 19],
    glow: [1, 1, 1, 1],
  },
  lastcall: {
    exposure: 1.08, bloom: [0.7, 0.7, 0.9], bg: 0x04050a, env: 0.07,
    hemi: [0x5a6282, 0x16131a, 0.38],
    street: [0x9db8ff, 260], wash: [0xff9a55, 0.3], bottle: [0xff9838, 16], under: [0xff8a30, 34],
    sconce: [0xff9a50, 0.45], neon: [0xff3d7f, 9], lamp: [0xffa860, 1.0],
    office: [0xfff0dc, 4.5], wc: [0xfff0dc, 4.5], core: [0xffc890, 4], spot: [0xffb070, 7],
    glow: [0.6, 0.6, 0.5, 0.8],
  },
  house: {
    exposure: 0.95, bloom: [0.12, 0.4, 1.2], bg: 0x0b0d12, env: 0.5,
    hemi: [0xfff4e6, 0x8a8078, 2.2],
    street: [0xb9ceff, 80], wash: [0xffe2c4, 1.6], bottle: [0xffd9b0, 10], under: [0xffc890, 20],
    sconce: [0xffd2a6, 1.5], neon: [0xff3d7f, 3], lamp: [0xffd2a6, 2],
    office: [0xfff4e8, 1.2], wc: [0xfff4e8, 1.2], core: [0xfff0e0, 7], spot: [0xffe0c0, 22],
    glow: [1, 1.2, 1, 1],
  },
};
const LIGHT_KEYS = ['street', 'wash', 'bottle', 'under', 'sconce', 'neon', 'lamp', 'office', 'wc', 'core', 'spot'];
const _c = new THREE.Color();
const rgb = (out, h) => { _c.set(h); out.push(_c.r, _c.g, _c.b); };
function flatten(s) {
  const v = [s.exposure, ...s.bloom]; rgb(v, s.bg); v.push(s.env);
  rgb(v, s.hemi[0]); rgb(v, s.hemi[1]); v.push(s.hemi[2]);
  for (const k of LIGHT_KEYS) { rgb(v, s[k][0]); v.push(s[k][1]); }
  v.push(...s.glow); return new Float32Array(v);
}
const VEC = Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, flatten(s)]));
const NV = VEC.evening.length, TWEEN = 0.6;
const S = { ctx: null, rig: null, mats: null, off: null, mood: null, cur: new Float32Array(NV), from: new Float32Array(NV), to: VEC.evening, k: 1, t0: 0, seen: false, hooked: false };

function write() {
  const c = S.cur, ctx = S.ctx, R = S.rig; let i = 0;
  const exposure = c[i++], bS = c[i++], bR = c[i++], bT = c[i++]; i += 3;      // (background is set once per setMood)
  const env = c[i++];
  if (ctx) {
    if (ctx.renderer) ctx.renderer.toneMappingExposure = exposure;
    if (ctx.bloom) { ctx.bloom.strength = bS; ctx.bloom.radius = bR; ctx.bloom.threshold = bT; }
    if (ctx.scene) ctx.scene.environmentIntensity = env;
  }
  if (!R) return;
  R.hemi.color.setRGB(c[i], c[i + 1], c[i + 2]); R.hemi.groundColor.setRGB(c[i + 3], c[i + 4], c[i + 5]); R.hemi.intensity = c[i + 6]; i += 7;
  for (let k = 0; k < LIGHT_KEYS.length; k++, i += 4) {
    const list = R[LIGHT_KEYS[k]];
    const I = S.off && S.off.has(LIGHT_KEYS[k]) ? 0 : c[i + 3];                 // (?lightsoff=a,b — dev aid for isolating a light)
    for (let j = 0; j < list.length; j++) { list[j].color.setRGB(c[i], c[i + 1], c[i + 2]); list[j].intensity = I; }
  }
  const m = S.mats;
  m.opal.emissiveIntensity = m.opal.userData.e0 * c[i++]; m.disc.emissiveIntensity = m.disc.userData.e0 * c[i++];
  m.lens.emissiveIntensity = m.lens.userData.e0 * c[i++]; m.smoke.emissiveIntensity = m.smoke.userData.e0 * c[i++];
}
function tick() {
  S.seen = true;                                  // a frame has been drawn with the current mood
  if (S.k >= 1) return;
  S.k = Math.min(1, (performance.now() - S.t0) / (TWEEN * 1000));   // wall clock: 0.6 s whatever the frame rate
  const e = S.k * S.k * (3 - 2 * S.k), a = S.from, b = S.to, c = S.cur;
  for (let i = 0; i < NV; i++) c[i] = a[i] + (b[i] - a[i]) * e;
  write();
}
function hook(ctx) { if (!S.hooked && ctx && ctx.onUpdate) { ctx.onUpdate(tick); S.hooked = true; } }

/** Apply a mood. Snaps when there is nothing on screen to fade from (first call, rig not built yet, no frame drawn
 *  since the previous call, or instant=true); otherwise cross-fades the lights over 0.6 s.
 *  Background colour always snaps (the app sometimes overrides it right after). */
export function setMood(id, ctx, instant = false) {
  if (!VEC[id]) id = MOODS[0].id;
  if (ctx) S.ctx = ctx;
  const snap = instant || S.mood === null || !S.rig || !S.hooked || !S.seen;
  S.mood = id; S.to = VEC[id];
  if (snap) { S.cur.set(S.to); S.k = 1; } else { S.from.set(S.cur); S.k = 0; S.t0 = performance.now(); }
  S.seen = false;
  const sc = S.ctx && S.ctx.scene;
  if (sc) { if (!(sc.background && sc.background.isColor)) sc.background = new THREE.Color(); sc.background.setRGB(S.to[4], S.to[5], S.to[6]); }
  write(); hook(S.ctx);
}

// ------------------------------------------------------------------------------------------------ build
export function build(ctx) {
  S.ctx = ctx;
  const offQ = ctx.dev && ctx.params && ctx.params.get('lightsoff'); S.off = offQ ? new Set(offQ.split(',')) : null;
  const { C, L, M } = ctx, FT = C.FT, W = L.ROOM.w, CEIL = L.CEIL;
  const BAR = L.BAR, BQ = L.BANQUETTE, LG = L.LOUNGE;
  const g = new THREE.Group();
  const rig = new THREE.Group(); rig.name = 'lightRig';
  const BOH_CEIL = 9.0;                       // est: lids over office / restrooms / storage / utility (matches the shell)
  const WI = 0.04;                            // wall-finish thickness the shell lines the walls with
  const JOIST = 0.012;                        // suspended ceiling: track and cans mount straight to the grid (was the joist depth)

  // ---------- local materials (black base + emissive so clay mode leaves them glowing)
  const glow = (c, e) => { const m = M.glow(c, e); m.userData.e0 = e; return m; };
  const mats = S.mats = {
    opal: glow(0xffd0a0, 1.5),                // sconce globes
    disc: glow(0xfff0dc, 2.0),                // BOH flush LED faces
    lens: glow(0xffd9a8, 2.4),                // track-head / downlight lenses
    smoke: new THREE.MeshPhysicalMaterial({ color: 0x3a2a1c, roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false, emissive: 0xff9a4a, emissiveIntensity: 0.14 }),
  };
  mats.smoke.userData.e0 = 0.14; mats.opal.name = 'sconceOpal'; mats.disc.name = 'ledDisc'; mats.lens.name = 'trackLens'; mats.smoke.name = 'smokedGlass';
  const black = M.blackMetal, brass = M.brass;

  // ---------- tiny geometry kit (LOCAL feet, native three axes) + per-unit merge by material
  const cylM = (r, h, mat, seg = 16, rTop = r) => new THREE.Mesh(new THREE.CylinderGeometry(rTop * FT, r * FT, h * FT, seg), mat);
  const boxM = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w * FT, h * FT, d * FT), mat);
  const sphM = (r, mat, ws = 16, hs = 12) => new THREE.Mesh(new THREE.SphereGeometry(r * FT, ws, hs), mat);
  const at = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x * FT, y * FT, z * FT); m.rotation.set(rx, ry, rz); return m; };
  const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  function rod(mat, a, b, r, seg = 8) {       // cylinder between two local points [x,y,z] (feet)
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const m = cylM(r, len, mat, seg); m.position.copy(A.add(B).multiplyScalar(0.5 * FT)); m.quaternion.setFromUnitVectors(UP, d.normalize()); return m;
  }
  function fuse(u, parts) {
    const by = new Map();
    for (const m of parts) { m.updateMatrix(); m.geometry.applyMatrix4(m.matrix); if (!by.has(m.material)) by.set(m.material, []); by.get(m.material).push(m.geometry); }
    for (const [mat, geos] of by) {
      const geo = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
      if (geos.length > 1) geos.forEach(x => x.dispose());
      u.add(new THREE.Mesh(geo, mat));
    }
    return u;
  }
  const mid = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

  // ================================================================== 1. BAR PENDANTS
  const nP = BAR.stools.length, pX = BAR.front.rect[2] - 0.35, pBot = 6.667, pR = 0.42;
  const pendY = BAR.stools.map((_, i) => BAR.y0 + 1.25 + i * (BAR.y1 - BAR.y0 - 2.5) / (nP - 1));
  pendY.forEach((y, i) => {
    const u = C.unit('pendant' + (i + 1), 'light', 'drop'); C.place(u, pX, y, 'S', CEIL);
    const drop = CEIL - pBot, gc = -(drop - pR), capTop = gc + pR + 0.26;
    fuse(u, [
      at(cylM(0.2, 0.06, brass, 20, 0.17), 0, -0.03, 0),                                   // ceiling canopy
      at(cylM(0.05, 0.1, brass, 10, 0.03), 0, -0.11, 0),
      at(cylM(0.012, -capTop - 0.14, M.rubber, 6), 0, (capTop - 0.14) / 2, 0),             // cord
      at(cylM(0.075, 0.2, brass, 14, 0.035), 0, capTop - 0.1, 0),                          // strain relief cone
      at(cylM(0.15, 0.1, brass, 20, 0.1), 0, gc + pR + 0.01, 0),                           // gallery cap on the globe
      at(cylM(0.055, 0.22, brass, 10), 0, gc + pR - 0.14, 0),                              // lamp holder
      at(sphM(0.105, M.bulb, 12, 10), 0, gc + 0.02, 0),                                    // filament bulb
      at(cylM(0.085, 0.16, M.bulb, 8, 0.05), 0, gc + 0.15, 0),
    ]);
    u.add(at(sphM(pR, mats.smoke, 24, 16), 0, gc, 0));
    g.add(u);
  });

  // ================================================================== 2. BANQUETTE SCONCES (east brick wall)
  const sconceZ = 6.0, scY = BQ.tables.map(t => mid(t.rect)[1]);
  scY.forEach((y, i) => {
    const u = C.unit('sconce' + (i + 1), 'light', 'pop'); C.place(u, W - WI, y, 'W', sconceZ - 0.42);
    fuse(u, [
      at(cylM(0.2, 0.045, brass, 24), 0, 0, 0.022, Math.PI / 2),                           // backplate
      at(cylM(0.11, 0.03, M.brassDark, 20), 0, 0, 0.055, Math.PI / 2),
      rod(brass, [0, 0, 0.04], [0, 0, 0.5], 0.026),                                        // arm out
      at(sphM(0.04, brass, 10, 8), 0, 0, 0.5),
      rod(brass, [0, 0, 0.5], [0, 0.16, 0.5], 0.026),                                      // arm up
      at(cylM(0.06, 0.07, brass, 16, 0.15), 0, 0.19, 0.5),                                 // cup
      at(cylM(0.155, 0.025, brass, 20), 0, 0.235, 0.5),                                    // gallery ring
      at(sphM(0.235, mats.opal, 20, 14), 0, 0.42, 0.5),                                    // opal globe
    ]);
    g.add(u);
  });

  // ================================================================== 3. NEON
  const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  function soften(pts, rad) {                // round the sharp corners of a hand-drawn polyline (glass bends)
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
      const ux = ax - bx, uy = ay - by, l1 = Math.hypot(ux, uy), vx = cx - bx, vy = cy - by, l2 = Math.hypot(vx, vy);
      if ((ux * vx + uy * vy) / (l1 * l2) < -0.9) { out.push(pts[i]); continue; }
      const d = Math.min(rad, l1 * 0.45, l2 * 0.45), p0 = [bx + ux / l1 * d, by + uy / l1 * d], p2 = [bx + vx / l2 * d, by + vy / l2 * d];
      for (let k = 0; k <= 4; k++) { const t = k / 4, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push([a * p0[0] + b * bx + c * p2[0], a * p0[1] + b * by + c * p2[1]]); }
    }
    out.push(pts[pts.length - 1]); return out;
  }
  /** neon tube along a 2D path (units of `s` feet, offset ox/oy, standing z feet off the mount plane) + black end boots */
  function tube(parts, path, s, ox, oy, z, r, mat, rad = 0.06) {
    const pts = soften(path, rad).map(([x, y]) => new THREE.Vector3((x * s + ox) * FT, (y * s + oy) * FT, z * FT));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    parts.push(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, pts.length * 3), r * FT, 7, false), mat));
    for (const p of [pts[0], pts[pts.length - 1]]) { const e = sphM(r * 1.25, M.plastic, 8, 6); e.position.copy(p); parts.push(e); }
  }
  // --- "B3" on the brick above the middle banquette table
  {
    const H = 2.8, zc = 8.35, yc = scY[Math.floor(scY.length / 2)];          // letter height, centre height, plan y
    const u = C.unit('neonB3', 'light', 'pop'); C.place(u, W - WI, yc, 'W', zc);
    const parts = [], ox = -0.6675 * H, oy = -H / 2, tz = 0.3, tr = 0.047;
    tube(parts, [[0, 0], [0, 1], [0.3, 1], ...arc(0.3, 0.765, 0.235, 90, -90, 10).slice(1), [0.05, 0.53]], H, ox, oy, tz, tr, M.neonPink);       // B: spine + top bowl
    tube(parts, [[0.32, 0.53], ...arc(0.32, 0.265, 0.265, 90, -90, 10).slice(1), [0.05, 0]], H, ox, oy, tz, tr, M.neonPink);                    // B: bottom bowl
    const x3 = 0.785;
    tube(parts, [...arc(x3 + 0.27, 0.76, 0.24, 155, -90, 12), [x3 + 0.13, 0.52]], H, ox, oy, tz, tr, M.neonPink);                              // 3: top
    tube(parts, [[x3 + 0.13, 0.52], [x3 + 0.29, 0.52], ...arc(x3 + 0.29, 0.26, 0.26, 90, -155, 12).slice(1)], H, ox, oy, tz, tr, M.neonPink);   // 3: bottom
    const hw = 0.7 * H;                                                       // slim black mounting frame on standoffs
    for (const y of [0.3 * H, -0.3 * H]) {
      parts.push(at(boxM(2 * hw, 0.05, 0.05, black), 0, y, 0.16));
      for (const x of [-hw + 0.15, 0, hw - 0.15]) parts.push(rod(black, [x, y, 0], [x, y, 0.16], 0.02, 6));
    }
    for (const x of [-hw, hw]) parts.push(at(boxM(0.05, 0.6 * H + 0.05, 0.05, black), x, 0, 0.16));
    for (const [x, y] of [[ox, oy + 0.3 * H], [ox, oy + 0.7 * H], [ox + 0.58 * H, oy + 0.26 * H], [ox + 0.535 * H, oy + 0.76 * H], [ox + 1.33 * H, oy + 0.76 * H], [ox + 1.34 * H, oy + 0.26 * H]])
      parts.push(rod(M.plastic, [x, y, 0.16], [x, y, tz - tr * 0.6], 0.014, 5));        // tube supports
    parts.push(at(boxM(0.6, 0.2, 0.16, black), hw + 0.42, -0.3 * H + 0.1, 0.08), rod(M.rubber, [hw + 0.12, -0.3 * H + 0.1, 0.1], [hw, -0.3 * H, 0.16], 0.012, 5));   // transformer + lead
    fuse(u, parts); g.add(u);
  }
  // --- martini-glass neon hanging inside the east storefront window, readable from the street
  {
    const wins = L.WALLS.find(w => w.id === 'south').openings.filter(o => o.kind === 'window' && o.sill < 5);
    const win = wins[wins.length - 1], xc = (win.from + win.to) / 2, Hm = 2.3, top = win.head;
    const u = C.unit('neonWindow', 'light', 'drop'); C.place(u, xc, 0.4, 'S', top);
    const cy = -(top - 6.3), parts = [], oy = cy - Hm / 2;                     // sign centre 6.3' above the floor
    tube(parts, [[0, 0.42], [-0.4, 0.95], [0.4, 0.95], [0, 0.42], [0, 0.05]], Hm, 0, oy, 0, 0.04, M.neonWarm, 0.045);   // bowl + stem
    tube(parts, [[-0.24, 0.03], [0.24, 0.03]], Hm, 0, oy, 0, 0.04, M.neonWarm);                                       // foot
    tube(parts, [[-0.02, 0.6], [0.3, 1.1]], Hm, 0, oy, 0.07, 0.028, M.neonWarm);                                      // cocktail pick
    tube(parts, arc(0.1, 0.79, 0.062, 0, 340, 12), Hm, 0, oy, 0.07, 0.035, M.neonPink, 0);                             // olive
    const pw = 0.55 * Hm, ph = 0.64 * Hm;
    for (const x of [-pw + 0.1, pw - 0.1]) parts.push(rod(M.rubber, [x, cy + ph, -0.07], [x, 0, -0.07], 0.008, 5));   // hanging wires
    parts.push(at(boxM(2 * pw, 0.04, 0.04, black), 0, cy + ph, -0.07), at(boxM(2 * pw, 0.04, 0.04, black), 0, cy - ph, -0.07));
    fuse(u, parts); g.add(u);
  }

  // ================================================================== 4. CEILING TRACK
  const lensPos = {};                                                           // world lens position of named heads
  function trackRun(name, a, b, heads) {      // a, b = plan [x,y] ends; heads = [{ t: 0..1, aim: [x,y,z], key? }]
    const alongY = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const u = C.unit(name, 'light', 'drop'); C.place(u, mx, my, alongY ? 'E' : 'S', CEIL);     // local +X runs north (E) or east (S)
    const sgn = alongY ? Math.sign(b[1] - a[1]) : Math.sign(b[0] - a[0]);
    const railY = -(JOIST + 0.045), parts = [at(boxM(len, 0.085, 0.13, black), 0, railY, 0)], lenses = [];
    for (const k of [-0.46, 0, 0.46]) parts.push(at(cylM(0.018, -railY, black, 6), k * len, railY / 2, 0), at(cylM(0.07, 0.03, black, 10), k * len, -0.015, 0));
    parts.push(at(boxM(0.5, 0.14, 0.2, black), -sgn * (len / 2 - 0.25), railY + 0.11, 0));    // live-end feed box
    const inv = new THREE.Quaternion().setFromAxisAngle(UP, -u.rotation.y), q = new THREE.Quaternion();
    for (const h of heads) {
      const lx = (h.t - 0.5) * len * sgn, pivotY = railY - 0.3;
      const hx = a[0] + (b[0] - a[0]) * h.t, hy = a[1] + (b[1] - a[1]) * h.t;
      const pw = C.P(hx, hy, CEIL + pivotY), dirW = C.P(...h.aim).sub(pw).normalize(), dir = dirW.clone().applyQuaternion(inv);
      q.setFromUnitVectors(DOWN, dir);
      parts.push(at(cylM(0.05, 0.1, black, 8), lx, railY - 0.09, 0), at(cylM(0.016, 0.16, black, 6), lx, railY - 0.2, 0), at(sphM(0.045, black, 8, 6), lx, pivotY, 0));
      const P3 = (d) => new THREE.Vector3(lx * FT, pivotY * FT, 0).addScaledVector(dir, d * FT);
      const can = cylM(0.115, 0.4, black, 16); can.position.copy(P3(0.14)); can.quaternion.copy(q); parts.push(can);
      const cap = cylM(0.095, 0.06, black, 16, 0.06); cap.position.copy(P3(-0.09)); cap.quaternion.copy(q); parts.push(cap);
      const lens = cylM(0.092, 0.02, mats.lens, 16); lens.position.copy(P3(0.335)); lens.quaternion.copy(q); lenses.push(lens);
      if (h.key) lensPos[h.key] = pw.clone().addScaledVector(dirW, 0.36 * FT);
    }
    fuse(u, parts.concat(lenses)); g.add(u);
  }
  const barMidY = (BAR.y0 + BAR.y1) / 2, stoolX = BAR.stools[0].x, topH = BAR.front.topH;
  const tbX = stoolX + 1.6;                                                     // over the walkway behind the stools
  trackRun('trackBar', [tbX, BAR.y0 + 1.5], [tbX, BAR.y1 - 1.5], [0.06, 0.24, 0.42, 0.58, 0.76, 0.94].map((t, i) =>
    ({ t, aim: i % 3 === 1 ? [1.0, BAR.y0 + 1.5 + t * (BAR.y1 - BAR.y0 - 3), 6.0] : [pX, BAR.y0 + 1.5 + t * (BAR.y1 - BAR.y0 - 3) + (i % 2 ? -1 : 1), topH] })));
  const tqX = BQ.bench.rect[0] - 1.75, bq0 = BQ.bench.rect[1] + 0.4, bq1 = BQ.bench.rect[3] - 0.5, bqm = (scY[2] + scY[3]) / 2;
  const bqHeads = (y0, y1, ys) => ys.map((y, i) => ({ t: (y - y0) / (y1 - y0), aim: i % 2 ? [W - 2.2, y, 2.5] : [W, y + 1.3, 5.0] }));
  trackRun('trackBanquetteS', [tqX, bq0], [tqX, bqm - 0.4], bqHeads(bq0, bqm - 0.4, [scY[0] - 0.9, scY[0] + 1.0, scY[1] - 0.6, scY[1] + 1.0, scY[2] - 1.4, scY[2] + 1.4]));
  trackRun('trackBanquetteN', [tqX, bqm + 0.4], [tqX, bq1], bqHeads(bqm + 0.4, bq1, [scY[3] - 0.9, scY[3] + 1.0, scY[4] - 0.9, scY[4] + 0.6]));
  const [cfX, cfY] = mid(LG.coffee.rect), sofa = LG.sofa.rect, ht = LG.highTop;
  const teX = ht.x + 4.4, te0 = ht.y - 4.4, te1 = ht.y + 3.6, tet = y => (y - te0) / (te1 - te0);   // entry run, N-S, east of the high-top
  trackRun('trackEntry', [teX, te0], [teX, te1], [
    { t: tet(ht.y - 3.6), aim: [ht.x + 1.6, 0.9, 0] },
    { t: tet(ht.y - 1.9), aim: [cfX - 1.4, 1.5, 2.2] },
    { t: tet(ht.y - 0.5), aim: [ht.x, ht.y, ht.h], key: 'entry' },
    { t: tet(ht.y + 1.2), aim: [0, ht.y + 1.5, 5.4] },
    { t: tet(ht.y + 2.9), aim: [cfX - 0.6, cfY + 1.2, LG.coffee.h] },
  ]);
  const tlX = sofa[0] - 0.45, tl0 = sofa[1] - 0.3, tl1 = sofa[3] + 0.5, tlt = y => (y - tl0) / (tl1 - tl0);   // lounge run over the sofa front
  trackRun('trackLounge', [tlX, tl0], [tlX, tl1], [
    { t: tlt(sofa[1] + 0.5), aim: [W, sofa[1] + 1.4, 5.8] },
    { t: tlt(cfY - 1.2), aim: [cfX, cfY - 0.8, LG.coffee.h] },
    { t: tlt(cfY + 0.2), aim: [W, cfY, 5.8] },
    { t: tlt(cfY + 1.6), aim: [cfX, cfY + 1.2, LG.coffee.h] },
    { t: tlt(sofa[3] - 0.3), aim: [W, sofa[3] - 1.2, 5.8] },
  ]);
  const tt = L.TWOTOPS.map(t => [...mid(t.rect), t.h]), nkY = BAR.y1 + 3.0, nk0 = [tt[0][0] - 1.8, nkY], nk1 = [tt[1][0] + 0.9, nkY];
  const nkt = x => (x - nk0[0]) / (nk1[0] - nk0[0]), ttm = [(tt[0][0] + tt[1][0]) / 2, (tt[0][1] + tt[1][1]) / 2, tt[0][2]];
  trackRun('trackNook', nk0, nk1, [
    { t: nkt(tt[0][0] - 0.8), aim: [tt[0][0] - 1.2, tt[0][1] + 1.0, 5.2] },
    { t: nkt(tt[0][0] + 0.6), aim: tt[0] },
    { t: nkt(ttm[0]), aim: ttm, key: 'nook' },
    { t: nkt(tt[1][0] - 0.4), aim: tt[1] },
    { t: nkt(tt[1][0] + 0.5), aim: [tt[1][0] + 2.5, tt[1][1] + 2.5, 0] },
  ]);

  // ================================================================== 5. BACK-OF-HOUSE FIXTURES
  const room = id => L.ROOMS.find(r => r.id === id).rect;
  function ledDisc(name, x, y, r) {
    const u = C.unit(name, 'light', 'drop'); C.place(u, x, y, 'S', BOH_CEIL);
    fuse(u, [at(cylM(r, 0.09, M.steel, 28, r + 0.03), 0, -0.045, 0), at(cylM(r + 0.06, 0.02, M.steel, 28), 0, -0.01, 0),
      at(cylM(r - 0.07, 0.02, mats.disc, 28), 0, -0.095, 0)]);
    g.add(u);
  }
  function troffer(name, x, y, w, len) {      // linear LED along plan y
    const u = C.unit(name, 'light', 'drop'); C.place(u, x, y, 'S', BOH_CEIL);
    fuse(u, [at(boxM(w, 0.12, len, M.steel), 0, -0.06, 0), at(boxM(w - 0.16, 0.02, len - 0.16, mats.disc), 0, -0.125, 0)]);
    g.add(u);
  }
  const rOff = room('office'), rAda = room('ada'), rWc = room('wc'), rSto = room('storage'), rUt = room('utility'), rCor = room('corridor');
  ledDisc('officeLight', ...mid(rOff), 0.62);
  ledDisc('adaLight', ...mid(rAda), 0.58);
  ledDisc('wcLight', ...mid(rWc), 0.5);
  troffer('storageLight', (rSto[0] + L.BOH.storage.shelves[0].rect[0]) / 2, mid(rSto)[1], 0.75, 4.0);   // over the aisle in front of the shelving
  ledDisc('utilityLight', ...mid(rUt), 0.45);
  const corX = (rCor[0] + rCor[2]) / 2, canY = [0, 1, 2].map(i => rCor[1] + (i + 0.5) * (rCor[3] - rCor[1]) / 3);
  canY.forEach((y, i) => {
    const u = C.unit('corridorCan' + (i + 1), 'light', 'drop'); C.place(u, corX, y, 'S', CEIL);
    const t = -JOIST;                                                           // cylinder hangs just below the joists
    fuse(u, [at(cylM(0.02, JOIST, black, 6), 0, t / 2, 0), at(cylM(0.09, 0.03, black, 12), 0, -0.015, 0),
      at(cylM(0.21, 0.55, black, 20), 0, t - 0.275, 0), at(cylM(0.1, 0.06, black, 12, 0.05), 0, t + 0.03, 0),
      at(cylM(0.165, 0.02, mats.lens, 20), 0, t - 0.545, 0)]);
    g.add(u);
  });

  // ================================================================== 6. THE LIGHTS
  const PL = (x, y, z, dist) => { const l = new THREE.PointLight(0xffffff, 1, dist, 2); l.position.copy(C.P(x, y, z)); rig.add(l); return l; };
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5); rig.add(hemi);

  // --- street light through the storefront (shadowed). Aim: down and north-east so the mullions rake over the
  //     coffee table and climb the sofa. Cone is fitted to the door + windows of the south wall.
  const south = L.WALLS.find(w => w.id === 'south');
  const sT = C.P(cfX, cfY, LG.coffee.h), az = 25 * Math.PI / 180, el = 35 * Math.PI / 180;
  const sDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el));
  const sPen = 0.42, street = new THREE.SpotLight(0xffffff, 100, 0, 0.5, sPen, 2);   // wide soft edge: no hard disc on the facade
  street.position.copy(sT).addScaledVector(sDir, -27 * FT); street.target.position.copy(sT);
  let sAng = 0.2; const v = new THREE.Vector3();
  for (const o of south.openings) for (const x of [o.from, o.to]) for (const z of [o.sill, o.head]) {
    v.copy(C.P(x, south.rect[3], z)).sub(street.position).normalize(); sAng = Math.max(sAng, Math.acos(v.dot(sDir)));
  }
  street.angle = Math.min(1.0, (sAng + 0.03) / (1 - sPen));
  street.castShadow = true; street.shadow.mapSize.set(2048, 2048);
  street.distance = 18;                                                          // fades out before the back of house (and sets the shadow far plane)
  street.shadow.camera.near = 3; street.shadow.bias = -0.0004; street.shadow.normalBias = 0.03;
  rig.add(street, street.target);

  // --- FOH wash with the cookie (shadowed). Straight down from just under the joists, over the stool line (not over
  //     the polished bar top, where its own mirror highlight would show from above).
  const wP = { x: BAR.front.rect[2] + 0.6, y: barMidY, z: CEIL - JOIST - 0.05 }, wAngle = 69 * Math.PI / 180;
  const wash = new THREE.SpotLight(0xffffff, 1, 0, wAngle, 0, 2);
  wash.position.copy(C.P(wP.x, wP.y, wP.z)); wash.target.position.copy(C.P(wP.x, wP.y, 0));
  wash.castShadow = true; wash.shadow.mapSize.set(2048, 2048);
  wash.shadow.camera.near = 0.12; wash.shadow.camera.far = 8; wash.shadow.bias = -0.0006; wash.shadow.normalBias = 0.025;
  wash.map = washCookie();
  rig.add(wash, wash.target);

  function washCookie() {
    // The shadow camera of a straight-down spot has +u = east and +v = north (three's lookAt degenerate-case rule),
    // so texel (u,v) is the ray (east, north, down) = (tan·(2u-1), tan·(2v-1), 1) per foot of drop.
    // Each term is authored as the ILLUMINANCE it should produce on its target surface; dividing out distance and
    // incidence here makes a pool at the far end of the room as bright as one under the light.
    const N = 512, tanA = Math.tan(wAngle), H = wP.z, data = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat;
    const fade0 = Math.tan(61 * Math.PI / 180), fade1 = Math.tan(67.5 * Math.PI / 180);
    const yN = room('nook')[3], bb = BAR.back, bX = bb.rect[2];
    const pools = [];                                                          // { x, y, z, e, sx, sy }
    pendY.forEach(y => pools.push({ x: pX, y, z: topH, e: 3.0, sx: 1.1, sy: 1.1 }));
    BAR.stools.forEach(s => pools.push({ x: s.x, y: s.y, z: s.seatH, e: 1.6, sx: 0.9, sy: 0.9 }));
    BQ.tables.forEach(t => pools.push({ x: mid(t.rect)[0], y: mid(t.rect)[1], z: t.h, e: 0.9, sx: 0.95, sy: 1.8 }));
    L.TWOTOPS.forEach(t => pools.push({ x: mid(t.rect)[0], y: mid(t.rect)[1], z: t.h, e: 0.9, sx: 1.2, sy: 1.2 }));
    pools.push({ x: cfX, y: cfY, z: LG.coffee.h, e: 0.8, sx: 1.4, sy: 2.2 });
    const E_FLOOR = 0.9, E_WALL = 0.5, E_BOTTLE = 0.8;
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = tanA * (2 * (i + 0.5) / N - 1), dn = tanA * (2 * (j + 0.5) / N - 1);
      const sec2 = 1 + dx * dx + dn * dn, sec3 = sec2 * Math.sqrt(sec2), tanT = Math.sqrt(dx * dx + dn * dn);
      const fade = 1 - sm(fade0, fade1, tanT);
      let val = 0;
      if (fade > 0) {
        // base wash: first surface along the ray (floor, perimeter wall, or the face of the back bar)
        let s = H, kind = 0, inc = 1;                                          // s = feet of drop to the hit
        if (dx < 0) { const t = (0 - wP.x) / dx; if (t < s) { s = t; kind = 1; inc = -dx; } }
        if (dx > 0) { const t = (W - wP.x) / dx; if (t < s) { s = t; kind = 1; inc = dx; } }
        if (dn < 0) { const t = (0 - wP.y) / dn; if (t < s) { s = t; kind = 1; inc = -dn; } }
        if (dn > 0) { const t = (yN - wP.y) / dn; if (t < s) { s = t; kind = 1; inc = dn; } }
        if (dx < 0) { const t = (bX - wP.x) / dx, y = wP.y + dn * t, z = H - t; if (t < s && y > BAR.y0 && y < BAR.y1 && z < bb.shelfTop) { s = t; kind = 2; inc = -dx; } }
        const m2 = s * s * FT * FT, z = H - s;
        if (kind === 0) val = E_FLOOR * m2 * sec3;
        else val = (kind === 2 ? E_BOTTLE : E_WALL * (1 - sm(6.0, 9.5, z))) * m2 * sec3 / Math.max(inc, 0.05);
        for (const p of pools) {
          const k = H - p.z, ex = (wP.x + dx * k - p.x) / p.sx, ey = (wP.y + dn * k - p.y) / p.sy, d2 = ex * ex + ey * ey;
          if (d2 < 9) val += p.e * Math.exp(-0.5 * d2) * k * k * FT * FT * sec3;
        }
        val *= fade;
      }
      const o = (j * N + i) * 4, h = half(Math.min(val, 60000));
      data[o] = data[o + 1] = data[o + 2] = h; data[o + 3] = half(1);
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
    return tex;
  }

  // --- back bar: a rect light in front of the bottle wall, and a thin one under the bar-top overhang
  RectAreaLightUniformsLib.init();
  const bb = BAR.back, barLen = BAR.y1 - BAR.y0;
  const bottle = new THREE.RectAreaLight(0xffffff, 1, (barLen - 0.6) * FT, 0.3 * FT);          // a slim valance strip, high, tipped at the shelves
  bottle.position.copy(C.P(bb.rect[2] + 0.9, barMidY, bb.shelfTop + 1.1)); bottle.lookAt(C.P(bb.rect[0] + 0.3, barMidY, 5.5)); rig.add(bottle);
  const fr = BAR.front, under = new THREE.RectAreaLight(0xffffff, 1, (barLen - 0.4) * FT, 0.22 * FT);
  under.position.copy(C.P(fr.rect[2] - 0.22, barMidY, fr.topH - 0.3)); under.lookAt(C.P(fr.rect[2] - 0.5, barMidY, 0)); rig.add(under);

  // --- banquette sconces, neon, lounge lamps (lights sit a little off the wall / above the shade so they glow
  //     softly instead of burning a hot spot into the nearest surface)
  const sconce = scY.map(y => PL(W - 1.4, y, sconceZ + 0.2, 3.6));
  const neon = PL(W - 2.0, scY[Math.floor(scY.length / 2)], 8.3, 9);
  const lamp = LG.sideTables.map(t => PL(...mid(t.rect), t.h + 2.6, 6));

  // --- back of house
  //     (room lights sit a hair ABOVE the 9' lid: unshadowed, they light the room from the fixture's position
  //      but cannot scorch a white ceiling that faces away from them)
  const office = PL(...mid(rOff), BOH_CEIL + 0.1, 5.5);
  const wc = PL(mid(rAda)[0], rAda[3] - 1.1, BOH_CEIL + 0.1, 6.5);                 // one light for both restrooms, by the shared wall
  const core = PL(corX - 0.9, canY[1], 7.0, 9.5);          // kept low so it does not burn the ceiling tile

  // --- two real track spots
  function trackSpot(key, aim, angle) {
    const l = new THREE.SpotLight(0xffffff, 1, 9, angle, 0.7, 2);
    l.position.copy(lensPos[key]); l.target.position.copy(C.P(...aim)); rig.add(l, l.target); return l;
  }
  const spotEntry = trackSpot('entry', [ht.x, ht.y, ht.h], 0.42), spotNook = trackSpot('nook', ttm, 0.56);

  S.rig = { hemi, street: [street], wash: [wash], bottle: [bottle], under: [under], sconce, neon: [neon], lamp, office: [office], wc: [wc], core: [core], spot: [spotEntry, spotNook] };
  ctx.scene.add(rig);

  // Glass must not block the street light: transparent panes stop casting shadows (materials stay untouched).
  ctx.scene.traverse(o => { if (o.isMesh && o.castShadow && !Array.isArray(o.material) && o.material.transparent && o.material.opacity < 0.6) o.castShadow = false; });

  // start from whatever mood was asked for before the rig existed (default: the first); the app's first setMood snaps
  hook(ctx); S.cur.set(S.to); S.k = 1; write();
  return g;
}
