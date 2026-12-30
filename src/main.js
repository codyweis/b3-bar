// App shell: renderer, module loading, doors, moods, clay mode, dev/screenshot params.
// URL params (dev only):  ?dev=1  &view=<name in layout VIEWS>  &cam=x,y,z,lx,ly,lz (feet)  &only=shell,bar
//                         &mood=<id>  &clay=1  &audit=1  &devlight=1  &fov=70  &doors=open  &walk=1
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as L from './layout.js';
import * as C from './core.js';
import { createMaterials } from './materials.js';

const q = new URLSearchParams(location.search);
const DEV = q.has('dev');
const devlog = document.getElementById('devlog');
const log = (...a) => { devlog.textContent += a.join(' ') + '\n'; if (DEV) devlog.hidden = false; };
const fail = (where, e) => { devlog.classList.add('err'); devlog.hidden = false; devlog.textContent += `ERROR [${where}] ${e && (e.stack || e.message || e)}\n`; console.error(where, e); };
addEventListener('error', e => fail('window', e.error || e.message));
addEventListener('unhandledrejection', e => fail('promise', e.reason));

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07080c);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.18;

const camera = new THREE.PerspectiveCamera(+q.get('fov') || 68, 1, 0.05, 400);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const M = createMaterials();
const doors = new C.Doors();
const updates = [];
const ctx = { THREE, L, C, M, scene, camera, renderer, composer, doors, bloom, dev: DEV, log, params: q,
  onUpdate: fn => updates.push(fn), modules: {}, state: { mood: null, clay: false, audit: false } };
window.__bar = ctx;

function setView(v) {
  const [x, y, z, lx, ly, lz] = v;
  camera.position.copy(C.P(x, y, z)); camera.lookAt(C.P(lx, ly, lz));
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- clay (grey model) mode
ctx.setClay = on => {
  ctx.state.clay = on;
  scene.traverse(o => {
    if (!o.isMesh || o.userData.noClay) return;
    const m = o.material; if (Array.isArray(m)) return;
    if (on) { if (!o.userData.mat0 && !(m.emissiveIntensity > 0.5 && m.color.getHex() === 0) && !m.transparent) { o.userData.mat0 = m; o.material = M.clay; } }
    else if (o.userData.mat0) { o.material = o.userData.mat0; o.userData.mat0 = null; }
  });
};

// ---------------------------------------------------------------- build
const WORLD = ['shell', 'bar', 'seating', 'boh', 'lighting', 'decor'];
const only = q.get('only') ? q.get('only').split(',') : null;
async function load(name) {
  try { return await import(`./${name}.js`); }
  catch (e) { if (/Failed to fetch|import/.test(String(e)) && !/SyntaxError/.test(String(e.name))) { log(`(module ${name} not present)`); return null; } fail('import ' + name, e); return null; }
}
async function start() {
  for (const name of WORLD) {
    if (only && !only.includes(name)) continue;
    const mod = await load(name); if (!mod) continue;
    try {
      const t0 = performance.now();
      const g = mod.build(ctx); g.name = name; scene.add(g); ctx.modules[name] = { mod, group: g };
      let meshes = 0; g.traverse(o => { if (o.isMesh) meshes++; });
      log(`${name}: ${g.children.length} units, ${meshes} meshes, ${(performance.now() - t0).toFixed(0)}ms`);
    } catch (e) { fail('build ' + name, e); }
  }
  const lighting = ctx.modules.lighting && ctx.modules.lighting.mod;
  if (!lighting || q.has('devlight')) {            // neutral light so geometry is visible before lighting lands
    scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(6, 12, 4); scene.add(d);
    scene.environmentIntensity = 0.6; bloom.strength = 0.12; scene.background = new THREE.Color(0x30343a);
  }
  ctx.setMood = id => { if (lighting && lighting.setMood) { lighting.setMood(id, ctx); ctx.state.mood = id; } };
  if (lighting && lighting.MOODS) ctx.setMood(q.get('mood') || lighting.MOODS[0].id);
  if (q.get('doors') === 'open') doors.list.forEach(d => doors.set(d.def.id, 1, true));
  if (q.has('clay')) ctx.setClay(true);

  if (q.has('audit') || !DEV) {
    const a = await load('audit');
    if (a) try { ctx.audit = a.buildAudit(ctx); scene.add(ctx.audit.group); ctx.audit.setVisible(q.has('audit')); ctx.state.audit = q.has('audit'); } catch (e) { fail('audit', e); }
  }

  // camera / controls
  const view = q.get('cam') ? q.get('cam').split(',').map(Number) : L.VIEWS[q.get('view') || 'entry'];
  setView(view);
  let controls = null, player = null;
  const staticCam = DEV && (q.has('view') || q.has('cam')) && !q.has('walk');
  if (!staticCam) {
    const p = await load('player');
    if (p) try { player = p.createPlayer(ctx, camera, canvas); ctx.player = player; } catch (e) { fail('player', e); }
    if (!player) { controls = new OrbitControls(camera, canvas); controls.target.copy(C.P(view[3], view[4], view[5])); }
  }
  if (!DEV) { const app = await load('app'); if (app) try { app.startApp(ctx); } catch (e) { fail('app', e); } }

  renderer.info.reset(); composer.render();
  log(`draw calls ${renderer.info.render.calls}, tris ${renderer.info.render.triangles}, lights ${countLights()}`);
  // shadows only re-render when something that casts them moves (doors, the build animation, a mood change)
  renderer.shadowMap.autoUpdate = false; let shadowFrames = 8; ctx.dirtyShadows = (n = 3) => { shadowFrames = Math.max(shadowFrames, n); };
  const setMood0 = ctx.setMood; ctx.setMood = id => { setMood0(id); ctx.dirtyShadows(100); };
  // adaptive quality: if frames are slow, drop the pixel ratio first, then shadow resolution updates
  let slow = 0, quality = 2, lastMode = ''; const baseDpr = Math.min(devicePixelRatio, 2);
  const applyQuality = () => { renderer.setPixelRatio(quality === 2 ? baseDpr : quality === 1 ? Math.min(baseDpr, 1.25) : 1); resize(); log('quality ' + quality); };
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05), t = clock.elapsedTime;
    // sustained 20-35 fps -> step quality down (a throttled background tab ticks at ~1 fps and is ignored)
    if (raw > 0.028 && raw < 0.2) { if (++slow > 45 && quality > 0) { quality--; slow = 0; applyQuality(); } } else if (raw < 0.02) slow = Math.max(0, slow - 1);
    doors.update(dt);
    const m = ctx.app ? ctx.app.mode : ''; if (m !== lastMode) { lastMode = m; shadowFrames = 6; }
    if (m === 'intro' || m === 'dive' || doors.list.some(d => d.open !== d.target)) shadowFrames = 3;
    if (shadowFrames > 0) { shadowFrames--; renderer.shadowMap.needsUpdate = true; }
    const above = camera.position.y > L.CEIL * C.FT - 0.05;
    if (above !== ctx.state.above) { ctx.state.above = above; scene.traverse(o => { if (o.userData.hideFromAbove) o.visible = !above; }); }
    for (const fn of updates) fn(dt, t);
    if (player) player.update(dt); if (controls && !ctx.app) controls.update();
    renderer.info.reset(); composer.render();
  });
}
function countLights() { let n = 0, s = 0; scene.traverse(o => { if (o.isLight) { n++; if (o.castShadow) s++; } }); return `${n} (${s} shadowed)`; }
start().catch(e => fail('start', e));
