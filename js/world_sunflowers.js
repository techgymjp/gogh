// 《ひまわり》（1888年）を現実の静物として3Dで作る
// 動かない：黄色い壁・黄土色のテーブル・床 / 動かせる（ピース）：花瓶と、4つのひまわりの束
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, brushed, M, box, makePieces, finishWorld, scatterFloor } from './world_common.js';

const TABLE_Y = 0.78;                 // テーブルの天板の高さ
const VASE = new THREE.Vector3(0, TABLE_Y, -0.08);
const MOUTH = 0.3;                    // 花瓶の口の高さ（天板から）

function materials() {
  return {
    wall: M({ map: tex(brushed(512, 512, '#eecb4a', ['#f6dc6a', '#e2b83a', '#f0d258', '#d8b040'], Math.PI / 2, 2400, 30, 9, 31), 2, 1.4) }),
    table: M({ map: tex(brushed(512, 256, '#d79c2c', ['#e8b040', '#c08420', '#e0a838'], 0.02, 1600, 40, 8, 32), 2, 1) }),
    floor: M({ color: 0x6a4a2a, roughness: 0.9 }),
    vaseTop: M({ map: tex(brushed(256, 128, '#ecc24c', ['#f6d870', '#d8a838'], 0, 500, 20, 6, 33)), roughness: 0.4 }),
    vaseLow: M({ map: tex(brushed(256, 128, '#cf8e2a', ['#e0a040', '#b07420'], Math.PI / 2, 500, 20, 6, 34)), roughness: 0.4 }),
    blue: M({ color: 0x3a62a8, roughness: 0.4 }),
    petal: M({ map: tex(brushed(64, 128, '#f2bc2a', ['#f8d050', '#e09a18', '#f6c838'], Math.PI / 2, 120, 30, 5, 35)), roughness: 0.8, side: THREE.DoubleSide }),
    petalDry: M({ map: tex(brushed(64, 128, '#d8a028', ['#c08020', '#e8b040', '#a86a18'], Math.PI / 2, 120, 30, 5, 36)), roughness: 0.9, side: THREE.DoubleSide }),
    seeds: M({ map: tex(brushed(128, 128, '#8a5a1e', ['#5a3412', '#a86a20', '#6a8a20', '#3a2a10'], 0, 600, 8, 4, 37)), roughness: 1 }),
    stem: M({ color: 0x5a7a2a, roughness: 0.8 }),
    leaf: M({ color: 0x6a8a30, roughness: 0.8, side: THREE.DoubleSide }),
  };
}

/** ひまわりの花：pos は花瓶の口からの位置、face は花が向く方向 */
function flowerHead(m, r, wilt, R) {
  const g = new THREE.Group();
  const n = wilt ? 11 : 20;
  const petalGeo = new THREE.SphereGeometry(1, 10, 6);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R() * 0.2;
    const len = r * (wilt ? 0.8 + R() * 0.6 : 0.95 + R() * 0.25);
    const p = new THREE.Mesh(petalGeo, wilt ? m.petalDry : m.petal);
    p.scale.set(len * 0.2, len * 0.5, 0.012);
    const droop = wilt ? 0.9 + R() * 0.5 : 0.15 + R() * 0.2;
    p.position.set(Math.cos(a) * (r * 0.45 + len * 0.4), Math.sin(a) * (r * 0.45 + len * 0.4), -Math.sin(droop) * len * 0.3);
    p.rotation.z = a - Math.PI / 2;
    p.rotation.x = droop * (Math.sin(a) > 0 ? -0.3 : 0.6);
    p.castShadow = true;
    g.add(p);
  }
  const disc = new THREE.Mesh(new THREE.SphereGeometry(r * (wilt ? 0.6 : 0.5), 20, 12), m.seeds);
  disc.scale.z = 0.35; disc.castShadow = true;
  g.add(disc);
  return g;
}

/** 束：heads = [[x, y, z, r, yaw, pitch, wilt], ...]（花瓶の口が原点）。origin は花瓶の口 */
function bunch(m, heads, seed) {
  const g = new THREE.Group(); const R = rng(seed);
  for (const [x, y, z, r, yaw, pitch, wilt] of heads) {
    const end = new THREE.Vector3(x, y, z);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.12, 0), new THREE.Vector3(x * 0.25, y * 0.45, z * 0.3), new THREE.Vector3(x * 0.8, y * 0.85 - 0.02, z * 0.8), end.clone().add(new THREE.Vector3(0, -r * 0.3, -0.02))]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.009, 6), m.stem); stem.castShadow = true; g.add(stem);
    // 葉
    if (R() < 0.6) {
      const t = 0.4 + R() * 0.3, p = curve.getPoint(t);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), m.leaf);
      leaf.scale.set(0.06, 0.025, 0.004); leaf.position.copy(p); leaf.rotation.set(R() * 0.8, R() * 3, (R() - 0.5) * 1.5); g.add(leaf);
    }
    const h = flowerHead(m, r, wilt, R);
    h.position.copy(end); h.rotation.set(-pitch, yaw, 0); g.add(h);
  }
  return g;
}

function makeVase(m) {
  const g = new THREE.Group();
  const low = [[0, 0], [0.085, 0], [0.11, 0.04], [0.12, 0.1], [0.115, 0.15], [0.11, 0.16]];
  const top = [[0.11, 0.16], [0.125, 0.2], [0.13, 0.25], [0.11, 0.29], [0.1, 0.3], [0.085, 0.3]];
  const lathe = (pts, mat) => { const x = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 32), mat); x.castShadow = true; x.receiveShadow = true; return x; };
  g.add(lathe(low, m.vaseLow), lathe(top, m.vaseTop));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.111, 0.005, 6, 40), m.blue); band.rotation.x = Math.PI / 2; band.position.y = 0.16; g.add(band);
  // 署名「Vincent」
  const [c, x] = cnv(256, 64); x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 256, 64);
  x.font = 'italic 40px Georgia, serif'; x.fillStyle = '#3a62a8'; x.fillText('Vincent', 40, 46);
  const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.1215, 0.1215, 0.05, 32, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ map: tex(c), transparent: true, roughness: 0.4 }));
  sign.position.y = 0.205; g.add(sign);
  return g;
}

function makeRoom(m) {
  const g = new THREE.Group();
  const plane = (w, h, mat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); p.receiveShadow = true; return p; };
  const back = plane(2.8, 2.6, m.wall); back.position.set(0, 1.3, -0.55); g.add(back);
  for (const s of [-1, 1]) { const w = plane(3.2, 2.6, m.wall); w.position.set(s * 1.4, 1.3, 1.05); w.rotation.y = -s * Math.PI / 2; g.add(w); }
  const fl = plane(2.8, 3.2, m.floor); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, 1.05); g.add(fl);
  g.add(box(2.8, 0.05, 0.95, m.table, 0, TABLE_Y - 0.025, -0.08));   // 天板
  g.add(box(2.8, TABLE_Y - 0.05, 0.03, m.table, 0, (TABLE_Y - 0.05) / 2, 0.38)); // 前板
  return g;
}

export async function buildWorldSunflowers(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const root = new THREE.Group();
  root.add(makeRoom(m));
  root.add(new THREE.HemisphereLight(0xfff4d8, 0x8a6a3a, 1.4));
  const key = new THREE.DirectionalLight(0xfff0d0, 2.0); key.position.set(-1.2, 2.6, 2.0); key.target.position.copy(VASE);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 6 });
  root.add(key, key.target);

  const mouth = VASE.clone().add(new THREE.Vector3(0, MOUTH, 0));
  const B = (name, heads, seed, extra = {}) => ({ name, make: () => bunch(m, heads, seed), type: 'air', pos: mouth.toArray(), rot: 0, r: 0.12, snapR: 0.14,
    // 重力：花瓶がないと立たない。ばらけると天板に横倒し、摘むと起こして持つ
    needs: ['花瓶'], lie: Math.PI / 2, lieY: TABLE_Y, holdY: TABLE_Y + 0.2, ...extra });
  const defs = [
    { name: '花瓶', make: () => makeVase(m), type: 'floor', pos: VASE.toArray(), rot: 0, r: 0.13, snapR: 0.14 },
    B('上のひまわり', [[0.02, 0.56, -0.06, 0.085, 0.1, 0.25, false], [0.16, 0.48, -0.08, 0.075, -0.4, 0.2, false], [-0.12, 0.46, -0.1, 0.07, 0.4, 0.3, false]], 41),
    B('左のひまわり', [[-0.3, 0.26, -0.02, 0.075, 0.6, 0.1, true], [-0.34, 0.06, 0.0, 0.07, 0.7, -0.4, false], [-0.2, 0.15, 0.04, 0.055, 0.3, 0.0, false]], 42),
    B('右のひまわり', [[0.3, 0.3, -0.04, 0.072, -0.6, 0.2, false], [0.34, 0.1, 0.0, 0.07, -0.7, -0.3, true], [0.2, 0.2, 0.05, 0.05, -0.3, 0.1, false]], 43),
    B('中央のひまわり', [[0.0, 0.22, 0.08, 0.08, 0, 0.1, false], [-0.08, 0.08, 0.11, 0.06, 0.3, -0.5, true], [0.1, 0.04, 0.1, 0.06, -0.3, -0.6, true]], 44),
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：テーブルの少し手前、花瓶とほぼ同じ高さから
  const cam = new THREE.PerspectiveCamera(36, 73 / 92.1, 0.05, 30);
  cam.position.set(0, 1.2, 1.95); cam.lookAt(0, 1.2, -0.1); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x2a200e);

  return {
    kind: 'place', free: true, root, cam, pieces, preview,
    bounds: { x0: -1.25, x1: 1.25, z0: -0.5, z1: 0.32 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -0.85, x1: 0.85, z0: -0.45, zMax: 0.3, gap: 0.3, minHome: 0.4 }),
    aspect: 73 / 92.1, bg: 0x2a200e, lift: 0.25, pivotDist: 1.5,
    camBox: { x0: -1.3, x1: 1.3, y0: 0.9, y1: 3.2, z0: 0.45, z1: 4.6 }, freeMaxDist: 5.5,
    freeTarget: new THREE.Vector3(0, TABLE_Y + 0.2, -0.05), playOffset: new THREE.Vector3(0.15, 0.75, 1.75),
  };
}
