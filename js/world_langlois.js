// 《アルルの跳ね橋（ラングロワ橋と洗濯する女たち）》（1888年）を現実の風景として3Dで作る
// 動かない：空・運河の水・両岸・石の橋台・遠くの畑 / 動かせる（ピース）：跳ね橋（木の部分と馬車）・小舟・洗濯女たち・ポプラ・葦
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, brushed, M, box, cyl, makePieces, finishWorld, scatterFloor } from './world_common.js';

const BANK = 0.7;      // 岸の高さ（水面は0）
const DECK = 3.2;      // 橋の床の高さ
const BZ = -16;        // 橋の中心のz

function skyTex() {
  const [c, x] = cnv(1024, 512); const R = rng(51);
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#5c9ad8'); g.addColorStop(0.5, '#8cbce6'); g.addColorStop(0.62, '#c4def0'); g.addColorStop(1, '#c4def0');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
  x.lineCap = 'round';
  for (let k = 0; k < 2600; k++) { const px = R() * 1024, py = R() * 330, a = (R() - 0.5) * 0.8; x.strokeStyle = ['#a8d0f0', '#6aa4dc', '#d8ecf8', '#4a88c8'][(R() * 4) | 0]; x.globalAlpha = 0.25; x.lineWidth = 3 + R() * 4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * 26, py + Math.sin(a) * 26); x.stroke(); }
  x.globalAlpha = 1;
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}

function materials() {
  return {
    sky: new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide }),
    water: M({ map: tex(brushed(512, 512, '#3a72b4', ['#5a92d0', '#2a5a98', '#e8f0f8', '#7ab0e0', '#1e4a88'], 0, 3200, 34, 6, 52), 4, 8), roughness: 0.25, metalness: 0.1 }),
    grass: M({ map: tex(brushed(512, 512, '#c8962e', ['#d8a840', '#6a9a3a', '#e0b050', '#4a7a2a', '#a8782a'], -1.2, 3000, 30, 7, 53), 6, 6) }),
    field: M({ map: tex(brushed(512, 256, '#7aa64a', ['#9ac060', '#5a8a3a', '#d8c060'], 0, 1600, 30, 6, 54), 8, 2) }),
    stone: M({ map: tex(brushed(256, 256, '#e2c88a', ['#f0d898', '#c8a870', '#e8b85a', '#7a8ab8', '#f4e4b0'], 0, 900, 22, 8, 55), 2, 1) }),
    wood: M({ map: tex(brushed(128, 128, '#f0d27a', ['#f8e4a0', '#d8b050', '#6a8ac8'], Math.PI / 2, 300, 20, 5, 56)), roughness: 0.6 }),
    dark: M({ color: 0x3a3a4a, roughness: 0.6 }), iron: M({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.4 }),
    hull: M({ map: tex(brushed(128, 128, '#7aa8c0', ['#9ac0d8', '#5a88a8', '#e8f0f0'], 0, 300, 24, 5, 57)), roughness: 0.6, side: THREE.DoubleSide }),
    hullRed: M({ color: 0xd8502a, roughness: 0.6 }), horse: M({ color: 0x5a3a24 }), cart: M({ color: 0x6a5a3a }),
    poplar: M({ map: tex(brushed(128, 256, '#a8a070', ['#c8b880', '#7a8a50', '#d86a40'], Math.PI / 2, 600, 30, 4, 58)), roughness: 1 }),
    reed: M({ color: 0x9a9a3a, roughness: 0.9 }), reed2: M({ color: 0x6a7a2a, roughness: 0.9 }),
    skin: M({ color: 0xe0b090 }),
    cloth: [0xe0703a, 0x3a5aa8, 0xf0ecd8, 0xc83a2a, 0xe8c040].map((c) => M({ color: c })),
  };
}

/** 洗濯する女：かがんだ姿（スカート・上半身・頭・頭巾） */
function washer(m, col, lean = 0.6) {
  const g = new THREE.Group();
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 14), m.cloth[col]); skirt.position.y = 0.37; skirt.castShadow = true; g.add(skirt);
  const torso = new THREE.Group(); torso.position.y = 0.72; torso.rotation.x = lean; g.add(torso);
  const body = cyl(0.15, 0.2, 0.55, m.cloth[(col + 2) % 5], 0, 0.27, 0, 12); torso.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), m.skin); head.position.y = 0.66; head.castShadow = true; torso.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.cloth[2]); cap.position.y = 0.7; torso.add(cap);
  for (const s of [-1, 1]) { const arm = cyl(0.05, 0.05, 0.5, m.cloth[(col + 2) % 5], s * 0.18, 0.15, 0.18, 8); arm.rotation.x = 1.0; torso.add(arm); }
  return g;
}

function makeWashers(m) {
  const g = new THREE.Group();
  [[0, 0, 0, 0, 0.2], [0.7, 0.1, 0.3, 1, 0.8], [1.3, 0.05, 0.6, 3, 0.9], [-0.6, -0.3, 0.9, 4, 0.7]].forEach(([x, y, z, c, lean]) => { const w = washer(m, c, lean); w.position.set(x, y, z); w.rotation.y = -1.2; g.add(w); });
  // 洗濯物の籠
  g.add(cyl(0.3, 0.25, 0.3, M({ color: 0xc8a050 }), 0.3, 0.15, -0.4, 14));
  return g;
}

function makeBoat(m) {
  const g = new THREE.Group();
  const shape = (w, d) => { const s = new THREE.Shape(); s.moveTo(-2.4, 0); s.quadraticCurveTo(-1.6, w, 0, w); s.quadraticCurveTo(1.8, w, 2.6, 0); s.quadraticCurveTo(1.8, -w, 0, -w); s.quadraticCurveTo(-1.6, -w, -2.4, 0); return s; };
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.75), { depth: 0.55, bevelEnabled: false, curveSegments: 16 }), m.hull);
  hull.rotation.x = -Math.PI / 2; hull.castShadow = true; g.add(hull);
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.78), { depth: 0.06, bevelEnabled: false, curveSegments: 16 }), m.hullRed);
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.52; g.add(rim);
  const inside = new THREE.Mesh(new THREE.ShapeGeometry(shape(0.68), 16), M({ color: 0xd8e0d0 })); inside.rotation.x = -Math.PI / 2; inside.position.y = 0.3; g.add(inside);
  g.add(box(0.1, 0.08, 1.3, m.wood, 0.4, 0.45, 0));
  return g;
}

/** 跳ね橋：木の床・2組の門形の柱と長い腕・鎖、そして馬車 */
function makeBridge(m) {
  const g = new THREE.Group(); // 原点は橋の床の中央
  const L = 9.5, W = 3.0;
  g.add(box(L, 0.3, W, m.wood, 0, -0.15, 0));
  for (const s of [-1, 1]) for (let k = 0; k <= 10; k++) g.add(box(0.05, 0.9, 0.05, m.wood, -L / 2 + (k * L) / 10, 0.45, s * (W / 2 - 0.05))); // 手すり
  for (const s of [-1, 1]) g.add(box(L, 0.06, 0.06, m.wood, 0, 0.9, s * (W / 2 - 0.05)));
  for (const x of [-2.4, 2.4]) {
    for (const s of [-1, 1]) g.add(box(0.28, 5.4, 0.28, m.wood, x, 2.7, s * (W / 2 + 0.1)));
    g.add(box(0.3, 0.3, W + 0.6, m.wood, x, 5.25, 0));
    g.add(box(0.3, 0.3, W + 0.6, m.wood, x, 3.9, 0));
    for (const s of [-1, 1]) {
      const arm = box(5.6, 0.22, 0.22, m.wood, x + Math.sign(x) * 0.6, 5.55, s * (W / 2 + 0.1)); g.add(arm);
      const end = x + Math.sign(x) * 3.4 - Math.sign(x) * 0.2 * 0;
      // 鎖
      const ch = cyl(0.025, 0.025, 5.5, m.iron, end - Math.sign(x) * 1.2, 2.75, s * (W / 2 + 0.1), 6); ch.rotation.z = Math.sign(x) * 0.25; g.add(ch);
      // 斜めの支え
      const br = box(0.12, 4.4, 0.12, m.wood, x - Math.sign(x) * 1.0, 2.0, s * (W / 2 + 0.1)); br.rotation.z = Math.sign(x) * 0.45; g.add(br);
    }
  }
  // 馬車
  const cart = new THREE.Group(); cart.position.set(0.8, 0, 0);
  cart.add(box(1.2, 0.8, 1.0, m.cart, 0, 1.05, 0));
  cart.add(box(1.3, 0.08, 1.1, m.dark, 0, 1.5, 0));
  for (const [x, z] of [[-0.35, 0.55], [0.35, 0.55], [-0.35, -0.55], [0.35, -0.55]]) { const w = cyl(0.35, 0.35, 0.06, m.dark, x, 0.35, z, 16); w.rotation.x = Math.PI / 2; cart.add(w); }
  const horse = new THREE.Group(); horse.position.set(-1.4, 0, 0);
  horse.add(box(1.1, 0.5, 0.4, m.horse, 0, 1.05, 0));
  for (const [x, z] of [[-0.4, 0.13], [0.4, 0.13], [-0.4, -0.13], [0.4, -0.13]]) horse.add(box(0.1, 0.8, 0.1, m.horse, x, 0.4, z));
  const neck = box(0.25, 0.6, 0.25, m.horse, -0.6, 1.4, 0); neck.rotation.z = 0.6; horse.add(neck);
  horse.add(box(0.45, 0.22, 0.22, m.horse, -0.85, 1.6, 0));
  cart.add(horse);
  g.add(cart);
  return g;
}

function makePoplars(m) {
  const g = new THREE.Group(); const R = rng(61);
  for (const [x, z, h] of [[0, 0, 10], [1.4, 0.8, 8.5], [-1.3, 1.2, 9], [2.6, -0.4, 7]]) {
    const t = new THREE.Group(); t.position.set(x, 0, z);
    t.add(cyl(0.12, 0.2, h, m.poplar, 0, h / 2, 0, 8));
    for (let k = 0; k < 18; k++) { const y = h * (0.25 + 0.72 * (k / 18)), a = R() * 6.28, L = (1 - k / 18) * 1.6 + 0.3; const b = cyl(0.03, 0.05, L, m.poplar, Math.cos(a) * L * 0.4, y + L * 0.3, Math.sin(a) * L * 0.4, 5); b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); t.add(b); }
    g.add(t);
  }
  return g;
}

function makeReeds(m) {
  const g = new THREE.Group(); const R = rng(62);
  for (let k = 0; k < 70; k++) {
    const x = (R() - 0.5) * 3.2, z = (R() - 0.5) * 2.0, h = 1.2 + R() * 1.6;
    const r = cyl(0.012, 0.02, h, R() < 0.5 ? m.reed : m.reed2, x, h / 2, z, 5);
    r.rotation.set((R() - 0.5) * 0.35, 0, (R() - 0.5) * 0.35); g.add(r);
  }
  return g;
}

function makeLand(m) {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), m.sky); g.add(sky);
  // 水（運河）
  const water = new THREE.Mesh(new THREE.PlaneGeometry(10, 90), m.water); water.rotation.x = -Math.PI / 2; water.position.set(2, 0, -30); water.receiveShadow = true; g.add(water);
  // 左岸（手前は斜面で水辺へ下りる）
  const left = new THREE.Mesh(new THREE.PlaneGeometry(60, 90), m.grass); left.rotation.x = -Math.PI / 2; left.position.set(-33, BANK, -30); left.receiveShadow = true; g.add(left);
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 90), m.grass); slope.rotation.set(-Math.PI / 2, -0.42, 0); slope.position.set(-3.75, BANK / 2, -30); slope.receiveShadow = true; g.add(slope);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(60, 90), m.field); right.rotation.x = -Math.PI / 2; right.position.set(37.5, BANK, -30); right.receiveShadow = true; g.add(right);
  g.add(box(0.5, BANK, 90, m.stone, 7.25, BANK / 2, -30));
  // 遠くの畑
  const far = new THREE.Mesh(new THREE.PlaneGeometry(200, 80), m.field); far.rotation.x = -Math.PI / 2; far.position.set(0, BANK - 0.01, -110); g.add(far);
  // 石の橋台（両岸）と、橋へ上がる土手
  for (const [x0, x1] of [[-14, -2.75], [6.75, 18]]) {
    const w = x1 - x0;
    g.add(box(w, DECK, 3.6, m.stone, (x0 + x1) / 2, DECK / 2, BZ));
    g.add(box(w, 0.25, 3.8, m.stone, (x0 + x1) / 2, DECK + 0.12, BZ));
  }
  return g;
}

export async function buildWorldLanglois(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const root = new THREE.Group();
  root.add(makeLand(m));
  root.add(new THREE.HemisphereLight(0xd8ecff, 0x9a8a5a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4d8, 2.6); sun.position.set(-20, 30, 10); sun.target.position.set(0, 0, -12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 90 });
  root.add(sun, sun.target);

  const defs = [
    { name: '跳ね橋', make: () => makeBridge(m), type: 'floor', pos: [2, DECK, BZ], rot: 0, r: 2.5, snapR: 1.6, scatterY: BANK },
    { name: '右のポプラ', make: () => makePoplars(m), type: 'floor', pos: [13, BANK, -26], rot: 0, r: 1.5, snapR: 1.4 },
    { name: '洗濯女たち', make: () => makeWashers(m), type: 'floor', pos: [-4.6, BANK, -7], rot: 0, r: 1.2, snapR: 1.0 },
    { name: '小舟', make: () => makeBoat(m), type: 'floor', pos: [-1.2, 0, -3.5], rot: -0.9, r: 1.3, snapR: 1.0, scatterY: BANK },
    { name: '手前の葦', make: () => makeReeds(m), type: 'floor', pos: [4.8, 0, -1.5], rot: 0, r: 1.2, snapR: 1.0, scatterY: BANK },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：左岸の手前から、橋と運河を見る
  const cam = new THREE.PerspectiveCamera(50, 65 / 54, 0.1, 400);
  cam.position.set(-6.5, 2.6, 5); cam.lookAt(2.5, 2.2, -16); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x8cbce6);

  return {
    kind: 'place', free: true, root, cam, pieces, preview,
    bounds: { x0: -14, x1: 16, z0: -30, z1: 4 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -12, x1: -3.6, z0: -12.5, zMax: 2, gap: 2.0, minHome: 4 }),
    aspect: 65 / 54, bg: 0x8cbce6, lift: 2, pivotDist: 10,
    camBox: { x0: -20, x1: 22, y0: 1.2, y1: 18, z0: -40, z1: 14 },
    freeTarget: new THREE.Vector3(-3, 1.5, -10), playOffset: new THREE.Vector3(4, 7, 15), freeMaxDist: 30,
  };
}
