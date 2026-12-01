// レベル1：アルルの寝室 ― 絵の遠近法から部屋を3Dに起こし、散らばった家具を「絵の通り」に戻す
// 構図・配色はシカゴ美術館所蔵の第2版（1889年、73.6 × 92.3 cm）を参考にしている
import * as THREE from 'three';
import { guideMat, renderGuide, paintLayer, bakeProjection, canvasTexture, setGuideLight, hex, rng } from './painter.js';

export const PW = 1500, PH = 1196; // 実物 73.6 × 92.3 cm の比率（1 : 1.254）
const ROOM = { x0: -1.75, x1: 1.75, z0: -3.4, z1: 0.9, h: 2.9 };

export function makePainterCam() {
  const cam = new THREE.PerspectiveCamera(64, PW / PH, 0.05, 60);
  cam.position.set(-0.22, 1.95, 0.55);
  cam.lookAt(0.08, 0.72, -3.4);
  cam.updateMatrixWorld();
  return cam;
}

/* ---------- 形を作るための小道具 ---------- */
function box(w, h, d, color, region, x = 0, y = 0, z = 0, map = null) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), guideMat(color, region, map));
  m.position.set(x, y, z);
  return m;
}
function cyl(rt, rb, h, color, region, x = 0, y = 0, z = 0, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), guideMat(color, region));
  m.position.set(x, y, z);
  return m;
}
function plane(w, h, color, region, map = null) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), guideMat(color, region, map));
}
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; }
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

/** 上辺がアーチになった板（ベッドの頭板・足板）。UVは板全体で 0..1 */
function archBoard(W, hSide, hMid, t, color, region, map) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, hSide);
  s.quadraticCurveTo(0, 2 * hMid - hSide, -W / 2, hSide); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -t / 2);
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + W / 2) / W, p.getY(i) / hMid);
  return new THREE.Mesh(g, guideMat(color, region, map));
}

/* ---------- 下絵の模様 ---------- */
function plankTexture(cols, seam, n) {
  const [c, x] = cnv(256, 64);
  const R = rng(9);
  for (let i = 0; i < n; i++) {
    x.fillStyle = cols[(R() * cols.length) | 0];
    x.fillRect((i / n) * 256, 0, 256 / n + 1, 64);
    x.fillStyle = seam; x.fillRect((i / n) * 256, 0, 3, 64);
  }
  return tex(c);
}

function floorTexture() {
  // 床：藤色〜桃色の板に、ミントグリーンの継ぎはぎ。板は奥へ向かう
  const [c, x] = cnv(512, 512);
  const R = rng(42);
  const pal = [['#b39a9e', 0.32], ['#86caa6', 0.3], ['#c7a5a2', 0.14], ['#a6ae9c', 0.1], ['#d6c2bc', 0.08], ['#6fbf98', 0.06]];
  const pick = () => { let r = R(); for (const [col, w] of pal) { if ((r -= w) < 0) return col; } return pal[0][0]; };
  const n = 22, bw = 512 / n;
  for (let i = 0; i < n; i++) {
    let v = -R() * 80;
    while (v < 512) {
      const len = 18 + R() * 70;
      x.fillStyle = pick(); x.fillRect(i * bw, v, bw + 1, len);
      x.fillStyle = '#7d6a7a'; x.fillRect(i * bw, v, bw, 2);
      v += len;
    }
    x.fillStyle = '#7d6a7a'; x.fillRect(i * bw, 0, 2, 512);
  }
  return tex(c);
}

/* ---------- 額の中身（小さな絵） ---------- */
export function miniCanvas(kind) {
  const [c, x] = cnv(128, 160);
  if (kind === 'portrait1') { // 自画像
    x.fillStyle = '#7a9fb8'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#e0b080'; x.beginPath(); x.ellipse(64, 66, 26, 34, 0, 0, 7); x.fill();
    x.fillStyle = '#c86a2a'; x.beginPath(); x.ellipse(64, 92, 22, 16, 0, 0, 7); x.fill();
    x.fillStyle = '#c86a2a'; x.fillRect(40, 30, 48, 10);
    x.fillStyle = '#4a5a8a'; x.fillRect(18, 112, 92, 48);
  } else if (kind === 'portrait2') { // 女性の肖像（明るい背景）
    x.fillStyle = '#e8d8a8'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#e8c0a0'; x.beginPath(); x.ellipse(64, 70, 24, 30, 0, 0, 7); x.fill();
    x.fillStyle = '#d89850'; x.beginPath(); x.ellipse(64, 46, 30, 16, 0, 0, 7); x.fill();
    x.fillStyle = '#f0e4d0'; x.fillRect(22, 104, 84, 56);
  } else if (kind === 'landscape') {
    x.fillStyle = '#d8d0c0'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#b8c8a0'; x.fillRect(0, 80, 128, 80);
    x.fillStyle = '#6a9a48'; x.beginPath(); x.ellipse(70, 78, 26, 20, 0, 0, 7); x.fill();
    x.fillStyle = '#c8a890'; x.fillRect(0, 120, 128, 40);
  } else if (kind === 'mirror') {
    x.fillStyle = '#f2f2ea'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#c0d0d8'; x.save(); x.translate(64, 80); x.rotate(-0.4); x.fillRect(-8, -90, 14, 180); x.restore();
  } else if (kind === 'print') { // 淡い素描
    x.fillStyle = '#f0eaa8'; x.fillRect(0, 0, 128, 160);
    x.strokeStyle = '#a8a070'; x.lineWidth = 4;
    for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(20, 50 + i * 18); x.lineTo(108, 46 + i * 20); x.stroke(); }
  }
  return tex(c);
}

/* ---------- 家具 ---------- */
const WOOD = 0xdc9a30, WOOD2 = 0xc98a28, CHAIR = 0xe8b838, CHAIR2 = 0xd8a42e;
const PLANKS = () => plankTexture(['#dc9c34', '#d08e2a', '#e4a640', '#d69630'], '#8a5418', 6);

function makeBed() {
  const g = new THREE.Group();
  const W = 1.35, L = 2.0;
  const map = PLANKS();
  // 四隅の柱
  for (const sx of [-1, 1]) {
    g.add(box(0.1, 1.42, 0.1, WOOD2, 20, sx * (W / 2 - 0.05), 0.71, -L / 2 + 0.05));
    g.add(box(0.1, 1.0, 0.1, WOOD2, 20, sx * (W / 2 - 0.05), 0.5, L / 2 - 0.05));
  }
  const head = archBoard(W - 0.1, 1.18, 1.38, 0.07, WOOD, 22, map); head.position.z = -L / 2 + 0.05; g.add(head);
  const foot = archBoard(W - 0.1, 0.86, 1.0, 0.07, WOOD, 23, map); foot.position.z = L / 2 - 0.05; g.add(foot);
  g.add(box(0.06, 0.26, L - 0.1, WOOD, 21, -W / 2 + 0.03, 0.42, 0));
  g.add(box(0.06, 0.26, L - 0.1, WOOD, 21, W / 2 - 0.03, 0.42, 0));
  g.add(box(W - 0.1, 0.18, L - 0.2, 0xf2ecb8, 24, 0, 0.6, 0)); // マットレス
  g.add(box(W - 0.04, 0.12, 1.0, 0xf4f0c4, 25, 0, 0.72, -0.4)); // シーツ
  g.add(box(0.52, 0.16, 0.32, 0xf6f2c8, 26, -0.3, 0.86, -0.78)); // 枕
  g.add(box(0.52, 0.16, 0.32, 0xf6f2c8, 27, 0.3, 0.86, -0.78));
  g.add(box(W - 0.02, 0.14, 0.95, 0xd8361e, 28, 0, 0.74, 0.45)); // 赤い掛け布
  g.add(box(0.02, 0.32, 0.95, 0xc42e1a, 29, -W / 2 + 0.01, 0.6, 0.45));
  return g;
}

function makeChair() {
  const g = new THREE.Group();
  const w = 0.46, d = 0.44;
  for (const sx of [-1, 1]) {
    g.add(cyl(0.024, 0.024, 0.48, CHAIR, 30, sx * w / 2, 0.24, d / 2, 8));
    g.add(cyl(0.024, 0.024, 1.0, CHAIR, 31, sx * w / 2, 0.5, -d / 2, 8));
  }
  g.add(box(w + 0.05, 0.07, d + 0.05, 0xc8b440, 32, 0, 0.49, 0)); // 藁座
  for (const [y, i] of [[0.94, 33], [0.8, 34], [0.66, 33]]) g.add(box(w, 0.06, 0.03, CHAIR2, i, 0, y, -d / 2));
  g.add(box(w, 0.03, 0.03, CHAIR2, 35, 0, 0.18, d / 2));
  g.add(box(w, 0.03, 0.03, CHAIR2, 35, 0, 0.3, -d / 2));
  g.add(box(0.03, 0.03, d, CHAIR2, 35, -w / 2, 0.2, 0));
  g.add(box(0.03, 0.03, d, CHAIR2, 35, w / 2, 0.2, 0));
  return g;
}

function makeTable() {
  const g = new THREE.Group();
  const w = 0.7, d = 0.52, col = 0xc8783a;
  g.add(box(w, 0.05, d, 0xd08440, 40, 0, 0.74, 0));
  g.add(box(w - 0.08, 0.12, 0.02, 0xb86a30, 47, 0, 0.65, d / 2 - 0.03)); // 引き出し
  g.add(cyl(0.012, 0.012, 0.03, 0x5a3a20, 48, 0, 0.65, d / 2 - 0.01, 6));
  g.children.at(-1).rotation.x = Math.PI / 2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.045, 0.72, 0.045, col, 41, sx * (w / 2 - 0.04), 0.36, sz * (d / 2 - 0.04)));
  const prof = [[0, 0], [0.06, 0], [0.08, 0.06], [0.07, 0.15], [0.045, 0.21], [0.055, 0.25], [0.0, 0.25]].map(([a, b]) => new THREE.Vector2(a, b));
  const jug = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), guideMat(0xa8c4dc, 42));
  jug.position.set(-0.2, 0.765, -0.06); g.add(jug);
  g.add(cyl(0.17, 0.11, 0.08, 0xbcd0e4, 43, 0.02, 0.805, 0.0));
  g.add(cyl(0.05, 0.05, 0.12, 0xa0bcd8, 42, 0.02, 0.86, 0.0)); // 水差し（小）
  g.add(cyl(0.02, 0.026, 0.17, 0x8ab0a0, 44, 0.22, 0.85, -0.12, 8));
  g.add(cyl(0.018, 0.022, 0.13, 0xd0c080, 45, 0.27, 0.83, -0.06, 8));
  g.add(box(0.14, 0.04, 0.08, 0xd8c8a0, 46, 0.2, 0.785, 0.14)); // ブラシ
  return g;
}

function makeFrame(w, h, kind, frameCol, region, tilt = 0) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.rotation.z = tilt; g.add(inner);
  const t = 0.045;
  inner.add(box(w, t, 0.03, frameCol, region, 0, h / 2 - t / 2, 0.015));
  inner.add(box(w, t, 0.03, frameCol, region, 0, -h / 2 + t / 2, 0.015));
  inner.add(box(t, h, 0.03, frameCol, region, -w / 2 + t / 2, 0, 0.015));
  inner.add(box(t, h, 0.03, frameCol, region, w / 2 - t / 2, 0, 0.015));
  inner.add(box(w - 2 * t, h - 2 * t, 0.01, 0xffffff, region + 1, 0, 0, 0.008, miniCanvas(kind)));
  return g;
}

/* ---------- 部屋（動かない層） ---------- */
function makeShell() {
  const g = new THREE.Group();
  const { x0, x1, z0, z1, h } = ROOM;
  const W = x1 - x0, D = z1 - z0;
  const floor = plane(W, D, 0xb8a0a0, 1, floorTexture()); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (z0 + z1) / 2); g.add(floor);
  const ceil = plane(W, D, 0xb4b8e6, 2); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, (z0 + z1) / 2); g.add(ceil);
  const back = plane(W, h, 0x8e94e2, 3); back.position.set(0, h / 2, z0); back.userData.wall = 'back'; g.add(back);
  const left = plane(D, h, 0x8a90dc, 4); left.rotation.y = Math.PI / 2; left.position.set(x0, h / 2, (z0 + z1) / 2); left.userData.wall = 'left'; g.add(left);
  const right = plane(D, h, 0x979ee6, 5); right.rotation.y = -Math.PI / 2; right.position.set(x1, h / 2, (z0 + z1) / 2); right.userData.wall = 'right'; g.add(right);

  // 窓：内開きの両開き窓。濃い緑の枠に黄緑のガラス
  const wx = -0.55, wy = 1.78, ww = 0.74, wh = 1.08;
  const win = new THREE.Group(); win.position.set(wx, wy, z0);
  win.add(box(ww + 0.08, wh + 0.08, 0.02, 0x2a5a2c, 6, 0, 0, 0.01));
  win.add(box(ww - 0.04, wh - 0.04, 0.02, 0xd8e070, 7, 0, 0, 0.02));
  const casement = (side, ang) => {
    const hinge = new THREE.Group(); hinge.position.set(side * ww / 2, 0, 0.03); hinge.rotation.y = side * ang;
    const pw = ww / 2;
    const p = new THREE.Group(); p.position.x = -side * pw / 2; hinge.add(p);
    p.add(box(pw, wh, 0.03, 0x2f6a30, 8, 0, 0, 0));
    for (let k = 0; k < 3; k++) p.add(box(pw - 0.09, wh / 3 - 0.07, 0.02, k === 1 ? 0xc8d858 : 0xd4e068, 9, 0, (1 - k) * wh / 3, 0.012));
    win.add(hinge);
  };
  casement(-1, 0.75); casement(1, 0.6);
  win.userData.onWall = 'back'; g.add(win);

  // 服掛け（奥の壁、ベッドの頭の上）：青い上着と麦わら帽子
  const rack = new THREE.Group(); rack.position.set(0.55, 0, z0);
  rack.add(box(0.75, 0.05, 0.05, 0xb07830, 15, 0, 1.68, 0.025));
  rack.add(box(0.2, 0.5, 0.06, 0x5a78b8, 16, -0.25, 1.42, 0.06));
  rack.add(box(0.16, 0.42, 0.06, 0x7088c0, 16, -0.04, 1.46, 0.07));
  const brim = cyl(0.17, 0.17, 0.015, 0xe8c460, 17, 0.25, 1.62, 0.18); brim.rotation.x = Math.PI / 2 - 0.3; rack.add(brim);
  const crown = cyl(0.08, 0.09, 0.09, 0xe0b850, 17, 0.25, 1.66, 0.2); crown.rotation.x = Math.PI / 2 - 0.3; rack.add(crown);
  rack.userData.onWall = 'back'; g.add(rack);

  // 左の壁：手前の扉と、奥の手ぬぐい
  const dl = new THREE.Group(); dl.position.set(x0, 0, -0.55); dl.rotation.y = Math.PI / 2;
  dl.add(box(0.95, 2.1, 0.03, 0x7a88d0, 10, 0, 1.05, 0.015));
  dl.add(box(0.36, 0.8, 0.02, 0x8e9ade, 11, -0.2, 1.45, 0.035));
  dl.add(box(0.36, 0.8, 0.02, 0x8e9ade, 11, 0.2, 1.45, 0.035));
  dl.add(box(0.36, 0.7, 0.02, 0x8e9ade, 11, -0.2, 0.5, 0.035));
  dl.add(box(0.36, 0.7, 0.02, 0x8e9ade, 11, 0.2, 0.5, 0.035));
  dl.userData.onWall = 'left'; g.add(dl);
  const towel = new THREE.Group(); towel.position.set(x0, 0, -2.75); towel.rotation.y = Math.PI / 2;
  towel.add(box(0.22, 0.75, 0.03, 0xe2d6b8, 18, 0, 1.28, 0.03));
  towel.add(box(0.03, 0.7, 0.035, 0xc85a40, 19, 0.04, 1.28, 0.04));
  towel.userData.onWall = 'left'; g.add(towel);

  // 右の壁の扉（ベッドの手前）
  const dr = new THREE.Group(); dr.position.set(x1, 0, -0.55); dr.rotation.y = -Math.PI / 2;
  dr.add(box(0.9, 2.1, 0.03, 0x8090d6, 13, 0, 1.05, 0.015));
  dr.add(box(0.34, 0.8, 0.02, 0x96a2e2, 14, -0.19, 1.45, 0.035));
  dr.add(box(0.34, 0.8, 0.02, 0x96a2e2, 14, 0.19, 1.45, 0.035));
  dr.userData.onWall = 'right'; g.add(dr);
  return g;
}

/* ---------- 筆の流れ（領域ごと） ---------- */
function makeRegions(cam) {
  // 床板の消失点：奥（-z）方向の点を投影
  const vp = new THREE.Vector3(cam.position.x, 0, -1e4).project(cam);
  const vx = (vp.x * 0.5 + 0.5) * PW, vy = (-vp.y * 0.5 + 0.5) * PH;
  const toVP = (x, y) => Math.atan2(vy - y, vx - x);
  const flow = (a, amp = 0.3) => (x, y) => a + amp * Math.sin(x * 0.011 + y * 0.017);
  const V = Math.PI / 2;
  const floorAcc = [hex(0x7fd0a8), hex(0xb89aa2), hex(0x5cb890), hex(0xd8b8b4), hex(0x9aa8a0)];
  const wallAcc = [hex(0xc8ccf8), hex(0xe4e4ff), hex(0x6c72cc), hex(0xa8b0f0), hex(0x7a8ad8)];
  const woodAcc = [hex(0xf0c050), hex(0xb07020), hex(0xe8a838), hex(0x8a5818)];
  const chairAcc = [hex(0xf4d060), hex(0xb89020), hex(0xa0a040)];
  const wall = { angle: flow(V, 0.18), accents: wallAcc, accentP: 0.3, len: 1.35, spread: 0.18, jitter: 18 };
  return {
    1: { angle: toVP, accents: floorAcc, accentP: 0.3, len: 1.9, spread: 0.1, jitter: 16 },
    2: { angle: flow(0.1), accents: wallAcc, accentP: 0.2 },
    3: wall, 4: wall, 5: wall,
    6: { angle: () => V, accents: [hex(0x1e4a22)] },
    7: { angle: () => V, accents: [hex(0xf0f0a0), hex(0xa8c048)], accentP: 0.35 },
    8: { angle: () => V, accents: [hex(0x1e4a22), hex(0x4a8a40)] },
    9: { angle: () => V, accents: [hex(0xf4f4b0), hex(0xa0c040)], accentP: 0.35 },
    10: { angle: () => V, accents: wallAcc }, 11: { angle: () => V, accents: wallAcc },
    13: { angle: () => V, accents: wallAcc }, 14: { angle: () => V, accents: wallAcc },
    16: { angle: () => V, accents: [hex(0x3a5aa0), hex(0x9ab0e0)], accentP: 0.3 },
    18: { angle: () => V, accents: [hex(0xc0a888)] },
    20: { angle: () => V, accents: woodAcc, accentP: 0.25 },
    21: { angle: () => 0.08, accents: woodAcc, accentP: 0.25 },
    22: { angle: () => V, accents: woodAcc, accentP: 0.28, len: 1.4, spread: 0.12 },
    23: { angle: () => V, accents: woodAcc, accentP: 0.28, len: 1.4, spread: 0.12 },
    24: { angle: flow(0.3), accents: [hex(0xffffe0), hex(0xd8e0a0)], accentP: 0.3 },
    25: { angle: flow(0.5), accents: [hex(0xffffff), hex(0xd8e8a8)], accentP: 0.3 },
    26: { angle: flow(0.1), accents: [hex(0xffffff), hex(0xd8e898)], accentP: 0.3 },
    27: { angle: flow(0.1), accents: [hex(0xffffff), hex(0xd8e898)], accentP: 0.3 },
    28: { angle: flow(-0.6, 0.5), accents: [hex(0xf05030), hex(0x9a1e10), hex(0xe86a3a)], accentP: 0.22 },
    29: { angle: () => V, accents: [hex(0x9a1e10)] },
    30: { angle: () => V, accents: chairAcc, len: 0.8 }, 31: { angle: () => V, accents: chairAcc, len: 0.8 },
    32: { angle: (x, y, R) => R() * Math.PI, accents: [hex(0x8a9a30), hex(0xf0d860), hex(0x6a7a20)], accentP: 0.35, len: 0.7, spread: 0.2 },
    33: { angle: () => 0.05, accents: chairAcc }, 34: { angle: () => 0.05, accents: chairAcc },
    40: { angle: () => 0.05, accents: [hex(0xe89a50), hex(0x9a5420)] }, 41: { angle: () => V, accents: [hex(0x9a5420)] },
    42: { angle: () => V, accents: [hex(0xe8f0ff), hex(0x7090c0)], accentP: 0.3 },
    43: { angle: () => 0.2, accents: [hex(0xe8f0ff), hex(0x7090c0)], accentP: 0.3 },
    default: { angle: flow(0.3, 0.6), len: 0.8 },
  };
}

export async function buildBedroom(renderer, onProgress) {
  const cam = makePainterCam();
  setGuideLight(new THREE.Vector3(-0.4, 0.6, 0.7));
  const regions = makeRegions(cam);
  const root = new THREE.Group();

  const shell = makeShell();
  // 動かせる絵のピース：floor（床を滑る）/ wall（壁に掛ける）
  const defs = [
    { name: 'ベッド', key: 'bed', make: makeBed, type: 'floor', pos: [1.0, 0, -2.38], rot: 0, r: 0.9 },
    { name: '奥の椅子', key: 'chairA', make: makeChair, type: 'floor', pos: [-0.12, 0, -2.6], rot: -0.25, r: 0.3 },
    { name: '手前の椅子', key: 'chairB', make: makeChair, type: 'floor', pos: [-0.98, 0, -1.2], rot: 0.6, r: 0.3 },
    { name: '机と水差し', key: 'table', make: makeTable, type: 'floor', pos: [-1.3, 0, -3.02], rot: 0, r: 0.4 },
    { name: '自画像', key: 'p1', make: () => makeFrame(0.4, 0.5, 'portrait1', 0xd8a840, 50, 0.14), type: 'wall', wall: 'right', pos: [1.0, 2.05, -2.95] },
    { name: '女性の肖像', key: 'p2', make: () => makeFrame(0.44, 0.52, 'portrait2', 0xd0a040, 52, -0.1), type: 'wall', wall: 'right', pos: [1.0, 2.12, -2.25] },
    { name: '素描', key: 'print', make: () => makeFrame(0.34, 0.3, 'print', 0xece2a0, 58, 0.08), type: 'wall', wall: 'right', pos: [1.0, 1.55, -2.6] },
    { name: '風景画', key: 'land', make: () => makeFrame(0.62, 0.44, 'landscape', 0xc89a40, 54), type: 'wall', wall: 'back', pos: [0.32, 2.0, 0] },
    { name: '鏡', key: 'mirror', make: () => makeFrame(0.32, 0.44, 'mirror', 0x1c1c2a, 56), type: 'wall', wall: 'back', pos: [-1.42, 1.78, 0] },
  ];

  const pieces = defs.map((d) => {
    const g = d.make();
    const p = { ...d, group: g, locked: false };
    setWallPose(p, d.wall, d.pos);
    if (d.type === 'floor') { g.position.set(...d.pos); g.rotation.y = d.rot; }
    p.home = { pos: g.position.clone(), rot: g.rotation.y, wall: d.wall };
    return p;
  });

  // 層ごとに：下絵を描く → 筆で塗る → 投影を焼き込む
  const layers = [{ obj: shell, seed: 7, name: '部屋' }, ...pieces.map((p, i) => ({ obj: p.group, seed: 100 + i, name: p.name, piece: p }))];
  const textures = [];
  const preview = document.createElement('canvas');
  preview.width = PW; preview.height = PH;
  const pctx = preview.getContext('2d');
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    L.obj.updateMatrixWorld(true);
    const guide = renderGuide(renderer, L.obj, cam, PW, PH);
    const res = await paintLayer(guide, regions, {
      seed: L.seed,
      onProgress: (f) => onProgress?.((li + f) / layers.length, L.name),
    });
    if (L.piece) { const m = new Uint8Array(PW * PH); for (let i = 0; i < m.length; i++) m[i] = guide.id[i] ? 1 : 0; L.piece.mask = m; }
    if (!res) continue;
    const tex = canvasTexture(res.canvas);
    textures.push(tex);
    const hl = { value: 0 }, glow = { value: 0 };
    L.obj.userData.hl = hl; L.obj.userData.glow = glow;
    L.obj.traverse((m) => { if (m.isMesh) bakeProjection(m, cam, tex, res.crop, PW, PH, { highlight: hl, glow }); });
  }
  root.add(shell);
  pieces.forEach((p) => { root.add(p.group); p.group.traverse((m) => { if (m.isMesh) m.userData.piece = p; }); });
  computeOrder(pieces, cam);
  // 完成図（画家の目から見た一枚の絵）
  const done = renderGuide(renderer, root, cam, PW, PH);
  const im = pctx.createImageData(PW, PH); im.data.set(done.color); pctx.putImageData(im, 0, 0);

  return { root, cam, pieces, shell, textures, preview, ROOM };
}

/**
 * 置く順番のルール：画家の目から見て重なっている2つのピースは、奥の方を先に置く。
 * 重なっていなければ順番は自由。p.after = 先に置いておくべきピースの一覧
 */
function computeOrder(pieces, cam) {
  const eye = cam.position;
  const depth = (p) => new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).distanceTo(eye);
  for (const p of pieces) { p.after = []; p.depth = depth(p); }
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i].mask, b = pieces[j].mask;
    let n = 0;
    for (let k = 0; k < a.length; k++) n += a[k] & b[k];
    if (n < 150) continue;
    const [far, near] = pieces[i].depth > pieces[j].depth ? [pieces[i], pieces[j]] : [pieces[j], pieces[i]];
    near.after.push(far);
  }
  for (const p of pieces) delete p.mask;
}

/** 壁に掛けるピースの姿勢：group の +z が壁の法線（部屋の内側） */
export function setWallPose(p, wall, pos) {
  if (p.type !== 'wall') return;
  const g = p.group;
  const eps = 0.012;
  if (wall === 'back') { g.position.set(pos[0], pos[1], ROOM.z0 + eps); g.rotation.set(0, 0, 0); }
  if (wall === 'left') { g.position.set(ROOM.x0 + eps, pos[1], pos[2]); g.rotation.set(0, Math.PI / 2, 0); }
  if (wall === 'right') { g.position.set(ROOM.x1 - eps, pos[1], pos[2]); g.rotation.set(0, -Math.PI / 2, 0); }
  p.wall = wall;
}

/** ばらばらに散らす（必ず解ける：回転は15°刻み） */
export function scatter(pieces, seed) {
  const R = rng(seed);
  const placed = [];
  for (const p of pieces) {
    p.locked = false;
    if (p.type === 'floor') {
      let best = null;
      for (let t = 0; t < 200; t++) {
        const x = -1.35 + R() * 2.7, z = ROOM.z0 + 0.3 + R() * (-0.5 - ROOM.z0 - 0.3);
        const v = new THREE.Vector3(x, 0, z);
        const m = p.r * 0.8;
        v.x = THREE.MathUtils.clamp(v.x, ROOM.x0 + m, ROOM.x1 - m);
        v.z = THREE.MathUtils.clamp(v.z, ROOM.z0 + m, -0.4 - m);
        if (v.distanceTo(p.home.pos) < 1.0) continue;
        if (placed.some((q) => q.distanceTo(v) < 0.75 + p.r * 0.5)) continue;
        best = v; break;
      }
      best ??= new THREE.Vector3(0, 0, -1.2);
      placed.push(best);
      p.group.position.copy(best);
      const k = (2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1);
      p.group.rotation.y = p.home.rot + k * Math.PI / 12;
    } else {
      const walls = ['back', 'left', 'right'].filter((w) => w !== p.home.wall);
      const w = walls[(R() * walls.length) | 0];
      const y = 1.0 + R() * 1.2;
      const along = w === 'back' ? -1.3 + R() * 2.6 : ROOM.z0 + 0.4 + R() * (-0.8 - ROOM.z0 - 0.4);
      setWallPose(p, w, w === 'back' ? [along, y, 0] : [0, y, along]);
    }
  }
}
