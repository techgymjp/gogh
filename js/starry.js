// レベル2：星月夜 ― 絵を奥行きのある無数の断片に分解。ただ一点「画家の目」からだけ絵が揃う
import * as THREE from 'three';
import { guideFromCanvas, paintLayer, makeProjMaterial, canvasTexture, hex, rng } from './painter.js';

export const SW = 1500, SH = 1200; // 実物 73.7 × 92.1cm（ニューヨーク近代美術館）の比率
const FOV = 40;

const STARS = [
  [0.07, 0.13, 26], [0.25, 0.08, 22], [0.37, 0.21, 20], [0.55, 0.12, 24], [0.66, 0.2, 30],
  [0.75, 0.33, 18], [0.12, 0.42, 22], [0.5, 0.55, 16], [0.31, 0.52, 18], [0.9, 0.42, 16], [0.82, 0.05, 14],
];
const MOON = [0.87, 0.15, 56];
const VORTEX = [[0.44, 0.38, 150, 1.0], [0.27, 0.33, 95, -0.8], [0.62, 0.42, 80, 0.7]];

function pair() {
  const c = document.createElement('canvas'); c.width = SW; c.height = SH;
  const i = document.createElement('canvas'); i.width = SW; i.height = SH;
  return [c, c.getContext('2d'), i, i.getContext('2d')];
}
const idCol = (n) => `rgb(${n},0,0)`;

function drawSky() {
  const [c, x, i, ix] = pair();
  const gr = x.createLinearGradient(0, 0, 0, SH * 0.8);
  gr.addColorStop(0, '#1d3270'); gr.addColorStop(0.5, '#2f4f98'); gr.addColorStop(1, '#5a7cb8');
  x.fillStyle = gr; x.fillRect(0, 0, SW, SH);
  // 大きなうねり
  x.lineCap = 'round';
  x.strokeStyle = '#7fa0d0'; x.lineWidth = 70;
  x.beginPath(); x.moveTo(SW * 0.05, SH * 0.45);
  x.bezierCurveTo(SW * 0.25, SH * 0.25, SW * 0.4, SH * 0.55, SW * 0.55, SH * 0.36);
  x.bezierCurveTo(SW * 0.68, SH * 0.22, SW * 0.8, SH * 0.4, SW * 0.98, SH * 0.3); x.stroke();
  x.strokeStyle = '#a8c0dc'; x.lineWidth = 24; x.stroke();
  for (const [vx, vy, r] of VORTEX) {
    for (let k = 0; k < 3; k++) {
      x.strokeStyle = ['#6f92c8', '#c9d8e0', '#4a6cae'][k]; x.lineWidth = 18 - k * 4;
      x.beginPath(); x.ellipse(vx * SW, vy * SH, r * (1 - k * 0.28), r * 0.7 * (1 - k * 0.28), -0.2, 0, Math.PI * 1.7); x.stroke();
    }
  }
  ix.fillStyle = idCol(1); ix.fillRect(0, 0, SW, SH);
  return guideFromCanvas(c, i);
}

function drawStars() {
  const [c, x, i, ix] = pair();
  const all = [...STARS, MOON];
  all.forEach(([sx, sy, r], k) => {
    const X = sx * SW, Y = sy * SH, moon = k === all.length - 1;
    const id = moon ? 3 : 2;
    const rings = moon ? ['#3d5aa0', '#d9c060', '#f0d870'] : ['#4a6cb0', '#bcd2dc', '#f1e48a'];
    const rr = moon ? [r * 2.1, r * 1.5, r] : [r * 2.3, r * 1.6, r];
    rings.forEach((col, j) => { x.fillStyle = col; x.beginPath(); x.arc(X, Y, rr[j], 0, 7); x.fill(); });
    if (moon) { x.fillStyle = '#d9c060'; x.beginPath(); x.arc(X + r * 0.45, Y - r * 0.2, r * 0.8, 0, 7); x.fill(); }
    else { x.fillStyle = '#fffbe0'; x.beginPath(); x.arc(X, Y, r * 0.4, 0, 7); x.fill(); }
    ix.fillStyle = idCol(id); ix.beginPath(); ix.arc(X, Y, rr[0], 0, 7); ix.fill();
  });
  return guideFromCanvas(c, i);
}

const hillY = (t) => SH * (0.64 + 0.04 * Math.sin(t * 7.0 + 1) + 0.03 * Math.sin(t * 17.0) - 0.06 * Math.max(0, 1 - Math.abs(t - 0.8) * 4));

function drawHills() {
  const [c, x, i, ix] = pair();
  const path = (ctx) => {
    ctx.beginPath(); ctx.moveTo(0, SH * 0.9);
    for (let t = 0; t <= 1.0001; t += 0.01) ctx.lineTo(t * SW, hillY(t));
    ctx.lineTo(SW, SH * 0.9); ctx.closePath();
  };
  const gr = x.createLinearGradient(0, SH * 0.55, 0, SH * 0.85);
  gr.addColorStop(0, '#4d6c9e'); gr.addColorStop(1, '#253f6c');
  x.fillStyle = gr; path(x); x.fill();
  x.strokeStyle = '#7d9cc8'; x.lineWidth = 10; x.beginPath();
  for (let t = 0; t <= 1; t += 0.01) x.lineTo(t * SW, hillY(t) + 18); x.stroke();
  ix.fillStyle = idCol(4); path(ix); ix.fill();
  return guideFromCanvas(c, i);
}

function drawVillage(R) {
  const [c, x, i, ix] = pair();
  const groundTop = (t) => SH * (0.79 + 0.02 * Math.sin(t * 9));
  const ground = (ctx) => {
    ctx.beginPath(); ctx.moveTo(0, SH);
    for (let t = 0; t <= 1.0001; t += 0.02) ctx.lineTo(t * SW, groundTop(t));
    ctx.lineTo(SW, SH); ctx.closePath();
  };
  x.fillStyle = '#26405e'; ground(x); x.fill();
  ix.fillStyle = idCol(5); ground(ix); ix.fill();
  // 木立
  for (let k = 0; k < 16; k++) {
    const tx = R() * SW, ty = groundTop(tx / SW) + R() * 30;
    x.fillStyle = ['#2c4a3c', '#36583e', '#24404a'][k % 3];
    const rx = 40 + R() * 40, ry = 26 + R() * 20;
    x.beginPath(); x.ellipse(tx, ty, rx, ry, 0, 0, 7); x.fill();
    ix.fillStyle = idCol(8); ix.beginPath(); ix.ellipse(tx, ty, rx, ry, 0, 0, 7); ix.fill();
  }
  // 家々
  for (let k = 0; k < 34; k++) {
    const hx = SW * (0.3 + R() * 0.7), base = SH * (0.83 + R() * 0.14);
    const w = 34 + R() * 46, h = 22 + R() * 30;
    x.fillStyle = ['#3a5578', '#2e4a6e', '#4a6488'][k % 3]; x.fillRect(hx, base - h, w, h);
    x.fillStyle = ['#1f2f50', '#2a3a5e'][k % 2]; x.beginPath(); x.moveTo(hx - 4, base - h); x.lineTo(hx + w / 2, base - h - 16 - R() * 10); x.lineTo(hx + w + 4, base - h); x.fill();
    if (R() < 0.75) { x.fillStyle = '#f0cc4a'; x.fillRect(hx + w * 0.3, base - h * 0.6, 8, 8); }
    ix.fillStyle = idCol(6 + (k % 2)); ix.fillRect(hx, base - h, w, h);
    ix.beginPath(); ix.moveTo(hx - 4, base - h); ix.lineTo(hx + w / 2, base - h - 20); ix.lineTo(hx + w + 4, base - h); ix.fill();
  }
  // 教会の尖塔
  const cx = SW * 0.53;
  x.fillStyle = '#34507a'; x.fillRect(cx - 40, SH * 0.74, 110, SH * 0.12);
  x.fillStyle = '#2b4166'; x.fillRect(cx - 10, SH * 0.66, 30, SH * 0.09);
  x.beginPath(); x.moveTo(cx - 14, SH * 0.665); x.lineTo(cx + 5, SH * 0.52); x.lineTo(cx + 24, SH * 0.665); x.fill();
  ix.fillStyle = idCol(9); ix.fillRect(cx - 40, SH * 0.74, 110, SH * 0.12); ix.fillRect(cx - 10, SH * 0.66, 30, SH * 0.09);
  ix.beginPath(); ix.moveTo(cx - 14, SH * 0.665); ix.lineTo(cx + 5, SH * 0.52); ix.lineTo(cx + 24, SH * 0.665); ix.fill();
  return guideFromCanvas(c, i);
}

function drawCypress() {
  const [c, x, i, ix] = pair();
  const shape = (ctx) => {
    ctx.beginPath(); ctx.moveTo(SW * 0.04, SH);
    const N = 40;
    for (let k = 0; k <= N; k++) { const t = k / N; const y = SH - t * SH * 0.97; const w = (1 - t) ** 0.8 * SW * 0.13 + 4; ctx.lineTo(SW * 0.17 - w + Math.sin(t * 22) * 12 * (1 - t), y); }
    for (let k = N; k >= 0; k--) { const t = k / N; const y = SH - t * SH * 0.97; const w = (1 - t) ** 0.8 * SW * 0.11 + 4; ctx.lineTo(SW * 0.18 + w + Math.sin(t * 19 + 1) * 14 * (1 - t), y); }
    ctx.closePath();
  };
  const gr = x.createLinearGradient(SW * 0.05, 0, SW * 0.3, 0);
  gr.addColorStop(0, '#1b2c22'); gr.addColorStop(0.5, '#33452a'); gr.addColorStop(1, '#1e3028');
  x.fillStyle = gr; shape(x); x.fill();
  ix.fillStyle = idCol(10); shape(ix); ix.fill();
  return guideFromCanvas(c, i);
}

function regions() {
  const swirl = (x, y) => {
    let ax = Math.cos(0.15 * Math.sin(x * 0.006 + y * 0.01)), ay = 0.25 * Math.sin(x * 0.006 + y * 0.01);
    for (const [vx, vy, r, s] of VORTEX) {
      const dx = x - vx * SW, dy = y - vy * SH, d = Math.hypot(dx, dy);
      const w = Math.exp(-((d / (r * 1.3)) ** 2)) * 3;
      ax += (-dy / (d || 1)) * w * Math.sign(s); ay += (dx / (d || 1)) * w * Math.sign(s);
    }
    return Math.atan2(ay, ax);
  };
  const around = (x, y) => {
    let best = null, bd = 1e9;
    for (const [sx, sy] of [...STARS, MOON]) { const d = Math.hypot(x - sx * SW, y - sy * SH); if (d < bd) { bd = d; best = [sx * SW, sy * SH]; } }
    return Math.atan2(y - best[1], x - best[0]) + Math.PI / 2;
  };
  const V = -Math.PI / 2;
  return {
    1: { angle: swirl, accents: [hex(0x9fc0e0), hex(0x16285a), hex(0xd8e2c8), hex(0x5a84c8)], accentP: 0.18, len: 1.4, spread: 0.25, outline: false },
    2: { angle: around, accents: [hex(0xfff2a0), hex(0x9fc8e0), hex(0xffffff)], accentP: 0.25, len: 0.8, spread: 0.2, outline: false },
    3: { angle: around, accents: [hex(0xf8a030), hex(0xfff0a0)], accentP: 0.3, len: 0.8, spread: 0.2, outline: false },
    4: { angle: (x) => 0.12 * Math.cos(x * 0.008), accents: [hex(0x8fb0d8), hex(0x1c3058), hex(0x5e7f60)], accentP: 0.2, len: 1.2 },
    5: { angle: (x, y) => 0.3 * Math.sin(x * 0.02), accents: [hex(0x3e6a5a), hex(0x1a2a48)], accentP: 0.2 },
    6: { angle: () => -Math.PI / 2 }, 7: { angle: () => 0 },
    8: { angle: (x, y, R) => R() * 6.28 },
    9: { angle: () => -Math.PI / 2, accents: [hex(0x6c8cc0)] },
    10: { angle: (x, y) => V + 0.55 * Math.sin(y * 0.018 + x * 0.04), accents: [hex(0x6a6a30), hex(0x0e1a18), hex(0x4a6a8a), hex(0x8a7a3a)], accentP: 0.28, len: 1.6, spread: 0.3 },
  };
}

// 層の奥行き（画家の目から注視点までの距離 D に対する倍率）。手前の層ほど前に置く
const LAYERS = [
  { key: 'sky', draw: drawSky, depth: [1.3, 1.7], cell: 120, alpha: false },
  { key: 'stars', draw: drawStars, depth: [1.08, 1.24], cell: 70, alpha: true },
  { key: 'hills', draw: drawHills, depth: [0.88, 1.02], cell: 80, alpha: true },
  { key: 'village', draw: drawVillage, depth: [0.66, 0.82], cell: 70, alpha: true },
  { key: 'cypress', draw: drawCypress, depth: [0.42, 0.6], cell: 70, alpha: true },
];

/** 絵を描く（一度だけ） */
export async function paintStarry(onProgress) {
  const R = rng(1889);
  const regs = regions();
  const out = [];
  for (let li = 0; li < LAYERS.length; li++) {
    const L = LAYERS[li];
    const guide = L.draw(R);
    const res = await paintLayer(guide, regs, {
      seed: 500 + li, alpha: L.alpha, outlineWidth: 2.2, outlineColor: [20, 26, 50],
      passes: [{ len: 38, w: 12, density: 0.95 }, { len: 24, w: 7, density: 1.1 }, { len: 13, w: 4, density: 0.55 }],
      onProgress: (f) => onProgress?.((li + f) / LAYERS.length),
    });
    out.push({ ...L, ...res, guide, tex: canvasTexture(res.canvas) });
  }
  const preview = document.createElement('canvas'); preview.width = SW; preview.height = SH;
  const pc = preview.getContext('2d');
  for (const l of out) pc.drawImage(l.canvas, l.crop.x, l.crop.y);
  return { layers: out, preview };
}

/** 画家の目の位置を決め、各層を断片に割って奥行き方向にばらまく */
export function buildStarry(painted, seed) {
  const R = rng(seed);
  const D = 30;
  const az = R() * Math.PI * 2, pol = THREE.MathUtils.degToRad(68 + R() * 30);
  const eye = new THREE.Vector3().setFromSphericalCoords(D, pol, az);
  const cam = new THREE.PerspectiveCamera(FOV, SW / SH, 0.1, 200);
  cam.position.copy(eye); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const fwd = cam.getWorldDirection(new THREE.Vector3());
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

  const root = new THREE.Group();
  const glow = { value: 0 };
  const toWorld = (px, py, depth) => {
    const ndc = new THREE.Vector3((px / SW) * 2 - 1, -(py / SH) * 2 + 1, 0.5).unproject(cam);
    const dir = ndc.sub(eye).normalize();
    return eye.clone().addScaledVector(dir, depth / dir.dot(fwd));
  };
  const shardsInfo = [];
  for (const L of painted.layers) {
    const { crop, guide } = L;
    const cs = L.cell;
    const nx = Math.max(1, Math.round(crop.w / cs)), ny = Math.max(1, Math.round(crop.h / cs));
    // ゆらいだ格子点
    const P = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const edgeX = i === 0 || i === nx, edgeY = j === 0 || j === ny;
      const jx = edgeX ? 0 : (R() - 0.5) * cs * 0.6, jy = edgeY ? 0 : (R() - 0.5) * cs * 0.6;
      P.push([crop.x + (i / nx) * crop.w + jx, crop.y + (j / ny) * crop.h + jy]);
    }
    const pos = [], pcl = [], seen = [];
    const covered = (tri) => {
      const pts = [...tri, tri.reduce((a, b) => [a[0] + b[0] / 3, a[1] + b[1] / 3], [0, 0])];
      for (let s = 0; s < 6; s++) { const u = R(), v = R() * (1 - u); pts.push([tri[0][0] + (tri[1][0] - tri[0][0]) * u + (tri[2][0] - tri[0][0]) * v, tri[0][1] + (tri[1][1] - tri[0][1]) * u + (tri[2][1] - tri[0][1]) * v]); }
      return pts.some(([x, y]) => { const xi = Math.min(SW - 1, Math.max(0, x | 0)), yi = Math.min(SH - 1, Math.max(0, y | 0)); return guide.id[yi * SW + xi] > 0; });
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = P[j * (nx + 1) + i], b = P[j * (nx + 1) + i + 1], c = P[(j + 1) * (nx + 1) + i], d = P[(j + 1) * (nx + 1) + i + 1];
      const tris = (i + j) % 2 ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]];
      for (const tri of tris) {
        if (L.alpha && !covered(tri)) continue;
        const cen = tri.reduce((s, p) => [s[0] + p[0] / 3, s[1] + p[1] / 3], [0, 0]);
        const depth = D * (L.depth[0] + R() * (L.depth[1] - L.depth[0]));
        const tilt = [R() - 0.5, R() - 0.5].map((v) => v * 0.12);
        const tp = [];
        for (const p of tri) {
          const ex = [cen[0] + (p[0] - cen[0]) * 1.025, cen[1] + (p[1] - cen[1]) * 1.025];
          const dd = depth * (1 + tilt[0] * (p[0] - cen[0]) / cs + tilt[1] * (p[1] - cen[1]) / cs);
          const w = toWorld(ex[0], ex[1], dd);
          tp.push(w);
          pos.push(w.x, w.y, w.z);
          const v4 = new THREE.Vector4(w.x, w.y, w.z, 1).applyMatrix4(vp);
          pcl.push(v4.x, v4.y, v4.w);
          seen.push(1);
        }
        shardsInfo.push(tp);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('pclip', new THREE.Float32BufferAttribute(pcl, 3));
    g.setAttribute('seen', new THREE.Float32BufferAttribute(seen, 1));
    g.computeVertexNormals();
    const mat = makeProjMaterial(L.tex, crop, SW, SH, new THREE.Color(0x2a3a6a), { alpha: L.alpha, side: THREE.DoubleSide, glow });
    const mesh = new THREE.Mesh(g, mat);
    root.add(mesh);
  }
  return { root, eye, cam, D, glow, az, pol };
}
