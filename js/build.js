// Builds the three.js scene from the layout: static geometry is merged into one mesh per
// material, trees are instanced, one sun casts a static shadow map.
import * as THREE from '../vendor/three/three.module.min.js';
import * as D from './data.js';
import { px, pz, planX, planY, forecourtZ } from './layout.js';
import { makeTextures } from './textures.js';

// ---------------------------------------------------------------------------------------------
// materials: flat cel shading, three tones from the light (shadow, edge, lit)
// ---------------------------------------------------------------------------------------------
const PAL = { // dusty, slightly muted
  carport: '#efe3c6', frame: '#34424f', trim: '#4a5560', doorframe: '#efe6d3', door: '#f3ead7', metal: '#2f3a46', dark: '#2a3340', steel: '#b8c4c8', mirror: '#cfe6e6',
  ceramic: '#f6f0e2', basin: '#ffffff', tray: '#ece6d6', fridge: '#c9d6d6', kitchenupper: '#f1ead9', splash: '#e6dcc6', chair: '#a5774f',
  tyre: '#2c3138', bark: '#6b4c36', leaf: '#5a8a52', lamp: '#ffe6a8', pot: '#c4694a', foliage: '#4f8a55', fabricgrey: '#a9a8a0', black: '#222a33', flame: '#f39a3a',
};
let gradient = null;
function gradientMap() { // 8 texels: away from the sun = dark, a narrow middle band, then fully lit
  if (gradient) return gradient;
  const d = new Uint8Array([120, 120, 120, 120, 175, 255, 255, 255]);
  gradient = new THREE.DataTexture(d, 8, 1, THREE.RedFormat, THREE.UnsignedByteType); gradient.minFilter = gradient.magFilter = THREE.NearestFilter; gradient.needsUpdate = true; return gradient;
}
const ids = new Map();
export const idOf = (key) => { if (!ids.has(key)) ids.set(key, ids.size + 1); return ids.get(key); };

export function createMaterials(renderer, quality) {
  const tex = makeTextures(renderer, quality);
  const cache = new Map();
  const toon = (o) => {
    const noAO = o.noAO; delete o.noAO;
    const m = new THREE.MeshToonMaterial({ gradientMap: gradientMap(), vertexColors: true, side: THREE.DoubleSide, ...o });
    if (!noAO) m.onBeforeCompile = (sh) => { // ambient occlusion from the vertex colours, in three hard steps
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_COLOR\n float aoq = vColor.r; aoq = aoq < 0.7 ? 0.72 : aoq < 0.9 ? 0.88 : 1.0; diffuseColor.rgb *= aoq;\n#endif');
    };
    return m;
  };
  const get = (key) => {
    if (cache.has(key)) return cache.get(key);
    let m;
    if (key === 'glass') { m = new THREE.MeshBasicMaterial({ map: tex.glass.map, transparent: true, depthWrite: false, side: THREE.DoubleSide }); }
    else if (key === 'water') { m = new THREE.MeshBasicMaterial({ map: tex.water.map.clone(), transparent: true, opacity: 0.93 }); m.map.needsUpdate = true; }
    else if (key === 'lamp' || key === 'flame') m = new THREE.MeshBasicMaterial({ color: PAL[key], side: THREE.DoubleSide });
    else if (key.startsWith('c:')) m = toon({ color: key.slice(2) });
    else if (key === 'curtain') { m = new THREE.MeshBasicMaterial({ map: tex.curtain.map, transparent: true, depthWrite: false, side: THREE.DoubleSide }); }
    else if (key === 'ceiling') m = toon({ map: tex.ceiling.map, emissive: new THREE.Color('#6b675e') });
    else if (key === 'glassnight') m = new THREE.MeshBasicMaterial({ color: '#ffd89c', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    else if (tex[key]) m = toon({ map: tex[key].map });
    else if (PAL[key]) m = toon({ color: PAL[key] });
    else { console.warn('unknown material', key); m = new THREE.MeshBasicMaterial({ color: '#ff00ff' }); }
    cache.set(key, m); return m;
  };
  return { get, tex, toon };
}

// ---------------------------------------------------------------------------------------------
// merging, with baked ambient occlusion in vertex colours
// ---------------------------------------------------------------------------------------------
class Batches {
  constructor() { this.m = new Map(); }
  get(key, cast) {
    const k = key + (cast ? '|c' : '|n');
    let b = this.m.get(k);
    if (!b) { b = { key, cast, pos: [], nor: [], uv: [], col: [], idx: [] }; this.m.set(k, b); }
    return b;
  }
}
// ambient occlusion: distance to nearby boxes, evaluated at the vertices of a face that has been
// cut into small cells near its edges (so corners and floor/ceiling junctions darken smoothly)
function makeAO(boxes, quality) {
  const R = 0.55, grid = new Map(), K = (i, j, k) => i * 73856093 ^ j * 19349663 ^ k * 83492791;
  const items = [];
  for (const b of boxes) {
    if (b.glass || Math.min(b.sx, b.sy, b.sz) < 0.03) continue;
    const c = Math.abs(Math.cos(b.ry)), s = Math.abs(Math.sin(b.ry)), hx = (b.sx * c + b.sz * s) / 2, hz = (b.sx * s + b.sz * c) / 2, hy = b.sy / 2;
    const it = { b, min: [b.cx - hx, b.cy - hy, b.cz - hz], max: [b.cx + hx, b.cy + hy, b.cz + hz] };
    items.push(it);
    for (let i = Math.floor((it.min[0] - R) / 2); i <= Math.floor((it.max[0] + R) / 2); i++) for (let j = Math.floor((it.min[1] - R) / 2); j <= Math.floor((it.max[1] + R) / 2); j++) for (let k = Math.floor((it.min[2] - R) / 2); k <= Math.floor((it.max[2] + R) / 2); k++) {
      const key = K(i, j, k); let l = grid.get(key); if (!l) grid.set(key, (l = [])); l.push(it);
    }
  }
  const strength = quality === 'high' ? 0.62 : 0.5;
  return (p, n, self) => {
    const q = [p[0] + n[0] * 0.03, p[1] + n[1] * 0.03, p[2] + n[2] * 0.03];
    const l = grid.get(K(Math.floor(q[0] / 2), Math.floor(q[1] / 2), Math.floor(q[2] / 2)));
    if (!l) return 1;
    let occ = 0;
    for (const it of l) {
      if (it.b === self) continue;
      // boxes that lie entirely behind the face, or are flush with it, cannot shade it
      let behind = false;
      for (let a = 0; a < 3; a++) { if (n[a] > 0.5 && it.max[a] <= p[a] + 1e-3) behind = true; if (n[a] < -0.5 && it.min[a] >= p[a] - 1e-3) behind = true; }
      if (behind) continue;
      let d2 = 0;
      for (let a = 0; a < 3; a++) { const v = q[a] < it.min[a] ? it.min[a] - q[a] : q[a] > it.max[a] ? q[a] - it.max[a] : 0; d2 += v * v; }
      const d = Math.sqrt(d2);
      if (d < R) occ += (1 - d / R) * (1 - d / R);
    }
    return Math.max(0.42, 1 - strength * Math.min(1, occ));
  };
}
const matKey = (m) => (typeof m === 'string' ? m : 'c:' + m.c);
function faceKeys(mat) {
  if (typeof mat === 'string') return Array(6).fill(mat);
  if (mat.c) return Array(6).fill('c:' + mat.c);
  const t = mat.t || mat.s, b = mat.b || mat.s, s = mat.s || mat.t;
  return [s, s, t, b, s, s];
}
const FACES = [ // +x -x +y -y +z -z : normal, tangent axes (u, v), local axis order
  { n: [1, 0, 0], a: 0, u: 2, v: 1, su: 1 }, { n: [-1, 0, 0], a: 0, u: 2, v: 1, su: -1 },
  { n: [0, 1, 0], a: 1, u: 0, v: 2, su: 1 }, { n: [0, -1, 0], a: 1, u: 0, v: 2, su: -1 },
  { n: [0, 0, 1], a: 2, u: 0, v: 1, su: 1 }, { n: [0, 0, -1], a: 2, u: 0, v: 1, su: -1 },
];
function cuts(L, key, quality, dir) {
  if (L < 0.4) return [0, L];
  if (quality !== 'high') return L < 0.8 ? [0, L] : [0, 0.28, L - 0.28, L].filter((v, i, a) => i === 0 || v > a[i - 1] + 0.01);
  const e = L < 1.0 ? [0, 0.14, L - 0.14, L] : [0, 0.1, 0.26, 0.55, L - 0.55, L - 0.26, L - 0.1, L];
  const out = [];
  for (const v of e) if (!out.length || v > out[out.length - 1] + 0.01) out.push(v);
  // fill big middle gaps (floors and ceilings get contact shadows from furniture)
  const fine = key === 'floor' || key === 'tile';
  const step = fine ? 1.0 : 3.0, res = [out[0]];
  for (let i = 1; i < out.length; i++) { const g = out[i] - out[i - 1], n = Math.ceil(g / step); for (let k = 1; k <= n; k++) res.push(out[i - 1] + (g * k) / n); }
  return res;
}
function addBox(bt, b, ao, quality) {
  const keys = faceKeys(b.mat);
  const cr = Math.cos(b.ry), sr = Math.sin(b.ry), h = [b.sx / 2, b.sy / 2, b.sz / 2];
  for (let f = 0; f < 6; f++) {
    const F = FACES[f], bat = bt.get(keys[f], b.cast), base0 = bat.pos.length / 3;
    const Lu = h[F.u] * 2, Lv = h[F.v] * 2;
    const cu = cuts(Lu, keys[f], quality), cv = cuts(Lv, keys[f], quality);
    const useAO = ao && !(keys[f] === 'glass');
    for (let j = 0; j < cv.length; j++) for (let i = 0; i < cu.length; i++) {
      const l = [0, 0, 0]; l[F.a] = F.su * h[F.a]; l[F.u] = -h[F.u] + cu[i]; l[F.v] = -h[F.v] + cv[j];
      const wx = b.cx + l[0] * cr + l[2] * sr, wy = b.cy + l[1], wz = b.cz - l[0] * sr + l[2] * cr;
      const nx = F.n[0] * cr + F.n[2] * sr, nz = -F.n[0] * sr + F.n[2] * cr;
      bat.pos.push(wx, wy, wz); bat.nor.push(nx, F.n[1], nz);
      const X = b.cx + l[0], Y = b.cy + l[1], Z = b.cz + l[2];
      if (f < 2) bat.uv.push(Z, Y); else if (f < 4) bat.uv.push(X, Z); else bat.uv.push(X, Y);
      const c = useAO ? ao([wx, wy, wz], [nx, F.n[1], nz], b) : 1; bat.col.push(c, c, c);
    }
    const W = cu.length;
    // winding: make the geometric normal agree with F.n for either orientation
    const flipWinding = ((F.u + 1) % 3 === F.v) !== (F.su > 0);
    for (let j = 0; j < cv.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = base0 + j * W + i, bb = a + 1, c = a + W, d = c + 1;
      if (flipWinding) bat.idx.push(a, c, bb, bb, c, d); else bat.idx.push(a, bb, c, bb, d, c);
    }
  }
}
// a flat polygon (convex); uv by dominant axis; ao optional
function addPoly(bt, key, cast, pts, flip = false, ao = null, self = null) {
  const bat = bt.get(key, cast);
  const [a, b, c] = pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(...n) || 1; n = n.map((x) => (flip ? -x : x) / l);
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  const base = bat.pos.length / 3;
  for (const p of pts) {
    bat.pos.push(...p); bat.nor.push(...n);
    if (ay >= ax && ay >= az) bat.uv.push(p[0], p[2]); else if (ax >= az) bat.uv.push(p[2], p[1]); else bat.uv.push(p[0], p[1]);
    const cc = ao ? ao(p, n, self) : 1; bat.col.push(cc, cc, cc);
  }
  for (let i = 1; i < pts.length - 1; i++) { if (flip) bat.idx.push(base, base + i + 1, base + i); else bat.idx.push(base, base + i, base + i + 1); }
}
// box with chamfered edges, for furniture
function addBevelBox(bt, b, ao) {
  const keys = faceKeys(b.mat), h = [b.sx / 2, b.sy / 2, b.sz / 2], r = Math.min(b.bev, Math.min(...h) * 0.8), c = [b.cx, b.cy, b.cz];
  const V = (i, s, j, sj, k, sk) => { const p = [0, 0, 0]; p[i] = s * h[i]; p[j] = sj * (h[j] - r); p[k] = sk * (h[k] - r); return [c[0] + p[0], c[1] + p[1], c[2] + p[2]]; };
  const faceKey = (i, s) => keys[i * 2 + (s > 0 ? 0 : 1)];
  const orient = (pts) => { // outward winding
    const m = [0, 1, 2].map((q) => pts.reduce((a, p) => a + p[q], 0) / pts.length);
    const [p0, p1, p2] = pts, u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) + n[2] * (m[2] - c[2]) < 0;
  };
  const poly = (key, pts) => addPoly(bt, key, b.cast, pts, orient(pts), ao, b);
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) {
    const j = (i + 1) % 3, k = (i + 2) % 3;
    poly(faceKey(i, s), [V(i, s, j, -1, k, -1), V(i, s, j, 1, k, -1), V(i, s, j, 1, k, 1), V(i, s, j, -1, k, 1)]);
  }
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { // edge strips along axis k
    const k = 3 - i - j;
    for (const s of [1, -1]) for (const t of [1, -1]) poly(faceKey(i, s), [V(i, s, j, t, k, -1), V(i, s, j, t, k, 1), V(j, t, i, s, k, 1), V(j, t, i, s, k, -1)]);
  }
  for (const s of [1, -1]) for (const t of [1, -1]) for (const u of [1, -1]) poly(faceKey(0, s), [V(0, s, 1, t, 2, u), V(1, t, 0, s, 2, u), V(2, u, 0, s, 1, t)]);
}
function addBeam(bt, p) {
  const a = new THREE.Vector3(...p.a), b = new THREE.Vector3(...p.b), d = b.clone().sub(a), len = d.length(); d.normalize();
  const s = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)); if (s.lengthSq() < 1e-6) s.set(1, 0, 0); s.normalize();
  const u = new THREE.Vector3().crossVectors(s, d).normalize(), hw = p.w / 2, hh = p.h / 2, key = matKey(p.mat);
  const cut = p.cut || 0;
  const v = (x, y, z) => a.clone().addScaledVector(d, z * len + (z === 1 ? y * cut : 0)).addScaledVector(s, x * hw).addScaledVector(u, y * hh).toArray();
  const quad = (q0, q1, q2, q3) => addPoly(bt, key, true, [q0, q1, q2, q3], false, null, null);
  quad(v(-1, 1, 0), v(1, 1, 0), v(1, 1, 1), v(-1, 1, 1)); quad(v(-1, -1, 0), v(-1, -1, 1), v(1, -1, 1), v(1, -1, 0));
  quad(v(-1, -1, 0), v(-1, 1, 0), v(-1, 1, 1), v(-1, -1, 1)); quad(v(1, -1, 0), v(1, -1, 1), v(1, 1, 1), v(1, 1, 0));
  quad(v(-1, -1, 0), v(1, -1, 0), v(1, 1, 0), v(-1, 1, 0)); quad(v(-1, -1, 1), v(-1, 1, 1), v(1, 1, 1), v(1, -1, 1));
}
// a thin tapering leaf that rises, then arches over: four quad segments narrowing to a point
function addLeafCurve(bt, p) {
  const key = matKey(p.mat), seg = 4, L = p.len / seg, ca = Math.cos(p.az), sa = Math.sin(p.az), sx = -sa, sz = ca;
  let x = p.x, y = p.y, z = p.z, th = 0.25 + (p.bend || 0.5) * 0.1;
  for (let i = 0; i < seg; i++) {
    const w0 = p.w * Math.pow(1 - i / seg, 0.8) * 0.5, w1 = p.w * Math.pow(1 - (i + 1) / seg, 0.8) * 0.5;
    const nx = x + Math.sin(th) * ca * L, ny = y + Math.cos(th) * L, nz = z + Math.sin(th) * sa * L;
    addPoly(bt, key, false, [[x - sx * w0, y, z - sz * w0], [x + sx * w0, y, z + sz * w0], [nx + sx * w1, ny, nz + sz * w1], [nx - sx * w1, ny, nz - sz * w1]], false);
    x = nx; y = ny; z = nz; th += (p.bend || 0.5) * 0.42;
  }
}
// a small pointed leaf lying in a random direction (diamond shape)
function addLeafCard(bt, p) {
  const key = matKey(p.mat), ce = Math.cos(p.el), d = [Math.cos(p.az) * ce, Math.sin(p.el), Math.sin(p.az) * ce], s = [-Math.sin(p.az), 0, Math.cos(p.az)];
  const P = (t, w) => [p.x + d[0] * p.len * t + s[0] * w, p.y + d[1] * p.len * t, p.z + d[2] * p.len * t + s[2] * w];
  addPoly(bt, key, false, [P(0, 0), P(0.4, p.w / 2), P(1, 0), P(0.4, -p.w / 2)], false);
}
function addGeom(bt, key, cast, geom, matrix, tint = 1) {
  const bat = bt.get(key, cast), base = bat.pos.length / 3;
  const p = geom.attributes.position, n = geom.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrix);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(matrix); bat.pos.push(v.x, v.y, v.z);
    v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); bat.nor.push(v.x, v.y, v.z);
    bat.uv.push(0, 0); bat.col.push(tint, tint, tint);
  }
  const idx = geom.index; if (idx) for (let i = 0; i < idx.count; i++) bat.idx.push(base + idx.getX(i)); else for (let i = 0; i < p.count; i++) bat.idx.push(base + i);
}

// ---------------------------------------------------------------------------------------------
// the gabled roof and its end walls
// ---------------------------------------------------------------------------------------------
function addGable(bt, g) {
  const { x0, x1, xm, zS, zN, eaves, ridge, thick } = g;
  const half = (g.slopeX1 - g.slopeX0) / 2;
  const slope = (ridge - eaves) / half;
  const under = (x) => ridge - Math.abs(x - xm) * slope;      // underside height at x
  const top = (x) => under(x) + thick;
  const P = (x, y, z) => [x, y, z];
  for (const [xe, xr] of [[x0, xm], [x1, xm]]) {
    const west = xe < xm;
    // top surface
    addPoly(bt, 'roofgrey', true, [P(xe, top(xe), zS), P(xr, top(xr), zS), P(xr, top(xr), zN), P(xe, top(xe), zN)], !west ? false : true);
    // underside
    addPoly(bt, 'ceiling', true, [P(xe, under(xe), zS), P(xr, under(xr), zS), P(xr, under(xr), zN), P(xe, under(xe), zN)], west ? false : true);
    // eaves fascia
    const nx = west ? -1 : 1;
    addPoly(bt, 'render', true, [P(xe, under(xe), zS), P(xe, top(xe), zS), P(xe, top(xe), zN), P(xe, under(xe), zN)], west);
    // verge boards (gable ends of the roof)
    for (const z of [zS, zN]) {
      const flip = (z === zS) === west;
      addPoly(bt, 'render', true, [P(xe, under(xe), z), P(xr, under(xr), z), P(xr, top(xr), z), P(xe, top(xe), z)], !flip);
    }
  }
  // triangular gable wall above the south slider, 20 cm thick, flush with the south face of the wall
  const ex0 = px(D.GABLE.x0), ex1 = px(D.GABLE.x1);
  const prism = (zA, zB, poly) => { // poly in (x,y), extruded between zA<zB
    const n = poly.length;
    addPoly(bt, 'render', true, poly.map(([x, y]) => P(x, y, zB)));
    addPoly(bt, 'render', true, poly.map(([x, y]) => P(x, y, zA)).reverse());
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      addPoly(bt, 'render', true, [P(a[0], a[1], zA), P(b[0], b[1], zA), P(b[0], b[1], zB), P(a[0], a[1], zB)]);
    }
  };
  const e = D.LEVELS.eaves, r = ridge;
  { // south gable: a glazed triangle with a dark frame, cream render band along the roof line
    const zm = (g.wallS + g.wallS2) / 2, pts = [[ex0, e], [ex1, e], [xm, r - 0.004]];
    addPoly(bt, 'glass', false, pts.map(([x, y]) => P(x, y, zm)), false);
    const bar = 0.07; const frame = (a, b2) => { const dx = b2[0] - a[0], dy = b2[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l * bar, ny = dx / l * bar; addPoly(bt, 'frame', true, [P(a[0], a[1], zm + 0.04), P(b2[0], b2[1], zm + 0.04), P(b2[0] + nx, b2[1] + ny, zm + 0.04), P(a[0] + nx, a[1] + ny, zm + 0.04)], false); };
    frame(pts[0], pts[2]); frame(pts[2], pts[1]); frame(pts[1], pts[0]);
    addPoly(bt, 'frame', true, [P(xm - 0.03, e, zm + 0.04), P(xm + 0.03, e, zm + 0.04), P(xm + 0.03, r - 0.05, zm + 0.04), P(xm - 0.03, r - 0.05, zm + 0.04)], false);
  }
  // north: wall from the flat ceiling up to the roof
  prism(g.wallN, g.wallN2, [[ex0, D.LEVELS.clear], [ex1, D.LEVELS.clear], [ex1, e], [xm, r - 0.004], [ex0, e]]);
}

// ---------------------------------------------------------------------------------------------
// terrain, hillside, sea
// ---------------------------------------------------------------------------------------------
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export function groundHeight(x, z) { // world metres -> metres; 0 inside the plot
  const X = planX(x), Y = planY(z);
  const poly = D.SITE.plot;
  if (inPoly(poly, X, Y)) return 0;
  // distance beyond the north wall line (cm)
  const nl = [[6128, -150], [7229, 499], [7917, 591], [8221, 591], [9000, 591]];
  let yb = -150;
  if (X > 6128) { for (let i = 0; i < nl.length - 1; i++) if (X <= nl[i + 1][0]) { const t = (X - nl[i][0]) / (nl[i + 1][0] - nl[i][0]); yb = nl[i][1] + t * (nl[i + 1][1] - nl[i][1]); break; } else yb = nl[i + 1][1]; }
  const dn = Math.max(0, Y - yb) / 100;
  let h = 0.36 * dn * (0.35 + 0.65 * smooth(0, 25, dn));      // starts gently and steepens away from the wall
  const dwest = Math.max(0, 6128 - X) / 100;
  const kw = -0.04 + 0.26 * smooth(-900, 100, Y);          // falls away to the sea in the SW, rises in the NW
  h += dwest * kw * (1 + 0.0 * dwest);
  const deast = Math.max(0, X - 8221) / 100;
  h += deast * (0.05 + 0.2 * smooth(-500, 600, Y)) - deast * 0.07 * (1 - smooth(-1500, -500, Y));
  const dsouth = Math.max(0, -2170 - Y) / 100;
  h += -Math.min(70, 0.1 * dsouth + 0.0007 * dsouth * dsouth);            // a gentle slope that gets steeper towards the sea
  // gentle bumps farther out
  const far = Math.min(1, Math.max(dn, dwest, deast, dsouth) / 30);
  h += (Math.sin(x * 0.11) * Math.cos(z * 0.09) + Math.sin(x * 0.037 + z * 0.05)) * 0.9 * far;
  if (Y < -2170 && X > 7100) { const w = smooth(7100, 7451, X) * (1 - smooth(8700, 10200, X)); h = D.LEVELS.bay * w + h * (1 - w); }   // the land south of the garage is at road level
  if (X > 8171 && Y < -1475) { const t = smooth(8700, 10200, X); h = D.LEVELS.bay * (1 - t) + h * t; }   // the lower plots east of the side road
  return Math.max(-60, Math.min(60, h)) - 0.03;
}
function hash(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }

function buildTerrain(mats) {
  const axis = () => { const a = []; for (let v = -520; v <= 520; v += (Math.abs(v) < 34 ? 2 : Math.abs(v) < 80 ? 6 : Math.abs(v) < 160 ? 14 : 40)) a.push(v); return a; };
  const xs = axis(), zs = axis();
  const pos = [], uv = [], col = [], idx = [];
  const C = new THREE.Color();
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
    const x = xs[i], z = zs[j];
    const inside = inPoly(D.SITE.plot, planX(x), planY(z));
    const apr = D.SITE.apron, aX = planX(x), aY = planY(z), inApron = aX > apr[0] && aX < apr[2] && aY > apr[1] && aY < apr[3];
    const inRoad = aX > 8171 && aX < 8700 && aY < -1475 && aY > -2190;
    let y = inApron || inRoad ? D.LEVELS.bay - 0.2 : inside ? -0.12 : groundHeight(x, z);   // under the forecourt floor, so the terrain closes up against its walls
    pos.push(x, y, z); uv.push(x, z);
    const n = hash(i, j), hgt = Math.max(0, y);
    // dry Aegean hillside: olive-green and straw, darker higher up
    if (y < -3) C.set('#9b9272'); else C.setRGB(0.50 + n * 0.1 - hgt * 0.002, 0.52 + n * 0.08 - hgt * 0.001, 0.27 + n * 0.05);
    if (hgt > 6) C.lerp(new THREE.Color('#5f6a37'), Math.min(0.55, (hgt - 6) / 40));
    { const s = smooth(8, 70, z), r = 1 + (0.66 - 1) * s, g2 = 1 + (0.8 - 1) * s, bl = 1 + (0.55 - 1) * s; col.push(r, g2, bl); }
  }
  const W = xs.length;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    const apr = D.SITE.apron, cX = planX(cx), cY = planY(cz);
    if (inPoly(D.SITE.plot, planX(cx), planY(cz)) && Math.abs(xs[i + 1] - xs[i]) <= 2.01) continue; // the plot has its own ground
    const a = j * W + i;
    idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  setId(g, idOf('hill'));
  const m = new THREE.Mesh(g, mats.toon({ map: mats.tex.hill.map, noAO: true }));
  m.receiveShadow = true;
  return m;
}

function plotGround(mats) {
  // grass over the plot outline, with the pool and the bay cut out
  const shape = new THREE.Shape();
  D.SITE.plot.forEach(([X, Y], i) => { const x = px(X), z = pz(Y); if (i) shape.lineTo(x, -z); else shape.moveTo(x, -z); });
  const hole = (r) => { const h = new THREE.Path(); const p = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]; p.forEach(([X, Y], i) => { const x = px(X), z = pz(Y); if (i) h.lineTo(x, -z); else h.moveTo(x, -z); }); return h; };
  shape.holes.push(hole(D.SITE.pool.coping));
  shape.holes.push(hole([8051, -2170, 8221, -1515]));        // the side road
  shape.holes.push(hole([8051, -1515, 8171, -1000]));        // the stair
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);                                  // shape (x,-z) -> world (x, z)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(1), 3));
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i), p.getZ(i)); p.setY(i, -0.03); }
  g.computeVertexNormals();
  setId(g, idOf('grass'));
  const m = new THREE.Mesh(g, mats.get('grass'));
  m.receiveShadow = true; return m;
}

// ---------------------------------------------------------------------------------------------
function setId(geom, id) { const n = geom.attributes.position.count; geom.setAttribute('mid', new THREE.Float32BufferAttribute(new Float32Array(n).fill(id), 1)); return geom; }

export function buildScene({ layout, renderer, quality = 'high', shadowSize = 2048 }) {
  const hi = quality === 'high';
  const scene = new THREE.Scene();
  const mats = createMaterials(renderer, quality);
  const bt = new Batches(); const villageLights = [];

  const ao = makeAO(layout.boxes, quality);
  for (const b of layout.boxes) { if (b.bev) addBevelBox(bt, b, ao); else addBox(bt, b, ao, quality); }
  for (const b of layout.glass) addBox(bt, { ...b, mat: 'glass', cast: false }, null, 'medium');
  const sphere = new THREE.IcosahedronGeometry(1, 1);
  for (const p of layout.prims) {
    if (p.kind === 'gable') addGable(bt, p);
    else if (p.kind === 'cyl') {
      const g = new THREE.CylinderGeometry(p.r, p.r, p.h, p.seg || 10);
      const M = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
      if (p.axis === 'z') M.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      if (p.axis === 'x') M.multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
      addGeom(bt, matKey(p.mat), p.cast !== false, g, M);
    } else if (p.kind === 'cone') {
      const g = new THREE.CylinderGeometry(p.r0, p.r1, p.h, p.seg || 14, 1, true);
      addGeom(bt, matKey(p.mat), p.cast !== false, g, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
    } else if (p.kind === 'sphere') {
      addGeom(bt, p.mat, p.cast !== false, sphere, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).scale(new THREE.Vector3(p.r, p.r * (p.squash || 0.85), p.r)));
    } else if (p.kind === 'rock') {
      const g = new THREE.IcosahedronGeometry(1, 0), pos = g.attributes.position; let s = (p.seed * 9301 + 49297) % 233280; const rr = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (0.75 + rr() * 0.5), pos.getY(i) * (0.5 + rr() * 0.3), pos.getZ(i) * (0.75 + rr() * 0.5)); g.computeVertexNormals();
      addGeom(bt, matKey(p.mat), true, g, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).scale(new THREE.Vector3(p.r, p.r, p.r)));
    } else if (p.kind === 'torus') {
      addGeom(bt, matKey(p.mat), true, new THREE.TorusGeometry(p.R, p.r, 8, 20), new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
    } else if (p.kind === 'blob') { // a rounded clump, two greens (used for bushes and small trees)
      addGeom(bt, p.mat, true, sphere, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).scale(new THREE.Vector3(p.r, p.r * (p.squash || 0.8), p.r)));
    }
  }
  for (const p of layout.prims) if (p.kind === 'beam') addBeam(bt, p);
  for (const p of layout.prims) { if (p.kind === 'leafcurve') addLeafCurve(bt, p); else if (p.kind === 'leafcard') addLeafCard(bt, p); }
  villas(bt);
  backdrop(bt);
  scenery(bt);

  const nightGlass = [];
  const staticGroup = new THREE.Group(); scene.add(staticGroup);
  for (const b of bt.m.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
    setId(g, idOf(b.key));
    const mesh = new THREE.Mesh(g, mats.get(b.key));
    mesh.castShadow = b.cast && b.key !== 'glass'; mesh.receiveShadow = b.key !== 'glass';
    if (b.key === 'glass' || b.key === 'curtain' || b.key === 'glassnight') { mesh.renderOrder = 5; mesh.layers.set(1); }
    if (b.key === 'glassnight') nightGlass.push(mesh);   // glass is drawn in the colour pass only
    mesh.matrixAutoUpdate = false; staticGroup.add(mesh);
  }

  // pool water: flat tones with drawn ripples
  const wp = layout.prims.find((p) => p.kind === 'water');
  const water = new THREE.Mesh(setId(new THREE.PlaneGeometry(wp.x1 - wp.x0, wp.z1 - wp.z0), idOf('water')), mats.get('water'));
  water.rotation.x = -Math.PI / 2; water.position.set((wp.x0 + wp.x1) / 2, wp.y, (wp.z0 + wp.z1) / 2);
  water.material.map.repeat.set((wp.x1 - wp.x0) / 4, (wp.z1 - wp.z0) / 4);
  water.renderOrder = 2; scene.add(water);

  scene.add(plotGround(mats));
  { // a plane of earth under the garage, road and stair: anything that looks down through a gap sees soil, never sky or sea
    const e = new THREE.Mesh(setId(new THREE.PlaneGeometry(26, 18), idOf('earth')), mats.toon({ color: '#6d5c47', noAO: true, vertexColors: false }));
    e.rotation.x = -Math.PI / 2; e.position.set(px(7900), -3.46, pz(-1750)); scene.add(e); }
  scene.add(buildTerrain(mats));

  // sea: flat tones and white strokes
  const seaTex = mats.tex.sea.map.clone(); seaTex.needsUpdate = true; seaTex.repeat.set(1 / 140, 1 / 140);
  const sea = new THREE.Mesh(setId(new THREE.PlaneGeometry(9000, 9000), idOf('sea')), new THREE.MeshBasicMaterial({ map: seaTex }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -26, 0); scene.add(sea);
  scene.add(buildTrees());

  // sky: large flat painted clouds in three teal / mint tones
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { t: { value: 0 }, cLow: { value: new THREE.Color() }, cHigh: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() }, cHaze: { value: new THREE.Color() },
      stars: { value: 0 }, moon: { value: 0 }, bands: { value: 0 }, moonDir: { value: new THREE.Vector3(0.55, 0.38, -0.55).normalize() } },
    vertexShader: 'varying vec3 vP; attribute float mid; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform float t; uniform vec3 cLow, cHigh, c1, c2, c3, cHaze; uniform float stars, moon, bands; uniform vec3 moonDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vP); float y = d.y;
        vec2 uv = d.xz / (max(y,0.0) + 0.28) * 1.15 + vec2(t*0.004, 0.0);
        float n = fbm(uv*0.9 + 3.0);
        float yy = bands > 0.5 ? floor(clamp(y,0.0,1.0)*5.0)/5.0 : y;           // flat bands at sunset
        vec3 base = mix(cLow, cHigh, smoothstep(0.0, 0.55, yy));
        vec3 c = base; float mask = smoothstep(0.02, 0.16, y);
        if (n > 0.50) c = mix(base, c1, mask);
        if (n > 0.57) c = mix(base, c2, mask);
        if (n > 0.66) c = mix(base, c3, mask);
        c = mix(c, cHaze, smoothstep(0.1, -0.02, y));
        if (stars > 0.5 && y > 0.05) { vec2 q = d.xz / (y + 0.3) * 140.0; vec2 g = floor(q); vec2 f = fract(q) - 0.5; if (h(g) > 0.987 && dot(f, f) < 0.06) c = vec3(0.96,0.95,0.82); }
        if (moon > 0.5) { float m = dot(d, moonDir); vec3 o = normalize(moonDir + vec3(0.03, 0.02, 0.0)); float m2 = dot(d, o); if (m > 0.9985 && m2 < 0.9987) c = vec3(0.98,0.95,0.8); }
        gl_FragColor = vec4(c, 1.0);
#include <colorspace_fragment>
      }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 24, 16), skyMat);
  sky.renderOrder = -10; sky.userData.sky = true; scene.add(sky);

  // lights: warm sun with hard shadows, cool ambient so shadows are tinted blue-grey
  const sun = new THREE.DirectionalLight('#fff0d2', 1.9);
  const sd = new THREE.Vector3(...D.SKY.sunDir).normalize();
  sun.position.copy(sd.clone().multiplyScalar(90)); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera; const E = 26; sc.left = -E; sc.right = E; sc.top = E; sc.bottom = -E; sc.near = 30; sc.far = 200;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 1;
  scene.add(sun, sun.target);
  const amb = new THREE.AmbientLight('#c9d0d8', 3.1); scene.add(amb);
  scene.fog = new THREE.Fog('#a3e3d6', 110, 2200);
  scene.background = new THREE.Color('#a3e3d6');

  // ---- time of day: day, sunset, night (night lights are emissive colours and flat light pools) ----
  const nightGroup = new THREE.Group(); nightGroup.layers.set(1); scene.add(nightGroup);
  { const pool = (x, y, rx, ry, col, a) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = col; g.globalAlpha = a * 0.55; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.globalAlpha = a; g.beginPath(); g.arc(64, 64, 38, 0, 7); g.fill();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, ry * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.position.set(px(x), 0.015, pz(y)); m.layers.set(1); nightGroup.add(m); };
    { const refl = (x0, y0, x1, y1, col, a) => { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.fillStyle = col; g.globalAlpha = a; g.fillRect(0, 0, 8, 8); const m = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) / 100, (y1 - y0) / 100), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(px((x0 + x1) / 2), -0.1, pz((y0 + y1) / 2)); m.layers.set(1); m.renderOrder = 3; nightGroup.add(m); };
      for (const [a, b2] of [[6560, 6575], [6770, 6785], [6990, 7005], [7140, 7155]]) refl(a, -1870, b2, -1745, '#ffd48a', 0.2); refl(6640, -1830, 6655, -1745, '#a06a34', 0.22); }
    pool(7016, -1420, 3.2, 1.6, '#ffd48a', 0.45); pool(6990, -1650, 2.2, 1.4, '#ffd48a', 0.25); pool(7255, -1480, 1.2, 1.2, '#ffd48a', 0.4); pool(7705, -588, 1.2, 1.2, '#ffd48a', 0.4); pool(7900, -420, 2.2, 1.4, '#ffd48a', 0.4);
    pool(6330, -1060, 2.4, 2.4, '#7fe0a0', 0.4); pool(6300, -900, 1.6, 1.6, '#7fe0a0', 0.35); pool(6600, -1380, 0.9, 0.9, '#7fe0a0', 0.4); pool(7950, -1100, 1.0, 1.0, '#7fe0a0', 0.4); pool(6420, -420, 1.8, 1.4, '#ffd48a', 0.35);
    const rnd = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); const pts = [];
    for (let i = 0; i < 900; i++) { const x = (rnd() - 0.5) * 360, z = (rnd() - 0.5) * 360; if (Math.abs(x) < 16 && z > -19 && z < 17) continue; const y = groundHeight(x, z); if (y < -3) continue; if (rnd() < 0.5 && Math.hypot(x, z) < 70) continue; pts.push([x, y + 1.2, z]); }
    for (const v of villageLights) pts.push(v);
    for (let i = 0; i < 260; i++) { const x = 40 + rnd() * 170, z = -90 + rnd() * 170, y = groundHeight(x, z); if (y > -20) pts.push([x, y + 1.0, z]); }   // lights on the hillside to the east
    const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.55, 0.7), new THREE.MeshBasicMaterial({ color: '#ffd98a' }), pts.length), M = new THREE.Matrix4();
    pts.forEach((p, i) => { M.makeTranslation(p[0], p[1], p[2]); lm.setMatrixAt(i, M); }); lm.frustumCulled = false; lm.layers.set(1); nightGroup.add(lm); }
  const gMat = mats.get('glass'), curtain = mats.get('curtain'), glassDay = mats.tex.glass.map;
  const gNight = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = 'rgba(255,208,130,0.62)'; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(255,240,200,0.5)'; g.beginPath(); g.moveTo(50, 0); g.lineTo(90, 0); g.lineTo(0, 90); g.lineTo(0, 50); g.fill(); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.copy(glassDay.repeat); return t; })();
  const seaMat = sea.material, hemi = null;
  const TIMES = {
    day: { sun: ['#fff0d2', 1.75, [-0.62, 0.52, 0.55]], amb: ['#d9d0c6', 3.5], fog: '#a3e3d6', sea: '#ffffff', glow: 0,
      sky: { cLow: '#9fe6d6', cHigh: '#5dbfc2', c1: '#4db0b3', c2: '#8fe0d1', c3: '#c7f5e8', cHaze: '#a3e3d6' }, stars: 0, moon: 0, bands: 0 },
    sunset: { sun: ['#ffae6e', 2.2, [-0.85, 0.16, 0.45]], amb: ['#c7a6bd', 2.5], fog: '#f1b08e', sea: '#f0b3a0', glow: 0.35,
      sky: { cLow: '#f7a45f', cHigh: '#6e6fb4', c1: '#b9739c', c2: '#f0a58a', c3: '#ffd0a0', cHaze: '#f4b58a' }, stars: 0, moon: 0, bands: 1 },
    night: { sun: ['#7f95d0', 0.7, [0.5, 0.5, -0.35]], amb: ['#33427a', 1.5], fog: '#0c1536', sea: '#32447c', glow: 1,
      sky: { cLow: '#152049', cHigh: '#080e2a', c1: '#101a40', c2: '#18285a', c3: '#243a78', cHaze: '#101a44' }, stars: 1, moon: 1, bands: 0 },
  };
  function setTime(name) {
    const T = TIMES[name] || TIMES.day;
    sun.color.set(T.sun[0]); sun.intensity = T.sun[1]; const sdv = new THREE.Vector3(...T.sun[2]).normalize(); sun.position.copy(sdv.multiplyScalar(90));
    amb.color.set(T.amb[0]); amb.intensity = T.amb[1]; scene.fog.color.set(T.fog); scene.background.set(T.fog); seaMat.color.set(T.sea);
    for (const k of Object.keys(T.sky)) skyMat.uniforms[k].value.set(T.sky[k]);
    skyMat.uniforms.stars.value = T.stars; skyMat.uniforms.moon.value = T.moon; skyMat.uniforms.bands.value = T.bands;
    gMat.map = T.glow > 0.8 ? gNight : (T.glow > 0.2 ? gNight : glassDay); gMat.opacity = T.glow > 0.8 ? 1 : T.glow > 0.2 ? 0.55 : 1; gMat.needsUpdate = true;
    for (const k of ['timber', 'timberV']) { const tm = mats.get(k); tm.emissive = tm.emissive || new THREE.Color(); tm.emissive.set(T.glow > 0.8 ? '#7a4a20' : '#000000'); }
    water.material.color.set(T.glow > 0.8 ? '#254b57' : '#ffffff');
    mats.get('ceiling').emissiveIntensity = T.glow > 0.8 ? 0.2 : T.glow > 0.2 ? 0.8 : 1;
    curtain.color.set(T.glow > 0.8 ? '#ffe6b0' : '#ffffff'); nightGroup.visible = T.glow > 0.8; for (const m of nightGlass) m.visible = T.glow > 0.2;
    return true;
  }
  return { scene, sun, water, mats, staticGroup, skyMat, setTime, update(t) { water.material.map.offset.set(t * 0.012, t * 0.007); skyMat.uniforms.t.value = t; } };

  // ---- helpers ----
  // neighbouring villas: stone and white, with windows and pergolas, further back on the hillside
  function villas(bt) {
    const spots = [[11200, -400, 1, 0.15], [10600, 1300, 0, 0.3], [9300, 2200, 1, 0.1], [7600, 3300, 0, 0.1], [5900, 3000, 1, -0.2], [4300, 1800, 0, 0.2], [3300, -300, 1, 0.1], [4300, -1900, 0, -0.1], [11400, -2200, 1, 0.0], [9800, 3200, 0, 0.0]];
    for (const [X, Y, stone, rot] of spots) {
      const x = px(X), z = pz(Y), y = groundHeight(x, z), c = Math.cos(rot), s = Math.sin(rot);
      const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const vol = (lx, lz, sx, sz, y0, y1, mat) => { const [wx, wz] = W(lx, lz); addBox(bt, { cx: wx, cy: y + (y0 + y1) / 2, cz: wz, sx, sy: y1 - y0, sz, ry: rot, mat, cast: true }, null, 'medium'); };
      const win = (lx, lz, w, h, y0, face) => {
        const [wx, wz] = W(lx, lz + face * 0.02);
        addBox(bt, { cx: wx, cy: y + y0 + h / 2, cz: wz, sx: w + 0.16, sy: h + 0.16, sz: 0.08, ry: rot, mat: 'frame', cast: false }, null, 'medium');
        const [gx, gz] = W(lx, lz + face * 0.07);
        addBox(bt, { cx: gx, cy: y + y0 + h / 2, cz: gz, sx: w, sy: h, sz: 0.03, ry: rot, mat: 'c:#5d7f8c', cast: false }, null, 'medium');
      };
      const w = 10 + ((X / 100) % 3), d = 7.5 + ((Y / 100) % 3);
      vol(0, 0, w, d, 0, 3.3, stone ? { s: 'stone', t: 'roofgrey', b: 'render' } : { s: 'render', t: 'roofgrey', b: 'render' });
      vol(-w * 0.15, 0, w * 0.6, d * 0.9, 3.3, 6.5, stone ? { s: 'render', t: 'roofgrey', b: 'render' } : { s: 'stone', t: 'roofgrey', b: 'render' });
      vol(-w * 0.15, 0, w * 0.6 + 0.3, d * 0.9 + 0.3, 6.5, 6.78, { s: 'render', t: 'coping', b: 'render' });
      vol(0, 0, w + 0.3, d + 0.3, 3.3, 3.55, { s: 'render', t: 'roofgrey', b: 'render' });
      for (const lx of [-w * 0.3, w * 0.1]) { win(lx, d / 2 + 0.03, 2.2, 2.6, 0.1, 1); win(lx, d * 0.45 + 0.03, 1.6, 2.3, 3.5, 1); }
      for (let k = 0; k < 7; k++) vol(w * 0.18 + k * 0.5 - 1.5, d / 2 + 1.6, 0.1, 3.2, 3.15, 3.3, { c: '#9a6a42' });
      vol(w / 2 - 0.3, d / 2 + 2.9, 0.15, 0.15, 0, 3.15, { c: '#9a6a42' });
      vol(w * 0.18 - 1.5, d / 2 + 2.9, 0.15, 0.15, 0, 3.15, { c: '#9a6a42' });
    }
  }
  // behind the house: a big pale concrete retaining wall with formwork lines, and a neighbour's house with a slatted pergola above it
  function backdrop(bt) {
    const cw = (x0, x1, Z, y0, y1) => addBox(bt, { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: Z, sx: x1 - x0, sy: y1 - y0, sz: 0.7, ry: 0, mat: { s: 'concreteform', t: 'roofgrey', b: 'concreteform' }, cast: true }, null, 'medium');
    const h1 = groundHeight(0, -22), h2 = groundHeight(-6, -31);
    cw(-16, 18, -22, h1 - 1, h1 + 5.5); cw(-20, 6, -31, h2 - 1, h2 + 7.5);
    const top = h1 + 5.5;
    addBox(bt, { cx: 2, cy: top + 1.6, cz: -26, sx: 9, sy: 3.2, sz: 6, ry: 0, mat: { s: 'render', t: 'roofgrey', b: 'render' }, cast: true }, null, 'medium');
    for (let k = 0; k < 9; k++) addBox(bt, { cx: -1.8 + k * 0.5, cy: top + 3.4, cz: -23, sx: 0.12, sy: 0.14, sz: 3.4, ry: 0, mat: 'timber', cast: true }, null, 'medium');
    for (let k = 0; k < 14; k++) addBox(bt, { cx: -15 + k * 2.4, cy: h1 + 6.3, cz: -22, sx: 0.05, sy: 1.6, sz: 0.05, ry: 0, mat: 'metal', cast: false }, null, 'medium');   // wire fence posts
  }
  // the view to the south: a hillside village to the east, white cubes below the garden, and a long low double-humped island out at sea
  function scenery(bt) {
    const rnd = (() => { let s = 4242; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const cube = (x, z, w, d, hgt, stone) => { const y = groundHeight(x, z); if (y < -22) return;
      addBox(bt, { cx: x, cy: y + hgt / 2 - 0.3, cz: z, sx: w, sy: hgt + 0.6, sz: d, ry: 0, mat: stone ? { s: 'stone', t: 'roofgrey', b: 'render' } : { s: 'render', t: 'roofgrey', b: 'render' }, cast: false }, null, 'medium');
      if (hgt > 5) addBox(bt, { cx: x + 0.8, cy: y + hgt + 1.2, cz: z, sx: w * 0.6, sy: 2.4, sz: d * 0.7, ry: 0, mat: { s: 'render', t: 'roofgrey', b: 'render' }, cast: false }, null, 'medium');
      addBox(bt, { cx: x, cy: y + hgt * 0.55, cz: z + d / 2 + 0.02, sx: w * 0.5, sy: 1.5, sz: 0.06, ry: 0, mat: 'c:#5a7584', cast: false }, null, 'medium');
      villageLights.push([x - w * 0.25, y + hgt * 0.55, z + d / 2 + 0.2], [x + w * 0.25, y + hgt * 0.55, z + d / 2 + 0.2], [x - w / 2 - 0.5, y + 0.7, z + d / 2 + 1.5]); };
    for (let i = 0; i < 46; i++) cube(55 + rnd() * 150, -70 + rnd() * 150, 7 + rnd() * 5, 6 + rnd() * 4, 3.4 + (rnd() < 0.5 ? 3.2 : 0), rnd() < 0.3);   // east hillside village
    for (let i = 0; i < 26; i++) cube(-110 + rnd() * 220, 70 + rnd() * 170, 6 + rnd() * 4, 6 + rnd() * 3, 3.3 + (rnd() < 0.4 ? 3 : 0), rnd() < 0.25);     // white houses below the garden
    for (let i = 0; i < 20; i++) cube(-190 + rnd() * 80, -20 + rnd() * 140, 6 + rnd() * 4, 6 + rnd() * 3, 3.3, false);                                         // west hillside
    const ico = new THREE.IcosahedronGeometry(1, 2), col = 'c:#6f8f8c';
    for (const [x, z, rx, ry, rz] of [[150, 960, 300, 62, 200], [470, 985, 240, 54, 180], [300, 970, 560, 24, 150], [-300, 1010, 160, 22, 60]])
      addGeom(bt, col, false, ico, new THREE.Matrix4().makeTranslation(x, -26 + ry * 0.1, z).scale(new THREE.Vector3(rx, ry, rz)));
  }
  // clumped rounded trees in two greens: olive, cypress and pine silhouettes
  function buildTrees() {
    const g = new THREE.Group();
    const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const blobGeo = (list, cA, cB, trunk) => { // list of [x,y,z,rx,ry,rz]; two greens by height; optional trunk
      const pos = [], nor = [], col = [], idx = [], ca = new THREE.Color(cA), cb = new THREE.Color(cB);
      const add = (geo, M, tint, vary) => {
        const base = pos.length / 3, p = geo.attributes.position, n = geo.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(M);
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(M); pos.push(v.x, v.y, v.z);
          const nv = new THREE.Vector3().fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(nv.x, nv.y, nv.z);
          const c = vary ? (nv.y + nv.x * 0.35 > 0.15 ? cb : ca) : tint; col.push(c.r, c.g, c.b);
        }
        const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(base + i);
      };
      const ico = new THREE.IcosahedronGeometry(1, 1);
      for (const [x, y, z, rx, ry, rz] of list) add(ico, new THREE.Matrix4().makeTranslation(x, y, z).scale(new THREE.Vector3(rx, ry, rz)), null, true);
      if (trunk) add(new THREE.CylinderGeometry(trunk.r * 0.6, trunk.r, trunk.h, 6), new THREE.Matrix4().makeTranslation(0, trunk.h / 2, 0), new THREE.Color('#6d5240'), false);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gg.setIndex(idx); return setId(gg, idOf('tree'));
    };
    const kinds = {
      olive: { geo: blobGeo([[0, 2.5, 0, 1.5, 1.0, 1.4], [1.1, 2.0, 0.4, 1.0, 0.8, 1.0], [-1.0, 2.1, -0.4, 1.0, 0.8, 0.95], [0.1, 3.1, 0.3, 0.9, 0.7, 0.9]], '#4f7e55', '#86b070', { r: 0.2, h: 2.0 }), scale: [0.8, 1.5], n: 70 },
      cypress: { geo: blobGeo([[0, 1.6, 0, 0.7, 1.7, 0.7], [0, 3.4, 0, 0.55, 1.5, 0.55], [0, 4.9, 0, 0.32, 1.0, 0.32]], '#2f5f4b', '#4f8a62', null), scale: [0.8, 1.6], n: 60 },
      belt: { geo: blobGeo([[0, 2.6, 0, 1.7, 1.2, 1.6], [1.2, 2.2, 0.4, 1.1, 0.9, 1.1], [-1.1, 2.3, -0.3, 1.1, 0.9, 1.0]], '#20483b', '#3a6a52', { r: 0.2, h: 1.8 }), scale: [0.5, 0.85], n: 0 },
      pine: { geo: blobGeo([[0, 6.2, 0, 2.3, 0.85, 2.2], [1.6, 5.7, 0.6, 1.5, 0.65, 1.5], [-1.5, 5.8, -0.5, 1.4, 0.6, 1.4], [0.2, 6.9, 0.2, 1.4, 0.55, 1.3]], '#3f7050', '#6ea065', { r: 0.16, h: 6.0 }), scale: [0.9, 1.7], n: 70 },
    };
    { // tufts of dry golden grass on the slope behind the house
      const parts = []; for (let k = 0; k < 9; k++) { const bl = new THREE.ConeGeometry(0.035, 0.7 + (k % 3) * 0.18, 3); bl.translate(0, 0.4, 0); const a = k * 2.4, tilt = 0.25 + (k % 4) * 0.12; bl.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.cos(a) * tilt, a, Math.sin(a) * tilt))); parts.push(bl); }
      const tg = (() => { const pos = [], nor = [], idx = []; let off = 0; for (const bl of parts) { const g2 = bl.toNonIndexed(); const p2 = g2.attributes.position, n2 = g2.attributes.normal; for (let i = 0; i < p2.count; i++) { pos.push(p2.getX(i), p2.getY(i), p2.getZ(i)); nor.push(n2.getX(i), n2.getY(i), n2.getZ(i)); idx.push(off + i); } off += p2.count; } const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); gg.setIndex(idx); return gg; })(); setId(tg, idOf('tuft'));
      const items = []; let tries2 = 0; while (items.length < (hi ? 700 : 350) && tries2++ < 9000) { const x = (rnd() - 0.5) * 80, z = -6 - rnd() * 34; if (inPoly(D.SITE.plot, planX(x), planY(z))) continue; items.push([x, groundHeight(x, z), z, 0.7 + rnd() * 1.2]); }
      const im = new THREE.InstancedMesh(tg, mats.toon({ color: '#cdb25a', noAO: true, vertexColors: false }), items.length), M = new THREE.Matrix4();
      items.forEach((t, i) => { M.compose(new THREE.Vector3(t[0], t[1] - 0.05, t[2]), new THREE.Quaternion(), new THREE.Vector3(t[3], t[3], t[3])); im.setMatrixAt(i, M); }); im.frustumCulled = false; g.add(im); }
    const N = hi ? 1 : 0.6;
    for (const [name, K] of Object.entries(kinds)) {
      const want = name === 'belt' ? (hi ? 520 : 260) : Math.floor(K.n * N * 2), items = []; let tries = 0;
      while (items.length < want && tries++ < 8000) {
        let x = (rnd() - 0.5) * 320, z = (rnd() - 0.5) * 320;
        if (name === 'belt') { x = (rnd() - 0.5) * 420; z = 70 + rnd() * 200; }
        if (inPoly(D.SITE.plot, planX(x), planY(z)) || (Math.abs(x) < 15 && z > -19 && z < 17)) continue;
        const y = groundHeight(x, z); if (y < -24) continue;
        if (z < 8) continue;                                   // trees only towards the sea; the slope behind is dry grass
        if (name === 'cypress' && Math.hypot(x, z) < 70) continue;
        if (name === 'olive' && (z < -25 || Math.hypot(x, z) > 110 || (z > 20 && Math.abs(x) < 60))) continue;
        if (name === 'pine' && (Math.hypot(x, z) < 45 || (z > 20 && Math.abs(x) < 70))) continue;   // no tall pines in front of the sea view
        items.push([x, y, z, K.scale[0] + rnd() * (K.scale[1] - K.scale[0]), rnd() * 6.28]);
      }
      const im = new THREE.InstancedMesh(K.geo, mats.toon({ noAO: true }), items.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
      items.forEach((t, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[4]); M.compose(new THREE.Vector3(t[0], t[1], t[2]), q, new THREE.Vector3(t[3], t[3], t[3])); im.setMatrixAt(i, M); });
      im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; g.add(im);
    }
    return g;
  }
}
