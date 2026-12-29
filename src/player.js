// First-person player: look, walk, collide, open doors, sit.
// Everything is kept in PLAN FEET (x east, y north, yaw CCW from east); the camera is written in world metres
// with the same mapping as core.P():  plan (x, y, z) -> world (x*FT, z*FT, -y*FT).
//
//   const player = createPlayer(ctx, camera, canvas)
//   player.update(dt) · enabled · teleport(x, y, yawDeg) · pose() · locked · onLockChange · requestLock() · keys
//   extras: look(yawDeg, pitchDeg) · sit(seatId) · stand() · dragLook · touch · dispose()

// ------------------------------------------------------------------ tuning
export const HEAD_BOB = true;            // very subtle vertical bob while walking
export const RADIUS = 0.7;               // body radius vs walls, bars, equipment, doors (ft)
// Chairs, stools, tables, sofas and the bench are below the eye and a person turns sideways to pass them, so they
// collide with a slimmer body (0.4 ft). With the full 0.7 ft the 11"-15" gaps between bar stools, the 16" gaps
// between banquette tables and the 11.5" gap between sofa and coffee table cannot be entered: you could not walk
// up to the bar, slide in to the bench or step in front of the sofa (tools/player_test.html prints the numbers).
// Set to 1 for a strict 0.7 ft circle against everything.
export const FURNITURE_SQUEEZE = 0.4 / 0.7;
const SQUEEZE_KIND = { stool: 1, chair: 1, table: 1, sofa: 1, bench: 1 };
const DOOR_R = 0.1;                      // door leaf = capsule of this radius
const MAX_STEP = 0.2;                    // collision sub-step (ft); < every obstacle's thickness + body radius
const EYE = 5.4, SIT_EYE = 2.35;         // standing eye height; seated eye = seat.seatH + SIT_EYE
const WALK = 4.5, RUN = 8.0;             // ft/s
const ACCEL = 11, DECEL = 14;            // 1/s exponential smoothing rates
const BOB_AMP = 0.03, BOB_RATE = 2.5;    // ft, rad per ft walked
const SENS = 0.0022, DRAG_SENS = 0.0042, TOUCH_SENS = 0.0052;   // rad per px
const PITCH_MAX = 85 * Math.PI / 180;
const BOUNDS = [-25, -45, 43, 68];       // outer box the player is kept in
const DOOR_REACH = 5, DOOR_COS = Math.cos(50 * Math.PI / 180);
const SEAT_REACH = 4, SEAT_COS = Math.cos(65 * Math.PI / 180);
const SEAT_YAW_LIMIT = 110 * Math.PI / 180;
const SIT_TIME = 0.6, STAND_TIME = 0.45;
const STICK_PX = 56;
const FACE_YAW = { E: 0, N: Math.PI / 2, W: Math.PI, S: -Math.PI / 2 };
const KEYS = [['W A S D', 'Walk'], ['Mouse', 'Look'], ['Shift', 'Hurry'], ['E', 'Open / close doors'], ['F', 'Sit / stand']];
const PI = Math.PI, TAU = Math.PI * 2, R2D = 180 / Math.PI, D2R = Math.PI / 180;
const WALKING = 0, SIT_GLIDE = 1, SEATED = 2, STAND_GLIDE = 3;

// ------------------------------------------------------------------ pure collision (plan feet, no allocations)
const padFor = (o, radius) => (o.soft || SQUEEZE_KIND[o.kind]) ? radius * FURNITURE_SQUEEZE : radius;

function pushRect(pos, r, x0, y0, x1, y1) {
  const px = pos.x, py = pos.y;
  const cx = px < x0 ? x0 : px > x1 ? x1 : px, cy = py < y0 ? y0 : py > y1 ? y1 : py;
  const ex = px - cx, ey = py - cy, d2 = ex * ex + ey * ey;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) {                                  // centre outside the rect: push straight away from it
    const d = Math.sqrt(d2), k = (r - d) / d;
    pos.x += ex * k; pos.y += ey * k; return r - d > 1e-7;
  }
  const l = px - x0, rt = x1 - px, b = py - y0, t = y1 - py;   // centre inside: leave through the nearest face
  if (l <= rt && l <= b && l <= t) pos.x = x0 - r; else if (rt <= b && rt <= t) pos.x = x1 + r;
  else if (b <= t) pos.y = y0 - r; else pos.y = y1 + r;
  return true;
}
function pushCircle(pos, r, cx, cy) {
  const ex = pos.x - cx, ey = pos.y - cy, d2 = ex * ex + ey * ey;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) { const d = Math.sqrt(d2), k = (r - d) / d; pos.x += ex * k; pos.y += ey * k; return r - d > 1e-7; }
  pos.x = cx + r; return true;
}
function pushSeg(pos, r, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((pos.x - ax) * vx + (pos.y - ay) * vy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + vx * t, cy = ay + vy * t, ex = pos.x - cx, ey = pos.y - cy, d2 = ex * ex + ey * ey;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) { const d = Math.sqrt(d2), k = (r - d) / d; pos.x += ex * k; pos.y += ey * k; return r - d > 1e-7; }
  const l = Math.sqrt(l2) || 1; pos.x += -vy / l * r; pos.y += vx / l * r; return true;   // exactly on the leaf
}
function resolve(pos, radius, obstacles, doorSegs) {      // returns true once nothing overlaps any more
  for (let it = 0; it < 12; it++) {
    let moved = false;
    if (doorSegs) for (let i = 0; i < doorSegs.length; i++) {
      const s = doorSegs[i]; if (pushSeg(pos, radius + DOOR_R, s[0][0], s[0][1], s[1][0], s[1][1])) moved = true;
    }
    for (let i = 0; i < obstacles.length; i++) {     // statics last: a moving door may never leave us inside a wall
      const o = obstacles[i], r = padFor(o, radius);
      if (o.rect ? pushRect(pos, r, o.rect[0], o.rect[1], o.rect[2], o.rect[3])
                 : pushCircle(pos, r + o.circle[2], o.circle[0], o.circle[1])) moved = true;
    }
    if (!moved) return true;
  }
  return false;
}

/** Move a circle by (dx, dy) feet in sub-steps, sliding along obstacles ({rect}|{circle}) and door leaves
 *  ([[x,y],[x,y]] capsules). `pos` {x, y} is mutated and returned. Also ejects it if it starts inside something. */
export function moveWithCollision(pos, dx, dy, radius, obstacles, doorSegs) {
  const dist = Math.sqrt(dx * dx + dy * dy), step = Math.min(MAX_STEP, radius * 0.3);
  const n = dist > step ? Math.ceil(dist / step) : 1, sx = dx / n, sy = dy / n;
  for (let i = 0; i < n; i++) {
    const ox = pos.x, oy = pos.y;
    pos.x += sx; pos.y += sy;
    if (!resolve(pos, radius, obstacles, doorSegs) && penetration(pos.x, pos.y, radius, obstacles, doorSegs) > 1e-3
      && penetration(ox, oy, radius, obstacles, doorSegs) <= 1e-3) { pos.x = ox; pos.y = oy; break; }   // wedged in a gap too narrow: stay put
  }
  return pos;
}

/** Deepest overlap (ft) of a body of `radius` at (x, y); <= 0 means it stands clear of everything. */
export function penetration(x, y, radius, obstacles, doorSegs) {
  let worst = -Infinity;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i], r = padFor(o, radius); let d;
    if (o.rect) {
      const x0 = o.rect[0], y0 = o.rect[1], x1 = o.rect[2], y1 = o.rect[3];
      const cx = x < x0 ? x0 : x > x1 ? x1 : x, cy = y < y0 ? y0 : y > y1 ? y1 : y;
      d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      if (d === 0) d = -Math.min(x - x0, x1 - x, y - y0, y1 - y);
    } else d = Math.sqrt((x - o.circle[0]) * (x - o.circle[0]) + (y - o.circle[1]) * (y - o.circle[1])) - o.circle[2];
    if (r - d > worst) worst = r - d;
  }
  if (doorSegs) for (let i = 0; i < doorSegs.length; i++) {
    const s = doorSegs[i], ax = s[0][0], ay = s[0][1], vx = s[1][0] - ax, vy = s[1][1] - ay, l2 = vx * vx + vy * vy;
    let t = l2 > 0 ? ((x - ax) * vx + (y - ay) * vy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.sqrt((x - ax - vx * t) * (x - ax - vx * t) + (y - ay - vy * t) * (y - ay - vy * t));
    if (radius + DOOR_R - d > worst) worst = radius + DOOR_R - d;
  }
  return worst;
}

function segHitsRect(ax, ay, bx, by, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  if (Math.abs(dx) < 1e-9) { if (ax <= x0 || ax >= x1) return false; }
  else { let a = (x0 - ax) / dx, b = (x1 - ax) / dx; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 >= t1) return false; }
  if (Math.abs(dy) < 1e-9) { if (ay <= y0 || ay >= y1) return false; }
  else { let a = (y0 - ay) / dy, b = (y1 - ay) / dy; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 >= t1) return false; }
  return true;
}
const wrapPi = a => { a %= TAU; return a > PI ? a - TAU : a < -PI ? a + TAU : a; };
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ------------------------------------------------------------------ the player
export function createPlayer(ctx, camera, canvas) {
  const { L, C } = ctx, FT = C.FT, doors = ctx.doors;
  const obstacles = L.allObstacles();                              // computed once
  const sightBlockers = obstacles.filter(o => o.kind === 'wall' || o.kind === 'bar');
  const walls = obstacles.filter(o => o.kind === 'wall');
  const seats = L.allSeats();
  const doorList = doors ? doors.list : [];
  // A leaf is solid only while it is at rest. While it swings it is passable (otherwise a door that opens toward
  // the player would shove them round to its far side); if it comes to rest on the player they are pushed clear.
  const GHOST = [[1e6, 1e6], [1e6, 1e6]];
  const doorSegs = doorList.map(() => GHOST);
  const doorState = doorList.map(() => NaN);
  const doorway = doorList.map(d => [d.def.hinge[0] + d.def.closed[0] * d.def.width / 2, d.def.hinge[1] + d.def.closed[1] * d.def.width / 2]);
  const promptEl = typeof document !== 'undefined' ? document.getElementById('prompt') : null;

  const pos = { x: 0, y: 0 };                                      // feet on the floor (walking)
  const cam = { x: 0, y: 0, eye: EYE };                            // where the eye actually is (differs while gliding)
  const glide = { t: 0, dur: 1, x0: 0, y0: 0, e0: 0, x1: 0, y1: 0, e1: 0, yaw0: 0, dyaw: 0, pitch0: 0 };
  const preSit = { x: 0, y: 0 }, spot = { x: 0, y: 0 };
  const poseOut = { x: 0, y: 0, yaw: 0, sitting: false };
  const down = { KeyW: false, KeyS: false, KeyA: false, KeyD: false, ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };
  let yaw = PI / 2, pitch = 0, vx = 0, vy = 0, bobPhase = 0, bobAmt = 0, run = false;
  let mode = WALKING, seat = null, seatYaw = 0;
  let enabled = true, locked = false, onLockChange = null, lockRefusals = 0, lockPending = false;
  let dragging = false, dragDist = 0, lastMX = 0, lastMY = 0;
  let touch = false, lastTouch = -1e9, stickId = null, stickOX = 0, stickOY = 0, stickX = 0, stickY = 0, lookId = null, lookX = 0, lookY = 0;
  let stickBase = null, stickKnob = null;
  let promptKey = 0, curDoor = null, curSeat = null;

  // initial pose from wherever the app left the camera (orientation preserved)
  camera.rotation.reorder('YXZ');
  {
    const p = camera.position, dir = camera.getWorldDirection(p.clone());
    if (p.y / FT < L.CEIL && isFinite(p.x + p.z)) { pos.x = p.x / FT; pos.y = -p.z / FT; yaw = Math.atan2(-dir.z, dir.x); pitch = Math.asin(Math.max(-1, Math.min(1, dir.y))); }
    else { const v = L.VIEWS.entry; pos.x = v[0]; pos.y = v[1]; yaw = Math.atan2(v[4] - v[1], v[3] - v[0]); pitch = 0; }
    pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch));
    settle(); cam.x = pos.x; cam.y = pos.y; cam.eye = EYE;
  }

  // ---------------------------------------------------------------- helpers
  function refreshDoors() {
    for (let i = 0; i < doorList.length; i++) {
      const d = doorList[i], st = d.open === d.target ? d.open : -1;
      if (st !== doorState[i]) { doorState[i] = st; doorSegs[i] = st < 0 ? GHOST : doors.leaf(d); }   // allocates once per swing
    }
  }
  function clampBounds() {
    if (pos.x < BOUNDS[0] + RADIUS) pos.x = BOUNDS[0] + RADIUS; else if (pos.x > BOUNDS[2] - RADIUS) pos.x = BOUNDS[2] - RADIUS;
    if (pos.y < BOUNDS[1] + RADIUS) pos.y = BOUNDS[1] + RADIUS; else if (pos.y > BOUNDS[3] - RADIUS) pos.y = BOUNDS[3] - RADIUS;
  }
  function settle() { refreshDoors(); moveWithCollision(pos, 0, 0, RADIUS, obstacles, doorSegs); clampBounds(); }
  function blocked(ax, ay, bx, by, list) {
    for (let i = 0; i < list.length; i++) { const r = list[i].rect; if (r && segHitsRect(ax, ay, bx, by, r[0], r[1], r[2], r[3])) return true; }
    return false;
  }
  function applyCamera() {
    camera.position.set(cam.x * FT, (cam.eye + (HEAD_BOB ? Math.sin(bobPhase) * BOB_AMP * bobAmt : 0)) * FT, -cam.y * FT);   // == C.P(x, y, eye)
    camera.rotation.set(pitch, yaw - PI / 2, 0, 'YXZ');
  }
  function clampLook() {
    pitch = pitch > PITCH_MAX ? PITCH_MAX : pitch < -PITCH_MAX ? -PITCH_MAX : pitch;
    if (mode === SEATED) { const rel = wrapPi(yaw - seatYaw); yaw = seatYaw + (rel > SEAT_YAW_LIMIT ? SEAT_YAW_LIMIT : rel < -SEAT_YAW_LIMIT ? -SEAT_YAW_LIMIT : rel); }
    yaw = wrapPi(yaw);
  }
  function turn(dxPx, dyPx, sens) {
    if (!enabled || mode === SIT_GLIDE) return;
    yaw -= dxPx * sens; pitch -= dyPx * sens; clampLook();
  }
  function clearKeys() { for (const k in down) down[k] = false; run = false; stickX = stickY = 0; }

  // ---------------------------------------------------------------- what is in reach
  function inView(px, py, reach, cosLimit, freeDist) {              // returns distance, or -1
    const dx = px - pos.x, dy = py - pos.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > reach) return -1;
    if (d > freeDist && (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / d < cosLimit) return -1;
    if (blocked(pos.x, pos.y, px, py, walls)) return -1;
    return d;
  }
  function findDoor() {
    let best = null, bestD = 1e9;
    for (let i = 0; i < doorList.length; i++) {
      const o = doorList[i], e = o.open * o.open * (3 - 2 * o.open), a = o.a0 + (o.a1 - o.a0) * e, hw = o.def.width / 2;   // same as Doors.leaf()
      let d = inView(o.def.hinge[0] + Math.cos(a) * hw, o.def.hinge[1] + Math.sin(a) * hw, DOOR_REACH, DOOR_COS, 1.5);
      if (d >= 0 && d < bestD) { bestD = d; best = doorList[i]; }
      d = inView(doorway[i][0], doorway[i][1], DOOR_REACH, DOOR_COS, 1.5);
      if (d >= 0 && d < bestD) { bestD = d; best = doorList[i]; }
    }
    return best;
  }
  function findSeat() {
    let best = null, bestD = 1e9;
    for (let i = 0; i < seats.length; i++) {
      const d = inView(seats[i].x, seats[i].y, SEAT_REACH, SEAT_COS, 1.2);
      if (d >= 0 && d < bestD) { bestD = d; best = seats[i]; }
    }
    return best;
  }

  // ---------------------------------------------------------------- sitting
  function startGlide(x1, y1, e1, dur) {
    glide.t = 0; glide.dur = dur; glide.x0 = cam.x; glide.y0 = cam.y; glide.e0 = cam.eye; glide.x1 = x1; glide.y1 = y1; glide.e1 = e1;
    glide.yaw0 = yaw; glide.dyaw = 0; glide.pitch0 = pitch;
  }
  function sitOn(s) {
    if (!s) return false;
    if (mode === WALKING) { preSit.x = pos.x; preSit.y = pos.y; }
    seat = s; seatYaw = FACE_YAW[s.facing] ?? 0; vx = vy = 0; bobAmt = 0;
    const far = Math.hypot(s.x - cam.x, s.y - cam.y) > 8;           // asked for from across the room: no fly-through
    startGlide(s.x, s.y, s.seatH + SIT_EYE, far ? 1e-3 : SIT_TIME);
    glide.dyaw = wrapPi(seatYaw - yaw); mode = SIT_GLIDE; return true;
  }
  /** nearest collision-free standing spot around the seat, searching outward; ties go to where the player came from */
  function findStandSpot(s) {
    refreshDoors();
    let px = preSit.x, py = preSit.y;
    if (Math.hypot(px - s.x, py - s.y) > 6) { px = s.x - Math.cos(seatYaw) * 1.6; py = s.y - Math.sin(seatYaw) * 1.6; }   // else: behind the seat
    for (let r = 0.6; r <= 9; r += 0.15) {
      let bestScore = 1e9;
      for (let k = 0; k < 36; k++) {
        const a = k * TAU / 36, x = s.x + Math.cos(a) * r, y = s.y + Math.sin(a) * r;
        if (x < 0 || y < 0 || x > L.ROOM.w || y > L.ROOM.d) continue;                 // seats are indoors: stay indoors
        if (penetration(x, y, RADIUS, obstacles, doorSegs) > -0.03) continue;
        if (blocked(s.x, s.y, x, y, sightBlockers)) continue;                           // not through a wall or over the bar
        const score = (x - px) * (x - px) + (y - py) * (y - py);
        if (score < bestScore) { bestScore = score; spot.x = x; spot.y = y; }
      }
      if (bestScore < 1e9) return spot;
    }
    spot.x = preSit.x; spot.y = preSit.y; return spot;
  }
  function standUp() {
    if (mode !== SEATED && mode !== SIT_GLIDE) return false;
    const p = findStandSpot(seat);
    startGlide(p.x, p.y, EYE, STAND_TIME); mode = STAND_GLIDE; return true;
  }
  function stepGlide(dt) {
    glide.t += dt;
    const k = glide.t >= glide.dur ? 1 : glide.t / glide.dur, e = k * k * (3 - 2 * k);
    cam.x = glide.x0 + (glide.x1 - glide.x0) * e; cam.y = glide.y0 + (glide.y1 - glide.y0) * e; cam.eye = glide.e0 + (glide.e1 - glide.e0) * e;
    if (mode === SIT_GLIDE) { yaw = wrapPi(glide.yaw0 + glide.dyaw * e); pitch = glide.pitch0 * (1 - e); }
    if (k < 1) return;
    if (mode === SIT_GLIDE) mode = SEATED;
    else { pos.x = glide.x1; pos.y = glide.y1; settle(); cam.x = pos.x; cam.y = pos.y; cam.eye = EYE; mode = WALKING; seat = null; vx = vy = 0; }
  }

  // ---------------------------------------------------------------- walking
  function stepWalk(dt) {
    let ix = (down.KeyD || down.ArrowRight ? 1 : 0) - (down.KeyA || down.ArrowLeft ? 1 : 0) + stickX;
    let iy = (down.KeyW || down.ArrowUp ? 1 : 0) - (down.KeyS || down.ArrowDown ? 1 : 0) + stickY;
    const il = Math.sqrt(ix * ix + iy * iy); if (il > 1) { ix /= il; iy /= il; }
    const sp = run ? RUN : WALK, c = Math.cos(yaw), s = Math.sin(yaw);
    const tx = (c * iy + s * ix) * sp, ty = (s * iy - c * ix) * sp;       // forward = (cos, sin), right = (sin, -cos)
    const k = 1 - Math.exp(-(il > 0.01 ? ACCEL : DECEL) * dt);
    vx += (tx - vx) * k; vy += (ty - vy) * k;
    if (il <= 0.01 && vx * vx + vy * vy < 1e-4) vx = vy = 0;
    const ox = pos.x, oy = pos.y;
    moveWithCollision(pos, vx * dt, vy * dt, RADIUS, obstacles, doorSegs);   // also ejects us if a door closed on us
    clampBounds();
    const moved = Math.sqrt((pos.x - ox) * (pos.x - ox) + (pos.y - oy) * (pos.y - oy));
    if (dt > 1e-6 && moved < Math.sqrt(vx * vx + vy * vy) * dt) { vx = (pos.x - ox) / dt; vy = (pos.y - oy) / dt; }   // lose the speed a wall took away
    const want = dt > 0 ? Math.min(1, moved / dt / WALK) : 0;
    bobAmt += (want - bobAmt) * (1 - Math.exp(-8 * dt)); bobPhase += moved * BOB_RATE; if (bobPhase > TAU) bobPhase -= TAU;
    cam.x = pos.x; cam.y = pos.y; cam.eye = EYE;
  }

  // ---------------------------------------------------------------- prompt
  function setPrompt(key) {
    if (key === promptKey || !promptEl) { promptKey = key; return; }
    promptKey = key;
    if (!key) { promptEl.hidden = true; return; }
    let h = '';
    if (key === -1) h = '<span data-act="sit"><kbd>F</kbd>Stand up</span>';
    else {
      if (curDoor) h += `<span data-act="door"><kbd>E</kbd>${curDoor.target > 0.5 ? 'Close' : 'Open'} ${esc(curDoor.def.label)}</span>`;
      if (curSeat) h += `<span data-act="sit"${curDoor ? ' style="margin-left:1.1em"' : ''}><kbd>F</kbd>Sit</span>`;
    }
    promptEl.innerHTML = h; promptEl.hidden = false;
  }
  function updatePrompt() {
    if (mode === SEATED || mode === SIT_GLIDE) { curDoor = curSeat = null; setPrompt(-1); return; }
    if (mode !== WALKING) { curDoor = curSeat = null; setPrompt(0); return; }
    curDoor = findDoor(); curSeat = findSeat();
    setPrompt(curDoor || curSeat ? (curDoor ? (doorList.indexOf(curDoor) + 1) * 4 + (curDoor.target > 0.5 ? 2 : 0) : 0) + (curSeat ? 1 : 0) : 0);
  }

  // ---------------------------------------------------------------- actions
  function actDoor() {                                              // never while seated: the door may be out of sight
    if (!enabled || mode !== WALKING) return false;
    refreshDoors(); const d = findDoor(); if (!d) return false;
    doors.toggle(d.def.id); return true;
  }
  function actSit() {
    if (!enabled) return false;
    if (mode === SEATED || mode === SIT_GLIDE) return standUp();
    if (mode === WALKING) return sitOn(findSeat());
    return false;
  }
  const actPrimary = () => actDoor() || (mode === WALKING && actSit());

  // ---------------------------------------------------------------- input: keyboard
  const typing = e => { const t = e.target; return !!(t && t.tagName && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)); };
  function onKeyDown(e) {
    if (!enabled || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    const c = e.code;
    if (c in down) {
      down[c] = true; run = e.shiftKey; e.preventDefault();
      if (!e.repeat && (mode === SEATED || mode === SIT_GLIDE)) standUp();
    } else if (c === 'ShiftLeft' || c === 'ShiftRight') run = true;
    else if (c === 'KeyE') { e.preventDefault(); if (!e.repeat) actDoor(); }
    else if (c === 'KeyF') { e.preventDefault(); if (!e.repeat) actSit(); }
  }
  function onKeyUp(e) {
    const c = e.code;
    if (c in down) { down[c] = false; run = e.shiftKey; }
    else if (c === 'ShiftLeft' || c === 'ShiftRight') run = false;
  }

  // ---------------------------------------------------------------- input: mouse / pointer lock (drag-look fallback)
  const fromTouch = () => performance.now() - lastTouch < 800;
  function setLocked(v) {
    if (v === locked) return;
    locked = v; lockPending = false; if (v) { lockRefusals = 0; dragging = false; }
    if (onLockChange) try { onLockChange(v); } catch (err) { console.error(err); }
  }
  function lockRefused() {                                          // a refusal arrives as a rejection AND an event: count it once
    if (!lockPending) return; lockPending = false; lockRefusals++;
    if (promptEl) promptEl.style.pointerEvents = 'auto';            // no lock: let the prompt be clicked
  }
  function requestLock() {
    if (locked) return Promise.resolve(true);
    lockPending = true;
    try {
      if (!canvas.requestPointerLock) { lockRefused(); return Promise.resolve(false); }
      const r = canvas.requestPointerLock();
      if (r && typeof r.then === 'function') return r.then(() => true, () => { lockRefused(); return false; });
      return Promise.resolve(true);                                 // legacy: outcome arrives as pointerlockchange / pointerlockerror
    } catch (err) { lockRefused(); return Promise.resolve(false); }
  }
  const onLockEvent = () => setLocked(document.pointerLockElement === canvas);
  const onLockError = () => { if (!locked) lockRefused(); };
  function onMouseDown(e) {
    if (!enabled || e.button !== 0 || fromTouch()) return;
    if (locked) { actPrimary(); return; }
    dragging = true; dragDist = 0; lastMX = e.clientX; lastMY = e.clientY;
  }
  function onMouseMove(e) {
    if (locked) {
      const mx = e.movementX || 0, my = e.movementY || 0;
      if (Math.abs(mx) > 500 || Math.abs(my) > 500) return;         // browsers occasionally report a bogus jump
      turn(mx, my, SENS);
    } else if (dragging) {
      const mx = e.clientX - lastMX, my = e.clientY - lastMY; lastMX = e.clientX; lastMY = e.clientY;
      dragDist += Math.abs(mx) + Math.abs(my); turn(mx, my, DRAG_SENS);
    }
  }
  const onMouseUp = () => { dragging = false; };
  function onClick() {
    if (!enabled || locked || fromTouch() || dragDist > 5) return;
    if (lockRefusals >= 2) actPrimary();                            // lock is clearly unavailable here: click = interact
    requestLock();
  }
  const onBlur = () => { clearKeys(); dragging = false; };

  // ---------------------------------------------------------------- input: touch (left half = stick, right half = look)
  function touchOn() {
    if (touch) return; touch = true;
    canvas.style.touchAction = 'none'; if (promptEl) promptEl.style.pointerEvents = 'auto';
  }
  function stickShow(on) {
    if (on && !stickBase) {
      stickBase = document.createElement('div'); stickKnob = document.createElement('div');
      stickBase.style.cssText = `position:fixed;width:${STICK_PX * 2}px;height:${STICK_PX * 2}px;margin:-${STICK_PX}px 0 0 -${STICK_PX}px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.06);pointer-events:none;z-index:5`;
      stickKnob.style.cssText = 'position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(233,194,122,.55);will-change:transform';
      stickBase.appendChild(stickKnob); document.body.appendChild(stickBase);
    }
    if (stickBase) stickBase.style.display = on ? 'block' : 'none';
  }
  function onTouchStart(e) {
    lastTouch = performance.now(); touchOn();
    if (!enabled) return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.clientX < innerWidth / 2 && stickId === null) {
        stickId = t.identifier; stickOX = t.clientX; stickOY = t.clientY; stickX = stickY = 0;
        stickShow(true); stickBase.style.left = stickOX + 'px'; stickBase.style.top = stickOY + 'px'; stickKnob.style.transform = 'translate(0px,0px)';
      } else if (lookId === null) { lookId = t.identifier; lookX = t.clientX; lookY = t.clientY; }
    }
  }
  function onTouchMove(e) {
    lastTouch = performance.now();
    if (!enabled) return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickId) {
        let dx = (t.clientX - stickOX) / STICK_PX, dy = (t.clientY - stickOY) / STICK_PX; const l = Math.sqrt(dx * dx + dy * dy);
        if (l > 1) { dx /= l; dy /= l; }
        stickX = dx; stickY = -dy;
        stickKnob.style.transform = `translate(${(dx * STICK_PX).toFixed(1)}px,${(dy * STICK_PX).toFixed(1)}px)`;
      } else if (t.identifier === lookId) { turn(t.clientX - lookX, t.clientY - lookY, TOUCH_SENS); lookX = t.clientX; lookY = t.clientY; }
    }
  }
  function onTouchEnd(e) {
    lastTouch = performance.now();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickId) { stickId = null; stickX = stickY = 0; stickShow(false); }
      else if (t.identifier === lookId) lookId = null;
    }
  }
  function onPromptClick(e) {
    if (!enabled) return;
    const chip = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (chip && chip.dataset.act === 'sit') actSit(); else if (chip && chip.dataset.act === 'door') actDoor(); else if (mode === SEATED) actSit(); else actPrimary();
    e.preventDefault(); e.stopPropagation();
  }

  const opt = { passive: false };
  addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp); addEventListener('blur', onBlur);
  addEventListener('mouseup', onMouseUp);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onLockEvent); document.addEventListener('pointerlockerror', onLockError);
  canvas.addEventListener('mousedown', onMouseDown); canvas.addEventListener('click', onClick);
  canvas.addEventListener('touchstart', onTouchStart, opt); canvas.addEventListener('touchmove', onTouchMove, opt);
  canvas.addEventListener('touchend', onTouchEnd, opt); canvas.addEventListener('touchcancel', onTouchEnd, opt);
  if (promptEl) promptEl.addEventListener('click', onPromptClick);
  if (typeof window !== 'undefined' && ('ontouchstart' in window)) touchOn();

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    if (!enabled) return;
    refreshDoors();
    if (mode === WALKING) stepWalk(dt);
    else if (mode === SEATED) { bobAmt = 0; if (stickX * stickX + stickY * stickY > 0.3) standUp(); }
    else stepGlide(dt);
    applyCamera();
    updatePrompt();
  }

  return {
    update,
    get enabled() { return enabled; },
    set enabled(v) {
      v = !!v; if (v === enabled) return; enabled = v;
      clearKeys(); dragging = false; stickId = lookId = null; stickShow(false);
      if (!v) { curDoor = curSeat = null; setPrompt(0); }
    },
    teleport(xFt, yFt, yawDeg) {
      mode = WALKING; seat = null; vx = vy = 0; bobAmt = 0; pos.x = xFt; pos.y = yFt;
      if (yawDeg !== undefined) yaw = wrapPi(yawDeg * D2R);
      pitch = 0; settle(); cam.x = pos.x; cam.y = pos.y; cam.eye = EYE; applyCamera();
    },
    pose() {
      poseOut.x = cam.x; poseOut.y = cam.y; const d = yaw * R2D; poseOut.yaw = d < 0 ? d + 360 : d;
      poseOut.sitting = mode === SEATED || mode === SIT_GLIDE; return poseOut;
    },
    get locked() { return locked; },
    get onLockChange() { return onLockChange; },
    set onLockChange(fn) { onLockChange = typeof fn === 'function' ? fn : null; },
    requestLock,
    keys: KEYS,
    // ---- extras
    /** set the view direction (degrees; yaw 0 = east, 90 = north) */
    look(yawDeg, pitchDeg = 0) { if (mode === SIT_GLIDE) return; yaw = yawDeg * D2R; pitch = pitchDeg * D2R; clampLook(); if (enabled) applyCamera(); },
    /** sit on a seat by layout id (e.g. 'stool3') / stand up again */
    sit(id) { const s = seats.find(o => o.id === id); if (!s || mode === STAND_GLIDE) return false; return sitOn(s); },
    stand: standUp,
    get dragLook() { return !locked && lockRefusals > 0; },         // pointer lock was refused / is unavailable: hold the button and drag
    get touch() { return touch; },
    radius: RADIUS, eye: EYE,
    dispose() {
      removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp); removeEventListener('blur', onBlur);
      removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockEvent); document.removeEventListener('pointerlockerror', onLockError);
      canvas.removeEventListener('mousedown', onMouseDown); canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('touchstart', onTouchStart, opt); canvas.removeEventListener('touchmove', onTouchMove, opt);
      canvas.removeEventListener('touchend', onTouchEnd, opt); canvas.removeEventListener('touchcancel', onTouchEnd, opt);
      if (promptEl) { promptEl.removeEventListener('click', onPromptClick); promptEl.hidden = true; }
      if (stickBase) stickBase.remove();
    },
  };
}
