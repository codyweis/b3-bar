// SINGLE SOURCE OF TRUTH for the bar (unit B3).
// Every number here is in FEET, in PLAN coordinates:
//   origin = south-west INTERIOR corner, +x = east, +y = north (toward the back), z = up.
// Values come straight from the vector linework of "architecture design.pdf"
// (scale recovered from the drawing's own dimensions: 17'-8" wide, 20' bar, 8' office...).
// Anything tagged `est` is NOT on the plan and is an assumption (heights, finishes, BOH furniture).
//
// rect = [x0, y0, x1, y1]   (always x0<x1, y0<y1)
// facing = which way the FRONT of a piece points: 'N' | 'S' | 'E' | 'W'

export const CEIL = 10.0;        // owner: closed suspended ceiling at 10'-0", black tile in a black-painted grid
export const DOOR_H = 7.0;       // est: door head height
export const ROOM = { w: 17.667, d: 58.58 }; // interior clear: 17'-8" x 58'-7"

// ---------------------------------------------------------------- walls
// Solid wall footprints. `axis` = direction the wall runs. Openings are given as
// absolute plan coordinates along that axis: {from,to} plus sill/head heights.
export const WALLS = [
  { id: 'south', axis: 'x', rect: [-0.38, -0.6, 18.05, 0], exterior: true, openings: [
      { id: 'entry',  kind: 'door',   from: 3.0,   to: 6.0,   sill: 0,   head: DOOR_H },
      { id: 'entryT', kind: 'window', from: 3.0,   to: 6.0,   sill: DOOR_H + 0.25, head: 9.0 }, // est transom
      { id: 'winS1',  kind: 'window', from: 9.39,  to: 12.39, sill: 1.5, head: 9.0 },           // heights est
      { id: 'winS2',  kind: 'window', from: 12.56, to: 15.56, sill: 1.5, head: 9.0 } ] },
  { id: 'north', axis: 'x', rect: [-0.38, 58.58, 18.05, 59.18], exterior: true, openings: [
      { id: 'rear',  kind: 'door',   from: 7.94,  to: 12.94, sill: 0,   head: DOOR_H },
      { id: 'winN1', kind: 'window', from: 14.39, to: 17.40, sill: 3.5, head: 7.5 } ] },         // heights est
  { id: 'west', axis: 'y', rect: [-0.38, -0.6, 0, 59.18], exterior: true, openings: [] },
  { id: 'east', axis: 'y', rect: [17.667, -0.6, 18.05, 59.18], exterior: true, openings: [] },
  // interior partitions (full height, est)
  { id: 'officeS',   axis: 'x', rect: [0, 36.38, 6.0, 36.79], openings: [] },
  { id: 'officeN',   axis: 'x', rect: [0, 44.79, 6.0, 45.21], openings: [] },
  { id: 'adaN',      axis: 'x', rect: [0, 53.20, 6.41, 53.62], openings: [] },
  { id: 'corridorW', axis: 'y', rect: [6.0, 34.37, 6.41, 53.62], openings: [
      { id: 'office', kind: 'door', from: 41.3,  to: 44.3,  sill: 0, head: DOOR_H },
      { id: 'ada',    kind: 'door', from: 46.73, to: 49.73, sill: 0, head: DOOR_H } ] },
  { id: 'nib',       axis: 'x', rect: [6.41, 40.38, 8.41, 40.80], openings: [] },
  { id: 'wcE',       axis: 'y', rect: [5.06, 53.62, 5.43, 58.58], openings: [
      { id: 'wc', kind: 'door', from: 53.9, to: 56.9, sill: 0, head: DOOR_H } ] },
  { id: 'storS',     axis: 'x', rect: [12.75, 41.56, 17.667, 41.91], openings: [] },
  { id: 'storW',     axis: 'y', rect: [12.75, 41.91, 13.16, 53.58], openings: [
      { id: 'storage', kind: 'door', from: 42.1, to: 45.1, sill: 0, head: DOOR_H } ] },
  { id: 'storN',     axis: 'x', rect: [13.16, 53.16, 17.667, 53.58], openings: [] },
];

// ---------------------------------------------------------------- doors
// hinge = plan point of the hinge. closed = unit vector hinge->latch when shut.
// open = unit vector hinge->latch when swung 90deg open (as drawn on the plan).
export const DOORS = [
  { id: 'entry',   label: 'Front door',      hinge: [3.0, -0.3],    width: 3.0, closed: [1, 0],  open: [0, -1], style: 'glass',  thick: 0.15 },
  { id: 'rearL',   label: 'Rear exit',       hinge: [7.94, 58.88],  width: 2.5, closed: [1, 0],  open: [0, 1],  style: 'metal',  thick: 0.15, exit: true },
  { id: 'rearR',   label: 'Rear exit',       hinge: [12.94, 58.88], width: 2.5, closed: [-1, 0], open: [0, 1],  style: 'metal',  thick: 0.15, exit: true },
  { id: 'office',  label: 'Office',          hinge: [6.2, 44.3],    width: 3.0, closed: [0, -1], open: [-1, 0], style: 'wood',   thick: 0.15 },
  { id: 'ada',     label: 'Restroom (ADA)',  hinge: [6.2, 49.73],   width: 3.0, closed: [0, -1], open: [1, 0],  style: 'wood',   thick: 0.15 },
  { id: 'wc',      label: 'Restroom',        hinge: [5.25, 53.9],   width: 3.0, closed: [0, 1],  open: [1, 0],  style: 'wood',   thick: 0.15 },
  { id: 'storage', label: 'Storage',         hinge: [12.95, 42.1],  width: 3.0, closed: [0, 1],  open: [1, 0],  style: 'wood',   thick: 0.15 },
];

// ---------------------------------------------------------------- rooms (floor / ceiling finish zones)
export const ROOMS = [
  { id: 'main',     label: 'Seating',          rect: [0, 0, 17.667, 36.38],      finish: 'foh' },
  { id: 'nook',     label: 'Seating',          rect: [6.41, 36.38, 17.667, 41.56], finish: 'foh' },
  { id: 'corridor', label: 'Corridor',         rect: [6.41, 41.56, 12.75, 58.58], finish: 'foh' },
  { id: 'wcLobby',  label: 'Corridor',         rect: [5.43, 53.62, 6.41, 58.58],  finish: 'foh' },
  { id: 'office',   label: 'Office',           rect: [0, 36.79, 6.0, 44.79],      finish: 'boh' },
  { id: 'ada',      label: 'A.D.A. Unisex',    rect: [0, 45.21, 6.0, 53.20],      finish: 'wc' },
  { id: 'wc',       label: 'Unisex',           rect: [0, 53.62, 5.06, 58.58],     finish: 'wc' },
  { id: 'storage',  label: 'Storage',          rect: [13.16, 41.91, 17.667, 53.16], finish: 'boh' },
  { id: 'utility',  label: 'Water heater',     rect: [12.75, 53.58, 17.667, 58.58], finish: 'boh' },
];

// ---------------------------------------------------------------- the bar (west side)
export const BAR = {
  y0: 10.37, y1: 30.37,                    // 20' long
  back:  { rect: [0, 10.37, 2.0, 30.37], counterH: 3.0, shelfTop: 8.5 },   // 2' back bar on the west wall
  aisle: { rect: [2.0, 10.37, 5.0, 30.37] },                               // 3' bartender aisle, open both ends
  front: { rect: [5.0, 10.37, 7.0, 30.37], topH: 3.5, dieX: [5.0, 6.0],     // 2' front bar; die 5..6, top overhangs to 7
           railH: 0.6 },
  stools: [11.25, 13.82, 16.38, 19.04, 21.69, 24.35, 27.0, 29.33].map((y, i) => (
    { id: 'stool' + (i + 1), x: 8.13, y, facing: 'W', seatH: 2.5 })),      // 8 stools, seat 30"
};

// ---------------------------------------------------------------- banquette run (east wall)
export const BANQUETTE = {
  bench: { rect: [16.0, 16.27, 17.667, 41.56], seatH: 1.5, backH: 3.6, facing: 'W' }, // 25'-3" long
  tables: [[16.34, 20.34], [21.65, 25.66], [26.96, 30.96], [32.28, 36.28], [37.58, 41.56]]
    .map(([y0, y1], i) => ({ id: 'bq' + (i + 1), rect: [14.5, y0, 15.83, y1], h: 2.5 })), // 16" x 48" tables
  chairs: [17.26, 19.46, 22.58, 24.77, 27.89, 30.08, 33.2, 35.39, 38.5, 40.56]
    .map((y, i) => ({ id: 'bqc' + (i + 1), x: 13.40, y, facing: 'E', seatH: 1.5 })),
};

// ---------------------------------------------------------------- two-tops north of the bar
export const TWOTOPS = [
  { id: 'tt1', rect: [2.2, 34.45, 3.95, 36.3], h: 2.5,
    chairs: [{ id: 'tt1a', x: 1.08, y: 35.3, facing: 'E', seatH: 1.5 }, { id: 'tt1b', x: 5.03, y: 35.3, facing: 'W', seatH: 1.5 }] },
  { id: 'tt2', rect: [6.55, 36.42, 8.41, 38.17], h: 2.5,
    chairs: [{ id: 'tt2a', x: 7.44, y: 35.32, facing: 'N', seatH: 1.5 }, { id: 'tt2b', x: 7.44, y: 39.27, facing: 'S', seatH: 1.5 }] },
];

// ---------------------------------------------------------------- lounge by the front windows
export const LOUNGE = {
  sofa:     { rect: [14.77, 2.74, 17.47, 9.16],  facing: 'W', seats: 3, seatH: 1.4 },
  loveseat: { rect: [10.12, 0.16, 14.55, 2.86],  facing: 'N', seats: 2, seatH: 1.4 },
  armchair: { rect: [12.16, 9.32, 14.56, 11.72], facing: 'S', seats: 1, seatH: 1.4 },
  coffee:   { rect: [11.39, 3.67, 13.81, 8.24], h: 1.33 },
  sideTables: [{ rect: [14.94, 0.57, 17.35, 2.57], h: 1.8 }, { rect: [14.94, 9.36, 17.35, 11.36], h: 1.8 }],
  plant:    { x: 15.17, y: 14.14, r: 1.9, h: 7.0 },
  highTop:  { x: 2.94, y: 5.73, r: 2.0, h: 3.5 },   // 4' round standing table by the entry
};

// ---------------------------------------------------------------- back of house
export const BOH = {
  ada: {
    toilet: { x: 0, y: 51.8, facing: 'E' },         // tank on west wall, 18" off north wall
    sink:   { x: 0, y: 46.5, facing: 'E' },
    turning: { x: 3.4, y: 49.2, r: 2.5 },           // 60" turning circle (drawn dashed on plan)
  },
  wc: {
    toilet: { x: 0, y: 57.25, facing: 'E' },
    sink:   { x: 0, y: 54.84, facing: 'E' },
  },
  office: {                                         // per owner: mop sink + ice maker now live in the office
    mopSink:  { rect: [0, 36.79, 2.0, 38.79], h: 1.0 },
    iceMaker: { rect: [2.6, 36.79, 5.1, 39.3], h: 6.5, facing: 'N' },      // est size 30"w x 30"d
    desk:     { rect: [0, 40.0, 2.0, 44.0], h: 2.5, facing: 'E' },         // est
    chair:    { x: 2.7, y: 41.6, facing: 'W', seatH: 1.5 },                // est
  },
  storage: {
    shelves: [{ rect: [16.17, 42.2, 17.667, 52.9], h: 7.0, facing: 'W' }], // est: wire shelving on east wall
    kegs:    { rect: [13.3, 49.5, 14.6, 53.0] },                          // est
  },
  utility: {
    waterHeater: { x: 14.2, y: 54.8, r: 1.0, h: 5.0 },
    // mop sink moved to office (see above); alcove keeps the water heater only
  },
  elecPanel: { x: 5.43, y: 57.87, w: 1.33, facing: 'E', z: 4.0 },
  fireExt: [{ x: 0.0, y: 31.1, facing: 'E', z: 4.5 }  /* plan draws it at y 29.34, behind the bottle display; shifted just past the bar end */, { x: 6.41, y: 52.13, facing: 'E', z: 3.5 }],
  exitSigns: [{ x: 10.44, y: 58.58, facing: 'S', z: 7.6 }, { x: 4.5, y: 0, facing: 'N', z: 9.5 }],
};

// ---------------------------------------------------------------- every seat in the house (38, matches the plan's occupant load)
export function allSeats() {
  const s = [];
  BAR.stools.forEach(o => s.push({ ...o, kind: 'stool' }));
  BANQUETTE.chairs.forEach(o => s.push({ ...o, kind: 'chair' }));
  BANQUETTE.tables.forEach((t, i) => {
    const [, y0, , y1] = t.rect, m = (y0 + y1) / 2;
    s.push({ id: 'bqb' + (2 * i + 1), x: 16.75, y: m - 1.0, facing: 'W', seatH: 1.5, kind: 'bench' });
    s.push({ id: 'bqb' + (2 * i + 2), x: 16.75, y: m + 1.0, facing: 'W', seatH: 1.5, kind: 'bench' });
  });
  TWOTOPS.forEach(t => t.chairs.forEach(o => s.push({ ...o, kind: 'chair' })));
  const so = LOUNGE.sofa.rect, lv = LOUNGE.loveseat.rect, ac = LOUNGE.armchair.rect;
  [0, 1, 2].forEach(i => s.push({ id: 'sofa' + i, x: 15.9, y: so[1] + 1.1 + i * 2.1, facing: 'W', seatH: 1.4, kind: 'sofa' }));
  [0, 1].forEach(i => s.push({ id: 'love' + i, x: lv[0] + 1.15 + i * 2.1, y: 1.6, facing: 'N', seatH: 1.4, kind: 'sofa' }));
  s.push({ id: 'arm0', x: (ac[0] + ac[2]) / 2, y: 10.4, facing: 'S', seatH: 1.4, kind: 'sofa' });
  return s;
}

// ---------------------------------------------------------------- 2D obstacles for walking + clearance audit
// Each: { id, kind, rect } or { id, kind, circle:[x,y,r] }, plus h (ft) and `soft` for things you can sit on.
export function allObstacles() {
  const o = [];
  const R = (id, kind, rect, h = 3) => o.push({ id, kind, rect, h });
  WALLS.forEach(w => {
    const [x0, y0, x1, y1] = w.rect;
    const doors = w.openings.filter(p => p.kind === 'door').sort((a, b) => a.from - b.from);
    let c = w.axis === 'x' ? x0 : y0; const end = w.axis === 'x' ? x1 : y1; let n = 0;
    for (const d of [...doors, null]) {
      const to = d ? d.from : end;
      if (to - c > 0.01) R(w.id + '_' + (n++), 'wall', w.axis === 'x' ? [c, y0, to, y1] : [x0, c, x1, to], CEIL);
      if (d) c = d.to;
    }
  });
  R('backbar', 'bar', BAR.back.rect, 3);
  R('frontbar', 'bar', BAR.front.rect, 3.5);
  BAR.stools.forEach(s => o.push({ id: s.id, kind: 'stool', circle: [s.x, s.y, 0.7], h: 2.5, soft: true }));
  R('bench', 'bench', BANQUETTE.bench.rect, 3.6);
  BANQUETTE.tables.forEach(t => R(t.id, 'table', t.rect, t.h));
  BANQUETTE.chairs.forEach(c => R(c.id, 'chair', [c.x - 0.75, c.y - 0.75, c.x + 0.75, c.y + 0.75], 2.8));
  TWOTOPS.forEach(t => { R(t.id, 'table', t.rect, t.h);
    t.chairs.forEach(c => R(c.id, 'chair', [c.x - 0.75, c.y - 0.75, c.x + 0.75, c.y + 0.75], 2.8)); });
  R('sofa', 'sofa', LOUNGE.sofa.rect, 2.7); R('loveseat', 'sofa', LOUNGE.loveseat.rect, 2.7);
  R('armchair', 'sofa', LOUNGE.armchair.rect, 2.7); R('coffee', 'table', LOUNGE.coffee.rect, 1.33);
  LOUNGE.sideTables.forEach((t, i) => R('side' + i, 'table', t.rect, t.h));
  o.push({ id: 'plant', kind: 'plant', circle: [LOUNGE.plant.x, LOUNGE.plant.y, 0.9], h: 7 });
  o.push({ id: 'hightop', kind: 'table', circle: [LOUNGE.highTop.x, LOUNGE.highTop.y, LOUNGE.highTop.r], h: 3.5 });
  const f = BOH;
  R('adaToilet', 'fixture', [0, f.ada.toilet.y - 0.75, 2.35, f.ada.toilet.y + 0.75], 2.5);
  R('adaSink', 'fixture', [0, f.ada.sink.y - 0.85, 1.6, f.ada.sink.y + 0.85], 2.8);
  R('wcToilet', 'fixture', [0, f.wc.toilet.y - 0.75, 2.35, f.wc.toilet.y + 0.75], 2.5);
  R('wcSink', 'fixture', [0, f.wc.sink.y - 0.85, 1.6, f.wc.sink.y + 0.85], 2.8);
  R('mopSink', 'fixture', f.office.mopSink.rect, 1); R('iceMaker', 'equipment', f.office.iceMaker.rect, 6.5);
  R('desk', 'table', f.office.desk.rect, 2.5);
  R('officeChair', 'chair', [f.office.chair.x - 0.8, f.office.chair.y - 0.8, f.office.chair.x + 0.8, f.office.chair.y + 0.8], 2.8);
  f.storage.shelves.forEach((s, i) => R('shelf' + i, 'equipment', s.rect, s.h));
  R('kegs', 'equipment', f.storage.kegs.rect, 2);
  o.push({ id: 'waterHeater', kind: 'equipment', circle: [f.utility.waterHeater.x, f.utility.waterHeater.y, f.utility.waterHeater.r], h: 5 });
  return o;
}

// camera spots used by the intro, the photo-mode keys and the screenshot tool: [x, y, eyeHeight, lookX, lookY, lookZ]
export const VIEWS = {
  entry:     [4.5, 1.8, 5.4, 9.5, 22, 4.2],
  bar:       [11.0, 13.0, 5.4, 3.0, 21, 4.0],
  barStool:  [8.1, 19.0, 4.3, 1.0, 20.5, 4.6],
  bartender: [3.5, 28.5, 5.4, 9.0, 14, 3.6],
  banquette: [9.8, 33.5, 5.4, 16.5, 23, 3.0],
  lounge:    [8.5, 12.5, 5.4, 14.5, 4.0, 2.2],
  back:      [10.5, 56.0, 5.4, 9.0, 20, 4.0],
  corridor:  [9.5, 43.0, 5.4, 9.6, 58, 4.5],
  office:    [5.2, 43.6, 5.4, 1.5, 38.5, 3.0],
  ada:       [5.2, 47.4, 5.4, 1.0, 51.0, 2.5],
  storage:   [13.9, 43.2, 5.4, 16.5, 50.5, 3.5],
  top:       [8.83, 29.3, 78, 8.83, 29.31, 0],
  iso:       [34, -14, 34, 8.8, 27, 0],
};
