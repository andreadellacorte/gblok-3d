// The visitor's state lives here and nowhere else, so a networking layer can read it (send it to
// other visitors) and write other visitors' copies later. Units: metres and radians.
//   x, z   position on the ground plane (north is -z)
//   y      height of the feet; the eye is `eye` metres above it
//   facing the way the body points (radians, same convention as yaw); speed in m/s for the walk cycle
//   yaw    0 looks north (-z), +PI/2 looks west; pitch > 0 looks up
export const player = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vy: 0, eye: 1.65, speed: 0, vx: 0, vz: 0, facing: 0 };

// What a network layer would send about us (plain numbers, small).
export function snapshot() {
  const p = player;
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, facing: p.facing, speed: p.speed };
}

export function teleport(x, y, z, yaw = 0, pitch = 0) {
  Object.assign(player, { x, y, z, yaw, pitch, vy: 0 });
}
