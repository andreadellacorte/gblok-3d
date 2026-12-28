// Names for things and places, for the feedback notes (js/notes.js). No three.js in here, so tests/places.test.mjs can run it under node.
//
//   placeAt(X, Y, h)      the room or the outdoor area at a plan point (cm) and height (m): 'kitchen', 'west lawn', 'garage', 'side road'
//   describe(tag, c)      what an element tag from layout.js / build.js is ('wall:nw-south-w', 'furn:0|cushions'): label, where it is defined
//   nearest(boxes, ...)   named pieces close to a point, for taps on a plain wall, floor or lawn
//
// Rooms and areas below are rectangles read off the walls and floors in data.js (plan cm, x east, y north); areas outdoors are
// the decks, lawns and roads of the site. Everything is a name for a place, nothing here changes the house.
import * as D from './data.js';
import * as S from './site.js';
import { px, pz, planX, planY } from './layout.js';

const F = D.LEVELS.first;
const R = (x0, y0, x1, y1) => [x0, y0, x1, y1];
const inR = (r, X, Y, tol = 0) => X >= r[0] - tol && X <= r[2] + tol && Y >= r[1] - tol && Y <= r[3] + tol;

// ---- rooms (indoors), first match wins; [name, rect, storey]  ------------------------------------------------------
const ROOMS = [
  ['first-floor bathroom', R(7556, -879, 7856, -724), 1],
  ['first-floor bedroom', R(7436, -1234, 7761, -704), 1],
  ['first-floor hall and stair', R(7436, -704, 7761, -319), 1],
  ['balcony', R(7486, -1319, 7706, -1234), 1],
  ['ODA-3 bathroom', R(7556, -879, 7856, -724), 0],
  ['ODA-3 bedroom', R(7436, -1234, 7761, -704), 0],
  ['stair hall', R(7546, -544, 7761, -309), 0],
  ['entrance hall', R(7436, -704, 7611, -289), 0],
  ['courtyard', R(7226, -564, 7436, -289), 0],
  ['central hall (south of the courtyard)', R(7226, -704, 7436, -564), 0],
  ['living room', R(6806, -1314, 7226, -704), 0],
  ['dining area', R(6806, -704, 7226, -289), 0],
  ['NW bedroom', R(6666, -289, 6986, 21), 0],
  ['kitchen', R(6996, -289, 7486, 21), 0],
  ['north hall', R(7496, -289, 7606, 21), 0],
  ['NE bedroom', R(7620, -289, 8081, 21), 0],
  ['NE bathroom', R(7647, 51, 8002, 241), 0],
  ['mechanical room', R(7397, 21, 7617, 241), 0],
];
const HOUSE = D.SLABS[0].add;   // footprint of the low roof: anything above the ground floor inside it is a roof
const inAny = (rs, X, Y) => rs.some((r) => inR(r, X, Y));
const storey = (h) => (h < F - 0.07 ? 0 : h < D.LEVELS.roofTop1 + 0.3 ? 1 : 2);

// ---- outdoor areas, first match wins  ---------------------------------------------------------------------------------
const AREAS = [
  ['pool', D.SITE.pool.coping],
  ['south terrace (between the living room and the pool)', R(6756, -1711, 7276, -1334)],
  ['west deck by the pool', R(6200, -2151, 6436, -1711)],
  ['side garden (the slot between the living wing and the ODA-3 block)', R(7276, -1334, 7386, -704)],
  ['entrance terrace', R(7611, -704, 7881, -564)],
  ['deck south of the ODA-3 block', R(7406, -1440, 7876, -1234)],
  ['east terrace', R(7791, -1440, 8171, -289)],
  ['north-west shelter', R(6300, -580, 6760, -290)],
  ['lawn above the garage', R(7451, -2170, 8051, -1515)],
  ['south edge of the garden', R(6172, -2170, 8051, -2151)],
  ['garden east of the outside stair', R(8171, -2170, 8221, 591)],
  ['back garden (north of the house)', R(6128, 61, 8221, 591)],
];
export function placeAt(X, Y, h) {
  const st = storey(h);
  if (h > -0.7 && h < D.LEVELS.roofTop1 - 0.1) for (const [n, r, s] of ROOMS) if (s === st && inR(r, X, Y, 3)) return { name: n, room: true };
  if (inR(R(8051, -1515, 8171, -975), X, Y) && h < 0.6) return { name: 'outside stair', room: false };
  if (h < -0.8) {   // garage level: the garage, the forecourt and the side road
    if (inR(D.SITE.carport.slab, X, Y)) return { name: 'garage', room: true };
    if (inR(R(D.SITE.forecourt.x0, D.SITE.forecourt.y0, D.SITE.forecourt.x1, D.SITE.forecourt.y1), X, Y)) return { name: 'side road, beside the garage', room: false };
  }
  if (st >= 1 && inAny(D.VOLUMES.tower, X, Y) && h > D.LEVELS.roofTop1 - 0.3) return { name: 'tower roof', room: false };
  if (st >= 1 && inR(R(D.GABLE.x0, D.GABLE.y0, D.GABLE.x1, D.GABLE.y1), X, Y) && h > D.LEVELS.eaves - 0.1) return { name: 'gabled roof of the living wing', room: false };
  if (st >= 1 && inAny(HOUSE, X, Y)) return { name: 'flat roof (first-floor level)', room: false };
  for (const [n, r] of AREAS) if (inR(r, X, Y)) return { name: n, room: false };
  // outside the plot: the neighbours' plots and the roads, by world metres
  const x = px(X), z = pz(Y);
  if (inPlot(X, Y)) return { name: X < 6756 ? 'west lawn' : 'garden', room: false };
  const road = S.roadY(x, z);
  if (road != null) return { name: z > S.ROAD.zC0 - 0.5 ? 'main road (along the bottom)' : x > S.ROAD.xB0 - 1 && z > S.ROAD.zS ? 'side road, going down the hill' : 'side road (east of the garage)', room: false };
  for (const p of S.neighbourPlots()) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return { name: neighbourName(p.row, p.col), room: false };
  const dx = X - 7170, dy = Y + 790;
  return { name: Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 'hillside behind the house (north)' : 'slope below the garden (south)') : dx > 0 ? 'ground east of the site' : 'hillside west of the garden', room: false };
}
function inPlot(X, Y) { const p = D.SITE.plot; let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > Y) !== (yj > Y) && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const neighbourName = (row, col) => `neighbour plot (${[row ? (row === 1 ? 'one plot south' : 'two plots south') : '', col ? (col === 1 ? 'one plot east' : 'two plots east') : ''].filter(Boolean).join(', ')} of ours)`;

// ---- directions -----------------------------------------------------------------------------------------------------
// a horizontal vector in plan terms (e = east, n = north) -> the compass word of the dominant side
export const side4 = (e, n) => (Math.abs(e) >= Math.abs(n) ? (e > 0 ? 'east' : 'west') : (n > 0 ? 'north' : 'south'));
const opposite = { east: 'west', west: 'east', north: 'south', south: 'north' };

// ---- elements -------------------------------------------------------------------------------------------------------
const TYPE = {
  sofaL: 'L-shaped sofa', tv: 'TV unit', bench: 'bench', niche: 'wall niche', fireplace: 'fireplace', table: 'dining table with chairs', kitchen: 'kitchen',
  bed: 'bed', wardrobe: 'wardrobe', bath: 'bathroom fittings', lounger: 'sun lounger', sideTable: 'side table', pendant: 'dining pendant lamps',
  floorLamp: 'floor lamp', plant: 'potted plant', towel: 'towel', books: 'books', cat: 'cat (a small model)', lantern: 'garden lantern', fruit: 'fruit bowl',
  livingExtras: 'living room details', courtyard: 'courtyard garden', slot: 'side garden planting', shelter: 'north-west shelter', garden: 'garden planting',
  carportFx: 'garage and outside stair details', neFx: 'NE bedroom pergola details', entranceFx: 'entrance door light', poolFx: 'pool details',
};
const BOXES = { 'coffee-table': 'coffee table', rug: 'rug' };
const FUNC = { sofaL: 'sofaL()', box: 'the box branch of the furniture loop', pendant: 'pendant()' };
const PERGOLA = { 'south-living': 'gabled pergola over the south terrace', entrance: 'entrance pergola', 'south-first': 'first-floor pergola, south side', 'east-first': 'first-floor pergola, east side', 'ne-bedroom': 'NE bedroom pergola' };
const STONEWALL = ['garden retaining wall on the east boundary', 'garage west wall', 'garage north wall', 'garage south wall', 'low rubble wall of the side road (north side)', 'low rubble wall of the side road (south side)', 'short stone wall across the outside stair', 'stone wall with metal railing beside the outside stair', 'south garden wall with railing', 'garden wall (west)', 'garden wall (north-west)', 'garden wall (south-west)'];
const BAYFLOOR = ['garage floor', 'side road forecourt (paving)', 'foot of the outside stair (paving)'];
const STRUCTURAL = new Set(['wall', 'floor', 'slab', 'parapet', 'roof', 'lawn', 'terrain', 'earth', 'plot', 'roadwall', 'lanes', 'deck', 'paving', 'bayfloor', 'road', 'sea', 'backdrop', 'scenery', 'villa', 'stonepoly', 'unknown']);
const place = (X, Y, h) => placeAt(X, Y, h);
// all wall rectangles (a stone-clad wall has two), to look past a neighbouring wall when asking what is on the far side of one
const WALLRECTS = [...D.WALLS, ...D.WALLS_FIRST].flatMap((w) => [w.rect, ...(w.clad ? [w.clad] : [])].map((r) => ({ r, z0: w.z0, z1: w.z1 })));
const inWall = (X, Y, h) => WALLRECTS.some((w) => h >= w.z0 && h <= w.z1 && inR(w.r, X, Y));
// the place a surface looks into: step out along its normal until clear of every wall (a pane of glass sits in the middle of its wall)
export function placeFacing(X, Y, h, ne, up) {
  if (Math.hypot(ne[0], ne[1]) < 0.3) return place(X, Y, h + Math.sign(up || 1) * 0.1);
  for (const d of [10, 40, 80, 120]) { const x = X + ne[0] * d, y = Y + ne[1] * d; if (!inWall(x, y, h)) return place(x, y, h); }
  return place(X + ne[0] * 10, Y + ne[1] * 10, h);
}
const firstFree = (pts, h) => { for (const [X, Y] of pts) if (!inWall(X, Y, h)) return place(X, Y, h); return place(pts[0][0], pts[0][1], h); };
function findWall(id) {
  const clad = id.endsWith('-clad'), key = clad ? id.slice(0, -5) : id;
  for (const [list, arr] of [['WALLS', D.WALLS], ['WALLS_FIRST', D.WALLS_FIRST]]) { const w = arr.find((x) => x.id === key); if (w) return { w, list, rect: clad ? w.clad : w.rect }; }
  return null;
}

// c: { X, Y, h } the point in plan cm and metres; { ne: [east, north], up } the surface normal (optional)
export function describe(tag, c = {}) {
  const [head, part] = String(tag || '').split('|');
  const i = head.indexOf(':'), kind = i < 0 ? head : head.slice(0, i), rest = i < 0 ? '' : head.slice(i + 1);
  const at = c.X != null ? place(c.X, c.Y, c.h) : { name: '' };
  const out = (label, src, short = label) => ({ kind, label, short, src, structural: STRUCTURAL.has(kind) });
  switch (kind) {
    case 'wall': case 'window': case 'door': case 'slider': case 'curtain': {
      const f = findWall(rest);
      const noun = kind === 'wall' ? 'wall' : kind === 'curtain' ? 'curtain' : kind === 'slider' ? 'sliding glass door' : kind;
      const src = f ? `data.js ${f.list}, id '${rest}'; built by wall() in layout.js` : `layout.js wall() '${rest}'`;
      if (!f || c.X == null) return out(`${noun} ('${rest}')`, src);
      // the wall's two faces (a stone-clad wall counts both layers), and the place 15 cm beyond each
      const fr = f.w.clad ? [Math.min(f.w.rect[0], f.w.clad[0]), Math.min(f.w.rect[1], f.w.clad[1]), Math.max(f.w.rect[2], f.w.clad[2]), Math.max(f.w.rect[3], f.w.clad[3])] : f.rect;
      const axisX = (fr[2] - fr[0]) >= (fr[3] - fr[1]);
      const beyond = (sgn) => firstFree([15, 45, 80, 120].map((d) => axisX ? [c.X, sgn > 0 ? fr[3] + d : fr[1] - d] : [sgn > 0 ? fr[2] + d : fr[0] - d, c.Y]), c.h);
      const pn = c.ne ? (axisX ? c.ne[1] : c.ne[0]) : 0;   // normal component across the wall: + is north / east
      const pre = kind === 'wall' ? '' : noun + ' in the ';
      let a, b, tail = '';
      if (Math.abs(pn) > 0.5) {
        const A = beyond(pn), B = beyond(-pn), d = axisX ? (pn > 0 ? 'north' : 'south') : (pn > 0 ? 'east' : 'west');
        if (A.room) return out(`${pre}${A.name}, ${opposite[d]} wall (other side: ${B.name})`, src, `${pre}${A.name}, ${opposite[d]} wall`);
        if (B.room) return out(`${pre}${B.name}, ${d} wall, outside face (seen from: ${A.name})`, src, `${pre}${B.name}, ${d} wall, outside`);
        a = A.name; b = B.name;
      } else { a = beyond(1).name; b = beyond(-1).name; tail = c.up > 0.5 ? 'top of the ' : ''; }
      return out(`${tail}${noun} between ${a} and ${b}`, src);
    }
    case 'floor': { const f = D.FLOORS.find((x) => x.id === rest); return out(`${f && f.mat !== 'floor' ? f.mat + ' floor' : 'floor'}, ${at.name}`, `data.js FLOORS, id '${rest}'; built in layout.js (floors and slabs section)`); }
    case 'slab': case 'parapet': {
      const tower = rest === 'tower-roof', src = `data.js SLABS, id '${rest}'; built in layout.js (floors and slabs section)`;
      if (kind === 'parapet') return out(`${tower ? 'edge of the tower roof' : 'parapet of the flat roof'}, ${at.name}`, src);
      return c.up < -0.5 ? out(`ceiling, ${at.name}`, src) : out(tower ? 'tower roof' : `flat roof (first-floor level), ${at.name}`, src);
    }
    case 'roof': return c.ne && Math.hypot(c.ne[0], c.ne[1]) > 0.5 ? out('gable end wall of the living wing', 'data.js GABLE; built by addGable() in build.js') : c.up < -0.2 ? out('underside of the gabled roof, living room', 'data.js GABLE; built by addGable() in build.js') : out('gabled roof of the living wing', 'data.js GABLE; built by addGable() in build.js');
    case 'step': { const n = +rest; return out(`step ${n} of ${D.STAIR.flightA.count + D.STAIR.winders.count + D.STAIR.flightB.count} of the inside stair (${n <= 5 ? 'straight flight' : n <= 10 ? 'winders' : 'return flight'})`, 'data.js STAIR; built by stairBlock() in layout.js'); }
    case 'ostep': return out(`step ${rest} of ${D.OUTSIDE_STAIR.count} of the outside stair`, 'data.js OUTSIDE_STAIR; built in layout.js (outside stair section)');
    case 'railing': return out(rest === 'balcony' ? 'balcony railing' : rest === 'first-stair' ? 'first-floor stair railing' : `railing '${rest}'`, `data.js RAILINGS, id '${rest}'; built by railing() in layout.js`);
    case 'balcony': return out('balcony floor (timber)', 'data.js BALCONY; built in layout.js');
    case 'stonewall': return out(`${STONEWALL[+rest] || 'stone wall'} (${at.name})`, `data.js SITE.stoneWalls[${rest}]; built in layout.js (site section)`, STONEWALL[+rest] || 'stone wall');
    case 'stonepoly': return out(+rest === 0 ? 'sloping stone wall on the north boundary' : 'sloping stone wall on the west boundary', `data.js SITE.stonePolylines[${rest}]; built by segBox() in layout.js`);
    case 'deck': return out(`timber deck, ${at.name}`, `data.js SITE.deck[${rest}]; built in layout.js (site section)`);
    case 'paving': return out('paving', 'data.js SITE.paving; layout.js');
    case 'bayfloor': return out(BAYFLOOR[+rest] || 'garage floor', `data.js SITE.bay.floor[${rest}]; built in layout.js (site section)`);
    case 'courtyard-bed': return out('courtyard pebble bed', 'data.js SITE.courtyard; built in layout.js (site section)');
    case 'pool': {
      const w = { floor: 'pool floor', walls: 'pool wall (tiles)', coping: 'pool coping', water: 'pool water' }[part || (rest === 'water' ? 'water' : 'floor')] || 'pool';
      return out(w, 'data.js SITE.pool; built in layout.js (pool section)');
    }
    case 'pergola': return out(PERGOLA[rest] || `pergola '${rest}'`, `data.js SITE.pergolas, id '${rest}'; built in layout.js (pergolas)`);
    case 'car': { const k = D.SITE.cars[+rest]; return out(`parked car ${+rest + 1} of ${D.SITE.cars.length}`, `data.js SITE.cars[${rest}]${k ? ` {color: '${k.color}'}` : ''}; built by car() in layout.js`); }
    case 'furn': {
      const f = D.FURNITURE[+rest]; if (!f) return out(`furniture ${rest}`, `data.js FURNITURE[${rest}]`);
      const type = f.id && BOXES[f.id] ? BOXES[f.id] : TYPE[f.type] || f.type;
      const pos = f.rect ? [(f.rect[0] + f.rect[2]) / 2, (f.rect[1] + f.rect[3]) / 2] : f.x != null ? [f.x, f.y] : [c.X, c.Y];
      const composite = ['livingExtras', 'courtyard', 'slot', 'shelter', 'garden', 'carportFx', 'neFx', 'entranceFx', 'poolFx'].includes(f.type);
      const where = (composite || f.type === 'kitchen') && c.X != null ? at.name : pos[0] != null ? place(pos[0], pos[1], (f.z || f.z0 || 0) + 0.5).name : at.name;
      const label = composite ? `${part || type}, ${where}` : where === type ? `${type}${part ? ': ' + part : ''}` : `${type}, ${where}${part ? ': ' + part : ''}`;
      return out(label, `data.js FURNITURE[${rest}] {type: '${f.type}'${f.id ? `, id: '${f.id}'` : ''}}${composite && part ? `, part '${part}' (${type})` : ''}; built by ${FUNC[f.type] || f.type + '()'} in layout.js`, composite || f.type === 'kitchen' ? label : where === type ? type : `${type}, ${where}`);
    }
    case 'plot': { const [r, k] = rest.split(',').map(Number); return out(`lawn of ${neighbourName(r, k)}`, 'js/site.js neighbourPlots(); built in neighbourhood() in build.js'); }
    case 'house': { const [r, k] = rest.split(',').map(Number); return out(`${part || 'house'} of the ${neighbourName(r, k).replace('plot', 'house')}`, 'js/site.js neighbourPlots(); built in neighbourhood() in build.js'); }
    case 'roadwall': return out('retaining wall along the road', 'built in neighbourhood() in build.js');
    case 'lanes': return out('lane markings on the main road', 'built in neighbourhood() in build.js');
    case 'villa': return out('distant villa on the hillside', 'built in villas() in build.js');
    case 'backdrop': return out(`hillside behind the house: ${part}`, 'built in backdrop() in build.js');
    case 'scenery': return out(`distant view: ${part}`, 'built in scenery() in build.js');
    case 'terrain': return out(part === 'rock face' ? 'rock face (steep ground)' : 'hillside ground', 'built in buildTerrain() in build.js');
    case 'lawn': return out(`lawn (grass), ${at.name}`, 'built in plotGround() in build.js', 'lawn');
    case 'road': return out('road (asphalt)', 'built in buildRoads() in build.js');
    case 'earth': return out('earth under the garage', 'built in buildScene() in build.js');
    case 'sea': return out('sea', 'built in buildScene() in build.js');
    case 'trees': return out(`tree (${part})`, 'built in buildTrees() in build.js');
    case 'tufts of dry grass': return out('tuft of dry grass', 'built in buildTrees() in build.js');
    default: return out(tag || 'unknown', '');
  }
}

// ---- the nearest named pieces to a point (world metres), from layout.boxes ----------------------------------------
// distance from a point to a (possibly turned) box, metres
function boxDist(b, x, y, z) {
  const dx = x - b.cx, dz = z - b.cz, c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;   // into the box's own frame (matches addBox: x' = cx + l.x*cos + l.z*sin)
  const ex = Math.max(Math.abs(lx) - b.sx / 2, 0), ey = Math.max(Math.abs(y - b.cy) - b.sy / 2, 0), ez = Math.max(Math.abs(lz) - b.sz / 2, 0);
  return Math.hypot(ex, ey, ez);
}
// pieces that are not just a wall, floor or the ground, within `within` metres, one per label, nearest first
export function nearest(boxes, x, y, z, within = 0.6, max = 2, skipTag = '', face = {}) {
  const best = new Map();
  for (const b of boxes) {
    if (!b.tag || b.tag === skipTag) continue;
    const kind = b.tag.split(/[:|]/)[0];
    if (STRUCTURAL.has(kind) || kind === 'curtain') continue;
    const d = boxDist(b, x, y, z); if (d > within) continue;
    const e = describe(b.tag, { X: planX(b.cx), Y: planY(b.cz), h: b.cy, ...face });
    const k = e.short; if (!best.has(k) || best.get(k).cm > d * 100) best.set(k, { label: e.short, tag: b.tag, cm: Math.round(d * 100), src: e.src });
  }
  return [...best.values()].sort((p, q) => p.cm - q.cm).slice(0, max);
}
