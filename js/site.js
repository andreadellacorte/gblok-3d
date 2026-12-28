// The neighbourhood below and beside the house: a 3 x 3 grid of plots (ours is the north-west one), the side road that
// leaves our garage forecourt eastwards and downhill, turns south, and ends on the wide main road along the bottom.
// Pure data and maths in world metres (x east, z south). Every number here is an estimate except where the drawing fixes it:
// the house east of ours starts at plan x 8221 (the shared stone wall), its pool at 8241, its front retaining wall at plan y -1515.
// No three.js in here, so the walk test can use it.
import { ORIGIN } from './data.js';

const wx = (X) => (X - ORIGIN.x) / 100;
const wz = (Y) => -(Y - ORIGIN.y) / 100;

export const SLOPE = 0.085;                       // road fall, metres per metre (about 5 degrees)
export const COLS = [                             // west and east edge of each column (plan x 8221 is the shared wall)
  { x0: wx(6130), x1: wx(8221) },
  { x0: wx(8221), x1: wx(8221 + 2230) },
  { x0: wx(8221 + 2230), x1: wx(8221 + 4460) },
];
export const ROWS = [                             // north and south edge of each row, plan y -1515 is the front retaining wall of the top row
  { z0: wz(591), z1: wz(-1515) },
  { z0: 13.7, z1: 34.7 },
  { z0: 35.7, z1: 56.7 },
];
export const LEVELS = [                           // floor level of each plot, [row][col]; ours is 0
  [0.0, 0.0, -0.8],
  [-7.0, -7.6, -9.0],
  [-8.8, -9.3, -9.7],
];
export const ROAD = {
  xA: wx(8700),                                   // where the flat garage forecourt ends and the road starts to fall
  zN: wz(-1565), zS: wz(-2170),                   // the east-west road (z 6.65 .. 12.7)
  xB0: COLS[2].x1 + 0.5, xB1: COLS[2].x1 + 6.5,    // the road going down
  zC0: 57.7, zC1: 68.0,                           // the main road along the bottom
  xC0: 2, xC1: COLS[2].x1 + 11.5,
};
const xCorner = (ROAD.xB0 + ROAD.xB1) / 2;
export const hA = (x) => -3.4 - SLOPE * (Math.max(ROAD.xA, Math.min(xCorner, x)) - ROAD.xA);
export const hB = (z) => hA(xCorner) - SLOPE * (Math.max(ROAD.zS, z) - ROAD.zS);
export const hC = hB(ROAD.zC0);

// height of the road at (x, z), or null where there is no road (the garage forecourt, x < xA, is handled by the layout)
export function roadY(x, z) {
  const R = ROAD;
  if (x >= R.xA && x <= R.xB1 && z >= R.zN && z <= R.zS) return hA(x);
  if (x >= R.xB0 && x <= R.xB1 && z > R.zS && z < R.zC0) return hB(z);
  if (x >= R.xC0 && x <= R.xC1 && z >= R.zC0 && z <= R.zC1) return hC;
  return null;
}

// Walls that keep visitors on the roads. Each is [x0, z0, x1, z1] and goes from far below to far above any road.
export const ROAD_WALLS = [
  [ROAD.xA, ROAD.zN - 0.5, ROAD.xB1 + 1, ROAD.zN],                  // front retaining wall of the top row, north side of the road
  [ROAD.xA, ROAD.zS, ROAD.xB0 - 0.5, ROAD.zS + 1.0],                // retaining wall of the middle row, south side
  [ROAD.xB1, ROAD.zN - 0.5, ROAD.xB1 + 1, ROAD.zC0 - 1.0],          // east side of the road going down
  [ROAD.xB0 - 0.5, ROAD.zS, ROAD.xB0, ROAD.zC0 - 1.0],              // west side of the road going down
  [ROAD.xC0, ROAD.zC0 - 1.0, ROAD.xB0 - 0.5, ROAD.zC0],             // north side of the main road, west of the junction
  [ROAD.xB1, ROAD.zC0 - 1.0, ROAD.xC1, ROAD.zC0],                   // and east of it
  [ROAD.xC0 - 1, ROAD.zC0 - 1.0, ROAD.xC0, ROAD.zC1 + 0.5],         // west end of the main road
  [ROAD.xC1, ROAD.zC0 - 1.0, ROAD.xC1 + 1, ROAD.zC1 + 0.5],         // east end
  [ROAD.xC0 - 1, ROAD.zC1, ROAD.xC1 + 1, ROAD.zC1 + 0.5],           // south side of the main road: a railing, the sea beyond
];

export const SITE_RECT = { x0: COLS[0].x0 - 4, x1: ROAD.xB1 + 5, z0: ROAD.zN - 1, z1: ROAD.zC1 + 4 };   // terrain is cut to the plots and roads inside this

// the level of the plots or the road at (x, z), for lowering the ground under them
export function siteTop(x, z) {
  const r = roadY(x, z); if (r != null) return r;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const c = COLS[j], w = ROWS[i];
    if (x >= c.x0 - 1 && x <= c.x1 + 1 && z >= w.z0 - 1 && z <= w.z1 + 1) return LEVELS[i][j];
  }
  return null;
}

// the eight neighbouring plots, with the cell of our own left out
export function neighbourPlots() {
  const out = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i === 0 && j === 0) continue;
    out.push({ row: i, col: j, x0: COLS[j].x0, x1: COLS[j].x1, z0: ROWS[i].z0, z1: ROWS[i].z1, level: LEVELS[i][j] });
  }
  return out;
}
