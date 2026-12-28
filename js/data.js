// All dimensions of the G Blok model live here, as data. Nothing in this file builds geometry.
//
// Plan coordinates are taken from the architect's DXF: centimetres, x = east, y = north (so the
// pool, at y about -2000, is south of the house). Heights are in metres above the ground-floor
// floor (0.00). The builder turns plan (x, y) cm into world (x, z) metres.
//
// Every value is tagged:   [DXF] taken from drawing coordinates   [W] written in the drawing
//                          [E]   an estimate (also listed in README.md)

export const ORIGIN = { x: 7200, y: -900 };       // plan point that becomes the world origin

export const LEVELS = {
  ground: 0.0,
  first: 3.20,          // [W] floor to floor 320
  slab: 0.13,           // [W]
  clear: 3.07,          // [W] clear height
  parapet: 0.25,        // [W] section B up-stand 25
  roofTop1: 6.40,       // first-floor roof top (floor + 320)
  eaves: 3.30,          // [W] living wing eaves 330
  ridgeTop: 4.24,       // [W] living wing ridge 424
  roofThick: 0.15,      // [DXF] roof build-up about 15
  gableOverhang: 25,    // cm [DXF] roof plan 530 wide over 520 of walls
  pool: { depth: 1.4, waterBelowDeck: 0.12, copingUp: 0.02, copingWidth: 20 },   // depth [E]
  bay: -3.40,           // [E] 20 steps x 17 cm
  outsideStep: { count: 20, rise: 0.17, tread: 25 },   // count [W], tread [DXF], rise [E]
  deck: 0.0,
  groundBelowFloor: 0.02, // threshold between floor and outside paving [E]
};

export const PLAYER = { eye: 1.65, radius: 0.25, step: 0.45, walk: 1.7, run: 3.6, height: 1.75 };

// ---------------------------------------------------------------------------------------------
// Walls. rect = [x0, y0, x1, y1] in plan cm. z0/z1 in metres. mat = material name.
// open: openings along the long axis of the wall (a, b = plan cm along that axis).
//   type: window (fixed glass) | slider (half open) | door (open, leaf swung back) | gap
//   sill/top are metres above z0 of the wall's storey. hinge: 'a'|'b', swing: +1|-1 (side of wall)
// ---------------------------------------------------------------------------------------------
const G = LEVELS.ground, F = LEVELS.first, H0 = F, H1 = LEVELS.roofTop1;

export const WALLS = [
  // ---- north shell: NW bedroom, kitchen, hall, mechanical room, NE bedroom, bathroom -------------
  { id: 'n-wall', rect: [6635, 21, 7506, 61], z0: G, z1: H0, mat: 'render' },
  { id: 'nw-west', rect: [6635, -319, 6666, 61], z0: G, z1: H0, mat: 'render' },
  { id: 'nw-south-w', rect: [6635, -319, 6776, -289], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'window', a: 6676, b: 6756, sill: 0, top: 2.60 }] },          // P 80x260
  { id: 'nw-col', rect: [6776, -339, 6806, -289], z0: G, z1: H0, mat: 'render' },
  { id: 'nw-south-e', rect: [6806, -299, 6996, -289], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'door', a: 6883, b: 6973, sill: 0, top: 2.20, hinge: 'a', swing: -1 }] },   // K 90x220
  { id: 'nw-east', rect: [6986, -299, 6996, 21], z0: G, z1: H0, mat: 'render' },
  { id: 'hall-w', rect: [7486, -189, 7496, 21], z0: G, z1: H0, mat: 'render' },
  { id: 'hall-e', rect: [7606, -189, 7620, 21], z0: G, z1: H0, mat: 'render' },
  { id: 'mech-w', rect: [7357, 61, 7397, 281], z0: G, z1: H0, mat: 'render' },
  { id: 'mech-n', rect: [7357, 241, 8042, 281], z0: G, z1: H0, mat: 'render' },
  { id: 'bath-e', rect: [8002, 51, 8042, 281], z0: G, z1: H0, mat: 'render' },
  { id: 'mech-bath', rect: [7617, 51, 7647, 241], z0: G, z1: H0, mat: 'render' },
  { id: 'ne-north', rect: [7606, 21, 8111, 51], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'door', a: 7668, b: 7763, sill: 0, top: 2.20, hinge: 'b', swing: -1 }] }, // to NE bathroom
  { id: 'ne-east', rect: [8081, -319, 8111, 51], z0: G, z1: H0, mat: 'render' },
  { id: 'ne-south', rect: [7761, -307, 8111, -289], clad: [7761, -319, 8111, -307], z0: G, z1: H0, mat: 'render', lintel: 'render',
    open: [{ type: 'slider', a: 7791, b: 8011, sill: 0, top: 2.60, side: 'b', in: 1, curtain: 'white' }] },        // K 220x260

  // ---- living wing (gabled, 420 x 1045 clear) ----------------------------------------------
  { id: 'lw-west', rect: [6776, -1334, 6806, -319], clad: [6756, -1334, 6776, -319], z0: G, z1: LEVELS.eaves, mat: 'render', lintel: 'render',
    open: [{ type: 'slider', a: -724, b: -404, sill: 0, top: 2.80, side: 'a', in: 1, curtain: 'white' },        // K 320x280
           { type: 'window', a: -1160, b: -1142, sill: 0.7, top: 2.5 }] },                                     // tall slit [E]
  { id: 'lw-south', rect: [6756, -1322, 7276, -1314], clad: [6756, -1334, 7276, -1322], z0: G, z1: LEVELS.eaves, mat: 'render', lintel: 'render',
    open: [{ type: 'slider', a: 6806, b: 7226, sill: 0, top: 2.80, side: 'a', in: 1, curtain: 'charcoal' }] },     // K 420x280
  { id: 'lw-east', rect: [7226, -1334, 7256, -704], clad: [7256, -1334, 7276, -704], z0: G, z1: LEVELS.eaves, mat: 'render',
    open: [{ type: 'window', a: -1210, b: -1192, sill: 0.7, top: 2.5 }, { type: 'window', a: -960, b: -942, sill: 0.7, top: 2.5 }] },
  { id: 'chimney-out', rect: [6716, -874, 6756, -744], z0: G, z1: 5.0, mat: 'render' },

  // ---- slot between living wing and the south-east block: window closes its north end --------
  { id: 'slot-n', rect: [7226, -734, 7436, -704], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'window', a: 7276, b: 7386, sill: 0, top: 2.60 }] },                  // P 110x260

  // ---- courtyard glass box ----------------------------------------------------------------
  { id: 'cy-w', rect: [7226, -564, 7256, -289], z0: G, z1: H0, mat: 'frame',
    open: [{ type: 'window', a: -554, b: -319, sill: 0, top: 2.60, clear: true }] },
  { id: 'cy-e', rect: [7406, -564, 7436, -289], z0: G, z1: H0, mat: 'frame',
    open: [{ type: 'window', a: -554, b: -319, sill: 0, top: 2.60, clear: true }] },
  { id: 'cy-n', rect: [7226, -319, 7436, -289], z0: G, z1: H0, mat: 'frame',
    open: [{ type: 'window', a: 7256, b: 7406, sill: 0, top: 2.80, clear: true }] },
  { id: 'cy-s', rect: [7226, -564, 7436, -554], z0: G, z1: H0, mat: 'frame',
    open: [{ type: 'window', a: 7256, b: 7406, sill: 0, top: 2.60, mullion: true, clear: true }] },

  // ---- stair block and entrance ---------------------------------------------------------------
  { id: 'st-north', rect: [7546, -309, 7791, -289], z0: G, z1: H0, mat: 'render' },
  { id: 'st-east', lintel: 'render', rect: [7761, -564, 7791, -309], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'window', a: -504, b: -354, sill: 0, top: 2.80 }] },                  // P 280x150
  { id: 'st-south', rect: [7546, -564, 7791, -544], z0: G, z1: H0, mat: 'render' },
  { id: 'entrance', rect: [7581, -704, 7611, -544], z0: G, z1: H0, mat: 'carport', frame: 'frame', doorMat: 'doorwood',
    open: [{ type: 'door', a: -694, b: -574, sill: 0, top: 2.20, hinge: 'b', swing: -1, strip: 26 }] }, // K 120x220

  // ---- south-east block (ODA-3 bedroom + bathroom), ground floor ------------------------------
  { id: 'oda-n', rect: [7436, -724, 7876, -704], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'door', a: 7441, b: 7531, sill: 0, top: 2.20, hinge: 'a', swing: -1 }] },   // K 90x220
  { id: 'oda-w', rect: [7406, -1264, 7436, -704], z0: G, z1: H0, mat: 'render' },
  { id: 'oda-w-stone', rect: [7386, -1284, 7406, -704], z0: G, z1: H0, mat: 'stone' },
  { id: 'oda-s', rect: [7406, -1264, 7791, -1234], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'slider', a: 7486, b: 7706, sill: 0, top: 2.60, side: 'b', in: 1, curtain: 'white' }] },        // K 220x260
  { id: 'oda-s-stone', lintel: 'render', rect: [7386, -1284, 7811, -1264], z0: G, z1: H0, mat: 'stone',
    open: [{ type: 'gap', a: 7486, b: 7706, sill: 0, top: 2.60 }] },
  { id: 'oda-e', rect: [7761, -1264, 7791, -889], z0: G, z1: H0, mat: 'render' },
  { id: 'oda-e-stone', rect: [7791, -1284, 7811, -879], z0: G, z1: H0, mat: 'stone' },
  { id: 'oda-bath-w', rect: [7546, -939, 7556, -724], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'door', a: -874, b: -794, sill: 0, top: 2.20, hinge: 'b', swing: 1 }] },  // K 80x220
  { id: 'oda-bath-s', rect: [7546, -889, 7856, -879], z0: G, z1: H0, mat: 'render' },
  { id: 'oda-bath-e', rect: [7856, -889, 7876, -704], z0: G, z1: H0, mat: 'render',
    open: [{ type: 'window', a: -869, b: -809, sill: 0, top: 2.60 }] },                  // P 260x60
];

// first floor (+3.20): the same block repeated over the stairs. Coordinates are ground-plan cm.
export const WALLS_FIRST = [
  { id: 'f-st-north', rect: [7406, -319, 7791, -289], z0: F, z1: H1, mat: 'stone' },
  { id: 'f-west', lintel: 'render', rect: [7406, -1264, 7436, -289], z0: F, z1: H1, mat: 'render',
    open: [{ type: 'window', a: -704, b: -574, sill: 0, top: 2.80 }] },                  // P 140x280
  { id: 'f-west-stone', rect: [7386, -1284, 7406, -734], z0: F, z1: H1, mat: 'stone' },
  { id: 'f-st-east', lintel: 'render', rect: [7761, -564, 7791, -319], z0: F, z1: H1, mat: 'stone',
    open: [{ type: 'window', a: -504, b: -354, sill: 0, top: 2.80 }] },                  // P 280x150
  { id: 'f-st-south', rect: [7546, -564, 7761, -544], z0: F, z1: H1, mat: 'render' },
  { id: 'f-oda-n', rect: [7436, -724, 7876, -704], z0: F, z1: H1, mat: 'render',
    open: [{ type: 'door', a: 7441, b: 7531, sill: 0, top: 2.20, hinge: 'a', swing: -1 }] },
  { id: 'f-oda-s', rect: [7406, -1264, 7791, -1234], z0: F, z1: H1, mat: 'render',
    open: [{ type: 'slider', a: 7486, b: 7706, sill: 0, top: 2.60, side: 'b', in: 1, curtain: 'white' }] },        // K 220x260
  { id: 'f-oda-s-stone', lintel: 'render', rect: [7386, -1284, 7811, -1264], z0: F, z1: H1, mat: 'stone',
    open: [{ type: 'gap', a: 7486, b: 7706, sill: 0, top: 2.60 }] },
  { id: 'f-oda-e', rect: [7761, -1264, 7791, -889], z0: F, z1: H1, mat: 'render' },
  { id: 'f-oda-e-stone', rect: [7791, -1284, 7811, -879], z0: F, z1: H1, mat: 'stone' },
  { id: 'f-bath-w', rect: [7546, -939, 7556, -724], z0: F, z1: H1, mat: 'render',
    open: [{ type: 'door', a: -874, b: -794, sill: 0, top: 2.20, hinge: 'b', swing: 1 }] },
  { id: 'f-bath-s', rect: [7546, -889, 7856, -879], z0: F, z1: H1, mat: 'render' },
  { id: 'f-bath-e', rect: [7856, -889, 7876, -704], z0: F, z1: H1, mat: 'render',
    open: [{ type: 'window', a: -869, b: -809, sill: 0, top: 2.60 }] },                  // P 260x60
  { id: 'f-st-pier', rect: [7761, -734, 7876, -704], z0: F, z1: H1, mat: 'render' },
];

// ---------------------------------------------------------------------------------------------
// Slabs, roofs. Regions are unions of rectangles (add) minus rectangles (sub), in plan cm.
// ---------------------------------------------------------------------------------------------
export const FLOORS = [
  // interior floors (walkable, drawn with a floor texture)
  { id: 'ground-floor', mat: 'floor', z: G, walk: true, add: [
      [6666, -289, 8081, 21], [7436, -1234, 7761, -704], [7761, -889, 7876, -704],
      [7397, 21, 7617, 241], [7506, 21, 7606, 61], [7668, 21, 7763, 51], [7581, -694, 7611, -574] ],
    sub: [[7556, -879, 7856, -724], [7647, 51, 8002, 241], [6996, -289, 7606, 21]] },
  { id: 'ground-living', mat: 'travertine', z: G, walk: true, add: [[6806, -1334, 7226, -289], [7226, -704, 7436, -289], [7436, -704, 7581, -289], [7546, -564, 7791, -289], [6996, -289, 7606, 21]], sub: [[7256, -554, 7406, -319]] },
  { id: 'ground-tile', mat: 'tile', z: G, walk: true, add: [[7556, -879, 7856, -724], [7647, 51, 8002, 241]], sub: [] },
  { id: 'first-floor', mat: 'floor', z: F, walk: true, add: [
      [7436, -1234, 7761, -704], [7761, -889, 7876, -704], [7436, -704, 7546, -319] ],
    sub: [[7556, -879, 7856, -724]] },
  { id: 'first-tile', mat: 'tile', z: F, walk: true, add: [[7556, -879, 7856, -724]], sub: [] },
];

// Slab (3.07 .. 3.20) over the ground floor, and the first-floor floor slab; flat roofs sit on top.
export const SLABS = [
  { id: 'low-roof', z: F, add: [
      [6635, -319, 6806, 61], [6806, -289, 8111, 61], [7761, -319, 8111, -289],
      [7226, -704, 7436, -289], [7436, -704, 7581, -289],
      [7357, 21, 8042, 281],
      [7436, -1234, 7876, -704], [7406, -1264, 7436, -704],  // under the first floor
      [7546, -889, 7876, -704] ],
    sub: [[7256, -554, 7406, -319], [7546, -544, 7761, -309]],
    parapetSkipAgainst: ['tower', 'wing'], parapet: { h: 0.25, t: 18, mat: 'coping' } },
  { id: 'tower-roof', z: H1, parapet: { h: 0.07, t: 10, mat: 'capstone' }, add: [[7386, -1284, 7811, -704], [7406, -704, 7546, -289], [7546, -564, 7791, -289],
                                    [7761, -734, 7876, -704], [7811, -889, 7876, -704]], sub: [] },
];
// footprints used to decide where the low roof meets a higher volume (no parapet there)
export const VOLUMES = {
  tower: [[7386, -1284, 7811, -704], [7406, -704, 7546, -289], [7546, -564, 7791, -289]],
  wing: [[6756, -1334, 7276, -289]],
};

// Gabled roof over the living wing
export const GABLE = {
  x0: 6756, x1: 7276,                 // wall outer faces (plan cm)
  y0: -1334, y1: -289,                // south end, north end
  overhang: LEVELS.gableOverhang, // sides, cm; south end overhang below
  southOver: 5, northTo: -294,
  eaves: LEVELS.eaves, ridgeUnder: LEVELS.ridgeTop - 0.157,
  thick: LEVELS.roofThick,
};

// ---------------------------------------------------------------------------------------------
// Stair, U-shaped with winders, 16 risers of 20 cm, same layout on both floors. Plan cm.
// ---------------------------------------------------------------------------------------------
export const STAIR = {
  rise: 0.20, risers: 16,
  well: [7546, -544, 7761, -309],     // [DXF] 215 x 235 incl. landing
  flightA: { y0: -399, y1: -309, x0: 7546, tread: 25, count: 5 },       // steps 1-5, going east
  winders: { x0: 7671, x1: 7761, y0: -534, y1: -309, count: 5 },        // steps 6-10 turning
  flightB: { y0: -534, y1: -444, x1: 7671, tread: 25, count: 5 },       // steps 11-15, going west
};

export const OUTSIDE_STAIR = { x0: 8051, x1: 8171, yBottom: -1475, tread: 25, count: 20, rise: 0.17 };

// ---------------------------------------------------------------------------------------------
// Site
// ---------------------------------------------------------------------------------------------
export const SITE = {
  // rectangular stone walls (garden retaining walls, 50 thick as drawn)
  stoneWalls: [
    { rect: [8171, -1515, 8221, 591], z0: -3.4, z1: 0.9, cap: true },
    // the garage sits under the garden's south-east corner and opens to the EAST, onto the side road
    { rect: [7451, -2151, 7501, -1515], z0: -3.4, z1: -0.35, mat: 'carport' },
    { rect: [7451, -1565, 8051, -1515], z0: -3.4, z1: -0.35, mat: 'carport' },
    { rect: [7451, -2170, 8051, -2151], z0: -3.4, z1: -0.35, mat: 'carport' },
    // the side road east of it: low rubble walls with caps
    { rect: [8171, -1565, 8700, -1515], z0: -3.4, z1: 0.0, cap: true },   // retains the neighbouring plot above
    { rect: [8051, -2190, 8700, -2170], z0: -3.4, z1: -2.0, cap: true },
    { rect: [8131, -1290, 8171, -1240], z0: -3.4, z1: -0.7, cap: true },
    { rect: [8001, -1515, 8051, -975], z0: -3.4, z1: 0.3, rail: 1.1, railLine: true },
    { rect: [6172, -2170, 8051, -2151], z0: 0, z1: 0.4, rail: 1.1 },
    { rect: [6248, -1284, 6298, -319], z0: 0, z1: 0.9 },
    { rect: [6136, -319, 6635, -269], z0: 0, z1: 0.9 },
    { rect: [6168, -1334, 6298, -1284], z0: 0, z1: 0.9 },
  ],
  // sloping stone walls as centre-line polylines [x,y,...], thickness cm
  stonePolylines: [
    { pts: [[6128, -150], [7229, 499], [7917, 591], [8221, 591]], thick: 50, z0: 0, z1: 1.3 },
    { pts: [[6128, -150], [6140, -319], [6155, -1300], [6172, -2165]], thick: 40, z0: 0, z1: 1.0 },
  ],
  deck: [[6756, -1711, 7276, -1334], [6200, -2151, 6436, -1711], [6580, -500, 6756, -430], [7611, -704, 8171, -564], [7791, -564, 8171, -319], [8051, -975, 8171, -704], [7436, -1440, 7846, -1284], [7815, -1284, 7875, -704]],
  paving: [],
  pool: { coping: [6436, -2151, 7276, -1711], water: [6456, -2131, 7256, -1731] },
  bay: { floor: [[7501, -2151, 8051, -1565], [8051, -2170, 8700, -1515], [8051, -1515, 8171, -1475]], z: LEVELS.bay },   // the garage floor and the side road
  forecourt: { x0: 8051, x1: 8700, y0: -2170, y1: -1515 },
  apron: [7451, -2190, 8700, -1515],
  carport: { slab: [7451, -2170, 8051, -1515] },
  plot: [[6128, -150], [7229, 499], [7917, 591], [8221, 591], [8221, -2170], [6172, -2170], [6140, -319]],  // grass outline
  courtyard: { garden: [7256, -554, 7406, -319], top: 0.12 },
  cars: [ { x: 7736, y: -1712, rot: 0, color: '#d8dadd' }, { x: 7736, y: -1954, rot: 0, color: '#3a4a5e' } ],
  pergolas: [
    // living wing: gable-shaped timber frame, two thick posts at the front corners, rafters along the roof line
    { id: 'south-living', type: 'gable', x0: 6756, x1: 7276, yWall: -1334, yFront: -1520, post: 22, postH: 2.55, eave: 2.95, ridge: 3.75, step: 40 },
    // over the entrance, at first-floor slab level (no posts)
    { id: 'entrance', slatsX: [7611, 7881], slatsY: [-704, -564], slatDir: 'y', step: 40, top: 3.19, both: true },
    // cantilevered pergola wrapping the south and east of the tower: beams stick out, no front posts
    { id: 'south-first', slatsX: [7426, 7846], slatsY: [-1440, -1284], slatDir: 'y', step: 40, top: 3.19, fascia: [7426, -1440, 7846, -1426] },
    { id: 'east-first', slatsX: [7811, 7981], slatsY: [-1440, -600], slatDir: 'x', step: 42, top: 3.19, fascia: [7967, -1440, 7981, -600] },
    // the NE bedroom's own pergola, with posts at the front
    { id: 'ne-bedroom', slatsX: [7780, 8020], slatsY: [-480, -319], slatDir: 'y', step: 48, top: 2.85, rafter: 6, rafterH: 0.2, cut: 0.13, fascia: [7780, -494, 8020, -480], posts: [[7790, -475], [8010, -475]] },
  ],
};

// ---------------------------------------------------------------------------------------------
// Furniture. type + placement in plan cm. rot in degrees (multiples of 90). z = storey base.
// ---------------------------------------------------------------------------------------------
export const FURNITURE = [
  // living wing
  { type: 'sofaL', x: 7094, y: -910, rot: 0, bar: [6977, -854, 7212, -770], leg: [7125, -1066, 7212, -854] },
  { type: 'box', rect: [6955, -1090, 7041, -938], z0: 0, z1: 0.40, mat: '#a9825a', collide: true, id: 'coffee-table' },
  { type: 'box', rect: [6910, -1130, 7080, -870], z0: 0, z1: 0.012, mat: '#c8bfae', collide: false, id: 'rug' },
  { type: 'tv', rect: [6806, -1130, 6856, -1000] },
  { type: 'bench', rect: [6806, -1290, 6850, -880], mat: 'travertine', zz: 0.38 },
  { type: 'niche', y0: -1262, y1: -1172 }, { type: 'niche', y0: -985, y1: -895 },
  { type: 'livingExtras' }, { type: 'courtyard' }, { type: 'slot' }, { type: 'shelter' }, { type: 'garden' }, { type: 'carportFx' }, { type: 'neFx' }, { type: 'entranceFx' }, { type: 'poolFx' },
  { type: 'fireplace', rect: [6806, -874, 6866, -744] },
  { type: 'table', x: 7035, y: -458, w: 90, l: 207, dir: 'y', chairs: [-67, 0, 67], chairSide: 40 },
  // kitchen, U-shaped along the north wall
  { type: 'kitchen' },
  // NW bedroom
  { type: 'bed', x: 6790, y: -185, rot: 0, z: 0 },
  { type: 'wardrobe', rect: [6700, -24, 6980, 21], z: 0 },
  // NE bedroom
  { type: 'bed', x: 7960, y: -190, rot: 180, z: 0 },
  { type: 'wardrobe', rect: [7775, -24, 8070, 21], z: 0 },
  // ODA-3 bedroom and bathroom
  { type: 'bed', x: 7655, y: -1100, rot: 180, z: 0 },
  { type: 'wardrobe', rect: [7560, -929, 7756, -889], z: 0 },
  { type: 'bath', rect: [7556, -879, 7856, -724], z: 0, side: 'north' },
  // NE bathroom
  { type: 'bath', rect: [7647, 51, 8002, 241], z: 0, side: 'northNE' },
  // first-floor bedroom and bathroom
  { type: 'bed', x: 7655, y: -1100, rot: 180, z: F },
  { type: 'wardrobe', rect: [7560, -929, 7756, -889], z: F },
  { type: 'bath', rect: [7556, -879, 7856, -724], z: F, side: 'north' },
  // outside
  { type: 'lounger', x: 6320, y: -1790, rot: 90, black: true },
  { type: 'lounger', x: 6330, y: -1900, rot: 90, black: true },
  { type: 'lounger', x: 6905, y: -1450, rot: 0, black: true },
  { type: 'sideTable', x: 7030, y: -1450 },
  { type: 'pendant', x: 7035, y: -458, at: [-67, 0, 67] },
  { type: 'floorLamp', x: 7196, y: -745 },
  { type: 'plant', x: 6840, y: -1295, h: 1.1 },
  { type: 'plant', x: 7190, y: -1295, h: 0.9 },
  { type: 'plant', x: 6835, y: -330, h: 1.0 },
  { type: 'plant', x: 7452, y: -1212, h: 0.9 },
  { type: 'plant', x: 7650, y: -572, h: 1.0 },
  { type: 'plant', x: 7640, y: -700, h: 0.8 },
  { type: 'towel', x: 6320, y: -1790, color: '#4aa9b0', z: 0.3, color2: '#f1e8d6' },
  { type: 'books', x: 6998, y: -1014, z: 0.4, n: 3 },
  { type: 'cat', x: 6840, y: -1688 },
  { type: 'bench', rect: [8123, -640, 8163, -480] },
  { type: 'lantern', x: 7255, y: -1480 },
  { type: 'lantern', x: 6761, y: -1489, hang: 2.9 },
  { type: 'lantern', x: 7261, y: -1489, hang: 2.9 },
  { type: 'lantern', x: 7705, y: -588 },
  { type: 'fruit', x: 7330, y: -12 },
];

// Glass railings, dark metal. a, b = plan points (cm); z = base height, h = height
export const RAILINGS = [
  { id: 'balcony', pts: [[7486, -1264], [7486, -1319], [7706, -1319], [7706, -1264]], z: F, h: 1.05, glass: false },
  { id: 'first-stair', pts: [[7546, -309], [7546, -444]], z: F, h: 1.0, glass: false },
];
export const BALCONY = { rect: [7486, -1319, 7706, -1234], z: F };

// Places the visitor can jump to. x, y plan cm, yaw degrees (0 = north, +90 = west)
export const SPOTS = [
  { id: 'entrance', label: 'Entrance', x: 7900, y: -632, yaw: 90, z: 0 },
  { id: 'living', label: 'Living room', x: 7016, y: -1180, yaw: 180, z: 0 },
  { id: 'kitchen', label: 'Kitchen', x: 7250, y: -150, yaw: 0, z: 0 },
  { id: 'courtyard', label: 'Courtyard', x: 7331, y: -620, yaw: 0, z: 0 },
  { id: 'nw-bedroom', label: 'NW bedroom', x: 6930, y: -240, yaw: 90, z: 0 },
  { id: 'ne-bedroom', label: 'NE bedroom', x: 7650, y: -230, yaw: -90, z: 0 },
  { id: 'oda3', label: 'ODA-3 bedroom', x: 7480, y: -770, yaw: 180, z: 0 },
  { id: 'first', label: 'First floor hall', x: 7490, y: -420, yaw: 180, z: F },
  { id: 'first-bedroom', label: 'First-floor bedroom', x: 7480, y: -940, yaw: 180, z: F },
  { id: 'pool', label: 'Pool', x: 6850, y: -1620, yaw: 180, z: 0 },
  { id: 'parking', label: 'Garage and side road', x: 8300, y: -1850, yaw: 90, z: LEVELS.bay },
];
export const SPAWN = SPOTS[0];

// Where the player may be at all: a box well outside the plot (last line of defence)
export const WORLD_BOUNDS = { x0: 6000, x1: 13950, y0: -7800, y1: 650 };   // out to the main road at the bottom of the site

// Sun, sky, sea
export const SKY = {
  sunDir: [-0.62, 0.52, 0.55],    // from the south-west, afternoon [E]
  sunColor: '#ffe2b8', skyTop: '#2f7fd0', skyHorizon: '#bfe0f2',
};
