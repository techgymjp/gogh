// 《糸杉のある麦畑》（1889年、メトロポリタン美術館）を現実の風景として3Dで作る
// 動かない：雲の流れる空・青紫の山並み・麦畑・草地 / 動かせる（ピース）：糸杉2本・オリーブの茂み・中景の木・右の茂み・ひなげし
import * as THREE from 'three';
import { rng } from './painter.js';
import { makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, blades, foliage, noiseCanvas, colorize, tex } from './world_common.js';

/** 糸杉：炎のように細長い、濃い緑の葉の塊を積み上げる */
function cypress(h, w, seed) {
  const R = rng(seed);
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.06, w * 0.1, h * 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 0.9 }));
  trunk.position.y = h * 0.15; g.add(trunk);
  const n = Math.round(h * 2.2);
  for (let k = 0; k < n; k++) {
    const t = k / n, y = h * (0.08 + t * 0.9);
    const r = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)), 0.8) * (1 - t * 0.55) * (0.8 + R() * 0.35);
    const f = foliage([[0, '#1a3a22'], [0.5, '#2e5430'], [0.8, '#44703a'], [1, '#6a8e48']], 3, r * 1.2, r * 0.4, r * 0.55, r * 0.9, seed * 10 + k);
    f.position.set((R() - 0.5) * r * 0.4, y, (R() - 0.5) * r * 0.4);
    g.add(f);
  }
  return g;
}
function tree(stops, h, w, seed) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.06, w * 0.1, h * 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x5a4a38, roughness: 0.9 }));
  trunk.position.y = h * 0.25; trunk.castShadow = true; g.add(trunk);
  const f = foliage(stops, 7, w, h * 0.55, w * 0.3, w * 0.5, seed); f.position.y = h * 0.4; g.add(f);
  return g;
}
function olive(seed) {
  const g = new THREE.Group(); const R = rng(seed);
  for (let k = 0; k < 4; k++) { const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.4, 7), new THREE.MeshStandardMaterial({ color: 0x4a3e34, roughness: 0.9 })); tr.position.set((R() - 0.5) * 2.4, 0.6, (R() - 0.5) * 1.2); tr.rotation.z = (R() - 0.5) * 0.6; tr.castShadow = true; g.add(tr); }
  const f = foliage([[0, '#4a6a48'], [0.5, '#7a9a6a'], [0.8, '#a8c098'], [1, '#c8d8b8']], 12, 4.2, 2.0, 0.7, 1.2, seed); f.position.y = 0.6; g.add(f);
  return g;
}
function poppies(seed) {
  // ひなげしの群れ：麦の穂より少し高く咲く、赤い4枚の花びら（椀形）・黒い芯・緑の実・うなだれたつぼみ・ぎざぎざの葉
  const g = new THREE.Group();
  g.add(blades(90, [-1.4, 1.4, -0.8, 0.8], 0.45, [0x4a7a2a, 0x5a8a30, 0x3e6a24], seed, { w: 0.02, lean: 0.5 }));
  const R = rng(seed + 1);
  const red = new THREE.MeshStandardMaterial({ color: 0xe02a18, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x400800, emissiveIntensity: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141010, roughness: 0.8 });
  const pod = new THREE.MeshStandardMaterial({ color: 0x6a8a3a, roughness: 0.6 });
  const stem = new THREE.MeshStandardMaterial({ color: 0x5a8a30, roughness: 0.8 });
  const petalGeo = new THREE.SphereGeometry(0.13, 10, 6, -Math.PI / 4 + 0.05, Math.PI / 2 - 0.1, Math.PI * 0.42, Math.PI * 0.5);
  for (let k = 0; k < 22; k++) {
    const x = (R() - 0.5) * 2.6, z = (R() - 0.5) * 1.5, h = 0.85 + R() * 0.45;
    const bend = (R() - 0.5) * 0.12;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, h, 5), stem); s.position.set(x + bend / 2, h / 2, z); s.rotation.z = -bend / h; s.castShadow = true; g.add(s);
    const top = new THREE.Vector3(x + bend, h, z);
    if (k % 5 === 4) { // うなだれたつぼみ
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pod); bud.scale.set(0.8, 1.3, 0.8); bud.position.copy(top).add(new THREE.Vector3(0.04, -0.05, 0)); bud.rotation.z = 1.2; g.add(bud);
      continue;
    }
    const fl = new THREE.Group(); fl.position.copy(top); fl.rotation.set((R() - 0.5) * 0.6, R() * 6.28, (R() - 0.5) * 0.6); g.add(fl);
    const sc = 0.85 + R() * 0.4;
    for (let i = 0; i < 4; i++) { const pt = new THREE.Mesh(petalGeo, red); pt.rotation.y = i * Math.PI / 2 + (R() - 0.5) * 0.2; pt.scale.set(sc, sc * (0.8 + R() * 0.3), sc); pt.position.y = 0.11 * sc; pt.castShadow = true; fl.add(pt); }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.035 * sc, 10, 6), dark); c.scale.y = 0.5; c.position.y = 0.035 * sc; fl.add(c);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * sc, 0.022 * sc, 0.035 * sc, 8), pod); sp.position.y = 0.05 * sc; fl.add(sp);
  }
  return g;
}

/** 畑の奥の茂み（4つずつのかたまり） */
function hedge(part) {
  const g = new THREE.Group();
  for (let k = part * 4; k < part * 4 + 4; k++) { const b = foliage([[0, '#2e5a2a'], [0.5, '#4e7e3a'], [1, '#7aa050']], 4, 3, 1.2, 0.8, 1.4, 190 + k); b.position.set(-42 + k * 5.6 + Math.sin(k) * 1.5, 0, -30 - (k % 3)); g.add(b); }
  return g;
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#4a82c8'], [0.3, '#78aade'], [0.5, '#b8d4ea'], [1, '#d8e4e8']], 151, { clouds: 0.75, cloudColor: '#f6f8fa', cloudTop: 0.12, cloudH: 0.4, cloudShade: true }));
  // 麦畑と草地
  const field = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMaterial([[0, '#b8962e'], [0.4, '#d8b440'], [0.7, '#e6c656'], [1, '#f0d878']], 152, 30, 30));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; g.add(field);
  // 畑の奥の茂みの列
  // 手前の麦（たくさんの穂）
  g.add(blades(3500, [-14, 14, -10, 6], 0.9, [0xe0b440, 0xd0a030, 0xc89a38, 0xe8c860], 154, { w: 0.012, lean: 0.4 }));
  // 青紫の山並み
  const mt = new THREE.PlaneGeometry(260, 40, 120, 20); const p = mt.attributes.position; const R = rng(155);
  const ridge = (x) => 9 + Math.sin(x * 0.05) * 4 + Math.sin(x * 0.13 + 1) * 2.5 + Math.sin(x * 0.31) * 0.8;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), v = (p.getY(i) + 20) / 40; p.setY(i, Math.max(0, v * ridge(x) + (R() - 0.5) * 0.3)); p.setZ(i, -v * 12); }
  mt.computeVertexNormals();
  const mtn = new THREE.Mesh(mt, new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(256, 156), [[0, '#7a86be'], [0.5, '#98a4d0'], [1, '#c0c8e4']]), 6, 1), roughness: 1, fog: true }));
  mtn.position.set(0, 0, -62); g.add(mtn);
  // 遠くの木立（動かない）
  return g;
}

export async function buildWorldCypresses(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0xd8e8ff, 0x9a8a4a, 1.1));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.8); sun.position.set(-25, 30, 20); sun.target.position.set(0, 0, -12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  root.add(sun, sun.target);

  const defs = [
    { name: '大きな糸杉', make: () => cypress(14, 2.2, 171), type: 'floor', pos: [7.5, 0, -20], rot: 0, r: 1.8, snapR: 1.6 },
    { name: '小さな糸杉', make: () => cypress(8.5, 1.5, 172), type: 'floor', pos: [4.2, 0, -18], rot: 0, r: 1.3, snapR: 1.3 },
    { name: 'オリーブの茂み', make: () => olive(173), type: 'floor', pos: [-7, 0, -15], rot: 0, r: 2.2, snapR: 1.6 },
    { name: '中景の木', make: () => tree([[0, '#2a5a2a'], [0.6, '#4a7a3a'], [1, '#6a9a4a']], 5, 3.2, 174), type: 'floor', pos: [-0.5, 0, -26], rot: 0, r: 1.6, snapR: 1.8 },
    { name: '右の茂み', make: () => { const g = foliage([[0, '#2a5a2a'], [0.5, '#4a8a3a'], [1, '#7aaa4a']], 8, 3.2, 1.6, 0.6, 1.0, 175); return g; }, type: 'floor', pos: [11.5, 0, -16], rot: 0, r: 1.6, snapR: 1.4 },
    ...[[-20, -38], [-12, -40], [16, -40], [26, -36]].map(([x, z], i) => ({ name: `遠くの木（${i + 1}）`, make: () => tree([[0, '#2a4a2a'], [1, '#5a7a3a']], 4, 3, 160 + x), type: 'floor', pos: [x, 0, z], rot: 0, r: 1.6, snapR: 1.8 })),
    ...[0, 1, 2, 3].map((i) => ({ name: `奥の茂み（${i + 1}）`, make: () => hedge(i), type: 'floor', pos: [0, 0, 0], rot: 0, r: 3, snapR: 1.8, recenter: true })),
    { name: '手前のひなげし', make: () => poppies(176), type: 'floor', pos: [3.5, 0, 4], rot: 0, r: 1.5, snapR: 1.3 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(50, 93.4 / 73, 0.1, 500);
  cam.position.set(0, 1.7, 10); cam.lookAt(1, 4.5, -20); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x8ab8e4);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    bounds: { x0: -18, x1: 18, z0: -32, z1: 8 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -16, x1: 16, z0: -12, zMax: 4, gap: 2.0, minHome: 4 }),
    aspect: 93.4 / 73, bg: 0x8ab8e4, lift: 2, pivotDist: 12,
    camBox: { x0: -26, x1: 26, y0: 1.2, y1: 24, z0: -40, z1: 20 },
    freeTarget: new THREE.Vector3(0, 1.5, -8), playOffset: new THREE.Vector3(2, 8, 16), freeMaxDist: 40,
  };
}
