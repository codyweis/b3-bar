// Shared helpers. Scene units are METERS; the layout is in FEET — always convert through these helpers.
// World axes: +X = east (plan +x), +Y = up, -Z = north (plan +y).  So plan (x, y, z_up) -> world (x, z_up, -y).
import * as THREE from 'three';
import * as L from './layout.js';

export const FT = 0.3048, IN = 0.0254;
export const ft = n => n * FT;

/** plan feet -> world Vector3 (meters) */
export function P(x, y, z = 0) { return new THREE.Vector3(x * FT, z * FT, -y * FT); }

const ROT = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
/** rotation.y that turns a piece whose FRONT is local +Z so that it faces the given compass direction */
export function faceRot(f) { return typeof f === 'number' ? f : ROT[f]; }
/** put an object at plan (x,y) feet, height z feet, front (+Z local) facing N/S/E/W */
export function place(obj, x, y, facing = 'S', z = 0) {
  obj.position.set(x * FT, z * FT, -y * FT); obj.rotation.y = faceRot(facing); return obj;
}

/** A "unit" = one independently animated thing (a chair, a wall run, a pendant). Top-level children of a module's
 *  group MUST be units, with their origin on the floor under them (or at the ceiling for anim 'drop').
 *  stage: 'shell' | 'fixture' | 'furniture' | 'decor' | 'light'.  anim: 'rise' (grow up from floor) | 'drop' | 'pop'. */
export function unit(name, stage = 'furniture', anim = 'rise') {
  const g = new THREE.Group(); g.name = name;
  g.userData.unit = true; g.userData.stage = stage; g.userData.anim = anim; return g;
}

/** Box sized in FEET in native three axes: w (X), h (Y), d (Z). cx/cz = center, y0 = bottom. Returns a Mesh. */
export function box(w, h, d, mat, cx = 0, y0 = 0, cz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w * FT, h * FT, d * FT), mat);
  m.position.set(cx * FT, (y0 + h / 2) * FT, cz * FT); return m;
}
/** Vertical cylinder in FEET: radius r, height h, center (cx,cz), bottom y0. */
export function cyl(r, h, mat, cx = 0, y0 = 0, cz = 0, seg = 24, rTop = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop * FT, r * FT, h * FT, seg), mat);
  m.position.set(cx * FT, (y0 + h / 2) * FT, cz * FT); return m;
}
/** World-space box from a plan rect [x0,y0,x1,y1] (feet) between heights z0..z1 (feet). */
export function rectBox(rect, z0, z1, mat) {
  const [x0, y0, x1, y1] = rect;
  const m = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * FT, (z1 - z0) * FT, (y1 - y0) * FT), mat);
  m.position.set((x0 + x1) / 2 * FT, (z0 + z1) / 2 * FT, -(y0 + y1) / 2 * FT); return m;
}
export const rectCenter = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
export const rectSize = r => [r[2] - r[0], r[3] - r[1]];

/** set cast/receive shadow on a whole subtree */
export function sh(obj, cast = true, receive = true) {
  obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } }); return obj;
}

/** deterministic random (so every rebuild looks the same) */
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ------------------------------------------------------------------ doors
const ang = d => Math.atan2(d[1], d[0]);          // plan CCW angle == rotation.y for a leaf built along local +X
export class Doors {
  constructor() {
    this.list = L.DOORS.map(def => ({ def, open: 0, target: 0, pivot: null, a0: ang(def.closed), a1: ang(def.open) }));
    for (const d of this.list) { let da = d.a1 - d.a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; d.a1 = d.a0 + da; }
    this.byId = Object.fromEntries(this.list.map(d => [d.def.id, d]));
  }
  /** Returns a Group positioned at the hinge. Build the leaf inside it extending along local +X for def.width feet
   *  (leaf thickness centered on local Z, bottom at y=0). The door system owns pivot.rotation.y from then on. */
  makePivot(id) {
    const d = this.byId[id]; const g = new THREE.Group(); g.name = 'door_' + id;
    g.position.copy(P(d.def.hinge[0], d.def.hinge[1])); g.rotation.y = d.a0; d.pivot = g; return g;
  }
  toggle(id) {
    const ids = id.startsWith('rear') ? ['rearL', 'rearR'] : [id];
    const t = this.byId[ids[0]].target > 0.5 ? 0 : 1; ids.forEach(i => this.byId[i].target = t); return t;
  }
  set(id, open, instant = false) { const d = this.byId[id]; d.target = open; if (instant) d.open = open; }
  update(dt) {
    for (const d of this.list) {
      if (d.open !== d.target) { const s = Math.sign(d.target - d.open) * dt * 1.6; d.open = Math.abs(d.target - d.open) < Math.abs(s) ? d.target : d.open + s; }
      if (d.pivot) { const e = d.open * d.open * (3 - 2 * d.open); d.pivot.rotation.y = d.a0 + (d.a1 - d.a0) * e; }
    }
  }
  /** current leaf as a plan segment [[x,y],[x,y]] in feet (for collision) */
  leaf(d) {
    const e = d.open * d.open * (3 - 2 * d.open), a = d.a0 + (d.a1 - d.a0) * e, h = d.def.hinge;
    return [h, [h[0] + Math.cos(a) * d.def.width, h[1] + Math.sin(a) * d.def.width]];
  }
}
