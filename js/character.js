// A simple cel-shaded person with idle, walk and run animation, 1.75 m tall and about 45 cm across the shoulders. Colours are parameters:
//   createCharacter(mats, { skin, hair, top, bottom, shoes, strap })
// The same function will draw the other visitors' avatars in the next step.
import * as THREE from '../vendor/three/three.module.min.js';
import { idOf } from './build.js';

export const DEFAULT_LOOK = { skin: '#e7b48e', hair: '#27303a', top: '#f1bf48', bottom: '#c8564a', shoes: '#dfe8d9', strap: '#7b5a44' };

export function createCharacter(mats, look = {}) {
  const L = { ...DEFAULT_LOOK, ...look };
  const parts = {}; // material per colour role, so colours can change later
  const M = (role, extra = {}) => (parts[role] = parts[role] || mats.toon({ color: L[role], vertexColors: false, noAO: true, ...extra }));
  const mesh = (geo, role, name) => {
    const n = geo.attributes.position.count; geo.setAttribute('mid', new THREE.Float32BufferAttribute(new Float32Array(n).fill(idOf('char-' + (name || role))), 1));
    const m = new THREE.Mesh(geo, M(role)); m.castShadow = true; return m;
  };
  const root = new THREE.Group(); root.name = 'character';
  const body = new THREE.Group(); root.add(body);
  // legs: thigh (bottom colour) and shin (skin), shoe
  const legs = [-1, 1].map((s) => {
    const hip = new THREE.Group(); hip.position.set(s * 0.075, 0.84, 0); body.add(hip);
    const thigh = mesh(new THREE.CapsuleGeometry(0.074, 0.24, 4, 8), 'bottom', 'shorts'); thigh.position.y = -0.17; hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -0.36; hip.add(knee);
    const shin = mesh(new THREE.CapsuleGeometry(0.052, 0.3, 4, 8), 'skin', 'skin'); shin.position.y = -0.2; knee.add(shin);
    const sock = mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.12, 8), 'shoes', 'shoes'); sock.position.y = -0.4; knee.add(sock);
    const shoe = mesh(new THREE.BoxGeometry(0.1, 0.08, 0.25), 'shoes', 'shoes'); shoe.position.set(0, -0.46, -0.05); knee.add(shoe);
    return { hip, knee };
  });
  const torso = new THREE.Group(); torso.position.y = 1.12; body.add(torso);
  const chest = mesh(new THREE.CapsuleGeometry(0.14, 0.3, 4, 10), 'top', 'top'); chest.scale.set(1.0, 1, 0.75); torso.add(chest);
  const strap = mesh(new THREE.BoxGeometry(0.04, 0.58, 0.25), 'strap', 'strap'); strap.rotation.z = 0.62; strap.position.set(0.0, 0.0, 0); strap.scale.set(1, 1, 0.82); torso.add(strap);
  const bag = mesh(new THREE.BoxGeometry(0.2, 0.16, 0.07), 'strap', 'strap'); bag.position.set(-0.16, -0.2, 0.12); torso.add(bag);
  const arms = [-1, 1].map((s) => {
    const sh = new THREE.Group(); sh.position.set(s * 0.185, 0.2, 0); torso.add(sh);
    const up = mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 8), 'top', 'top'); up.position.y = -0.1; sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.2; sh.add(el);
    const lo = mesh(new THREE.CapsuleGeometry(0.041, 0.2, 4, 8), 'skin', 'skin'); lo.position.y = -0.14; el.add(lo);
    const hand = mesh(new THREE.SphereGeometry(0.048, 8, 6), 'skin', 'skin'); hand.position.y = -0.29; el.add(hand);
    return { sh, el };
  });
  const head = new THREE.Group(); head.position.y = 0.44; head.scale.setScalar(0.87); torso.add(head);
  const skull = mesh(new THREE.SphereGeometry(0.15, 14, 12), 'skin', 'skin'); skull.scale.set(0.95, 1.06, 1); head.add(skull);
  const neck = mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8), 'skin', 'skin'); neck.position.y = -0.14; head.add(neck);
  const hairCap = mesh(new THREE.SphereGeometry(0.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), 'hair', 'hair'); hairCap.position.set(0, 0.05, 0.03); hairCap.scale.set(1, 1.04, 1.05); head.add(hairCap);
  const fringe = mesh(new THREE.BoxGeometry(0.17, 0.035, 0.05), 'hair', 'hair'); fringe.position.set(0, 0.125, -0.115); fringe.rotation.x = 0.2; head.add(fringe);
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.024, 8, 6), 'strap', 'eye'); eye.material = parts.eyeMat = parts.eyeMat || mats.toon({ color: '#1b2430', vertexColors: false, noAO: true }); eye.scale.set(1, 1.35, 0.5); eye.position.set(s * 0.058, 0.01, -0.147);
    const hl = mesh(new THREE.SphereGeometry(0.008, 6, 5), 'shoes', 'eye'); hl.position.set(s * 0.058 + 0.007, 0.022, -0.158); head.add(hl);
    const cheek = mesh(new THREE.SphereGeometry(0.022, 6, 5), 'skin', 'blush'); cheek.material = parts.blush = parts.blush || mats.toon({ color: '#e99a8a', vertexColors: false, noAO: true }); cheek.scale.set(1, 0.6, 0.4); cheek.position.set(s * 0.085, -0.04, -0.14); head.add(cheek); head.add(eye);
    const ear = mesh(new THREE.SphereGeometry(0.035, 6, 5), 'skin', 'skin'); ear.position.set(s * 0.145, -0.01, 0); head.add(ear);
  }
  const mouth = mesh(new THREE.TorusGeometry(0.03, 0.005, 4, 10, Math.PI), 'strap', 'eye'); mouth.material = parts.eyeMat; mouth.rotation.z = Math.PI; mouth.position.set(0, -0.055, -0.148); head.add(mouth);
  const nose = mesh(new THREE.SphereGeometry(0.018, 6, 5), 'skin', 'skin'); nose.position.set(0, -0.03, -0.15); head.add(nose);

  let phase = 0, t = 0, speedSm = 0;
  return {
    group: root,
    setLook(l) { Object.assign(L, l); for (const [k, m] of Object.entries(parts)) if (L[k] && m.color) m.color.set(L[k]); },
    // speed in m/s (0 = idle, ~1.7 walk, ~3.6 run). Faces -z locally.
    update(dt, speed) {
      t += dt; speedSm += (speed - speedSm) * Math.min(1, dt * 10);
      const k = Math.min(1, speedSm / 1.7), run = THREE.MathUtils.smoothstep(speedSm, 1.9, 3.4);
      phase += dt * (speedSm * (3.4 + 0.8 * run) + 0.0);
      const swing = k * (0.55 + 0.55 * run), s = Math.sin(phase), c = Math.cos(phase);
      legs[0].hip.rotation.x = s * swing; legs[1].hip.rotation.x = -s * swing;
      legs[0].knee.rotation.x = Math.max(0, -c) * swing * 1.3; legs[1].knee.rotation.x = Math.max(0, c) * swing * 1.3;
      arms[0].sh.rotation.x = -s * swing * 0.9 + 0.05; arms[1].sh.rotation.x = s * swing * 0.9 + 0.05;
      arms[0].sh.rotation.z = 0.06 + (1 - k) * 0.03 * Math.sin(t * 1.3); arms[1].sh.rotation.z = -0.06 - (1 - k) * 0.03 * Math.sin(t * 1.1);
      arms[0].el.rotation.x = -0.15 - run * 0.9 - k * 0.2; arms[1].el.rotation.x = -0.15 - run * 0.9 - k * 0.2;
      body.position.y = Math.abs(s) * 0.035 * swing + (1 - k) * Math.sin(t * 2.0) * 0.004;
      torso.rotation.x = -0.05 - run * 0.2; torso.rotation.y = s * 0.12 * k; head.rotation.y = -s * 0.05 * k; head.rotation.x = 0.05 + (1 - k) * Math.sin(t * 0.7) * 0.03;
      torso.scale.y = 1 + (1 - k) * Math.sin(t * 2.0) * 0.008;
    },
  };
}
