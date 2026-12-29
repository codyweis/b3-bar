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
  // things that are NOT on the architect's plan (tagged `est` in layout.js): results that hinge on them are "assumed"
  const EST = new Set(['desk', 'officeChair', 'iceMaker', 'kegs', ...OBS.filter(o => /^shelf/.test(o.id)).map(o => o.id)]);
  const LOOSE = new Set(['hightop', 'officeChair', 'desk', 'coffee', 'armchair', 'plant', 'kegs']);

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
  const NICE = { backbar: 'back bar', frontbar: 'front bar', bench: 'banquette', sofa: 'sofa', loveseat: 'loveseat', armchair: 'lounge armchair',
    coffee: 'coffee table', plant: 'planter', hightop: 'high-top table', adaToilet: 'ADA toilet', adaSink: 'ADA lavatory', wcToilet: 'toilet',
    wcSink: 'lavatory', mopSink: 'mop sink', iceMaker: 'ice maker', desk: 'office desk', officeChair: 'office chair', kegs: 'kegs', waterHeater: 'water heater' };
  const WALLN = { south: 'south (front) wall', north: 'north (rear) wall', west: 'west wall', east: 'east wall', officeS: 'office south partition', officeN: 'office/restroom partition',
    adaN: 'restroom partition', corridorW: 'corridor west wall', nib: 'corridor nib wall', wcE: 'restroom front wall', storS: 'storage south wall', storW: 'storage wall', storN: 'storage north wall' };
  const nice = id => { if (!id) return 'open space'; if (NICE[id]) return NICE[id]; let m;
    if ((m = /^leaf_(.+)$/.exec(id))) return `open ${DOOR_BY[m[1]] ? dn(DOOR_BY[m[1]]).toLowerCase() : m[1]} door`;
    if ((m = /^stool(\d+)$/.exec(id))) return 'bar stool ' + m[1];
    if ((m = /^bqc(\d+)$/.exec(id))) return 'banquette chair ' + m[1];
    if ((m = /^bq(\d+)$/.exec(id))) return 'banquette table ' + m[1];
    if (/^tt\d[ab]$/.test(id)) return 'two-top chair ' + id; if (/^tt\d$/.test(id)) return 'two-top table ' + id;
    if (/^side/.test(id)) return 'side table'; if (/^shelf/.test(id)) return 'storage shelving';
    if (byId[id] && byId[id].kind === 'wall') return WALLN[id.replace(/_\d+$/, '')] || id.replace(/_\d+$/, '') + ' wall'; return id; };
  const estNote = ids => { const e = ids.filter(i => EST.has(i)); return e.length ? ` Assumed (not on plan): ${e.map(nice).join(', ')}.` : ''; };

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
  function widest(src) {                          // maximin: for every cell, the largest clearance radius you can keep all the way from src
    const B = new Float32Array(NC).fill(-1), par = new Int32Array(NC).fill(-1);
    hN = 0; B[src] = Dr[src]; hPush(src, -B[src]);
    while (hN) {
      const c = hPop(), b = -hTop; if (b < B[c]) continue;
      const i = c % nx, j = (c / nx) | 0;
      for (let q = 0; q < 8; q++) {
        const ii = i + NBX[q], jj = j + NBY[q]; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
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
    return { ...g, grid: 2 * Dr[m], at: [(g.pa[0] + g.pb[0]) / 2, (g.pa[1] + g.pb[1]) / 2], path };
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
  let report_route36 = null;
  const add = c => { c.value = c.value == null ? null : r2(c.value); c.required = c.required == null ? null : r2(c.required);
    c.at = c.at ? [r2(c.at[0]), r2(c.at[1])] : null; c.note = (c.note || '').trim(); c.assumed = !!c.assumed; checks.push(c); return c; };
  const dims = [];                                // floor dimension call-outs for the overlay
  const paths = [];                               // polylines for the overlay

  // ---- bartender aisle
  {
    const g = gapPair(byId.backbar.k, byId.frontbar.k, 3.5, (L.BAR.y0 + L.BAR.y1) / 2);
    const st = g.w >= 3 - 0.005;
    add({ id: 'bar_aisle', group: 'aisles', label: 'Bartender aisle, clear width', value: g.w, valueText: fi(g.w), required: 3, requiredText: '36" min, 42" preferred',
      pass: st, status: st ? 'pass' : 'fail', at: [3.5, 22],
      note: `Back bar to front bar die. Meets the 36" working minimum; 42" is the usual preference when two bartenders pass or under-bar doors open into the aisle.` });
    dims.push({ a: [g.pa[0], 23], b: [g.pb[0], 23], text: `${fi(g.w)} bar aisle`, status: st ? 'pass' : 'fail', off: [0, 0.9] });
    const s = gapPair(byId.hightop.k, byId.frontbar.k, 4.9, 9);
    add({ id: 'bar_entry_s', group: 'aisles', label: 'Bar aisle south entry (high-top to bar end)', value: s.w, valueText: fi(s.w), required: 32 / 12, requiredText: '32" min',
      pass: s.w >= 32 / 12, status: s.w >= 3 ? 'pass' : s.w >= 32 / 12 ? 'warn' : 'fail', at: [(s.pa[0] + s.pb[0]) / 2, (s.pa[1] + s.pb[1]) / 2],
      note: `Staff reach the south end of the aisle between the 4' high-top and the corner of the front bar. People standing at the high-top will narrow this; the north end of the aisle is open.` });
  }
  // ---- stools <-> banquette chairs
  {
    let best = null;
    for (const s of L.BAR.stools) for (const c of L.BANQUETTE.chairs) {
      const g = gapPair(byId[s.id].k, byId[c.id].k, (s.x + c.x) / 2, (s.y + c.y) / 2); if (!best || g.w < best.w - 1e-6) best = g;
    }
    const ok = best.w >= 3 - 0.005;
    add({ id: 'stool_chair_aisle', group: 'aisles', label: 'Aisle, bar stools to banquette chairs', value: best.w, valueText: fi(best.w), required: 3, requiredText: `3'-0" min (plan note)`,
      pass: ok, status: ok ? 'pass' : 'fail', at: [(best.pa[0] + best.pb[0]) / 2, (best.pa[1] + best.pb[1]) / 2],
      note: `Tightest pair: ${nice(best.a)} to ${nice(best.b)}, furniture as drawn and unoccupied. A pulled-out stool or chair takes several inches of this.` });
    dims.push({ a: best.pa, b: best.pb, text: `${fi(best.w)} aisle`, status: ok ? 'pass' : 'fail', off: [0, 0.9] });
  }
  // ---- banquette bench access between tables
  {
    const ts = L.BANQUETTE.tables.slice().sort((a, b) => a.rect[1] - b.rect[1]); let g = Infinity, at = null;
    for (let i = 1; i < ts.length; i++) { const w = ts[i].rect[1] - ts[i - 1].rect[3]; if (w < g) { g = w; at = [(ts[i].rect[0] + ts[i].rect[2]) / 2, ts[i].rect[1] - w / 2]; } }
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
  const roomAt = p => { const r = L.ROOMS.find(r => p[0] >= r.rect[0] && p[0] <= r.rect[2] && p[1] >= r.rect[1] && p[1] <= r.rect[3]); return r ? r.label.toLowerCase().replace('a.d.a. unisex', 'ADA restroom').replace(/^unisex$/, 'restroom') : 'room'; };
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
        note: `Pair of ${fi(d.width)} leaves (${di.mates.map(m => m.id).join(' + ')}) in a ${fi(di.op.to - di.op.from)} opening. With one leaf open the clear width is under 32". The usual rule for a pair without a mullion is that one leaf gives 32" clear on its own, e.g. a 3'-0" active leaf with a 2'-0" inactive leaf in the same 5'-0" opening. Frames and stops are not modelled.` });
      add({ id: 'door_' + di.op.id + '_pair', group: 'doors', label: `${d.label} pair, both leaves open`, value: pairClear, valueText: fi(pairClear), required: MIN_DOOR, requiredText: '32" min',
        pass: pairClear >= MIN_DOOR, status: pairClear >= MIN_DOOR ? 'pass' : 'fail', at, note: `Clear width of the whole opening with both leaves at 90°. Egress capacity is ample for 38 occupants.` });
      dims.push({ a: [di.mates[0].hinge[0], RD - 0.9], b: [di.mates[0].hinge[0] + di.mates[0].closed[0] * leaf, RD - 0.9], text: `${fi(leaf)} one leaf`, status: leaf >= MIN_DOOR ? 'pass' : 'fail', off: [0, -0.9] });
    } else {
      add({ id: 'door_' + d.id + '_clear', group: 'doors', label: `${dn(d)} door, clear opening`, value: di.leafClear, valueText: fi(di.leafClear), required: MIN_DOOR, requiredText: '32" min',
        pass: di.leafClear >= MIN_DOOR, status: di.leafClear >= MIN_DOOR ? 'pass' : 'fail', at: doorAt(d),
        note: `${fi(di.op.to - di.op.from)} opening less the open leaf as modelled (${inch(di.intr)}). Frames and stops are not modelled; a real 3'-0" leaf nets about 33½".` });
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
  // ---- front door landing (push side, inside)
  {
    const d = DOOR_BY.entry, di = doorInfo.entry;
    if (d && di) {
      let m = { t: 12, hit: null }, mx = 0;
      for (let x = di.op.from + 0.02; x <= di.op.to - 0.02; x += 0.02) { const h = ray(x, 0.01, 0, 1, 12, o => o.kind === 'leaf'); if (h.t < m.t) { m = h; mx = x; } }
      const v = m.t + 0.01, ok = v >= 4 - 0.005, id = m.hit ? m.hit.id : null;
      add({ id: 'entry_landing', group: 'doors', label: 'Front door, clear depth inside', value: v, valueText: fi(v), required: 4, requiredText: '48" min (push side)',
        pass: ok, status: ok ? 'pass' : LOOSE.has(id) ? 'warn' : 'fail', at: [mx, v / 2],
        note: `Depth of clear floor straight in from the door opening, stops at ${nice(id)}.` + (ok ? '' : ` Short by ${inch(4 - v)}; sliding the ${nice(id)} that far north restores the 48" maneuvering depth.`) });
      dims.push({ a: [mx, 0], b: [mx, v], text: `${fi(v)} landing`, status: ok ? 'pass' : 'warn', off: [1.6, 0.2] });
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
        ` Fixture footprints are the layout's collision boxes.` });
    adaOverlay = { tc, clear, alt };
    // toilet centreline to side wall
    const ty = A.toilet.y, side = Math.min(ty - adaRoom[1], adaRoom[3] - ty), okT = side >= 16 / 12 - 0.004 && side <= 18 / 12 + 0.004;
    add({ id: 'ada_toilet_cl', group: 'restroom', label: 'ADA toilet, centreline to side wall', value: side, valueText: inch(side), required: 16 / 12, requiredText: '16"–18"',
      pass: okT, status: okT ? 'pass' : 'fail', at: [1.2, ty + side / 2], note: `Measured from the toilet centreline to the face of the north partition (plan note says 18").` });
    // toilet clearance 60" from the side wall free of the lavatory
    const sideN = adaRoom[3] - ty < ty - adaRoom[1], sk = byId.adaSink.rect, lavGap = sideN ? adaRoom[3] - sk[3] : sk[1] - adaRoom[1];
    add({ id: 'ada_toilet_clearance', group: 'restroom', label: 'ADA toilet, 60" clearance free of lavatory', value: lavGap, valueText: fi(lavGap), required: 5, requiredText: `5'-0" min`,
      pass: lavGap >= 5, status: lavGap >= 5 ? 'pass' : 'fail', at: [0.8, (sk[3] + ty) / 2], note: `Side wall to the near edge of the lavatory; the 60" x 56" toilet clearance must not contain another fixture.` });
    // sink clear floor space 30 x 48 (forward approach, taken from the front edge: no knee-space credit)
    const sy = A.sink.y, R = [sk[2], sy - 1.25, sk[2] + 4, sy + 1.25]; const blocks = [];
    for (const o of OBS) { if (o.id === 'adaSink') continue;
      const hit = o.circle ? dist(o.k, Math.min(R[2], Math.max(R[0], o.circle[0])), Math.min(R[3], Math.max(R[1], o.circle[1]))) === 0
                           : o.rect[0] < R[2] - 0.005 && o.rect[2] > R[0] + 0.005 && o.rect[1] < R[3] - 0.005 && o.rect[3] > R[1] + 0.005;
      if (hit) blocks.push(o.id); }
    let depth = 12; for (let y = R[1] + 0.03; y <= R[3] - 0.03; y += 0.05) depth = Math.min(depth, ray(sk[2] + 0.01, y, 1, 0, 12, o => o.id === 'adaSink').t + 0.01);
    const lavSide = Math.min(sy - adaRoom[1], adaRoom[3] - sy);
    add({ id: 'ada_sink_cfs', group: 'restroom', label: 'ADA lavatory, 30" x 48" clear floor', value: depth, valueText: blocks.length ? 'blocked by ' + blocks.map(nice).join(', ') : `30" x ${inch(depth)}`, required: 4, requiredText: '30" x 48"',
      pass: blocks.length === 0, status: blocks.length === 0 ? 'pass' : 'fail', at: [(R[0] + R[2]) / 2, sy],
      note: `Forward approach rectangle taken from the front edge of the lavatory (no knee-space credit). Lavatory centreline is ${inch(lavSide)} from the side wall (15" min).` });
    adaOverlay.sinkRect = R; adaOverlay.sinkOk = blocks.length === 0;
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
    const targets = [['rear exit', hubRear], ['ADA restroom door', hubAda], ['restroom door', hubWc]];
    let worst = null; for (const [name, p] of targets) { const q = bottleneck(wdFront, p); if (q && (!worst || q.w < worst.w - 1e-6)) { worst = q; worst.to = name; } }
    if (worst) {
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
      const okc = cb.w >= 3 - 0.005;
      add({ id: 'corridor_width', group: 'routes', label: 'Rear corridor, narrowest with doors standing open', value: cb.w, valueText: fi(cb.w), required: 3, requiredText: '36" min (44" at 50+ occupants)',
        pass: okc, status: okc ? 'pass' : 'fail', at: cb.at,
        note: `Between ${nice(cb.a)} and ${nice(cb.b)} at (${cb.at[0].toFixed(1)}, ${cb.at[1].toFixed(1)}). The corridor is ${fi(L.ROOMS.find(r => r.id === 'corridor').rect[2] - L.ROOMS.find(r => r.id === 'corridor').rect[0])} wall to wall; restroom doors swing into it.` });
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
    const TRAVEL = 200, okT = worst.nearest <= TRAVEL;
    add({ id: 'egress_travel', group: 'egress', label: 'Egress, longest walk from a seat to the nearest exit', value: worst.nearest, valueText: `${ftx(worst.nearest)} (${worst.id})`, required: TRAVEL, requiredText: '200 ft max, 75 ft common path',
      pass: okT, status: okT && worst.nearest <= 75 ? 'pass' : okT ? 'warn' : 'fail', at: [worst.x, worst.y],
      note: `Seat ${worst.id} walks to the ${worst.exit} exit. Shortest route for an 18" wide body around the furniture as drawn, doors standing open. Seats boxed in by tables are joined to the nearest walkable floor by a straight line. Since the whole walk is under 75 ft, the common path limit is met wherever the two routes split.` });
    const okB = both === seats.length;
    add({ id: 'egress_two_exits', group: 'egress', label: 'Egress, both exits reachable from every seat', value: both, valueText: `${both} of ${seats.length} seats`, required: seats.length, requiredText: 'all seats',
      pass: okB, status: okB ? 'pass' : 'fail', at: [far2.x, far2.y],
      note: `Front door and rear pair are both reachable on foot from every seat. Longest walk to the farther exit: about ${ftx(Math.max(far2.front, far2.rear))} from ${far2.id} (grid route, not smoothed).` });
    const sep = Math.hypot(entryPt[0] - rearPt[0], entryPt[1] - rearPt[1]), diag = Math.hypot(RW, RD);
    add({ id: 'exit_separation', group: 'egress', label: 'Exit separation', value: sep, valueText: ftx(sep), required: diag / 2, requiredText: `${ftx(diag / 2)} (half diagonal)`,
      pass: sep >= diag / 2, status: sep >= diag / 2 ? 'pass' : 'warn', at: [RW / 2, RD / 2], note: `Straight line between the two exits against half the ${ftx(diag)} room diagonal (one third if sprinklered).` });
    const LOAD = 38, n = seats.length;
    add({ id: 'seat_count', group: 'egress', label: 'Seats against the stated occupant load', value: n, valueText: `${n} seats`, required: LOAD, requiredText: `${LOAD} occupants (560 SF / 15)`,
      pass: n <= LOAD, status: n <= LOAD ? 'pass' : 'fail', at: [RW / 2, 20],
      note: `Plan states 560 SF / 15 = 38 occupants; the layout seats ${n}. Staff, the three "1 occupant" back rooms and anyone standing at the high-top are not in this count. Under 50 occupants one exit would do; two are provided.` });
    egress = { rows, worst };
    if (worst.route) paths.push({ kind: 'egress', pts: worst.route.pts.concat([worst.exit === 'front' ? [entryPt[0], -0.3] : [rearPt[0], RD + 0.3]]), seat: worst });
  }
  lap('egress');

  // ---- operations
  const station = [3.5, 20], djB = dijkstra(cellAt(station[0], station[1]), walk);
  let ops = {};
  {
    const im = L.BOH.office.iceMaker, ir = im.rect, F = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] }[im.facing || 'N'];
    const iceFront = [(ir[0] + ir[2]) / 2 + F[0] * ((ir[2] - ir[0]) / 2 + 0.85), (ir[1] + ir[3]) / 2 + F[1] * ((ir[3] - ir[1]) / 2 + 0.85)];
    const rt = route(djB, iceFront[0], iceFront[1]);
    const offDoor = doorInfo.office;
    add({ id: 'ice_run', group: 'operations', label: 'Bartender station to ice maker (office)', value: rt ? rt.len : null, valueText: rt ? `${ftx(rt.len)} each way` : 'no route', required: null, requiredText: 'informational',
      pass: !!rt, status: rt ? 'info' : 'fail', at: iceFront, assumed: true,
      note: `Walk from the well at (${station[0]}, ${station[1]}) out the north end of the bar aisle, through the guest corridor and the office door to the front of the ice maker. Every ice run crosses the route guests take to the restrooms and passes a ${fi(offDoor ? offDoor.leafClear : 3)} door. Ice maker size (30" x 30") is assumed.` });
    if (rt) paths.push({ kind: 'ice', pts: rt.pts.slice().reverse() });
    ops.ice = rt;
    const sd = DOOR_BY.storage, sp = [sd.hinge[0] + sd.closed[0] * sd.width / 2 - sd.open[0] * (doorInfo.storage.fo + 0.9), sd.hinge[1] + sd.closed[1] * sd.width / 2 - sd.open[1] * (doorInfo.storage.fo + 0.9)];
    const rs = route(djB, sp[0], sp[1]);
    add({ id: 'storage_run', group: 'operations', label: 'Bartender station to storage door', value: rs ? rs.len : null, valueText: rs ? `${ftx(rs.len)} each way` : 'no route', required: null, requiredText: 'informational',
      pass: !!rs, status: rs ? 'info' : 'fail', at: sp, note: `Walk to the corridor side of the storage door; the door swings into the storage room.` });
    ops.storage = rs;
    // clear floor in front of the ice maker
    let m = { t: 12, hit: null }, mx = 0; const skipLeaf = o => o.id === 'iceMaker';
    for (let s = 0.05; s <= (F[0] ? ir[3] - ir[1] : ir[2] - ir[0]) - 0.05; s += 0.05) {
      const ox = F[0] ? (F[0] > 0 ? ir[2] : ir[0]) + F[0] * 0.01 : ir[0] + s, oy = F[1] ? (F[1] > 0 ? ir[3] : ir[1]) + F[1] * 0.01 : ir[1] + s;
      const h = ray(ox, oy, F[0], F[1], 12, skipLeaf); if (h.t < m.t) { m = h; mx = F[0] ? oy : ox; } }
    const v = m.t + 0.01, hid = m.hit ? m.hit.id : null, okI = v >= 3 - 0.005;
    add({ id: 'ice_front', group: 'operations', label: 'Ice maker, clear floor in front', value: v, valueText: fi(v), required: 3, requiredText: '36" to open the bin and stand',
      pass: okI, status: okI ? 'pass' : v >= 2.5 ? 'warn' : LOOSE.has(hid) ? 'warn' : 'fail', at: F[1] ? [mx, ir[3] + v / 2] : [ir[2] + v / 2, mx], assumed: true,
      note: `Clear depth in front of the bin door, stops at ${nice(hid)}.${LOOSE.has(hid) ? ` With the ${nice(hid)} pushed in, the floor is open to the door swing.` : ''} Ice maker size and the office furniture are assumed, not on the plan.` });
    dims.push({ a: F[1] ? [mx, ir[3]] : [ir[2], mx], b: F[1] ? [mx, ir[3] + v] : [ir[2] + v, mx], text: `${fi(v)} at ice`, status: okI ? 'pass' : 'warn', off: [0.9, 0.5] });
    // mop sink approach
    const mr = L.BOH.office.mopSink.rect, sides = [];
    const sideDepth = (name, pts, dx, dy) => { let mm = { t: 12, hit: null }; for (const p of pts) { const h = ray(p[0] + dx * 0.01, p[1] + dy * 0.01, dx, dy, 12, o => o.id === 'mopSink'); if (h.t < mm.t) mm = h; } sides.push({ name, w: mm.t + 0.01, hit: mm.hit ? mm.hit.id : null, dx, dy }); };
    const span = (a, b) => { const o = []; for (let s = a + 0.05; s <= b - 0.049; s += 0.05) o.push(s); return o; };
    sideDepth('north', span(mr[0], mr[2]).map(x => [x, mr[3]]), 0, 1); sideDepth('south', span(mr[0], mr[2]).map(x => [x, mr[1]]), 0, -1);
    sideDepth('east', span(mr[1], mr[3]).map(y => [mr[2], y]), 1, 0); sideDepth('west', span(mr[1], mr[3]).map(y => [mr[0], y]), -1, 0);
    const open = sides.filter(s => s.w > 0.1).sort((a, b) => b.w - a.w), bestS = open[0] || { w: 0, name: 'none', hit: null, dx: 0, dy: 1 };
    const okM = bestS.w >= 2.5 - 0.005;
    add({ id: 'mop_access', group: 'operations', label: 'Mop sink, clear floor at the open side', value: bestS.w, valueText: fi(bestS.w), required: 2.5, requiredText: '30" to stand and tip a bucket',
      pass: okM, status: okM ? 'pass' : open.every(s => !s.hit || LOOSE.has(s.hit) || EST.has(s.hit)) ? 'warn' : 'fail', at: [(mr[0] + mr[2]) / 2 + bestS.dx * (1 + bestS.w / 2), (mr[1] + mr[3]) / 2 + bestS.dy * (1 + bestS.w / 2)], assumed: true,
      note: `The basin sits in the south-west corner of the office. Open sides: ${open.map(s => `${s.name} ${fi(s.w)} to ${nice(s.hit)}`).join('; ') || 'none'}. As laid out the desk and the ice maker box it in; moving the desk north or swapping the basin and ice maker opens it up. Desk and ice maker size are assumed, not on the plan.` });
    const mc = [(mr[0] + mr[2]) / 2, (mr[1] + mr[3]) / 2];
    dims.push({ a: [mc[0] + bestS.dx * (mr[2] - mr[0]) / 2, mc[1] + bestS.dy * (mr[3] - mr[1]) / 2], b: [mc[0] + bestS.dx * ((mr[2] - mr[0]) / 2 + bestS.w), mc[1] + bestS.dy * ((mr[3] - mr[1]) / 2 + bestS.w)], text: `${fi(bestS.w)} at mop sink`, status: okM ? 'pass' : 'warn', off: [1.4, 0.1] });
    // electrical panel working space (30" wide x 36" deep)
    const ep = L.BOH.elecPanel;
    if (ep) {
      const F2 = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] }[ep.facing]; let lo = ep.y - 1.25, hi = ep.y + 1.25;
      if (hi > RD) { lo -= hi - RD; hi = RD; } if (lo < 0) { hi -= lo; lo = 0; }
      const R = F2[0] > 0 ? [ep.x, lo, ep.x + 3, hi] : [ep.x - 3, lo, ep.x, hi], bl = [];
      for (const o of OBS) { if (o.kind === 'leaf') continue;
        const hit = o.circle ? dist(o.k, Math.min(R[2], Math.max(R[0], o.circle[0])), Math.min(R[3], Math.max(R[1], o.circle[1]))) === 0
                             : o.rect[0] < R[2] - 0.02 && o.rect[2] > R[0] + 0.02 && o.rect[1] < R[3] - 0.02 && o.rect[3] > R[1] + 0.02;
        if (hit) bl.push(o.id); }
      add({ id: 'elec_panel', group: 'operations', label: 'Electrical panel, 30" x 36" working space', value: bl.length, valueText: bl.length ? 'blocked by ' + bl.map(nice).join(', ') : 'clear', required: 0, requiredText: '30" x 36" clear',
        pass: bl.length === 0, status: bl.length === 0 ? 'pass' : 'fail', at: [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2],
        note: `Floor in front of the panel beside the restroom door. Nothing may be stored here; the restroom door swings past its edge when open.` });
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
    disclaimer: 'Design check against ADA / IBC style guidance, measured from 2D footprints in the layout. Not a code certification. Heights, and anything marked assumed, are not on the architect\'s plan.',
    checks, summary,
    findings: checks.filter(c => c.status === 'fail' || c.status === 'warn').map(c => ({ id: c.id, status: c.status, label: c.label, valueText: c.valueText, at: c.at })),
    grid: { cell: H, nx, ny, origin: [X0, Y0], areaSF: { fail: r2(area[0]), tight: r2(area[1]), ok: r2(area[2]), generous: r2(area[3]) } },
    legend: LEGEND,
    egress: { worstSeat: egress.worst.id, worstFt: egress.worst.nearest, exit: egress.worst.exit,
      seats: egress.rows.map(r => ({ id: r.id, exit: r.exit, nearest: r.nearest, front: r.front, rear: r.rear })) },
    route36: report_route36,
    assumed: ['door head heights', 'window sill/head heights', 'full-height interior partitions', 'office desk and chair', 'ice maker size (30" x 30")', 'storage shelving and kegs', 'fixture footprints (collision boxes)'],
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
    label(`30" x 48" at lav`, sinkOk ? 'pass' : 'fail', (sinkRect[0] + sinkRect[2]) / 2, (sinkRect[1] + sinkRect[3]) / 2 - 0.2, 1.0, 0.8);
  }
  // egress + service paths, exit markers
  const EGRESS = lin('#d8f3ff'), ICE = lin('#c7a6ff'), EXIT = lin('#46d37c');
  for (const p of paths) {
    if (p.kind === 'egress') {
      dashed(lines, ZL, p.pts, 0.16, EGRESS, 0.95, 0.7, 0.45);
      arcLine(lines, ZL, p.seat.x, p.seat.y, 0.55, 0, Math.PI * 2, 0.1, EGRESS, 0.95, 28);
      label(`farthest seat: ${ftx(p.seat.nearest)} to exit`, 'pass', p.seat.x < RW / 2 ? p.seat.x + 2.6 : p.seat.x - 2.6, p.seat.y + 0.2, 1.0);
    } else dashed(lines, ZL, p.pts, 0.1, ICE, 0.9, 0.22, 0.3);
  }
  if (ops.ice) {                                  // label two thirds of the way along the run
    const p = ops.ice.pts.slice().reverse(); let want = ops.ice.len * 0.68, at = p[0];
    for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (want <= l) { at = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * want / l, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * want / l]; break; } want -= l; at = p[i]; }
    label(`ice run ${ftx(ops.ice.len)}`, 'info', Math.min(RW - 3, at[0] + 2.2), at[1], 1.0);
  }
  for (const [x, y, dir] of [[entryPt[0], 0.15, -1], [rearPt[0], RD - 0.15, 1]]) {
    tri(lines, ZL, x - 0.8, y, x + 0.8, y, x, y + dir * 1.0, EXIT, 0.95);
    seg(lines, ZL, x, y - dir * 1.1, x, y, 0.3, EXIT, 0.95);
  }
  // office door swing conflict label
  {
    const c = checks.find(k => k.id === 'door_office_swing');
    const d = DOOR_BY.office;
    if (c && d && c.status !== 'pass') label(`door swing ${c.valueText}`, c.status, d.hinge[0] + (d.closed[0] + d.open[0]) * d.width * 0.55 - 1.2, d.hinge[1] + (d.closed[1] + d.open[1]) * d.width * 0.55 + 0.4, 1.0, 0.8);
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
    return h;
  }
  return { group, setVisible(b) { group.visible = !!b; }, report, reportHTML, data: { nx, ny, cell: H, origin: [X0, Y0], cls, clearance: Dr } };
}
