// Clearance audit: checks the layout the way a careful designer would before construction.
// Everything is computed ONCE at build, in plan feet, straight from layout.js (2D footprints only).
//   1. exact clearance field (distance from every 1.5" grid cell to the nearest obstacle footprint)
//   2. passage-width classes by morphological opening (largest disc that covers a cell)
//   3. named checks (aisles, doors, restroom, routes, egress, operations)  -> report
//   4. a floor overlay (heat map + arcs + dimensions + labels)             -> group
// This is a DESIGN CHECK using ADA / IBC style numbers as guidance. It is not a code certification.
export function buildAudit(ctx) {
  const { THREE, L, C } = ctx;
  const FT = C.FT;
  const tStart = performance.now(); let tMark = tStart; const timings = {};
  const lap = name => { const t = performance.now(); timings[name] = +(t - tMark).toFixed(1); tMark = t; };

  // ------------------------------------------------------------------ formatting
  const fi = ft => {                              // feet-inches to the nearest half inch: 2'-10½"
    let hi = Math.round(Math.abs(ft) * 24); const f = Math.floor(hi / 24); hi -= f * 24;
    const i = `${hi >> 1}${hi & 1 ? '½' : ''}"`;
    return (ft < 0 ? '-' : '') + (f ? `${f}'-${i}` : i);
  };
  const inch = ft => { const hi = Math.round(Math.abs(ft) * 24); return hi === 1 ? '½"' : `${hi >> 1}${hi & 1 ? '½' : ''}"`; };
  const ftx = ft => `${ft.toFixed(1)} ft`;
  const r2 = v => Math.round(v * 100) / 100;
  // Facts read off the permit sheet (A1.0 code analysis, door tags) that layout.js does not carry.
  const PLAN = { load: 46, seating: 27, standing: 15, bar: 2, office: 1, storage: 1, parts: 'fixed seating 400 SF / 15 = 27, standing area 75 SF / 5 = 15, bar 2, office 1, storage 1',
    exitsRequired: 1, exitsProvided: 2, commonPath: 100, travel: 200, pathShown: 70,
    entryWestWall: 35 / 12,                        // the plan draws 2'-11" of wall west of the front door; the owner says "almost 4 feet"
    storageDoorTag: '2468', storageLeaf: 28 / 12,    // 2'-4" x 6'-8" leaf
    iceMakerRoom: 'storage room', mopSinkRoom: 'rear alcove' };   // where the sheet draws E8 and E10; the owner is moving both to the office
  const FV = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] };

  // ------------------------------------------------------------------ obstacles (layout footprints + open door leaves)
  const leafRect = d => {
    const [hx, hy] = d.hinge, t = (d.thick || 0.15) / 2, ex = hx + d.open[0] * d.width, ey = hy + d.open[1] * d.width;
    return Math.abs(d.open[0]) > 0.5 ? [Math.min(hx, ex), hy - t, Math.max(hx, ex), hy + t]
                                     : [hx - t, Math.min(hy, ey), hx + t, Math.max(hy, ey)];
  };
  const OBS = L.allObstacles().map(o => ({ ...o }));
  for (const d of L.DOORS) OBS.push({ id: 'leaf_' + d.id, kind: 'leaf', rect: leafRect(d), h: L.DOOR_H, door: d });
  const NO = OBS.length;
  const oC = new Uint8Array(NO), o0 = new Float64Array(NO), o1 = new Float64Array(NO), o2 = new Float64Array(NO), o3 = new Float64Array(NO);
  OBS.forEach((o, k) => { o.k = k;
    if (o.circle) { oC[k] = 1; o0[k] = o.circle[0]; o1[k] = o.circle[1]; o2[k] = o.circle[2]; }
    else { o0[k] = o.rect[0]; o1[k] = o.rect[1]; o2[k] = o.rect[2]; o3[k] = o.rect[3]; } });
  const byId = Object.fromEntries(OBS.map(o => [o.id, o]));
  // things that are NOT on the architect's plan: results that hinge on them are "assumed". Either tagged `est` in layout.js
  // (the office furniture), owner items the permit plan does not show (the entry high-top, the monstera planter, the bar
  // return that closes the south end of the bar), or equipment the owner is moving to a room the plan does not draw it in.
  const MOVED = new Set(['iceMaker', 'mopSink']);
  const EST = new Set(['desk', 'officeChair', 'hightop', 'monstera', 'barReturn', ...MOVED]);
  const LOOSE = new Set(['hightop', 'officeChair', 'desk', 'coffee', 'armchair', 'plant', 'monstera']);

  function dist(k, x, y) {                        // distance from a point to obstacle k (0 inside)
    if (oC[k]) { const d = Math.hypot(x - o0[k], y - o1[k]) - o2[k]; return d > 0 ? d : 0; }
    const dx = x < o0[k] ? o0[k] - x : x > o2[k] ? x - o2[k] : 0, dy = y < o1[k] ? o1[k] - y : y > o3[k] ? y - o3[k] : 0;
    return dx === 0 ? dy : dy === 0 ? dx : Math.hypot(dx, dy);
  }
  function proj(k, x, y) {                        // closest point of obstacle k to a point
    if (oC[k]) { const dx = x - o0[k], dy = y - o1[k], l = Math.hypot(dx, dy) || 1; return [o0[k] + dx / l * o2[k], o1[k] + dy / l * o2[k]]; }
    return [Math.min(o2[k], Math.max(o0[k], x)), Math.min(o3[k], Math.max(o1[k], y))];
  }
  function ray(ox, oy, dx, dy, maxT, skip) {      // first obstacle along a unit ray
    let best = maxT, hit = null;
    for (let k = 0; k < NO; k++) {
      if (skip && skip(OBS[k])) continue;
      let t = Infinity;
      if (oC[k]) {
        const fx = ox - o0[k], fy = oy - o1[k], b = fx * dx + fy * dy, c = fx * fx + fy * fy - o2[k] * o2[k];
        if (c <= 0) t = 0; else { const q = b * b - c; if (q >= 0) { const s = -b - Math.sqrt(q); if (s >= 0) t = s; } }
      } else {
        let t0 = 0, t1 = Infinity, ok = true;
        if (Math.abs(dx) < 1e-12) { if (ox <= o0[k] || ox >= o2[k]) ok = false; }
        else { let a = (o0[k] - ox) / dx, b = (o2[k] - ox) / dx; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
        if (ok) { if (Math.abs(dy) < 1e-12) { if (oy <= o1[k] || oy >= o3[k]) ok = false; }
          else { let a = (o1[k] - oy) / dy, b = (o3[k] - oy) / dy; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; } }
        if (ok && t0 < t1) t = t0;
      }
      if (t < best) { best = t; hit = OBS[k]; }
    }
    return { t: best, hit };
  }
  function gapPair(ka, kb, px, py) {              // exact shortest gap between two convex footprints, near (px,py)
    let a = proj(ka, px, py), b = proj(kb, a[0], a[1]);
    for (let i = 0; i < 8; i++) { a = proj(ka, b[0], b[1]); b = proj(kb, a[0], a[1]); }
    return { w: Math.hypot(a[0] - b[0], a[1] - b[1]), pa: a, pb: b, a: OBS[ka].id, b: OBS[kb].id };
  }
  function gapAt(px, py) {                        // the two footprints that pinch the space at a point, and the exact gap
    let ka = -1, da = Infinity;
    for (let k = 0; k < NO; k++) { const d = dist(k, px, py); if (d < da) { da = d; ka = k; } }
    const qa = proj(ka, px, py), ax = qa[0] - px, ay = qa[1] - py, al = Math.hypot(ax, ay) || 1;
    let kb = -1, db = Infinity;
    for (let k = 0; k < NO; k++) { if (k === ka) continue; const q = proj(k, px, py), bx = q[0] - px, by = q[1] - py, bl = Math.hypot(bx, by) || 1;
      if ((ax * bx + ay * by) / (al * bl) > -0.3) continue; if (bl < db) { db = bl; kb = k; } }
    if (kb < 0) return { w: 2 * da, pa: qa, pb: [px - ax, py - ay], a: OBS[ka].id, b: null };
    return gapPair(ka, kb, px, py);
  }
  const DOOR_BY = Object.fromEntries(L.DOORS.map(d => [d.id, d]));
  const dn = d => d.label.replace(/\s*door$/i, '');   // 'Front door' -> 'Front', so labels read 'Front door, ...'
  const NICE = { backbar: 'back bar', frontbar: 'front bar', barReturn: 'bar return', bench: 'banquette', sofa: 'sofa', loveseat: 'loveseat', armchair: 'lounge armchair',
    coffee: 'coffee table', plant: 'planter', monstera: 'monstera planter', hightop: 'high-top table', handSink: 'bar hand sink', adaToilet: 'ADA toilet', adaSink: 'ADA lavatory',
    wcToilet: 'toilet', wcSink: 'lavatory', mopSink: 'mop sink', iceMaker: 'ice machine', desk: 'office desk', officeChair: 'office chair', waterHeater: 'water heater' };
  const WALLN = { south: 'south (front) wall', north: 'north (rear) wall', west: 'west wall', east: 'east wall', officeS: 'office south partition', officeN: 'office / ADA restroom partition',
    adaN: 'partition between the restrooms', corridorW: 'corridor west wall', nib: 'corridor nib wall', wcE: 'existing restroom east wall', wcJog: 'existing restroom jog wall',
    wcDoor: 'existing restroom door wall', storS: 'storage south wall', storW: 'storage wall', storN: 'storage north wall' };
  const nice = id => { if (!id) return 'open space'; if (NICE[id]) return NICE[id]; let m;
    if ((m = /^leaf_(.+)$/.exec(id))) return `open ${DOOR_BY[m[1]] ? dn(DOOR_BY[m[1]]).replace(/^./, ch => ch.toLowerCase()) : m[1]} door`;
    if ((m = /^stool(\d+)$/.exec(id))) return 'bar stool ' + m[1];
    if ((m = /^bqc(\d+)$/.exec(id))) return 'banquette chair ' + m[1];
    if ((m = /^bq(\d+)$/.exec(id))) return 'banquette table ' + m[1];
    if (/^tt\d[ab]$/.test(id)) return 'two-top chair ' + id; if (/^tt\d$/.test(id)) return 'two-top table ' + id;
    if (/^side/.test(id)) return 'side table'; if (/^shelf/.test(id)) return 'storage shelving';
    if (byId[id] && byId[id].kind === 'wall') return WALLN[id.replace(/_\d+$/, '')] || id.replace(/_\d+$/, '') + ' wall'; return id; };
  const estNote = ids => { const u = [...new Set(ids)], e = u.filter(i => EST.has(i) && !MOVED.has(i)), m = u.filter(i => MOVED.has(i));
    return (e.length ? ` Assumed (not on plan): ${e.map(nice).join(', ')}.` : '') + (m.length ? ` Moved to the office by the owner, position assumed: ${m.map(nice).join(', ')}.` : ''); };

  // ------------------------------------------------------------------ 1. grid + exact clearance field
  const H = 0.125;                                // 1.5 inch cells
  const RW = L.ROOM.w, RD = L.ROOM.d;
  const X0 = -0.5, Y0 = -0.75;                    // padded so exterior door thresholds are on the grid
  const nx = Math.ceil((RW + 0.5 - X0) / H), ny = Math.ceil((RD + 0.75 - Y0) / H), NC = nx * ny;
  const cxOf = i => X0 + (i + 0.5) * H, cyOf = j => Y0 + (j + 0.5) * H;
  const ciOf = x => Math.min(nx - 1, Math.max(0, Math.floor((x - X0) / H))), cjOf = y => Math.min(ny - 1, Math.max(0, Math.floor((y - Y0) / H)));
  const cellAt = (x, y) => cjOf(y) * nx + ciOf(x);
  const cellXY = c => [cxOf(c % nx), cyOf((c / nx) | 0)];
  const tunnels = [];                             // exterior door openings: free through the wall thickness
  for (const w of L.WALLS) if (w.exterior) for (const p of w.openings) if (p.kind === 'door')
    tunnels.push(w.axis === 'x' ? [p.from, w.rect[1] - 0.3, p.to, w.rect[3] + 0.3] : [w.rect[0] - 0.3, p.from, w.rect[2] + 0.3, p.to]);
  const D = new Float32Array(NC), near = new Int16Array(NC).fill(-1), free = new Uint8Array(NC), interior = new Uint8Array(NC);
  const SD = new Float32Array(NC).fill(-H);      // signed clearance (negative inside footprints), only used to draw smooth edges
  const ord = new Int32Array(NO), dyk = new Float64Array(NO); for (let k = 0; k < NO; k++) ord[k] = k;
  for (let j = 0; j < ny; j++) {
    const y = cyOf(j);
    // obstacles sorted by their distance in y from this row, so the inner loop can stop early
    for (let k = 0; k < NO; k++) dyk[k] = oC[k] ? Math.max(0, Math.abs(y - o1[k]) - o2[k]) : y < o1[k] ? o1[k] - y : y > o3[k] ? y - o3[k] : 0;
    for (let a = 1; a < NO; a++) { const k = ord[a], v = dyk[k]; let b = a - 1; while (b >= 0 && dyk[ord[b]] > v) { ord[b + 1] = ord[b]; b--; } ord[b + 1] = k; }
    for (let i = 0; i < nx; i++) {
      const x = cxOf(i), c = j * nx + i;
      const inRoom = x > 0 && x < RW && y > 0 && y < RD;
      let valid = inRoom;
      if (!valid) for (const t of tunnels) if (x > t[0] && x < t[2] && y > t[1] && y < t[3]) { valid = true; break; }
      if (!valid) continue;
      let best = Infinity, bk = -1;
      for (let q = 0; q < NO; q++) {
        const k = ord[q], dy = dyk[k]; if (dy * dy >= best) break;
        let d;
        if (oC[k]) { d = Math.hypot(x - o0[k], y - o1[k]) - o2[k]; if (d < 0) d = 0; d *= d; }
        else { const dx = x < o0[k] ? o0[k] - x : x > o2[k] ? x - o2[k] : 0; d = dx * dx + dy * dy; }
        if (d < best) { best = d; bk = k; if (d === 0) break; }
      }
      near[c] = bk;
      if (best > 0) { SD[c] = D[c] = Math.sqrt(best); free[c] = 1; interior[c] = inRoom ? 1 : 0; }
      else SD[c] = oC[bk] ? Math.hypot(x - o0[bk], y - o1[bk]) - o2[bk] : -Math.min(x - o0[bk], o2[bk] - x, y - o1[bk], o3[bk] - y);
    }
  }
  // ridge refinement: where two neighbouring cells are closest to DIFFERENT obstacles the true clearance peaks
  // between their centres. Solve for that peak so a 36.0" aisle reads 36.0" instead of losing up to one cell.
  const Dr = D.slice();
  const ridge = (c, n) => {
    if (!free[c] || !free[n] || near[c] === near[n]) return;
    const [x0, y0] = cellXY(c), [x1, y1] = cellXY(n), A = near[c], B = near[n];
    const a0 = D[c], a1 = dist(A, x1, y1), b0 = dist(B, x0, y0), b1 = D[n], den = (a1 - a0) - (b1 - b0);
    if (den < 1e-9) return;
    const t = Math.min(1, Math.max(0, (b0 - a0) / den)), v = a0 + t * (a1 - a0), m = t < 0.5 ? c : n;
    if (v > Dr[m]) Dr[m] = v;
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i; if (i + 1 < nx) ridge(c, c + 1); if (j + 1 < ny) ridge(c, c + nx); }
  lap('clearanceField');

  // ------------------------------------------------------------------ 2. passage-width classes (opening by a disc)
  const INF = 1e12, nmax = Math.max(nx, ny);
  const ef = new Float64Array(nmax), ed = new Float64Array(nmax), ez = new Float64Array(nmax + 1), ev = new Int32Array(nmax);
  function dt1(n) {                               // Felzenszwalb & Huttenlocher 1D squared distance transform
    let k = 0; ev[0] = 0; ez[0] = -INF; ez[1] = INF;
    for (let q = 1; q < n; q++) {
      let p = ev[k], s = ((ef[q] + q * q) - (ef[p] + p * p)) / (2 * q - 2 * p);
      while (s <= ez[k]) { k--; p = ev[k]; s = ((ef[q] + q * q) - (ef[p] + p * p)) / (2 * q - 2 * p); }
      k++; ev[k] = q; ez[k] = s; ez[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (ez[k + 1] < q) k++; const p = ev[k]; ed[q] = (q - p) * (q - p) + ef[p]; }
  }
  function edtSq(mask) {                          // exact squared Euclidean distance (in cells) to the nearest set cell
    const out = new Float32Array(NC);
    for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) ef[j] = mask[j * nx + i] ? 0 : INF; dt1(ny); for (let j = 0; j < ny; j++) out[j * nx + i] = ed[j]; }
    for (let j = 0; j < ny; j++) { const o = j * nx; for (let i = 0; i < nx; i++) ef[i] = out[o + i]; dt1(nx); for (let i = 0; i < nx; i++) out[o + i] = ed[i]; }
    return out;
  }
  const WIDTHS = [32 / 12, 36 / 12, 44 / 12];     // FAIL < 32" <= TIGHT < 36" <= OK < 44" <= GENEROUS
  const cls = new Int8Array(NC).fill(-1);         // -1 blocked, 0 FAIL, 1 TIGHT, 2 OK, 3 GENEROUS
  for (let c = 0; c < NC; c++) if (free[c]) cls[c] = 0;
  const core = new Uint8Array(NC), cover = [];   // cover[w][c] <= 0 where a W-wide disc reaches cell c
  WIDTHS.forEach((w, wi) => {
    const r = w / 2; let any = false;
    for (let c = 0; c < NC; c++) { core[c] = free[c] && Dr[c] >= r - 1e-4 ? 1 : 0; if (core[c]) any = true; }
    const cv = new Float32Array(NC).fill(1); cover.push(cv);
    if (!any) return;
    const d2 = edtSq(core), lim = (r + H / 2) / H;
    for (let c = 0; c < NC; c++) { cv[c] = (Math.sqrt(d2[c]) - lim) * H; if (free[c] && cv[c] <= 0) cls[c] = wi + 1; }
  });
  const area = [0, 0, 0, 0];
  for (let c = 0; c < NC; c++) if (interior[c]) area[cls[c]] += H * H;
  lap('passageWidth');

  // ------------------------------------------------------------------ graph searches on the grid
  const S2 = Math.SQRT2;
  const NBX = [1, -1, 0, 0, 1, 1, -1, -1], NBY = [0, 0, 1, -1, 1, -1, 1, -1], NBW = [1, 1, 1, 1, S2, S2, S2, S2];
  const hIds = new Int32Array(NC * 8 + 16), hKeys = new Float32Array(NC * 8 + 16); let hN = 0, hTop = 0;
  const hPush = (id, key) => { let i = hN++; while (i > 0) { const p = (i - 1) >> 1; if (hKeys[p] <= key) break; hIds[i] = hIds[p]; hKeys[i] = hKeys[p]; i = p; } hIds[i] = id; hKeys[i] = key; };
  const hPop = () => { const top = hIds[0]; hTop = hKeys[0]; hN--;
    if (hN > 0) { const id = hIds[hN], key = hKeys[hN]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= hN) break; if (c + 1 < hN && hKeys[c + 1] < hKeys[c]) c++; if (hKeys[c] >= key) break; hIds[i] = hIds[c]; hKeys[i] = hKeys[c]; i = c; }
      hIds[i] = id; hKeys[i] = key; }
    return top; };
  function dijkstra(src, mask) {                  // shortest walking distance (ft), 8-neighbour, no corner cutting
    const dd = new Float32Array(NC).fill(Infinity), par = new Int32Array(NC).fill(-1);
    hN = 0; dd[src] = 0; hPush(src, 0);
    while (hN) {
      const c = hPop(), dc = hTop; if (dc > dd[c]) continue;
      const i = c % nx, j = (c / nx) | 0;
      for (let q = 0; q < 8; q++) {
        const ii = i + NBX[q], jj = j + NBY[q]; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const n = jj * nx + ii; if (!mask[n]) continue;
        if (q > 3 && !(mask[c + NBX[q]] && mask[c + NBY[q] * nx])) continue;
        const nd = Math.fround(dc + NBW[q] * H);
        if (nd < dd[n]) { dd[n] = nd; par[n] = c; hPush(n, nd); }
      }
    }
    return { dist: dd, par };
  }
  function widest(src, box) {                     // maximin: for every cell, the largest clearance radius you can keep all the way from src
    const B = new Float32Array(NC).fill(-1), par = new Int32Array(NC).fill(-1);   // box = [x0,y0,x1,y1] keeps the search inside one room
    const ia = box ? ciOf(box[0]) : 0, ib = box ? ciOf(box[2]) : nx - 1, ja = box ? cjOf(box[1]) : 0, jb = box ? cjOf(box[3]) : ny - 1;
    hN = 0; B[src] = Dr[src]; hPush(src, -B[src]);
    while (hN) {
      const c = hPop(), b = -hTop; if (b < B[c]) continue;
      const i = c % nx, j = (c / nx) | 0;
      for (let q = 0; q < 8; q++) {
        const ii = i + NBX[q], jj = j + NBY[q]; if (ii < ia || jj < ja || ii > ib || jj > jb) continue;
        const n = jj * nx + ii; if (!free[n]) continue;
        if (q > 3 && !(free[c + NBX[q]] && free[c + NBY[q] * nx])) continue;
        const nb = Math.fround(Math.min(b, Dr[n]));
        if (nb > B[n]) { B[n] = nb; par[n] = c; hPush(n, -nb); }
      }
    }
    return { B, par };
  }
  const trace = (par, from) => { const p = []; for (let c = from; c >= 0; c = par[c]) p.push(c); return p; };
  function bottleneck(wd, tc) {                   // narrowest point on the widest route to cell tc, measured exactly
    if (wd.B[tc] < 0) return null;
    const path = trace(wd.par, tc); let m = path[0];
    for (const c of path) if (Dr[c] < Dr[m]) m = c;
    const [mx, my] = cellXY(m), g = gapAt(mx, my);
    return { ...g, grid: 2 * Dr[m], cell: [mx, my], at: [(g.pa[0] + g.pb[0]) / 2, (g.pa[1] + g.pb[1]) / 2], path };
  }
  const BODY = 0.75;                              // walking body radius (18" wide person)
  const walk = new Uint8Array(NC);
  for (let c = 0; c < NC; c++) walk[c] = free[c] && Dr[c] >= BODY - 1e-4 ? 1 : 0;
  function los(ax, ay, bx, by) {                  // straight walk possible between two points?
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len / (H * 0.5)));
    for (let s = 0; s <= n; s++) { const t = s / n; if (!walk[cellAt(ax + (bx - ax) * t, ay + (by - ay) * t)]) return false; }
    return true;
  }
  function pull(pts) {                            // string-pull a grid path into straight runs
    const once = p => { const out = [p[0]]; let i = 0;
      while (i < p.length - 1) { let j = i + 1, step = 32;
        while (step >= 1) { const t = Math.min(p.length - 1, j + step); if (t > j && los(p[i][0], p[i][1], p[t][0], p[t][1])) j = t; else step >>= 1; }
        out.push(p[j]); i = j; }
      return out; };
    return once(once(pts).reverse()).reverse();
  }
  const plen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
  const solid = o => o.kind !== 'wall' && o.kind !== 'leaf';
  function snap(x, y, field, R = 6) {             // nearest walkable, connected cell that is not on the far side of a wall
    const c0 = cellAt(x, y); if (walk[c0] && field[c0] < Infinity) return { c: c0, d: 0 };
    const i0 = ciOf(x), j0 = cjOf(y), n = Math.ceil(R / H), ja = Math.max(0, j0 - n), jb = Math.min(ny - 1, j0 + n), ia = Math.max(0, i0 - n), ib = Math.min(nx - 1, i0 + n);
    const sees = (c, d) => { const [px, py] = cellXY(c); return !ray(x, y, (px - x) / d, (py - y) / d, d, solid).hit; };
    let bc = -1, bd = Infinity;
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) { const c = j * nx + i; if (!walk[c] || !(field[c] < Infinity)) continue; const d = Math.hypot(cxOf(i) - x, cyOf(j) - y); if (d < bd) { bd = d; bc = c; } }
    if (bc < 0) return null; if (sees(bc, bd)) return { c: bc, d: bd };
    const cand = [];
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) { const c = j * nx + i; if (!walk[c] || !(field[c] < Infinity)) continue; cand.push([Math.hypot(cxOf(i) - x, cyOf(j) - y), c]); }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [d, c] of cand) if (sees(c, d)) return { c, d };
    return null;
  }
  function route(dj, x, y, s = snap(x, y, dj.dist)) {   // walking route from (x,y) back to the dijkstra source: smoothed polyline + length
    if (!s) return null;
    const cells = trace(dj.par, s.c), pts = pull(cells.map(cellXY));
    if (s.d > 1e-6) pts.unshift([x, y]);
    return { pts, len: plen(pts), grid: dj.dist[s.c] + s.d, snap: s.d };
  }

  // ------------------------------------------------------------------ 3. named checks
  const checks = [];
  let report_route36 = null, benchGap = null;
  const pinches = [];                             // the narrowest point of each public route, to see what causes it
  const add = c => { c.value = c.value == null ? null : r2(c.value); c.required = c.required == null ? null : r2(c.required);
    c.at = c.at ? [r2(c.at[0]), r2(c.at[1])] : null; c.note = (c.note || '').trim(); c.assumed = !!c.assumed; checks.push(c); return c; };
  const dims = [];                                // floor dimension call-outs for the overlay
  const paths = [];                               // polylines for the overlay

  // clear floor straight out from one face of a footprint: the least depth anywhere along that face (open door leaves ignored)
  function frontClear(r, facing, skipId, maxT = 12, leaves = false) {   // leaves: count door leaves standing open as well
    const F = FV[facing], along = F[0] ? r[3] - r[1] : r[2] - r[0]; let m = { t: maxT, hit: null }, ms = along / 2;
    for (let s = 0.05; s <= along - 0.049; s += 0.05) {
      const ox = F[0] ? (F[0] > 0 ? r[2] : r[0]) + F[0] * 0.01 : r[0] + s, oy = F[1] ? (F[1] > 0 ? r[3] : r[1]) + F[1] * 0.01 : r[1] + s;
      const h = ray(ox, oy, F[0], F[1], maxT, o => o.id === skipId || (!leaves && o.kind === 'leaf')); if (h.t < m.t - 1e-9) { m = h; ms = s; } }
    const v = m.t + 0.01, a = F[0] ? [F[0] > 0 ? r[2] : r[0], r[1] + ms] : [r[0] + ms, F[1] > 0 ? r[3] : r[1]];
    return { v, hit: m.hit ? m.hit.id : null, a, b: [a[0] + F[0] * v, a[1] + F[1] * v], F };
  }
  // footprints (not open door leaves) that stand in a plan rectangle
  function blockers(R, skip, tol = 0.02) {
    const out = [];
    for (const o of OBS) { if (o.kind === 'leaf' || (skip && skip(o))) continue;
      const hit = o.circle ? dist(o.k, Math.min(R[2], Math.max(R[0], o.circle[0])), Math.min(R[3], Math.max(R[1], o.circle[1]))) === 0
                           : o.rect[0] < R[2] - tol && o.rect[2] > R[0] + tol && o.rect[1] < R[3] - tol && o.rect[3] > R[1] + tol;
      if (hit) out.push(o.id); }
    return out;
  }
  const mid = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

  // ---- bartender aisle
  const BB = L.BAR.back.rect, FB = L.BAR.front.rect, AX = (BB[2] + FB[0]) / 2;      // back bar, front bar, aisle centreline
  // The owner closes the south (entrance) end of the bar with a return, so the aisle is a dead end entered from the north only.
  const RET = L.BAR.returnS && byId.barReturn ? L.BAR.returnS.rect : null;
  const AISLE = L.BAR.aisle && L.BAR.aisle.rect ? L.BAR.aisle.rect : [BB[2], RET ? RET[3] : FB[1], FB[0], FB[3]];
  {
    const y0 = Math.max(BB[1], FB[1], RET ? RET[3] : -Infinity), y1 = Math.min(BB[3], FB[3]), my = (y0 + y1) / 2;
    const g = gapPair(byId.backbar.k, byId.frontbar.k, AX, my);
    const st = g.w >= 3 - 0.005, tags = (L.BAR.back.equipment || []).map(e => e.tag).sort().join(', ');
    add({ id: 'bar_aisle', group: 'aisles', label: 'Bartender aisle, clear width', value: g.w, valueText: fi(g.w), required: 3, requiredText: '36" min, 42" preferred',
      pass: st, status: st ? 'pass' : 'fail', at: [AX, my + 1.6],
      note: `Back bar to front bar die, constant over the ${fi(y1 - y0)} where the two face each other` + (RET ? `, from the bar return at the south end northward` : '') + `. Meets the 36" working minimum; 42" is the usual preference when two bartenders pass, and the doors of the undercounter equipment (${tags}) open into this aisle.` +
        (RET ? ` With the south end closed there is no second way out, so two people working the aisle have to pass each other in this width.` : '') });
    dims.push({ a: [g.pa[0], my + 2.6], b: [g.pb[0], my + 2.6], text: `${fi(g.w)} bar aisle`, status: st ? 'pass' : 'fail', off: [0, 0.9] });
  }
  // ---- stools <-> banquette chairs
  {
    let best = null;
    for (const s of L.BAR.stools) for (const c of L.BANQUETTE.chairs) {
      const g = gapPair(byId[s.id].k, byId[c.id].k, (s.x + c.x) / 2, (s.y + c.y) / 2); if (!best || g.w < best.w - 1e-6) best = g;
    }
    const ok = best.w >= 3 - 0.005;
    add({ id: 'stool_chair_aisle', group: 'aisles', label: 'Aisle, bar stools to banquette chairs', value: best.w, valueText: fi(best.w), required: 3, requiredText: '36" min, 44" preferred',
      pass: ok, status: ok ? 'pass' : 'fail', at: [(best.pa[0] + best.pb[0]) / 2, (best.pa[1] + best.pb[1]) / 2],
      note: `Tightest pair: ${nice(best.a)} to ${nice(best.b)}, furniture as drawn and unoccupied. A pulled-out stool or chair takes several inches of this.` });
    dims.push({ a: best.pa, b: best.pb, text: `${fi(best.w)} aisle`, status: ok ? 'pass' : 'fail', off: [0, 0.9] });
  }
  // ---- banquette bench access between tables
  {
    const ts = L.BANQUETTE.tables.slice().sort((a, b) => a.rect[1] - b.rect[1]); let g = Infinity, at = null;
    for (let i = 1; i < ts.length; i++) { const w = ts[i].rect[1] - ts[i - 1].rect[3]; if (w < g) { g = w; at = [(ts[i].rect[0] + ts[i].rect[2]) / 2, ts[i].rect[1] - w / 2]; } }
    benchGap = g;
    add({ id: 'bench_access', group: 'aisles', label: 'Banquette bench access, gap between tables', value: g, valueText: fi(g), required: 1, requiredText: '12" min accessway',
      pass: g >= 1, status: g >= 1 ? 'pass' : 'warn', at,
      note: `Bench sitters leave through the gaps between the 16" tables. Above the 12" seating-accessway minimum, but nobody walks through it squarely; tables are loose and will be shifted.` });
  }
  // ---- lounge
  {
    let best = null;
    for (const id of ['sofa', 'loveseat', 'armchair']) { const c = L.LOUNGE.coffee.rect, g = gapPair(byId.coffee.k, byId[id].k, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2); g.id = id; if (!best || g.w < best.w) best = g; }
    const all = ['sofa', 'loveseat', 'armchair'].map(id => `${nice(id)} ${inch(gapPair(byId.coffee.k, byId[id].k, 12.6, 6).w)}`).join(', ');
    add({ id: 'lounge_gap', group: 'aisles', label: 'Lounge, coffee table to seating', value: best.w, valueText: inch(best.w), required: 14 / 12, requiredText: '14"–18" typical',
      pass: best.w >= 14 / 12, status: best.w >= 14 / 12 ? 'pass' : 'warn', at: [(best.pa[0] + best.pb[0]) / 2, (best.pa[1] + best.pb[1]) / 2],
      note: `Leg room between the coffee table and each piece: ${all}. Comfort guidance only; loose furniture, a smaller table fixes it.` });
  }

  // ---- doors
  const hostWall = d => L.WALLS.find(w => {
    const [hx, hy] = d.hinge, r = w.rect; if (hx < r[0] - 0.05 || hx > r[2] + 0.05 || hy < r[1] - 0.05 || hy > r[3] + 0.05) return false;
    const a = w.axis === 'x' ? hx : hy; return w.openings.some(p => p.kind === 'door' && a >= p.from - 0.05 && a <= p.to + 0.05); });
  const doorInfo = {};
  const roomAt = p => { const r = L.ROOMS.find(r => p[0] >= r.rect[0] && p[0] <= r.rect[2] && p[1] >= r.rect[1] && p[1] <= r.rect[3]);
    if (r && r.id === 'utility' && !(L.BOH.utility && L.BOH.utility.mopSink)) return 'rear alcove';   // the layout still labels this zone "Mop sink"; the sink is in the office now
    return r ? r.label.toLowerCase().replace(/^new a\.d\.a\. unisex$/, 'ADA restroom').replace(/^existing unisex$/, 'existing restroom').replace(/^mop sink$/, 'mop sink alcove').replace(/^storage$/, 'storage room') : 'room'; };
  const arcs = [];
  for (const d of L.DOORS) {
    const [hx, hy] = d.hinge, w = hostWall(d), t = (d.thick || 0.15) / 2;
    const a = w.axis === 'x' ? hx : hy, op = w.openings.find(p => p.kind === 'door' && a >= p.from - 0.05 && a <= p.to + 0.05);
    const intr = Math.max(0, Math.min(a + t, op.to) - Math.max(a - t, op.from));   // how far the open leaf (as modelled) stands in the opening
    const mates = L.DOORS.filter(o => { const ww = hostWall(o), aa = ww.axis === 'x' ? o.hinge[0] : o.hinge[1]; return ww === w && aa >= op.from - 0.05 && aa <= op.to + 0.05; });
    const leafClear = (mates.length > 1 ? d.width : op.to - op.from) - intr;
    // swing arc
    const a0 = Math.atan2(d.closed[1], d.closed[0]); let da = Math.atan2(d.open[1], d.open[0]) - a0;
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const hits = new Map();                         // obstacle id -> how far it reaches inside the swing radius
    const cand = []; for (let k = 0; k < NO; k++) { const o = OBS[k]; if (o.id === 'leaf_' + d.id || (o.kind === 'wall' && o.id.startsWith(w.id + '_'))) continue; if (dist(k, hx, hy) < d.width) cand.push(k); }
    for (const k of cand) {                         // exact: nearest point of the footprint that lies inside the 90-degree sweep
      const q = proj(k, hx, hy); let rel = Math.atan2(q[1] - hy, q[0] - hx) - a0; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      const f = rel / da; let dmin = Infinity;
      if (f > 0.01 && f < 0.99) dmin = Math.hypot(q[0] - hx, q[1] - hy);
      else for (const e of [0.012, 0.988]) { const ang = a0 + da * e, h = ray(hx, hy, Math.cos(ang), Math.sin(ang), d.width, o => o.k !== k); if (h.hit && h.t < dmin) dmin = h.t; }
      if (dmin < d.width - 0.02) hits.set(OBS[k].id, d.width - dmin);
    }
    // pull side = the side the leaf swings into
    const face = w.axis === 'y' ? (d.open[0] > 0 ? w.rect[2] : w.rect[0]) : (d.open[1] > 0 ? w.rect[3] : w.rect[1]);
    const fo = Math.abs(face - (w.axis === 'y' ? hx : hy));
    const jx = hx + d.closed[0] * d.width, jy = hy + d.closed[1] * d.width;
    const probe = [jx + d.open[0] * (fo + 0.5), jy + d.open[1] * (fo + 0.5)];
    const exterior = probe[0] < 0 || probe[0] > RW || probe[1] < 0 || probe[1] > RD;
    let latch = null;
    if (!exterior) {
      latch = { w: 8, hit: null, at: null, intruders: [] };
      for (const dep of [0.15, 0.5, 1.0, 1.5, 2.0]) {                      // within 24" of the wall face
        const ox = jx + d.open[0] * (fo + dep), oy = jy + d.open[1] * (fo + dep), h = ray(ox, oy, d.closed[0], d.closed[1], 8, o => o.kind === 'leaf');
        if (h.t < latch.w) { latch.w = h.t; latch.hit = h.hit ? h.hit.id : null; latch.at = [ox + d.closed[0] * h.t / 2, oy + d.closed[1] * h.t / 2]; }
      }
      // full 60" deep pull-side space (door width + 18" beyond the latch): what furniture stands in it?
      const p1 = [hx + d.open[0] * fo, hy + d.open[1] * fo], p2 = [jx + d.closed[0] * 1.5 + d.open[0] * (fo + 5), jy + d.closed[1] * 1.5 + d.open[1] * (fo + 5)];
      const R = [Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.max(p1[0], p2[0]), Math.max(p1[1], p2[1])];
      for (const o of OBS) { if (o.kind === 'wall' || o.kind === 'leaf') continue;
        const hit = o.circle ? dist(o.k, Math.min(R[2], Math.max(R[0], o.circle[0])), Math.min(R[3], Math.max(R[1], o.circle[1]))) === 0
                             : o.rect[0] < R[2] - 0.02 && o.rect[2] > R[0] + 0.02 && o.rect[1] < R[3] - 0.02 && o.rect[3] > R[1] + 0.02;
        if (hit) latch.intruders.push(o.id); }
      latch.depth = { t: 12, hit: null };
      for (let s = 0.1; s <= d.width - 0.099; s += 0.1) {
        const h = ray(hx + d.closed[0] * s + d.open[0] * (fo + 0.02), hy + d.closed[1] * s + d.open[1] * (fo + 0.02), d.open[0], d.open[1], 12, o => o.kind === 'leaf');
        if (h.t < latch.depth.t) latch.depth = h; }
    }
    doorInfo[d.id] = { d, wall: w, op, intr, mates, leafClear, probe, hits: [...hits.keys()], hitBy: Object.fromEntries(hits), a0, da, exterior, latch, fo };
    arcs.push({ d, a0, da, hit: hits.size > 0 });
  }
  const doorAt = d => [d.hinge[0] + d.closed[0] * d.width / 2, d.hinge[1] + d.closed[1] * d.width / 2];
  const MIN_DOOR = 32 / 12, seenPair = new Set();
  for (const d of L.DOORS) {
    const di = doorInfo[d.id];
    if (di.mates.length > 1) {
      const key = di.wall.id + di.op.id; if (seenPair.has(key)) continue; seenPair.add(key);
      const pairClear = (di.op.to - di.op.from) - di.mates.reduce((s, m) => s + doorInfo[m.id].intr, 0);
      const leaf = Math.max(...di.mates.map(m => doorInfo[m.id].leafClear));
      const at = [(di.op.from + di.op.to) / 2, d.hinge[1]];
      add({ id: 'door_' + di.op.id + '_leaf', group: 'doors', label: `${d.label} pair, one leaf clear width`, value: leaf, valueText: fi(leaf), required: MIN_DOOR, requiredText: '32" min from one leaf',
        pass: leaf >= MIN_DOOR, status: leaf >= MIN_DOOR ? 'pass' : 'fail', at,
        note: `Pair of ${fi(d.width)} leaves (${di.mates.map(m => m.id).join(' + ')}) in a ${fi(di.op.to - di.op.from)} opening. ` + (leaf >= MIN_DOOR ? `One leaf alone gives 32" clear.`
          : `With one leaf open the clear width is ${inch(leaf)}, under 32". The usual rule for a pair without a mullion is that one leaf gives 32" clear on its own, e.g. a 3'-0" active leaf with a ${fi(di.op.to - di.op.from - 3)} inactive leaf in the same opening. ` +
            `Context: the plan's code analysis requires ${PLAN.exitsRequired} exit and the front door provides it, so this pair is the second exit; an existing pair may be accepted as it stands, but a replacement should have an unequal split.`) + ` Frames and stops are not modelled.` });
      add({ id: 'door_' + di.op.id + '_pair', group: 'doors', label: `${d.label} pair, both leaves open`, value: pairClear, valueText: fi(pairClear), required: MIN_DOOR, requiredText: '32" min',
        pass: pairClear >= MIN_DOOR, status: pairClear >= MIN_DOOR ? 'pass' : 'fail', at, note: `Clear width of the whole opening with both leaves at 90°. Egress capacity is not the constraint: ${PLAN.load} occupants at 0.2" each need ${(PLAN.load * 0.2).toFixed(1)}".` });
      dims.push({ a: [di.mates[0].hinge[0], RD - 0.9], b: [di.mates[0].hinge[0] + di.mates[0].closed[0] * leaf, RD - 0.9], text: `${fi(leaf)} one leaf`, status: leaf >= MIN_DOOR ? 'pass' : 'fail', off: [0, -0.9] });
    } else {
      const staff = d.id === 'storage';              // staff-only room: narrower than 32" is a warning, not an accessible-route failure
      add({ id: 'door_' + d.id + '_clear', group: 'doors', label: `${dn(d)} door, clear opening`, value: di.leafClear, valueText: fi(di.leafClear), required: MIN_DOOR, requiredText: staff ? '32" wanted (staff-only door)' : '32" min',
        pass: di.leafClear >= MIN_DOOR, status: di.leafClear >= MIN_DOOR ? 'pass' : staff ? 'warn' : 'fail', at: doorAt(d),
        note: `${fi(di.op.to - di.op.from)} opening less the open leaf as modelled (${inch(di.intr)}). Frames and stops are not modelled` + (Math.abs(d.width - 3) < 0.01 ? `; a real 3'-0" leaf nets about 33½".` : '.') +
          (staff ? ` The plan tags this door "${PLAN.storageDoorTag}", a ${fi(PLAN.storageLeaf)} leaf that clears only about ${inch(PLAN.storageLeaf - 2 / 12)}; the model draws a ${fi(d.width)} opening. Either way it is under the 32" used for doors people must be able to get through. A storage room is staff-only, so this is a warning rather than a failure; ask the architect whether the door is existing to remain.` + (L.BOH.office && L.BOH.office.iceMaker ? ` With the ice machine moved to the office, the ice run no longer passes this door.` : '') : '') });
    }
  }
  const seenSwing = new Set();
  for (const d of L.DOORS) {
    const di = doorInfo[d.id]; let hits = di.hits, label = `${dn(d)} door, swing arc`, id = 'door_' + d.id + '_swing';
    if (di.mates.length > 1) { const key = di.wall.id + di.op.id; if (seenSwing.has(key)) continue; seenSwing.add(key);
      hits = [...new Set(di.mates.flatMap(m => doorInfo[m.id].hits))]; label = `${d.label} pair, swing arcs`; id = 'door_' + di.op.id + '_swing'; }
    const loose = hits.length > 0 && hits.every(h => LOOSE.has(h));
    add({ id, group: 'doors', label, value: hits.length, valueText: hits.length ? 'hits ' + hits.map(nice).join(', ') : 'clear', required: 0, requiredText: 'arc clear',
      pass: hits.length === 0, status: hits.length === 0 ? 'pass' : loose ? 'warn' : 'fail', at: doorAt(d), assumed: hits.some(h => EST.has(h)),
      note: (di.exterior ? 'Swings outward in the direction of exit travel; the exterior is not modelled. ' : `Swings into the ${roomAt(di.probe)}. `) +
        (hits.length ? `The quarter-circle sweep of the leaf crosses: ${hits.map(h => `${nice(h)} (by ${inch(Math.max(...di.mates.map(m => doorInfo[m.id].hitBy[h] || 0)))})`).join(', ')}.${loose ? ' Loose furniture, so it can be moved clear.' : ''}` : '') + estNote(hits) });
  }
  const extDoors = [];
  for (const d of L.DOORS) {
    const di = doorInfo[d.id]; if (di.exterior) { extDoors.push(d.label + (di.mates.length > 1 ? ' (' + d.id + ')' : '')); continue; }
    const lt = di.latch, ok = lt.w >= 1.5 - 0.005, deep = Math.min(lt.depth.t, 12);
    add({ id: 'door_' + d.id + '_latch', group: 'doors', label: `${dn(d)} door, latch side (pull)`, value: lt.w, valueText: lt.w >= 5 ? `> 5'-0"` : fi(lt.w), required: 1.5, requiredText: '18" min',
      pass: ok, status: ok ? 'pass' : 'fail', at: lt.at, assumed: lt.intruders.some(h => EST.has(h)) || EST.has(lt.hit),
      note: `Clear wall beside the latch on the pull side, measured within 24" of the wall, stops at ${nice(lt.hit)}. ` +
        `Depth in front of the door: ${fi(deep)}${deep < 5 ? ' (under the 60" front-approach depth)' : ''}, to ${nice(lt.depth.hit ? lt.depth.hit.id : null)}. ` +
        (lt.intruders.length ? `Standing in the 60" pull-side space: ${lt.intruders.map(nice).join(', ')}.` : 'The 60" pull-side space is otherwise clear.') + estNote([...lt.intruders, lt.hit].filter(Boolean)) });
  }
  if (extDoors.length) add({ id: 'door_exterior_pull', group: 'doors', label: 'Front and rear doors, pull side', value: null, valueText: 'not assessed', required: 1.5, requiredText: '18" min',
    pass: true, status: 'info', at: doorAt(DOOR_BY.entry || L.DOORS[0]), note: `${extDoors.join(', ')} swing outward, so their pull side is outdoors and is not part of the model. Check the exterior landings on site.` });
  // ---- front door: landing inside (push side), the wall west of it, and the way past the high-top
  {
    const d = DOOR_BY.entry, di = doorInfo.entry;
    if (d && di) {
      const depthOver = (xa, xb) => { let m = { t: 12, hit: null }, mx = xa;
        for (let x = xa + 0.02; x <= xb - 0.02; x += 0.02) { const h = ray(x, 0.01, 0, 1, 12, o => o.kind === 'leaf'); if (h.t < m.t) { m = h; mx = x; } }
        return { v: m.t + 0.01, id: m.hit ? m.hit.id : null, x: mx }; };
      const ld = depthOver(di.op.from, di.op.to), v = ld.v, mx = ld.x, ok = v >= 4 - 0.005, id = ld.id, ht = L.LOUNGE.highTop;
      const jx = d.hinge[0] + d.closed[0] * d.width; let lat = 8;      // clear wall beside the latch, inside
      for (const dep of [0.15, 1, 2, 3, 3.9]) lat = Math.min(lat, ray(jx, dep, d.closed[0], 0, 8, o => o.kind === 'leaf').t);
      const into = Math.min(di.op.to, ht.x + ht.r) - Math.max(di.op.from, ht.x - ht.r);
      add({ id: 'entry_landing', group: 'doors', label: 'Front door, clear depth inside', value: v, valueText: fi(v), required: 4, requiredText: '48" min (push side)',
        pass: ok, status: ok ? 'pass' : LOOSE.has(id) ? 'warn' : 'fail', at: [mx, v / 2], assumed: EST.has(id),
        note: `Depth of clear floor straight in from the door opening, stops at ${nice(id)}` + (id === 'hightop' && into > 0 ? `, which stands across the west ${inch(into)} of the opening` : '') + '.' +
          (ok ? '' : ` Short by ${inch(4 - v)}; sliding the ${nice(id)} that far north restores the 48" maneuvering depth.`) +
          (id !== 'hightop' ? (into > 0 ? ` The ${fi(2 * ht.r)} high-top stands across the west ${inch(into)} of the opening but farther in than the nearest obstruction.` : ` The ${fi(2 * ht.r)} round high-top stands ${inch(-into)} west of the door opening and ${fi(ht.y - ht.r)} in from the front wall, so it is out of the landing altogether.`) : '') +
          ` Beside the latch on this side there is ${lat >= 5 ? 'over 5 ft' : fi(lat)} of clear wall (12" is needed when a door has a closer and a latch).` + estNote([id].filter(Boolean)) });
      if (v < 6) dims.push({ a: [mx, 0], b: [mx, v], text: `${fi(v)} landing`, status: ok ? 'pass' : 'warn', off: [1.9, 0.1] });   // only called out on the floor when it is anywhere near the limit
      // the wall west of the door: owner's figure against the permit plan's
      const wallW = di.op.from, shift = PLAN.entryWestWall - wallW, alt = depthOver(di.op.from + shift, di.op.to + shift);
      const mon = L.LOUNGE.monstera, pot = byId.monstera, potGap = wallW - (mon.x + pot.circle[2]), leafGap = Math.max(0, wallW - (mon.x + mon.r));
      add({ id: 'entry_west_wall', group: 'doors', label: 'Wall west of the front door, owner vs plan', value: wallW, valueText: fi(wallW), required: PLAN.entryWestWall, requiredText: `plan draws ${fi(PLAN.entryWestWall)}`,
        pass: true, status: 'info', at: [wallW / 2, 0.5], assumed: true,
        note: `Modelled at ${fi(wallW)} on the owner's word ("almost 4 feet", site photo); the permit plan draws ${fi(PLAN.entryWestWall)}. Worth a tape measure: with the door where the plan draws it and the high-top where it is now, the landing depth would be ${fi(alt.v)}` +
          (alt.v < 4 - 0.005 ? `, ${inch(4 - alt.v)} under 48"` : ', still 48" or more') + `. The monstera planter in the corner stands ${fi(potGap)} clear of the door jamb and its leaves reach to within ${inch(leafGap)} of it; the door swings outward, so the leaf never meets the plant.` });
      // width of the way in, abreast of the high-top
      let best = null;
      for (const oid of ['loveseat', 'coffee', 'armchair', 'sofa']) { if (!byId[oid]) continue; const g = gapPair(byId.hightop.k, byId[oid].k, ht.x + ht.r, ht.y); if (!best || g.w < best.w) best = g; }
      if (best) {
        const STAND = 1.5, left = best.w - STAND, okW = best.w >= 44 / 12, okS = left >= 3 - 0.005;
        // the pocket the table stands in: west wall, the bar's south end (the return, where guests stand to order), the corner planter
        const toWall = ht.x - ht.r, south = ['barReturn', 'frontbar'].filter(i => byId[i]).map(i => gapPair(byId.hightop.k, byId[i].k, ht.x, ht.y + ht.r)).sort((a, b) => a.w - b.w)[0];
        const toPot = byId.monstera ? gapPair(byId.hightop.k, byId.monstera.k, ht.x, ht.y - ht.r).w : null;
        add({ id: 'entry_hightop', group: 'routes', label: 'Entry, way in past the high-top', value: best.w, valueText: fi(best.w), required: 44 / 12, requiredText: '44" preferred, 36" min',
          pass: best.w >= 3 - 0.005, status: okW && okS ? 'pass' : best.w >= 3 - 0.005 ? 'warn' : 'fail', at: [(best.pa[0] + best.pb[0]) / 2, (best.pa[1] + best.pb[1]) / 2], assumed: true,
          note: `Open floor between the ${fi(2 * ht.r)} round high-top and the ${nice(best.b)}, the first furniture on the other side of the way in. With guests standing round the table (allow 18") about ${fi(left)} remains.` +
            (south ? ` The table itself stands in a pocket off the route: ${inch(toWall)} from the west wall${toWall < STAND ? ' (nobody stands on that side)' : ''}, ${fi(south.w)} from the ${nice(south.b)}` + (toPot != null ? ` and ${fi(toPot)} from the monstera planter` : '') + `.` +
              (south.w < 2 * STAND ? ` Guests ordering at the ${nice(south.b)} and guests at the table share that ${fi(south.w)}: two rows of standing people need about 36", so it works as one group's spot, not two.` : '') : '') +
            ` The permit plan shows this corner as standing area with no table; the high-top is an owner item and its position is assumed.` });
      }
    }
  }

  // ---- ADA restroom
  const A = L.BOH.ada, adaRoom = L.ROOMS.find(r => r.id === 'ada').rect;
  let adaOverlay = null;
  {
    const tc = A.turning; let minD = Infinity; const over = [];
    for (let k = 0; k < NO; k++) { const d = dist(k, tc.x, tc.y); if (d < minD) minD = d; if (d < tc.r - 0.005) over.push({ id: OBS[k].id, by: tc.r - d }); }
    // can a 60" circle sit anywhere in the room (a) clear of everything, (b) overlapping only the lavatory knee space?
    let bestAny = { d: 0 }, alt = null;
    const nearK = []; for (let k = 0; k < NO; k++) if (OBS[k].id !== 'adaSink' && (OBS[k].circle ? dist(k, (adaRoom[0] + adaRoom[2]) / 2, (adaRoom[1] + adaRoom[3]) / 2) < 8 : o0[k] < adaRoom[2] + 0.5 && o2[k] > adaRoom[0] - 0.5 && o1[k] < adaRoom[3] + 0.5 && o3[k] > adaRoom[1] - 0.5)) nearK.push(k);
    for (let j = cjOf(adaRoom[1]); j <= cjOf(adaRoom[3]); j++) for (let i = ciOf(adaRoom[0]); i <= ciOf(adaRoom[2]); i++) {
      const c = j * nx + i; if (!free[c]) continue; const x = cxOf(i), y = cyOf(j);
      const edge = Math.min(x - adaRoom[0], adaRoom[2] - x, y - adaRoom[1], adaRoom[3] - y);   // a door opening is not turning space
      if (Math.min(edge, D[c]) > bestAny.d) bestAny = { d: Math.min(edge, D[c]), at: [x, y] };
      let m = edge; for (let q = 0; q < nearK.length && m >= tc.r; q++) { const d = dist(nearK[q], x, y); if (d < m) m = d; }
      if (m >= tc.r) { const far = Math.hypot(x - tc.x, y - tc.y); if (!alt || far < alt.far) alt = { far, at: [x, y], lav: Math.max(0, tc.r - dist(byId.adaSink.k, x, y)) }; }
    }
    const clear = over.length === 0, dia = 2 * Math.min(minD, tc.r);
    add({ id: 'ada_turning', group: 'restroom', label: 'ADA restroom, 60" turning circle', value: dia, valueText: clear ? `5'-0" clear` : `${fi(dia)} clear`, required: 5, requiredText: `5'-0" dia.`,
      pass: clear, status: clear ? 'pass' : alt ? 'warn' : 'fail', at: [tc.x, tc.y], over,
      note: (clear ? `Circle at the plan position (${tc.x}, ${tc.y}) is free of fixtures and walls.`
        : `At the plan position the circle is overlapped by ${over.map(o => `${nice(o.id)} (${inch(o.by)})`).join(', ')}. `) +
        ` Largest fully clear circle in the room: ${fi(2 * bestAny.d)}.` +
        (!clear && alt ? ` A 5'-0" circle does fit ${inch(alt.far)} away at (${alt.at[0].toFixed(1)}, ${alt.at[1].toFixed(1)}), clear of the toilet and overlapping the lavatory by ${inch(alt.lav)}, which is allowed only if the lavatory is wall-hung with knee and toe clearance.` : '') +
        ` The door swings out into the corridor, so the leaf takes none of this floor. Fixture footprints are the layout's collision boxes.` });
    adaOverlay = { tc, clear, alt };
    // toilet centreline to side wall
    const ty = A.toilet.y, side = Math.min(ty - adaRoom[1], adaRoom[3] - ty), okT = side >= 16 / 12 - 0.004 && side <= 18 / 12 + 0.004;
    const sideN = adaRoom[3] - ty < ty - adaRoom[1], sk = byId.adaSink.rect, lavGap = sideN ? adaRoom[3] - sk[3] : sk[1] - adaRoom[1];
    add({ id: 'ada_toilet_cl', group: 'restroom', label: 'ADA toilet, centreline to side wall', value: side, valueText: inch(side), required: 16 / 12, requiredText: '16"–18"',
      pass: okT, status: okT ? 'pass' : 'fail', at: [1.2, ty + (sideN ? 1 : -1) * side / 2], note: `Measured from the toilet centreline to the face of the ${sideN ? 'north' : 'south'} partition, the side the grab bar goes on.` });
    // toilet clearance 60" from the side wall free of the lavatory
    add({ id: 'ada_toilet_clearance', group: 'restroom', label: 'ADA toilet, 60" clearance free of lavatory', value: lavGap, valueText: fi(lavGap), required: 5, requiredText: `5'-0" min`,
      pass: lavGap >= 5, status: lavGap >= 5 ? 'pass' : 'fail', at: [0.8, (sk[3] + ty) / 2], note: `Side wall to the near edge of the lavatory; the 60" x 56" toilet clearance must not contain another fixture.` });
    // sink clear floor space 30 x 48 (forward approach, taken from the front edge: no knee-space credit)
    const sy = A.sink.y, cfs0 = Math.min(Math.max(sy - 1.25, adaRoom[1]), adaRoom[3] - 2.5), slid = Math.abs(cfs0 - (sy - 1.25));   // 30" wide, kept off the side wall
    const R = [sk[2], cfs0, sk[2] + 4, cfs0 + 2.5]; const blocks = [];
    for (const o of OBS) { if (o.id === 'adaSink') continue;
      const hit = o.circle ? dist(o.k, Math.min(R[2], Math.max(R[0], o.circle[0])), Math.min(R[3], Math.max(R[1], o.circle[1]))) === 0
                           : o.rect[0] < R[2] - 0.005 && o.rect[2] > R[0] + 0.005 && o.rect[1] < R[3] - 0.005 && o.rect[3] > R[1] + 0.005;
      if (hit) blocks.push(o.id); }
    let depth = 12; for (let y = R[1] + 0.03; y <= R[3] - 0.03; y += 0.05) depth = Math.min(depth, ray(sk[2] + 0.01, y, 1, 0, 12, o => o.id === 'adaSink').t + 0.01);
    const lavSide = Math.min(sy - adaRoom[1], adaRoom[3] - sy);
    add({ id: 'ada_sink_cfs', group: 'restroom', label: 'ADA lavatory, 30" x 48" clear floor', value: depth, valueText: blocks.length ? 'blocked by ' + blocks.map(nice).join(', ') : `30" x ${inch(depth)}`, required: 4, requiredText: '30" x 48"',
      pass: blocks.length === 0, status: blocks.length === 0 ? 'pass' : 'fail', at: [(R[0] + R[2]) / 2, sy],
      note: `Forward approach rectangle taken from the front edge of the lavatory (no knee-space credit). Lavatory centreline is ${(lavSide * 12).toFixed(1)}" from the side wall against the usual 15" minimum` +
        (lavSide < 1.25 - 1e-6 ? `; that is ${((1.25 - lavSide) * 12).toFixed(1)}" short as drawn, inside the plan's drawing accuracy, so read it as a nominal 15" to hold on site${slid > 0.004 ? ' (the rectangle is drawn against the wall rather than centred)' : ''}.` : '.') });
    adaOverlay.sinkRect = R; adaOverlay.sinkOk = blocks.length === 0;
    // door approach from inside (push side): 48" deep, and 12" beside the latch when the door has a closer and a latch
    const dA = DOOR_BY.ada, diA = doorInfo.ada;
    if (dA && diA) {
      const w = diA.wall, pf = w.axis === 'y' ? (dA.open[0] > 0 ? w.rect[0] : w.rect[2]) : (dA.open[1] > 0 ? w.rect[1] : w.rect[3]);   // push-side wall face
      const px = -dA.open[0], py = -dA.open[1], base = (hx, hy) => (w.axis === 'y' ? [pf, hy] : [hx, pf]);
      const jb = base(dA.hinge[0] + dA.closed[0] * dA.width, dA.hinge[1] + dA.closed[1] * dA.width);
      let lat = 8, latHit = null;
      for (const dep of [0.15, 0.5, 1.0, 1.5, 2.0]) { const h = ray(jb[0] + px * dep, jb[1] + py * dep, dA.closed[0], dA.closed[1], 8, o => o.kind === 'leaf'); if (h.t < lat) { lat = h.t; latHit = h.hit ? h.hit.id : null; } }
      let dep = { t: 12, hit: null }, db = jb;
      for (let q = 0.1; q <= dA.width - 0.099; q += 0.1) { const b = base(dA.hinge[0] + dA.closed[0] * q, dA.hinge[1] + dA.closed[1] * q), h = ray(b[0] + px * 0.02, b[1] + py * 0.02, px, py, 12, o => o.kind === 'leaf'); if (h.t < dep.t) { dep = h; db = b; } }
      const dv = dep.t + 0.02, okP = dv >= 4 - 0.005 && lat >= 1 - 0.005;
      add({ id: 'door_ada_push', group: 'restroom', label: 'ADA restroom door, approach from inside (push)', value: dv, valueText: `${fi(dv)} deep · ${lat >= 5 ? 'over 60"' : inch(lat)} at latch`, required: 4, requiredText: '48" deep, 12" beside the latch',
        pass: okP, status: okP ? 'pass' : 'fail', at: [db[0] + px * Math.min(dv, 4) / 2, db[1] + py * Math.min(dv, 4) / 2],
        note: `Leaving the room: the clear floor straight in front of the door is ${fi(dv)} deep (to the ${nice(dep.hit ? dep.hit.id : null)}), and there is ${lat >= 5 ? 'over 5 ft' : inch(lat)} of clear wall beside the latch (to the ${nice(latHit)}); 12" is needed there when the door has both a closer and a latch. The corridor (pull) side of this door is the "latch side" line under doors.` });
    }
  }

  // ---- existing unisex restroom (L-shaped; lavatory on its east wall)
  {
    const Wc = L.BOH.wc, lav = byId.wcSink.rect, wt = byId.wcToilet.rect, wh = Wc.waterHeater;   // (no heater in this room any more)
    const rooms = L.ROOMS.filter(r => r.id === 'wc' || r.id === 'wcAlcove').map(r => r.rect);
    const yLo = Math.min(...rooms.map(r => r[1])), yHi = Math.max(...rooms.map(r => r[3])), xLo = Math.min(...rooms.map(r => r[0]));
    const inRoom = p => rooms.some(r => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]);
    const dW = DOOR_BY.wc, diW = doorInfo.wc, swingsOut = !!(diW && !inRoom(diW.probe));
    // lavatory
    const lf = frontClear(lav, Wc.sink.facing || 'W', 'wcSink'), stL = lf.v >= 2.5 - 0.005 ? 'pass' : lf.v >= 21 / 12 - 0.005 ? 'warn' : 'fail', byHeater = lf.hit === 'waterHeater';
    add({ id: 'wc_lav_front', group: 'restroom', label: 'Existing restroom, clear floor in front of lavatory', value: lf.v, valueText: inch(lf.v), required: 21 / 12, requiredText: '21" min, 30" comfortable',
      pass: lf.v >= 21 / 12 - 0.005, status: stL, at: [(lf.a[0] + lf.b[0]) / 2, (lf.a[1] + lf.b[1]) / 2],
      note: `Front edge of the lavatory to the ${nice(lf.hit)}.` + (byHeater && wh ? ` The ${inch(2 * wh.r)} water heater E11 stands directly opposite, so this gap is both where a person stands to wash and the only floor beside the heater on that side. It clears the usual 21" plumbing-code minimum` + (lf.v < 2.5 - 0.005 ? ` but not the 30" you would want.` : '.') : '') +
        ` This is not the accessible restroom (the new ADA one is), so the 30" x 48" clear floor is not applied here. Fixture footprints are the layout's collision boxes.` });
    dims.push({ a: lf.a, b: lf.b, text: `${inch(lf.v)} ${byHeater ? 'lav to heater' : 'in front of lav'}`, status: stL, off: [-1.8, 1.2] });
    // toilet
    const tf = frontClear(wt, Wc.toilet.facing || 'E', 'wcToilet'), ty = Wc.toilet.y, sideN = yHi - ty < ty - yLo, sideW = Math.min(ty - yLo, yHi - ty);
    const os = frontClear(wt, sideN ? 'S' : 'N', 'wcToilet'), other = os.v + (sideN ? ty - wt[1] : wt[3] - ty);
    const okWt = tf.v >= 21 / 12 - 0.005 && sideW >= 1.25 - 0.005 && other >= 1.25 - 0.005;
    add({ id: 'wc_toilet', group: 'restroom', label: 'Existing restroom, toilet clearances', value: tf.v, valueText: `${inch(tf.v)} front · ${inch(sideW)} side`, required: 21 / 12, requiredText: '21" in front, 15" centreline to each side',
      pass: okWt, status: okWt ? 'pass' : 'fail', at: [(tf.a[0] + tf.b[0]) / 2, ty],
      note: `Front of the bowl to the ${nice(tf.hit)}: ${inch(tf.v)}. Centreline to the ${sideN ? 'north' : 'south'} wall: ${inch(sideW)}; on the other side it is ${fi(other)} from the centreline to the ${nice(os.hit)}. These are the usual plumbing-code minimums for a toilet that is not the accessible one.` +
        (swingsOut ? ` The door swings out into the ${roomAt(diW.probe)}, so the leaf takes no floor in the room.` : '') });
  }

  // ---- water heater E11: owner has it back in the rear alcove (first drawing); the permit sheet draws it in the existing restroom
  {
    const wh = (L.BOH.utility && L.BOH.utility.waterHeater) || L.BOH.wc.waterHeater, ut = L.ROOMS.find(r => r.id === 'utility');
    const inAlcove = !!(L.BOH.utility && L.BOH.utility.waterHeater);
    if (wh) {
      const fits = [];
      for (const [name, fx, fy] of [['north', 0, 1], ['east', 1, 0], ['south', 0, -1], ['west', -1, 0]]) {
        let ok = false;
        for (let q = -1.25; q <= 1.2501 && !ok; q += 0.125) {         // slide along the heater, keeping its centre within the 30" width
          const cx = wh.x + fx * (wh.r + 1.25) + (fx ? 0 : q), cy = wh.y + fy * (wh.r + 1.25) + (fy ? 0 : q);
          ok = blockers([cx - 1.25, cy - 1.25, cx + 1.25, cy + 1.25], o => o.id === 'waterHeater').length === 0; }
        if (ok) fits.push(name); }
      const okS = fits.length > 0, rl = DOOR_BY.rearL, rearEdge = rl ? Math.max(rl.hinge[0], DOOR_BY.rearR ? DOOR_BY.rearR.hinge[0] : rl.hinge[0]) : null;
      add({ id: 'wc_heater', group: 'operations', label: `Water heater E11 in the ${inAlcove ? 'rear alcove' : 'existing restroom'}, service space`, value: fits.length, valueText: okS ? `clear on ${fits.join(' + ')}` : 'none clear', required: 1, requiredText: '30" x 30" on the service side',
        pass: okS, status: okS ? 'pass' : 'fail', at: [wh.x, wh.y + wh.r + 0.7],
        note: `The ${inch(2 * wh.r)} diameter, ${fi(wh.h)} tall heater stands ` + (inAlcove && ut ? `in the rear alcove, ${inch(wh.y - wh.r - ut.rect[1])} off its south wall and ${fi(wh.x - wh.r - ut.rect[0])} in from the corridor side` : `in the restroom`) +
          `. A level 30" x 30" working space is the usual service requirement` +
          (okS ? `; it is available on the ${fits.join(' and ')} side${fits.length > 1 ? 's' : ''}.` : ` and no side has it.`) +
          (inAlcove && rearEdge !== null ? ` Its west edge is ${fi(wh.x - wh.r - rearEdge)} east of the rear exit opening, so it stays out of the way out.` : '') +
          (inAlcove ? ` The owner has put it back where the first drawing showed it; the permit sheet draws E11 in the existing restroom and marks it "VERIFY", so its final position is a question for the architect.` : '') });
    }
  }

  // ---- routes: widest-path trees
  const sgn = L.BOH.exitSigns, sF = sgn.find(e => e.y < 1) || { x: 4.5 }, sR = sgn.find(e => e.y > RD - 1) || { x: 10.44 };
  const entryPt = [sF.x, 0.02], rearPt = [sR.x, RD - 0.02];
  const dAda = DOOR_BY.ada, diAda = doorInfo.ada;
  // approach point in front of a door: on the pull side, level with the latch jamb (clear of the open leaf)
  const front = (d, di, off = 1.6) => [d.hinge[0] + d.closed[0] * d.width + d.open[0] * (di.fo + off), d.hinge[1] + d.closed[1] * d.width + d.open[1] * (di.fo + off)];
  const adaFront = front(dAda, diAda), wcFront = front(DOOR_BY.wc, doorInfo.wc);
  // route ends: the roomiest spot within reach of each door, so the end points themselves never read as the pinch
  function hub(x, y, R = 4.5) {
    let best = cellAt(x, y), bd = Dr[best]; const n = Math.ceil(R / H), i0 = ciOf(x), j0 = cjOf(y);
    for (let j = Math.max(0, j0 - n); j <= Math.min(ny - 1, j0 + n); j++) for (let i = Math.max(0, i0 - n); i <= Math.min(nx - 1, i0 + n); i++) {
      const c = j * nx + i; if (!free[c] || Dr[c] <= bd) continue; const px = cxOf(i), py = cyOf(j), d = Math.hypot(px - x, py - y); if (d > R) continue;
      if (ray(x, y, (px - x) / d, (py - y) / d, d, o => o.kind !== 'wall' && o.kind !== 'leaf').hit) continue;
      bd = Dr[c]; best = c; }
    return best;
  }
  const inside = [entryPt[0], 1.75];
  const hubFront = hub(inside[0], inside[1]), hubAda = hub(adaFront[0], adaFront[1]), hubWc = hub(wcFront[0], wcFront[1]), hubRear = hub(rearPt[0], RD - 1.6);
  const wdFront = widest(hubFront);
  lap('checksA');
  {
    const b = bottleneck(wdFront, hubAda);
    // flood fill on the 36"-eroded free space, as a second opinion on continuity
    const m36 = new Uint8Array(NC); for (let c = 0; c < NC; c++) m36[c] = free[c] && Dr[c] >= 1.5 - 1e-4 ? 1 : 0;
    const seen = new Uint8Array(NC), st = [cellAt(inside[0], inside[1])]; seen[st[0]] = m36[st[0]];
    while (st.length) { const c = st.pop(); if (!seen[c]) continue; const i = c % nx, j = (c / nx) | 0;
      for (let q = 0; q < 8; q++) { const ii = i + NBX[q], jj = j + NBY[q]; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const n = jj * nx + ii; if (m36[n] && !seen[n]) { seen[n] = 1; st.push(n); } } }
    const flood = !!seen[cellAt(adaFront[0], adaFront[1])];
    const ends = Math.min(Dr[cellAt(inside[0], inside[1])], Dr[cellAt(adaFront[0], adaFront[1])]);
    const ok = !!b && b.w >= 3 - 0.005 && ends >= 1.5 - 1e-4;
    add({ id: 'ada_route', group: 'routes', label: 'Accessible route, front door to ADA restroom door', value: b ? b.w : 0, valueText: b ? `${fi(b.w)} narrowest` : 'no route', required: 3, requiredText: '36" continuous',
      pass: ok, status: ok ? 'pass' : 'fail', at: b ? b.at : null,
      note: b ? `Narrowest point of the widest available route is between ${nice(b.a)} and ${nice(b.b)} at (${b.at[0].toFixed(1)}, ${b.at[1].toFixed(1)}). Flood fill of the 36"-eroded floor ${flood ? 'connects' : 'does NOT connect'} the two ends. Door openings themselves may be 32".` : 'No connected route found.' });
    report_route36 = { flood, bottleneck: b && { w: r2(b.w), at: b.at.map(r2), a: b.a, b: b.b } };
    if (b) pinches.push({ ...b, name: 'accessible route' });
    const targets = [['rear exit', hubRear], ['ADA restroom door', hubAda], ['existing restroom door', hubWc]];
    let worst = null; for (const [name, p] of targets) { const q = bottleneck(wdFront, p); if (q && (!worst || q.w < worst.w - 1e-6)) { worst = q; worst.to = name; } }
    if (worst) {
      pinches.push({ ...worst, name: 'public circulation' });
      const st2 = worst.w >= 44 / 12 ? 'pass' : worst.w >= 3 - 0.005 ? 'pass' : worst.w >= 32 / 12 ? 'warn' : 'fail';
      add({ id: 'narrowest_public', group: 'routes', label: 'Narrowest point on public circulation', value: worst.w, valueText: fi(worst.w), required: 3, requiredText: '36" min, 44" preferred',
        pass: worst.w >= 3 - 0.005, status: st2, at: worst.at,
        note: `Between ${nice(worst.a)} and ${nice(worst.b)} at (${worst.at[0].toFixed(1)}, ${worst.at[1].toFixed(1)}). "Public circulation" here is the widest route from the front door to the rear exit and to both restroom doors; gaps between individual seats are not counted.` + (worst.w < 44 / 12 ? ' Passable, but under the 44" you would want on the main aisle.' : '') });
      dims.push({ a: worst.pa, b: worst.pb, text: `${fi(worst.w)} narrowest`, status: st2, off: [0, -0.9] });
    }
    // corridor past the open restroom doors
    const mouth = [(L.ROOMS.find(r => r.id === 'corridor').rect[0] + L.ROOMS.find(r => r.id === 'corridor').rect[2]) / 2, L.ROOMS.find(r => r.id === 'corridor').rect[1] + 0.6];
    const wdCor = widest(hub(mouth[0], mouth[1], 3)), cb = bottleneck(wdCor, hubRear);
    if (cb) {
      pinches.push({ ...cb, name: 'rear corridor' });
      const okc = cb.w >= 3 - 0.005;
      add({ id: 'corridor_width', group: 'routes', label: 'Rear corridor, narrowest with doors standing open', value: cb.w, valueText: fi(cb.w), required: 3, requiredText: `36" min (44" from 50 occupants; plan load ${PLAN.load})`,
        pass: okc, status: okc ? 'pass' : 'fail', at: cb.at,
        note: `Between ${nice(cb.a)} and ${nice(cb.b)} at (${cb.at[0].toFixed(1)}, ${cb.at[1].toFixed(1)}). The corridor is ${fi(L.ROOMS.find(r => r.id === 'corridor').rect[2] - L.ROOMS.find(r => r.id === 'corridor').rect[0])} wall to wall; the ADA and existing restroom doors both swing out into it.` });
      dims.push({ a: cb.pa, b: cb.pb, text: `${fi(cb.w)} past open door`, status: okc ? 'pass' : 'fail', off: [0, 0.9] });
    }
  }
  lap('routes');

  // ---- egress
  const seats = L.allSeats();
  const djF = dijkstra(cellAt(entryPt[0], entryPt[1]), walk), djR = dijkstra(cellAt(rearPt[0], rearPt[1]), walk);
  let egress = null;
  {
    const rows = []; let both = 0;
    for (const s of seats) {
      const sf = snap(s.x, s.y, djF.dist), sr = sf && djR.dist[sf.c] < Infinity ? sf : snap(s.x, s.y, djR.dist);
      const gf = sf ? djF.dist[sf.c] + sf.d : Infinity, gr = sr ? djR.dist[sr.c] + sr.d : Infinity;
      if (gf < Infinity && gr < Infinity) both++;
      const useF = gf <= gr, rt = route(useF ? djF : djR, s.x, s.y, useF ? sf : sr);
      rows.push({ id: s.id, kind: s.kind, x: s.x, y: s.y, exit: useF ? 'front' : 'rear', nearest: rt ? r2(rt.len) : Infinity, front: r2(gf), rear: r2(gr), route: rt });
    }
    const worst = rows.reduce((a, b) => (b.nearest > a.nearest ? b : a)), far2 = rows.reduce((a, b) => (Math.max(b.front, b.rear) > Math.max(a.front, a.rear) ? b : a));
    const okT = worst.nearest <= PLAN.travel, okC = worst.nearest <= PLAN.commonPath;
    add({ id: 'egress_travel', group: 'egress', label: 'Egress, longest walk from a seat to the nearest exit', value: worst.nearest, valueText: `${ftx(worst.nearest)} (${worst.id})`, required: PLAN.travel, requiredText: `${PLAN.travel} ft travel, ${PLAN.commonPath} ft common path (plan)`,
      pass: okT, status: okT && okC ? 'pass' : okT ? 'warn' : 'fail', at: [worst.x, worst.y],
      note: `Seat ${worst.id} walks to the ${worst.exit} exit. Shortest route for an 18" wide body around the furniture as drawn, doors standing open. Seats boxed in by tables are joined to the nearest walkable floor by a straight line.` +
        (okC ? ` The whole walk is under the ${PLAN.commonPath} ft common-path limit in the plan's code analysis, so that limit is met wherever the two routes split.` : '') });
    // most remote walkable point of any room, to the front door alone (the plan requires one exit)
    let remote = null;
    for (const r of L.ROOMS) {
      let bc = -1, bd = -1;
      for (let j = cjOf(r.rect[1]); j <= cjOf(r.rect[3]); j++) for (let i = ciOf(r.rect[0]); i <= ciOf(r.rect[2]); i++) { const c = j * nx + i; if (walk[c] && djF.dist[c] < Infinity && djF.dist[c] > bd) { bd = djF.dist[c]; bc = c; } }
      if (bc < 0) continue;
      const [x, y] = cellXY(bc), rt = route(djF, x, y, { c: bc, d: 0 });
      if (rt && (!remote || rt.len > remote.len)) remote = { len: rt.len, pts: rt.pts, at: [x, y] };
    }
    if (remote) {
      const rr = route(djR, remote.at[0], remote.at[1]), dif = remote.len - PLAN.pathShown, okR = remote.len <= PLAN.commonPath;
      remote.rear = rr ? rr.len : Infinity;
      add({ id: 'egress_remote', group: 'egress', label: 'Egress, most remote point to the front door', value: remote.len, valueText: `${ftx(remote.len)} (plan ${PLAN.pathShown})`, required: PLAN.commonPath, requiredText: `${PLAN.commonPath} ft common path, ${PLAN.travel} ft travel (plan)`,
        pass: okR, status: okR ? 'pass' : remote.len <= PLAN.travel ? 'warn' : 'fail', at: remote.at,
        note: `The farthest walkable spot from the front door is in the ${roomAt(remote.at)}, at (${remote.at[0].toFixed(1)}, ${remote.at[1].toFixed(1)}). The plan labels its own egress path "LENGTH SHOWN = ${PLAN.pathShown}'"; the model measures ${Math.abs(dif).toFixed(0)} ft ${dif < 0 ? 'less' : 'more'}. ` +
          `The model's figure is the shortest walk of an 18" body, starting 9" off the walls and cutting corners diagonally, so a path drawn from the wall corner in straight legs reads longer. Either figure is well inside the ${PLAN.commonPath} ft common-path and ${PLAN.travel} ft travel limits the plan cites.` +
          (rr ? ` From the same spot the rear exit is ${ftx(rr.len)} away.` : '') });
      paths.push({ kind: 'remote', pts: remote.pts.concat([[entryPt[0], -0.3]]), remote });
    }
    const okB = both === seats.length;
    add({ id: 'egress_two_exits', group: 'egress', label: 'Egress, both exits reachable from every seat', value: both, valueText: `${both} of ${seats.length} seats`, required: seats.length, requiredText: `all seats (plan: ${PLAN.exitsRequired} exit required, ${PLAN.exitsProvided} provided)`,
      pass: okB, status: okB ? 'pass' : 'fail', at: [far2.x, far2.y],
      note: `Front door and rear pair are both reachable on foot from every seat. Longest walk to the farther exit: about ${ftx(Math.max(far2.front, far2.rear))} from ${far2.id} (grid route, not smoothed).` });
    const sep = Math.hypot(entryPt[0] - rearPt[0], entryPt[1] - rearPt[1]), diag = Math.hypot(RW, RD);
    add({ id: 'exit_separation', group: 'egress', label: 'Exit separation', value: sep, valueText: ftx(sep), required: diag / 2, requiredText: `${ftx(diag / 2)} (half diagonal)`,
      pass: sep >= diag / 2, status: sep >= diag / 2 ? 'pass' : 'warn', at: [RW / 2, RD / 2],
      note: `Straight line between the two exits against half the ${ftx(diag)} room diagonal (one third if sprinklered). The rule applies where two exits are required; the plan requires ${PLAN.exitsRequired}, so this is margin rather than a minimum.` });
    const n = seats.length, nSt = L.BAR.stools.length, nBq = L.BANQUETTE.chairs.length + 2 * L.BANQUETTE.tables.length, nTt = L.TWOTOPS.reduce((a, t) => a + t.chairs.length, 0), nLo = n - nSt - nBq - nTt;
    const partsSum = PLAN.seating + PLAN.standing + PLAN.bar + PLAN.office + PLAN.storage, bySeats = n + PLAN.standing + PLAN.bar + PLAN.office + PLAN.storage;
    add({ id: 'seat_count', group: 'egress', label: `Seats drawn against the plan's occupant load`, value: n, valueText: `${n} seats`, required: PLAN.load, requiredText: `plan: ${PLAN.load} occupants`,
      pass: true, status: 'info', at: [RW / 2, 20],
      note: `Informational. The plan's code analysis gives an occupant load of ${PLAN.load} (${PLAN.parts})` + (partsSum !== PLAN.load ? `; as listed those parts add up to ${partsSum}, the sheet's total is ${PLAN.load}` : '') +
        `. The layout draws ${n} seats: ${nSt} bar stools, ${nBq} at the banquette, ${nTt} at the two-tops, ${nLo} in the lounge. Occupant load for tables and chairs is taken by floor area, not by counting seats, so ${n} seats against a seating figure of ${PLAN.seating} is not a conflict in itself. ` +
        `The margin is worth knowing, though: ${PLAN.load} is ${50 - PLAN.load} short of the 50 occupants at which a second exit, outward-swinging exit doors and panic hardware start to be required, and counting the drawn seats instead of the area would give ${bySeats}. Both exits here already swing outward. A question for the architect, not a finding.` });
    egress = { rows, worst, remote };
    if (worst.route) paths.push({ kind: 'egress', pts: worst.route.pts.concat([worst.exit === 'front' ? [entryPt[0], -0.3] : [rearPt[0], RD + 0.3]]), seat: worst });
  }
  lap('egress');

  // ---- operations (staff side)
  let ops = {};
  {
    const equip = L.BAR.back.equipment || [], EQN = { prep: 'prep counter', iceBin: 'ice bin', bevFridge: 'beverage refrigerator', foodFridge: 'food refrigerator', glasswasher: 'glasswasher' };
    const roomOf = (x, y) => L.ROOMS.find(r => x >= r.rect[0] && x <= r.rect[2] && y >= r.rect[1] && y <= r.rect[3]);
    const NAMES = { N: 'north', S: 'south', E: 'east', W: 'west' };
    const OFF = L.BOH.office || {}, offRoom = (L.ROOMS.find(r => r.id === 'office') || {}).rect, odi = doorInfo.office;
    const hs = L.BAR.handSink, hr = byId.handSink && byId.handSink.rect, STAND = 1.5;
    const inAisle = (x, y) => x > AISLE[0] && x < AISLE[2] && y >= AISLE[1] && y <= AISLE[3];
    // distance from a footprint to the floor a door leaf sweeps (0 = the leaf hits it)
    const sweepGap = (di, id) => { if (di.hitBy[id]) return 0; const d = di.d, [hx, hy] = d.hinge, k = byId[id].k; let m = Infinity;
      for (let i = 0; i <= 45; i++) { const a = di.a0 + di.da * i / 45; m = Math.min(m, dist(k, hx + Math.cos(a) * d.width, hy + Math.sin(a) * d.width)); }
      for (let q = 0; q <= d.width + 1e-9; q += 0.1) m = Math.min(m, dist(k, hx + d.closed[0] * q, hy + d.closed[1] * q), dist(k, hx + d.open[0] * q, hy + d.open[1] * q));
      return m; };
    const cornerOf = (r, room) => `${mid(r)[1] < mid(room)[1] ? 'south' : 'north'}-${mid(r)[0] < mid(room)[0] ? 'west' : 'east'}`;

    // the only way behind the bar now: round the north end of the front bar, then between the hand sink and the bar die
    if (RET) {
      let gate = null, chair = null;              // the front bar's north end to the nearest thing north of it
      for (const o of OBS) { if (o.kind === 'leaf' || o.id === 'frontbar') continue;
        if ((o.circle ? o.circle[1] - o.circle[2] : o.rect[1]) < FB[3] - 0.01) continue;
        const g = gapPair(byId.frontbar.k, o.k, (FB[0] + FB[2]) / 2, FB[3]);
        if (!gate || g.w < gate.w - 1e-6) gate = g; if (o.kind === 'chair' && (!chair || g.w < chair.w - 1e-6)) chair = g; }
      const aisleW = AISLE[2] - AISLE[0], mouth = hr ? gapPair(byId.handSink.k, byId.frontbar.k, AX, mid(hr)[1]) : { w: aisleW, pa: [AISLE[0], AISLE[3]], pb: [AISLE[2], AISLE[3]], a: 'backbar', b: 'frontbar' };
      const way = gate && gate.w < mouth.w ? gate : mouth, stW = way.w >= 3 - 0.005 ? 'pass' : way.w >= 32 / 12 ? 'warn' : 'fail';
      const bn = bottleneck(wdFront, hub(AX, FB[3] + 1.5, 2.5));
      add({ id: 'bar_entry_n', group: 'aisles', label: 'Bartender aisle, the only way in (north end)', value: way.w, valueText: fi(way.w), required: 3, requiredText: '36" min, 44" preferred',
        pass: way.w >= 3 - 0.005, status: stW, at: [(way.pa[0] + way.pb[0]) / 2, (way.pa[1] + way.pb[1]) / 2], assumed: true,
        note: `The bar return closes the south end, so every trip behind the bar (staff, ice, glass racks) goes round the north end of the front bar` + (gate ? `: ${fi(gate.w)} between the bar's north end and the ${nice(gate.b)}` : '') +
          `, then ${fi(mouth.w)} between the ${nice(mouth.a)}${hs && hs.tag ? ' ' + hs.tag : ''} and the ${nice(mouth.b)} die, then the ${fi(aisleW)} aisle itself.` +
          (hr ? ` Someone washing hands at the sink stands in that ${fi(mouth.w)} (allow 18"), leaving about ${fi(mouth.w - STAND)} to get past.` : '') +
          (chair ? ` The nearest seat is ${nice(chair.b)}, ${fi(chair.w)} from the bar end as drawn; that two-top shares the floor staff turn in.` : '') +
          (bn ? ` From the front door the widest route to that floor is nowhere narrower than ${fi(bn.w)} (${nice(bn.a)} to ${nice(bn.b)}).` : '') +
          ` The return is an owner decision that is not on the permit plan, which draws the aisle open at both ends.` });
      if (gate) dims.push({ a: gate.pa, b: gate.pb, text: `${fi(gate.w)} round bar end`, status: gate.w >= 3 - 0.005 ? 'pass' : gate.w >= 32 / 12 ? 'warn' : 'fail', off: [-0.6, -0.45] });
      // dead-end length, and the walk out from the far end
      const dead = AISLE[3] - AISLE[1], endPt = [AX, AISLE[1] + 0.9], rf = route(djF, endPt[0], endPt[1]), rr = route(djR, endPt[0], endPt[1]);
      const lf = rf ? rf.len : Infinity, lr = rr ? rr.len : Infinity, near = Math.min(lf, lr), crow = Math.hypot(entryPt[0] - endPt[0], entryPt[1] - endPt[1]);
      const south = equip.slice().sort((a, b) => a.rect[1] - b.rect[1])[0];
      add({ id: 'bar_dead_end', group: 'aisles', label: 'Bartender aisle, dead end (closed at the entrance end)', value: dead, valueText: `${fi(dead)} long`, required: null, requiredText: `informational; ${near < Infinity ? ftx(near) : 'no route'} from the far end to an exit`,
        pass: near < Infinity, status: near === Infinity ? 'fail' : near <= PLAN.commonPath ? 'info' : 'warn', at: endPt, assumed: true,
        note: `The aisle runs ${fi(dead)} from the bar return to the north end of the front bar and is open at the north end only. From the farthest work position (the closed end` + (south ? `, at the ${EQN[south.id] || south.id} ${south.tag}` : '') + `) it is ${ftx(AISLE[3] - endPt[1])} to the open end, ` +
          `${lf < Infinity ? ftx(lf) : 'no route'} on foot to the front door and ${lr < Infinity ? ftx(lr) : 'no route'} to the rear exit; the front door is about ${crow.toFixed(0)} ft away in a straight line, on the other side of the return. ` +
          `A single-ended work aisle is normal for a small bar, and the walk is well inside the ${PLAN.commonPath} ft common path the plan cites, so this is noted rather than failed. The return's ${fi(RET[3] - RET[1])} depth is assumed. Shortest route for an 18" body, doors standing open.` });
    }

    // ice run: ice machine E8 (owner: now in the office) -> cocktail ice bin E5 behind the bar
    const bin = equip.find(e => e.id === 'iceBin') || { tag: 'E5', rect: BB }, binPt = [AX, mid(bin.rect)[1]], djB = dijkstra(cellAt(binPt[0], binPt[1]), walk);
    const im = OFF.iceMaker || (L.BOH.storage && L.BOH.storage.iceMaker), imOffice = !!OFF.iceMaker;
    let iceFront = null;
    if (im) {
      const ir = im.rect, F = FV[im.facing || 'N'], sdi = imOffice ? odi : doorInfo.storage, where = imOffice ? 'office' : 'storage';
      iceFront = [mid(ir)[0] + F[0] * ((ir[2] - ir[0]) / 2 + 0.85), mid(ir)[1] + F[1] * ((ir[3] - ir[1]) / 2 + 0.85)];
      const rt = route(djB, iceFront[0], iceFront[1]);
      let pub = 0, inBar = 0, viaNorth = false;    // how much of the run is on guest floor, how much behind the bar, and which end it enters by
      if (rt) for (let i = 1; i < rt.pts.length; i++) {
        const [ax, ay] = rt.pts[i - 1], [bx, by] = rt.pts[i], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / 0.25));
        for (let q = 0; q < n; q++) { const t = (q + 0.5) / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, rm = roomOf(x, y);
          if (x < FB[0] && y > FB[3]) viaNorth = true;
          if (inAisle(x, y)) inBar += l / n; else if (rm && rm.finish === 'foh') pub += l / n; } }
      add({ id: 'ice_run', group: 'operations', label: `Ice run, ice machine ${im.tag || 'E8'} (${where}) to ice bin ${bin.tag} (bar)`, value: rt ? rt.len : null, valueText: rt ? `${ftx(rt.len)} each way` : 'no route', required: null, requiredText: rt ? `informational; ${pub.toFixed(0)} ft of each trip on guest floor` : 'informational',
        pass: !!rt, status: rt ? 'info' : 'fail', at: iceFront, assumed: imOffice,
        note: rt ? `Walking route from the front of the ice machine, out through the ${where} door (${fi(sdi ? sdi.leafClear : 0)} clear as modelled), across the seating north of the bar, round the ${viaNorth ? 'north' : 'south'} end of the front bar` +
          (RET ? `, into the bartender aisle at its north end (the only way in)` : '') + ` and ${ftx(inBar)} along the aisle to the cocktail ice bin. ` +
          `About ${pub.toFixed(0)} ft of each ${ftx(rt.len)} trip is on guest floor: the ${where} door opens onto the way to the restrooms and the rear exit, and the route passes the two-tops north of the bar. Shortest route for an 18" body with doors standing open; a round trip is ${ftx(2 * rt.len)}.` +
          (imOffice ? ` The permit plan draws ${im.tag || 'E8'} in the ${PLAN.iceMakerRoom}; the owner is moving it to the office, so its position there is assumed.` : '') : 'No walkable route found between the ice machine and the ice bin.' });
      if (rt) paths.push({ kind: 'ice', pts: rt.pts.slice().reverse() });
      ops.ice = rt;
      // clear floor in front of the ice machine (inside the office), door leaves ignored and then counted
      const face = im.facing || 'N', fc = frontClear(ir, face, 'iceMaker'), fcL = frontClear(ir, face, 'iceMaker', 12, true), okI = fc.v >= 3 - 0.005, iw = ir[2] - ir[0], idp = ir[3] - ir[1], narrow = Math.min(iw, idp);
      const work = F[1] > 0 ? [ir[0], ir[3], ir[2], ir[3] + 3] : F[1] < 0 ? [ir[0], ir[1] - 3, ir[2], ir[1]] : F[0] > 0 ? [ir[2], ir[1], ir[2] + 3, ir[3]] : [ir[0] - 3, ir[1], ir[0], ir[3]];
      const inWork = blockers(work, o => o.id === 'iceMaker'), sw = imOffice && odi ? sweepGap(odi, 'iceMaker') : null;
      const chairGap = byId.officeChair && imOffice ? gapPair(byId.iceMaker.k, byId.officeChair.k, mid(ir)[0], mid(ir)[1]).w : null;
      add({ id: 'ice_front', group: 'operations', label: `Ice machine ${im.tag || 'E8'}${imOffice ? ' (office)' : ''}, clear floor in front`, value: fc.v, valueText: fi(fc.v), required: 3, requiredText: '36" to open the bin and scoop',
        pass: okI, status: okI ? 'pass' : fc.v >= 2.5 ? 'warn' : 'fail', at: iceFront, assumed: imOffice,
        note: `Clear depth in front of the bin door (the machine's ${NAMES[face]} face) is ${fi(fc.v)}, to the ${nice(fc.hit)}` + (fcL.v < fc.v - 0.05 ? `, or ${fi(fcL.v)} to the leaf when the ${where} door stands open` : '') + `. ` +
          (inWork.length ? `Standing in the 36" in front of it: ${inWork.map(nice).join(', ')}. ` : `Nothing stands in the 36" in front of it. `) +
          (chairGap != null && chairGap < 1 ? `Beside that floor the desk chair's box is ${inch(chairGap)} from the machine's corner, so chair and machine all but touch as placed. ` : '') +
          (sw != null ? (sw <= 0.02 ? `The office door hits the machine as it opens. ` : sw < 3 ? `The office door's swing passes ${fi(sw)} from the machine, so a person scooping ice stands at the edge of the door's path. ` : `The office door's swing stays ${fi(sw)} clear of the machine. `) : '') +
          `The machine's footprint in the model is ${inch(iw)} wide by ${inch(idp)} deep, ${fi(im.h || 3.25)} high.` + estNote(['iceMaker', ...inWork, fc.hit].filter(Boolean)) });
      // does it go through the door of the room it is going into?
      if (sdi) {
        const net = Math.abs(sdi.d.width - 3) < 0.01 ? 33.5 / 12 : sdi.d.width - 2.5 / 12, clear = Math.min(sdi.leafClear, net), spare = clear - narrow, okD = spare >= 1 / 12;
        const fd = doorInfo.entry, rl = doorInfo.rearL || doorInfo.rearR;
        add({ id: 'ice_door', group: 'operations', label: `Ice machine ${im.tag || 'E8'}, narrow side through the ${fi(sdi.d.width)} ${where} door`, value: narrow, valueText: `${inch(narrow)} · ${okD ? 'fits' : spare >= 0 ? 'tight' : 'does not fit'}`, required: clear, requiredText: `about ${inch(net)} clear in a ${fi(sdi.d.width)} door`,
          pass: spare >= 0, status: okD ? 'pass' : spare >= 0 ? 'warn' : 'fail', at: doorAt(sdi.d), assumed: imOffice,
          note: `The machine's footprint in the model is ${inch(iw)} by ${inch(idp)}, so its narrow side is ${inch(narrow)}. The ${where} door opening is ${fi(sdi.op.to - sdi.op.from)}: ${fi(sdi.leafClear)} clear as modelled, about ${inch(net)} once the frame, stops and the open leaf are allowed for. ` +
            (spare >= 0 ? `That leaves about ${inch(spare)} to spare.` : `That is ${inch(-spare)} too little.`) +
            (fd && rl ? ` To get into the building it passes the front door (${fi(fd.leafClear)} as modelled) or one leaf of the rear pair (${fi(rl.leafClear)}).` : '') +
            ` The footprint is the plan's symbol for ${im.tag || 'E8'}, not a cut sheet: check the real unit's depth with its door, handle and rear connections.` });
      }
    }
    // office: the door swing against everything that now stands in the room, and the way from the door to the desk chair
    if (odi && offRoom) {
      const dO = odi.d, items = ['iceMaker', 'mopSink', 'desk', 'officeChair'].filter(i => byId[i]).map(i => ({ id: i, gap: sweepGap(odi, i) }));
      const hitsO = items.filter(q => q.gap <= 0.02), fixedHit = hitsO.some(q => !LOOSE.has(q.id));
      const dc = doorAt(dO), yAx = odi.wall.axis === 'y', sgn = yAx ? Math.sign(mid(offRoom)[0] - dc[0]) : Math.sign(mid(offRoom)[1] - dc[1]);
      const inP = yAx ? [(sgn < 0 ? offRoom[2] : offRoom[0]) + sgn * 1.2, dc[1]] : [dc[0], (sgn < 0 ? offRoom[3] : offRoom[1]) + sgn * 1.2];
      const wdO = widest(hub(inP[0], inP[1], 1.2), [offRoom[0] - 0.1, offRoom[1] - 0.1, offRoom[2] + 0.1, offRoom[3] + 0.1]);
      const ch = OFF.chair; let pathB = null;       // widest way to the floor beside (or behind) the chair
      if (ch && byId.officeChair) { const cr = byId.officeChair.rect, hw = (cr[2] - cr[0]) / 2, CF = FV[ch.facing || 'W'];
        for (const [fx, fy] of [[-CF[0], -CF[1]], [-CF[1], CF[0]], [CF[1], -CF[0]]]) {
          const sx = ch.x + fx * (hw + 0.9), sy = ch.y + fy * (hw + 0.9); if (sx <= offRoom[0] || sx >= offRoom[2] || sy <= offRoom[1] || sy >= offRoom[3]) continue;
          const b = bottleneck(wdO, hub(sx, sy, 1.0)); if (!b) continue;
          b.w = b.grid;                             // the end of this route is open floor, not a slot between two footprints: use the widest disc that gets there
          if (!pathB || b.w > pathB.w) pathB = b; } }
      let open = 0, wide = 0; for (let j = cjOf(offRoom[1]); j <= cjOf(offRoom[3]); j++) for (let i = ciOf(offRoom[0]); i <= ciOf(offRoom[2]); i++) { const c = j * nx + i; if (!interior[c]) continue; open += H * H; if (cls[c] >= 2) wide += H * H; }
      const okP = !pathB || pathB.w >= 32 / 12, stO = hitsO.length ? (fixedHit ? 'fail' : 'warn') : okP ? 'pass' : 'warn';
      const tight = [['officeChair', 'iceMaker'], ['mopSink', 'desk'], ['officeChair', 'mopSink']].filter(([a, b]) => byId[a] && byId[b]).map(([a, b]) => ({ a, b, w: gapPair(byId[a].k, byId[b].k, mid(offRoom)[0], mid(offRoom)[1]).w }));
      add({ id: 'office_door_path', group: 'operations', label: 'Office, door swing and the way to the desk chair', value: pathB ? pathB.w : null,
        valueText: (hitsO.length ? 'swing hits ' + hitsO.map(q => nice(q.id)).join(', ') : 'swing clear') + (pathB ? ` · ${fi(pathB.w)} path` : ''), required: 32 / 12, requiredText: 'arc clear; 32" path, 36" preferred',
        pass: !hitsO.length && okP, status: stO, at: pathB ? pathB.cell : inP, assumed: true,
        note: `The ${fi(dO.width)} office door swings into the room. Its sweep ` + (hitsO.length ? `crosses ${hitsO.map(q => nice(q.id)).join(', ')}; it ` : '') + `clears ${items.filter(q => q.gap > 0.02).map(q => `the ${nice(q.id)} by ${fi(q.gap)}`).join(', ') || 'nothing else'}. ` +
          (pathB ? `From just inside the door to the floor beside the desk chair a clear way at least ${fi(pathB.w)} wide runs the whole distance (the largest circle that can be moved from one to the other, door standing open); it is tightest at (${pathB.cell[0].toFixed(1)}, ${pathB.cell[1].toFixed(1)}), where the ${nice(pathB.a)} and the ${nice(pathB.b)} bound it. ` : '') +
          `Tight spots off that path: ${tight.map(q => `${nice(q.a)} to ${nice(q.b)} ${q.w < 1 ? inch(q.w) : fi(q.w)}`).join('; ')}. ` +
          `The office is ${fi(offRoom[2] - offRoom[0])} x ${fi(offRoom[3] - offRoom[1])}; with the ice machine, mop sink, desk and chair in it ${open.toFixed(0)} SF of floor is open and ${wide.toFixed(0)} SF of that is at least 36" wide.` + estNote(items.map(q => q.id)) });
      ops.office = { items, path: pathB };
    }
    // the move itself: where the permit plan draws E8 and E10
    const msO = OFF.mopSink;
    if (offRoom && (imOffice || msO)) {
      add({ id: 'office_equipment_move', group: 'operations', label: `Ice machine ${(im && im.tag) || 'E8'} and mop sink ${(msO && msO.tag) || 'E10'}, moved to the office (owner)`, value: null, valueText: 'assumed', required: null,
        requiredText: `plan: ${(im && im.tag) || 'E8'} in the ${PLAN.iceMakerRoom}, ${(msO && msO.tag) || 'E10'} in the ${PLAN.mopSinkRoom}`, pass: true, status: 'info', at: mid(offRoom), assumed: true,
        note: `The permit plan (sheet A1.0) draws the ice machine ${(im && im.tag) || 'E8'} in the ${PLAN.iceMakerRoom} and the mop sink ${(msO && msO.tag) || 'E10'} in the ${PLAN.mopSinkRoom} by the rear exit. The owner is moving both into the office, so where they stand in this model is assumed` +
          (imOffice && msO ? `: the ice machine in the ${cornerOf(im.rect, offRoom)} corner with its front to the ${NAMES[im.facing || 'N']}, the mop sink in the ${cornerOf(msO.rect, offRoom)} corner` : '') +
          `. Every office, ice-run and mop-sink figure here depends on those positions. A question for the architect, not a finding: what does the move need in plumbing and drainage (water and a drain for the ice machine, water and waste for the mop sink, neither of which the plan shows in this room), ` +
          `will the health department accept an ice machine in the same room as a mop sink and a desk, and does the permit set need revising to show it?` });
    }
    // storage room aisle, wall to shelving (the ice machine is no longer in this room)
    const shelves = (L.BOH.storage && L.BOH.storage.shelves) || [], stor = L.ROOMS.find(r => r.id === 'storage'), stdi = doorInfo.storage;
    let ais = null;
    for (const sv of shelves) { const c = frontClear(sv.rect, sv.facing || 'W', null); if (!ais || c.v < ais.v) ais = { ...c, shelf: sv }; }
    if (ais && stor) {
      const okA = ais.v >= 3 - 0.005, stA = okA ? 'pass' : ais.v >= 2.5 - 0.005 ? 'warn' : 'fail', sr = ais.shelf.rect;
      const yy = Math.min(stor.rect[3] - 1.5, (stdi ? stdi.op.to : stor.rect[1]) + 3);      // clear of the door swing
      const run = shelves.reduce((a, sv) => a + (sv.facing === 'N' || sv.facing === 'S' ? sv.rect[2] - sv.rect[0] : sv.rect[3] - sv.rect[1]), 0);
      add({ id: 'storage_aisle', group: 'operations', label: 'Storage room, aisle between wall and shelving E9', value: ais.v, valueText: fi(ais.v), required: 3, requiredText: '36" working aisle, 30" bare minimum',
        pass: okA, status: stA, at: [sr[0] - ais.v / 2, yy],
        note: `Storage wall to the face of the stainless shelving, stops at the ${nice(ais.hit)}: the room is ${fi(stor.rect[2] - stor.rect[0])} wide and the shelving stands ${fi(stor.rect[2] - sr[0])} out from the east wall. One person carrying a case fits; two cannot pass.` +
          (imOffice ? ` With the ice machine ${im.tag || 'E8'} moved to the office (the permit plan draws it in this room), all ${fi(run)} of shelving can be reached from the aisle and the ice run no longer comes through here.` : '') });
      dims.push({ a: [sr[0] - ais.v, yy], b: [sr[0], yy], text: `${fi(ais.v)} storage aisle`, status: stA, off: [0.4, 1.0] });
    }
    // bar hand sink E1: floor in front, and how far the bartender walks to it
    if (hs && hr) {
      const HF = FV[hs.facing || 'E'], hc = frontClear(hr, hs.facing || 'E', 'handSink'), okH = hc.v >= 2.5 - 0.005, stH = okH ? 'pass' : hc.v >= 2 ? 'warn' : 'fail';
      const hsPt = [mid(hr)[0] + HF[0] * ((hr[2] - hr[0]) / 2 + 0.85), mid(hr)[1] + HF[1] * ((hr[3] - hr[1]) / 2 + 0.85)];
      const gw = equip.find(e => e.id === 'glasswasher'), toCounter = Math.max(0, hr[1] - BB[3]), toGw = gw ? Math.max(0, hr[1] - gw.rect[3]) : null;
      add({ id: 'hand_sink_front', group: 'operations', label: `Bar hand sink ${hs.tag || 'E1'}, clear floor in front`, value: hc.v, valueText: fi(hc.v), required: 2.5, requiredText: '30" to stand at it, 36" preferred',
        pass: okH, status: stH, at: [(hc.a[0] + hc.b[0]) / 2, mid(hr)[1]],
        note: `Front of the wall-hung sink to the ${nice(hc.hit)}. The sink projects ${inch(hs.d)} from the wall, ${inch(Math.max(0, BB[2] - BB[0] - hs.d))} less than the back bar, so it does not narrow the aisle.` +
          (toCounter < 1.5 ? ` Its south edge is ${inch(toCounter)} from the end of the back-bar counter` + (toGw != null ? ` and ${inch(toGw)} from the glasswasher ${gw.tag}` : '') + `: health inspectors commonly ask for a splash guard when a hand sink is within 18" of clean glassware or a prep surface.` : '') });
      dims.push({ a: [hc.a[0], mid(hr)[1]], b: [hc.b[0], mid(hr)[1]], text: `${fi(hc.v)} at hand sink`, status: stH, off: [-1.0, -0.75] });   // kept off the row of the labels north of the bar in either plan orientation
      const djS = dijkstra(cellAt(hsPt[0], hsPt[1]), walk), REACH = 25;
      const posts = equip.map(e => ({ name: `${EQN[e.id] || e.id} ${e.tag}`, p: [AX, mid(e.rect)[1]] })).concat([RET ? { name: 'closed south end of the aisle', p: [AX, AISLE[1] + 0.9] } : { name: 'south end of the front bar', p: [AX, FB[1] + 0.9] }]);
      for (const q of posts) { const r = route(djS, q.p[0], q.p[1]); q.len = r ? r.len : Infinity; }
      const far = posts.reduce((a, b) => (b.len > a.len ? b : a)), okF = far.len <= REACH;
      add({ id: 'hand_sink_reach', group: 'operations', label: `Bar hand sink ${hs.tag || 'E1'}, walk from the farthest work position`, value: far.len, valueText: ftx(far.len), required: REACH, requiredText: 'about 25 ft, no door in the way (rule of thumb)',
        pass: okF, status: okF ? 'pass' : 'warn', at: far.p,
        note: `Walk along the bartender aisle from each work position to the front of the hand sink: ${posts.map(q => `${q.name} ${ftx(q.len)}`).join(', ')}. Food codes ask for a hand sink "conveniently located" to prep, service and warewashing; about 25 ft with no door to pass is a common reading. The sink is at the north end of the bar, so the farthest position is the ${far.name}.` });
      ops.handSink = { at: hsPt, far };
    }
    // mop sink (owner: now in the office): which sides are open, the floor beside it, and the office door that swings toward it
    const ms = msO || (L.BOH.utility && L.BOH.utility.mopSink);
    if (ms) {
      const mr = ms.rect, inOff = !!msO;
      const sides = ['N', 'S', 'E', 'W'].map(f => ({ ...frontClear(mr, f, 'mopSink'), f, name: NAMES[f] }));
      const open = sides.filter(q => q.v > 0.1).sort((a, b) => b.v - a.v), shut = sides.filter(q => q.v <= 0.1).map(q => q.name), bestS = open[0] || { v: 0, name: 'none', hit: null, F: [0, 1], f: 'N' };
      const okM = bestS.v >= 2.5 - 0.005, usable = open.filter(q => q.v >= 2.5 - 0.005), sv = q => (q.v >= 5 ? `over 5 ft` : fi(q.v));
      const sw = inOff && odi ? sweepGap(odi, 'mopSink') : null, leafV = open.length ? frontClear(mr, bestS.f, 'mopSink', 12, true) : null, swept = okM && sw != null && sw < STAND;
      add({ id: 'mop_access', group: 'operations', label: `Mop sink ${ms.tag || 'E10'}${inOff ? ' (office)' : ''}, clear floor at the open side`, value: bestS.v, valueText: (bestS.v >= 5 ? `over 5'-0"` : fi(bestS.v)) + (open.length ? ` (${bestS.name})` : ''), required: 2.5, requiredText: '30" to stand and tip a bucket',
        pass: okM, status: !okM ? (open.every(q => !q.hit || LOOSE.has(q.hit) || EST.has(q.hit)) ? 'warn' : 'fail') : swept ? 'warn' : 'pass', assumed: inOff,
        at: [mid(mr)[0] + bestS.F[0] * ((mr[2] - mr[0]) / 2 + 1.2), mid(mr)[1] + bestS.F[1] * ((mr[3] - mr[1]) / 2 + 1.2)],
        note: `The ${fi(mr[2] - mr[0])} x ${fi(mr[3] - mr[1])} floor basin sits in the ${roomAt(mid(mr))}` + (shut.length ? `, tight to the walls on its ${shut.join(' and ')} side${shut.length > 1 ? 's' : ''}` : '') + `. Open sides: ${open.map(q => `${q.name} ${sv(q)} to the ${nice(q.hit)}`).join('; ') || 'none'}.` +
          (open.length > usable.length && usable.length ? ` Only the ${usable.map(q => q.name).join(' and ')} side has the 30" needed to stand and tip a bucket.` : '') +
          (sw != null ? (sw <= 0.02 ? ` The office door hits the basin as it opens.` : ` The office door swings to within ${fi(sw)} of the basin` + (leafV && leafV.v < bestS.v - 0.05 && leafV.hit && /^leaf_/.test(leafV.hit) ? (Math.abs(leafV.v - sw) < 0.05 ? ` and stands open that close to its ${bestS.name} rim` : `, and standing open its leaf is ${fi(leafV.v)} from the ${bestS.name} rim`) : '') +
            (swept ? `: a person at the basin (allow 18") is in the door's path, so the door cannot be thrown open while the sink is in use.` : `, clear of a person standing at it.`)) : '') +
          (inOff ? ` The permit plan draws ${ms.tag || 'E10'} in the ${PLAN.mopSinkRoom}; the owner is moving it to the office, so its position there is assumed.` : '') + estNote(open.map(q => q.hit).filter(h => h && h !== 'mopSink')) });
      ops.mop = { swept, sw, at: [mr[2], mid(mr)[1]] };
    }
    // electrical panel working space (30" wide x 36" deep)
    const ep = L.BOH.elecPanel;
    if (ep) {
      const F2 = FV[ep.facing]; let lo = ep.y - 1.25, hi = ep.y + 1.25;
      if (hi > RD) { lo -= hi - RD; hi = RD; } if (lo < 0) { hi -= lo; lo = 0; }
      const R = F2[0] > 0 ? [ep.x, lo, ep.x + 3, hi] : [ep.x - 3, lo, ep.x, hi], bl = blockers(R);
      const dw = DOOR_BY.wc; let sweep = false;
      if (dw) { const qx = Math.min(R[2], Math.max(R[0], dw.hinge[0])), qy = Math.min(R[3], Math.max(R[1], dw.hinge[1])); sweep = Math.hypot(qx - dw.hinge[0], qy - dw.hinge[1]) < dw.width - 0.05; }
      add({ id: 'elec_panel', group: 'operations', label: 'Electrical panel, 30" x 36" working space', value: bl.length, valueText: bl.length ? 'blocked by ' + bl.map(nice).join(', ') : 'clear', required: 0, requiredText: '30" x 36" clear',
        pass: bl.length === 0, status: bl.length === 0 ? 'pass' : 'fail', at: [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2],
        note: `Floor in front of the panel, on the corridor side of the existing restroom's door wall. Nothing may be stored here.` + (sweep ? ` The restroom door sweeps through the south part of this space as it opens, and people leaving the restroom step straight into it.` : '') });
    }
    // the big planters (owner: huge, three quarters of the way to the ceiling): what the pots pinch and what the foliage hangs over
    const PL = [['plant', L.LOUNGE.plant, 'lounge planter'], ['monstera', L.LOUNGE.monstera, 'monstera planter']].filter(([id, q]) => q && byId[id]);
    if (PL.length) {
      const rows = PL.map(([id, q, name]) => {
        const k = byId[id].k, potR = byId[id].circle[2], under = [], sm = v => (v < 2 ? inch(v) : fi(v)); let nf = null, nw = null, stool = null, tbl = null;
        for (const o of OBS) { if (o.k === k || o.kind === 'leaf') continue; const g = gapPair(k, o.k, q.x, q.y);
          if (o.kind === 'wall') { if (!nw || g.w < nw.w) nw = g; continue; }
          if (!nf || g.w < nf.w) nf = g; if (o.kind === 'stool' && (!stool || g.w < stool.w)) stool = g; if (/^bq\d+$/.test(o.id) && (!tbl || g.w < tbl.w)) tbl = g;
          const by = q.r - (g.w + potR); if (by > 0.02) under.push({ id: o.id, by }); }
        const seatsUnder = seats.filter(t => Math.hypot(t.x - q.x, t.y - q.y) < q.r).map(t => t.id);
        return { id, q, name, potR, sm, nf, nw, stool, tbl, under: under.sort((a, b) => b.by - a.by), seatsUnder, onRoute: pinches.filter(z => z.a === id || z.b === id) }; });
      const worst = rows.reduce((a, b) => (b.nf && (!a.nf || b.nf.w < a.nf.w) ? b : a)), routeHit = rows.some(r => r.onRoute.some(z => z.w < 3 - 0.005)), okPl = worst.nf && worst.nf.w >= 1 - 0.004;
      add({ id: 'planters', group: 'aisles', label: 'Large planters, floor left around the pots', value: worst.nf ? worst.nf.w : null, valueText: worst.nf ? `${inch(worst.nf.w)} to ${nice(worst.nf.b)}` : 'clear', required: 1, requiredText: 'off the routes, 12" min beside seats',
        pass: okPl && !routeHit, status: routeHit ? 'fail' : okPl ? 'pass' : 'warn', at: [worst.q.x, worst.q.y], assumed: true,
        note: rows.map(r => `The ${r.name} is a ${fi(2 * r.potR)} pot at (${r.q.x.toFixed(1)}, ${r.q.y.toFixed(1)}), ${fi(r.q.h)} tall with the plant: ` +
            (r.nf ? `${r.sm(r.nf.w)} from the ${nice(r.nf.b)}` : 'no furniture near it') + (r.nw && r.nw.w < 2 ? `, ${inch(r.nw.w)} off the ${nice(r.nw.b)}` : '') +
            (r.stool && r.stool.w < 8 ? `, ${fi(r.stool.w)} from the nearest bar stool` : '') + `. ` +
            (r.tbl && r.tbl.w < 2 ? `It is ${inch(r.tbl.w)} from ${nice(r.tbl.b)}: that gap is the way round the end of the table to the bench` + (benchGap != null ? `, and the gaps between tables are ${inch(benchGap)}, so bench sitters at that table have no squarer way out` : '') + `. ` : '') +
            (r.onRoute.length ? `It is one side of the narrowest point on the ${r.onRoute.map(z => `${z.name} (${fi(z.w)})`).join(' and ')}. ` : `It is not at the narrowest point of any public route. `) +
            `Its foliage is modelled to a ${fi(r.q.r)} radius above the ${fi(r.q.potH || 2)} pot` + (r.under.length ? `, which reaches over the ${r.under.slice(0, 5).map(u => `${nice(u.id)} (${inch(u.by)})`).join(', ')}` : '') +
            (r.seatsUnder.length ? ` and over ${r.seatsUnder.length} seat position${r.seatsUnder.length > 1 ? 's' : ''} (${r.seatsUnder.join(', ')})` : r.under.length ? `, but over no seat position` : '') +
            (r.stool && r.stool.w < 8 ? `; the leaves come within ${fi(Math.max(0, r.stool.w + r.potR - r.q.r))} of the nearest stool` : '') + `.` +
            (r.nw && r.q.r > r.nw.w + r.potR + 0.02 ? ` That radius is ${inch(r.q.r - r.nw.w - r.potR)} more than the distance from the pot's centre to the ${nice(r.nw.b)}, so the leaves meet the wall on that side.` : '')).join(' ') +
          ` Only the pots are footprints here; leaves below about 6'-8" over a walking line are a nuisance the model does not measure. Pot sizes are the model's assumption (the plan shows one plant by the banquette and none by the door).` });
      ops.planters = rows;
    }
  }
  lap('operations');

  const summary = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const c of checks) summary[c.status]++;
  const LEGEND = [
    { cls: 'FAIL', label: 'under 32" (cannot pass)', color: '#ff4a3d' },
    { cls: 'TIGHT', label: '32"–36" (tight)', color: '#ffb020' },
    { cls: 'OK', label: '36"–44" (accessible width)', color: '#3fcf70' },
    { cls: 'GENEROUS', label: '44" and over', color: '#2a9d94' },
  ];
  const report = {
    title: 'Clearance audit', units: 'feet (plan coordinates, origin SW interior corner)',
    disclaimer: 'Design check against common rules of thumb and ADA / IBC style figures, measured from 2D footprints in the layout. Not a code certification, and no substitute for the architect or the plan reviewer.',
    checks, summary,
    findings: checks.filter(c => c.status === 'fail' || c.status === 'warn').map(c => ({ id: c.id, status: c.status, label: c.label, valueText: c.valueText, at: c.at })),
    grid: { cell: H, nx, ny, origin: [X0, Y0], areaSF: { fail: r2(area[0]), tight: r2(area[1]), ok: r2(area[2]), generous: r2(area[3]) } },
    legend: LEGEND,
    egress: { worstSeat: egress.worst.id, worstFt: egress.worst.nearest, exit: egress.worst.exit,
      remote: egress.remote && { at: egress.remote.at.map(r2), frontFt: r2(egress.remote.len), rearFt: r2(egress.remote.rear), planFt: PLAN.pathShown },
      seats: egress.rows.map(r => ({ id: r.id, exit: r.exit, nearest: r.nearest, front: r.front, rear: r.rear })) },
    route36: report_route36,
    assumed: ['door head heights', 'window sill and head heights', 'office desk and chair', 'where the ice machine and mop sink stand in the office (the plan draws them in the storage room and the rear alcove)',
      'positions of the entry high-top and the monstera planter (owner items, not on the plan)', 'depth of the bar return', 'planter and foliage sizes', 'painting positions', 'finishes', 'fixture footprints (the layout\'s collision boxes)'],
    ownerSpecified: ['ceiling height 10\'-0" (closed suspended ceiling)', 'water heater E11 back in the rear alcove, as on the first drawing (the permit sheet draws it in the existing restroom, marked VERIFY)', 'almost 4 ft of wall west of the front door (the plan draws 2\'-11")', 'glass rear exit doors',
      'bar closed at its south (entrance) end by a cement return, so the only way behind it is round the north end', 'ice machine E8 and mop sink E10 in the office', 'smaller 30" round high-top by the entry',
      'clay plaster on all front-of-house walls', 'large plants in cement planters, about three quarters of the way to the ceiling'],
    plan: PLAN,
    timings,
  };

  // ------------------------------------------------------------------ 4. overlay
  const group = new THREE.Group(); group.name = 'audit'; group.visible = false;
  const COL = { pass: '#46d37c', warn: '#ffb638', fail: '#ff5a4f', info: '#a9bdd6' };
  const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const tag = o => { o.userData.noClay = true; o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; return o; };

  // heights (ft): just above the floor finish and the lounge rug (0.041 ft), inside the 0.02-0.06 band
  const ZH = 0.048, ZF = 0.054, ZL = 0.06;
  // heat map: one textured plane. Its pixels are painted the first time the plane is actually drawn, so a visitor
  // who never opens the audit does not pay for the texture.
  {
    const PX = 3, cv = document.createElement('canvas'); cv.width = nx * PX; cv.height = ny * PX;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const paint = () => {
    const g = cv.getContext('2d'), img = g.createImageData(cv.width, cv.height), px = img.data;
    const RGB = LEGEND.map(l => [parseInt(l.color.slice(1, 3), 16), parseInt(l.color.slice(3, 5), 16), parseInt(l.color.slice(5, 7), 16)]);
    const ALPHA = [178, 165, 132, 104];
    // classes are decided per 1.5" cell; for drawing, the same fields are interpolated to third-cells so edges are not stair-stepped
    const W0 = cover[0], W1 = cover[1], W2 = cover[2], w = cv.width;
    const ix0 = new Int32Array(w), ix1 = new Int32Array(w), fx = new Float32Array(w);
    for (let u = 0; u < w; u++) { const gx = (u + 0.5) / PX - 0.5, i0 = Math.floor(gx); fx[u] = gx - i0; ix0[u] = Math.max(0, i0); ix1[u] = Math.min(nx - 1, i0 + 1); }
    for (let v = 0; v < cv.height; v++) {
      const gy = (v + 0.5) / PX - 0.5, jf = Math.floor(gy), fy = gy - jf, r0 = Math.max(0, jf) * nx, r1 = Math.min(ny - 1, jf + 1) * nx;
      let o = ((cv.height - 1 - v) * w) * 4;
      for (let u = 0; u < w; u++, o += 4) {
        const a = r0 + ix0[u], b = r0 + ix1[u], c = r1 + ix0[u], d = r1 + ix1[u], tx = fx[u];
        const wa = (1 - tx) * (1 - fy), wb = tx * (1 - fy), wc = (1 - tx) * fy, wd = tx * fy;
        const k = W2[a] * wa + W2[b] * wb + W2[c] * wc + W2[d] * wd <= 0 ? 3 : W1[a] * wa + W1[b] * wb + W1[c] * wc + W1[d] * wd <= 0 ? 2 : W0[a] * wa + W0[b] * wb + W0[c] * wc + W0[d] * wd <= 0 ? 1 : 0;
        const sd = SD[a] * wa + SD[b] * wb + SD[c] * wc + SD[d] * wd, rgb = RGB[k];
        px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = sd > 0 ? ALPHA[k] : 0;      // colour bleeds under footprints at alpha 0
      }
    }
    g.putImageData(img, 0, 0); tex.needsUpdate = true;
    };
    const geo = new THREE.PlaneGeometry(nx * H * FT, ny * H * FT); geo.rotateX(-Math.PI / 2);
    const mesh = tag(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })));
    mesh.position.set((X0 + nx * H / 2) * FT, ZH * FT, -(Y0 + ny * H / 2) * FT); mesh.renderOrder = 5; mesh.name = 'audit_heatmap'; group.add(mesh);
    let painted = false;
    mesh.onBeforeRender = () => { if (painted) return; painted = true; const t = performance.now(); paint(); timings.heatmapPaint = +(performance.now() - t).toFixed(1); };
  }

  // flat vector layers (vertex-coloured, merged): fills under lines
  const mkBuf = () => ({ pos: [], col: [] }), fills = mkBuf(), lines = mkBuf();
  const tri = (b, z, ax, ay, bx, by, cx, cy, rgb, a) => { b.pos.push(ax * FT, z * FT, -ay * FT, bx * FT, z * FT, -by * FT, cx * FT, z * FT, -cy * FT); for (let i = 0; i < 3; i++) b.col.push(rgb[0], rgb[1], rgb[2], a); };
  const seg = (b, z, ax, ay, bx, by, w, rgb, a) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-6) return; const px = -dy / l * w / 2, py = dx / l * w / 2;
    tri(b, z, ax + px, ay + py, bx + px, by + py, bx - px, by - py, rgb, a); tri(b, z, ax + px, ay + py, bx - px, by - py, ax - px, ay - py, rgb, a); };
  const dashed = (b, z, pts, w, rgb, a, on, off) => { let phase = 0, draw = true;
    for (let i = 1; i < pts.length; i++) { let [ax, ay] = pts[i - 1]; const [bx, by] = pts[i]; let l = Math.hypot(bx - ax, by - ay); if (l < 1e-6) continue; const ux = (bx - ax) / l, uy = (by - ay) / l;
      while (l > 1e-6) { const left = (draw ? on : off) - phase, s = Math.min(left, l); if (draw) seg(b, z, ax, ay, ax + ux * s, ay + uy * s, w, rgb, a);
        ax += ux * s; ay += uy * s; l -= s; phase += s; if (phase >= (draw ? on : off) - 1e-9) { phase = 0; draw = !draw; } } } };
  const arcLine = (b, z, cx, cy, r, a0, da, w, rgb, a, n = 24, dash = 0) => { for (let i = 0; i < n; i++) { if (dash && i % 2) continue; const t0 = a0 + da * i / n, t1 = a0 + da * (i + 1) / n;
    const r0 = r - w / 2, r1 = r + w / 2, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    tri(b, z, cx + c0 * r0, cy + s0 * r0, cx + c0 * r1, cy + s0 * r1, cx + c1 * r1, cy + s1 * r1, rgb, a); tri(b, z, cx + c0 * r0, cy + s0 * r0, cx + c1 * r1, cy + s1 * r1, cx + c1 * r0, cy + s1 * r0, rgb, a); } };
  const sector = (b, z, cx, cy, r, a0, da, rgb, a, n = 20) => { for (let i = 0; i < n; i++) { const t0 = a0 + da * i / n, t1 = a0 + da * (i + 1) / n; tri(b, z, cx, cy, cx + Math.cos(t0) * r, cy + Math.sin(t0) * r, cx + Math.cos(t1) * r, cy + Math.sin(t1) * r, rgb, a); } };
  const rectLine = (b, z, R, w, rgb, a, dash) => { const p = [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]], [R[0], R[1]]]; if (dash) dashed(b, z, p, w, rgb, a, dash, dash * 0.6); else for (let i = 1; i < 5; i++) seg(b, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], w, rgb, a); };

  // labels: billboard sprites
  const labels = [];
  function label(text, status, x, y, z = 1.0, hFt = 0.9) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), fs = 42, pad = 18, HP = 64;
    const font = `600 ${fs}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    g.font = font; const wpx = Math.ceil(g.measureText(text).width) + pad * 2 + 22; cv.width = wpx; cv.height = HP;
    g.font = font; g.textBaseline = 'middle';
    const r = 14; g.beginPath(); g.moveTo(r + 2, 2); g.arcTo(wpx - 2, 2, wpx - 2, HP - 2, r); g.arcTo(wpx - 2, HP - 2, 2, HP - 2, r); g.arcTo(2, HP - 2, 2, 2, r); g.arcTo(2, 2, wpx - 2, 2, r); g.closePath();
    g.fillStyle = 'rgba(14,16,20,0.88)'; g.fill(); g.lineWidth = 3; g.strokeStyle = COL[status]; g.stroke();
    g.fillStyle = COL[status]; g.beginPath(); g.arc(pad + 6, HP / 2, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e4e8ec'; g.fillText(text, pad + 22, HP / 2 + 2);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: true, toneMapped: false, fog: false }));
    sp.scale.set(hFt * FT * wpx / HP, hFt * FT, 1); sp.position.copy(C.P(x, y, z)); sp.renderOrder = 20; sp.name = 'audit_label'; tag(sp); group.add(sp);
    labels.push({ text, status, at: [r2(x), r2(y)] }); return sp;
  }

  // door swing arcs
  for (const a of arcs) {
    const d = a.d, rgb = lin(a.hit ? COL.fail : COL.pass), [hx, hy] = d.hinge;
    sector(fills, ZF, hx, hy, d.width, a.a0, a.da, rgb, a.hit ? 0.42 : 0.26);
    arcLine(lines, ZL, hx, hy, d.width, a.a0, a.da, 0.07, rgb, 0.95);
    seg(lines, ZL, hx, hy, hx + d.open[0] * d.width, hy + d.open[1] * d.width, 0.1, rgb, 0.95);
    seg(lines, ZL, hx, hy, hx + d.closed[0] * d.width, hy + d.closed[1] * d.width, 0.05, rgb, 0.7);
  }
  // ADA turning circle + lavatory clear floor
  {
    const { tc, clear, alt, sinkRect, sinkOk } = adaOverlay, st = clear ? 'pass' : alt ? 'warn' : 'fail', rgb = lin(COL[st]);
    arcLine(lines, ZL, tc.x, tc.y, tc.r, 0, Math.PI * 2, 0.1, rgb, 0.95, 72);
    sector(fills, ZF, tc.x, tc.y, tc.r, 0, Math.PI * 2, rgb, 0.12, 48);
    if (!clear && alt) arcLine(lines, ZL, alt.at[0], alt.at[1], tc.r, 0, Math.PI * 2, 0.06, lin(COL.pass), 0.9, 72, 1);
    const tchk = checks.find(c => c.id === 'ada_turning');
    label(clear ? `60" turn clear` : `60" turn: ${nice(tchk.over[0].id)} ${inch(tchk.over[0].by)} in`, st, tc.x, tc.y + 0.9, 1.0);
    const srgb = lin(sinkOk ? COL.pass : COL.fail);
    rectLine(lines, ZL, sinkRect, 0.07, srgb, 0.95, 0.35);
    label(`30" x 48" at lav`, sinkOk ? 'pass' : 'fail', sinkRect[2] - 0.7, (sinkRect[1] + sinkRect[3]) / 2 - 0.6, 1.0, 0.8);   // off to one side of the turning label in either plan orientation
  }
  // egress + service paths, exit markers
  const along = (p, want) => { let at = p[0];     // the point a given distance along a polyline
    for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (want <= l) return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * want / l, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * want / l]; want -= l; at = p[i]; }
    return at; };
  const EGRESS = lin('#d8f3ff'), ICE = lin('#c7a6ff'), EXIT = lin('#46d37c');
  for (const p of paths) {
    if (p.kind === 'egress') {
      dashed(lines, ZL, p.pts, 0.16, EGRESS, 0.95, 0.7, 0.45);
      arcLine(lines, ZL, p.seat.x, p.seat.y, 0.55, 0, Math.PI * 2, 0.1, EGRESS, 0.95, 28);
      label(`farthest seat: ${ftx(p.seat.nearest)} to exit`, (checks.find(c => c.id === 'egress_travel') || {}).status || 'pass', p.seat.x < RW / 2 ? p.seat.x + 2.6 : p.seat.x - 2.6, p.seat.y + 0.2, 1.0);
    } else if (p.kind === 'remote') {               // most remote point -> front door: thinner, sparser dashes
      dashed(lines, ZL, p.pts, 0.08, EGRESS, 0.6, 0.35, 0.55);
      arcLine(lines, ZL, p.remote.at[0], p.remote.at[1], 0.4, 0, Math.PI * 2, 0.08, EGRESS, 0.8, 20);
      const at = along(p.pts, p.remote.len * 0.52);
      label(`remote point ${ftx(p.remote.len)} (plan ${PLAN.pathShown})`, (checks.find(c => c.id === 'egress_remote') || {}).status || 'pass', Math.min(RW - 4.6, Math.max(4.6, at[0] + 1.2)), at[1], 1.0);
    } else dashed(lines, ZL, p.pts, 0.1, ICE, 0.9, 0.22, 0.3);
  }
  if (ops.ice) {                                  // label two thirds of the way along the run (measured from the bar end)
    const at = along(ops.ice.pts.slice().reverse(), ops.ice.len * 0.68);
    label(`ice run ${ftx(ops.ice.len)}`, 'info', Math.min(RW - 3, at[0] + 2.2), at[1], 1.0);
  }
  if (ops.mop && ops.mop.swept) label(`door swings ${fi(ops.mop.sw)} from mop sink`, 'warn', ops.mop.at[0] + 0.4, ops.mop.at[1] - 1.55, 1.0, 0.8);
  for (const [x, y, dir] of [[entryPt[0], 0.15, -1], [rearPt[0], RD - 0.15, 1]]) {
    tri(lines, ZL, x - 0.8, y, x + 0.8, y, x, y + dir * 1.0, EXIT, 0.95);
    seg(lines, ZL, x, y - dir * 1.1, x, y, 0.3, EXIT, 0.95);
  }
  // door swing conflicts (at most two labels)
  {
    let n = 0;
    for (const d of L.DOORS) {
      const c = checks.find(k => k.id === 'door_' + d.id + '_swing');
      if (c && c.status !== 'pass' && n++ < 2) label(`door swing ${c.valueText}`, c.status, d.hinge[0] + (d.closed[0] + d.open[0]) * d.width * 0.55 - 1.2, d.hinge[1] + (d.closed[1] + d.open[1]) * d.width * 0.55 + 0.4, 1.0, 0.8);
    }
  }
  // dimension call-outs
  for (const d of dims) {
    const rgb = lin(COL[d.status]), [ax, ay] = d.a, [bx, by] = d.b, l = Math.hypot(bx - ax, by - ay) || 1, nxv = -(by - ay) / l * 0.3, nyv = (bx - ax) / l * 0.3;
    seg(lines, ZL, ax, ay, bx, by, 0.08, rgb, 1);
    seg(lines, ZL, ax - nxv, ay - nyv, ax + nxv, ay + nyv, 0.08, rgb, 1); seg(lines, ZL, bx - nxv, by - nyv, bx + nxv, by + nyv, 0.08, rgb, 1);
    label(d.text, d.status, (ax + bx) / 2 + (d.off ? d.off[0] : 0), (ay + by) / 2 + (d.off ? d.off[1] : 0.8), 1.0);
  }
  const mkMesh = (b, order, name) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 4));
    const m = tag(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })));
    m.renderOrder = order; m.name = name; group.add(m); return m;
  };
  mkMesh(fills, 6, 'audit_fills'); mkMesh(lines, 7, 'audit_lines');
  lap('overlay');
  timings.total = +(performance.now() - tStart).toFixed(1);
  timings.analysis = +(timings.total - timings.overlay).toFixed(1);
  report.labels = labels; report.drawCalls = group.children.length;
  if (ctx.log) ctx.log(`audit: ${checks.length} checks (${summary.pass} pass, ${summary.warn} warn, ${summary.fail} fail, ${summary.info} info), ${group.children.length} draw calls (${labels.length} labels), ${timings.total.toFixed(0)}ms`);

  // ------------------------------------------------------------------ 5. side-panel HTML
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function reportHTML() {
    const order = { fail: 0, warn: 1, pass: 2, info: 3 }, rows = checks.map((c, i) => [c, i]).sort((a, b) => order[a[0].status] - order[b[0].status] || a[1] - b[1]);
    let h = `<div class="sum"><span class="fail">${summary.fail} fail</span> · <span class="warn">${summary.warn} warn</span> · <span class="pass">${summary.pass} pass</span> · <span class="info">${summary.info} info</span></div>`;
    for (const [c] of rows) {
      const k = c.status === 'info' ? 'pass info' : c.status;
      h += `<div class="chk ${k}" data-id="${esc(c.id)}" title="${esc(c.note)}"><span class="dot"></span><span class="lbl">${esc(c.label)}${c.assumed ? ' †' : ''}</span><span class="val">${esc(c.valueText)}</span><span class="req">${esc(c.requiredText || '')}</span></div>`;
    }
    h += `<p class="note legend">Floor colours: ` + LEGEND.map(l => `<span style="display:inline-block;width:.7em;height:.7em;border-radius:2px;margin:0 .3em 0 .5em;background:${l.color}"></span>${esc(l.label)}`).join('') + `</p>`;
    h += `<p class="note">${esc(report.disclaimer)} † depends on items assumed in the model.</p>`;
    h += `<p class="note">Assumed, not on the plan: ${esc(report.assumed.join('; '))}. From the owner: ${esc(report.ownerSpecified.join('; '))}.</p>`;
    return h;
  }
  return { group, setVisible(b) { group.visible = !!b; }, report, reportHTML, data: { nx, ny, cell: H, origin: [X0, Y0], cls, clearance: Dr } };
}
