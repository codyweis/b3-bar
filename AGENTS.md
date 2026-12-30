# B3 Bar — build contract (read fully before writing code)

We are building a walkable, browser-based 3D model of a real bar (unit "B3", 17'-8" x 58'-7") from its
architect's permit plan (sheet A1.0; `src/layout.js` carries its numbers and equipment tags E1..E11). Plain ES modules + three.js r170 from a CDN import map. No build step, no npm, no external
assets (no image/model/font files — everything procedural). One agent per file; an art director integrates.

## Files
| file | owner | what |
|---|---|---|
| `src/layout.js` | director — READ ONLY | every position/dimension, in FEET, plan coords (origin SW interior corner, +x east, +y north) |
| `src/core.js` | director — READ ONLY | unit helpers (`P`, `place`, `box`, `cyl`, `rectBox`, `unit`, `sh`, `rng`), door system |
| `src/materials.js` | materials agent only | shared material library `ctx.M.*` |
| `src/main.js`, `index.html`, `src/style.css`, `src/app.js` | director — READ ONLY | app shell |
| `src/shell.js` `src/bar.js` `src/seating.js` `src/boh.js` `src/lighting.js` `src/player.js` `src/audit.js` | one agent each | see your assignment |

Edit ONLY your own file (plus scratch files under `tools/<yourname>_*` and `shots/<yourname>_*`).
If the layout looks wrong or you need something from another file, do NOT edit it — say so in your final report.

## Coordinates (get this right first)
- Scene units are meters. World: +X east, +Y up, **-Z north**. Plan (x, y) feet -> world (x*FT, up, -y*FT).
- Always go through `ctx.C`: `C.P(x,y,z)`, `C.place(obj, x, y, facing, z)`, `C.rectBox(rect, z0, z1, mat)`,
  `C.box(w,h,d,mat,cx,y0,cz)` / `C.cyl(...)` (feet, native three axes, origin = bottom centre), `C.FT`, `C.IN`.
- Furniture is modelled with its FRONT pointing local **+Z** and its origin on the floor at its footprint centre,
  then placed with `C.place(piece, x, y, 'N'|'S'|'E'|'W')`.
- Positions and footprints come from `ctx.L` (layout). Do not hard-code a coordinate that exists in the layout.
  Fit your geometry INSIDE the layout footprint rect of each piece (those rects are also the collision boxes).
- Real-world sizes. A chair seat is 18" high, a bar top 42", a door 3'-0" x 7'-0".

## Module contract (world modules: shell, bar, seating, boh, lighting)
```js
import * as THREE from 'three';
export function build(ctx) { /* ctx = { THREE, L, C, M, doors, onUpdate(fn(dt,t)), dev, state, scene, renderer } */
  const g = new THREE.Group();
  // every direct child of g is a "unit": const u = ctx.C.unit('stool3', 'furniture'); ... g.add(u);
  return g;
}
```
- **Units**: each direct child of your group = one independently animated thing (a stool, a wall run, a pendant),
  made with `C.unit(name, stage, anim)`. stage is `'shell' | 'fixture' | 'furniture' | 'decor' | 'light'`.
  The intro animation grows units out of the floor plan (`anim:'rise'` scales Y from the unit origin, so the unit's
  origin must be on the floor under it; use `'drop'` for things hanging from the ceiling, `'pop'` for small props).
  Aim for roughly 15–80 units per module — a table with its glasses can be one unit; do not make one giant unit.
- Use `ctx.M.<name>` materials (see `materials.js`) so the bar reads as one design. Need something that is not
  there? Create it locally with `new THREE.MeshStandardMaterial` in the same muted palette. Glowing things
  (bulbs, LED strips, screens, signs, candles) use `ctx.M.glow(color, intensity)` or the presets
  (`M.bulb`, `M.ledWarm`, `M.neonPink`, `M.neonWarm`, `M.exitGreen`, `M.screen`) — bloom makes them shine.
- **Only `lighting.js` may create THREE.Light objects.** Everyone else: emissive only.
- Texture coordinates: do not bother with UVs — the material library maps textures in world space.
- Performance budget per module: <= ~150 draw calls, <= ~150k triangles. Use `THREE.InstancedMesh` for repeated
  things (bottles, glasses, slats), merge static geometry where easy
  (`import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'`), keep curve segments modest.
- Shadows: call `C.sh(unit)` on big pieces; tiny props should not cast (`C.sh(prop, false, true)`).
- Deterministic: use `C.rng(seed)` instead of `Math.random()`.
- No per-frame allocations in `ctx.onUpdate` callbacks. No `alert/confirm/prompt`, no network requests.
- Anything interactive (doors) goes through `ctx.doors` — see shell assignment.

## Design direction (revised by the owner)
A small neighbourhood WINE bar at night (stemware and wine bottles, no beer taps). Walls: warm grey-taupe clay plaster (owner's reference photo), full height,
soft and matte with gentle trowel movement (`M.wallGreen` keeps its old key but is now this tan clay), black base trim, no wood
wainscot. The east wall behind the banquette is the same clay plaster (no exposed brick any more). Closed suspended ceiling at 10'-0" (black tile in a black-painted
grid). Polished cement floor. The bar is a chunky 3 1/2" smooth grey polished-concrete top (`M.barTop`) on a dark brown wood base (`M.barBase` boards, `M.barBaseRail` rails) with aged brass details; back counter in the same concrete.
LESS WOOD than before (the bar base is the one exception): no walnut cladding on the back bar (stainless undercounter equipment, cement counter, two long floating shelves over one unbroken mirror
shelving); wood stays only on loose furniture (tables, chair frames) and doors. Cognac leather stools, bottle-green channel-tufted
banquette, single 18" square dark-wood cocktail tables (no wall sconces, two paintings over the banquette), padded cognac bar stools, a blue-velvet lounge by the front windows, plants in cast cement planters, 50" x 50"
paintings on the walls. No neon "B3" sign. The rear alcove holds an arched brass mirror and a tall plant (`BOH.utility`), no bins. The bar is closed at its south (entrance) end by a cement return (`BAR.returnS`); the only way behind it is round the north end. The ice machine (E8) and mop sink (E10) are in the OFFICE (`BOH.office.iceMaker`, `BOH.office.mopSink`), not in storage / the rear alcove. Warm 2200-2700K light, pools not floods.
Detail matters: the goal is a model that feels built, not blocked out — bevels, reveals, legs, brackets, handles,
props — while staying inside the budget.

## Seeing your work (mandatory self-review loop)
A dev server is ALREADY running at http://localhost:8765 (do not start/stop servers, do not use a browser tool).
Take headless screenshots with the script and LOOK at them with the Read tool:
```bash
cd <project>/bar
tools/shot.sh "index.html?dev=1&view=bar&only=shell,bar" shots/bar_1.png 1280 720 6000
```
- It prints the page's dev log (module stats, draw calls, and any `ERROR [...]` with stack) then saves the PNG.
  If the log shows an ERROR in your module, fix it before anything else.
- `view=` one of layout `VIEWS`: entry, bar, barStool, bartender, banquette, lounge, back, corridor, office, ada,
  storage, top, iso.  Or any camera: `cam=x,y,eye,lookX,lookY,lookZ` in feet, e.g. `cam=9,20,5.4,2,20,4`.
- `only=shell,<you>` isolates modules (omit to see everything that has landed so far). `devlight=1` forces neutral
  light (automatic while lighting.js is absent). `clay=1` grey model. `doors=open`. `mood=<id>`. `fov=70`.
- Other agents are writing their modules at the same time; a broken neighbour module only logs an error, yours still loads.
- Do at least 3 look-fix rounds from several eye-level views (5.4 ft eye) plus one from above. Check: nothing floating
  or buried, nothing poking through walls/each other, sizes plausible next to a 7' door, faces not inside-out,
  no z-fighting, pieces sit inside their layout rects. Fix what you find before reporting.

## Final report (your last message)
State: what you built (units count), exports, the draw-call/triangle numbers from the dev log, any layout problems
or cross-module requests, and known flaws you did not fix. Be factual — the director will verify in the browser.
