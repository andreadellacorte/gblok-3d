// Walking physics: circle against boxes in the plane, steps and floors in height.
// Pure maths, no three.js, so it runs in the browser and in the node walk test.
import { PLAYER, WORLD_BOUNDS } from './data.js';
import { planX, planY, px, pz } from './layout.js';

export function createWorld(layout) {
  const cols = layout.colliders.map((c) => {
    const r = Math.hypot(c.hx, c.hz);
    return { ...c, cos: Math.cos(c.rot), sin: Math.sin(c.rot), r };
  });
  const walk = layout.walk;
  const b = WORLD_BOUNDS;
  const bounds = { x0: px(b.x0), x1: px(b.x1), z0: pz(b.y1), z1: pz(b.y0) };
  const groundAt = (x, z, feet) => {
    let best = layout.terrainY(x, z);
    for (const w of walk) {
      if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && w.top <= feet + PLAYER.step + 1e-6 && w.top > best) best = w.top;
    }
    return best;
  };
  const ceil = layout.ceilings || [];
  // lowest ceiling above height y at (x,z)
  const ceilingAbove = (x, z, y) => { let best = Infinity; for (const c of ceil) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 && c.y > y && c.y < best) best = c.y; return best; };
  const camCols = cols.filter((c) => c.kind === 'wall' || c.kind === 'glass' || c.kind === 'site' || c.kind === 'stair');
  // distance along a ray (unit direction) to the first wall, glass or garden wall; Infinity if none within maxT
  const castRay = (ox, oy, oz, dx, dy, dz, maxT) => {
    let best = maxT;
    for (const c of camCols) {
      const rx = ox - c.cx, rz = oz - c.cz;
      const lx = rx * c.cos - rz * c.sin, lz = rx * c.sin + rz * c.cos, ldx = dx * c.cos - dz * c.sin, ldz = dx * c.sin + dz * c.cos;
      let t0 = 0, t1 = best;
      const slab = (o, d, lo, hi) => { if (Math.abs(d) < 1e-9) return o >= lo && o <= hi; let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1; };
      if (slab(lx, ldx, -c.hx, c.hx) && slab(oy, dy, c.y0, c.y1) && slab(lz, ldz, -c.hz, c.hz)) best = Math.min(best, t0);
    }
    return best;
  };
  return { cols, walk, bounds, groundAt, terrainY: layout.terrainY, ceilingAbove, castRay };
}

// push the circle (x,z) out of every collider that is in the way at this height
function resolve(world, p, feet) {
  const R = PLAYER.radius, lo = feet + PLAYER.step + 0.02, hi = feet + PLAYER.height;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const c of world.cols) {
      if (c.y1 <= lo || c.y0 >= hi) continue;
      const dx = p.x - c.cx, dz = p.z - c.cz;
      if (dx * dx + dz * dz > (c.r + R) * (c.r + R)) continue;
      // box rotation is about the y axis: local = R^-1 * d  with  ry as stored (counter-clockwise seen from above)
      const ux = dx * c.cos - dz * c.sin, uz = dx * c.sin + dz * c.cos;
      const qx = Math.max(-c.hx, Math.min(c.hx, ux)), qz = Math.max(-c.hz, Math.min(c.hz, uz));
      let nx = ux - qx, nz = uz - qz, d = Math.hypot(nx, nz);
      let pushx, pushz;
      if (d > 1e-6) {
        if (d >= R) continue;
        pushx = (nx / d) * (R - d); pushz = (nz / d) * (R - d);
      } else { // centre inside the box: leave by the nearest face
        const ex = c.hx - Math.abs(ux), ez = c.hz - Math.abs(uz);
        if (ex < ez) { pushx = Math.sign(ux || 1) * (ex + R); pushz = 0; } else { pushx = 0; pushz = Math.sign(uz || 1) * (ez + R); }
      }
      // back to world
      p.x += pushx * c.cos + pushz * c.sin; p.z += -pushx * c.sin + pushz * c.cos;
      moved = true;
    }
    if (!moved) break;
  }
  const b = world.bounds;
  p.x = Math.max(b.x0, Math.min(b.x1, p.x)); p.z = Math.max(b.z0, Math.min(b.z1, p.z));
}

// input: { fwd: -1..1, strafe: -1..1, turn: -1..1 (rad/s scale), run: bool }
export function stepPlayer(world, p, input, dt) {
  dt = Math.min(dt, 0.05);
  const x0 = p.x, z0 = p.z;
  if (input.turn) p.yaw += input.turn * 1.8 * dt;
  let f = input.fwd || 0, s = input.strafe || 0;
  const len = Math.hypot(f, s);
  if (len > 1) { f /= len; s /= len; }
  const speed = (input.run ? PLAYER.run : PLAYER.walk);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let vx = (fx * f + rx * s) * speed, vz = (fz * f + rz * s) * speed;
  const dist = Math.hypot(vx, vz) * dt;
  const n = Math.max(1, Math.ceil(dist / 0.08));
  for (let i = 0; i < n; i++) {
    p.x += vx * dt / n; p.z += vz * dt / n;
    resolve(world, p, p.y);
    // vertical: climb steps, fall when there is nothing underneath
    const g = world.groundAt(p.x, p.z, p.y);
    if (g >= p.y - 1e-6) { p.y = g; p.vy = 0; }
    else if (p.vy === 0 && p.y - g <= PLAYER.step) { p.y = g; }              // walking down stairs and ramps: stay on the ground
    else {
      p.vy -= 9.8 * dt / n; p.y += p.vy * dt / n;
      if (p.y <= g) { p.y = g; p.vy = 0; }
    }
  }
  // idle: still settle onto the floor
  if (dist === 0) {
    const g = world.groundAt(p.x, p.z, p.y);
    if (g >= p.y) { p.y = g; p.vy = 0; } else { p.vy -= 9.8 * dt; p.y = Math.max(g, p.y + p.vy * dt); }
  }
  p.speed = dt > 0 ? Math.hypot(p.x - x0, p.z - z0) / dt : 0;
  if (p.speed > 0.15) { p.vx = (p.x - x0) / dt; p.vz = (p.z - z0) / dt; }
}
