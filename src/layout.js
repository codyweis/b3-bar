// SINGLE SOURCE OF TRUTH for the bar (unit B3).
// Every number here is in FEET, in PLAN coordinates:
//   origin = south-west INTERIOR corner, +x = east, +y = north (toward the back), z = up.
// Values come straight from the vector linework of the permit set, sheet A1.0 "Floor plan" (1/4" = 1'-0", dated 10-05-26).
// Anything tagged `est` is NOT on the plan and is an assumption (heights, finishes, loose furniture).
// Anything tagged `owner` was told to us by the owner and overrides the drawing.
//
// rect = [x0, y0, x1, y1]   (always x0<x1, y0<y1)
// facing = which way the FRONT of a piece points: 'N' | 'S' | 'E' | 'W'

export const CEIL = 10.0;        // owner: closed suspended ceiling at 10'-0", black tile in a black-painted grid
export const DOOR_H = 7.0;       // est: door head height (schedule says 6'-8" leaves)
export const ROOM = { w: 17.667, d: 58.55 }; // interior clear: 17'-8" x 58'-6 1/2"

// ---------------------------------------------------------------- walls
// Solid wall footprints. `axis` = direction the wall runs. Openings are given as
// absolute plan coordinates along that axis: {from,to} plus sill/head heights.
export const WALLS = [
  { id: 'south', axis: 'x', rect: [-0.38, -0.64, 18.05, 0], exterior: true, openings: [
      // owner: there is "almost 4 feet" of wall west of the front door (site photo); the permit plan draws 2'-11".
      { id: 'entry',  kind: 'door',   from: 3.83,  to: 6.83,  sill: 0,   head: DOOR_H },
      { id: 'entryT', kind: 'window', from: 3.83,  to: 6.83,  sill: DOOR_H + 0.25, head: 9.0 }, // transom (site photo), heights est
      { id: 'winS1',  kind: 'window', from: 9.39,  to: 12.39, sill: 1.5, head: 9.0 },           // heights est
      { id: 'winS2',  kind: 'window', from: 12.55, to: 15.55, sill: 1.5, head: 9.0 } ] },
  { id: 'north', axis: 'x', rect: [-0.38, 58.55, 18.05, 59.15], exterior: true, openings: [
      { id: 'rear',  kind: 'door',   from: 7.94,  to: 12.89, sill: 0,   head: DOOR_H },
      { id: 'winN1', kind: 'window', from: 14.39, to: 17.39, sill: 3.5, head: 7.5 } ] },         // heights est
  { id: 'west', axis: 'y', rect: [-0.38, -0.64, 0, 59.15], exterior: true, openings: [] },
  { id: 'east', axis: 'y', rect: [17.667, -0.64, 18.05, 59.15], exterior: true, openings: [] },
  // interior partitions (4 7/8" stud walls, built to the roof deck per the wall schedule)
  { id: 'officeS',   axis: 'x', rect: [0, 33.03, 6.0, 33.44], openings: [] },
  { id: 'officeN',   axis: 'x', rect: [0, 41.44, 6.0, 41.86], openings: [] },
  { id: 'adaN',      axis: 'x', rect: [0, 49.86, 6.03, 50.28], openings: [] },
  { id: 'corridorW', axis: 'y', rect: [6.0, 31.03, 6.41, 50.28], openings: [
      { id: 'office', kind: 'door', from: 38.0,  to: 41.0,  sill: 0, head: DOOR_H },
      { id: 'ada',    kind: 'door', from: 43.38, to: 46.38, sill: 0, head: DOOR_H } ] },
  { id: 'nib',       axis: 'x', rect: [6.41, 37.04, 8.41, 37.45], openings: [] },
  // existing unisex restroom (L-shaped: 5'-8" wide at the south end, 4'-6" wide at the door)
  { id: 'wcE',       axis: 'y', rect: [5.66, 50.28, 6.03, 53.55], openings: [] },
  { id: 'wcJog',     axis: 'x', rect: [4.49, 53.17, 5.66, 53.55], openings: [] },
  { id: 'wcDoor',    axis: 'y', rect: [4.49, 53.55, 4.87, 58.55], openings: [
      { id: 'wc', kind: 'door', from: 53.86, to: 56.86, sill: 0, head: DOOR_H } ] },
  { id: 'storS',     axis: 'x', rect: [12.74, 41.53, 17.667, 41.88], openings: [] },
  { id: 'storW',     axis: 'y', rect: [12.74, 41.88, 13.16, 53.55], openings: [
      { id: 'storage', kind: 'door', from: 42.21, to: 44.71, sill: 0, head: DOOR_H } ] },
  { id: 'storN',     axis: 'x', rect: [13.16, 53.13, 17.667, 53.55], openings: [] },
];

// ---------------------------------------------------------------- doors
// hinge = plan point of the hinge. closed = unit vector hinge->latch when shut.
// open = unit vector hinge->latch when swung 90deg open (as drawn on the plan).
export const DOORS = [
  { id: 'entry',   label: 'Front door',      hinge: [3.83, -0.32],  width: 3.0,   closed: [1, 0],  open: [0, -1], style: 'glass', thick: 0.15 },
  // owner: the rear exit pair are glass doors
  { id: 'rearL',   label: 'Rear exit',       hinge: [7.94, 58.85],  width: 2.475, closed: [1, 0],  open: [0, 1],  style: 'glass', thick: 0.15, exit: true },
  { id: 'rearR',   label: 'Rear exit',       hinge: [12.89, 58.85], width: 2.475, closed: [-1, 0], open: [0, 1],  style: 'glass', thick: 0.15, exit: true },
  { id: 'office',  label: 'Office',          hinge: [6.2, 41.0],    width: 3.0,   closed: [0, -1], open: [-1, 0], style: 'wood',  thick: 0.15 },
  { id: 'ada',     label: 'Restroom (ADA)',  hinge: [6.2, 46.38],   width: 3.0,   closed: [0, -1], open: [1, 0],  style: 'wood',  thick: 0.15 },
  { id: 'wc',      label: 'Restroom',        hinge: [4.68, 53.86],  width: 3.0,   closed: [0, 1],  open: [1, 0],  style: 'wood',  thick: 0.15 },
  { id: 'storage', label: 'Storage',         hinge: [12.95, 42.21], width: 2.5,   closed: [0, 1],  open: [1, 0],  style: 'wood',  thick: 0.15 },
];

// ---------------------------------------------------------------- rooms (floor / ceiling finish zones)
export const ROOMS = [
  { id: 'main',     label: 'Seating',          rect: [0, 0, 17.667, 33.03],        finish: 'foh' },
  { id: 'nook',     label: 'Seating',          rect: [6.41, 33.03, 17.667, 41.53], finish: 'foh' },
  { id: 'corridor', label: 'Corridor',         rect: [6.41, 41.53, 12.74, 58.55],  finish: 'foh' },
  { id: 'wcLobby',  label: 'Corridor',         rect: [4.87, 53.55, 6.41, 58.55],   finish: 'foh' },
  { id: 'wcStrip',  label: 'Corridor',         rect: [6.03, 50.28, 6.41, 53.55],   finish: 'foh' },
  { id: 'office',   label: 'Office',           rect: [0, 33.44, 6.0, 41.44],       finish: 'boh' },
  { id: 'ada',      label: 'New A.D.A. unisex', rect: [0, 41.86, 6.0, 49.86],      finish: 'wc' },
  { id: 'wc',       label: 'Existing unisex',  rect: [0, 50.28, 4.49, 58.55],      finish: 'wc' },
  { id: 'wcAlcove', label: 'Existing unisex',  rect: [4.49, 50.28, 5.66, 53.17],   finish: 'wc' },
  { id: 'storage',  label: 'Storage',          rect: [13.16, 41.88, 17.667, 53.13], finish: 'boh' },
  { id: 'utility',  label: 'Rear alcove',       rect: [12.74, 53.55, 17.667, 58.55], finish: 'boh' },
];

// ---------------------------------------------------------------- the bar (west side)
// Equipment tags (E1..E7) are the permit plan's own; see its equipment list.
export const BAR = {
  y0: 10.03, y1: 27.03,                    // front bar: 17' long
  back:  { rect: [0, 10.03, 2.0, 25.03], counterH: 3.0, shelfTop: 8.5,     // 2' x 15' back bar on the west wall
    equipment: [                                                           // undercounter run, south to north
      { id: 'prep',        tag: 'E7', label: 'Food prep counter (36" stainless), microwave E6 on top', rect: [0.08, 10.69, 1.83, 13.94] },
      { id: 'iceBin',      tag: 'E5', label: 'Cocktail ice bin (24" undercounter)',                    rect: [0.07, 14.07, 1.82, 16.32] },
      { id: 'bevFridge',   tag: 'E4', label: 'Beverage refrigerator (48" two-door undercounter)',      rect: [0.07, 16.49, 1.82, 20.50] },
      { id: 'foodFridge',  tag: 'E3', label: 'Food refrigerator (undercounter)',                       rect: [0.07, 20.60, 1.82, 22.86] },
      { id: 'glasswasher', tag: 'E2', label: 'Glasswasher (high-temp undercounter)',                   rect: [0.07, 23.01, 1.82, 24.87] },
    ] },
  handSink: { tag: 'E1', x: 0, y: 26.06, facing: 'E', w: 1.74, d: 1.35 },  // wall-hung hand sink just north of the back bar
  aisle: { rect: [2.0, 11.53, 5.0, 27.03] },                               // 3' bartender aisle; owner: closed at the entrance (south) end
  returnS: { rect: [2.0, 10.03, 5.0, 11.53], topH: 3.5, dieY: [10.53, 11.53] },  // owner: bar return closing the south end (not on the permit plan); guests stand on its south side
  entry: 'N',                                                              // the only way behind the bar is round the north end
  front: { rect: [5.0, 10.03, 7.0, 27.03], topH: 3.5, dieX: [5.0, 6.0],     // 2' front bar; die 5..6, top overhangs to 7
           railH: 0.6 },
  stools: [11.51, 13.75, 16.41, 18.59, 21.0, 23.65, 25.99].map((y, i) => (
    { id: 'stool' + (i + 1), x: 8.12, y, facing: 'W', seatH: 2.5 })),      // 7 stools, seat 30"
};

// ---------------------------------------------------------------- banquette run (east wall)
const BQ_N = 8, BQ_Y = Array.from({ length: BQ_N }, (_, i) => +(16.23 + (i + 0.5) * 25.3 / BQ_N).toFixed(3));   // table / chair centres (owner: eight sets, ten was crowded)
export const BANQUETTE = {
  bench: { rect: [15.99, 16.23, 17.667, 41.53], seatH: 1.5, backH: 3.6, facing: 'W' }, // 25'-3" long
  // owner: single square cocktail tables instead of the 16" x 48" doubles. Eight 18" squares, evenly spaced along the
  // bench (about 20" between them), each with one chair and one bench seat.
  tables: BQ_Y.map((y, i) => ({ id: 'bq' + (i + 1), rect: [14.4, y - 0.75, 15.9, y + 0.75], h: 2.5 })),
  chairs: BQ_Y.map((y, i) => ({ id: 'bqc' + (i + 1), x: 13.35, y, facing: 'E', seatH: 1.5 })),
};

// ---------------------------------------------------------------- two-tops north of the bar
export const TWOTOPS = [
  { id: 'tt1', rect: [2.19, 31.1, 3.94, 32.96], h: 2.5,
    chairs: [{ id: 'tt1a', x: 1.07, y: 31.96, facing: 'E', seatH: 1.5 }, { id: 'tt1b', x: 5.03, y: 31.96, facing: 'W', seatH: 1.5 }] },
  { id: 'tt2', rect: [6.55, 33.08, 8.4, 34.83], h: 2.5,
    chairs: [{ id: 'tt2a', x: 7.43, y: 31.98, facing: 'N', seatH: 1.5 }, { id: 'tt2b', x: 7.43, y: 35.93, facing: 'S', seatH: 1.5 }] },
];

// ---------------------------------------------------------------- lounge by the front windows
export const LOUNGE = {
  sofa:     { rect: [14.76, 2.7, 17.46, 9.13],   facing: 'W', seats: 3, seatH: 1.4 },
  loveseat: { rect: [10.12, 0.12, 14.54, 2.82],  facing: 'N', seats: 2, seatH: 1.4 },
  armchair: { rect: [12.16, 9.29, 14.56, 11.69], facing: 'S', seats: 1, seatH: 1.4 },
  coffee:   { rect: [11.38, 3.64, 13.8, 8.2], h: 1.33 },
  sideTables: [{ rect: [14.93, 0.54, 17.35, 2.54], h: 1.8 }, { rect: [14.93, 9.33, 17.35, 11.33], h: 1.8 }],
  plant:    { x: 15.3, y: 13.9, r: 3.4, h: 9.3, potR: 1.3, potH: 2.4 },      // owner: huge, 3/4 of the way to the ceiling   // on the plan; owner: in a cement planter
  // owner items, not on the permit plan (that area is "standing area" there):
  highTop:  { x: 2.3, y: 6.0, r: 1.25, h: 3.5 },                           // owner: small 30" round standing table by the entry
  monstera: { x: 1.3, y: 1.35, r: 2.0, h: 7.5, potR: 0.95, potH: 1.9 },   // in the corner west of the front door, cement planter
};

// ---------------------------------------------------------------- wall art (owner: 50" x 50" paintings; positions est)
// wall face is given by a point on the wall and the way the painting faces; z = height of its centre.
export const ART = [
  // east wall over the banquette. Owner: only two here, at the third points of the bench (the wall sconces are gone)
  // (`paint` picks the artwork, so removing an entry does not reshuffle the others)
  { id: 'art1', x: 17.667, y: 24.66, facing: 'W', z: 6.35, size: 50 / 12, paint: 0 },
  { id: 'art2', x: 17.667, y: 33.10, facing: 'W', z: 6.35, size: 50 / 12, paint: 1 },
  { id: 'art5', x: 0,      y: 5.4,   facing: 'E', z: 6.0,  size: 50 / 12, paint: 4 },   // west wall beside the entry high-top
  { id: 'art6', x: 3.0,    y: 33.03, facing: 'S', z: 5.9,  size: 50 / 12, paint: 5 },   // office wall, over the two-top north of the bar
  { id: 'art7', x: 17.667, y: 5.92,  facing: 'W', z: 6.35, size: 50 / 12, paint: 6 },   // owner: above the couch
];

// ---------------------------------------------------------------- back of house
export const BOH = {
  ada: {
    toilet: { x: 0, y: 48.36, facing: 'E' },        // tank on west wall
    sink:   { x: 0, y: 43.10, facing: 'E' },
    turning: { x: 3.4, y: 45.86, r: 2.5 },          // 60" turning space (drawn dashed on plan)
  },
  wc: {                                             // existing unisex
    toilet: { x: 0, y: 57.11, facing: 'E' },
    sink:   { x: 5.66, y: 51.75, facing: 'W' },     // lavatory on the east wall of the wide part
    waterHeater: { tag: 'E11', x: 1.13, y: 51.7, r: 1.0, h: 5.0 },   // owner (2026-12-29): in the existing restroom's south-west corner, as the permit sheet draws it
  },
  office: {
    desk:     { rect: [0, 34.6, 2.0, 38.1], h: 2.5, facing: 'E' },         // est
    chair:    { x: 2.7, y: 36.6, facing: 'W', seatH: 1.5 },                // est
    // owner: the ice machine and mop sink are moving into the office (the permit plan draws them in storage / the rear alcove); positions est
    iceMaker: { tag: 'E8', rect: [3.78, 33.5, 5.94, 35.75], h: 3.25, facing: 'N' },   // undercounter ice machine, south-east corner, front facing north
    mopSink:  { tag: 'E10', rect: [0, 39.44, 2.0, 41.44], h: 1.0 },                   // 2' x 2' floor mop sink, north-west corner
  },
  storage: {
    shelves: [{ tag: 'E9', rect: [15.78, 42.0, 17.53, 48.0], h: 7.0, facing: 'W' },   // stainless storage shelving
              { tag: 'E9', rect: [15.78, 48.0, 17.53, 53.0], h: 7.0, facing: 'W' }],
  },
  utility: {                                                                // rear alcove: nothing fixed (the mop sink moved to the office)
    // owner: a nice mirror and a plant by the window instead of the bins
    mirror: { x: 17.667, y: 55.25, facing: 'W', w: 3.0, h: 6.6, z0: 0.45 },  // arched, brass frame, on the east wall
    plant:  { x: 16.15, y: 57.2, potR: 0.8, potH: 1.7, h: 7.0 },             // under the north window, cement planter
  },
  elecPanel: { x: 4.87, y: 57.7, w: 1.33, facing: 'E', z: 4.0 },
  fireExt: [{ x: 0.0, y: 28.0, facing: 'E', z: 4.5 }, { x: 6.03, y: 51.84, facing: 'E', z: 3.5 }],
  exitSigns: [{ x: 10.42, y: 58.55, facing: 'S', z: 7.6 }, { x: 5.33, y: 0, facing: 'N', z: 9.5 }],
};

// ---------------------------------------------------------------- every seat in the house (33)
export function allSeats() {
  const s = [];
  BAR.stools.forEach(o => s.push({ ...o, kind: 'stool' }));
  BANQUETTE.chairs.forEach(o => s.push({ ...o, kind: 'chair' }));
  BANQUETTE.tables.forEach((t, i) => {
    const [, y0, , y1] = t.rect, m = (y0 + y1) / 2;
    s.push({ id: 'bqb' + (i + 1), x: 16.75, y: m, facing: 'W', seatH: 1.5, kind: 'bench' });       // one bench seat per table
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
  R('barReturn', 'bar', BAR.returnS.rect, 3.5);
  const hs = BAR.handSink; R('handSink', 'fixture', [0, hs.y - hs.w / 2, hs.d, hs.y + hs.w / 2], 3);
  BAR.stools.forEach(s => o.push({ id: s.id, kind: 'stool', circle: [s.x, s.y, 0.7], h: 2.5, soft: true }));
  R('bench', 'bench', BANQUETTE.bench.rect, 3.6);
  BANQUETTE.tables.forEach(t => R(t.id, 'table', t.rect, t.h));
  BANQUETTE.chairs.forEach(c => R(c.id, 'chair', [c.x - 0.75, c.y - 0.75, c.x + 0.75, c.y + 0.75], 2.8));
  TWOTOPS.forEach(t => { R(t.id, 'table', t.rect, t.h);
    t.chairs.forEach(c => R(c.id, 'chair', [c.x - 0.75, c.y - 0.75, c.x + 0.75, c.y + 0.75], 2.8)); });
  R('sofa', 'sofa', LOUNGE.sofa.rect, 2.7); R('loveseat', 'sofa', LOUNGE.loveseat.rect, 2.7);
  R('armchair', 'sofa', LOUNGE.armchair.rect, 2.7); R('coffee', 'table', LOUNGE.coffee.rect, 1.33);
  LOUNGE.sideTables.forEach((t, i) => R('side' + i, 'table', t.rect, t.h));
  o.push({ id: 'plant', kind: 'plant', circle: [LOUNGE.plant.x, LOUNGE.plant.y, LOUNGE.plant.potR], h: 7.5 });
  o.push({ id: 'monstera', kind: 'plant', circle: [LOUNGE.monstera.x, LOUNGE.monstera.y, LOUNGE.monstera.potR], h: 7.5 });
  if (BOH.utility.plant) o.push({ id: 'alcovePlant', kind: 'plant', circle: [BOH.utility.plant.x, BOH.utility.plant.y, BOH.utility.plant.potR], h: 7 });
  o.push({ id: 'hightop', kind: 'table', circle: [LOUNGE.highTop.x, LOUNGE.highTop.y, LOUNGE.highTop.r], h: 3.5 });
  const f = BOH;
  R('adaToilet', 'fixture', [0, f.ada.toilet.y - 0.75, 2.35, f.ada.toilet.y + 0.75], 2.5);
  R('adaSink', 'fixture', [0, f.ada.sink.y - 0.85, 1.6, f.ada.sink.y + 0.85], 2.8);
  R('wcToilet', 'fixture', [0, f.wc.toilet.y - 0.75, 2.35, f.wc.toilet.y + 0.75], 2.5);
  R('wcSink', 'fixture', [f.wc.sink.x - 1.6, f.wc.sink.y - 0.85, f.wc.sink.x, f.wc.sink.y + 0.85], 2.8);
  o.push({ id: 'waterHeater', kind: 'equipment', circle: [f.wc.waterHeater.x, f.wc.waterHeater.y, f.wc.waterHeater.r], h: 5 });
  R('desk', 'table', f.office.desk.rect, 2.5);
  R('officeChair', 'chair', [f.office.chair.x - 0.8, f.office.chair.y - 0.8, f.office.chair.x + 0.8, f.office.chair.y + 0.8], 2.8);
  f.storage.shelves.forEach((s, i) => R('shelf' + i, 'equipment', s.rect, s.h));
  R('iceMaker', 'equipment', f.office.iceMaker.rect, f.office.iceMaker.h);
  R('mopSink', 'fixture', f.office.mopSink.rect, 1);
  return o;
}

// camera spots used by the intro, the photo-mode keys and the screenshot tool: [x, y, eyeHeight, lookX, lookY, lookZ]
export const VIEWS = {
  entry:     [5.3, 1.8, 5.4, 9.8, 22, 4.2],
  bar:       [11.0, 12.6, 5.4, 3.0, 19.5, 4.0],
  barStool:  [8.1, 18.6, 4.3, 1.0, 19.6, 4.6],
  bartender: [3.5, 25.8, 5.4, 9.0, 13, 3.6],
  banquette: [9.8, 33.5, 5.4, 16.5, 23, 3.0],
  lounge:    [8.5, 12.5, 5.4, 14.5, 4.0, 2.2],
  back:      [10.5, 56.0, 5.4, 9.0, 20, 4.0],
  corridor:  [9.5, 43.0, 5.4, 9.6, 58, 4.5],
  office:    [5.2, 40.3, 5.4, 1.5, 35.6, 3.0],
  ada:       [5.2, 44.2, 5.4, 1.0, 47.8, 2.5],
  wc:        [3.9, 55.6, 5.4, 1.6, 51.6, 2.6],
  storage:   [13.9, 43.2, 5.4, 16.5, 50.5, 3.5],
  top:       [8.83, 29.3, 78, 8.83, 29.31, 0],
  iso:       [34, -14, 34, 8.8, 27, 0],
};
