// Surface textures, drawn in code: flat colour with a few hand-drawn marks (ink outlines on
// some stones, plank lines, cracks, grass ticks). Nothing is loaded from image files.
import * as THREE from '../vendor/three/three.module.min.js';

export const INK = '#26354a';
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function mk(N) { const c = document.createElement('canvas'); c.width = c.height = N; return [c, c.getContext('2d')]; }

// a pen line: jittery, width varying along the stroke, with occasional gaps; wraps around the tile edges
function pen(ctx, N, pts, w, r, { col = INK, gap = 0.06, alpha = 1 } = {}) {
  const sc = N / 1024; w *= sc;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len / (N / 90)));
    for (let k = 0; k < n; k++) {
      if (r() < gap) continue;
      const t0 = k / n, t1 = (k + 1) / n;
      ctx.strokeStyle = col; ctx.globalAlpha = alpha * (0.75 + r() * 0.25); ctx.lineWidth = w * (0.55 + r() * 0.9); ctx.lineCap = 'round';
      const j = () => (r() - 0.5) * w * 0.7;
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
        const ax = x0 + (x1 - x0) * t0 + ox, ay = y0 + (y1 - y0) * t0 + oy, bx = x0 + (x1 - x0) * t1 + ox, by = y0 + (y1 - y0) * t1 + oy;
        if (Math.max(ax, bx) < -w || Math.min(ax, bx) > N + w || Math.max(ay, by) < -w || Math.min(ay, by) > N + w) continue;
        ctx.beginPath(); ctx.moveTo(ax + j(), ay + j()); ctx.lineTo(bx + j(), by + j()); ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}
function poly(ctx, N, pts, fill) { ctx.fillStyle = fill; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy))); ctx.closePath(); ctx.fill(); } }
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, v * f)) | 0; return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`; };
// all makers draw in a 1024-unit space; ctx is scaled to the canvas

// jittered Voronoi cells, wrapping at the tile edges: every pixel is coloured by its nearest cell, the thin band where two cells meet is the joint
function voronoi(ctx, N, o) {
  const r = rng(o.seed), n = o.cells, pts = [], hex2 = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push([i + 0.5 + (r() - 0.5) * 0.85, j + 0.5 + (r() - 0.5) * 0.85]);
  const col = pts.map(() => { const p = r(); const h = p < o.pRust ? o.rust[(r() * o.rust.length) | 0] : p < o.pRust + o.pGrey ? o.grey[(r() * o.grey.length) | 0] : o.pal[(r() * o.pal.length) | 0]; const c = hex2(h), v = 0.94 + r() * 0.1; return [c[0] * v, c[1] * v, c[2] * v]; });
  const jc = hex2(o.joint), img = ctx.createImageData(N, N), d = img.data, S = N / n;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = x / S, gy = y / S, ix = Math.floor(gx), iy = Math.floor(gy);
    let d1 = 9, d2 = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = ((ix + di) % n + n) % n, cj = ((iy + dj) % n + n) % n, p = pts[cj * n + ci], px2 = p[0] + (ix + di - ci), py2 = p[1] + (iy + dj - cj);
      const dd = Math.hypot((gx - px2) * 0.9, gy - py2);
      if (dd < d1) { d2 = d1; d1 = dd; id = cj * n + ci; } else if (dd < d2) d2 = dd;
    }
    const e = d2 - d1, c = col[id], k = (y * N + x) * 4;
    let f = 1; if (e < o.jointW * 3.2) f = o.rim + (1 - o.rim) * (e / (o.jointW * 3.2));
    const jt = e < o.jointW ? 1 : e < o.jointW * 1.6 ? 1 - (e - o.jointW) / (o.jointW * 0.6) : 0;
    d[k] = c[0] * f * (1 - jt) + jc[0] * jt; d[k + 1] = c[1] * f * (1 - jt) + jc[1] * jt; d[k + 2] = c[2] * f * (1 - jt) + jc[2] * jt; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
const makers = {
  // rough stone cladding: irregular many-sided cells (jittered Voronoi), pale cream with slight variation, thin light joints, a few rusty pieces
  stone(ctx, N) { voronoi(ctx, N, { cells: 14, seed: 11, pal: ['#e4dcc8', '#dcd3be', '#e8e0cd', '#d3ccb9', '#dfd4bb', '#d9d2c0', '#e1d8c3'], grey: ['#c8c4b8', '#c2beb2'], rust: ['#d6ac92', '#cfa388'], pRust: 0.025, pGrey: 0.1, joint: '#efe9d8', jointW: 0.032, rim: 0.93 }); },
  render(ctx, N) {
    const r = rng(3); ctx.fillStyle = '#efe6d3'; ctx.fillRect(0, 0, N, N);
    for (let i = 0; i < 9; i++) { const x = r() * N, y = r() * N, w = N * 0.1 + r() * N * 0.2; poly(ctx, N, [[x, y], [x + w, y + 8], [x + w * 0.9, y + 40], [x + 6, y + 30]], 'rgba(205,190,160,0.14)'); }
    for (let i = 0; i < 5; i++) { let x = r() * N, y = r() * N; const p = [[x, y]]; for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 60; y += 20 + r() * 40; p.push([x, y]); } pen(ctx, N, p, 2.5, r, { col: '#9a8c74', gap: 0.2, alpha: 0.75 }); }
  },
  ceiling(ctx, N) { ctx.fillStyle = '#f7f0e0'; ctx.fillRect(0, 0, N, N); },
  floor(ctx, N) {
    const r = rng(5); ctx.fillStyle = '#cfa070'; ctx.fillRect(0, 0, N, N); const planks = 8, ph = N / planks;
    for (let j = 0; j < planks; j++) {
      let x = -r() * N / 2; while (x < N) { const w = N / 2 * (0.7 + r() * 0.5); ctx.fillStyle = shade('#cfa070', 0.93 + r() * 0.14); ctx.fillRect(x + 1, j * ph + 1, w - 2, ph - 2); pen(ctx, N, [[x, j * ph], [x, j * ph + ph]], 2.4, r, { gap: 0.1 }); x += w; }
      pen(ctx, N, [[0, j * ph], [N, j * ph]], 2.8, r, { gap: 0.12 });
      for (let k = 0; k < 4; k++) { const gx = r() * N, gy = j * ph + ph * (0.2 + r() * 0.6); pen(ctx, N, [[gx, gy], [gx + N * 0.04 + r() * N * 0.09, gy + (r() - 0.5) * 4]], 1.8, r, { col: '#8a5e3a', gap: 0, alpha: 0.5 }); }
    }
  },
  tile(ctx, N) { const r = rng(7); ctx.fillStyle = '#e7dfce'; ctx.fillRect(0, 0, N, N); const n = 3, s = N / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = shade('#e7dfce', 0.96 + r() * 0.06); ctx.fillRect(i * s + 3, j * s + 3, s - 6, s - 6); } for (let i = 0; i <= n; i++) { pen(ctx, N, [[i * s, 0], [i * s, N]], 3, r, { col: '#9a9382', gap: 0.05 }); pen(ctx, N, [[0, i * s], [N, i * s]], 3, r, { col: '#9a9382', gap: 0.05 }); } },
  timber(ctx, N) { const r = rng(9); ctx.fillStyle = '#7a4430'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 18; i++) { const y = r() * N, x = r() * N * 0.6; pen(ctx, N, [[x, y], [x + N * 0.12 + r() * N * 0.3, y + (r() - 0.5) * 14]], 2.6, r, { col: i % 3 ? '#552e20' : '#9a6246', gap: 0.1, alpha: 0.8 }); } },
  deck(ctx, N) {
    const r = rng(13); ctx.fillStyle = '#6b4a38'; ctx.fillRect(0, 0, N, N); const n = 9, bh = N / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shade('#6b4a38', 0.92 + r() * 0.14); ctx.fillRect(0, i * bh + 2, N, bh - 4);
      pen(ctx, N, [[0, i * bh], [N, i * bh]], 3.4, r, { gap: 0.04 });
      const x = r() * N; pen(ctx, N, [[x, i * bh], [x, i * bh + bh]], 2.6, r, { gap: 0.1 });
      for (let k = 0; k < 4; k++) { const gx = r() * N, gy = i * bh + bh * (0.25 + r() * 0.5); pen(ctx, N, [[gx, gy], [gx + N * 0.06 + r() * N * 0.14, gy + (r() - 0.5) * 5]], 1.9, r, { col: '#6f5238', gap: 0, alpha: 0.55 }); }
    }
  },
  roofgrey(ctx, N) { const r = rng(17); ctx.fillStyle = '#dad4c4'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 160; i++) { ctx.fillStyle = r() < 0.5 ? '#b3b0a6' : '#d9d6cd'; ctx.fillRect(r() * N, r() * N, N / 100 + r() * N / 60, N / 200 + r() * N / 100); } },
  grass(ctx, N) {
    const r = rng(19); ctx.fillStyle = '#7da661'; ctx.fillRect(0, 0, N, N);
    for (let i = 0; i < 14; i++) poly(ctx, N, Array.from({ length: 7 }, (_, k) => { const a = k / 7 * 6.28, rr = N * (0.07 + r() * 0.12); return [(i * 311 % N) + Math.cos(a) * rr, (i * 577 % N) + Math.sin(a) * rr]; }), 'rgba(96,142,80,0.45)');
    const sc = N / 1024;
    for (let i = 0; i < 700; i++) { const x = r() * N, y = r() * N, h = (8 + r() * 10) * sc; ctx.strokeStyle = r() < 0.6 ? '#4f7d46' : '#a9cf84'; ctx.lineWidth = 2.2 * sc; ctx.beginPath(); ctx.moveTo(x - 4 * sc, y); ctx.lineTo(x, y - h); ctx.lineTo(x + 4 * sc, y); ctx.stroke(); }
    for (let i = 0; i < 14; i++) { ctx.fillStyle = r() < 0.5 ? '#f3df7a' : '#f0f0e8'; ctx.beginPath(); ctx.arc(r() * N, r() * N, 3.5 * sc, 0, 7); ctx.fill(); }
  },
  soil(ctx, N) { const r = rng(21); ctx.fillStyle = '#9a8368'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 260; i++) { ctx.fillStyle = r() < 0.5 ? '#b09a7c' : '#7f6a52'; ctx.beginPath(); ctx.arc(r() * N, r() * N, N / 300 + r() * N / 140, 0, 7); ctx.fill(); } },
  paving(ctx, N) { const r = rng(23); ctx.fillStyle = '#dcd3bf'; ctx.fillRect(0, 0, N, N); const n = 2, s = N / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = shade('#dcd3bf', 0.95 + r() * 0.08); ctx.fillRect(i * s + 3, j * s + 3, s - 6, s - 6); } for (let i = 0; i <= n; i++) { pen(ctx, N, [[i * s, 0], [i * s, N]], 4, r, { gap: 0.03 }); pen(ctx, N, [[0, i * s], [N, i * s]], 4, r, { gap: 0.03 }); } for (let i = 0; i < 8; i++) { const x = r() * N, y = r() * N; pen(ctx, N, [[x, y], [x + 20 + r() * 40, y + 10 + r() * 30]], 2, r, { col: '#9a9078', alpha: 0.7 }); } },
  asphalt(ctx, N) { const r = rng(27); ctx.fillStyle = '#8b8f94'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 120; i++) { ctx.fillStyle = r() < 0.5 ? '#7a7e83' : '#9aa0a5'; ctx.fillRect(r() * N, r() * N, N / 90 + r() * N / 50, N / 150 + r() * N / 90); } },
  concrete(ctx, N) { const r = rng(29); ctx.fillStyle = '#c3beb0'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 40; i++) { ctx.fillStyle = 'rgba(120,110,95,0.2)'; ctx.fillRect(r() * N, r() * N, N / 40 + r() * N / 10, N / 150 + r() * N / 70); } },
  coping(ctx, N) { ctx.fillStyle = '#ece4d2'; ctx.fillRect(0, 0, N, N); ctx.fillStyle = INK; ctx.globalAlpha = 0.5; ctx.fillRect(0, N / 2 - 1, N, 3); ctx.globalAlpha = 1; },
  stonecap(ctx, N) { const r = rng(33); ctx.fillStyle = '#dbd0b6'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 4; i++) pen(ctx, N, [[i * N / 4, 0], [i * N / 4, N]], 3, r, { gap: 0.05 }); },
  pooltile(ctx, N) { const r = rng(35); ctx.fillStyle = '#3fbfc4'; ctx.fillRect(0, 0, N, N); const n = 6, s = N / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = shade('#3fbfc4', 0.93 + r() * 0.12); ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); } },
  stairtop(ctx, N) { ctx.fillStyle = '#ddd5c2'; ctx.fillRect(0, 0, N, N); },
  water(ctx, N) {
    const r = rng(37); ctx.fillStyle = '#1c8f9c'; ctx.fillRect(0, 0, N, N);
    for (let i = 0; i < 9; i++) { const cx = r() * N, cy = r() * N; poly(ctx, N, Array.from({ length: 8 }, (_, k) => { const a = k / 8 * 6.28, rr = N * (0.06 + r() * 0.1); return [cx + Math.cos(a) * rr * 1.6, cy + Math.sin(a) * rr * 0.7]; }), i % 2 ? '#2aa5b0' : '#15737f'); }
    for (let i = 0; i < 26; i++) { const x = r() * N, y = r() * N, w = N * (0.04 + r() * 0.09); pen(ctx, N, [[x, y], [x + w * 0.3, y - 8], [x + w * 0.6, y + 6], [x + w, y - 3]], 3.2, r, { col: '#e9fbf7', gap: 0.1, alpha: 0.9 }); }
  },
  sea(ctx, N) { const r = rng(39); ctx.fillStyle = '#4fc1c3'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 20; i++) { const cx = r() * N, cy = r() * N; poly(ctx, N, Array.from({ length: 9 }, (_, k) => { const a = k / 9 * 6.28, rr = N * (0.06 + r() * 0.14); return [cx + Math.cos(a) * rr * 1.5, cy + Math.sin(a) * rr * 0.6]; }), i % 3 ? '#3fb0b6' : '#6bd1c8'); } for (let i = 0; i < 50; i++) { const x = r() * N, y = r() * N, w = N * (0.03 + r() * 0.07); pen(ctx, N, [[x, y], [x + w, y + (r() - 0.5) * 8]], 3, r, { col: '#f2fff8', gap: 0.1, alpha: 0.85 }); } },
  hill(ctx, N) { const r = rng(41); ctx.fillStyle = '#c4a95e'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 26; i++) { const cx = r() * N, cy = r() * N; poly(ctx, N, Array.from({ length: 8 }, (_, k) => { const a = k / 8 * 6.28, rr = N * (0.05 + r() * 0.15); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8]; }), ['#b59a52', '#d4bc7a', '#a98f4e', '#c9ae66'][i % 4]); } for (let i = 0; i < 300; i++) { const x = r() * N, y = r() * N; pen(ctx, N, [[x, y], [x + 4, y - 10 - r() * 10]], 2, r, { col: '#8d7a3c', gap: 0, alpha: 0.7 }); } },
  woodlight(ctx, N) { const r = rng(43); ctx.fillStyle = '#dcc39a'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 9; i++) { const y = r() * N; pen(ctx, N, [[0, y], [N, y + (r() - 0.5) * 12]], 2.2, r, { col: '#a98a62', gap: 0.1, alpha: 0.7 }); } },
  wardrobe(ctx, N) { ctx.fillStyle = '#e9e0cc'; ctx.fillRect(0, 0, N, N); },
  kitchenbase(ctx, N) { ctx.fillStyle = '#b2a190'; ctx.fillRect(0, 0, N, N); },
  worktop(ctx, N) { ctx.fillStyle = '#e8dcc3'; ctx.fillRect(0, 0, N, N); },

  cliff(ctx, N) { voronoi(ctx, N, { cells: 5, seed: 77, pal: ['#a39a84', '#8d8671', '#b3a98f', '#7f7866'], grey: ['#6d6a62', '#8a8780'], rust: ['#a07a58'], pRust: 0.08, pGrey: 0.35, joint: '#4f483c', jointW: 0.09, rim: 0.82 }); },
  rubble(ctx, N) { voronoi(ctx, N, { cells: 8, seed: 15, pal: ['#9d8a68', '#8e8672', '#b19a72', '#a28f6a', '#8c7f64'], grey: ['#7d7a70', '#6f6a60'], rust: ['#a4704f'], pRust: 0.03, pGrey: 0.3, joint: '#5e564a', jointW: 0.07, rim: 0.9 }); },
  travertine(ctx, N) { const r = rng(47); ctx.fillStyle = '#ecd9b6'; ctx.fillRect(0, 0, N, N); const cx = 4, cy = 3, sx = N / cx, sy = N / cy;
    for (let i = 0; i < cx; i++) for (let j = 0; j < cy; j++) { ctx.fillStyle = shade('#e8dcc3', 0.95 + r() * 0.08); ctx.fillRect(i * sx + 3, j * sy + 3, sx - 6, sy - 6);
      for (let k = 0; k < 4; k++) pen(ctx, N, [[i * sx + r() * sx, j * sy + r() * sy], [i * sx + r() * sx, j * sy + r() * sy]], 1.6, r, { col: '#c3b393', gap: 0.1, alpha: 0.55 }); }
    for (let i = 0; i <= cx; i++) pen(ctx, N, [[i * sx, 0], [i * sx, N]], 2.6, r, { col: '#a8987a', gap: 0.04 }); for (let j = 0; j <= cy; j++) pen(ctx, N, [[0, j * sy], [N, j * sy]], 2.6, r, { col: '#a8987a', gap: 0.04 });
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(N * 0.1, 0); ctx.lineTo(N * 0.22, 0); ctx.lineTo(N * 0.05, N); ctx.lineTo(0, N); ctx.fill(); },
  oak(ctx, N) { const r = rng(49); ctx.fillStyle = '#c29a66'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 40; i++) { ctx.fillStyle = i % 2 ? 'rgba(120,84,44,0.28)' : 'rgba(255,230,180,0.18)'; ctx.fillRect(i * N / 40, 0, N / 80, N); } for (let i = 0; i < 14; i++) { const y = r() * N; pen(ctx, N, [[0, y], [N, y + (r() - 0.5) * 20]], 2.4, r, { col: '#8f6a40', gap: 0.1, alpha: 0.6 }); } },
  capstone(ctx, N) { ctx.fillStyle = '#9b9a95'; ctx.fillRect(0, 0, N, N); },
  marble(ctx, N) { const r = rng(53); ctx.fillStyle = '#3d444b'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 6; i++) pen(ctx, N, [[r() * N, r() * N], [r() * N, r() * N]], 2, r, { col: '#6a737b', gap: 0.1, alpha: 0.6 }); },
  curtain(ctx, N) { ctx.clearRect(0, 0, N, N); for (let i = 0; i < 24; i++) { ctx.fillStyle = i % 2 ? 'rgba(250,247,238,0.86)' : 'rgba(228,224,212,0.82)'; ctx.fillRect(i * N / 24, 0, N / 24, N); } },
  zigzag(ctx, N) { const r = rng(55); ctx.fillStyle = '#a7adb4'; ctx.fillRect(0, 0, N, N); const n = 8, s = N / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * s + (j % 2) * s / 2, y = j * s; poly(ctx, N, [[x + s * 0.1, y + s * 0.12], [x + s * 0.5, y + s * 0.02], [x + s * 0.9, y + s * 0.12], [x + s * 0.9, y + s * 0.88], [x + s * 0.5, y + s * 0.98], [x + s * 0.1, y + s * 0.88]], shade('#4c5663', 0.8 + r() * 0.35)); } },
  carport(ctx, N) { const r = rng(67); ctx.fillStyle = '#eadcbc'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N; pen(ctx, N, [[x, y], [x + (r() - 0.5) * 6, y + 20 + r() * 50]], 1.6, r, { col: '#cdbd98', gap: 0.1, alpha: 0.7 }); } },
  lava(ctx, N) { const r = rng(57); ctx.fillStyle = '#6e2f26'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 700; i++) { ctx.fillStyle = ['#8c3b2c', '#52231d', '#a04a35', '#3b1d1a'][(r() * 4) | 0]; ctx.beginPath(); ctx.arc(r() * N, r() * N, N / 220 + r() * N / 110, 0, 7); ctx.fill(); } },
  pebbles(ctx, N) { const r = rng(59); ctx.fillStyle = '#d9d6cc'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 600; i++) { ctx.fillStyle = ['#f4f2ea', '#e6e2d6', '#fbfaf5', '#cfcabd'][(r() * 4) | 0]; ctx.beginPath(); ctx.ellipse(r() * N, r() * N, N / 150 + r() * N / 140, N / 200 + r() * N / 190, r() * 3, 0, 7); ctx.fill(); } },
  reed(ctx, N) { const r = rng(61); ctx.fillStyle = '#b79a62'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 70; i++) { ctx.fillStyle = shade('#b79a62', 0.8 + r() * 0.35); ctx.fillRect(i * N / 70, 0, N / 70 - 2, N); } },
  doorwood(ctx, N) { const r = rng(63); ctx.fillStyle = '#6a3f2c'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 18; i++) pen(ctx, N, [[0, i * N / 18], [N, i * N / 18]], 3, r, { col: '#2b1a12', gap: 0.02 }); },
  plaque(ctx, N) { ctx.fillStyle = '#6a3f2c'; ctx.fillRect(0, 0, N, N); ctx.fillStyle = '#f0b429'; ctx.font = `${N * 0.62}px "Lilita One", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('G', N / 2, N * 0.5); ctx.strokeStyle = '#f0b429'; ctx.lineWidth = N * 0.02; ctx.strokeRect(N * 0.06, N * 0.06, N * 0.88, N * 0.88); },
  concreteform(ctx, N) { const r = rng(65); ctx.fillStyle = '#b9b7b0'; ctx.fillRect(0, 0, N, N); for (let i = 0; i < 5; i++) { ctx.fillStyle = shade('#b9b7b0', 0.95 + r() * 0.1); ctx.fillRect(i * N / 5, 0, N / 5, N); pen(ctx, N, [[i * N / 5, 0], [i * N / 5, N]], 2.6, r, { col: '#7b7a74', gap: 0.05 }); } pen(ctx, N, [[0, N * 0.55], [N, N * 0.55]], 2.4, r, { col: '#7b7a74', gap: 0.1 }); for (let i = 0; i < 24; i++) { ctx.fillStyle = '#6d6c66'; ctx.beginPath(); ctx.arc(r() * N, r() * N, 3, 0, 7); ctx.fill(); } },
  stoneblue(ctx, N) { ctx.fillStyle = '#34424f'; ctx.fillRect(0, 0, N, N); },
  glass(ctx, N) { // pale tint with two diagonal streaks
    ctx.clearRect(0, 0, N, N); ctx.fillStyle = 'rgba(190,232,232,0.15)'; ctx.fillRect(0, 0, N, N); ctx.fillStyle = 'rgba(255,255,255,0.42)';
    for (const [o, w] of [[0.2, 0.09], [0.38, 0.035]]) { ctx.beginPath(); ctx.moveTo(N * o, 0); ctx.lineTo(N * (o + w), 0); ctx.lineTo(0, N * (o + w)); ctx.lineTo(0, N * o); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(N, N * o); ctx.lineTo(N, N * (o + w)); ctx.lineTo(N * (1 - o - w), N); ctx.lineTo(N * (1 - o), N); ctx.closePath(); ctx.fill(); }
  },
};
// metres per repeat, resolution (high, medium)
const SPEC = {
  stone: [3.0, 1536, 1024], render: [3, 1024, 512], ceiling: [4, 64, 64], floor: [2.4, 1024, 512], tile: [1.2, 512, 256], timber: [1.0, 512, 256],
  deck: [1.6, 1024, 512], roofgrey: [1.5, 512, 256], grass: [3.0, 1024, 512], soil: [1.0, 512, 256], paving: [1.2, 1024, 512], asphalt: [2, 256, 128],
  concrete: [2, 256, 128], coping: [0.6, 128, 128], stonecap: [1.2, 512, 256], pooltile: [1.6, 512, 256], stairtop: [1, 64, 64], water: [4, 1024, 512],
  cliff: [7, 1024, 512], sea: [60, 1024, 512], hill: [18, 1024, 512], woodlight: [0.8, 256, 128], wardrobe: [1, 64, 64], kitchenbase: [1, 64, 64], worktop: [1, 64, 64], glass: [2.2, 512, 256], rubble: [2.4, 1024, 512], travertine: [2.4, 1024, 512], oak: [0.8, 256, 128], capstone: [1, 64, 64], marble: [1, 128, 64], curtain: [0.6, 256, 128], zigzag: [1.6, 512, 256], carport: [1.2, 512, 256], lava: [1.5, 512, 256], pebbles: [1.5, 512, 256], reed: [1.2, 256, 128], doorwood: [1.2, 256, 128], plaque: [0.5, 256, 256], concreteform: [3, 512, 512], stoneblue: [1, 32, 32],
};

export function makeTextures(renderer, quality = 'high') {
  const out = {}, aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1, hi = quality === 'high';
  for (const [k, [size, rh, rm]] of Object.entries(SPEC)) {
    const N = hi ? rh : rm, [c, ctx] = mk(N); makers[k](ctx, N);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.repeat.set(1 / size, 1 / size);
    out[k] = { map: t, size };
  }
  const tv = out.timber; const m = tv.map.clone(); m.rotation = Math.PI / 2; m.center.set(0.5, 0.5); m.needsUpdate = true; out.timberV = { map: m, size: tv.size };
  return out;
}
