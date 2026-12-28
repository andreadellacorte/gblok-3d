// Feedback notes: press N (or the Note button), tap any part of the house and write what is wrong with it.
// Each note keeps the spot it was left on (plan cm and height), WHICH element that was (from the element tags that layout.js and build.js put on
// every piece of geometry, named by js/places.js), the room or area, what else was in view, and everything needed to see the same frame again
// (camera, field of view, window, quality, build). The exported list is made to be pasted to Claude, without a picture.
// Notes stay in this browser (localStorage) until cleared; nothing is sent anywhere.
//
//   createNotes({ THREE, scene, camera, canvas, world, player, input, me, layout, nameOfId, tagOfId, planX, planY, px, pz, getTime, getInfo, teleport })
//   .update()   once a frame, after the camera moved: places the numbered pins
//   .toMarkdown() / .toJSON()   the export
import { describe, placeAt, placeFacing, nearest } from './places.js';
import { BUILD } from './version.js';
const KEY = 'gblok-notes';

export function createNotes(o) {
  const { THREE, scene, camera, canvas, world, player, input, me, layout, nameOfId, tagOfId, planX, planY, px, pz } = o;
  const $ = (id) => document.getElementById(id);
  const btn = $('notesBtn'), bar = $('noteBar'), form = $('noteForm'), text = $('noteText'), where = $('noteWhere'),
    panel = $('notesPanel'), list = $('notesList'), pins = $('notePins'), count = $('notesCount');
  let notes = [];
  try { notes = JSON.parse(localStorage.getItem(KEY) || '[]'); if (!Array.isArray(notes)) notes = []; notes = notes.filter((x) => x && typeof x === 'object' && typeof x.text === 'string'); } catch { notes = []; }
  notes.forEach((x, i) => { if (!Number.isFinite(x.n)) x.n = i + 1; });
  let aiming = false, draft = null, editing = null;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch { /* storage full or blocked: the notes stay in this page until it is closed */ } render(); };
  const r1 = (v) => Math.round(v), r2 = (v) => Math.round(v * 100) / 100, r10 = (v) => Math.round(v * 10) / 10;
  const deg = (r) => (r * 180) / Math.PI;
  const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

  // ---- picking -------------------------------------------------------------------------------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), dirV = new THREE.Vector3();
  ray.layers.enableAll();   // glass and curtains live on layer 1
  let meshes = null;
  const isMine = (m) => { for (let p = m; p; p = p.parent) if (p === me.group) return true; return false; };
  const skipped = (m) => { for (let p = m; p; p = p.parent) if (!p.visible || p.userData.sky || p.userData.nopick) return true; return false; };
  const pickable = () => { if (!meshes) { meshes = []; scene.traverse((m) => { if ((m.isMesh || m.isInstancedMesh) && !isMine(m)) meshes.push(m); }); } return meshes.filter((m) => !skipped(m)); };
  function surfaceOf(hit) {
    const g = hit.object.geometry, a = g && g.attributes.mid;
    if (a && hit.face) { const n = nameOfId(Math.round(a.getX(hit.face.a))); if (n) return n; }
    const m = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
    return hit.object.name || (m && m.name) || 'unnamed';
  }
  const isGlass = (hit) => /^glass/.test(surfaceOf(hit));
  function levelOf(h) { return h < -1.5 ? 'garage and side-road level' : h > 2.9 ? 'first floor or roof' : 'ground floor level'; }
  function facingOf(n) {   // which way the surface faces, in plan words (north is -z)
    if (n.y > 0.7) return 'top'; if (n.y < -0.7) return 'underside';
    const a = Math.atan2(n.x, -n.z) * 180 / Math.PI; const w = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    return w[((Math.round(a / 45) % 8) + 8) % 8] + ' face';
  }
  const compass = (dx, dz) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
  // what a ray hit is: the element tag (a vertex attribute on the merged meshes, or a tag on the mesh), described in words
  function infoOf(hit) {
    const ob = hit.object, p = hit.point;
    const n = hit.face ? hit.face.normal.clone().transformDirection(ob.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const a = ob.geometry && ob.geometry.attributes.eid;
    const tag = (a && hit.face ? tagOfId(a.getX(hit.face.a)) : '') || ob.userData.tag || '';
    const ctx = { X: planX(p.x), Y: planY(p.z), h: p.y, ne: [n.x, -n.z], up: n.y };
    return { tag, n, ctx, el: tag ? describe(tag, ctx) : null };
  }
  function rayAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(pickable(), false);
  }
  // the main named things in the frame, from the centre outwards: a grid of rays, one name each; walls and ground only to fill up.
  // It is a job done a few rays at a time while the note is being written (a phone would freeze for a second otherwise); Save finishes it.
  function viewJob() {
    const pts = [];
    for (const y of [0, 0.4, -0.4, 0.8, -0.8]) for (const x of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) pts.push([x, y]);
    pts.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
    camera.updateMatrixWorld();
    const rays = pts.map(([x, y]) => { ray.setFromCamera(ndc.set(x, y), camera); return ray.ray.clone(); });   // the frame as it is now
    return { rays, i: 0, named: new Map(), plain: new Map(), sky: 0, all: pickable() };
  }
  function viewStep(job) {
    const rc = new THREE.Raycaster(); rc.layers.enableAll(); rc.ray.copy(job.rays[job.i++]); rc.far = Infinity;
    const hits = rc.intersectObjects(job.all, false);
    if (!hits.length) { job.sky++; return; }
    const take = [hits[0]]; if (isGlass(hits[0])) { const next = hits.slice(1).find((h) => !isGlass(h)); if (next) take.push(next); }
    for (const h of take) {
      const i = infoOf(h), e = i.el || { short: surfaceOf(h), structural: true };
      const bucket = e.structural ? job.plain : job.named; if (!bucket.has(e.short)) bucket.set(e.short, r10(h.distance));
    }
  }
  function viewResult(job, max = 8) {
    const out = [...job.named].slice(0, max);
    for (const kv of job.plain) { if (out.length >= Math.min(max, 5)) break; out.push(kv); }
    const res = out.map(([label, m]) => ({ label, m }));
    if (job.sky >= 3 && res.length < max) res.push({ label: 'sky', m: null });
    return res;
  }
  function sampleView() { const job = viewJob(); while (job.i < job.rays.length) viewStep(job); return viewResult(job); }
  // start the job for a draft note; `finishView` makes sure the draft has its list (Save calls it)
  let job = null;
  function startView(d) {
    const mine = job = viewJob();
    const tick = () => {
      if (job !== mine || draft !== d) return;
      const t = performance.now();
      do { viewStep(mine); } while (mine.i < mine.rays.length && performance.now() - t < 12);
      if (mine.i < mine.rays.length) setTimeout(tick, 16); else { d.inView = viewResult(mine); job = null; }
    };
    setTimeout(tick, 30);
  }
  function finishView() {
    if (!draft || draft.inView || !job) return;
    while (job.i < job.rays.length) viewStep(job);
    draft.inView = viewResult(job); job = null;
  }
  // everything about the frame itself, the same for every kind of note
  function frame() {
    const info = o.getInfo ? o.getInfo() : {};
    camera.getWorldDirection(dirV);
    const look = camera.position.clone().addScaledVector(dirV, 10);
    return {
      cam: { x: r1(planX(camera.position.x)), y: r1(planY(camera.position.z)), h: r2(camera.position.y) },
      look: { x: r1(planX(look.x)), y: r1(planY(look.z)), h: r2(look.y) },
      me: { x: r1(planX(player.x)), y: r1(planY(player.z)), h: r2(player.y), yaw: r1(deg(player.yaw)), pitch: r1(deg(player.pitch)), face: r1(wrap180(deg(player.facing - player.yaw))) },
      stand: placeAt(planX(player.x), planY(player.z), player.y + 0.3).name,
      time: o.getTime(),
      view: { mode: Math.hypot(camera.position.x - player.x, camera.position.z - player.z) < 0.4 ? 'first' : 'third', chosen: info.view || 'third', fov: r10(camera.fov), win: { w: innerWidth, h: innerHeight }, orient: innerWidth >= innerHeight ? 'landscape' : 'portrait', dpr: r2(devicePixelRatio || 1), quality: info.quality || '', touch: !!input.touch },
      inView: null,   // filled in by startView / finishView
      build: BUILD,
    };
  }
  // a tap on a spot; a tap that hits nothing is a note about the sky
  function pick(cx, cy) {
    const hits = rayAt(cx, cy);
    if (!hits.length) {
      const d = ray.ray.direction;
      return { at: null, hit: false, surface: 'sky', facing: '', level: '', indoors: false,
        element: { label: 'the sky (no surface was hit)', short: 'the sky', tag: '', src: '', sure: true, near: [] },
        aim: { bearing: compass(d.x, d.z), up: r1(deg(Math.asin(Math.max(-1, Math.min(1, d.y))))) },
        ...frame() };
    }
    const hit = hits[0], i = infoOf(hit), p = hit.point, n = i.n;
    const covered = world.ceilingAbove(p.x, p.z, p.y + 0.05) < Infinity;
    const pl = placeFacing(i.ctx.X, i.ctx.Y, p.y, i.ctx.ne, i.ctx.up);
    const indoors = pl.room;   // the room the surface looks into; a surface outdoors under a roof is outdoors and covered
    let element;
    if (i.el) {
      element = { label: i.el.label, short: i.el.short, tag: i.tag, src: i.el.src, sure: true, near: i.el.structural ? nearest(layout.boxes, p.x, p.y, p.z, 0.6, 2, '', { ne: i.ctx.ne, up: i.ctx.up }) : [] };
    } else {   // nothing on this surface says what it is: the nearest tagged piece, and it is said so
      const nn = nearest(layout.boxes, p.x, p.y, p.z, 2, 1, '')[0];
      element = nn ? { label: `nearest: ${nn.label} (${nn.cm} cm away)`, short: `nearest: ${nn.label}`, tag: nn.tag, src: nn.src, sure: false, near: [] }
        : { label: `unidentified (${surfaceOf(hit)})`, short: 'unidentified', tag: '', src: '', sure: false, near: [] };
    }
    if (isGlass(hit)) { const b = hits.slice(1).find((h) => !isGlass(h)); if (b) { const bi = infoOf(b); element.behind = `${bi.el ? bi.el.short : surfaceOf(b)}, ${r10(b.distance)} m from the camera`; } }
    return { at: { x: r1(i.ctx.X), y: r1(i.ctx.Y), h: r2(p.y) }, hit: true, facing: facingOf(n), surface: surfaceOf(hit), level: levelOf(p.y), indoors, covered: covered && !indoors,
      place: pl.name, dist: r10(hit.distance), element, ...frame() };
  }
  // a note about the whole frame, no spot
  function pickView() {
    return { at: null, hit: false, surface: 'view', facing: '', level: '', indoors: false,
      element: { label: 'the whole view (no particular spot)', short: 'the whole view', tag: '', src: '', sure: true, near: [] }, ...frame() };
  }

  // ---- aiming mode ------------------------------------------------------------------------------
  function setAim(on) {
    aiming = on; input.aim = on; bar.classList.toggle('hidden', !on); canvas.classList.toggle('aiming', on); btn.classList.toggle('on', on);
    if (on && document.pointerLockElement) document.exitPointerLock();
    if (!on) closeForm();
  }
  // words typed in a note are never thrown away by a stray tap on Done, Notes or the Note button: Save or Cancel decides
  const writing = () => !form.classList.contains('hidden') && !editing && text.value.trim().length > 0;
  function leaveAim() { if (writing()) { flash('Save or cancel the note you are writing first.'); return false; } setAim(false); return true; }
  // a tap or click (not a drag) on the view while aiming leaves a note there
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { if (aiming) down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!aiming || !down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved > 8) return;
    if (!form.classList.contains('hidden')) { flash('Save or cancel the note you are writing first.'); return; }   // a tap that closes the keyboard must not throw the text away
    openForm(pick(e.clientX, e.clientY), e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  const barMsg = bar.querySelector('.msg'), barHTML = barMsg.innerHTML;
  function flash(msg) { barMsg.textContent = msg; bar.classList.add('warn'); clearTimeout(flash.t); flash.t = setTimeout(() => { bar.classList.remove('warn'); barMsg.innerHTML = barHTML; }, 2600); }

  // one line for the list and the form (old notes have fewer fields)
  function describeNote(d) {
    if (!d.at) return `${d.surface === 'sky' ? 'The sky' : 'The whole view'}${d.stand ? ' · from the ' + d.stand : ''}${d.aim ? ` · looking ${d.aim.bearing}, ${d.aim.up}° up` : ''}`;
    const what = d.element ? d.element.label : `${d.surface}${d.facing ? ', ' + d.facing : ''}`;
    const flag = d.indoors ? 'indoors' : d.covered ? 'under a roof' : 'outdoors', area = d.place ? (what.includes(d.place) ? '' : d.place + ', ') : '';
    return `${what} · ${area}${d.place ? flag : d.level + (d.indoors ? ', indoors' : '')} · plan ${d.at.x}, ${d.at.y} · ${d.at.h.toFixed(2)} m${d.dist != null ? ' · ' + d.dist + ' m away' : ''}`;
  }
  function openForm(d, cx, cy, note = null) {
    draft = d; editing = note; input.enabled = false;
    where.textContent = describeNote(d); text.value = note ? note.text : '';
    form.classList.remove('hidden');
    placeForm(cx, cy);
    $('noteDelete').classList.toggle('hidden', !note);
    text.focus({ preventScroll: true });   // inside the tap, so a phone shows its keyboard
    if (!note && !d.inView) startView(d);
  }
  // on a phone the form sits at the top of what is visible, so the keyboard cannot cover it; on a desktop it opens beside the tap
  const docked = () => input.touch || innerWidth < 700;
  function placeForm(cx, cy) {
    form.classList.toggle('docked', docked());
    const vv = window.visualViewport;
    if (docked()) { form.style.left = ''; form.style.top = ((vv ? vv.offsetTop : 0) + 8) + 'px'; form.style.maxHeight = ((vv ? vv.height : innerHeight) - 16) + 'px'; return; }
    form.style.maxHeight = '';
    const w = form.offsetWidth, h = form.offsetHeight;
    form.style.left = Math.max(8, Math.min(innerWidth - w - 8, cx + 14)) + 'px';
    form.style.top = Math.max(8, Math.min(innerHeight - h - 8, cy - 20)) + 'px';
  }
  const refit = () => { if (!form.classList.contains('hidden') && docked()) placeForm(0, 0); };
  if (window.visualViewport) for (const ev of ['resize', 'scroll']) window.visualViewport.addEventListener(ev, refit);
  addEventListener('resize', refit);
  function closeForm() { form.classList.add('hidden'); text.blur(); draft = null; editing = null; job = null; if (panel.classList.contains('hidden')) input.enabled = true; }
  function commit() {
    const t = text.value.trim();
    if (!t) { closeForm(); return; }
    if (editing) editing.text = t;
    else { finishView(); notes.push({ n: (notes.reduce((m, x) => Math.max(m, x.n), 0) + 1), text: t, ...draft, created: new Date().toISOString() }); }
    save(); closeForm();
  }
  $('noteSave').onclick = commit; $('noteCancel').onclick = closeForm;
  $('noteDelete').onclick = () => { if (editing) { notes = notes.filter((x) => x !== editing); save(); } closeForm(); };
  text.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); closeForm(); }
  });
  addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    if (e.code === 'KeyN' && !e.repeat) { if (panel.classList.contains('hidden')) { if (aiming) leaveAim(); else setAim(true); } }
    if (e.code === 'Escape' && aiming && form.classList.contains('hidden')) setAim(false);
  });
  $('noteBarView').onclick = () => { if (form.classList.contains('hidden')) openForm(pickView(), innerWidth / 2, innerHeight / 2); };

  // ---- pins ----------------------------------------------------------------------------------------
  const v = new THREE.Vector3(), pinEls = new Map();
  function render() {
    for (const [n, el] of pinEls) if (!notes.find((x) => x.n === n && x.at)) { el.remove(); pinEls.delete(n); }
    for (const note of notes) {
      if (!note.at) continue;
      let el = pinEls.get(note.n);
      if (!el) { el = document.createElement('button'); el.className = 'pin'; el.onclick = (e) => { e.stopPropagation(); if (form.classList.contains('hidden')) openForm(note, e.clientX, e.clientY, note); }; pins.appendChild(el); pinEls.set(note.n, el); }
      el.textContent = note.n; el.title = note.text;
    }
    count.textContent = notes.length ? String(notes.length) : '';
    list.innerHTML = '';
    if (!notes.length) list.innerHTML = '<p class="empty">No notes yet. Close this, press <kbd>N</kbd> or the <em>Note</em> button, and tap on anything in the view.</p>';
    for (const note of notes) {
      const row = document.createElement('div'); row.className = 'note';
      const head = document.createElement('div'); head.className = 'nhead';
      const num = document.createElement('b'); num.textContent = note.n;
      const tx = document.createElement('span'); tx.textContent = note.text;
      head.append(num, tx);
      const meta = document.createElement('small'); meta.textContent = describeNote(note);
      const acts = document.createElement('div'); acts.className = 'nacts';
      const go = document.createElement('button'); go.textContent = 'Go there'; go.onclick = () => { goTo(note); };
      const del = document.createElement('button'); del.textContent = 'Delete'; del.onclick = () => { notes = notes.filter((x) => x !== note); save(); };
      acts.append(go, del); row.append(head, meta, acts); list.appendChild(row);
    }
    $('notesBuild').textContent = `Build ${BUILD}`;
  }
  function goTo(note) {
    const m = note.me; if (!m) return;
    o.teleport(px(m.x), m.h, pz(m.y), (m.yaw * Math.PI) / 180, (m.pitch * Math.PI) / 180);
    closePanel();
  }
  function update() {
    if (!notes.length) return;
    const w = innerWidth, h = innerHeight;
    for (const note of notes) {
      const el = pinEls.get(note.n); if (!el || !note.at) continue;
      v.set(px(note.at.x), note.at.h, pz(note.at.y));
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      if (v.z > 1 || v.z < -1 || dist > 60) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      // dim the pins behind walls
      const dx = px(note.at.x) - camera.position.x, dy = note.at.h - camera.position.y, dz = pz(note.at.y) - camera.position.z, len = Math.hypot(dx, dy, dz);
      const hidden = len > 0.2 && world.castRay(camera.position.x, camera.position.y, camera.position.z, dx / len, dy / len, dz / len, len - 0.15) < len - 0.15;
      el.classList.toggle('behind', hidden);
    }
  }

  // ---- export --------------------------------------------------------------------------------------
  const base = () => location.origin + location.pathname;
  // the frame again: the camera, the field of view and the quality, and the visitor where they stood (they are in the picture in third person)
  const viewUrl = (n) => `${base()}?overlay=0&ui=0&time=${n.time || 'day'}&cam=${n.cam.x},${n.cam.y},${n.cam.h}&look=${n.look.x},${n.look.y},${n.look.h}`
    + (n.view ? `&fov=${n.view.fov}&q=${n.view.quality || 'medium'}${n.view.mode === 'first' ? '&nochar=1' : ''}` : '') + `&cx=${n.me.x}&cy=${n.me.y}&lvl=${n.me.h}&yaw=${n.me.yaw}&pitch=${n.me.pitch}` + (n.me.face != null ? `&face=${n.me.face}` : '');
  const standUrl = (n) => `${base()}?overlay=0&time=${n.time || 'day'}&cx=${n.me.x}&cy=${n.me.y}&lvl=${n.me.h}&yaw=${n.me.yaw}&pitch=${n.me.pitch}` + (n.view ? `&view=${n.view.chosen || n.view.mode}&q=${n.view.quality || 'medium'}` : '');
  const at3 = (p) => `plan x ${p.x}, y ${p.y}, height ${p.h.toFixed(2)} m`;
  function noteLines(n) {
    const L = [], el = n.element, vw = n.view;
    if (el) {
      L.push(`- Looking at: ${el.label}${n.at ? (el.sure ? ' (exact hit)' : ' (not a sure hit)') : ''}`);
      if (el.src) L.push(`  - Defined in: ${el.src}`);
      if (el.behind) L.push(`  - Seen through it: ${el.behind}`);
      if (el.near && el.near.length) L.push(`  - Nearest named pieces: ${el.near.map((x) => `${x.label}, ${x.cm} cm away`).join('; ')}`);
    }
    if (n.at) {
      L.push(`- Spot: ${at3(n.at)}${n.place ? '; in the ' + n.place : ''} (${n.level}${n.indoors ? ', indoors' : n.covered ? ', outdoors under a roof' : ', outdoors'})${n.dist != null ? `; ${n.dist} m from the camera` : ''}`);
      L.push(`- Surface: material "${n.surface}"${n.facing ? ', ' + n.facing : ''}`);
    } else if (n.aim) L.push(`- Spot: none; aimed ${n.aim.bearing}, ${n.aim.up}° above the horizon`);
    else L.push('- Spot: none (about the whole view)');
    if (n.inView && n.inView.length) L.push(`- In view, centre outwards: ${n.inView.map((x) => x.label + (x.m != null ? ` (${x.m} m)` : '')).join('; ')}`);
    if (!n.me || !n.cam || !n.look) return L;   // a note edited by hand or damaged: what it has is enough
    L.push(`- Standing: ${n.stand ? 'in the ' + n.stand + ', ' : ''}${at3(n.me)}, facing ${n.me.yaw}° (0 = north, 90 = west); ${n.time || 'day'}${vw ? `; ${vw.mode === 'first' ? 'first person (own eyes)' + (vw.chosen === 'third' ? ', the third-person camera slid in because the spot is tight' : '') : 'third person (camera behind the visitor)'}` : ''}`);
    L.push(`- Camera: ${at3(n.cam)}; looking towards plan x ${n.look.x}, y ${n.look.y}, height ${n.look.h.toFixed(2)} m`);
    if (vw) L.push(`- Frame: field of view ${vw.fov}° (vertical), window ${vw.win.w} x ${vw.win.h} (${vw.orient}), pixel ratio ${vw.dpr}, quality ${vw.quality || 'unknown'}, ${vw.touch ? 'touch screen' : 'mouse and keyboard'}; build ${n.build || 'unknown'}`);
    else if (n.build) L.push(`- Build: ${n.build}`);
    L.push(`- The same view: ${viewUrl(n)}`);
    L.push(`- Stand there: ${standUrl(n)}`);
    return L;
  }
  function toMarkdown() {
    const day = new Date().toISOString().slice(0, 10);
    const others = [...new Set(notes.map((n) => n.build).filter((b) => b && b !== BUILD))];
    const out = [`# G Blok feedback: ${notes.length} note${notes.length === 1 ? '' : 's'} (${day})`, '',
      `Page build ${BUILD}${others.length ? `; some notes were made on build ${others.join(', ')}` : ''}.`,
      'Plan coordinates are the architect\'s centimetres (x east, y north, as in js/data.js); heights are metres above the ground floor (the garage and side road are about -3.4).',
      'Each note says which element was meant and where it is defined in the source ("exact hit": the tapped surface belongs to that element; "nearest": the tap was on a plain wall, floor or lawn, and these are the closest named pieces), what was in view, where the visitor stood, and how to see the same frame again.', ''];
    for (const n of notes) {
      out.push(`## ${n.n}. ${n.text.split('\n')[0].slice(0, 80)}`, '');
      if (n.text.includes('\n') || n.text.length > 80) out.push(n.text, '');
      out.push(...noteLines(n), '');
    }
    return out.join('\n');
  }
  const toJSON = () => JSON.stringify({ app: 'gblok-3d', build: BUILD, exported: new Date().toISOString(), units: { plan: 'cm, x east, y north', height: 'm above ground floor' }, notes }, null, 2);
  function download(name, body, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  // copy to the clipboard; when the browser refuses, the text is shown selected in a box so it can be copied by hand
  async function copyText(s) {
    try { await navigator.clipboard.writeText(s); return true; } catch { /* refused or not available: try the old way */ }
    try {
      const t = document.createElement('textarea'); t.value = s; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(t); t.select(); t.setSelectionRange(0, s.length);
      const ok = document.execCommand('copy'); t.remove(); if (ok) return true;
    } catch { /* fall through */ }
    return false;
  }
  function showFallback(s) {
    const box = $('notesFallback'), ta = $('notesFallbackText');
    panel.classList.add('copying'); box.classList.remove('hidden'); ta.value = s; ta.focus({ preventScroll: true }); ta.select(); ta.setSelectionRange(0, s.length);
    box.scrollIntoView({ block: 'nearest' });
  }
  $('notesCopy').onclick = async () => {
    const md = toMarkdown(), b = $('notesCopy');
    if (await copyText(md)) { $('notesFallback').classList.add('hidden'); panel.classList.remove('copying'); b.textContent = 'Copied'; }
    else { showFallback(md); b.textContent = 'Copy it from the box'; }
    setTimeout(() => { b.textContent = 'Copy for Claude'; }, 2500);
  };
  $('notesMd').onclick = () => download(`gblok-notes-${stamp()}.md`, toMarkdown(), 'text/markdown');
  $('notesJson').onclick = () => download(`gblok-notes-${stamp()}.json`, toJSON(), 'application/json');
  $('notesClear').onclick = () => {
    const b = $('notesClear');
    if (b.dataset.armed) { notes = []; save(); delete b.dataset.armed; b.textContent = 'Delete all'; return; }
    b.dataset.armed = '1'; b.textContent = 'Sure? Tap again'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Delete all'; }, 3000);
  };

  // ---- panel -----------------------------------------------------------------------------------------
  function openPanel() { setAim(false); render(); $('notesFallback').classList.add('hidden'); panel.classList.remove('copying'); panel.classList.remove('hidden'); input.enabled = false; if (document.pointerLockElement) document.exitPointerLock(); }
  function closePanel() { panel.classList.add('hidden'); input.enabled = true; }
  btn.onclick = () => { if (aiming) leaveAim(); else setAim(true); };
  $('notesListBtn').onclick = () => { if (!writing()) openPanel(); else flash('Save or cancel the note you are writing first.'); };
  $('noteBarList').onclick = $('notesListBtn').onclick; $('notesClose').onclick = closePanel; $('noteBarDone').onclick = leaveAim;

  render();
  // what is under a screen point, without the rest of a note (for tests)
  function probe(cx, cy) { const hits = rayAt(cx, cy); if (!hits.length) return null; const i = infoOf(hits[0]); return { tag: i.tag, label: i.el ? i.el.label : '', surface: surfaceOf(hits[0]), distance: hits[0].distance, point: hits[0].point.toArray() }; }
  return { update, toMarkdown, toJSON, get notes() { return notes; }, setAim, openPanel, pick, pickView, sampleView, probe };
}
