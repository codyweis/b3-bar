// Product layer: the "plan grows into the bar" intro, HUD, minimap, mood / clay / audit / plan-view toggles,
// and the 1:64 model on the bar top that you can dive into (which loops back to the intro).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAN_SEGS, PLAN_TEXTS } from './planlines.js';

const PAPER = [-16, -8, 29, 66];          // plan sheet extents in feet (covers the whole drawing)
const MINI = 1 / 64, MINI_AT = [6.28, 20.35];
const ease = t => t * t * (3 - 2 * t);
const clamp01 = t => Math.min(1, Math.max(0, t));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const backOut = t => { const c = 1.4; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

export function startApp(ctx) {
  const { L, C, scene, camera, renderer } = ctx;
  const ui = document.getElementById('ui');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const P = ctx.params, FT = C.FT;
  const player = ctx.player || null;
  const lighting = ctx.modules.lighting && ctx.modules.lighting.mod;
  const MOODS = (lighting && lighting.MOODS) || [];

  // ------------------------------------------------------------ plan sheet (full size + the one on the bar)
  const paperTex = makePlanTexture(renderer);
  const paperMat = new THREE.MeshBasicMaterial({ map: paperTex, toneMapped: false });
  const [px0, py0, px1, py1] = PAPER;
  const paper = new THREE.Mesh(new THREE.PlaneGeometry((px1 - px0) * FT, (py1 - py0) * FT), paperMat);
  paper.rotation.x = -Math.PI / 2; paper.position.copy(C.P((px0 + px1) / 2, (py0 + py1) / 2, -0.35));
  paper.userData.noClay = true; paper.visible = false; scene.add(paper);

  const mini = new THREE.Group(); mini.name = 'miniModel';
  {
    const sheet = new THREE.Mesh(paper.geometry, new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.9 }));
    sheet.rotation.x = -Math.PI / 2; sheet.position.copy(C.P((px0 + px1) / 2, (py0 + py1) / 2, 0)); sheet.receiveShadow = true;
    const geos = [];
    for (const o of L.allObstacles()) {
      const h = Math.min(o.h, 9) * FT; let g;
      if (o.rect) { const [x0, y0, x1, y1] = o.rect; g = new THREE.BoxGeometry((x1 - x0) * FT, h, (y1 - y0) * FT); g.translate((x0 + x1) / 2 * FT, h / 2, -(y0 + y1) / 2 * FT); }
      else { const [x, y, r] = o.circle; g = new THREE.CylinderGeometry(r * FT, r * FT, h, 16); g.translate(x * FT, h / 2, -y * FT); }
      geos.push(g);
    }
    const blocks = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.85 }));
    blocks.castShadow = true; blocks.receiveShadow = true;
    const inner = new THREE.Group(); inner.add(sheet, blocks); inner.scale.setScalar(MINI);
    // keep the model aligned with the real building: plan origin of the mini sits so the room centre lands on MINI_AT
    inner.position.set(-L.ROOM.w / 2 * FT * MINI, 0, L.ROOM.d / 2 * FT * MINI);
    mini.add(inner); mini.position.copy(C.P(MINI_AT[0], MINI_AT[1], L.BAR.front.topH + 0.012));
    mini.traverse(o => { o.userData.noClay = true; });
    scene.add(mini);
  }

  // ------------------------------------------------------------ units (for the build animation)
  const units = [];
  for (const name of ['shell', 'bar', 'seating', 'boh', 'lighting', 'decor']) {
    const m = ctx.modules[name]; if (!m) continue;
    for (const u of m.group.children) {
      const box = new THREE.Box3().setFromObject(u); const c = box.getCenter(new THREE.Vector3());
      const yPlan = -c.z / FT, xPlan = c.x / FT;
      const sz = box.getSize(new THREE.Vector3());
      const outside = xPlan < -1 || xPlan > L.ROOM.w + 1 || yPlan < -1 || yPlan > L.ROOM.d + 1 || sz.x / FT > L.ROOM.w + 6 || sz.z / FT > L.ROOM.d + 6;
      const flat = !outside && (u.userData.stage === 'shell') && sz.y / FT < 0.7 && !u.userData.hideFromAbove;
      units.push({ u, stage: u.userData.stage || 'furniture', anim: u.userData.anim || 'rise', y: yPlan, outside, flat,
        ceiling: !!u.userData.hideFromAbove, pos: u.position.clone(), scl: u.scale.clone(), t0: 0, dur: 0.8, clayT: 0, clay: false });
    }
  }
  const yn = y => clamp01(y / L.ROOM.d);
  const STAGE_T = { shell: [1.2, 2.6], fixture: [4.0, 2.2], furniture: [5.0, 2.4], decor: [6.8, 1.6], light: [7.8, 1.0] };
  for (const n of units) {
    const [a, span] = STAGE_T[n.stage] || STAGE_T.furniture;
    n.t0 = n.outside ? 9.3 + 0.7 * yn(n.y) : n.flat ? 8.7 + 0.5 * yn(n.y) : a + span * yn(n.y);
    n.dur = n.flat ? 0.25 : n.stage === 'shell' ? 0.9 : 0.6; n.clayT = n.outside ? 0 : 9.0 + 1.5 * yn(n.y);
  }
  function setClayUnit(n, on) {
    if (n.clay === on) return; n.clay = on;
    n.u.traverse(o => {
      if (!o.isMesh || o.userData.noClay || Array.isArray(o.material)) return; const m = o.material;
      if (on) { if (!o.userData.mat0 && !m.transparent && !(m.emissiveIntensity > 0.5 && m.color && m.color.getHex() === 0)) { o.userData.mat0 = m; o.material = ctx.M.clay; } }
      else if (o.userData.mat0) { o.material = o.userData.mat0; o.userData.mat0 = null; }
    });
  }
  function poseUnit(n, k) {              // k: 0 hidden .. 1 built
    if (n.ceiling) k = k > 0 ? 1 : 0;
    if (k <= 0) { n.u.visible = false; return; }
    n.u.visible = !(n.ceiling && ctx.state.above);
    const e = k >= 1 ? 1 : backOut(k);
    if (n.anim === 'rise') n.u.scale.set(n.scl.x, n.scl.y * Math.max(e, 0.001), n.scl.z);
    else { const s = Math.max(e, 0.001); n.u.scale.set(n.scl.x * s, n.scl.y * s, n.scl.z * s);
      n.u.position.y = n.pos.y + (n.anim === 'drop' ? (1 - clamp01(k)) * 1.2 : 0); }
    if (k >= 1) { n.u.scale.copy(n.scl); n.u.position.copy(n.pos); }
  }
  const builtAll = () => units.forEach(n => { poseUnit(n, 1); setClayUnit(n, false); });

  // ------------------------------------------------------------ camera rig for intro / plan view
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);
  const v = { p: new THREE.Vector3(), t: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), up: new THREE.Vector3() };
  const CEN = [L.ROOM.w / 2, L.ROOM.d / 2];
  // `inset` = pixels on the right covered by a panel (the audit report): the plan is framed in what is left
  function topHeight(inset = 0) {        // camera height (ft) that frames the whole plan, long axis across the screen
    const tanV = Math.tan(camera.fov * Math.PI / 360), wide = camera.aspect >= 1, a = camera.aspect * (1 - inset / innerWidth);
    const along = L.ROOM.d + 9, across = L.ROOM.w + 9;
    return wide ? Math.max(along / 2 / (tanV * a), across / 2 / tanV) : Math.max(across / 2 / (tanV * a), along / 2 / tanV);
  }
  const wideScreen = () => camera.aspect >= 1;
  function camTop(out, tgt, up, h, inset = 0) {
    if (!wideScreen()) inset = 0; if (h === undefined) h = topHeight(inset);
    const shift = inset / innerWidth * h * Math.tan(camera.fov * Math.PI / 360) * camera.aspect;   // ft toward north = plan slides left
    out.copy(C.P(CEN[0], CEN[1] + shift, h)); tgt.copy(C.P(CEN[0], CEN[1] + shift, 0)); wideScreen() ? up.set(-1, 0, 0) : up.set(0, 0, -1);
  }
  function applyCam(p, t, up) { camera.position.copy(p); camera.up.copy(up).normalize(); camera.lookAt(t); }
  const ENTRY = L.VIEWS.entry, entryYaw = Math.atan2(ENTRY[4] - ENTRY[1], ENTRY[3] - ENTRY[0]) * 180 / Math.PI;

  // ------------------------------------------------------------ HUD
  ui.innerHTML = `
    <header class="title"><div class="mark">B3</div><div class="sub"><b>Built from the floor plan</b><span>17'-8" × 58'-7" · ${Math.round(L.BAR.y1 - L.BAR.y0)}' bar · ${L.allSeats().length} seats</span></div></header>
    <section class="start" id="start">
      <p class="lede">Your architect's drawing, turned into a bar you can walk through.</p>
      <div class="row"><button id="go" class="primary">Build it from the plan</button><button id="skip">Skip to the front door</button></div>
      <p class="fine">Best on a desktop with a mouse and keyboard.</p>
    </section>
    <nav class="tools" id="tools" hidden>
      <button data-k="m" id="bMood"><kbd>M</kbd><span>Mood</span></button>
      <button data-k="c" id="bClay"><kbd>C</kbd><span>Clay model</span></button>
      <button data-k="v" id="bAudit"><kbd>V</kbd><span>Clearance audit</span></button>
      <button data-k="t" id="bTop"><kbd>T</kbd><span>Plan view</span></button>
      <button data-k="r" id="bReplay"><kbd>R</kbd><span>Rebuild</span></button>
    </nav>
    <aside class="keys" id="keys" hidden></aside>
    <aside class="report" id="report" hidden></aside>
    <canvas class="map" id="map" width="132" height="400" hidden></canvas>
    <div class="hint" id="hint" hidden>Click to look around</div>
    <div class="dive" id="dive" hidden><kbd>R</kbd>Dive into the model on the bar</div>
    <button class="skipintro" id="skipIntro" hidden>Skip</button>
    <div class="flash" id="flash"></div>`;
  const $ = id => document.getElementById(id);
  const elStart = $('start'), elTools = $('tools'), elKeys = $('keys'), elReport = $('report'), elMap = $('map'), elHint = $('hint'), elFlash = $('flash'), elSkip = $('skipIntro');
  const keyRows = [...((player && player.keys) || [['W A S D', 'Walk'], ['Mouse', 'Look']]), ['1 – 9', 'Jump to a spot']];
  elKeys.innerHTML = keyRows.map(([k, l]) => `<div><kbd>${k}</kbd><span>${l}</span></div>`).join('');
  if (ctx.audit) elReport.innerHTML = `<h2>Clearance audit</h2>${ctx.audit.reportHTML()}`;
  else $('bAudit').hidden = true;
  if (!MOODS.length) $('bMood').hidden = true;

  // ------------------------------------------------------------ state machine
  let mode = 'title', introT = 0, moodIx = 0, topOn = false, topK = 0, diveK = 0;
  const saved = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  const SPOTS = ['entry', 'bar', 'bartender', 'banquette', 'lounge', 'back', 'corridor', 'office', 'ada'];
  const setMoodIx = i => { if (!MOODS.length) return; moodIx = (i + MOODS.length) % MOODS.length; ctx.setMood(MOODS[moodIx].id); $('bMood').querySelector('span').textContent = MOODS[moodIx].label; };
  const moodId = id => { const i = MOODS.findIndex(m => m.id === id); if (i >= 0) setMoodIx(i); };
  const flash = () => { elFlash.classList.remove('on'); void elFlash.offsetWidth; elFlash.classList.add('on'); };

  function enterTitle() {
    mode = 'title'; if (player) player.enabled = false;
    ctx.state.clay = false; $('bClay').classList.remove('on'); $('bTop').classList.remove('on'); topOn = false; topK = 0;
    if (ctx.audit) { ctx.audit.setVisible(false); ctx.state.audit = false; $('bAudit').classList.remove('on'); }
    units.forEach(n => { poseUnit(n, 0); setClayUnit(n, true); });
    paper.visible = true; mini.visible = false; renderer.clippingPlanes = [clip]; clip.constant = 4.2 * FT;
    moodId('house'); scene.background = new THREE.Color(0x15120f); scene.fog = null;
    camTop(v.p, v.t, v.up); applyCam(v.p, v.t, v.up);
    elStart.hidden = false; elTools.hidden = elKeys.hidden = elMap.hidden = elHint.hidden = elReport.hidden = true; elSkip.hidden = true;
    ui.classList.add('intro');
  }
  function startIntro() { mode = 'intro'; introT = 0; elStart.hidden = true; elSkip.hidden = false; }
  function enterWalk() {
    mode = 'walk'; builtAll(); paper.visible = false; mini.visible = true; renderer.clippingPlanes = []; camera.up.set(0, 1, 0);
    moodId('evening'); ctx.doors.set('entry', 0);
    if (player) { player.teleport(ENTRY[0], ENTRY[1], entryYaw); player.enabled = true; }
    else { camera.position.copy(C.P(ENTRY[0], ENTRY[1], ENTRY[2])); camera.lookAt(C.P(ENTRY[3], ENTRY[4], ENTRY[5])); }
    elStart.hidden = true; elSkip.hidden = true; elTools.hidden = false; elKeys.hidden = false; elMap.hidden = false; ui.classList.remove('intro');
    elHint.hidden = !!(player && player.locked);
  }

  function stepIntro(dt) {
    introT += dt; const t = introT;
    for (const n of units) { poseUnit(n, (t - n.t0) / n.dur); if (t >= n.clayT) setClayUnit(n, false); }
    if (t >= 9.6 && ctx.state.mood !== 'evening') moodId('evening');
    if (t < 9.6) { scene.background.setHex(0x15120f); renderer.toneMappingExposure = 0.42; ctx.bloom.strength = 0.04; scene.environmentIntensity = 0.5; }
    paper.position.y = (t < 8.7 ? -0.02 : -0.6) * FT;
    if (t > 9.6 && ui.classList.contains('intro')) ui.classList.remove('intro');
    // camera: plan view -> tilted dollhouse from the east -> down to the street -> in through the front door
    const H = topHeight(); camTop(v.a, v.t, v.up, H);
    const kA = ease(seg(t, 1.2, 8.2)), el = 60 * Math.PI / 180, D = H * 1.02;
    v.b.copy(C.P(CEN[0] + Math.cos(el) * D, CEN[1], 1.5 + Math.sin(el) * D));
    if (!wideScreen()) v.b.copy(C.P(CEN[0], CEN[1] - Math.cos(el) * D, 1.5 + Math.sin(el) * D));
    v.p.lerpVectors(v.a, v.b, kA); v.up.lerp(v.c.set(0, 1, 0), kA);
    const kB = ease(seg(t, 10.4, 13.0)), kC = ease(seg(t, 13.0, 15.2));
    if (kB > 0) {                         // quadratic bezier swing round the south-east corner
      v.a.copy(v.b); v.c.copy(C.P(30, -24, 20)); v.b.copy(C.P(ENTRY[0], -17, 5.6));
      const u = 1 - kB; v.p.set(0, 0, 0).addScaledVector(v.a, u * u).addScaledVector(v.c, 2 * u * kB).addScaledVector(v.b, kB * kB);
      v.t.lerp(v.c.copy(C.P(ENTRY[0] + 1.5, 8, 4.8)), kB); v.up.set(0, 1, 0);
    }
    if (kC > 0) { v.p.lerp(v.c.copy(C.P(ENTRY[0], ENTRY[1], ENTRY[2])), kC); v.t.lerp(v.c.copy(C.P(ENTRY[3], ENTRY[4], ENTRY[5])), kC); }
    applyCam(v.p, v.t, v.up);
    clip.constant = (4.2 + 16 * ease(seg(t, 10.2, 11.8))) * FT;
    if (t > 12.4) ctx.doors.set('entry', 1);
    if (t >= 15.3) { enterWalk(); setTimeout(() => ctx.doors.set('entry', 0), 1400); }
  }

  // plan (top) view toggle while walking
  function toggleTop() {
    if (mode !== 'walk' && mode !== 'top') return;
    if (mode === 'walk') { saved.p.copy(camera.position); saved.q.copy(camera.quaternion); mode = 'top'; topOn = true; if (player) player.enabled = false; elHint.hidden = true; elMap.hidden = true; document.exitPointerLock && document.exitPointerLock(); }
    else topOn = false;
    $('bTop').classList.toggle('on', topOn);
  }
  const qTop = new THREE.Quaternion(), dummy = new THREE.PerspectiveCamera();
  function stepTop(dt) {
    topK = clamp01(topK + (topOn ? dt : -dt) * 1.4); const k = ease(topK);
    camTop(v.p, v.t, v.up, undefined, ctx.state.audit && innerWidth > 900 ? 380 : 0); dummy.position.copy(v.p); dummy.up.copy(v.up); dummy.lookAt(v.t); qTop.copy(dummy.quaternion);
    camera.position.lerpVectors(saved.p, v.p, k); camera.quaternion.slerpQuaternions(saved.q, qTop, k);
    if (!topOn && topK === 0) { mode = 'walk'; camera.up.set(0, 1, 0); if (player) player.enabled = true; elMap.hidden = false; elHint.hidden = !!(player && player.locked); }
  }

  // dive into the model on the bar -> loops back to the plan
  function nearMini() {
    if (mode !== 'walk' || !player) return false; const p = player.pose();
    return Math.hypot(p.x - MINI_AT[0], p.y - MINI_AT[1]) < 4.2 && !ctx.state.clay;
  }
  function startDive() { saved.p.copy(camera.position); saved.q.copy(camera.quaternion); mode = 'dive'; diveK = 0; if (player) player.enabled = false; document.exitPointerLock && document.exitPointerLock(); }
  function stepDive(dt) {
    diveK = clamp01(diveK + dt / 2.2); const k = ease(diveK), h = topHeight() * MINI;
    v.t.copy(mini.position); v.p.copy(mini.position); v.p.y += h * FT; wideScreen() ? v.up.set(-1, 0, 0) : v.up.set(0, 0, -1);
    dummy.position.copy(v.p); dummy.up.copy(v.up); dummy.lookAt(v.t);
    camera.position.lerpVectors(saved.p, v.p, k); camera.quaternion.slerpQuaternions(saved.q, dummy.quaternion, k);
    if (diveK > 0.86 && !elFlash.classList.contains('on')) flash();
    if (diveK >= 1) { enterTitle(); startIntro(); }
  }

  // ------------------------------------------------------------ input
  function act(k) {
    if (mode === 'title' || mode === 'intro' || mode === 'dive') return;
    if (k === 't') return toggleTop();
    if (k === 'v' && ctx.audit) { ctx.state.audit = !ctx.state.audit; ctx.audit.setVisible(ctx.state.audit); elReport.hidden = !ctx.state.audit; $('bAudit').classList.toggle('on', ctx.state.audit); return; }
    if (k === 'm') return setMoodIx(moodIx + 1);
    if (k === 'c') { ctx.setClay(!ctx.state.clay); $('bClay').classList.toggle('on', ctx.state.clay); return; }
    if (mode !== 'walk') return;
    if (k === 'r') { if (nearMini()) startDive(); else { flash(); enterTitle(); startIntro(); } return; }
    if (k >= '1' && k <= '9' && player) { const s = L.VIEWS[SPOTS[+k - 1]]; if (s) { flash(); player.teleport(s[0], s[1], Math.atan2(s[4] - s[1], s[3] - s[0]) * 180 / Math.PI); } }
  }
  addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; act(e.key.toLowerCase()); });
  elTools.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { act(b.dataset.k); b.blur(); } });
  $('go').addEventListener('click', () => { reduceMotion ? enterWalk() : startIntro(); });
  $('skip').addEventListener('click', () => enterWalk());
  elSkip.addEventListener('click', () => enterWalk());
  if (player) player.onLockChange = locked => { if (mode === 'walk') elHint.hidden = locked; };

  // ------------------------------------------------------------ minimap
  const mapBg = makeMapBackground(elMap.width, elMap.height), mctx = elMap.getContext('2d');
  const MS = (elMap.height - 16) / (L.ROOM.d + 2), MX = x => 8 + (x + 1.2) * MS, MY = y => elMap.height - 8 - (y + 1) * MS;
  function drawMap() {
    mctx.clearRect(0, 0, elMap.width, elMap.height); mctx.drawImage(mapBg, 0, 0);
    if (!player) return; const p = player.pose(), a = p.yaw * Math.PI / 180;
    mctx.save(); mctx.translate(MX(p.x), MY(p.y)); mctx.rotate(-a);
    mctx.fillStyle = 'rgba(255,79,139,.22)'; mctx.beginPath(); mctx.moveTo(0, 0); mctx.arc(0, 0, 26, -0.55, 0.55); mctx.closePath(); mctx.fill();
    mctx.fillStyle = '#ff4f8b'; mctx.beginPath(); mctx.arc(0, 0, 3.4, 0, 7); mctx.fill(); mctx.restore();
  }
  function makeMapBackground(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    const s = (h - 16) / (L.ROOM.d + 2), X = x => 8 + (x + 1.2) * s, Y = y => h - 8 - (y + 1) * s;
    g.fillStyle = 'rgba(12,11,10,.78)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(217,170,85,.20)';
    for (const o of L.allObstacles()) { if (o.kind === 'wall') continue; if (o.rect) g.fillRect(X(o.rect[0]), Y(o.rect[3]), (o.rect[2] - o.rect[0]) * s, (o.rect[3] - o.rect[1]) * s); else { g.beginPath(); g.arc(X(o.circle[0]), Y(o.circle[1]), o.circle[2] * s, 0, 7); g.fill(); } }
    g.fillStyle = '#e9e2d2';
    for (const o of L.allObstacles()) if (o.kind === 'wall') g.fillRect(X(o.rect[0]), Y(o.rect[3]), Math.max(1.2, (o.rect[2] - o.rect[0]) * s), Math.max(1.2, (o.rect[3] - o.rect[1]) * s));
    return c;
  }

  // ------------------------------------------------------------ per-frame
  const elDive = $('dive');
  ctx.onUpdate(dt => {
    if (mode === 'title' || mode === 'frozen') scene.background.setHex(0x15120f);
    if (mode === 'intro') stepIntro(dt);
    else if (mode === 'top') stepTop(dt);
    else if (mode === 'dive') stepDive(dt);
    else if (mode === 'walk') drawMap();
    const near = mode === 'walk' && nearMini();
    if (elDive.hidden === near) elDive.hidden = !near;
  });

  // ------------------------------------------------------------ boot (params are for automated screenshots)
  enterTitle();
  if (P.has('introT')) { startIntro(); stepIntro(+P.get('introT')); mode = 'frozen'; elSkip.hidden = true; }
  else if (P.has('walk')) { enterWalk(); if (P.get('spot')) act(P.get('spot')); if (P.has('v')) act('v'); if (P.has('t')) { act('t'); topK = 0.999; } }
  ctx.app = { enterWalk, enterTitle, startIntro, act, get mode() { return mode; } };
}

// ---------------------------------------------------------------- the architect's sheet as a texture
function makePlanTexture(renderer) {
  const S = 30, [x0, y0, x1, y1] = PAPER, w = (x1 - x0) * S, h = (y1 - y0) * S;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const X = x => (x - x0) * S, Y = y => (y1 - y) * S;
  g.fillStyle = '#efe9da'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(60,90,120,.07)'; g.lineWidth = 1;                       // faint 1' grid
  for (let x = Math.ceil(x0); x < x1; x++) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
  for (let y = Math.ceil(y0); y < y1; y++) { g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(w, Y(y)); g.stroke(); }
  g.lineCap = 'round'; g.strokeStyle = '#1c1b19';
  for (const pass of [0, 1]) {
    g.lineWidth = pass ? 3.2 : 1.5; g.beginPath();
    for (const s of PLAN_SEGS) if (s[4] === pass) { g.moveTo(X(s[0]), Y(s[1])); g.lineTo(X(s[2]), Y(s[3])); }
    g.stroke();
  }
  g.fillStyle = '#1c1b19'; g.textBaseline = 'alphabetic';
  for (const t of PLAN_TEXTS) { g.font = `${t.s === 'B3' || t.s === 'B2' ? 'bold ' : ''}${Math.max(9, t.h * S)}px "Century Gothic", Futura, Arial, sans-serif`; if (t.rot && t.rot[1] > 0.5) { g.save(); g.translate(X(t.x), Y(t.y)); g.rotate(-Math.PI / 2); g.fillText(t.s, 0, 0); g.restore(); } else g.fillText(t.s, X(t.x), Y(t.y)); }
  g.strokeStyle = '#1c1b19'; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return tex;
}
