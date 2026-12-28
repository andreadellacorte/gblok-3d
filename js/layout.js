// Turns the data in data.js into plain lists: boxes to draw, colliders, walkable surfaces,
// and a few special primitives. No three.js in here, so the walk test can run it under node.
import * as D from './data.js';
import * as S from './site.js';

const { LEVELS: L } = D;
export const px = (X) => (X - D.ORIGIN.x) / 100;      // plan x (cm) -> world x (m)
export const pz = (Y) => -(Y - D.ORIGIN.y) / 100;     // plan y (cm) -> world z (m), north is -z
export const planX = (x) => x * 100 + D.ORIGIN.x;
export const planY = (z) => -z * 100 + D.ORIGIN.y;

// height of the road forecourt in front of the carport: flat, then rising gently (stepped in 20 cm slices)
export function forecourtZ() { return D.LEVELS.bay; }   // the side road is flat
export function buildLayout() {
  // every box and primitive carries a tag saying which element of the data it belongs to (read by js/places.js and the notes tool):
  // 'wall:nw-south-w', 'step:9', 'furn:0|cushions' ... Geometry is merged per material later, the tag survives as a vertex attribute.
  let cur = '', base = '';
  const tagged = (arr) => { const push = arr.push.bind(arr); arr.push = (...xs) => { for (const x of xs) if (x && x.tag === undefined) x.tag = cur; return push(...xs); }; return arr; };
  const tag = (t) => { cur = base = t; };            // a whole element
  const part = (p) => { cur = base + '|' + p; };     // a named part of the current element (the mattress of a bed)
  const boxes = tagged([]);      // {cx,cy,cz,sx,sy,sz,ry,mat,cast,recv}
  const glass = tagged([]);      // same shape
  const colliders = [];  // {cx,cz,hx,hz,rot,y0,y1,kind}
  const walk = [];       // {x0,z0,x1,z1,top,kind}   top surfaces you can stand on
  const prims = tagged([]);      // cylinders, spheres, gable roof etc
  const lights = [];
  const named = {};      // stable ids for every light, blind and slider, so something outside the scene can switch them later
  let nLantern = 0;

  // ---- primitives --------------------------------------------------------------------------
  // axis-aligned box in world metres
  function boxW(mat, x0, x1, y0, y1, z0, z1, o = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const b = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: (z0 + z1) / 2, sx: x1 - x0, sy: y1 - y0, sz: z1 - z0,
      ry: 0, mat, cast: o.cast !== false, recv: o.recv !== false, bev: 0 };
    (o.glass ? glass : boxes).push(b);
    if (o.collide) {
      // low obstacles (beds, planters, tables) must still stop you: raise their collider to 1.1 m
      const tall = ['furn', 'car', 'garden', 'post'].includes(o.collide) ? Math.max(y1, y0 + 1.1) : y1;
      colliders.push({ cx: b.cx, cz: b.cz, hx: b.sx / 2, hz: b.sz / 2, rot: 0, y0, y1: tall, kind: o.collide });
    }
    if (o.walk) walk.push({ x0, z0, x1, z1, top: y1, kind: o.walk });
    return b;
  }
  // plan rectangle (cm) with heights in metres
  function B(mat, rect, y0, y1, o = {}) {
    const [X0, Y0, X1, Y1] = rect;
    return boxW(mat, px(X0), px(X1), y0, y1, pz(Y1), pz(Y0), o);
  }
  // rotated slab along a plan segment (cm): used for the sloping garden walls
  function segBox(mat, A, Bp, thick, y0, y1, o = {}) {
    const ax = px(A[0]), az = pz(A[1]), bx = px(Bp[0]), bz = pz(Bp[1]);
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(-(bz - az), bx - ax); // rotation about y
    const b = { cx: (ax + bx) / 2, cy: (y0 + y1) / 2, cz: (az + bz) / 2, sx: len + thick / 100, sy: y1 - y0, sz: thick / 100, ry: ang, mat, cast: true, recv: true };
    boxes.push(b);
    colliders.push({ cx: b.cx, cz: b.cz, hx: b.sx / 2, hz: b.sz / 2, rot: ang, y0, y1, kind: o.collide || 'site' });
  }

  // ---- regions (union of rects minus rects) via coordinate compression ------------------------
  function region(add, sub) {
    const xs = new Set(), ys = new Set();
    for (const r of [...add, ...sub]) { xs.add(r[0]); xs.add(r[2]); ys.add(r[1]); ys.add(r[3]); }
    const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
    const inRect = (r, x, y) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
    const cell = (i, j) => {
      if (i < 0 || j < 0 || i >= X.length - 1 || j >= Y.length - 1) return false;
      const x = (X[i] + X[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2;
      return add.some((r) => inRect(r, x, y)) && !sub.some((r) => inRect(r, x, y));
    };
    const grid = [];
    for (let i = 0; i < X.length - 1; i++) { grid.push([]); for (let j = 0; j < Y.length - 1; j++) grid[i].push(cell(i, j)); }
    return { X, Y, grid, has: (i, j) => (i >= 0 && j >= 0 && i < X.length - 1 && j < Y.length - 1 ? grid[i][j] : false) };
  }
  // merge cells into rectangles: join runs along y per column, then identical neighbouring columns
  function regionRects(reg) {
    const cols = [];
    for (let i = 0; i < reg.X.length - 1; i++) {
      let j = 0;
      while (j < reg.Y.length - 1) {
        if (!reg.grid[i][j]) { j++; continue; }
        let k = j; while (k + 1 < reg.Y.length - 1 && reg.grid[i][k + 1]) k++;
        cols.push({ i0: i, i1: i + 1, j0: j, j1: k + 1 }); j = k + 1;
      }
    }
    // merge columns with same j span
    const out = [];
    for (const c of cols) {
      const m = out.find((o) => o.j0 === c.j0 && o.j1 === c.j1 && o.i1 === c.i0);
      if (m) m.i1 = c.i1; else out.push({ ...c });
    }
    return out.map((o) => [reg.X[o.i0], reg.Y[o.j0], reg.X[o.i1], reg.Y[o.j1]]);
  }
  function regionEdges(reg) { // boundary edges with outward cell centre
    const e = [];
    for (let i = 0; i < reg.X.length - 1; i++) for (let j = 0; j < reg.Y.length - 1; j++) {
      if (!reg.grid[i][j]) continue;
      const x0 = reg.X[i], x1 = reg.X[i + 1], y0 = reg.Y[j], y1 = reg.Y[j + 1];
      if (!reg.has(i - 1, j)) e.push({ x0, y0, x1: x0, y1, nx: -1, ny: 0 });
      if (!reg.has(i + 1, j)) e.push({ x0: x1, y0, x1, y1, nx: 1, ny: 0 });
      if (!reg.has(i, j - 1)) e.push({ x0, y0, x1, y1: y0, nx: 0, ny: -1 });
      if (!reg.has(i, j + 1)) e.push({ x0, y0: y1, x1, y1, nx: 0, ny: 1 });
    }
    return e;
  }
  const inAny = (rects, x, y) => rects.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3]);

  // ---- walls -----------------------------------------------------------------------------------
  const wallMatSolid = (m) => m;
  const lowReg = region(D.SLABS[0].add, D.SLABS[0].sub), towerReg = region(D.SLABS[1].add, D.SLABS[1].sub);
  const inReg = (reg, X, Y) => { for (let i = 0; i < reg.X.length - 1; i++) for (let j = 0; j < reg.Y.length - 1; j++) if (reg.grid[i][j] && X > reg.X[i] && X < reg.X[i + 1] && Y > reg.Y[j] && Y < reg.Y[j + 1]) return true; return false; };
  function wall(w0) {
    // a wall that carries a slab stops at the slab's underside, so no two surfaces share the same height
    const cxw = (w0.rect[0] + w0.rect[2]) / 2, cyw = (w0.rect[1] + w0.rect[3]) / 2;
    let w = w0;
    if (w0.z1 === D.LEVELS.first && inReg(lowReg, cxw, cyw)) w = { ...w0, z1: w0.z1 - L.slab };
    else if (w0.z1 === D.LEVELS.roofTop1 && inReg(towerReg, cxw, cyw)) w = { ...w0, z1: w0.z1 - L.slab };
    tag('wall:' + w.id);
    const [X0, Y0, X1, Y1] = w.rect;
    const axisX = (X1 - X0) >= (Y1 - Y0);
    const A0 = axisX ? X0 : Y0, A1 = axisX ? X1 : Y1, T0 = axisX ? Y0 : X0, T1 = axisX ? Y1 : X1;
    const mk = (a0, a1, t0 = T0, t1 = T1) => (axisX ? [a0, t0, a1, t1] : [t0, a0, t1, a1]);
    const ops = (w.open || []).map((o) => ({ ...o, a: Math.min(o.a, o.b), b: Math.max(o.a, o.b) })).sort((p, q) => p.a - q.a);
    const z0 = w.z0, z1 = w.z1;
    const solid = (a0, a1, y0, y1, m = w.mat) => { if (a1 - a0 > 0.01 && y1 - y0 > 0.001) B(m, mk(a0, a1), y0, y1, { collide: 'wall' }); };
    let cur = A0;
    for (const o of ops) {
      solid(cur, o.a, z0, z1);
      if (o.sill > 0) solid(o.a, o.b, z0, z0 + o.sill);
      if (z0 + o.top < z1) { if (w.lintel) { const bt = Math.min(z1, z0 + o.top + 0.45); solid(o.a, o.b, z0 + o.top, bt, w.lintel); solid(o.a, o.b, bt, z1); } else solid(o.a, o.b, z0 + o.top, z1); }
      opening(w, o, mk, axisX, A0, A1, T0, T1);
      cur = o.b;
    }
    solid(cur, A1, z0, z1);
  }
  const FR = 'frame';
  const glassCollider = (mk, a0, a1, t, d, y0, y1) => { const r = mk(a0, a1, t - d, t + d), x0 = px(r[0]), x1 = px(r[2]), z0 = pz(r[3]), z1 = pz(r[1]); colliders.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, rot: 0, y0, y1, kind: 'glass' }); };
  function opening(w, o, mk, axisX, A0, A1, T0, T1) {
    cur = o.type === 'gap' ? base : o.type + ':' + w.id;
    const z0 = w.z0 + o.sill, z1 = w.z0 + o.top;
    const tm = (T0 + T1) / 2, th = T1 - T0;
    const bar = 4.5; // frame bar width, cm
    const tr = (t0, t1) => [t0, t1];
    const fr = (a0, a1, y0, y1, t0 = tm - 3, t1 = tm + 3, col = FR) => B(col, mk(a0, a1, t0, t1), y0, y1, { cast: true });
    const gl = (a0, a1, y0, y1, t = tm, d = 1.2, collide = true) => o.clear ? glassCollider(mk, a0, a1, t, d, y0, y1) :
      B('glass', mk(a0, a1, t - d, t + d), y0, y1, { glass: true, cast: false, collide: collide ? 'glass' : undefined });
    if (o.type === 'window' || o.type === 'slider') fr(o.a - 2, o.b + 2, z0, z0 + 0.035, T0 - 3, T1 + 3, 'marble');
    if (o.type === 'slider') { const [oa, ob] = o.side === 'a' ? [(o.a + o.b) / 2, o.b] : [o.a, (o.a + o.b) / 2]; B('glassnight', mk(oa, ob, tm - 1, tm + 1), z0, z1, { cast: false });
      named[w.id + '.slider'] = { kind: 'door', open: 0.5, x: px((axisX ? (o.a + o.b) / 2 : tm)), z: pz(axisX ? tm : (o.a + o.b) / 2), y: z0 }; if (o.curtain) named[w.id + '.curtain'] = { kind: 'blind', style: o.curtain, drawn: 0.68 }; }
    if (o.curtain) {
      cur = 'curtain:' + w.id;
      const wid = o.b - o.a, tin = (o.in > 0 ? T1 + 8 : T0 - 8), sg = o.in > 0 ? 3 : -3;
      for (const [c0, c1] of [[o.a + 1, o.a + wid * 0.34], [o.b - wid * 0.34, o.b - 1]]) {
        if (o.curtain === 'charcoal') B({ c: '#3a4552' }, mk(c0, c1 - wid * 0.04, tin + sg * 1.6 - 2, tin + sg * 1.6 + 2), z0 + 0.04, z1 - 0.03, { cast: false });   // charcoal curtain in front of the sheer
        B('curtain', mk(c0 - 6, c1 + 6, tin - sg - 1.2, tin - sg + 1.2), z0 + 0.04, z1 - 0.03, { cast: false });
      }
      B('dark', mk(o.a, o.b, tin - 1.5, tin + 1.5), z1 - 0.03, z1 + 0.01, { cast: false });
    }
    cur = o.type === 'gap' ? base : o.type + ':' + w.id;
    if (o.type === 'window') {
      gl(o.a, o.b, z0, z1);
      fr(o.a, o.a + bar, z0, z1); fr(o.b - bar, o.b, z0, z1);
      fr(o.a, o.b, z0, z0 + 0.05); fr(o.a, o.b, z1 - 0.05, z1);
      if (o.mullion) fr((o.a + o.b) / 2 - 2.5, (o.a + o.b) / 2 + 2.5, z0, z1);
      if (th >= 25) { // reveal on thick walls
        fr(o.a, o.b, z0 - 0.0, z0 + 0.02, T0, T1, 'doorframe');
      }
    } else if (o.type === 'slider') {
      const mid = (o.a + o.b) / 2;
      const [ga, gb] = o.side === 'a' ? [o.a, mid] : [mid, o.b];
      // two panes on two tracks overlapping a little
      const q = (gb - ga) / 2;
      gl(ga, ga + q + 3, z0, z1, tm - 3, 1.0);
      gl(ga + q - 3, gb, z0, z1, tm + 3, 1.0);
      fr(o.a, o.a + bar, z0, z1); fr(o.b - bar, o.b, z0, z1);
      fr(o.a, o.b, z1 - 0.07, z1, tm - 6, tm + 6); fr(o.a, o.b, z0, z0 + 0.03, tm - 6, tm + 6);
      fr(mid - 2.5, mid + 2.5, z0, z1, tm - 6, tm + 6);
      fr(ga + q - 2.5, ga + q + 2.5, z0, z1, tm - 4, tm + 4);
    } else if (o.type === 'door') {
      const fm = w.frame || 'doorframe', bw = w.frame ? 6 : 3;
      fr(o.a, o.a + bw, z0, z1, T0 - 1, T1 + 1, fm); fr(o.b - bw, o.b, z0, z1, T0 - 1, T1 + 1, fm);
      fr(o.a, o.b, z1 - 0.06, z1, T0 - 1, T1 + 1, fm);
      if (o.strip) { const sa = o.hinge === 'a' ? o.b - o.strip : o.a, sb = sa + o.strip; gl(sa + 2, sb - 2, z0, z1 - 0.06); fr(o.hinge === 'a' ? sa : sb - 5, o.hinge === 'a' ? sa + 5 : sb, z0, z1, T0 - 1, T1 + 1, fm); }
      // leaf, swung open 90 degrees against the neighbouring wall
      const wd = (o.b - o.a) - 6 - (o.strip || 0), sw = o.swing || 1;
      const hingeA = o.hinge === 'a';
      const la = hingeA ? o.a + 3 : o.b - 6 - 0, lb = la + 3.5;
      const t0 = sw > 0 ? T1 : T0 - wd, t1 = sw > 0 ? T1 + wd : T0;
      B(w.doorMat || 'door', mk(la, lb, t0, t1), z0, z1 - 0.06, { collide: undefined, cast: true });
    } else if (o.type === 'gap') { /* nothing */ }
    cur = base;
  }
  // walls with a stone skin: a plaster core inside, an outer layer of stone with the same openings left empty
  const withClad = (list) => list.flatMap((w) => w.clad ? [w, { id: w.id + '-clad', rect: w.clad, z0: w.z0, z1: w.z1, mat: 'stone', lintel: w.lintel, open: (w.open || []).map((o) => ({ type: 'gap', a: o.a, b: o.b, sill: o.sill, top: o.top })) }] : [w]);
  withClad(D.WALLS).forEach(wall);
  withClad(D.WALLS_FIRST).forEach(wall);

  // ---- floors and slabs ----------------------------------------------------------------------
  for (const f of D.FLOORS) {
    const reg = region(f.add, f.sub);
    tag('floor:' + f.id);
    for (const r of regionRects(reg)) {
      B({ t: f.mat, b: 'concrete', s: 'concrete' }, r, f.z - 0.4, f.z, { walk: f.walk ? f.id : undefined });
    }
  }
  const ceilings = [];
  const slabRegions = {};
  for (const s of D.SLABS) {
    const reg = region(s.add, s.sub);
    slabRegions[s.id] = reg;
    tag('slab:' + s.id);
    for (const r of regionRects(reg)) {
      B({ t: 'roofgrey', b: 'ceiling', s: 'render' }, r, s.z - L.slab, s.z);
      ceilings.push({ x0: px(r[0]), x1: px(r[2]), z0: pz(r[3]), z1: pz(r[1]), y: s.z - L.slab });
    }
    // parapets
    cur = base = 'parapet:' + s.id;
    const vols = (s.parapetSkipAgainst || []).flatMap((k) => D.VOLUMES[k]);
    for (const e of regionEdges(reg)) {
      const cx = (e.x0 + e.x1) / 2 + e.nx * 5, cy = (e.y0 + e.y1) / 2 + e.ny * 5;
      if (vols.length && inAny(vols, cx, cy)) continue;
      const pp = s.parapet || { h: L.parapet, t: 18, mat: 'coping' }, t = pp.t;
      let r;
      if (e.nx) r = e.nx > 0 ? [e.x0 - t, e.y0, e.x0, e.y1] : [e.x0, e.y0, e.x0 + t, e.y1];
      else r = e.ny > 0 ? [e.x0, e.y0 - t, e.x1, e.y0] : [e.x0, e.y0, e.x1, e.y0 + t];
      B({ t: pp.mat, b: 'render', s: pp.mat === 'capstone' ? 'stone' : 'render' }, r, s.z, s.z + pp.h);
    }
  }

  ceilings.push({ x0: px(6806), x1: px(7226), z0: pz(-289), z1: pz(-1334), y: 3.4 });
  // ---- gabled roof over the living wing --------------------------------------------------------
  {
    const g = D.GABLE;
    tag('roof:gable');
    prims.push({ kind: 'gable',
      x0: px(g.x0 - g.overhang), x1: px(g.x1 + g.overhang), xm: px((g.x0 + g.x1) / 2),
      zS: pz(g.y0 - g.southOver), zN: pz(g.northTo),
      eaves: g.eaves, ridge: g.ridgeUnder, thick: g.thick, slopeX0: px(g.x0), slopeX1: px(g.x1),
      wallS: pz(g.y0), wallS2: pz(g.y0 + 20), wallN: pz(-289), wallN2: pz(-299) });
    // north gable wall (inside the house, over the opening towards the flat ceiling)
    // (triangle handled by the builder together with the south one)
  }

  // ---- stair ------------------------------------------------------------------------------
  const stairBoxes = [];
  function stairBlock(i, rect) {
    const top = i * D.STAIR.rise; tag('step:' + i);
    B({ t: 'stairtop', b: 'concrete', s: 'render' }, rect, 0, top, { collide: 'stair', walk: 'stair' });
    for (const lvl of [0, 1]) {
      if (lvl === 0) continue;
    }
  }
  {
    const S = D.STAIR;
    const A = S.flightA, W = S.winders, Bf = S.flightB;
    for (let i = 1; i <= A.count; i++) stairBlock(i, [A.x0 + (i - 1) * A.tread, A.y0, A.x0 + i * A.tread, A.y1]);
    const wd = (W.y1 - W.y0) / W.count;
    for (let k = 0; k < W.count; k++) stairBlock(6 + k, [W.x0, W.y1 - (k + 1) * wd, W.x1, W.y1 - k * wd]);
    for (let k = 0; k < Bf.count; k++) stairBlock(11 + k, [Bf.x1 - (k + 1) * Bf.tread, Bf.y0, Bf.x1 - k * Bf.tread, Bf.y1]);
  }
  // railing around the stair opening on the first floor, and the balcony
  for (const r of D.RAILINGS) railing(r);
  function railing(r) {
    tag('railing:' + r.id);
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const horiz = Math.abs(a[1] - b[1]) < 1;
      const t = 3;
      const rect = horiz ? [Math.min(a[0], b[0]) - t, a[1] - t, Math.max(a[0], b[0]) + t, a[1] + t]
                         : [a[0] - t, Math.min(a[1], b[1]) - t, a[0] + t, Math.max(a[1], b[1]) + t];
      B('metal', rect, r.z + r.h - 0.04, r.z + r.h, { collide: undefined });
      B('metal', rect, r.z, r.z + 0.05, {});
      const th = horiz ? [rect[0], a[1] - 0.8, rect[2], a[1] + 0.8] : [a[0] - 0.8, rect[1], a[0] + 0.8, rect[3]];
      if (r.glass) B('glass', th, r.z + 0.05, r.z + r.h - 0.04, { glass: true, cast: false });
      else {
        const n = Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 12);
        for (let k = 0; k <= n; k++) {
          const f = k / n, X = a[0] + (b[0] - a[0]) * f, Y = a[1] + (b[1] - a[1]) * f;
          B('metal', [X - 0.8, Y - 0.8, X + 0.8, Y + 0.8], r.z + 0.05, r.z + r.h - 0.04, {});
        }
      }
      // a real collider, 1.1 high
      const c = horiz ? [Math.min(a[0], b[0]) - 4, a[1] - 4, Math.max(a[0], b[0]) + 4, a[1] + 4] : [a[0] - 4, Math.min(a[1], b[1]) - 4, a[0] + 4, Math.max(a[1], b[1]) + 4];
      B('metal', c, r.z, r.z + 0.001, { collide: 'rail', cast: false });
      colliders[colliders.length - 1].y1 = r.z + r.h;
    }
  }
  { // balcony slab (timber)
    const bc = D.BALCONY; tag('balcony');
    B({ t: 'deck', b: 'concrete', s: 'render' }, bc.rect, bc.z - 0.2, bc.z, { walk: 'balcony' });
  }

  // ---- outside stair -----------------------------------------------------------------------------
  {
    const O = D.OUTSIDE_STAIR;
    for (let i = 1; i <= O.count; i++) {
      const y0 = O.yBottom + (i - 1) * O.tread, y1 = y0 + O.tread, top = L.bay + i * O.rise; tag('ostep:' + i);
      B({ t: 'paving', b: 'stone', s: 'stone' }, [O.x0, y0, O.x1, y1], L.bay, top, { collide: 'stair', walk: 'ostair' });
    }
  }

  // ---- site: walls, deck, paving, pool, bay, pergolas ---------------------------------------------
  for (const [wi, w] of D.SITE.stoneWalls.entries()) {
    tag('stonewall:' + wi);
    B(w.mat || { t: 'stonecap', b: 'rubble', s: 'rubble' }, w.rect, w.z0, w.z1, { collide: 'site' });
    if (w.cap) B('capstone', [w.rect[0] - 2, w.rect[1] - 2, w.rect[2] + 2, w.rect[3] + 2], w.z1, w.z1 + 0.07, {});
    if (w.railLine) { const r = w.rect; for (let Y = r[1]; Y <= r[3]; Y += 12) B('metal', [r[0] + 2, Y, r[0] + 3.4, Y + 1.4], w.z1 + 0.05, w.z1 + 0.85, { cast: false }); B('metal', [r[0] + 1.5, r[1], r[0] + 4, r[3]], w.z1 + 0.81, w.z1 + 0.87, {}); B('capstone', [r[0] - 2, r[1], r[2] + 2, r[3]], w.z1, w.z1 + 0.05, {}); }
    if (w.rail) { const r = w.rect; colliders.push({ cx: px((r[0] + r[2]) / 2), cz: pz((r[1] + r[3]) / 2), hx: (r[2] - r[0]) / 200, hz: (r[3] - r[1]) / 200, rot: 0, y0: w.z0, y1: w.rail, kind: 'site' }); }
  }
  for (const [pi, p] of D.SITE.stonePolylines.entries()) {
    tag('stonepoly:' + pi);
    for (let i = 0; i < p.pts.length - 1; i++) segBox({ t: 'stonecap', b: 'rubble', s: 'rubble' }, p.pts[i], p.pts[i + 1], p.thick, p.z0, p.z1);
  }
  for (const [di, r] of D.SITE.deck.entries()) { tag('deck:' + di); B({ t: 'deck', b: 'concrete', s: 'timber' }, r, -0.14, L.deck, {}); }
  tag('paving'); for (const r of D.SITE.paving) B({ t: 'paving', b: 'concrete', s: 'stone' }, r, -0.14, -0.01, {});
  { // garage floor and side road, dark blue-grey zigzag pavers
    for (const [bi, r] of D.SITE.bay.floor.entries()) { tag('bayfloor:' + bi); B({ t: 'zigzag', b: 'concrete', s: 'concrete' }, r, D.SITE.bay.z - 0.3, D.SITE.bay.z, {}); }
  }
  { // courtyard garden bed
    const c = D.SITE.courtyard; tag('courtyard-bed');
    B({ t: 'pebbles', b: 'concrete', s: 'rubble' }, c.garden, 0, c.top, { collide: 'garden' });
  }
  { // pool
    const p = D.SITE.pool, [cx0, cy0, cx1, cy1] = p.coping, [wx0, wy0, wx1, wy1] = p.water;
    const dep = L.pool.depth; tag('pool:floor');
    B('pooltile', [wx0, wy0, wx1, wy1], -dep - 0.2, -dep, {});
    part('walls');
    // shell walls: four slabs between coping and water edge
    B('pooltile', [cx0, cy0, wx0, cy1], -dep, 0, { collide: undefined });
    B('pooltile', [wx1, cy0, cx1, cy1], -dep, 0, {});
    B('pooltile', [wx0, cy0, wx1, wy0], -dep, 0, {});
    B('pooltile', [wx0, wy1, wx1, cy1], -dep, 0, {});
    // coping plates
    part('coping');
    const cp = L.pool.copingUp;
    B('coping', [cx0, cy0, wx0, cy1], 0, cp, {}); B('coping', [wx1, cy0, cx1, cy1], 0, cp, {});
    B('coping', [wx0, cy0, wx1, wy0], 0, cp, {}); B('marble', [wx0, wy1, wx1, cy1], 0, cp, {});
    part('water');
    prims.push({ kind: 'water', x0: px(wx0), x1: px(wx1), z0: pz(wy1), z1: pz(wy0), y: -L.pool.waterBelowDeck });
    // keep people out of the water: an invisible block, 0.9 high
    colliders.push({ cx: px((wx0 + wx1) / 2), cz: pz((wy0 + wy1) / 2), hx: (wx1 - wx0) / 200, hz: (wy1 - wy0) / 200, rot: 0, y0: -dep, y1: 0.95, kind: 'pool' });
  }

  // pergolas
  const slat = (mat, rect, top, h = 0.15, rev = false, cut = 0.07) => { // a slat cut at an angle at its free end (b); a is the end that sits in the wall
    const [x0, y0, x1, y1] = rect, alongX = (x1 - x0) > (y1 - y0), w = Math.min(x1 - x0, y1 - y0) / 100, yy = top - h / 2;
    let A, Bp;
    if (alongX) { A = [px(x0), yy, pz((y0 + y1) / 2)]; Bp = [px(x1), yy, pz((y0 + y1) / 2)]; } else { A = [px((x0 + x1) / 2), yy, pz(y0)]; Bp = [px((x0 + x1) / 2), yy, pz(y1)]; }
    if (rev) [A, Bp] = [Bp, A];
    prims.push({ kind: 'beam', a: A, b: Bp, w, h, mat, cut });
  };
  const beam = (a, b2, w, h, mat = 'timber') => prims.push({ kind: 'beam', a, b: b2, w, h, mat });
  for (const pg of D.SITE.pergolas) {
    tag('pergola:' + pg.id);
    if (pg.type === 'gable') { gablePergola(pg); continue; }
    const top = pg.top;
    if (pg.slatDir === 'x') {
      const n = Math.floor((pg.slatsY[1] - pg.slatsY[0]) / pg.step);
      for (let i = 0; i <= n; i++) { const y = pg.slatsY[0] + 4 + i * ((pg.slatsY[1] - pg.slatsY[0] - 8) / n); slat('timber', [pg.slatsX[0] - 5, y - 4, pg.slatsX[1], y + 4], top, 0.17); }
    } else if (pg.slatDir === 'y') {
      const n = Math.floor((pg.slatsX[1] - pg.slatsX[0]) / pg.step);
      for (let i = 0; i <= n; i++) { const x = pg.slatsX[0] + 4 + i * ((pg.slatsX[1] - pg.slatsX[0] - 8) / n); if (pg.both) slat('timber', [x - 4, pg.slatsY[0] - 5, x + 4, pg.slatsY[1] + 5], top, 0.17, false, 0); else slat('timber', [x - (pg.rafter || 4), pg.slatsY[0], x + (pg.rafter || 4), pg.slatsY[1] + 5], top, pg.rafterH || 0.17, true, pg.cut || 0.07); }
    }
    if (pg.fascia) B('timber', pg.fascia, top - 0.05, top + 0.12, {});
    for (const p of pg.posts || []) B('timberV', [p[0] - 7, p[1] - 7, p[0] + 7, p[1] + 7], 0, top - 0.17, { collide: 'post' });
  }
  function gablePergola(pg) {
    const xm = (pg.x0 + pg.x1) / 2, P = (X, Y, Z) => [px(X), Z, pz(Y)], ps = pg.post;
    for (const X of [pg.x0 + 2, pg.x1 - ps - 2]) B('timberV', [X, pg.yFront - ps, X + ps, pg.yFront], 0, pg.postH + 0.2, { collide: 'post' });
    B('timber', [pg.x0 + 2, pg.yFront - 12, pg.x1 - 2, pg.yFront], pg.postH, pg.postH + 0.2, {});
    for (let y = pg.yFront; y <= pg.yWall + 1; y += pg.step) {
      const thick = y === pg.yFront ? 0.2 : 0.14, yy = Math.min(y, pg.yWall);
      beam(P(pg.x0 + 2, yy - 6, pg.eave), P(xm, yy - 6, pg.ridge), thick, 0.18); beam(P(pg.x1 - 2, yy - 6, pg.eave), P(xm, yy - 6, pg.ridge), thick, 0.18);
    }
    beam(P(xm, pg.yFront - 6, pg.ridge), P(xm, pg.yWall, pg.ridge), 0.18, 0.2);
    for (const X of [pg.x0 + 12, pg.x1 - 12]) beam(P(X, pg.yFront - 6, pg.eave - 0.12), P(X, pg.yWall, pg.eave - 0.12), 0.18, 0.22);
    B('timber', [xm - 7, pg.yFront - 12, xm + 7, pg.yFront], pg.postH + 0.2, pg.ridge - 0.1, {});
  }

  // cars
  for (const [ci, c] of D.SITE.cars.entries()) { tag('car:' + ci); car(c); }
  function car(c) {
    const lx = 2.25, lz = 0.9, x = px(c.x), z = pz(c.y), y0 = D.LEVELS.bay;
    boxW({ c: c.color }, x - lx, x + lx, y0 + 0.25, y0 + 0.75, z - lz, z + lz, { collide: 'car' });
    boxW({ c: c.color }, x - 0.55, x + 1.35, y0 + 0.75, y0 + 1.0, z - 0.8, z + 0.8, {});
    boxW('glass', x - 0.6, x + 1.4, y0 + 0.78, y0 + 1.38, z - 0.78, z + 0.78, { glass: true, cast: false });
    boxW({ c: c.color }, x - 0.6, x + 1.4, y0 + 1.38, y0 + 1.44, z - 0.8, z + 0.8, {});
    for (const wx of [-1.4, 1.4]) for (const wz of [-0.85, 0.85]) prims.push({ kind: 'cyl', axis: 'z', x: x + wx, z: z + wz, y: y0 + 0.33, r: 0.33, h: 0.22, mat: 'tyre', seg: 14 });
  }

  // ---- furniture ---------------------------------------------------------------------------------
  const tf = (x, y, rot) => (u, v) => { // local cm -> plan cm
    switch (rot) {
      case 90: return [x - v, y + u];
      case 180: return [x - u, y - v];
      case 270: return [x + v, y - u];
      default: return [x + u, y + v];
    }
  };
  function lbox(T, mat, u0, v0, u1, v1, z0, z1, o = {}) {
    const a = T(u0, v0), b = T(u1, v1);
    return B(mat, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], z0, z1, o);
  }
  const fabric = { cream: '#e9e1d2', sand: '#c9b79c', terracotta: '#b4694a', olive: '#7d8160', grey: '#6d6f72', navy: '#2f3d52' };
  const mat = (c) => ({ c });
  function bed(f) {
    const T = tf(f.x, f.y, f.rot), z = f.z || 0, Lb = 205, W = 165, hw = W / 2;
    const col = f.rot === 180 ? fabric.terracotta : fabric.olive;
    part('base');
    lbox(T, 'woodlight', -Lb / 2, -hw, Lb / 2, hw, z, z + 0.28, { collide: 'furn' });                  // base
    part('mattress');
    lbox(T, mat(fabric.cream), -Lb / 2 + 4, -hw + 3, Lb / 2 - 3, hw - 3, z + 0.28, z + 0.5);            // mattress
    part('throw');
    lbox(T, mat(col), -20, -hw + 2, Lb / 2 - 1, hw - 2, z + 0.5, z + 0.54);                            // throw
    part('pillows');
    lbox(T, mat('#f6f2ea'), -Lb / 2 + 8, -hw + 10, -Lb / 2 + 45, -8, z + 0.5, z + 0.62);                // pillows
    lbox(T, mat('#f6f2ea'), -Lb / 2 + 8, 8, -Lb / 2 + 45, hw - 10, z + 0.5, z + 0.62);
    part('headboard');
    lbox(T, 'woodlight', -Lb / 2 - 8, -hw - 6, -Lb / 2, hw + 6, z, z + 1.05, { collide: 'furn' });      // headboard
    for (const s of [-1, 1]) {
      part('bedside table');
      lbox(T, 'woodlight', -Lb / 2 - 8 + 0, s * (hw + 30) - 22, -Lb / 2 + 34, s * (hw + 30) + 22, z, z + 0.45, { collide: 'furn' });
      const lp = T(-Lb / 2 + 12, s * (hw + 30)); part('bedside lamp');
      prims.push({ kind: 'cyl', axis: 'y', x: px(lp[0]), z: pz(lp[1]), y: z + 0.57, r: 0.03, h: 0.24, mat: 'steel', seg: 8 });
      prims.push({ kind: 'cone', x: px(lp[0]), z: pz(lp[1]), y: z + 0.78, r0: 0.08, r1: 0.14, h: 0.2, mat: 'lamp', seg: 14, cast: false });
    }
  }
  function wardrobe(f) {
    B('wardrobe', f.rect, f.z || 0, (f.z || 0) + 2.4, { collide: 'furn' });
    // door lines
    const [x0, y0, x1, y1] = f.rect, n = Math.max(2, Math.round((Math.max(x1 - x0, y1 - y0)) / 55));
    const horiz = (x1 - x0) > (y1 - y0);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (horiz) B('dark', [x0 + (x1 - x0) * t - 0.4, y0 - 0.3, x0 + (x1 - x0) * t + 0.4, y1 + 0.3], (f.z || 0) + 0.02, (f.z || 0) + 2.38, { cast: false });
    }
  }
  function sofaL(f) {
    const col = '#b9a58b', dark = '#9a876e';
    const [bx0, by0, bx1, by1] = f.bar, [lx0, ly0, lx1, ly1] = f.leg;
    part('seat');
    B(mat(col), [bx0, by0, bx1, by1], 0.0, 0.42, { collide: 'furn' });
    B(mat(col), [lx0, ly0, lx1, ly1], 0.0, 0.42, { collide: 'furn' });
    part('backrest');
    B(mat(dark), [bx0, by1 - 18, bx1, by1], 0.42, 0.85, { collide: 'furn' });          // back along the north edge
    B(mat(dark), [lx1 - 18, ly0, lx1, ly1 - 0], 0.42, 0.85, { collide: 'furn' });     // back along the east edge
    part('cushions');
    B(mat('#d9ccb6'), [bx0, by0, lx0 - 1, by1 - 18], 0.42, 0.52, {});
    B(mat('#d9ccb6'), [lx0, ly0, lx1 - 18, by0], 0.42, 0.52, {});
    for (const [x0, x1] of [[bx0 + 6, bx0 + 60], [bx0 + 70, bx0 + 124]]) B(mat('#c4553d'), [x0, by1 - 40, x1, by1 - 18], 0.52, 0.8, {});
  }
  function tv(f) {
    part('unit');
    B('woodlight', f.rect, 0, 0.45, { collide: 'furn' });
    part('screen');
    B('dark', [f.rect[0] + 1, f.rect[1] + 55, f.rect[0] + 6, f.rect[3] - 55], 0.85, 1.42, { cast: false });
  }
  function fireplace(f) {
    const [x0, y0, x1, y1] = f.rect;
    part('chimney breast');
    B('render', f.rect, 0, 3.30, { collide: 'furn' });
    part('hearth');
    B('stone', [x1, y0 + 20, x1 + 35, y1 - 20], 0, 0.14, { collide: undefined });          // hearth
    part('firebox');
    B('dark', [x1, y0 + 30, x1 + 1.5, y1 - 30], 0.15, 0.85, {});                            // firebox
    part('mantel');
    B('timber', [x1 - 1, y0 + 10, x1 + 8, y1 - 10], 1.1, 1.17, {});                         // mantel
    B('flame', [x1 + 0.4, y0 + 52, x1 + 1.8, y1 - 52], 0.18, 0.45, { cast: false });
  }
  function table(f) {
    const w = f.w, l = f.l, x = f.x, y = f.y;
    part('tabletop');
    B('timber', [x - w / 2, y - l / 2, x + w / 2, y + l / 2], 0.72, 0.76, { collide: 'furn' });
    part('table legs');
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) B('dark', [x + sx * (w / 2 - 6) - 2.5, y + sy * (l / 2 - 8) - 2.5, x + sx * (w / 2 - 6) + 2.5, y + sy * (l / 2 - 8) + 2.5], 0, 0.72, {});
    part('chairs');
    for (const off of f.chairs) for (const s of [-1, 1]) {
      const cx = x + s * (w / 2 + 22), cy = y + off;
      B('chair', [cx - 20, cy - 20, cx + 20, cy + 20], 0.42, 0.47, { collide: 'furn' });
      B('chair', [s > 0 ? cx + 14 : cx - 20, cy - 20, s > 0 ? cx + 20 : cx - 14, cy + 20], 0.47, 0.88, {});
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('dark', [cx + a * 16 - 1.5, cy + b * 16 - 1.5, cx + a * 16 + 1.5, cy + b * 16 + 1.5], 0, 0.42, {});
    }
  }
  function kitchen() {
    const c = 'kitchenbase', top = 'travertine'; part('base cabinets and worktop');
    B(c, [6996, -39, 7486, 21], 0, 0.86, { collide: 'furn' }); B(top, [6996, -41, 7486, 21], 0.86, 0.90, {});
    B(c, [6996, -189, 7056, -39], 0, 0.86, { collide: 'furn' }); B(top, [6994, -189, 7058, -39], 0.86, 0.90, {});
    B(c, [7426, -125, 7486, -39], 0, 0.86, { collide: 'furn' }); B(top, [7424, -125, 7488, -39], 0.86, 0.90, {});
    part('fridge');
    B({ c: '#4a4d52' }, [7426, -189, 7486, -125], 0, 2.1, { collide: 'furn' });                      // dark grey fridge
    part('dishwasher');
    B({ c: '#4a4d52' }, [7066, -41, 7126, -38], 0.05, 0.82, { cast: false });                          // dishwasher front
    // fluted oak upper cabinets
    part('upper cabinets and drawer joints');
    { const x0 = 6998, x1 = 7486; B('oak', [x0, -9, x1, 21], 1.45, 2.3, {});       for (let x = x0 + 60; x < x1; x += 60) B('dark', [x, -41.4, x + 0.5, -40.8], 0.04, 0.84, { cast: false });                                             // door joints in the lower fronts
      for (const zz of [0.34, 0.6]) B('dark', [x0 + 240, -41.4, x1 - 60, -40.8], zz, zz + 0.012, { cast: false }); }
    part('hob');
    B({ c: '#15171a' }, [7010, -135, 7056, -73], 0.90, 0.915, { cast: false });                       // black hob
    part('sink');
    B({ c: '#15171a' }, [7215, -33, 7282, -3], 0.895, 0.905, { cast: false });                          // black sink
    part('tap');
    B({ c: '#15171a' }, [7246, 8, 7250, 16], 0.9, 1.18, {});                                           // black tap
    part('splashback');
    B('travertine', [6998, 20, 7486, 21.5], 0.9, 1.45, { cast: false });                               // splashback up to the cabinets
    part('wooden rail and jars');
    B('timber', [7070, 18, 7280, 20.5], 1.2, 1.24, { cast: false });                                    // wooden rail
    ['#d86f50', '#4aa9b0', '#f1c453', '#6f9a6a'].forEach((cl, i) => prims.push({ kind: 'cyl', axis: 'y', x: px(7085 + i * 30), z: pz(11), y: 1.15, r: 0.03, h: 0.07, mat: 'c:' + cl, seg: 8, cast: false }));
  }
  function bath(f) {
    const [x0, y0, x1, y1] = f.rect, z = f.z || 0, s = 0.005; part('vanity');
    B('ceramic', [x0 + 10, y1 - 55, x0 + 120, y1], z + 0.78, z + 0.84, { collide: 'furn' });   // vanity top
    B('woodlight', [x0 + 10, y1 - 52, x0 + 120, y1], z, z + 0.78, { collide: 'furn' });
    part('basin');
    B('basin', [x0 + 35, y1 - 46, x0 + 95, y1 - 10], z + 0.84, z + 0.87, {});
    part('mirror');
    B('mirror', [x0 + 15, y1 - 1.5, x0 + 115, y1], z + 1.1, z + 2.05, { cast: false });
    part('toilet');
    B('ceramic', [x0 + 132, y1 - 70, x0 + 178, y1], z, z + 0.4, { collide: 'furn' });          // WC
    B('ceramic', [x0 + 134, y1 - 20, x0 + 176, y1], z + 0.4, z + 0.95, {});
    const sx0 = x1 - 96, sy1 = y1 - 10; part('shower');
    B('tray', [sx0, y0, x1, sy1], z, z + 0.04, { collide: 'furn' });
    B('glass', [sx0 - 0.8, y0, sx0 + 0.8, sy1], z + 0.04, z + 2.0, { glass: true, cast: false, collide: 'glass' });
    B('steel', [sx0 - 1.5, y0, sx0 + 1.5, y0 + 3], z + 0.04, z + 2.0, {});
    B('steel', [x1 - 14, sy1 - 2, x1 - 8, sy1], z + 1.0, z + 2.1, {});
  }
  function lounger(f) {
    const T = tf(f.x, f.y, f.rot);
    lbox(T, 'woodlight', -100, -30, 100, 30, 0.12, 0.2, { collide: 'furn' });
    const cu = f.black ? '#2c3238' : '#e8e3d8'; lbox(T, mat(cu), -100, -28, 20, 28, 0.2, 0.3);
    lbox(T, mat(cu), 20, -28, 100, 28, 0.2, 0.3);
    lbox(T, 'dark', -98, -28, -92, 28, 0, 0.12); lbox(T, 'dark', 92, -28, 98, 28, 0, 0.12);
  }
  function roundTable(f) {
    prims.push({ kind: 'cyl', axis: 'y', x: px(f.x), z: pz(f.y), y: 0.37, r: 0.55, h: 0.04, mat: 'timber', seg: 20 });
    prims.push({ kind: 'cyl', axis: 'y', x: px(f.x), z: pz(f.y), y: 0.19, r: 0.04, h: 0.38, mat: 'dark', seg: 8 });
    colliders.push({ cx: px(f.x), cz: pz(f.y), hx: 0.55, hz: 0.55, rot: 0, y0: 0, y1: 0.8, kind: 'furn' });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4, cx = px(f.x) + Math.cos(a) * 0.95, cz = pz(f.y) + Math.sin(a) * 0.95;
      boxW('chair', cx - 0.2, cx + 0.2, 0.44, 0.48, cz - 0.2, cz + 0.2, {});
      boxW('dark', cx - 0.03, cx + 0.03, 0, 0.44, cz - 0.03, cz + 0.03, {});
      boxW('chair', cx - 0.2 + Math.cos(a) * 0.17, cx + 0.2 + Math.cos(a) * 0.17, 0.48, 0.85, cz - 0.2 + Math.sin(a) * 0.17, cz + 0.2 + Math.sin(a) * 0.17, { cast: false, recv: false }).sx *= 1;
    }
  }
  function tree(f) {
    prims.push({ kind: 'cyl', axis: 'y', x: px(f.x), z: pz(f.y), y: 0.12 + f.h * 0.3, r: 0.07, h: f.h * 0.6, mat: 'bark', seg: 8 });
    for (const [dx, dz, dy, r] of [[0, 0, f.h * 0.8, 0.62], [0.3, 0.12, f.h * 0.66, 0.42], [-0.25, -0.18, f.h * 0.92, 0.4]])
      prims.push({ kind: 'sphere', x: px(f.x) + dx, z: pz(f.y) + dz, y: dy + 0.12, r, mat: 'leaf' });
  }
  function plant(f) {
    prims.push({ kind: 'cyl', axis: 'y', x: px(f.x), z: pz(f.y), y: 0.23, r: 0.2, h: 0.46, mat: 'pot', seg: 14 });
    rosette(f.x, f.y, 0.45, 18, 0.95 * (f.h || 1), 0.07, 'c:#4f8a55');
    colliders.push({ cx: px(f.x), cz: pz(f.y), hx: 0.22, hz: 0.22, rot: 0, y0: 0, y1: 1.1, kind: 'furn' });
  }
  function pendant(f) { // three lamps hanging over the table
    f.at.forEach((off, i) => {
      const x = px(f.x), z = pz(f.y + off); named[(f.id || 'living.dining') + '.pendant.' + (i + 1)] = { kind: 'light', x, y: 1.55, z, on: false };
      prims.push({ kind: 'cyl', axis: 'y', x, z, y: 2.15, r: 0.004, h: 1.1, mat: 'dark', seg: 4, cast: false });
      prims.push({ kind: 'cone', x, z, y: 1.7, r0: 0.04, r1: 0.12, h: 0.16, mat: 'lamp', seg: 16, cast: false });
    });
  }
  function floorLamp(f) {
    const x = px(f.x), z = pz(f.y); named['living.floorlamp.1'] = { kind: 'light', x, y: 1.6, z, on: false };
    prims.push({ kind: 'cyl', axis: 'y', x, z, y: 0.01, r: 0.14, h: 0.02, mat: 'dark', seg: 12 });
    prims.push({ kind: 'cyl', axis: 'y', x, z, y: 0.8, r: 0.012, h: 1.6, mat: 'steel', seg: 6 });
    prims.push({ kind: 'cone', x, z, y: 1.62, r0: 0.1, r1: 0.2, h: 0.26, mat: 'lamp', seg: 16, cast: false });
    colliders.push({ cx: x, cz: z, hx: 0.16, hz: 0.16, rot: 0, y0: 0, y1: 1.6, kind: 'furn' });
  }
  const tint = (c) => ({ c });
  function towel(f) { B(tint(f.color), [f.x - 30, f.y - 22, f.x + 30, f.y + 22], f.z || 0.3, (f.z || 0.3) + 0.035, { cast: false }); B(tint(f.color2 || '#f1e8d6'), [f.x - 30, f.y - 22, f.x - 22, f.y + 22], (f.z || 0.3) + 0.035, (f.z || 0.3) + 0.045, { cast: false }); }
  function crate(f) {
    const s = f.s || 50, x0 = f.x - s / 2, y0 = f.y - s * 0.4, x1 = f.x + s / 2, y1 = f.y + s * 0.4, h = s * 0.007, z = f.z || 0;
    B('timber', [x0, y0, x1, y1], z, z + h, { collide: 'furn' });
    for (let k = 0; k < 3; k++) { const zz = z + 0.07 + k * h / 3; B('dark', [x0 - 0.6, y0 - 0.6, x1 + 0.6, y1 + 0.6], zz, zz + 0.012, { cast: false }); }
    if (f.stack) B('timber', [f.x - s * 0.4, f.y - s * 0.3, f.x + s * 0.4, f.y + s * 0.3], z + h, z + h + s * 0.005, { collide: 'furn' });
  }
  function books(f) { const cols = ['#c4694a', '#3f7f8a', '#e0b84a', '#6c8f5a']; let z = f.z; cols.slice(0, f.n || 3).forEach((c, i) => { const h = 0.025 + (i % 2) * 0.01; B(tint(c), [f.x - 14 + i, f.y - 10, f.x + 14 - i, f.y + 10], z, z + h, {}); z += h; }); }
  function lantern(f) { nLantern++; const x = px(f.x), zz = pz(f.y); named['garden.lantern.' + nLantern] = { kind: 'light', x, y: f.hang || 0.2, z: zz, on: false }; const y0 = f.hang ? f.hang : 0; if (f.hang) { prims.push({ kind: 'cyl', axis: 'y', x, z: zz, y: y0 + 0.2, r: 0.004, h: 0.4, mat: 'dark', seg: 4, cast: false }); }
    const yb = f.hang ? y0 - 0.1 : 0.0; prims.push({ kind: 'cyl', axis: 'y', x, z: zz, y: yb + 0.015, r: 0.1, h: 0.03, mat: 'dark', seg: 8 }); prims.push({ kind: 'cyl', axis: 'y', x, z: zz, y: yb + 0.17, r: 0.075, h: 0.27, mat: 'lamp', seg: 8, cast: false });
    prims.push({ kind: 'cone', x, z: zz, y: yb + 0.35, r0: 0.02, r1: 0.11, h: 0.1, mat: 'dark', seg: 8 }); }
  function bench(f) { B('timber', f.rect, 0.43, 0.47, { collide: 'furn' }); const [x0, y0, x1, y1] = f.rect; for (const yy of [y0 + 8, y1 - 8]) B('dark', [x0 + 4, yy - 2, x1 - 4, yy + 2], 0.0, 0.43, { cast: false }); }
  function cat(f) { const x = f.x, y = f.y; const c = '#8d9399', w = '#f2efe6';
    B(tint(c), [x - 7, y - 11, x + 7, y + 8], 0.0, 0.2, {}); B(tint(w), [x - 5, y - 12, x + 5, y - 8], 0.0, 0.17, {});
    prims.push({ kind: 'sphere', x: px(x), z: pz(y - 12), y: 0.27, r: 0.085, mat: tint(c).c ? 'c:' + c : c, squash: 0.95 });
    B(tint(c), [x - 6.5, y - 14, x - 3, y - 12], 0.32, 0.37, {}); B(tint(c), [x + 3, y - 14, x + 6.5, y - 12], 0.32, 0.37, {});
    B(tint('#e8a7a0'), [x - 2, y - 17.5, x + 2, y - 16.5], 0.255, 0.275, { cast: false });
    for (let i = 0; i < 4; i++) B(tint(c), [x + 5 + i * 2.2, y + 6 + i * 2.5, x + 8 + i * 2.2, y + 9 + i * 2.5], 0.0 + i * 0.035, 0.05 + i * 0.045, {});
    for (let i = 0; i < 3; i++) B(tint('#59606a'), [x - 7, y - 8 + i * 5, x + 7, y - 6.5 + i * 5], 0.1, 0.2, { cast: false }); }
  function fruit(f) { prims.push({ kind: 'cone', x: px(f.x), z: pz(f.y), y: 0.94, r0: 0.07, r1: 0.13, h: 0.08, mat: 'c:#e8dcc0', seg: 12 }); [[0, 0], [0.05, 0.03], [-0.04, 0.04]].forEach(([dx, dz], i) => prims.push({ kind: 'sphere', x: px(f.x) + dx, z: pz(f.y) + dz, y: 1.0, r: 0.04, mat: i % 2 ? 'c:#e58a2e' : 'c:#d8553f', squash: 1 })); }

  const rnd2 = (() => { let s = 31337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const leaf = (X, Y, z0, ang, len, w, mat = 'c:#4f8a55') => prims.push({ kind: 'leafcurve', x: px(X), z: pz(Y), y: z0, az: ang, len, w: w * 1.5, mat, bend: 0.55 });   // thin tapering arching leaf
  const rosette = (X, Y, z0, n, len, w, mat) => { for (let k = 0; k < n; k++) leaf(X, Y, z0 + (k % 4) * 0.03, k * 2.399, len * (0.65 + ((k * 37) % 10) / 22), w, mat); };
  const vine = (X, Y, h, spread, n, cols = ['c:#4a7d44', 'c:#5d8f4e', 'c:#3f6e3c'], flower = null) => { // loose leafy climber: clusters of leaf shapes massed around a thin trunk
    beam([px(X), 0, pz(Y)], [px(X) + 0.04, h * 0.75, pz(Y)], 0.06, 0.06, 'bark');
    for (let k = 0; k < n / 3; k++) { const t = rnd2(), zz = 0.3 + t * h, r = spread * (0.3 + 0.7 * Math.sin(t * 3.14)), cx = X + (rnd2() - 0.5) * 2 * r * 100, cy = Y + (rnd2() - 0.5) * 2 * r * 60;
      for (let j = 0; j < 5; j++) prims.push({ kind: 'leafcard', x: px(cx), z: pz(cy), y: zz + (rnd2() - 0.5) * 0.25, az: rnd2() * 6.28, el: -0.7 + rnd2() * 1.1, len: 0.18 + rnd2() * 0.13, w: 0.1 + rnd2() * 0.05, mat: cols[(rnd2() * cols.length) | 0] });
      if (flower && rnd2() < 0.4) prims.push({ kind: 'sphere', x: px(cx), z: pz(cy), y: zz + 0.1, r: 0.04, mat: flower, squash: 0.6 }); }
  };
  const blobAt = (x, y, z, r, mat, sq = 0.85) => prims.push({ kind: 'sphere', x: px(x), z: pz(y), y: z, r, mat, squash: sq });
  const potAt = (x, y, h = 0.45, r = 0.26, col = 'c:#efe6d0') => prims.push({ kind: 'cyl', axis: 'y', x: px(x), z: pz(y), y: h / 2, r, h, mat: col, seg: 14 });
  function bench(f) { B(f.mat || 'timber', f.rect, 0, f.zz || 0.45, { collide: 'furn' }); }
  function niche() { /* drawn by livingExtras */ }
  function livingExtras() {
    const G2 = D.GABLE, xm = px((G2.x0 + G2.x1) / 2), half = (px(G2.x1) - px(G2.x0)) / 2, slope = (G2.ridgeUnder - G2.eaves) / half;
    const under = (x) => G2.ridgeUnder - Math.abs(x - xm) * slope;
    // oak-clad beams in an inverted V, white tie beam is the lintel band over the south glazing
    part('oak roof beams');
    for (const Y of [-440, -690, -940, -1190]) {
      const z = pz(Y), x0 = px(6806), x1 = px(7226);
      beam([x0, under(x0) - 0.08, z], [xm, under(xm) - 0.08, z], 0.2, 0.2, 'oak'); beam([x1, under(x1) - 0.08, z], [xm, under(xm) - 0.08, z], 0.2, 0.2, 'oak');
    }
    part('hanging ceiling lamps');
    for (const Y of [-690, -1190]) { const x = xm, z = pz(Y); prims.push({ kind: 'cyl', axis: 'y', x, z, y: under(x) - 0.3, r: 0.006, h: 0.45, mat: 'lamp', seg: 4, cast: false }); prims.push({ kind: 'sphere', x, z, y: under(x) - 0.6, r: 0.07, mat: 'lamp', squash: 1.1, cast: false }); }
    part('white ledge on the west wall');
    B('render', [6806, -1318, 6830, -300], 3.12, 3.3, {});                                              // white ledge along the top of the west wall
    part('arched niches');
    for (const [y0, y1] of [[-1262, -1172], [-985, -895]]) { B({ c: '#9d9078' }, [6806, y0, 6808, y1], 0.42, 1.85, { cast: false }); prims.push({ kind: 'cyl', axis: 'x', x: px(6807), z: pz((y0 + y1) / 2), y: 1.85, r: 0.45, h: 0.012, mat: 'c:#9d9078', seg: 18, cast: false }); for (const zz of [0.9, 1.4, 1.9]) B('travertine', [6806, y0, 6820, y1], zz, zz + 0.03, { cast: false }); }
    part('recessed TV panel and woven fan');
    B({ c: '#9d9078' }, [6806, -1130, 6809, -1000], 0.5, 1.9, { cast: false });                          // recessed TV panel
    prims.push({ kind: 'cyl', axis: 'x', x: px(6812), z: pz(-1065), y: 2.15, r: 0.2, h: 0.02, mat: 'c:#bfa675', seg: 14, cast: false });   // woven fan above the TV
    part('ribbed fireplace surround and vent');
    B({ c: '#2a2d31' }, [6857, -760, 6860, -858], 0.15, 1.5, { cast: false });                            // ribbed dark surround
    for (let y = -856; y < -762; y += 7) B({ c: '#4a4f55' }, [6860, y, 6861, y + 1.5], 0.2, 1.45, { cast: false });
    B('steel', [6830, -840, 6834, -780], 2.5, 2.7, { cast: false });                                       // vent grille
    // loose props
    part('plant'); plant({ x: 6840, y: -1295, h: 1.4 }); part('floor lamp'); floorLamp({ x: 7196, y: -745 }); part('stool and baskets');
    prims.push({ kind: 'cyl', axis: 'y', x: px(6905), z: pz(-1215), y: 0.22, r: 0.2, h: 0.44, mat: 'c:#f2eee4', seg: 14 });           // boucle stool
    for (const [X, Y] of [[7100, -1180], [7150, -1230]]) { prims.push({ kind: 'cyl', axis: 'y', x: px(X), z: pz(Y), y: 0.22, r: 0.2, h: 0.44, mat: 'c:#b89a62', seg: 12 }); }   // baskets
    colliders.push({ cx: px(6905), cz: pz(-1215), hx: 0.2, hz: 0.2, rot: 0, y0: 0, y1: 1.1, kind: 'furn' });
  }
  function courtyard() {
    const g = D.SITE.courtyard.garden; part('pale rocks');
    for (const [dx, dy, r] of [[-35, -40, 0.3], [30, 20, 0.22], [-10, 60, 0.18], [40, -70, 0.2]]) prims.push({ kind: 'rock', x: px((g[0] + g[2]) / 2 + dx), z: pz((g[1] + g[3]) / 2 + dy), y: 0.12 + r * 0.35, r: r * 1.5, mat: 'c:#e6e0d2', seed: Math.round(dx * 7 + dy) });   // big pale irregular rocks
    part('bare tree');
    const cx = (g[0] + g[2]) / 2 + 10, cy = (g[1] + g[3]) / 2; // bare sculptural dead tree
    const x = px(cx), z = pz(cy);
    beam([x, 0.1, z], [x + 0.1, 1.2, z], 0.12, 0.12, 'bark'); beam([x + 0.1, 1.2, z], [x - 0.3, 2.4, z + 0.2], 0.08, 0.08, 'bark'); beam([x + 0.1, 1.2, z], [x + 0.45, 2.2, z - 0.15], 0.07, 0.07, 'bark'); beam([x - 0.3, 2.4, z + 0.2], [x - 0.6, 3.0, z + 0.1], 0.05, 0.05, 'bark'); beam([x, 1.7, z], [x - 0.5, 1.9, z - 0.4], 0.05, 0.05, 'bark');
  }
  function slot() {
    part('lava-stone bed');
    B({ t: 'lava', b: 'concrete', s: 'rubble' }, [7276, -1334, 7386, -704], -0.05, 0.06, {});
    part('cacti');
    for (const [X, Y, h] of [[7300, -760, 0.9], [7340, -830, 1.3], [7310, -950, 0.7], [7350, -1050, 1.1], [7320, -1180, 0.8]]) { prims.push({ kind: 'cyl', axis: 'y', x: px(X), z: pz(Y), y: h / 2, r: 0.11, h, mat: 'c:#4f8a55', seg: 8 }); prims.push({ kind: 'cyl', axis: 'z', x: px(X) + 0.15, z: pz(Y), y: h * 0.55, r: 0.06, h: 0.3, mat: 'c:#4f8a55', seg: 6 }); }
    part('agave plants');
    for (const [X, Y] of [[7360, -770], [7295, -880], [7355, -990], [7300, -1090], [7350, -1250]]) { rosette(X, Y, 0.05, 16, 0.65, 0.09, 'c:#7c9a72'); }
  }
  function shelter() {
    // north-west corner: a raised rough-stone platform with curved steps, dark red-brown timber posts and beams, a sloping cane roof,
    // tall stone walls behind and on the left that meet at an angle, a wicker lamp, white bougainvillea on the right post, a small
    // pomegranate on the left, and a dark timber deck between it and the house
    const X0 = 6340, X1 = 6580, Y0 = -520, Y1 = -325, xc = (X0 + X1) / 2, ST = { t: 'rubble', b: 'rubble', s: 'rubble' };
    part('stone platform');
    B(ST, [X0, Y0, X1, Y1], 0, 0.42, { collide: 'stair', walk: 'platform' });
    part('curved steps');
    // two curved steps in front: round drums for the look, flat rectangles inside them to walk on
    for (const [r, h, hw] of [[1.5, 0.15, 105], [1.05, 0.3, 75]]) {
      prims.push({ kind: 'cyl', axis: 'y', x: px(xc + 30), z: pz(Y0), y: h / 2, r, h, mat: 'rubble', seg: 20 });
      walk.push({ x0: px(xc + 30 - hw), x1: px(xc + 30 + hw), z0: pz(Y0), z1: pz(Y0 - hw), top: h, kind: 'step' });
    }
    part('stone walls');
    // walls: the back wall (taller on the left, stepping down to the right) and the left wall, slightly splayed so the two meet at an angle
    B('rubble', [X0 - 20, Y1 - 10, X0 + 110, Y1 + 10], 0.42, 3.5, { collide: 'wall' }); B('rubble', [X0 + 110, Y1 - 10, X1 + 30, Y1 + 10], 0.42, 2.7, { collide: 'wall' });
    segBox('rubble', [X0 + 4, Y1], [X0 - 34, Y0 + 40], 20, 0.42, 3.0, { collide: 'wall' });
    // posts and beams in dark red-brown timber: two at the front, the back ones sit in the walls
    part('timber posts, beams and cane roof');
    for (const [x, y] of [[X0 + 14, Y0 + 12], [X1 - 14, Y0 + 12]]) B('timberV', [x - 5, y - 5, x + 5, y + 5], 0.42, 2.62, { collide: 'post' });
    for (const x of [X0 + 20, X1 - 20]) B('timberV', [x - 5, Y1 - 24, x + 5, Y1 - 14], 0.42, 3.05, {});
    const zF = pz(Y0 + 6), zB = pz(Y1 - 8), xl = px(X0 - 5), xr = px(X1 + 8);
    prims.push({ kind: 'beam', a: [xl, 2.6, zF], b: [xr, 2.6, zF], w: 0.1, h: 0.2, mat: 'timberV' });                    // front beam
    prims.push({ kind: 'beam', a: [xl, 3.05, zB], b: [xr, 3.05, zB], w: 0.1, h: 0.2, mat: 'timberV' });                   // back beam
    for (let i = 0; i <= 5; i++) { const x = xl + (xr - xl) * i / 5; prims.push({ kind: 'beam', a: [x, 2.52, zF + 0.1], b: [x, 2.97, zB - 0.1], w: 0.07, h: 0.12, mat: 'timberV' }); }   // rafters slope up to the back
    prims.push({ kind: 'beam', a: [(xl + xr) / 2, 2.7, zF + 0.25], b: [(xl + xr) / 2, 3.17, zB - 0.05], w: (xr - xl) + 0.5, h: 0.07, mat: 'reed' });   // the sloping cane roof
    // wicker lamp, a small pendant
    part('wicker lamp');
    prims.push({ kind: 'cyl', axis: 'y', x: px(xc - 20), z: pz(Y1 - 45), y: 2.7, r: 0.004, h: 0.5, mat: 'dark', seg: 4, cast: false });
    prims.push({ kind: 'sphere', x: px(xc - 20), z: pz(Y1 - 45), y: 2.38, r: 0.17, mat: 'c:#b78a4f', squash: 1.25, cast: false }); named['shelter.lamp'] = { kind: 'light', x: px(xc - 20), y: 2.38, z: pz(Y1 - 45), on: false };
    // planting: white bougainvillea up the right post, a small pomegranate (with two fruit) on the left
    part('bougainvillea and pomegranate');
    vine(X1 - 14, Y0 + 12, 2.6, 0.45, 150, ['c:#4a7a44', 'c:#5b8a4c', 'c:#e9ecdc'], 'c:#f4f4ea');
    { const x = px(X0 - 45), z = pz(Y0 - 35); beam([x, 0, z], [x + 0.05, 1.2, z], 0.06, 0.06, 'bark');
      for (const [dx, dy, dz, r] of [[0, 1.5, 0, 0.5], [0.3, 1.2, 0.15, 0.38], [-0.3, 1.25, -0.1, 0.36], [0.05, 1.85, 0.05, 0.3]]) prims.push({ kind: 'sphere', x: x + dx, z: z + dz, y: dy, r, mat: 'c:#5f9050', squash: 0.8 });
      for (const [dx, dy, dz] of [[0.28, 1.32, 0.42], [-0.35, 1.1, 0.2]]) prims.push({ kind: 'sphere', x: x + dx, z: z + dz, y: dy, r: 0.06, mat: 'c:#b8322b', squash: 1 }); }
    // the dark timber deck between the shelter and the house
    part('timber deck');
    B('deck', [X1 + 30, Y0 - 60, X1 + 170, Y1 + 20], -0.0, 0.05, { walk: 'deck', cast: false });
  }
  function garden() {
    // stepping stones across the west lawn
    part('stepping stones');
    [[6700, -1000], [6660, -1060], [6700, -1130], [6650, -1190], [6580, -1220], [6520, -1180], [6470, -1130], [6420, -1090]].forEach(([x, y]) => B('stonecap', [x - 22, y - 16, x + 22, y + 16], -0.03, 0.012, { cast: false }));
    // ancient olive in a low stone ring, wrapped in string lights
    part('olive tree stone ring');
    const ox = 6330, oy = -1060;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; B({ t: 'stonecap', b: 'rubble', s: 'rubble' }, [ox + Math.cos(a) * 85 - 28, oy + Math.sin(a) * 85 - 28, ox + Math.cos(a) * 85 + 28, oy + Math.sin(a) * 85 + 28], 0, 0.38, { collide: 'garden' }); }
    const x = px(ox), z = pz(oy); part('old olive tree with string lights');
    colliders.push({ cx: x, cz: z, hx: 0.5, hz: 0.5, rot: 0, y0: 0, y1: 2.2, kind: 'furn' });
    beam([x, 0.1, z], [x + 0.25, 1.1, z + 0.1], 0.7, 0.7, 'bark'); beam([x + 0.25, 1.1, z + 0.1], [x - 0.15, 2.2, z - 0.1], 0.5, 0.5, 'bark'); beam([x - 0.15, 2.2, z - 0.1], [x + 0.35, 3.1, z + 0.2], 0.28, 0.28, 'bark'); beam([x + 0.1, 1.5, z], [x - 0.9, 2.5, z - 0.4], 0.2, 0.2, 'bark');
    for (const [dx, dz, dy, r] of [[0.3, 0.2, 3.5, 0.9], [-0.8, -0.4, 2.9, 0.7], [0.9, 0.3, 2.8, 0.6]]) prims.push({ kind: 'sphere', x: x + dx, z: z + dz, y: dy, r, mat: 'c:#6f8f66', squash: 0.7 });
    for (let k = 0; k < 20; k++) { const t = k / 20, a = t * 12; prims.push({ kind: 'sphere', x: x + Math.cos(a) * (0.55 - t * 0.25), z: z + Math.sin(a) * (0.55 - t * 0.25), y: 0.3 + t * 2.7, r: 0.035, mat: 'lamp', squash: 1, cast: false }); }
    // banana plants, yucca, shrubs, climbers and low garden spots
    part('banana plants');
    for (const [X, Y, h] of [[6300, -1200, 1.6], [6290, -900, 1.4], [6330, -860, 1.2]]) { beam([px(X), 0, pz(Y)], [px(X), 1.0 * h, pz(Y)], 0.08, 0.08, 'c:#7a8a50'); rosette(X, Y, 0.9 * h, 12, 1.3 * h, 0.22, 'c:#5c9a4c'); }
    part('yucca plants');
    for (const [X, Y] of [[8130, -600], [8120, -520], [7440, -1530], [8000, -1280]]) rosette(X, Y, 0.1, 26, 1.2, 0.06, 'c:#5a8a48');
    part('round bushes along the south railing');
    for (let X = 6800; X <= 7300; X += 90) blobAt(X, -2128, 0.2, 0.34, 'c:#4f7f4a', 0.9);
    part('climbers');
    vine(7300, -1345, 3.6, 0.55, 330);                                                                   // loose leafy climber in the corner
    vine(7900, -420, 3.0, 1.1, 330, ['c:#4a7a44', 'c:#5b8a4c', 'c:#e9ecdc'], 'c:#f2f2e8'); vine(7990, -420, 2.9, 0.5, 60, ['c:#c43d78', 'c:#4a7a44']);   // white bougainvillea (some magenta behind)
    part('garden path lights');
    for (const [X, Y] of [[6600, -1380], [6900, -1260], [7380, -1500], [6420, -700], [7950, -1100]]) { prims.push({ kind: 'cyl', axis: 'y', x: px(X), z: pz(Y), y: 0.14, r: 0.04, h: 0.28, mat: 'dark', seg: 6 }); prims.push({ kind: 'sphere', x: px(X), z: pz(Y), y: 0.3, r: 0.05, mat: 'lamp', squash: 1, cast: false }); }
    // dracaena by the pool, pomegranate by the shelter
    part('dracaena by the pool');
    for (const [X, Y] of [[7250, -1700], [6470, -1700]]) rosette(X, Y, 0.3, 24, 1.1, 0.055, 'c:#4f8a55');
    part('plant by the east wall'); plant({ x: 8150, y: -600, h: 1.5 });
    // dark metal railing along the south edge of the garden, on the stone wall
    part('south garden railing');
    for (let X = 6200; X <= 8045; X += 12) B('metal', [X, -2162, X + 1.4, -2160], 0.0, 1.0, { cast: false });
    B('metal', [6200, -2163, 8050, -2159], 0.95, 1.0, {});
    // the plaque and planters at the foot of the outside stair
    part('plaque and planters at the foot of the outside stair');
    B('doorwood', [8118, -1510, 8128, -1508], -2.7, -2.0, { cast: false }); B('plaque', [8118.5, -1510.5, 8127.5, -1509.5], -2.65, -2.05, { cast: false }); B('dark', [8122, -1510, 8124, -1508], -3.4, -2.7, {});
    for (const [X, Y] of [[8068, -1545], [8160, -1545]]) { prims.push({ kind: 'cyl', axis: 'y', x: px(X), z: pz(Y), y: -3.4 + 0.25, r: 0.27, h: 0.5, mat: 'c:#efe6d0', seg: 14 }); blobAt(X, Y, -3.4 + 0.8, 0.3, 'c:#4a7a44', 0.9); }
  }
  function entranceFx() { part('door light'); B('dark', [7611, -648, 7617, -620], 2.32, 2.48, {}); B('lamp', [7612, -645, 7617, -623], 2.35, 2.45, { cast: false }); }
  function neFx() {   // the NE bedroom's pergola: bougainvillea over the east end, and a dark downpipe beside the slider
    part('downpipe');
    B('dark', [8074, -321, 8082, -313], 0, 2.8, { cast: false });
    part('bougainvillea over the pergola');
    vine(8066, -440, 3.2, 0.45, 90, ['c:#4a7a44', 'c:#5b8a4c', 'c:#3f6e3c'], 'c:#f4f4ea'); vine(8070, -400, 2.7, 0.3, 24, ['c:#4a7a44', 'c:#c43d78'], 'c:#c43d78');
  }
  function carportFx() {
    const s = D.SITE.carport.slab, bay = L.bay, x1 = s[2];
    // the lawn carries on over the garage: a slab with grass on top and cream render below
    part('garage roof (the lawn above)');
    B({ t: 'grass', b: 'carport', s: 'carport' }, s, -0.35, -0.001, { walk: 'lawn' });
    // the open east face: a cream pier at each end, a shallow beam across, pale stone coping and the railing on top
    part('garage east face (piers, beam, railing)');
    B('carport', [x1 - 20, -2170, x1, -2120], bay, 0, { collide: 'wall' });
    B('carport', [x1 - 20, -1595, x1, -1515], bay, 0, { collide: 'wall' });
    B('carport', [x1 - 20, -2120, x1, -1595], -0.8, 0, {});
    B('capstone', [x1 - 22, -2172, x1 + 2, -1513], 0.0, 0.05, {});
    for (let Y = -2168; Y <= -1516; Y += 12) B('metal', [x1 - 3, Y, x1 - 1.6, Y + 1.4], 0.05, 1.0, { cast: false });
    B('metal', [x1 - 4, -2170, x1 - 0.5, -1515], 0.96, 1.0, {});
    colliders.push({ cx: px(x1 - 2), cz: pz((-2170 - 1515) / 2), hx: 0.04, hz: Math.abs(-2170 + 1515) / 200, rot: 0, y0: 0, y1: 1.1, kind: 'rail' });
    for (let X = 7455; X <= 8048; X += 12) B('metal', [X, -2169, X + 1.4, -2167], 0.05, 1.0, { cast: false });
    B('metal', [7451, -2170, 8051, -2166], 0.96, 1.0, {});
    part('garage sockets and bulb');
    for (const zz of [bay + 1.0, bay + 1.25]) B('black', [7900, -1566.5, 7908, -1565], zz, zz + 0.1, { cast: false });   // two small sockets on the north wall
    prims.push({ kind: 'sphere', x: px(7776), z: pz(-1858), y: -0.45, r: 0.05, mat: 'lamp', squash: 1.2, cast: false });  // one bare bulb on the ceiling
    part('round bushes behind the garage railing');
    for (let Y = -2100; Y <= -1620; Y += 85) blobAt(8030, Y, 0.17, 0.22, 'c:#4f7f4a', 0.9);                                // round clipped bushes behind the railing
    // the long stair: narrowing pillar part way up, step lights on the left edge, a metal gate at the top
    part('outside stair step lights');
    const O = D.OUTSIDE_STAIR;
    for (let i = 2; i <= O.count; i += 3) { const y = O.yBottom + (i - 1) * O.tread + 12; B('lamp', [O.x0 + 1, y, O.x0 + 4, y + 4], L.bay + i * O.rise, L.bay + i * O.rise + 0.09, { cast: false }); }
    const gy = O.yBottom + O.count * O.tread - 8; part('gate at the top of the outside stair');
    B('metal', [O.x0, gy - 2, O.x0 + 4, gy + 2], 0, 1.15, { collide: 'post' }); B('metal', [O.x1 - 4, gy - 2, O.x1, gy + 2], 0, 1.15, { collide: 'post' });
    B('metal', [O.x0 + 4, gy - 58, O.x0 + 6, gy - 56], 0.0, 1.05, {}); B('metal', [O.x0 + 4, gy - 58, O.x0 + 5.4, gy - 2], 0.95, 1.0, {}); B('metal', [O.x0 + 4, gy - 58, O.x0 + 5.4, gy - 2], 0.1, 0.15, {});   // the gate, swung right open against the west wall
  }
  function poolFx() {
    const P = D.SITE.pool.water, wx = (P[0] + P[2]) / 2; part('pool ledge');
    B({ t: 'pooltile', b: 'pooltile', s: 'pooltile' }, [P[0], P[3] - 50, P[2], P[3]], -0.45, -0.38, {});            // ledge along the house side
    part('pool ladder');
    { const lx = px(6446), lz0 = pz(-1880), lz1 = pz(-1930);                                                            // chrome ladder at the west deck
      for (const lz of [lz0, lz1]) { prims.push({ kind: 'cyl', axis: 'y', x: lx + 0.1, z: lz, y: -0.25, r: 0.018, h: 1.3, mat: 'steel', seg: 8, cast: false }); prims.push({ kind: 'cyl', axis: 'x', x: lx - 0.04, z: lz, y: 0.4, r: 0.018, h: 0.28, mat: 'steel', seg: 8, cast: false }); prims.push({ kind: 'cyl', axis: 'y', x: lx - 0.18, z: lz, y: 0.0, r: 0.018, h: 0.8, mat: 'steel', seg: 8, cast: false }); }
      for (const yy of [-0.2, -0.45, -0.7]) prims.push({ kind: 'cyl', axis: 'z', x: lx + 0.1, z: (lz0 + lz1) / 2, y: yy, r: 0.014, h: Math.abs(lz0 - lz1), mat: 'steel', seg: 6, cast: false }); }
    part('pool toys');
    prims.push({ kind: 'torus', x: px(wx + 150), z: pz(-1900), y: -0.1, R: 0.45, r: 0.12, mat: 'c:#f2a6c8' });           // unicorn ring
    [[wx - 120, -1980, '#f2d144'], [wx - 60, -2060, '#4aa9b0'], [wx + 220, -1790, '#d86f50']].forEach(([X, Y, c], i) => prims.push({ kind: 'cyl', axis: i % 2 ? 'x' : 'z', x: px(X), z: pz(Y), y: -0.09, r: 0.035, h: 1.4, mat: 'c:' + c, seg: 8, cast: false }));
    part('parasol');
    prims.push({ kind: 'cone', x: px(6990), z: pz(-1650), y: 2.2, r0: 0.04, r1: 1.2, h: 0.4, mat: 'c:#f1e8d2', seg: 12 }); prims.push({ kind: 'cyl', axis: 'y', x: px(6990), z: pz(-1650), y: 1.0, r: 0.025, h: 2.0, mat: 'dark', seg: 6 });  // cream parasol
  }
  function sideTable(f) { prims.push({ kind: 'cyl', axis: 'y', x: px(f.x), z: pz(f.y), y: 0.3, r: 0.22, h: 0.6, mat: 'c:#c9a56a', seg: 14 }); colliders.push({ cx: px(f.x), cz: pz(f.y), hx: 0.22, hz: 0.22, rot: 0, y0: 0, y1: 1.1, kind: 'furn' }); }
  const dispatch = { neFx, entranceFx, sideTable, niche, livingExtras, courtyard, slot, shelter, garden, carportFx, poolFx, towel, crate, books, lantern, bench, cat, fruit, bed, wardrobe, sofaL, tv, fireplace, table, kitchen, bath, lounger, roundTable, tree, plant, pendant, floorLamp };
  const furnStart = boxes.length;
  for (const [fi, f] of D.FURNITURE.entries()) {
    tag('furn:' + fi);
    if (f.type === 'box') B(f.mat.startsWith('#') ? mat(f.mat) : f.mat, f.rect, f.z0, f.z1, { collide: f.collide ? 'furn' : undefined });
    else dispatch[f.type](f);
  }
  // soften every piece of furniture: chamfered edges
  for (let i = furnStart; i < boxes.length; i++) { const b = boxes[i]; if (Math.min(b.sx, b.sy, b.sz) > 0.06 && b.ry === 0) b.bev = b.sy > 0.4 && b.sx > 0.5 && b.sz > 0.5 ? 0.035 : 0.02; }

  // ---- the gable end walls and the north lintel are added by the builder from the gable prim ----

  // ---- terrain height ---------------------------------------------------------------------------
  // walls along the roads: tall colliders, so nobody can walk off the road or onto the neighbours' land
  for (const [x0, z0, x1, z1] of S.ROAD_WALLS) colliders.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, rot: 0, y0: -60, y1: 60, kind: 'site' });
  const bayRects = D.SITE.bay.floor;
  const water = D.SITE.pool.water;
  const stairBox = [D.OUTSIDE_STAIR.x0, D.OUTSIDE_STAIR.yBottom, D.OUTSIDE_STAIR.x1, D.OUTSIDE_STAIR.yBottom + 500];
  function terrainY(x, z) {
    const X = planX(x), Y = planY(z);
    if (bayRects.some((r) => X >= r[0] && X <= r[2] && Y >= r[1] && Y <= r[3])) return D.SITE.bay.z;
    if (X >= water[0] && X <= water[2] && Y >= water[1] && Y <= water[3]) return -L.pool.depth;
    const r = S.roadY(x, z); if (r != null) return r;
    return 0;
  }

  return { boxes, glass, colliders, walk, prims, lights, named, ceilings, terrainY, region, regionRects,
    spot: (s) => ({ x: px(s.x), z: pz(s.y), y: s.z, yaw: (s.yaw * Math.PI) / 180 }),
    stats: () => ({ boxes: boxes.length, glass: glass.length, colliders: colliders.length, walk: walk.length }) };
}
