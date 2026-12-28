import * as THREE from '../vendor/three/three.module.min.js';
import * as D from './data.js';
import { buildLayout, px, pz, planX, planY } from './layout.js';
import { createWorld, stepPlayer } from './physics.js';
import { buildScene, nameOfId, tagOfId } from './build.js';
import { createPost } from './post.js';
import { createCharacter, DEFAULT_LOOK } from './character.js';
import { player, teleport } from './player-state.js';
import { createInput } from './input.js';
import { createAvatarLayer } from './avatars.js';
import { createCameraRig } from './camera-rig.js';
import { createNotes } from './notes.js';

const T0 = performance.now(), q = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const small = Math.min(innerWidth, innerHeight) < 700 || isTouch;
// quality: high on desktop, medium on phones; the menu switch is remembered and reloads the page
let quality = q.get('q') || localStorage.getItem('gblok-quality') || (small ? 'medium' : 'high');
if (quality !== 'high' && quality !== 'medium') quality = 'medium';
let view = q.get('view') || localStorage.getItem('gblok-view') || 'third';   // 'third' (behind you) or 'first'

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, 2);
renderer.setPixelRatio(ratio);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;

const layout = buildLayout();
const world = createWorld(layout);
const built = buildScene({ layout, renderer, quality, shadowSize: quality === 'high' && !small ? 4096 : 2048 });
const { scene } = built;
const tBuilt = performance.now() - T0;
const post = createPost(renderer, { quality });
const avatars = createAvatarLayer(scene);          // other visitors will appear here later
const look = { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem('gblok-look') || '{}') };
const me = createCharacter(built.mats, look); scene.add(me.group);

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 6000);
camera.rotation.order = 'YXZ';
let topCam = null;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w >= h ? 66 : Math.min(98, (2 * Math.atan(Math.tan((78 * Math.PI) / 360) / (w / h)) * 180) / Math.PI);
  camera.updateProjectionMatrix();
  post.resize();
  if (topCam) { const s = topCam.half; topCam.cam.left = -s * (w / h); topCam.cam.right = s * (w / h); topCam.cam.top = s; topCam.cam.bottom = -s; topCam.cam.updateProjectionMatrix(); }
}
addEventListener('resize', resize);

// ---- UI ------------------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const overlay = $('overlay'), enter = $('enter'), menu = $('menu'), hint = $('hint');
const input = createInput(canvas);
input.enabled = false;
let eyeY = 0;
function goTo(id) {
  const s = D.SPOTS.find((x) => x.id === id) || D.SPAWN;
  const p = layout.spot(s); const g = world.groundAt(p.x, p.z, s.z + 0.5);
  teleport(p.x, Math.max(g, s.z), p.z, p.yaw, view === 'first' ? 0 : -0.2);
  player.facing = p.yaw; eyeY = player.y + player.eye;
}
for (const s of D.SPOTS) { const b = document.createElement('button'); b.textContent = s.label; b.onclick = () => { goTo(s.id); closeMenu(); }; $('spots').appendChild(b); }
function openMenu() { menu.classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock(); input.enabled = false; }
function closeMenu() { menu.classList.add('hidden'); input.enabled = true; if (!isTouch) hint.classList.toggle('hidden', input.locked); }
$('menuBtn').onclick = openMenu; $('closeMenu').onclick = closeMenu;
input.onMenu = () => (menu.classList.contains('hidden') ? openMenu() : closeMenu());
input.onLock = (l) => { hint.classList.toggle('hidden', l || isTouch || !input.enabled); };
function setView(v) { view = v; localStorage.setItem('gblok-view', v); $('viewBtn').textContent = v === 'first' ? 'Behind me' : 'My eyes'; if (v === 'third') player.pitch = Math.min(player.pitch, -0.15); }
$('viewBtn').onclick = () => setView(view === 'first' ? 'third' : 'first'); setView(view);
for (const [id, label] of [['high', 'High quality'], ['medium', 'Medium (phones)']]) {
  const b = document.createElement('button'); b.textContent = label; b.className = 'q' + (id === quality ? ' on' : ''); b.onclick = () => { localStorage.setItem('gblok-quality', id); location.reload(); }; $('quality').appendChild(b);
}
let tod = q.get('time') || localStorage.getItem('gblok-time') || 'day';
function setTod(n) { tod = n; localStorage.setItem('gblok-time', n); built.setTime(n); renderer.shadowMap.needsUpdate = true; $('timeBtn').textContent = n === 'day' ? 'Day' : n === 'sunset' ? 'Sunset' : 'Night'; }
$('timeBtn').onclick = () => setTod(tod === 'day' ? 'sunset' : tod === 'sunset' ? 'night' : 'day'); setTod(tod);
enter.onclick = () => {
  overlay.classList.add('hidden'); input.enabled = true;
  if (isTouch) $('touch').classList.remove('hidden'); else { canvas.requestPointerLock && canvas.requestPointerLock(); hint.classList.remove('hidden'); }
};

// ---- debug / test hooks (also used for the screenshots) -----------------------------------------
window.__gblok = { player, world, layout, renderer, camera, scene, goTo, THREE, D, quality, post, me };
goTo(q.get('spot') || 'entrance');
if (q.has('cx')) { // plan position in cm
  const x = px(+q.get('cx')), z = pz(+q.get('cy')); const g = world.groundAt(x, z, +(q.get('lvl') || 0) + 0.5);
  teleport(x, g, z, +(q.get('yaw') || 0) * Math.PI / 180, +(q.get('pitch') || 0) * Math.PI / 180); player.facing = player.yaw + (+q.get('face') || 0) * Math.PI / 180; eyeY = player.y + player.eye;
}
if (q.has('yaw') && !q.has('cx')) player.yaw = +q.get('yaw') * Math.PI / 180;
if (q.has('pitch') && !q.has('cx')) player.pitch = +q.get('pitch') * Math.PI / 180;
let freeCam = null;
if (q.has('cam')) { // cam=X,Y,H(m) & look=X,Y,H  in plan cm / metres
  const c = q.get('cam').split(',').map(Number), l = (q.get('look') || '7200,-900,1').split(',').map(Number);
  freeCam = { p: new THREE.Vector3(px(c[0]), c[2], pz(c[1])), l: new THREE.Vector3(px(l[0]), l[2], pz(l[1])), fov: +(q.get('fov') || 0) };
}
if (q.has('top')) { // orthographic plan view, cut at a given height, no outlines
  const cut = +(q.get('cut') || 1.6), half = +q.get('top');
  renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cut)];
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  const c = (q.get('at') || '7200,-900').split(',').map(Number);
  cam.position.set(px(c[0]), 100, pz(c[1])); cam.up.set(0, 0, -1); cam.lookAt(px(c[0]), 0, pz(c[1]));
  topCam = { cam, half }; post.enabled = false;
}
if (q.get('overlay') === '0') { overlay.classList.add('hidden'); input.enabled = true; hint.classList.add('hidden'); if (isTouch) $('touch').classList.remove('hidden'); }
if (q.get('ui') === '0') { document.querySelectorAll('.hud').forEach((e) => e.classList.add('hidden')); }
if (q.get('lines') === '0') post.enabled = false;
if (q.get('clay') === '1') post.clay = true;                 // plain grey version, for checking shapes against photos
resize();
enter.disabled = false; enter.textContent = 'Enter';

// ---- camera: behind and above you, pulled in at walls, first person in tight rooms -----------------
const rig = createCameraRig({ THREE, camera, world, player, me, getView: () => view });
function updateCamera(dt) { rig.update(dt, eyeY); }

// ---- feedback notes: N or the Note button, click anything, write; the list exports for Claude ----
const notes = createNotes({ THREE, scene, camera, canvas, world, player, input, me, layout, nameOfId, tagOfId, planX, planY, px, pz, getTime: () => tod, getInfo: () => ({ view, quality }),
  teleport: (x, y, z, yaw, pitch) => { teleport(x, y, z, yaw, pitch); player.facing = yaw; eyeY = player.y + player.eye; } });
window.__gblok.notes = notes;

// ---- loop ------------------------------------------------------------------------------------
let last = performance.now(), t = 0, first = true, frames = 0, fpsT = 0, slow = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  renderer.info.reset();
  const now = performance.now(); const dt = Math.min((now - last) / 1000, 0.1); last = now; t += dt;
  const live = !freeCam && !topCam;
  if (live) stepPlayer(world, player, input.enabled ? input.read() : { fwd: 0, strafe: 0, turn: 0, run: false }, dt);
  eyeY += (player.y + player.eye - eyeY) * (1 - Math.exp(-14 * dt));    // smooth stairs
  // the body turns towards where you are going
  if (player.speed > 0.2) { const target = Math.atan2(-player.vx, -player.vz); let df = target - player.facing; df = Math.atan2(Math.sin(df), Math.cos(df)); player.facing += df * (1 - Math.exp(-12 * dt)); }
  me.group.position.set(player.x, player.y, player.z); me.group.rotation.y = player.facing; me.update(dt, live ? player.speed : 0);
  if (freeCam) { camera.position.copy(freeCam.p); camera.lookAt(freeCam.l); if (freeCam.fov) { camera.fov = freeCam.fov; camera.updateProjectionMatrix(); } me.group.visible = !q.has('nochar'); }
  else updateCamera(dt);
  camera.updateMatrixWorld();
  notes.update();
  built.update(t);
  if (first) { renderer.shadowMap.needsUpdate = true; first = false; }
  if (topCam) { me.group.visible = false; renderer.render(scene, topCam.cam); } else post.render(scene, camera);
  frames++; fpsT += dt;
  if (q.has('info') && frames === 1) console.log('LOAD', JSON.stringify({ sceneBuiltMs: Math.round(tBuilt), firstPictureMs: Math.round(performance.now() - T0), nav: Math.round(performance.timing ? performance.timing.responseEnd - performance.timing.navigationStart : 0) }));
  if (q.has('info') && frames === 6) { const i = renderer.info; console.log('INFO', JSON.stringify({ calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, quality, ratio })); }
  if (fpsT > 2) {
    const fps = frames / fpsT; window.__fps = fps; frames = 0; fpsT = 0;
    // keep it smooth: drop the pixel ratio a step when the frame rate stays low
    if (fps < 28 && ratio > 1.0 && input.enabled && !topCam) { slow++; if (slow >= 2) { ratio = Math.max(1.0, ratio - 0.25); resize(); slow = 0; } } else slow = 0;
  }
  window.__ready = true;
});
