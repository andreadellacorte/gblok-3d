// Place for other visitors' avatars (step 2: networking and voice are not built yet).
// A peer is { id, x, y, z, yaw, pitch } in the same units as player-state.js. Whoever adds the
// network layer calls setPeer() when a message arrives and removePeer() when someone leaves.
import * as THREE from '../vendor/three/three.module.min.js';

export function createAvatarLayer(scene) {
  const group = new THREE.Group(); group.name = 'avatars'; scene.add(group);
  const peers = new Map();
  const bodyGeo = new THREE.CapsuleGeometry(0.22, 1.1, 4, 8); bodyGeo.translate(0, 0.8, 0);
  const headGeo = new THREE.SphereGeometry(0.14, 12, 8); headGeo.translate(0, 1.58, 0);
  const noseGeo = new THREE.BoxGeometry(0.06, 0.06, 0.12); noseGeo.translate(0, 1.58, -0.15);
  function make(color) {
    const g = new THREE.Group(); const m = new THREE.MeshLambertMaterial({ color });
    g.add(new THREE.Mesh(bodyGeo, m), new THREE.Mesh(headGeo, m), new THREE.Mesh(noseGeo, new THREE.MeshLambertMaterial({ color: '#f1e2c8' })));
    return g;
  }
  return {
    group,
    setPeer(p) {
      let a = peers.get(p.id);
      if (!a) { a = make(new THREE.Color().setHSL((peers.size * 0.37) % 1, 0.6, 0.55)); peers.set(p.id, a); group.add(a); }
      a.position.set(p.x, p.y, p.z); a.rotation.y = p.yaw;
    },
    removePeer(id) { const a = peers.get(id); if (a) { group.remove(a); peers.delete(id); } },
    count: () => peers.size,
  };
}
