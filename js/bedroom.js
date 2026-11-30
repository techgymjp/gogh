// レベル1：アルルの寝室 ― 絵の遠近法から部屋を3Dに起こし、散らばった家具を「絵の通り」に戻す
import * as THREE from 'three';
import { guideMat, renderGuide, paintLayer, bakeProjection, canvasTexture, setGuideLight, hex, rng } from './painter.js';

export const PW = 1440, PH = 1152; // 絵の解像度（約 72×90cm の比率）
const ROOM = { x0: -1.75, x1: 1.75, z0: -3.7, z1: 0.9, h: 2.9 };

export function makePainterCam() {
  const cam = new THREE.PerspectiveCamera(66, PW / PH, 0.05, 60);
  cam.position.set(0.05, 1.72, 0.55);
  cam.lookAt(-0.1, 0.8, -3.7);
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
function plane(w, h, color, region) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), guideMat(color, region));
}

/* ---------- 額の中身（小さな絵） ---------- */
function miniCanvas(kind) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const x = c.getContext('2d');
  if (kind === 'portrait1') { // 詩人（緑の背景、星空の帽子のない男）
    x.fillStyle = '#2f5d8a'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#e9c45a'; for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(Math.random() * 128, Math.random() * 80, 3, 0, 7); x.fill(); }
    x.fillStyle = '#d9a05a'; x.beginPath(); x.ellipse(64, 70, 26, 34, 0, 0, 7); x.fill();
    x.fillStyle = '#c96f2e'; x.beginPath(); x.ellipse(64, 92, 22, 14, 0, 0, 7); x.fill();
    x.fillStyle = '#e0b04a'; x.fillRect(22, 112, 84, 48);
  } else if (kind === 'portrait2') { // 軍人（赤い帽子）
    x.fillStyle = '#3f7a3a'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#c8402e'; x.fillRect(38, 22, 52, 24);
    x.fillStyle = '#e2a868'; x.beginPath(); x.ellipse(64, 72, 24, 30, 0, 0, 7); x.fill();
    x.fillStyle = '#5a3a24'; x.fillRect(46, 84, 36, 10);
    x.fillStyle = '#2c3d6a'; x.fillRect(20, 108, 88, 52);
  } else if (kind === 'landscape') {
    x.fillStyle = '#8fc0e0'; x.fillRect(0, 0, 128, 70);
    x.fillStyle = '#e9cd4a'; x.fillRect(0, 70, 128, 50);
    x.fillStyle = '#5b9a3e'; x.fillRect(0, 120, 128, 40);
    x.fillStyle = '#3f6e2e'; x.beginPath(); x.ellipse(40, 72, 18, 26, 0, 0, 7); x.fill();
  } else if (kind === 'mirror') {
    x.fillStyle = '#c9d6c2'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#eef3e2'; x.save(); x.translate(64, 80); x.rotate(-0.5); x.fillRect(-12, -90, 18, 180); x.restore();
    x.fillStyle = '#9fb3a8'; x.fillRect(0, 120, 128, 40);
  } else if (kind === 'print') { // 浮世絵風
    x.fillStyle = '#efe2b8'; x.fillRect(0, 0, 128, 160);
    x.fillStyle = '#c63b2a'; x.beginPath(); x.arc(84, 40, 18, 0, 7); x.fill();
    x.fillStyle = '#2b4a7a'; x.beginPath(); x.moveTo(0, 160); x.quadraticCurveTo(60, 60, 128, 130); x.lineTo(128, 160); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* ---------- 家具 ---------- */
const YELLOW = 0xd8a63e, YELLOW2 = 0xc9932f;

function makeBed() {
  const g = new THREE.Group();
  const W = 1.35, L = 2.1;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.08, 0.3, 0.08, YELLOW2, 20, sx * (W / 2 - 0.04), 0.15, sz * (L / 2 - 0.04)));
  g.add(box(0.06, 0.24, L - 0.1, YELLOW, 21, -W / 2 + 0.03, 0.34, 0));
  g.add(box(0.06, 0.24, L - 0.1, YELLOW, 21, W / 2 - 0.03, 0.34, 0));
  g.add(box(W, 1.28, 0.09, YELLOW, 22, 0, 0.64, -L / 2 + 0.045)); // 頭板
  g.add(box(W, 0.74, 0.09, YELLOW, 23, 0, 0.37, L / 2 - 0.045)); // 足板
  g.add(box(W - 0.12, 0.2, L - 0.2, 0xe8e3b2, 24, 0, 0.53, 0)); // マットレス
  g.add(box(W - 0.06, 0.14, 0.62, 0xece6a2, 25, 0, 0.66, -0.62)); // シーツ
  g.add(box(0.5, 0.15, 0.34, 0xf2eaa0, 26, -0.29, 0.78, -0.78)); // 枕
  g.add(box(0.5, 0.15, 0.34, 0xf2eaa0, 27, 0.29, 0.78, -0.78));
  g.add(box(W - 0.02, 0.13, 1.34, 0xcc3a2a, 28, 0, 0.68, 0.3)); // 赤い掛け布
  g.add(box(0.02, 0.36, 1.34, 0xb93224, 29, -W / 2 + 0.01, 0.5, 0.3));
  g.add(box(0.02, 0.36, 1.34, 0xb93224, 29, W / 2 - 0.01, 0.5, 0.3));
  return g;
}

function makeChair(seatCol = 0xc39a3a) {
  const g = new THREE.Group();
  const w = 0.44, d = 0.42;
  for (const [sx, sz] of [[-1, 1], [1, 1]]) g.add(cyl(0.022, 0.022, 0.46, YELLOW, 30, sx * w / 2, 0.23, sz * d / 2, 8));
  for (const sx of [-1, 1]) g.add(cyl(0.022, 0.022, 0.98, YELLOW, 31, sx * w / 2, 0.49, -d / 2, 8));
  g.add(box(w + 0.03, 0.05, d + 0.03, seatCol, 32, 0, 0.47, 0)); // 藁座
  g.add(box(w, 0.06, 0.03, YELLOW2, 33, 0, 0.88, -d / 2));
  g.add(box(w, 0.05, 0.03, YELLOW2, 34, 0, 0.72, -d / 2));
  g.add(box(w, 0.025, 0.025, YELLOW2, 35, 0, 0.16, d / 2));
  g.add(box(0.025, 0.025, d, YELLOW2, 35, -w / 2, 0.16, 0));
  g.add(box(0.025, 0.025, d, YELLOW2, 35, w / 2, 0.16, 0));
  return g;
}

function makeTable() {
  const g = new THREE.Group();
  const w = 0.62, d = 0.5;
  g.add(box(w, 0.04, d, 0xcfa44c, 40, 0, 0.72, 0));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.04, 0.7, 0.04, 0xb88c38, 41, sx * (w / 2 - 0.04), 0.35, sz * (d / 2 - 0.04)));
  const prof = [[0, 0], [0.06, 0], [0.08, 0.06], [0.07, 0.14], [0.045, 0.2], [0.05, 0.24], [0.0, 0.24]].map(([a, b]) => new THREE.Vector2(a, b));
  const jug = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), guideMat(0x3b62a8, 42));
  jug.position.set(-0.08, 0.74, 0.02); g.add(jug);
  g.add(cyl(0.16, 0.1, 0.07, 0x7f9bd0, 43, 0.12, 0.775, -0.04));
  g.add(cyl(0.025, 0.03, 0.16, 0x4f8a3a, 44, 0.24, 0.82, 0.16, 8));
  g.add(cyl(0.02, 0.025, 0.12, 0xd8b84a, 45, 0.18, 0.8, 0.19, 8));
  g.add(box(0.1, 0.03, 0.06, 0xe9e2c8, 46, -0.22, 0.755, 0.15));
  return g;
}

function makeFrame(w, h, kind, frameCol, region) {
  const g = new THREE.Group();
  const t = 0.04;
  g.add(box(w, t, 0.03, frameCol, region, 0, h / 2 - t / 2, 0.015));
  g.add(box(w, t, 0.03, frameCol, region, 0, -h / 2 + t / 2, 0.015));
  g.add(box(t, h, 0.03, frameCol, region, -w / 2 + t / 2, 0, 0.015));
  g.add(box(t, h, 0.03, frameCol, region, w / 2 - t / 2, 0, 0.015));
  g.add(box(w - 2 * t, h - 2 * t, 0.01, 0xffffff, region + 1, 0, 0, 0.008, miniCanvas(kind)));
  return g;
}

/* ---------- 部屋（動かない層） ---------- */
function plankTexture() {
  // 奥へ向かう床板：板ごとに赤茶〜緑がかった色、暗い目地
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const x = c.getContext('2d');
  const R = rng(42), cols = ['#c98c60', '#b87c58', '#d09a6a', '#a98a5a', '#c48058'];
  const n = 19;
  for (let i = 0; i < n; i++) {
    x.fillStyle = cols[(R() * cols.length) | 0];
    x.fillRect((i / n) * 512, 0, 512 / n, 64);
    x.fillStyle = '#6a4a3a'; x.fillRect((i / n) * 512, 0, 2, 64);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
  return t;
}

function makeShell() {
  const g = new THREE.Group();
  const { x0, x1, z0, z1, h } = ROOM;
  const W = x1 - x0, D = z1 - z0;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), guideMat(0xc48a5e, 1, plankTexture())); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (z0 + z1) / 2); g.add(floor);
  const ceil = plane(W, D, 0xc9cfe0, 2); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, (z0 + z1) / 2); g.add(ceil);
  const back = plane(W, h, 0x9aa5d8, 3); back.position.set(0, h / 2, z0); back.userData.wall = 'back'; g.add(back);
  const left = plane(D, h, 0x95a2d4, 4); left.rotation.y = Math.PI / 2; left.position.set(x0, h / 2, (z0 + z1) / 2); left.userData.wall = 'left'; g.add(left);
  const right = plane(D, h, 0xa3acdc, 5); right.rotation.y = -Math.PI / 2; right.position.set(x1, h / 2, (z0 + z1) / 2); right.userData.wall = 'right'; g.add(right);
  // 窓（奥の壁・左寄り）
  const wx = -0.78, wy = 1.72, ww = 0.82, wh = 1.1;
  const win = new THREE.Group(); win.position.set(wx, wy, z0);
  win.add(box(ww + 0.1, wh + 0.1, 0.02, 0x6d9a4c, 6, 0, 0, 0.01));
  win.add(box(ww - 0.06, wh - 0.06, 0.02, 0xd3dd9c, 7, 0, 0, 0.025));
  win.add(box(0.04, wh, 0.05, 0x5a8a40, 6, 0, 0, 0.04));
  win.add(box(ww, 0.04, 0.05, 0x5a8a40, 6, 0, 0.1, 0.04));
  win.add(box(0.03, wh, 0.04, 0x5a8a40, 6, -ww / 4, 0, 0.04));
  win.add(box(0.03, wh, 0.04, 0x5a8a40, 6, ww / 4, 0, 0.04));
  const shL = box(ww / 2, wh, 0.03, 0x7fae58, 8, 0, 0, 0); shL.position.set(-ww / 2 - ww / 4 * Math.cos(1.1), 0, Math.sin(1.1) * ww / 4 + 0.02); shL.rotation.y = 1.1; win.add(shL);
  const shR = box(ww / 2, wh, 0.03, 0x7fae58, 9, 0, 0, 0); shR.position.set(ww / 2 + ww / 4 * Math.cos(0.5), 0, Math.sin(0.5) * ww / 4 + 0.02); shR.rotation.y = -0.5; win.add(shR);
  win.userData.onWall = 'back'; g.add(win);
  // 左の壁の扉
  const dl = new THREE.Group(); dl.position.set(x0, 0, -0.55); dl.rotation.y = Math.PI / 2;
  dl.add(box(0.95, 2.08, 0.03, 0x5c6fb8, 10, 0, 1.04, 0.015));
  dl.add(box(0.8, 1.95, 0.02, 0x7085c8, 11, 0, 1.0, 0.035));
  dl.add(cyl(0.02, 0.02, 0.06, 0xd8b84a, 12, 0.3, 1.0, 0.07, 8));
  dl.userData.onWall = 'left'; g.add(dl);
  // 右の壁の扉（ベッドの手前）
  const dr = new THREE.Group(); dr.position.set(x1, 0, -0.7); dr.rotation.y = -Math.PI / 2;
  dr.add(box(0.9, 2.05, 0.03, 0x6276c0, 13, 0, 1.025, 0.015));
  dr.add(box(0.76, 1.92, 0.02, 0x7a8ed0, 14, 0, 0.98, 0.035));
  dr.userData.onWall = 'right'; g.add(dr);
  // 右壁の帽子掛け（青い上着と麦わら帽子）
  const rack = new THREE.Group(); rack.position.set(x1, 0, -3.25); rack.rotation.y = -Math.PI / 2;
  rack.add(box(0.7, 0.05, 0.04, 0x8a5a2e, 15, 0, 2.05, 0.02));
  rack.add(box(0.28, 0.62, 0.06, 0x3a5aa8, 16, -0.15, 1.72, 0.05));
  rack.add(cyl(0.16, 0.16, 0.015, 0xe4c95a, 17, 0.2, 1.98, 0.17));
  rack.add(cyl(0.08, 0.09, 0.08, 0xe4c95a, 17, 0.2, 2.02, 0.17));
  rack.children.at(-1).rotation.x = rack.children.at(-2).rotation.x = Math.PI / 2;
  rack.add(box(0.18, 0.42, 0.03, 0xeae3c0, 18, 0.0, 1.78, 0.04)); // タオル
  rack.userData.onWall = 'right'; g.add(rack);
  return g;
}

/* ---------- 筆の流れ（領域ごと） ---------- */
function makeRegions(cam) {
  // 床板の消失点：奥（-z）方向の点を投影
  const vp = new THREE.Vector3(cam.position.x, 0, -1e4).project(cam);
  const vx = (vp.x * 0.5 + 0.5) * PW, vy = (-vp.y * 0.5 + 0.5) * PH;
  const toVP = (x, y) => Math.atan2(vy - y, vx - x);
  const flow = (a, amp = 0.5) => (x, y) => a + amp * Math.sin(x * 0.011 + y * 0.017);
  const V = Math.PI / 2;
  const floorAcc = [hex(0x7f9a5a), hex(0xd8a070), hex(0x9a6a4a), hex(0xe0b48a)];
  const wallAcc = [hex(0xb7c0ea), hex(0x7f8cc8), hex(0xc8c0e8), hex(0x8aa2d0)];
  const yAcc = [hex(0xf0cc60), hex(0xa87a28), hex(0xe8d070)];
  return {
    1: { angle: toVP, accents: floorAcc, accentP: 0.22, len: 1.5, spread: 0.12, jitter: 26 },
    2: { angle: flow(0.2), accents: wallAcc },
    3: { angle: flow(V * 0.9, 0.7), accents: wallAcc, accentP: 0.16 },
    4: { angle: flow(V, 0.35), accents: wallAcc, accentP: 0.16 },
    5: { angle: flow(V, 0.35), accents: wallAcc, accentP: 0.16 },
    6: { angle: () => V, accents: [hex(0x9cc070), hex(0x3f6a30)] },
    7: { angle: flow(0.6, 1), accents: [hex(0xf0f0c0), hex(0xa8c070)], accentP: 0.3 },
    8: { angle: () => V, accents: [hex(0x9cc070)] },
    9: { angle: () => V, accents: [hex(0x9cc070)] },
    10: { angle: () => V }, 11: { angle: () => V, accents: wallAcc }, 13: { angle: () => V }, 14: { angle: () => V, accents: wallAcc },
    20: { angle: () => V }, 21: { angle: () => 0.1, accents: yAcc }, 22: { angle: () => V, accents: yAcc, accentP: 0.2 }, 23: { angle: () => V, accents: yAcc, accentP: 0.2 },
    24: { angle: flow(0.2) }, 25: { angle: flow(0.4), accents: [hex(0xc8e090)] },
    26: { angle: flow(0.1), accents: [hex(0xd0e890), hex(0xffffff)] }, 27: { angle: flow(0.1), accents: [hex(0xd0e890), hex(0xffffff)] },
    28: { angle: flow(-0.5, 0.6), accents: [hex(0xe86040), hex(0x8a1e18), hex(0xf08a50)], accentP: 0.2 },
    29: { angle: () => V },
    30: { angle: () => V, len: 0.8 }, 31: { angle: () => V, len: 0.8 },
    32: { angle: (x, y, R) => (R() < 0.5 ? 0.6 : -0.6), accents: [hex(0x8aa040), hex(0xe8c860)], accentP: 0.25, len: 0.7 },
    40: { angle: () => 0.05 }, 41: { angle: () => V },
    default: { angle: flow(0.3, 0.8), len: 0.8 },
  };
}

/* ---------- 組み立て ---------- */
export async function buildBedroom(renderer, onProgress) {
  const cam = makePainterCam();
  setGuideLight(new THREE.Vector3(-0.4, 0.6, 0.7));
  const regions = makeRegions(cam);
  const root = new THREE.Group();

  const shell = makeShell();
  // 動かせる絵のピース：floor（床を滑る）/ wall（壁に掛ける）
  const defs = [
    { name: 'ベッド', key: 'bed', make: makeBed, type: 'floor', pos: [0.98, 0, -2.62], rot: 0, r: 0.9 },
    { name: '奥の椅子', key: 'chairA', make: () => makeChair(0xc39a3a), type: 'floor', pos: [-1.1, 0, -2.55], rot: 0.55, r: 0.3 },
    { name: '手前の椅子', key: 'chairB', make: () => makeChair(0xc7a040), type: 'floor', pos: [-0.42, 0, -0.95], rot: -0.4, r: 0.3 },
    { name: '机と水差し', key: 'table', make: makeTable, type: 'floor', pos: [-1.38, 0, -3.35], rot: 0, r: 0.38 },
    { name: '詩人の肖像', key: 'p1', make: () => makeFrame(0.42, 0.52, 'portrait1', 0xd9b24a, 50), type: 'wall', wall: 'right', pos: [1.0, 1.8, -2.35] },
    { name: '軍人の肖像', key: 'p2', make: () => makeFrame(0.42, 0.52, 'portrait2', 0xd2a443, 52), type: 'wall', wall: 'right', pos: [1.0, 1.8, -1.75] },
    { name: '風景画', key: 'land', make: () => makeFrame(0.66, 0.46, 'landscape', 0xc9a24a, 54), type: 'wall', wall: 'back', pos: [0.95, 2.08, 0] },
    { name: '鏡', key: 'mirror', make: () => makeFrame(0.34, 0.46, 'mirror', 0x6a4a2a, 56), type: 'wall', wall: 'left', pos: [0, 1.6, -2.95] },
    { name: '浮世絵', key: 'print', make: () => makeFrame(0.3, 0.38, 'print', 0x3a3a3a, 58), type: 'wall', wall: 'right', pos: [1.0, 1.28, -2.05] },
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
  const layers = [{ obj: shell, seed: 7, name: '部屋' }, ...pieces.map((p, i) => ({ obj: p.group, seed: 100 + i, name: p.name }))];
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
    if (!res) continue;
    const tex = canvasTexture(res.canvas);
    textures.push(tex);
    const hl = { value: 0 }, glow = { value: 0 };
    L.obj.userData.hl = hl; L.obj.userData.glow = glow;
    L.obj.traverse((m) => { if (m.isMesh) bakeProjection(m, cam, tex, res.crop, PW, PH, { highlight: hl, glow }); });
  }
  root.add(shell);
  pieces.forEach((p) => { root.add(p.group); p.group.traverse((m) => { if (m.isMesh) m.userData.piece = p; }); });
  // 完成図（画家の目から見た一枚の絵）
  const done = renderGuide(renderer, root, cam, PW, PH);
  const im = pctx.createImageData(PW, PH); im.data.set(done.color); pctx.putImageData(im, 0, 0);

  return { root, cam, pieces, shell, textures, preview, ROOM };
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
        const x = -1.35 + R() * 2.7, z = -3.3 + R() * 2.7;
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
      const along = w === 'back' ? -1.2 + R() * 2.4 : -3.2 + R() * 2.6;
      setWallPose(p, w, w === 'back' ? [along, y, 0] : [0, y, along]);
    }
  }
}
