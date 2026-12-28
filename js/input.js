// Keyboard, mouse (pointer lock) and touch (stick + drag to look). Writes look into player-state,
// and exposes the movement request for physics.js.
import { player } from './player-state.js';

export function createInput(canvas) {
  const keys = new Set();
  const st = { fwd: 0, strafe: 0, turn: 0, run: false, locked: false, touch: false };
  const stick = { x: 0, y: 0 };
  let runToggle = false;
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  st.touch = isTouch;

  const clampPitch = () => { player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch)); };
  const look = (dx, dy, k) => { player.yaw -= dx * k; player.pitch -= dy * k; clampPitch(); };

  addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyM') st.onMenu && st.onMenu();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // mouse look: pointer lock when available, drag otherwise
  document.addEventListener('pointerlockchange', () => { st.locked = document.pointerLockElement === canvas; st.onLock && st.onLock(st.locked); });
  // while leaving notes (st.aim) a click places a note instead of taking the mouse
  canvas.addEventListener('click', () => { if (!isTouch && !st.locked && st.enabled && !st.aim) canvas.requestPointerLock && canvas.requestPointerLock(); });
  addEventListener('mousemove', (e) => { if (st.locked) look(e.movementX, e.movementY, 0.0022); });
  let drag = null;
  canvas.addEventListener('mousedown', (e) => { if (!st.locked && !isTouch && st.enabled) drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('mouseup', () => { drag = null; });
  addEventListener('mousemove', (e) => { if (drag && !st.locked) { look(e.clientX - drag.x, e.clientY - drag.y, 0.004); drag.x = e.clientX; drag.y = e.clientY; } });

  // touch
  const stickEl = document.getElementById('stick'), knob = document.getElementById('knob'), runBtn = document.getElementById('run');
  let stickId = null, lookId = null, lookPos = null, sCenter = null;
  const R = 52;
  function setKnob(dx, dy) { knob.style.transform = `translate(${dx}px,${dy}px)`; }
  stickEl.addEventListener('touchstart', (e) => {
    e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier;
    const r = stickEl.getBoundingClientRect(); sCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; moveStick(t);
  }, { passive: false });
  function moveStick(t) {
    let dx = t.clientX - sCenter.x, dy = t.clientY - sCenter.y; const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    setKnob(dx, dy); stick.x = dx / R; stick.y = dy / R;
  }
  runBtn.addEventListener('touchstart', (e) => { e.preventDefault(); runToggle = !runToggle; runBtn.classList.toggle('on', runToggle); }, { passive: false });
  runBtn.addEventListener('click', () => { runToggle = !runToggle; runBtn.classList.toggle('on', runToggle); });
  canvas.addEventListener('touchstart', (e) => {
    if (!st.enabled) return;
    for (const t of e.changedTouches) if (lookId === null) { lookId = t.identifier; lookPos = { x: t.clientX, y: t.clientY }; }
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) moveStick(t);
      else if (t.identifier === lookId) { look(t.clientX - lookPos.x, t.clientY - lookPos.y, 0.0045); lookPos = { x: t.clientX, y: t.clientY }; }
    }
    if (stickId !== null || lookId !== null) e.preventDefault();
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; stick.x = stick.y = 0; setKnob(0, 0); }
      if (t.identifier === lookId) lookId = null;
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);

  st.read = () => {
    let f = 0, s = 0, turn = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyD')) s += 1;
    if (keys.has('KeyA')) s -= 1;
    if (keys.has('ArrowLeft')) turn += 1;
    if (keys.has('ArrowRight')) turn -= 1;
    f += -stick.y; s += stick.x;
    return { fwd: Math.max(-1, Math.min(1, f)), strafe: Math.max(-1, Math.min(1, s)), turn, run: keys.has('ShiftLeft') || keys.has('ShiftRight') || runToggle };
  };
  return st;
}
