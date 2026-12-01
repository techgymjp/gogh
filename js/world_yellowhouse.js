// 《黄色い家（通り）》（1888年）を現実の街角として3Dで作る
// 動かない：空・広場・黄色い家と並びの建物・鉄道橋 / 動かせる（ピース）：汽車・左の木・街灯・道ゆく男・右の人々
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, brushed, M, box, cyl, soft, makePieces, finishWorld, scatterFloor } from './world_common.js';

const RAIL = 4.4; // 鉄道橋の上の高さ

function skyTex() {
  const [c, x] = cnv(1024, 512); const R = rng(71);
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#16288a'); g.addColorStop(0.55, '#2546a8'); g.addColorStop(1, '#3a5ab8');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512); x.lineCap = 'round';
  for (let k = 0; k < 3000; k++) { const px = R() * 1024, py = R() * 360; x.strokeStyle = ['#2a4aa8', '#0f1f70', '#3a60c0', '#1a3090'][(R() * 4) | 0]; x.globalAlpha = 0.35; x.lineWidth = 4 + R() * 5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 16 + R() * 20, py + (R() - 0.5) * 10); x.stroke(); }
  x.globalAlpha = 1; return tex(c);
}

/** 窓のある壁の絵（窓 cols×rows、雨戸の色） */
function facade(base, strokes, cols, rows, shutter, seed, door = false) {
  const c = brushed(256, 256, base, strokes, Math.PI / 2, 700, 20, 6, seed);
  const x = c.getContext('2d');
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const wx = 20 + (k * 216) / cols + 216 / cols / 2 - 14, wy = 24 + (r * 200) / rows;
    x.fillStyle = '#2a3a5a'; x.fillRect(wx, wy, 28, 40);
    x.fillStyle = shutter; x.fillRect(wx - 9, wy, 9, 40); x.fillRect(wx + 28, wy, 9, 40);
  }
  if (door) { x.fillStyle = '#3e7a4e'; x.fillRect(110, 200, 36, 56); }
  return tex(c);
}

function materials() {
  return {
    sky: new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide }),
    ground: M({ map: tex(brushed(512, 512, '#dcb468', ['#e8c47a', '#c89a50', '#d8c088', '#b8a070'], 0.3, 3200, 26, 7, 72), 8, 8) }),
    road: M({ map: tex(brushed(256, 256, '#c8a868', ['#b89860', '#d8b878', '#8a8aa0'], 0, 1000, 24, 6, 73), 2, 8) }),
    yellow: M({ map: facade('#ecc443', ['#f4d860', '#d8a830', '#f0cc50'], 3, 2, '#3e8a4e', 74, true) }),
    yellow2: M({ map: facade('#e0b448', ['#ecc860', '#c89a38'], 3, 2, '#6a8a9a', 75) }),
    pale: M({ map: facade('#d8d8a4', ['#e8e8b8', '#c0c090', '#b8d0a8'], 4, 3, '#7aa0a0', 76) }),
    green: M({ map: facade('#b8d0a0', ['#c8e0b0', '#98b088'], 2, 2, '#4a7a6a', 77) }),
    pink: M({ map: facade('#d8a888', ['#e8b898', '#c08870'], 2, 2, '#4a7a6a', 78) }),
    roof: M({ map: tex(brushed(128, 128, '#d47a3a', ['#e88a48', '#b05a28'], 0, 300, 18, 5, 79)) }),
    awning: M({ map: tex(brushed(128, 64, '#e8c8c0', ['#f0d8d0', '#c89890'], Math.PI / 2, 200, 14, 4, 80)), side: THREE.DoubleSide }),
    rail: M({ map: tex(brushed(256, 64, '#4a4e70', ['#5a5e80', '#3a3e5a', '#8a8aa8'], 0, 400, 20, 5, 81), 4, 1) }),
    train: M({ color: 0x24242e, roughness: 0.5 }), smoke: M({ color: 0xf0f2f8, roughness: 1 }),
    trunk: M({ color: 0x8a6a4a }), leaves: M({ map: tex(brushed(128, 128, '#3a6a2a', ['#5a8a3a', '#2a4a2a', '#c8902a', '#8aa040'], 0.7, 600, 12, 5, 82)) }),
    iron: M({ color: 0x3a4a3a, roughness: 0.5, metalness: 0.3 }), lampGlass: M({ color: 0xf0e0a0, emissive: 0x806020, emissiveIntensity: 0.4 }),
    skin: M({ color: 0xd8a080 }), dark: M({ color: 0x2a2a3a }),
    cloth: [0x2a2a4a, 0xe8c050, 0xf0ece0, 0x8a3a2a, 0x3a5a8a].map((c) => M({ color: c })),
  };
}

function building(m, mat, w, h, d, x, z, ry = 0, roofH = 1.4) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
  g.add(box(w, h, d, mat, 0, h / 2, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 * 1.02, roofH, 4, 1), m.roof); roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.hypot(w, d) * 1.414, 1, d / Math.hypot(w, d) * 1.414);
  roof.position.y = h + roofH / 2; roof.castShadow = true; g.add(roof);
  g.add(box(0.5, 1.0, 0.5, m.yellow2, w * 0.3, h + roofH * 0.6, 0)); // 煙突
  return g;
}

function person(m, col, h = 1.75, skirt = false) {
  const g = new THREE.Group(); const s = h / 1.75;
  if (skirt) { const sk = new THREE.Mesh(new THREE.ConeGeometry(0.32 * s, 1.0 * s, 14), m.cloth[col]); sk.position.y = 0.5 * s; sk.castShadow = true; g.add(sk); }
  else for (const k of [-1, 1]) g.add(box(0.13 * s, 0.85 * s, 0.14 * s, m.dark, k * 0.1 * s, 0.42 * s, 0));
  g.add(cyl(0.16 * s, 0.2 * s, 0.6 * s, m.cloth[col], 0, 1.15 * s, 0, 12));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 14, 10), m.skin); head.position.y = 1.58 * s; head.castShadow = true; g.add(head);
  return g;
}

function makeTrain(m) {
  const g = new THREE.Group();
  g.add(box(2.6, 1.1, 1.2, m.train, 0, 0.75, 0));
  const boiler = cyl(0.55, 0.55, 2.2, m.train, -1.9, 0.85, 0, 16); boiler.rotation.z = Math.PI / 2; g.add(boiler);
  g.add(cyl(0.18, 0.22, 0.8, m.train, -2.6, 1.6, 0, 10));
  for (let k = 0; k < 3; k++) g.add(box(3.0, 1.2, 1.2, m.train, 3.2 + k * 3.2, 0.8, 0));
  for (let k = 0; k < 10; k++) { const w = cyl(0.3, 0.3, 0.1, m.dark, -2.4 + k * 1.3, 0.3, 0.62, 12); w.rotation.x = Math.PI / 2; g.add(w); }
  // 白い煙
  for (const [x, y, r] of [[-2.6, 2.4, 0.55], [-2.1, 2.9, 0.7], [-1.3, 3.2, 0.8], [-0.3, 3.4, 0.7], [0.6, 3.5, 0.55]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m.smoke); s.position.set(x, y, 0); s.scale.y = 0.7; g.add(s); }
  return g;
}

function makeTree(m) {
  const g = new THREE.Group(); const R = rng(83);
  g.add(cyl(0.18, 0.3, 4, m.trunk, 0, 2, 0, 10));
  for (let k = 0; k < 12; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1.1 + R() * 0.6, 14, 10), m.leaves); s.position.set((R() - 0.5) * 3, 4.2 + R() * 2.2, (R() - 0.5) * 2.5); s.castShadow = true; g.add(s); }
  return g;
}

function makeLamp(m) {
  const g = new THREE.Group();
  g.add(cyl(0.12, 0.2, 0.5, m.iron, 0, 0.25, 0, 10));
  g.add(cyl(0.06, 0.08, 3.4, m.iron, 0, 1.95, 0, 10));
  g.add(cyl(0.28, 0.12, 0.5, m.lampGlass, 0, 3.85, 0, 6));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.3, 6), m.iron); cap.position.set(0, 4.25, 0); g.add(cap);
  return g;
}

function makeLand(m) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), m.sky));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), m.ground); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(4, 40), m.road); road.rotation.set(-Math.PI / 2, 0, -1.25); road.position.set(10, 0.01, -13); road.receiveShadow = true; g.add(road);
  // 建物（黄色い家は角に建つ）
  g.add(building(m, m.yellow, 5, 6.5, 4.5, -1.6, -11, 0.25));
  g.add(building(m, m.yellow2, 5, 5.2, 4.5, -7, -12, 0.25, 1.1));
  g.add(building(m, m.pink, 5, 4.6, 4.5, -12.5, -13.2, 0.25, 1.0));
  g.add(building(m, m.pale, 6, 9, 5, 3.6, -16, 0.25, 1.2));
  for (let k = 0; k < 3; k++) g.add(building(m, k % 2 ? m.green : m.yellow2, 4, 6.5 - k * 0.6, 4, 8.5 + k * 4.2, -17.5 - k * 1.4, 0.25, 1.0));
  // ピンクの日よけ（左の店）
  const aw = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.6), m.awning); aw.position.set(-6.7, 2.6, -9.0); aw.rotation.set(-1.0, 0.25, 0); aw.castShadow = true; g.add(aw);
  // 鉄道橋（右の奥）
  const bridge = new THREE.Group(); bridge.position.set(18, 0, -24); bridge.rotation.y = -0.2;
  bridge.add(box(40, 0.8, 2.6, m.rail, 10, RAIL - 0.4, 0));
  for (let k = 0; k < 9; k++) bridge.add(box(1.2, RAIL - 0.8, 2.6, m.rail, -8 + k * 4.5, (RAIL - 0.8) / 2, 0));
  g.add(bridge);
  // 砂の山（広場の手前）
  g.add(soft(5, 0.7, 2.2, m.road, -6, 0.35, -1.5, 0.35));
  g.add(soft(3.5, 0.6, 1.8, m.road, 5.5, 0.3, -7, 0.3));
  return g;
}

export async function buildWorldYellowHouse(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const root = new THREE.Group();
  root.add(makeLand(m));
  root.add(new THREE.HemisphereLight(0xc8d8ff, 0xb89a6a, 1.4));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.6); sun.position.set(20, 25, 15); sun.target.position.set(0, 0, -10);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
  root.add(sun, sun.target);

  // 汽車は鉄道橋の上（橋の向きに合わせる）
  const trainPos = new THREE.Vector3(18, RAIL, -24).add(new THREE.Vector3(4 * Math.cos(-0.2), 0, -4 * Math.sin(-0.2)));
  const defs = [
    { name: '汽車', make: () => makeTrain(m), type: 'floor', pos: trainPos.toArray(), rot: -0.2, r: 2.5, snapR: 2.2, scatterY: 0 },
    { name: '左の木', make: () => makeTree(m), type: 'floor', pos: [-13, 0, -8.5], rot: 0, r: 1.6, snapR: 1.4 },
    { name: '街灯', make: () => makeLamp(m), type: 'floor', pos: [-7.2, 0, -1.5], rot: 0, r: 0.4, snapR: 1.0 },
    { name: '道ゆく男', make: () => { const g = person(m, 0); g.add(cyl(0.2, 0.2, 0.12, m.dark, 0, 1.73, 0, 12)); return g; }, type: 'floor', pos: [1.2, 0, -6.2], rot: -0.5, r: 0.4, snapR: 0.9 },
    { name: '右の人々', make: () => { const g = new THREE.Group(); const a = person(m, 1, 1.7, true); a.position.set(0, 0, 0); g.add(a); const b = person(m, 2, 1.75, true); b.position.set(0.8, 0, -0.3); g.add(b); const c = person(m, 3, 1.0); c.position.set(1.4, 0, 0.3); g.add(c); const d = person(m, 4, 1.6); d.position.set(3.0, 0, -0.8); g.add(d); return g; }, type: 'floor', pos: [6.5, 0, -5.5], rot: 0, r: 1.5, snapR: 1.2 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(52, 91.5 / 72, 0.1, 400);
  cam.position.set(0.5, 1.8, 9); cam.lookAt(2.2, 4.0, -12); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x2546a8);

  return {
    kind: 'place', free: true, root, cam, pieces, preview,
    bounds: { x0: -18, x1: 30, z0: -30, z1: 8 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -7, x1: 7, z0: -7, zMax: 1.5, gap: 2.0, minHome: 3 }),
    aspect: 91.5 / 72, bg: 0x2546a8, lift: 2, pivotDist: 10,
    camBox: { x0: -22, x1: 30, y0: 1.2, y1: 20, z0: -32, z1: 16 },
    freeTarget: new THREE.Vector3(0, 1.5, -6), playOffset: new THREE.Vector3(2, 7, 14), freeMaxDist: 30,
  };
}
