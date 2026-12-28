// Third-person camera: behind and above the visitor, pulled in so it never goes through walls or
// glass or ceilings, sliding into first person in tight rooms. THREE is passed in so the walk test can
// run this under node with the same vendored build.
export function createCameraRig({ THREE, camera, world, player, me = null, getView }) {
  const head = new THREE.Vector3(), camPos = new THREE.Vector3(), eyePos = new THREE.Vector3(), fpQ = new THREE.Quaternion(), lookQ = new THREE.Quaternion(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  let freeD = 3.3, fpBlend = getView() === 'first' ? 1 : 0;
  return {
    get blend() { return fpBlend; },
    update(dt, eyeY) {
      eyePos.set(player.x, eyeY, player.z);
      eul.set(player.pitch, player.yaw, 0); fpQ.setFromEuler(eul);
      if (getView() === 'first') { camera.position.copy(eyePos); camera.quaternion.copy(fpQ); fpBlend = 1; if (me) me.group.visible = false; return; }
      player.pitch = Math.max(-1.05, Math.min(0.2, player.pitch));
      const elev = -player.pitch, ce = Math.cos(elev), D0 = camera.aspect < 1 ? 4.0 : 3.3;
      head.set(player.x, eyeY - 0.1, player.z);
      const dx = Math.sin(player.yaw) * ce, dy = Math.sin(elev), dz = Math.cos(player.yaw) * ce;
      let free = Math.max(0, world.castRay(head.x, head.y, head.z, dx, dy, dz, D0 + 0.3) - 0.3);
      if (free > D0) free = D0;
      freeD = free < freeD ? free : freeD + (free - freeD) * (1 - Math.exp(-5 * dt));
      const d = Math.min(freeD, free);
      camPos.set(head.x + dx * d, head.y + dy * d, head.z + dz * d);
      const ceil = world.ceilingAbove(camPos.x, camPos.z, player.y + 1.0); if (camPos.y > ceil - 0.15) camPos.y = ceil - 0.15;
      const floorY = world.groundAt(camPos.x, camPos.z, player.y) + 0.25; if (camPos.y < floorY) camPos.y = Math.min(floorY, ceil - 0.15);
      // the clamps above bent the line: cast once more along the final line
      { const vx = camPos.x - head.x, vy = camPos.y - head.y, vz = camPos.z - head.z, len = Math.hypot(vx, vy, vz);
        if (len > 0.01) { const hit = world.castRay(head.x, head.y, head.z, vx / len, vy / len, vz / len, len + 0.3) - 0.3; if (hit < len) { const s = Math.max(0, hit) / len; camPos.set(head.x + vx * s, head.y + vy * s, head.z + vz * s); } } }
      // tight room: slide into first person
      fpBlend += ((d < 1.15 ? 1 : 0) - fpBlend) * (1 - Math.exp(-6 * dt));
      const b = fpBlend * fpBlend * (3 - 2 * fpBlend);
      m4.lookAt(camPos, head, camera.up); lookQ.setFromRotationMatrix(m4);
      camera.position.copy(camPos).lerp(eyePos, b);
      camera.quaternion.copy(lookQ).slerp(fpQ, b);
      if (me) me.group.visible = fpBlend < 0.7;
    },
  };
}
