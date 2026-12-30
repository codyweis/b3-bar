// Shared material library. Every module uses these by NAME (ctx.M.walnut ...) so the whole bar reads as one design.
// Palette: moody neighbourhood cocktail bar — washed green paint, cast cement, walnut, aged brass, cognac + bottle-green leather.
//
// HOW IT WORKS (nobody needs UVs — geometry UVs are ignored):
//  * 28 procedural textures are generated once at startup into typed arrays (seeded, tileable, no Math.random, ~200 ms).
//    Colour maps store the pattern as a RATIO to the material's palette colour (x 1/gain), so `material.color` stays the
//    palette colour and tinting a clone still works. Data maps store R,G = height slope (d/du, d/dv), B = roughness / 4
//    (relative to `material.roughness`).
//  * `WsStandardMaterial` / `WsPhysicalMaterial` (subclasses, so `.clone()` and InstancedMesh keep working) inject a box
//    projection into the standard shader: texture coordinates come from the fragment position along the dominant axis of
//    the normal, in WORLD space (architecture: adjacent pieces line up) or scale-compensated OBJECT space (furniture,
//    doors, soft goods: the pattern travels with the piece). Bump is metric (depth in metres) and built from the slopes.
//  * `material.ws` holds the mapping config { space, tex, scale:[mU,mV], off, rot:[horiz,vert], depth, contrast, macro, jit };
//    call `material.wsRefresh()` after editing it. `M.clay` and the glow materials are plain, no maps.
import * as THREE from 'three';

const IN = 0.0254;
const S = 512, SM = S - 1;

// ------------------------------------------------------------------------------------------------ deterministic noise
function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** add amp * tileable value noise (nx x ny cells over the 512² field) */
function addValue(out, nx, ny, seed, amp) {
  const r = rng(seed), g = new Float32Array(nx * ny); for (let i = 0; i < g.length; i++) g[i] = r();
  const X0 = new Int32Array(S), X1 = new Int32Array(S), U = new Float32Array(S);
  for (let x = 0; x < S; x++) { const f = x * nx / S, i = Math.floor(f), t = f - i; X0[x] = i % nx; X1[x] = (i + 1) % nx; U[x] = t * t * (3 - 2 * t); }
  let o = 0;
  for (let y = 0; y < S; y++) {
    const f = y * ny / S, j = Math.floor(f), t = f - j, v = t * t * (3 - 2 * t), r0 = (j % ny) * nx, r1 = ((j + 1) % ny) * nx;
    for (let x = 0; x < S; x++, o++) {
      const u = U[x], a = g[r0 + X0[x]], b = g[r0 + X1[x]], c = g[r1 + X0[x]], d = g[r1 + X1[x]];
      const top = a + (b - a) * u; out[o] += amp * (top + (c + (d - c) * u - top) * v);
    }
  }
}
/** add amp * tileable Perlin gradient noise (n x n cells over the 512² field) */
function addPerlin(out, n, seed, amp) {
  const r = rng(seed), gx = new Float32Array(n * n), gy = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { const a = r() * 6.2831853; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const X0 = new Int32Array(S), X1 = new Int32Array(S), U = new Float32Array(S), FX = new Float32Array(S);
  for (let x = 0; x < S; x++) { const f = x * n / S, i = Math.floor(f), t = f - i; X0[x] = i % n; X1[x] = (i + 1) % n; FX[x] = t; U[x] = t * t * t * (t * (t * 6 - 15) + 10); }
  let o = 0;
  for (let y = 0; y < S; y++) {
    const f = y * n / S, j = Math.floor(f), ty = f - j, v = ty * ty * ty * (ty * (ty * 6 - 15) + 10), r0 = (j % n) * n, r1 = ((j + 1) % n) * n;
    for (let x = 0; x < S; x++, o++) {
      const tx = FX[x], u = U[x], i0 = r0 + X0[x], i1 = r0 + X1[x], i2 = r1 + X0[x], i3 = r1 + X1[x];
      const a = gx[i0] * tx + gy[i0] * ty, b = gx[i1] * (tx - 1) + gy[i1] * ty;
      const c = gx[i2] * tx + gy[i2] * (ty - 1), d = gx[i3] * (tx - 1) + gy[i3] * (ty - 1);
      const top = a + (b - a) * u; out[o] += amp * (top + (c + (d - c) * u - top) * v);
    }
  }
}
function norm01(f) {
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < f.length; i++) { const v = f[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = 1 / (hi - lo); for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) * k; return f;
}
function perlinFbm(cells, seed, gain) { const f = new Float32Array(S * S); let a = 1; cells.forEach((n, i) => { addPerlin(f, n, seed + i * 7, a); a *= gain; }); return norm01(f); }
function valueFbm(cells, seed, gain) { const f = new Float32Array(S * S); let a = 1; cells.forEach((c, i) => { addValue(f, c[0], c[1], seed + i * 7, a); a *= gain; }); return norm01(f); }
/** bilinear, wrapping sample of a 512² field (x, y in field texels) */
function bil(F, x, y) {
  const xf = Math.floor(x), yf = Math.floor(y), tx = x - xf, ty = y - yf;
  const x0 = xf & SM, x1 = (xf + 1) & SM, y0 = (yf & SM) << 9, y1 = ((yf + 1) & SM) << 9;
  const a = F[y0 + x0], b = F[y0 + x1], c = F[y1 + x0], d = F[y1 + x1], top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * ty;
}
const sst = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

// linear -> sRGB byte
const LUT = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const l = i / 4096; LUT[i] = Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); }
const enc = v => LUT[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
const rb = r => { const v = r * 63.75 + 0.5; return v > 255 ? 255 : v | 0; };   // roughness ratio (x nominal) -> byte, 64 = x1
const linOf = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/** height field -> slopes in R,G of the data map (B = roughness is written by the generator) */
function slopes(H, w, h, dat, norm) {
  const k = 127 / norm; let o = 0;
  for (let y = 0; y < h; y++) {
    const y0 = y * w, ym = (y === 0 ? h - 1 : y - 1) * w, yp = (y === h - 1 ? 0 : y + 1) * w;
    for (let x = 0; x < w; x++, o += 4) {
      const xm = x === 0 ? w - 1 : x - 1, xp = x === w - 1 ? 0 : x + 1;
      let du = (H[y0 + xp] - H[y0 + xm]) * 0.5 * k, dv = (H[yp + x] - H[ym + x]) * 0.5 * k;
      du = du > 127 ? 127 : du < -127 ? -127 : du; dv = dv > 127 ? 127 : dv < -127 ? -127 : dv;
      dat[o] = (128.5 + du) | 0; dat[o + 1] = (128.5 + dv) | 0; dat[o + 3] = 255;
    }
  }
}
function tex(data, w, h, srgb, norm = 0) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.userData.norm = norm; t.needsUpdate = true; return t;
}
/** a texture set: colour ratio map (+gain), data map (+slope norm) */
const set = (w, h, col, gain, dat, norm) => ({ map: col ? tex(col, w, h, true) : null, gain, data: dat ? tex(dat, w, h, false, norm) : null });

/** wandering anti-aliased lines (veins, cracks) max-blended into V (n x n, n power of two) */
function veins(V, n, seed, count, o) {
  const r = rng(seed), m = n - 1;
  for (let k = 0; k < count; k++) {
    let x = r() * n, y = r() * n, a = o.dir + (r() - 0.5) * o.spread, curv = 0; const a0 = a, pull = o.pull === undefined ? 0.012 : o.pull, jag = o.jag || 0;
    const w = o.w0 + r() * o.w1, I = o.i0 + (1 - o.i0) * r(), len = (o.len0 + r() * o.len1) * n, ph = r() * 6.28;
    for (let s = 0; s < len; s++) {
      curv = curv * 0.94 + (r() - 0.5) * o.wobble; a += curv + (a0 - a) * pull; const aj = a + (r() - 0.5) * jag; x += Math.cos(aj); y += Math.sin(aj);
      const t = s / len, env = Math.min(1, t * 6, (1 - t) * 6), ww = w * (0.65 + 0.35 * Math.sin(s * 0.021 + ph)), R = Math.ceil(ww + 1);
      const xi = Math.floor(x), yi = Math.floor(y), II = I * env * (0.75 + 0.25 * Math.sin(s * 0.047 + ph * 3));
      for (let dy = -R; dy <= R + 1; dy++) for (let dx = -R; dx <= R + 1; dx++) {
        const ex = xi + dx - x, ey = yi + dy - y, d = Math.sqrt(ex * ex + ey * ey); if (d >= ww) continue;
        let v = 1 - d / ww; v = II * (o.soft ? v * v * (3 - 2 * v) : Math.min(1, v * 1.6));
        const i = ((yi + dy) & m) * n + ((xi + dx) & m); if (v > V[i]) V[i] = v;
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ texture generators
let F = null;
function buildFields() {
  F = {
    A: perlinFbm([3, 6, 12, 24, 48, 96, 192], 11, 0.55),            // general mottling
    B: perlinFbm([2, 4, 8, 16], 23, 0.5),                            // smooth, low frequency
    G: valueFbm([[3, 48], [6, 96], [12, 192], [24, 384], [40, 512]], 41, 0.8),   // grain streaks running along x
    W: valueFbm([[2, 5], [4, 10], [8, 20]], 53, 0.5),               // long soft warp (cathedral figure)
    N: valueFbm([[128, 128], [56, 56], [256, 256]], 67, 0.6),       // fine pebble / stipple
  };
}

// dark oak herringbone, planks 3" x 18" laid at 45deg. Tile = 18*sqrt2 plank widths = 1.9397 m.
function genHerringbone() {
  const N = 1024, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n);
  const G = F.G, K = 18 / N, ig = 1 / 1.6;
  const T1 = new Float32Array(2592), T2 = new Float32Array(2592);        // per-plank hashes: [s][ka][kb]
  for (let s = 0; s < 2; s++) for (let ka = 0; ka < 36; ka++) for (let kb = 0; kb < 36; kb++) { const i = (s * 36 + ka) * 36 + kb; T1[i] = hash2(ka, kb, 7 + s); T2[i] = hash2(kb, ka, 31 + s); }
  let o = 0, q = 0;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++, o += 4, q++) {
    const x = (px + py) * K + 0.31, y = (px - py) * K + 0.17, i = Math.floor(x), j = Math.floor(y);
    let d = (i - j) % 12; if (d < 0) d += 12;
    let al, ac, ax, ay, s;
    if (d < 6) { ax = i - d; ay = j; al = x - ax; ac = y - j; s = 0; } else { ax = i; ay = j - 11 + d; al = y - ay; ac = x - i; s = 1; }
    const ka = ((ax + ay) % 36 + 36) % 36, kb = ((ax - ay) % 36 + 36) % 36, ti = (s * 36 + ka) * 36 + kb;
    const h1 = T1[ti], h2 = T2[ti];
    const e = Math.min(ac, 1 - ac, al, 6 - al);
    const g = bil(G, al * 40 + h1 * 512, ac * 40 + h2 * 512);
    let jf = e > 0.055 ? 1 : e / 0.055; jf = jf * jf * (3 - 2 * jf);
    const L = (0.80 + 0.36 * h1) * (h2 > 0.88 ? 0.8 : 1) * (0.72 + 0.56 * g) * (0.28 + 0.72 * jf), hs = h2 - 0.5;
    col[o] = enc(L * (1 + 0.08 * hs) * ig); col[o + 1] = enc(L * ig); col[o + 2] = enc(L * (1 - 0.14 * hs) * ig); col[o + 3] = 255;
    H[q] = jf * (0.85 + 0.15 * g);
    dat[o + 2] = rb((jf * (0.27 + 0.15 * (1 - g) + 0.07 * h1) + (1 - jf) * 0.85) / 0.45);
  }
  slopes(H, N, N, dat, 0.45);
  return set(N, N, col, 1.6, dat, 0.45);
}

// straight grain with cathedral figure, grain along U. Shared by walnut / walnutDark / oak / doorWood (tinted by .color).
function genWood() {
  const W = 1024, Hh = 512, n = W * Hh, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), Lm = new Float32Array(n);
  const FW = F.W, FG = F.G, FB = F.B; let q = 0, sum = 0;
  for (let py = 0; py < Hh; py++) for (let px = 0; px < W; px++, q++) {
    const fx = px * 0.5;
    const w1 = bil(FW, fx, py), gs = bil(FG, fx, py * 1.0), tone = FB[((py + 97) & SM) * S + ((px >> 1) + 211 & SM)];
    const g = py * (56 / 512) + 9.0 * w1 + 0.9 * gs, f = g - Math.floor(g);
    const ring = sst(0.25, 0.9, f) * (1 - sst(0.93, 1.0, f)), band = Math.sin(g * 1.37 + 5.0 * tone);
    const l = (1 - 0.36 * ring) * (0.80 + 0.40 * gs) * (0.80 + 0.40 * tone) * (1 + 0.09 * band);
    Lm[q] = l; sum += l;
  }
  const mean = sum / n, gain = 1.7, k = 1 / (mean * gain); let o = 0;
  for (q = 0; q < n; q++, o += 4) {
    const l = Lm[q] / mean, d = 1 - l;                       // darker streaks get warmer + more saturated
    col[o] = enc(l * (1 + 0.16 * d) / gain); col[o + 1] = enc(l / gain); col[o + 2] = enc(l * (1 - 0.30 * d) / gain); col[o + 3] = 255;
    H[q] = l; dat[o + 2] = rb(1.25 - 0.25 * l);
  }
  slopes(H, W, Hh, dat, 0.3);
  return set(W, Hh, col, gain, dat, 0.3);
}

// vertical walnut boards, 8" on centre with a 3/8" shadow reveal. Upright texture: U across 6 boards (48"), V along (96").
function genPanel() {
  const W = 1024, Hh = 512, n = W * Hh, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n);
  const FW = F.W, FG = F.G, ig = 1 / 1.7, ga = 0.1875 / 8; let o = 0, q = 0;
  const CA = new Float32Array(W), CH = new Float32Array(W), CO = new Int32Array(W);        // per column: position across the board, board hash, grain offset
  for (let px = 0; px < W; px++) { const bu = px * (6 / W), b = Math.floor(bu); CA[px] = bu - b; CH[px] = hash2(b, 3, 5); CO[px] = (hash2(b, 11, 9) * 512) | 0; }
  for (let py = 0; py < Hh; py++) for (let px = 0; px < W; px++, o += 4, q++) {
    const a = CA[px], hb = CH[px];
    const gy = a * 110 + hb * 512, gx = py + CO[px];
    const w1 = bil(FW, gx, gy * 0.8), gs = bil(FG, gx, gy);
    const g = a * 20 + 7.0 * w1 + 0.8 * gs + hb * 7, f = g - Math.floor(g);
    const ring = sst(0.25, 0.9, f) * (1 - sst(0.93, 1.0, f));
    const e = a < 0.5 ? a : 1 - a, rv = sst(ga, ga + 0.014, e);          // 0 in the reveal, 1 on the board face
    const l = (1 - 0.34 * ring) * (0.78 + 0.44 * gs) * (0.84 + 0.30 * hb) * (0.16 + 0.84 * rv), d = 1 - l;
    col[o] = enc(l * (1 + 0.14 * d) * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * (1 - 0.28 * d) * ig); col[o + 3] = 255;
    H[q] = rv * (0.96 + 0.04 * gs); dat[o + 2] = rb(rv * (1.2 - 0.3 * gs) + (1 - rv) * 1.6);
  }
  slopes(H, W, Hh, dat, 0.4);
  return set(W, Hh, col, 1.7, dat, 0.4);
}

// running-bond brick: 8" x 2.25" + 3/8" mortar. Tile = 8 bricks x 16 courses = 67" x 42".
function genBrick(baseHex) {
  const W = 1024, Hh = 512, n = W * Hh, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n);
  const A = F.A, NN = F.N, base = linOf(baseHex), gain = 3.8, ig = 1 / gain;
  const mr = 0.125 / base[0], mg = 0.115 / base[1], mb = 0.100 / base[2];      // dirty warm-grey mortar, as a ratio to the brick colour
  const B1 = new Float32Array(128), B2 = new Float32Array(128), B3 = new Float32Array(128);
  for (let c = 0; c < 16; c++) for (let bi = 0; bi < 8; bi++) { B1[c * 8 + bi] = hash2(bi, c, 17); B2[c * 8 + bi] = hash2(bi, c, 29); B3[c * 8 + bi] = hash2(bi, c, 43); }
  let o = 0, q = 0;
  for (let py = 0; py < Hh; py++) {
    const cv = py / 32, c = Math.floor(cv), fv = cv - c, off = (c & 1) * 0.5 + hash2(c, 5, 3) * 0.04;
    for (let px = 0; px < W; px++, o += 4, q++) {
      const bu = px / 128 + off, bf = Math.floor(bu), fu = bu - bf, bi = ((bf % 8) + 8) % 8;
      const a = A[(py & SM) * S + (px & SM)], nz = NN[((py * 2) & SM) * S + ((px * 2) & SM)];
      const du = (fu < 0.5 ? fu : 1 - fu) * 8.375 - 0.1875, dv = (fv < 0.5 ? fv : 1 - fv) * 2.625 - 0.1875;
      const e = (du < dv ? du : dv) + (a - 0.5) * 0.10 + (nz - 0.5) * 0.05, m = sst(-0.02, 0.07, e);     // 0 mortar .. 1 brick
      const h1 = B1[c * 8 + bi], h2 = B2[c * 8 + bi], h3 = B3[c * 8 + bi];
      let tr = 0.50 + 0.36 * h1, tg = tr * (1.12 + 0.40 * h2), tb = tr * (1.18 + 0.70 * h2);
      if (h3 < 0.13) { tr *= 0.50; tg *= 0.62; tb *= 0.80; }                    // burnt / dark
      else if (h3 > 0.91) { tr *= 1.30; tg *= 1.55; tb *= 1.75; }               // pale / sandy
      const mot = (0.80 + 0.40 * a) * (0.90 + 0.20 * nz) * (0.86 + 0.14 * sst(0, 0.5, e));
      const sp = hash2(px, py, 7), pit = sp > 0.985 ? 0.6 : sp < 0.01 ? 1.25 : 1;
      const mm = 0.85 + 0.30 * nz;
      col[o] = enc((m * tr * mot * pit + (1 - m) * mr * mm) * ig);
      col[o + 1] = enc((m * tg * mot * pit + (1 - m) * mg * mm) * ig);
      col[o + 2] = enc((m * tb * mot * pit + (1 - m) * mb * mm) * ig); col[o + 3] = 255;
      H[q] = m * (0.82 + 0.18 * a + (pit < 1 ? -0.12 : 0)) + (1 - m) * 0.12 * nz + sst(0, 0.35, e) * 0.06;
      dat[o + 2] = rb(m * (0.93 + 0.12 * a) + (1 - m) * 1.08);
    }
  }
  slopes(H, W, Hh, dat, 0.45);
  return set(W, Hh, col, gain, dat, 0.45);
}

// soft trowelled plaster: low-contrast mottling + crossing strokes
function genPlaster() {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n);
  const A = F.A, B = F.B, G = F.G, ig = 1 / 1.4; let o = 0, q = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const a = A[q], b = B[((y + 140) & SM) * S + ((x + 77) & SM)];
    const s1 = G[((x - y) & SM) * S + ((x + y) & SM)], s2 = G[((2 * y + x + 91) & SM) * S + ((2 * x - y) & SM)];
    const st = 0.5 * s1 + 0.5 * s2;
    const l = 1 + 0.34 * (a - 0.5) + 0.26 * (b - 0.5) + 0.07 * (st - 0.5);
    col[o] = enc(l * (1 - 0.10 * (b - 0.5)) * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * (1 + 0.06 * (a - 0.5)) * ig); col[o + 3] = 255;
    H[q] = 0.62 * b + 0.33 * a + 0.05 * st; dat[o + 2] = rb(0.92 + 0.12 * (st - 0.5) + 0.25 * (a - 0.5));
  }
  slopes(H, N, N, dat, 0.06);
  return set(N, N, col, 1.4, dat, 0.06);
}

// fine stipple (roller paint, velvet nap, powder coat). Data only.
function genStipple() {
  const N = 512, n = N * N, dat = new Uint8Array(n * 4), H = new Float32Array(n), NN = F.N, A = F.A; let o = 0;
  for (let q = 0; q < n; q++, o += 4) { H[q] = NN[q]; dat[o + 2] = rb(0.94 + 0.2 * (A[q] - 0.5) + 0.12 * (NN[q] - 0.5)); }
  slopes(H, N, N, dat, 0.3);
  return set(N, N, null, 1, dat, 0.3);
}

// 3" x 6" glossy off-white subway tile, running bond, grey grout. Tile = 24" x 24" (4 x 8 tiles).
function genSubway(baseHex) {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), B = F.B, A = F.A;
  const base = linOf(baseHex), gr = 0.22 / base[0], gg = 0.21 / base[1], gb = 0.19 / base[2], ig = 1 / 1.1; let o = 0, q = 0;
  const S1 = new Float32Array(32), S2 = new Float32Array(32);
  for (let c = 0; c < 8; c++) for (let bi = 0; bi < 4; bi++) { S1[c * 4 + bi] = hash2(bi, c, 3); S2[c * 4 + bi] = hash2(bi, c, 8); }
  for (let py = 0; py < N; py++) {
    const cv = py / 64, c = Math.floor(cv), fv = cv - c;
    for (let px = 0; px < N; px++, o += 4, q++) {
      const bu = px / 128 + (c & 1) * 0.5, bf = Math.floor(bu), fu = bu - bf, bi = bf & 3;
      const du = (fu < 0.5 ? fu : 1 - fu) * 6 - 0.055, dv = (fv < 0.5 ? fv : 1 - fv) * 3 - 0.055, e = du < dv ? du : dv;   // inches inside the tile edge
      const m = sst(-0.01, 0.035, e), h1 = S1[c * 4 + bi], h2 = S2[c * 4 + bi], a = A[q];
      const t = 0.93 + 0.07 * h1, pil = sst(0, 0.22, e);
      col[o] = enc((m * t * (1 + 0.012 * (h2 - 0.5)) * (0.94 + 0.06 * pil) + (1 - m) * gr * (0.8 + 0.4 * a)) * ig);
      col[o + 1] = enc((m * t * (0.94 + 0.06 * pil) + (1 - m) * gg * (0.8 + 0.4 * a)) * ig);
      col[o + 2] = enc((m * t * (1 - 0.03 * (h2 - 0.5)) * (0.94 + 0.06 * pil) + (1 - m) * gb * (0.8 + 0.4 * a)) * ig); col[o + 3] = 255;
      H[q] = m * (0.55 + 0.45 * pil) + 0.5 * (B[((py + (h1 * 300 | 0)) & SM) * S + ((px + (h2 * 300 | 0)) & SM)] - 0.5) * m;
      dat[o + 2] = rb(m * (0.72 + 0.2 * h2) + (1 - m) * 3.4);
    }
  }
  slopes(H, N, N, dat, 0.3);
  return set(N, N, col, 1.1, dat, 0.3);
}

// 2" charcoal hex mosaic, lighter grout. Tile = 7 x 4 periods = 14" x 13.856".
function genHex(baseHex) {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), A = F.A;
  const base = linOf(baseHex), gr = 0.085 / base[0], gg = 0.082 / base[1], gb = 0.076 / base[2], gain = 4.2, ig = 1 / gain;
  const PY = 3.4641016, kx = 14 / N, ky = 4 * PY / N; let o = 0, q = 0;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++, o += 4, q++) {
    const X = px * kx, Y = py * ky;
    const ia = Math.round(X / 2), ja = Math.round(Y / PY), ax = X - ia * 2, ay = Y - ja * PY;
    const ib = Math.round((X - 1) / 2), jb = Math.round((Y - PY / 2) / PY), bx = X - 1 - ib * 2, by = Y - PY / 2 - jb * PY;
    let dx, dy, ci, cj, cs;
    if (ax * ax + ay * ay < bx * bx + by * by) { dx = ax; dy = ay; ci = ((ia % 7) + 7) % 7; cj = ((ja % 4) + 4) % 4; cs = 0; }
    else { dx = bx; dy = by; ci = ((ib % 7) + 7) % 7; cj = ((jb % 4) + 4) % 4; cs = 1; }
    dx = dx < 0 ? -dx : dx; dy = dy < 0 ? -dy : dy;
    const dist = Math.max(dx, dx * 0.5 + dy * 0.8660254), e = 1 - dist - 0.055;       // inches inside the tile edge
    const m = sst(-0.012, 0.03, e), h1 = hash2(ci, cj, 5 + cs), a = A[q], t = (0.80 + 0.45 * h1) * (0.92 + 0.16 * a), pil = sst(0, 0.16, e);
    const gm = 0.8 + 0.4 * a;
    col[o] = enc((m * t + (1 - m) * gr * gm) * ig); col[o + 1] = enc((m * t + (1 - m) * gg * gm) * ig); col[o + 2] = enc((m * t * 1.03 + (1 - m) * gb * gm) * ig); col[o + 3] = 255;
    H[q] = m * (0.5 + 0.5 * pil); dat[o + 2] = rb(m * (0.8 + 0.35 * h1) + (1 - m) * 1.9);
  }
  slopes(H, N, N, dat, 0.3);
  return set(N, N, col, gain, dat, 0.3);
}

// honed black stone: soft clouding, faint grey + gold veins
function genStone(baseHex) {
  const N = 1024, n = N * N, col = new Uint8Array(n * 4), V1 = new Float32Array(n), V2 = new Float32Array(n), A = F.A, B = F.B;
  veins(V1, N, 301, 7, { dir: 0.5, spread: 0.7, w0: 1.0, w1: 1.8, i0: 0.3, len0: 0.6, len1: 1.2, wobble: 0.006, jag: 0.5, soft: false });
  veins(V1, N, 302, 12, { dir: 1.9, spread: 1.4, w0: 0.7, w1: 0.7, i0: 0.15, len0: 0.08, len1: 0.25, wobble: 0.012, jag: 0.7, soft: false });
  veins(V1, N, 305, 4, { dir: 0.45, spread: 0.5, w0: 5, w1: 7, i0: 0.10, len0: 0.5, len1: 0.8, wobble: 0.005, soft: true });
  veins(V2, N, 303, 4, { dir: 0.62, spread: 0.6, w0: 1.0, w1: 1.4, i0: 0.4, len0: 0.5, len1: 0.9, wobble: 0.006, jag: 0.5, soft: false });
  veins(V2, N, 304, 3, { dir: 0.5, spread: 0.6, w0: 3.5, w1: 4, i0: 0.10, len0: 0.3, len1: 0.6, wobble: 0.005, soft: true });
  const base = linOf(baseHex), gain = 12, ig = 1 / gain;
  const g1r = 0.046 / base[0], g1g = 0.046 / base[1], g1b = 0.045 / base[2], g2r = 0.060 / base[0], g2g = 0.039 / base[1], g2b = 0.013 / base[2];
  let o = 0, q = 0;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++, o += 4, q++) {
    const a = A[(py >> 1) * S + (px >> 1)], b = B[((py >> 1) + 60 & SM) * S + ((px >> 1) + 200 & SM)];
    const sp = hash2(px, py, 3), body = (0.75 + 0.9 * (a - 0.35)) * (0.8 + 0.4 * b) * (sp > 0.992 ? 2.2 : 0.94 + 0.12 * sp);
    const v1 = V1[q] * (0.35 + 1.3 * b), v2 = V2[q] * (0.3 + 1.4 * a);
    col[o] = enc((body + v1 * g1r + v2 * g2r) * ig); col[o + 1] = enc((body + v1 * g1g + v2 * g2g) * ig); col[o + 2] = enc((body + v1 * g1b + v2 * g2b) * ig); col[o + 3] = 255;
  }
  return set(N, N, col, gain, null, 0);
}

// white Carrara-like marble with soft grey veins
function genMarble() {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), V = new Float32Array(n), V2 = new Float32Array(n), A = F.A, B = F.B;
  veins(V, N, 401, 6, { dir: 0.65, spread: 0.5, w0: 5, w1: 10, i0: 0.45, len0: 0.7, len1: 1.2, wobble: 0.007, jag: 0.3, soft: true });
  veins(V, N, 402, 7, { dir: 1.5, spread: 1.0, w0: 2.5, w1: 4, i0: 0.25, len0: 0.15, len1: 0.4, wobble: 0.012, jag: 0.4, soft: true });
  veins(V2, N, 403, 9, { dir: 0.7, spread: 0.7, w0: 0.9, w1: 1.0, i0: 0.35, len0: 0.3, len1: 0.8, wobble: 0.008, jag: 0.6, soft: false });
  const ig = 1 / 1.12; let o = 0;
  for (let q = 0; q < n; q++, o += 4) {
    const a = A[q], b = B[q], v = V[q] * (0.4 + 1.1 * a), v2 = V2[q] * (0.3 + 0.9 * b);
    const l = (0.84 + 0.16 * (a - 0.4) + 0.12 * (b - 0.5)) * (1 - 0.50 * v) * (1 - 0.42 * v2);
    col[o] = enc(l * (1 - 0.05 * v) * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * (1 + 0.05 * v) * ig); col[o + 3] = 255;
  }
  return set(N, N, col, 1.12, null, 0);
}

// terrazzo: angular marble chips in a warm cement matrix
function genTerrazzo(baseHex) {
  const N = 512, n = N * N, m = N - 1, col = new Uint8Array(n * 4), R = new Float32Array(n), Gc = new Float32Array(n), Bc = new Float32Array(n), A = F.A;
  for (let q = 0; q < n; q++) { const v = 0.82 + 0.3 * (A[q] - 0.5) + 0.08 * (hash2(q & m, q >> 9, 5) - 0.5); R[q] = v; Gc[q] = v; Bc[q] = v; }
  const base = linOf(baseHex), pal = [[0.80, 0.78, 0.72], [0.62, 0.60, 0.56], [0.30, 0.29, 0.28], [0.09, 0.09, 0.10], [0.45, 0.30, 0.16], [0.42, 0.17, 0.10], [0.70, 0.62, 0.45]];
  const r = rng(77), nx = new Float32Array(6), ny = new Float32Array(6), nr = new Float32Array(6);
  for (let k = 0; k < 1500; k++) {
    const cx = r() * N, cy = r() * N, big = r(), rad = big > 0.93 ? 6 + r() * 5 : 1.2 + r() * r() * 5, p = pal[Math.min(6, (r() * r() * 9) | 0)], sh = 0.8 + 0.4 * r();
    const cr = p[0] * sh / base[0], cg = p[1] * sh / base[1], cb = p[2] * sh / base[2], a0 = r() * 6.28;
    for (let i = 0; i < 6; i++) { const a = a0 + i * 1.0472 + (r() - 0.5) * 0.7; nx[i] = Math.cos(a); ny[i] = Math.sin(a); nr[i] = rad * (0.55 + 0.45 * r()); }
    const Rr = Math.ceil(rad + 1), xi = Math.floor(cx), yi = Math.floor(cy);
    for (let dy = -Rr; dy <= Rr; dy++) for (let dx = -Rr; dx <= Rr; dx++) {
      const ex = xi + dx - cx, ey = yi + dy - cy; let d = -1e9;
      for (let i = 0; i < 6; i++) { const t = ex * nx[i] + ey * ny[i] - nr[i]; if (t > d) d = t; }
      if (d >= 0.5) continue; const al = d < -0.5 ? 1 : 0.5 - d, q = ((yi + dy) & m) * N + ((xi + dx) & m);
      R[q] += (cr - R[q]) * al; Gc[q] += (cg - Gc[q]) * al; Bc[q] += (cb - Bc[q]) * al;
    }
  }
  const gain = 1.9, ig = 1 / gain; let o = 0;
  for (let q = 0; q < n; q++, o += 4) { col[o] = enc(R[q] * ig); col[o + 1] = enc(Gc[q] * ig); col[o + 2] = enc(Bc[q] * ig); col[o + 3] = 255; }
  return set(N, N, col, gain, null, 0);
}

// sealed concrete (mottling, hairline cracks) — with `joints` it is a 5' sidewalk flag with tooled joints + broom finish
function genConcrete(seed, joints, smooth) {   // smooth: polished cast slab, soft clouding, no cracks, few pinholes
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), V = new Float32Array(n);
  const A = F.A, B = F.B, G = F.G, NN = F.N, ig = 1 / 1.5;
  if (!smooth) veins(V, N, seed, joints ? 3 : 4, { dir: 1.0, spread: 6, w0: 0.65, w1: 0.45, i0: 0.5, len0: 0.25, len1: 0.6, wobble: 0.01, jag: 1.3, pull: 0.02, soft: false });
  let o = 0, q = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const a = A[((y + seed) & SM) * S + ((x + seed * 3) & SM)], b = B[((y + seed * 5) & SM) * S + ((x + 31) & SM)], nz = NN[q], v = V[q];
    const sp = hash2(x, y, seed);
    let l = (1 + (joints ? 0.26 : smooth ? 0.34 : 0.42) * (a - 0.5) + (joints ? 0.10 : smooth ? 0.16 : 0.30) * (b - 0.5)) * (0.95 + (smooth ? 0.05 : 0.10) * nz) * (sp > (smooth ? 0.9985 : 0.99) ? 0.7 : sp < (smooth ? 0.002 : 0.012) ? 1.2 : 1) * (1 - 0.55 * v);
    let h = 0.5 + 0.2 * (a - 0.5) + 0.25 * (nz - 0.5) - 0.5 * v, rr = 0.80 + 0.55 * b + 0.2 * (nz - 0.5);
    if (joints) {
      const g = G[q]; h += 0.22 * (g - 0.5); rr = 1.0 + 0.1 * (g - 0.5);
      const ex = x < N - x ? x : N - x, ey = y < N - y ? y : N - y, e = ex < ey ? ex : ey, jm = sst(1.2, 3.6, e);
      l *= 0.45 + 0.55 * jm; h = h * jm - (1 - jm) * 1.2;
    }
    col[o] = enc(l * (1 + 0.05 * (b - 0.5)) * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * (1 - 0.07 * (b - 0.5)) * ig); col[o + 3] = 255;
    H[q] = h; dat[o + 2] = rb(rr);
  }
  slopes(H, N, N, dat, 0.25);
  return set(N, N, col, 1.5, dat, 0.25);
}

// asphalt: dark binder with lighter aggregate
function genAsphalt() {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), A = F.A, NN = F.N, ig = 1 / 4.5;
  let o = 0, q = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const a = A[q], nz = NN[q], n2 = NN[((y * 3 + 50) & SM) * S + ((x * 3 + 9) & SM)], st = hash2(x >> 1, y >> 1, 9), s2 = hash2(x, y, 4);
    const stone = st > 0.9 ? 1.6 + 2.2 * hash2(x >> 1, y >> 1, 21) : 1;
    const l = (0.8 + 0.5 * (a - 0.5) + 0.5 * (nz - 0.5)) * stone * (0.9 + 0.2 * s2);
    col[o] = enc(l * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * 1.03 * ig); col[o + 3] = 255;
    H[q] = 0.5 * nz + 0.3 * n2 + (st > 0.9 ? 0.25 : 0); dat[o + 2] = rb(0.95 + 0.2 * (nz - 0.5) - (st > 0.9 ? 0.2 : 0));
  }
  slopes(H, N, N, dat, 0.4);
  return set(N, N, col, 4.5, dat, 0.4);
}

// leather pebble grain (data only): raised pebbles separated by crease lines
function genLeather() {
  const N = 512, n = N * N, dat = new Uint8Array(n * 4), H = new Float32Array(n), NN = F.N, A = F.A, B = F.B; let o = 0, q = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const v = 0.6 * NN[q] + 0.4 * NN[((y * 2 + 37) & SM) * S + ((x * 2 + 101) & SM)];
    let c = (v - 0.5) * 2; c = c < 0 ? -c : c; const peb = sst(0.0, 0.3, c), wr = B[q];
    H[q] = peb * (0.75 + 0.25 * A[q]) + 0.9 * wr; dat[o + 2] = rb(1.25 - 0.35 * peb + 0.25 * (A[q] - 0.5));
  }
  slopes(H, N, N, dat, 0.5);
  return set(N, N, null, 1, dat, 0.5);
}

// plain weave, 64 x 64 threads, heathered thread colours
function genWeave() {
  const N = 512, n = N * N, col = new Uint8Array(n * 4), dat = new Uint8Array(n * 4), H = new Float32Array(n), A = F.A, ig = 1 / 1.4; let o = 0, q = 0;
  const P = new Float32Array(8); for (let i = 0; i < 8; i++) P[i] = Math.sin(Math.PI * (i + 0.5) / 8);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const tx = x >> 3, ty = y >> 3, over = (tx + ty) & 1, fx = P[x & 7], fy = P[y & 7];
    const h = over ? fy * (0.55 + 0.45 * fx) : fx * (0.55 + 0.45 * fy);
    const th = over ? hash2(ty, tx >> 3, 3) : hash2(tx, ty >> 3, 5), tc = hash2(tx, ty, 9), fz = hash2(x, y, 11);
    const l = (0.93 + 0.08 * th + 0.06 * tc) * (0.62 + 0.42 * h) * (0.95 + 0.10 * fz) * (0.9 + 0.2 * A[q]);
    col[o] = enc(l * ig); col[o + 1] = enc(l * ig); col[o + 2] = enc(l * ig); col[o + 3] = 255;
    H[q] = h + 0.08 * fz; dat[o + 2] = rb(1.0);
  }
  slopes(H, N, N, dat, 0.3);
  return set(N, N, col, 1.4, dat, 0.3);
}

// brushed / aged metal (data only): roughness streaks along U, tarnish blotches, hair scratches
function genBrushed() {
  const N = 512, n = N * N, dat = new Uint8Array(n * 4), H = new Float32Array(n), G = F.G, A = F.A, B = F.B; let o = 0, q = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4, q++) {
    const g = G[q], fine = hash2(x >> 3, y, 3), a = A[((y + 250) & SM) * S + ((x + 130) & SM)], b = B[q];
    H[q] = 0.6 * g + 0.4 * fine;
    dat[o + 2] = rb(0.86 + 0.24 * g + 0.12 * (fine - 0.5) + 0.18 * sst(0.3, 0.8, b) + 0.08 * (a - 0.5));
  }
  slopes(H, N, N, dat, 0.3);
  return set(N, N, null, 1, dat, 0.3);
}

// ------------------------------------------------------------------------------------------------ projection shader
const VERT_PARS = /* glsl */`
varying vec3 vWsP;
varying vec3 vWsN;
uniform float wsJit;
`;
const VERT_MAIN = /* glsl */`
{
  mat4 wsM = modelMatrix;
  #ifdef USE_BATCHING
    wsM = wsM * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
    wsM = wsM * instanceMatrix;
  #endif
  mat3 wsA = mat3( wsM );
  vec3 wsS2 = max( vec3( dot( wsA[0], wsA[0] ), dot( wsA[1], wsA[1] ), dot( wsA[2], wsA[2] ) ), 1e-12 );
  #ifdef WS_WORLD
    vWsP = ( wsM * vec4( position, 1.0 ) ).xyz;
    vWsN = wsA * ( normal / wsS2 );
    if ( dot( vWsN, vWsN ) < 1e-16 ) vWsN = normal;
  #else
    vec3 wsS = sqrt( wsS2 );
    vec3 wsT = wsM[3].xyz;
    vWsP = position * wsS + wsJit * vec3( wsT.x * 0.731 + wsT.z * 0.377, wsT.x * 0.413 - wsT.z * 0.619, wsT.z * 0.557 + wsT.x * 0.291 );
    vWsN = normal / wsS;
  #endif
}
`;
const FRAG_PARS = /* glsl */`
varying vec3 vWsP;
varying vec3 vWsN;
uniform vec4 wsST;   // xy = repeats per metre (u, v), zw = uv offset
uniform vec4 wsCG;   // x = swap u/v on horizontal faces, y = swap on vertical faces, z = colour gain, w = contrast
uniform vec4 wsBM;   // xy = bump: metres of height per decoded slope unit (u, v), z = macro tone amount, w = macro frequency
#ifdef WS_MAP
  uniform sampler2D wsMap;
#endif
#ifdef WS_DATA
  uniform sampler2D wsData;
#endif
vec2 wsUv; vec2 wsDx; vec2 wsDy; vec4 wsD;
void wsSetup() {
  vec3 p = vWsP;
  vec3 n = normalize( vWsN );
  vec3 an = abs( n );
  vec3 px = dFdx( p ), py = dFdy( p );
  float sw;
  #ifdef WS_WORLD
    vec3 nw = fwidth( n );
    float flatFace = step( nw.x + nw.y + nw.z, 2e-5 );   // planar faces only: undo the foreshortening of walls that are not axis aligned
  #endif
  if ( an.y > max( an.x, an.z ) + 0.002 ) {
    wsUv = p.xz; wsDx = px.xz; wsDy = py.xz; sw = wsCG.x;
  } else {
    float c = 1.0;
    if ( an.x > an.z + 0.002 ) {
      wsUv = p.zy; wsDx = px.zy; wsDy = py.zy;
      #ifdef WS_WORLD
        c = mix( 1.0, length( n.xz ) / an.x, flatFace );
      #endif
    } else {
      wsUv = p.xy; wsDx = px.xy; wsDy = py.xy;
      #ifdef WS_WORLD
        c = mix( 1.0, length( n.xz ) / max( an.z, 1e-4 ), flatFace );
      #endif
    }
    wsUv.x *= c; wsDx.x *= c; wsDy.x *= c;
    sw = wsCG.y;
  }
  if ( sw > 0.5 ) { wsUv = wsUv.yx; wsDx = wsDx.yx; wsDy = wsDy.yx; }
  wsUv = wsUv * wsST.xy + wsST.zw; wsDx *= wsST.xy; wsDy *= wsST.xy;
}
`;
const FRAG_MAP = /* glsl */`
wsSetup();
#ifdef WS_MAP
  diffuseColor.rgb *= max( mix( vec3( 1.0 ), textureGrad( wsMap, wsUv, wsDx, wsDy ).rgb * wsCG.z, wsCG.w ), 0.0 );
#endif
#ifdef WS_DATA
  wsD = textureGrad( wsData, wsUv, wsDx, wsDy );
#endif
#ifdef WS_MACRO
  { vec3 q = vWsP * wsBM.w;
    diffuseColor.rgb *= 1.0 + wsBM.z * sin( q.x + 1.7 * sin( q.z * 0.83 + q.y * 0.61 ) ) * sin( q.z * 1.13 + 1.3 * sin( q.y * 1.21 + q.x * 0.77 ) + 2.0 ); }
#endif
`;
const FRAG_ROUGH = /* glsl */`
#ifdef WS_DATA
  roughnessFactor = clamp( roughnessFactor * wsD.b * 4.0, 0.04, 1.0 );
#endif
`;
const FRAG_BUMP = /* glsl */`
#ifdef WS_DATA
{
  vec2 wsG = ( wsD.rg - 0.50196 ) * wsBM.xy;
  vec2 wsH = vec2( dot( wsG, wsDx ), dot( wsG, wsDy ) );
  vec3 wsSx = dFdx( - vViewPosition ), wsSy = dFdy( - vViewPosition );
  vec3 wsR1 = cross( wsSy, normal ), wsR2 = cross( normal, wsSx );
  float wsDet = dot( wsSx, wsR1 ) * faceDirection;
  if ( abs( wsDet ) > 0.0 ) normal = normalize( abs( wsDet ) * normal - sign( wsDet ) * ( wsH.x * wsR1 + wsH.y * wsR2 ) );
}
#endif
`;

function wsMixin(Base) {
  return class extends Base {
    /** ws = { space:'world'|'object', tex:{map,gain,data}, scale:[mU,mV] metres per repeat, off:[u,v], rot:[horiz,vert] (1 = grain/U
     *  runs along Z on horizontal faces / runs vertically on vertical faces), depth: bump depth in metres, contrast, macro:[amount,freq], jit } */
    constructor(params, ws) { super(params); this.ws = ws || null; this._wsU = null; }
    copy(src) { super.copy(src); this.ws = src.ws ? { ...src.ws } : null; this._wsU = null; return this; }
    customProgramCacheKey() {
      const w = this.ws; if (!w) return 'ws0';
      return 'ws1' + (w.space === 'world' ? 'W' : 'O') + (w.tex && w.tex.map ? 'm' : '') + (w.tex && w.tex.data ? 'd' : '') + (w.macro ? 'M' : '');
    }
    wsRefresh() {
      const w = this.ws; if (!w) return this;
      const U = this._wsU || (this._wsU = { wsST: { value: new THREE.Vector4() }, wsCG: { value: new THREE.Vector4() }, wsBM: { value: new THREE.Vector4() }, wsMap: { value: null }, wsData: { value: null }, wsJit: { value: 0 } });
      const t = w.tex || {}, sc = w.scale || [1, 1], off = w.off || [0, 0], rot = w.rot || [0, 0], mac = w.macro || [0, 1];
      U.wsST.value.set(1 / sc[0], 1 / sc[1], off[0], off[1]);
      U.wsCG.value.set(rot[0], rot[1], t.gain || 1, w.contrast === undefined ? 1 : w.contrast);
      let bu = 0, bv = 0;
      if (t.data) { const k = (w.depth || 0) * t.data.userData.norm * (255 / 127); bu = k * t.data.image.width; bv = k * t.data.image.height; }
      U.wsBM.value.set(bu, bv, mac[0], mac[1]);
      U.wsMap.value = t.map || null; U.wsData.value = t.data || null; U.wsJit.value = w.jit ? 1 : 0;
      return this;
    }
    onBeforeCompile(shader) {
      const w = this.ws; if (!w) return;
      if (!this._wsU) this.wsRefresh();
      Object.assign(shader.uniforms, this._wsU);
      const t = w.tex || {};
      const defs = '#define WS_ON\n' + (w.space === 'world' ? '#define WS_WORLD\n' : '') + (t.map ? '#define WS_MAP\n' : '') + (t.data ? '#define WS_DATA\n' : '') + (w.macro ? '#define WS_MACRO\n' : '');
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', defs + '#include <common>\n' + VERT_PARS)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + VERT_MAIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', defs + '#include <common>\n' + FRAG_PARS)
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_MAP)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_BUMP);
    }
  };
}
export const WsStandardMaterial = wsMixin(THREE.MeshStandardMaterial);
export const WsPhysicalMaterial = wsMixin(THREE.MeshPhysicalMaterial);

// ------------------------------------------------------------------------------------------------ the library
export function createMaterials(ctx = {}) {
  const t0 = performance.now();
  buildFields();
  const tField = performance.now();
  const times = {};
  const T = {};
  const gen = (name, fn) => { const t = performance.now(); T[name] = fn(); times[name] = +(performance.now() - t).toFixed(1); };
  gen('wood', () => genWood());
  gen('panel', () => genPanel());
  gen('brick', () => genBrick(0x7a4a38));
  gen('plaster', () => genPlaster());
  gen('stipple', () => genStipple());
  gen('subway', () => genSubway(0xe9e6dc));
  gen('hex', () => genHex(0x2b2d2f));
  gen('marble', () => genMarble());
  gen('terrazzo', () => genTerrazzo(0xb9b2a4));
  gen('concrete', () => genConcrete(5, false));
  gen('sidewalk', () => genConcrete(9, true));
  gen('polished', () => genConcrete(13, false, true));
  gen('asphalt', () => genAsphalt());
  gen('leather', () => genLeather());
  gen('weave', () => genWeave());
  gen('brushed', () => genBrushed());
  F = null;
  const genMs = performance.now() - t0;

  const std = (color, roughness = 0.7, metalness = 0, ws = null, extra = {}) => new WsStandardMaterial({ color, roughness, metalness, ...extra }, ws);
  const W = (tex, scale, o = {}) => ({ space: 'world', tex, scale: Array.isArray(scale) ? scale : [scale, scale], ...o });
  const O = (tex, scale, o = {}) => ({ space: 'object', tex, scale: Array.isArray(scale) ? scale : [scale, scale], jit: 1, ...o });
  const BRICK = [67 * IN, 42 * IN], PANEL = [48 * IN, 96 * IN], HEX = [14 * IN, 13.8564 * IN], WOOD = [1.8, 0.6];

  const M = {
    // --- architecture (world-space projection: adjacent pieces line up, nothing swims when a unit animates)
    wallGreen:    std(0x867f74, 0.72, 0, W(T.plaster, 3.0, { depth: 0.0016, macro: [0.13, 0.6], contrast: 1.35 })),   // FOH walls: warm grey-taupe clay plaster (owner's reference photo), soft matte (key name kept from the old green)
    wallPanel:    std(0x3a2416, 0.55, 0, W(T.panel, PANEL, { depth: 0.0035 })),
    barBase:      std(0x2c2018, 0.6, 0, W(T.panel, PANEL, { depth: 0.0035 })),                              // bar base: dark brown vertical boards under the concrete top
    barBaseRail:  std(0x261b14, 0.55, 0, O(T.wood, WOOD, { rot: [0, 1], depth: 0.00012, off: [0.57, 0.83], contrast: 0.9 })),   // its solid rails                             // FOH wainscot: vertical walnut boards, reveal every 8"
    wallBrick:    std(0x7a4a38, 0.9, 0, W(T.brick, BRICK, { depth: 0.004, macro: [0.06, 1.3] })),           // east wall: exposed running-bond brick
    wallBOH:      std(0xd8d4c8, 0.9, 0, W({ data: T.stipple.data }, 0.3, { depth: 0.00018, macro: [0.025, 1.1] })), // office / storage paint (roller stipple)
    wallExterior: std(0x2a2a2c, 0.9, 0, W({ data: T.stipple.data }, 0.45, { depth: 0.0004, macro: [0.06, 0.9] })),
    tileWall:     std(0xe9e6dc, 0.25, 0, W(T.subway, 24 * IN, { depth: 0.0009 }), { envMapIntensity: 1.3 }), // restroom walls: glossy 3x6 subway tile
    tileFloor:    std(0x2b2d2f, 0.5, 0, W(T.hex, HEX, { depth: 0.0007 })),                                  // restroom floor: 2" charcoal hex mosaic
    floorConcrete:std(0x77746e, 0.6, 0, W(T.concrete, 2.4, { depth: 0.0005, macro: [0.05, 0.8] })),         // BOH floor: sealed concrete
    floorCement:  std(0x5c5954, 0.42, 0, W(T.concrete, 3.2, { depth: 0.0004, macro: [0.09, 0.55] }), { envMapIntensity: 0.9 }),  // FOH floor: polished, sealed cement
    ceiling:      std(0x121213, 0.97, 0, W({ data: T.stipple.data }, 0.5, { depth: 0.0007, macro: [0.05, 2.0] })),          // FOH suspended ceiling: black acoustic tile
    ceilingBOH:   std(0xc9c7c0, 0.95, 0, W({ data: T.stipple.data }, 0.35, { depth: 0.0002 })),
    trim:         std(0x111111, 0.5),       // baseboards, door frames, mullions (satin black)
    // --- wood / stone (object-space projection: grain follows the piece)
    walnut:       std(0x5a3a22, 0.45, 0, O(T.wood, WOOD, { rot: [0, 1], depth: 0.00012, off: [0.13, 0.41] })),
    walnutDark:   std(0x2e1c10, 0.5, 0, O(T.wood, WOOD, { rot: [0, 1], depth: 0.00012, off: [0.57, 0.83], contrast: 0.9 })),
    oak:          std(0xa07a4e, 0.55, 0, O(T.wood, [1.5, 0.5], { rot: [0, 1], depth: 0.00012, off: [0.31, 0.19], contrast: 0.6 })),
    barTop:       std(0x5d5f5e, 0.36, 0, O(T.polished, 4.2, { depth: 0.00015, macro: [0.10, 0.9], jit: 0 }), { envMapIntensity: 1.0 }),   // bar + back-bar tops: polished, sealed cast cement
    cement:       std(0x7d7f7e, 0.62, 0, O(T.polished, 3.4, { depth: 0.0003, macro: [0.10, 1.0], jit: 0, off: [0.37, 0.61] })),             // cast cement bar front
    cementDark:   std(0x34322f, 0.85, 0, O(T.concrete, 2.2, { depth: 0.0006, jit: 0, off: [0.11, 0.29] })),                                   // recessed toe-kick / reveals
    tableDark:    std(0x241b15, 0.42, 0, O(T.wood, WOOD, { rot: [0, 1], depth: 0.00012, off: [0.23, 0.67], contrast: 0.8 }), { envMapIntensity: 0.9 }),   // cocktail table tops: dark espresso-stained wood (owner)
    marble:       std(0xe8e4dc, 0.2, 0, O(T.marble, 0.9, {}), { envMapIntensity: 1.2 }),      // white marble cafe tables
    terrazzo:     std(0xb9b2a4, 0.35, 0, O(T.terrazzo, 0.5, {})),
    // --- metal
    brass:        std(0xb8893c, 0.28, 1.0, O({ data: T.brushed.data }, 0.5, { rot: [0, 1], depth: 0.00001, macro: [0.06, 9] }), { envMapIntensity: 1.5 }),
    brassDark:    std(0x7a5a26, 0.4, 1.0, O({ data: T.brushed.data }, 0.5, { rot: [0, 1], depth: 0.00001, macro: [0.07, 9], off: [0.4, 0.3] }), { envMapIntensity: 1.4 }),
    blackMetal:   std(0x151515, 0.45, 0.8, null, { envMapIntensity: 1.2 }),
    steel:        std(0xb9bcc0, 0.3, 1.0, O({ data: T.brushed.data }, 0.6, { rot: [0, 1], depth: 0.00001, off: [0.2, 0.7] }), { envMapIntensity: 1.4 }),  // stainless (sinks, ice maker, kegs, panic bars)
    chrome:       std(0xe6e8ea, 0.08, 1.0, null, { envMapIntensity: 1.6 }),
    // --- soft goods
    leatherGreen: std(0x1f4a36, 0.42, 0, O({ data: T.leather.data }, 0.2, { depth: 0.00022, macro: [0.06, 7] })),      // banquette
    leatherCognac:std(0x8a4b22, 0.42, 0, O({ data: T.leather.data }, 0.2, { depth: 0.00022, macro: [0.07, 7], off: [0.3, 0.6] })), // bar stools, chair seats
    velvetBlue:   new WsPhysicalMaterial({ color: 0x1d2f4f, roughness: 0.95, metalness: 0, sheen: 0.55, sheenColor: 0x3f61b0, sheenRoughness: 0.5 },
                    O({ data: T.stipple.data }, 0.09, { depth: 0.00012, macro: [0.10, 5] })),                         // lounge sofa + loveseat
    fabricMustard:std(0xa87a1f, 0.95, 0, O(T.weave, 0.128, { depth: 0.0003, macro: [0.06, 5] })),                     // armchair, cushions
    fabricCharcoal:std(0x2b2b2e, 0.95, 0, O(T.weave, 0.128, { depth: 0.0003, macro: [0.06, 5], off: [0.5, 0.25] })),
    rug:          std(0x46624a, 1.0, 0, O(T.weave, 0.32, { depth: 0.0012, macro: [0.14, 2.2], contrast: 1.3, jit: 0 })),
    // --- glass / ceramics / misc
    glass:        new THREE.MeshPhysicalMaterial({ color: 0x0b1110, roughness: 0.03, metalness: 0, transmission: 0, transparent: true, opacity: 0.12, depthWrite: false,
                    envMapIntensity: 2.6, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    glassTint:    new THREE.MeshPhysicalMaterial({ color: 0x141f20, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false,
                    envMapIntensity: 2.6, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    mirror:       std(0x7f888a, 0.045, 1.0, null, { envMapIntensity: 1.7 }),
    bottleGreen:  std(0x1c4a2a, 0.08, 0, null, { transparent: true, opacity: 0.88, envMapIntensity: 2.2, emissive: 0x1c4a2a, emissiveIntensity: 0.10 }),
    bottleAmber:  std(0x8a4a12, 0.08, 0, null, { transparent: true, opacity: 0.88, envMapIntensity: 2.2, emissive: 0x8a4a12, emissiveIntensity: 0.12 }),
    bottleClear:  std(0xdfe9ee, 0.05, 0, null, { transparent: true, opacity: 0.42, envMapIntensity: 2.6 }),
    bottleBlue:   std(0x24507a, 0.08, 0, null, { transparent: true, opacity: 0.85, envMapIntensity: 2.2, emissive: 0x24507a, emissiveIntensity: 0.10 }),
    porcelain:    std(0xf2f1ec, 0.15, 0, null, { envMapIntensity: 1.4 }),
    rubber:       std(0x0c0c0c, 0.95),
    plastic:      std(0x1d1d1f, 0.5),
    paper:        std(0xf3efe4, 0.9),
    cardboard:    std(0x9a7448, 0.9, 0, O({ data: T.stipple.data }, 0.25, { depth: 0.0002, macro: [0.08, 6] })),
    leaf:         std(0x2f5a2c, 0.7, 0, O({}, 1, { macro: [0.22, 23] }), { side: THREE.DoubleSide }),
    terracotta:   std(0xa85a3a, 0.85, 0, O({ data: T.stipple.data }, 0.2, { depth: 0.0003, macro: [0.08, 11] })),
    red:          std(0xb3201a, 0.5),       // fire extinguishers
    doorWood:     std(0x3a2618, 0.5, 0, O(T.wood, WOOD, { rot: [0, 1], depth: 0.00012, off: [0.77, 0.07], jit: 0 })),
    doorMetal:    std(0x34383c, 0.5, 0.6, O({ data: T.brushed.data }, 0.6, { rot: [0, 1], depth: 0.00001, jit: 0 })),
    // --- outside
    sidewalk:     std(0x55565a, 0.9, 0, W(T.sidewalk, 1.524, { depth: 0.0012, macro: [0.11, 0.43] })),
    asphalt:      std(0x161618, 0.95, 0, W(T.asphalt, 1.2, { depth: 0.0012, macro: [0.10, 0.5] })),
    facade:       std(0x26221f, 0.9, 0, W(T.brick, BRICK, { depth: 0.004, contrast: 0.22 })),       // painted brick
    // --- clay (grey-model mode override) — deliberately plain, no maps
    clay:         new THREE.MeshStandardMaterial({ color: 0xcfcac2, roughness: 0.9, metalness: 0 }),
  };
  /** glowing material (bulbs, neon, LED strips, screens, exit signs). Bloom picks these up. */
  M.glow = (color = 0xffc880, intensity = 2) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });
  M.neonPink = M.glow(0xff3d7f, 3.2); M.neonWarm = M.glow(0xffb45a, 3); M.ledWarm = M.glow(0xffc27a, 1.6);
  M.exitGreen = M.glow(0x2bff6a, 2); M.screen = M.glow(0x8fb8ff, 0.9); M.bulb = M.glow(0xffd9a0, 4);
  for (const [k, v] of Object.entries(M)) if (v && v.isMaterial) v.name = k;
  let count = 0; for (const s of Object.values(T)) { if (s.map) count++; if (s.data) count++; }
  Object.defineProperty(M, 'stats', { enumerable: false, value: { ms: +genMs.toFixed(1), fieldsMs: +(tField - t0).toFixed(1), textures: count, times } });
  Object.defineProperty(M, 'textures', { enumerable: false, value: T });
  return M;
}
