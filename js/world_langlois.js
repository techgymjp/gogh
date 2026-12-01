// 《アルルの跳ね橋（ラングロワ橋と洗濯する女たち）》（1888年）を現実の風景として3Dで作る（写実版）
// 動かない：雲の空・運河の水・石積みの護岸と橋台・両岸の草地と土手・遠くの畑と並木
// 動かせる（ピース）：跳ね橋（木の床・門形の柱・跳ね上げ腕・鎖・馬車）・右のポプラ・洗濯女たち・小舟・手前の葦
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, woodMaterial, plasterMaterial, blades, foliage, personFigure, noiseCanvas, colorize, normalMap } from './world_common.js';

const BANK = 0.9;      // 岸の高さ（水面は0）
const DECK = 3.0;      // 橋の床の高さ
const BZ = -18;        // 橋の中心のz
const CW = 9;          // 運河の幅（x: -CW/2〜CW/2 を少し右へ）
const CX = 2;          // 運河の中心x

/** 石積み：長方形の石をずらして積み、目地を暗く。法線マップで凹凸 */
function stoneMaterial(seed, rx = 4, ry = 1) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#6a5a48'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  const cols = ['#d8c08a', '#cfb47c', '#e2cc98', '#c4a874', '#bca070', '#d4bc90'];
  const rows = 8, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let xx = (r % 2) * -40 - R() * 30;
    while (xx < N) {
      const w = 60 + R() * 70;
      x.fillStyle = cols[(R() * cols.length) | 0];
      x.fillRect(xx + 2, r * rh + 2, w - 4, rh - 4);
      hx.fillStyle = `rgb(${200 + R() * 40},${200 + R() * 40},${200 + R() * 40})`; hx.fillRect(xx + 3, r * rh + 3, w - 6, rh - 6);
      xx += w;
    }
  }
  const n = colorize(noiseCanvas(N, seed + 1, [[8, 0.4], [32, 0.3], [128, 0.3]]), [[0, '#000000'], [1, '#ffffff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.25; x.drawImage(n, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 3, rx, ry), roughness: 0.9 });
}

function waterMaterial() {
  const n = noiseCanvas(512, 401, [[16, 0.4], [32, 0.3], [64, 0.3]]);
  const col = colorize(n, [[0, '#1e4a86'], [0.5, '#2e64a4'], [0.75, '#4a84c0'], [1, '#8ab8e0']]);
  return new THREE.MeshPhysicalMaterial({ map: tex(col, 3, 10), normalMap: normalMap(n, 1.2, 3, 10), roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
}

/** 跳ね橋：原点は橋の床の中央（運河をx方向に渡る） */
function makeBridge() {
  const g = new THREE.Group();
  const wood = woodMaterial('#e6cc84', '#b89a58', 411, 2, 1, 6, { roughness: 0.75, clearcoat: 0 });
  const darkWood = woodMaterial('#a88a58', '#6a5434', 412, 1, 1, 4, { roughness: 0.8, clearcoat: 0 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.45, metalness: 0.7 });
  const B = (w, h, d, m, x, y, z, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = rz; b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  const L = CW + 1.2, W = 3.2;
  // 床と梁
  for (let k = 0; k < 14; k++) B(L / 14 - 0.03, 0.12, W, wood, -L / 2 + (k + 0.5) * (L / 14), -0.06, 0);
  for (const z of [-W / 2 + 0.15, 0, W / 2 - 0.15]) B(L, 0.22, 0.18, darkWood, 0, -0.25, z);
  // 手すり
  for (const s of [-1, 1]) {
    B(L, 0.08, 0.08, wood, 0, 1.0, s * (W / 2 - 0.05));
    B(L, 0.06, 0.06, wood, 0, 0.55, s * (W / 2 - 0.05));
    for (let k = 0; k <= 12; k++) B(0.07, 1.0, 0.07, wood, -L / 2 + (k * L) / 12, 0.5, s * (W / 2 - 0.05));
  }
  // 2組の門形の柱、上の横木、跳ね上げ腕と鎖、筋交い
  for (const x of [-2.2, 2.2]) {
    for (const s of [-1, 1]) {
      B(0.3, 5.6, 0.3, wood, x, 2.8, s * (W / 2 + 0.2));
      const br = B(0.14, 3.6, 0.14, wood, x - Math.sign(x) * 0.9, 1.6, s * (W / 2 + 0.2)); br.rotation.z = Math.sign(x) * 0.5;
      // 長い腕（陸側へ長く、運河側へ短く）
      const arm = B(6.4, 0.24, 0.24, wood, x + Math.sign(x) * 0.4, 5.9, s * (W / 2 + 0.2), -Math.sign(x) * 0.08);
      const tip = new THREE.Vector3(x - Math.sign(x) * 2.6, 5.9 + 0.22, s * (W / 2 + 0.2));
      const foot = new THREE.Vector3(x - Math.sign(x) * 2.4, 0.3, s * (W / 2 - 0.05));
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, tip.distanceTo(foot), 6), iron);
      ch.position.copy(tip).add(foot).multiplyScalar(0.5); ch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot.clone().sub(tip).normalize()); g.add(ch);
      // 腕の陸側の端の重り
      B(0.5, 0.5, 0.5, darkWood, x + Math.sign(x) * 3.5, 5.6, s * (W / 2 + 0.2));
    }
    B(0.3, 0.3, W + 0.8, wood, x, 5.55, 0);
    B(0.24, 0.24, W + 0.8, wood, x, 4.2, 0);
    const cr1 = B(0.12, Math.hypot(W + 0.4, 1.3), 0.12, wood, x, 4.85, 0); cr1.rotation.x = Math.atan2(W + 0.4, 1.3); cr1.rotation.z = 0;
  }
  // 馬車（荷車と馬）
  const cart = new THREE.Group(); cart.position.set(0.9, 0, 0.1);
  const cm = new THREE.MeshStandardMaterial({ color: 0x5a4a34, roughness: 0.8 }), cover = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.1), cm); body.position.y = 0.9; body.castShadow = true; cart.add(body);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 16, 1, false, 0, Math.PI), cover); hood.rotation.z = Math.PI / 2; hood.rotation.y = Math.PI / 2; hood.position.y = 1.15; hood.castShadow = true; cart.add(hood);
  for (const z of [-0.6, 0.6]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), cover); w.position.set(0, 0.45, z); cart.add(w); }
  const hm = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.8 });
  const horse = new THREE.Group(); horse.position.set(-1.7, 0, 0);
  const hb = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.9, 4, 12), hm); hb.rotation.z = Math.PI / 2; hb.position.y = 1.15; horse.add(hb);
  for (const [x, z] of [[-0.4, 0.14], [0.4, 0.14], [-0.4, -0.14], [0.4, -0.14]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.95, 8), hm); l.position.set(x, 0.48, z); horse.add(l); }
  const nk = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 4, 8), hm); nk.position.set(-0.7, 1.5, 0); nk.rotation.z = 0.7; horse.add(nk);
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.2), hm); hd.position.set(-0.95, 1.72, 0); horse.add(hd);
  horse.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  cart.add(horse);
  g.add(cart);
  return g;
}

function poplars() {
  const g = new THREE.Group(); const R = rng(421);
  const bark = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.9 });
  for (const [x, z, h] of [[0, 0, 11], [1.6, 1.0, 9], [-1.4, 1.4, 9.5], [2.8, -0.6, 7.5]]) {
    const t = new THREE.Group(); t.position.set(x, 0, z);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, h * 0.6, 8), bark); tr.position.y = h * 0.3; tr.castShadow = true; t.add(tr);
    const f = foliage([[0, '#4a6a2a'], [0.5, '#7a9a3a'], [0.8, '#a8b850'], [1, '#c8c870']], 6, 1.4, h * 0.7, 0.6, 1.0, 430 + Math.round(x * 10));
    f.position.y = h * 0.3; f.scale.set(1, 1.5, 1); t.add(f);
    g.add(t);
  }
  return g;
}

function washers() {
  const g = new THREE.Group();
  const cols = [['#e8703a', '#2a4a8a'], ['#3a5aa8', '#e0d8c0'], ['#f0ecd8', '#c83a2a'], ['#c83a2a', '#3a5aa8']];
  [[0, 0, 0, 0.3], [0.8, 0.1, 0.3, 0.42], [1.6, 0.05, 0.5, 0.36], [-0.8, -0.2, 0.8, 0.25]].forEach(([x, y, z, lean], i) => {
    const p = personFigure(cols[i], 1.6, { skirt: true, bonnet: '#f4f0e6' });
    // 水辺にかがむ（上半身を前に倒す）
    p.children.forEach((c) => { if (c.position.y > 0.9) { c.position.z += Math.sin(lean) * (c.position.y - 0.9); c.position.y = 0.9 + Math.cos(lean) * (c.position.y - 0.9); c.rotation.x = lean; } });
    p.position.set(x, y, z); p.rotation.y = -1.3; g.add(p);
  });
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.3, 16), new THREE.MeshStandardMaterial({ color: 0xc8a058, roughness: 0.9 })); basket.position.set(0.4, 0.15, -0.5); basket.castShadow = true; g.add(basket);
  return g;
}

function boat() {
  const g = new THREE.Group();
  const shape = (w) => { const s = new THREE.Shape(); s.moveTo(-2.4, 0); s.quadraticCurveTo(-1.5, w, 0, w); s.quadraticCurveTo(1.7, w, 2.6, 0); s.quadraticCurveTo(1.7, -w, 0, -w); s.quadraticCurveTo(-1.5, -w, -2.4, 0); return s; };
  const hullMat = woodMaterial('#7aa6c0', '#4a7a98', 441, 1, 1, 6, { roughness: 0.6, clearcoat: 0.2 });
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.75), { depth: 0.55, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 20 }), hullMat);
  hull.rotation.x = -Math.PI / 2; hull.position.y = -0.12; hull.castShadow = true; g.add(hull);
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.79), { depth: 0.07, bevelEnabled: false, curveSegments: 20 }), new THREE.MeshStandardMaterial({ color: 0xd8502a, roughness: 0.6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.44; g.add(rim);
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(shape(0.66), 20), woodMaterial('#c8a870', '#8a6a40', 442, 1, 1, 5, { clearcoat: 0 })); inner.rotation.x = -Math.PI / 2; inner.position.y = 0.22; g.add(inner);
  for (const x of [-0.8, 0.6]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 1.35), inner.material); s.position.set(x, 0.4, 0); g.add(s); }
  return g;
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#3e7ccc'], [0.32, '#6aa4de'], [0.5, '#b4d4ee'], [1, '#cce0ee']], 451, { clouds: 0.65, cloudColor: '#f8fafc', cloudTop: 0.14, cloudH: 0.38, cloudShade: true }));
  const grassL = groundMaterial([[0, '#8a7a2a'], [0.35, '#a8962e'], [0.6, '#c4a840'], [0.85, '#8aa040'], [1, '#6a8a30']], 452, 20, 30);
  const grassR = groundMaterial([[0, '#4a7a2a'], [0.5, '#6a9a3a'], [1, '#9ab84a']], 453, 20, 30);
  const stone = stoneMaterial(454, 30, 1);
  // 水
  const water = new THREE.Mesh(new THREE.PlaneGeometry(CW, 140), waterMaterial()); water.rotation.x = -Math.PI / 2; water.position.set(CX, 0, -40); water.receiveShadow = true; g.add(water);
  // 両岸の地面
  const left = new THREE.Mesh(new THREE.PlaneGeometry(80, 140), grassL); left.rotation.x = -Math.PI / 2; left.position.set(CX - CW / 2 - 40 - 1.5, BANK, -40); left.receiveShadow = true; g.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(80, 140), grassR); right.rotation.x = -Math.PI / 2; right.position.set(CX + CW / 2 + 40, BANK, -40); right.receiveShadow = true; g.add(right);
  // 左岸は水辺へゆるい土手、右岸は石の護岸
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 140), grassL); slope.rotation.set(-Math.PI / 2, -0.47, 0); slope.position.set(CX - CW / 2 - 0.75, BANK / 2, -40); slope.receiveShadow = true; g.add(slope);
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.6, BANK + 0.3, 140), stone); wallR.position.set(CX + CW / 2 + 0.3, (BANK + 0.3) / 2 - 0.15, -40); wallR.receiveShadow = true; g.add(wallR);
  // 橋台（石積み）と、橋へ上る土手の道
  const roadMat = groundMaterial([[0, '#b89a6a'], [0.5, '#d0b480'], [1, '#e4cc98']], 455, 4, 1);
  for (const [x0, x1] of [[CX - CW / 2 - 14, CX - CW / 2 - 0.3], [CX + CW / 2 + 0.3, CX + CW / 2 + 14]]) {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    const abut = new THREE.Mesh(new THREE.BoxGeometry(w, DECK, 4), stoneMaterial(456 + Math.round(x0), w / 3, DECK / 3)); abut.position.set(cx, DECK / 2, BZ); abut.castShadow = true; abut.receiveShadow = true; g.add(abut);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.25, 4.3), stone); cap.position.set(cx, DECK + 0.12, BZ); g.add(cap);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), roadMat); road.rotation.x = -Math.PI / 2; road.position.set(cx, DECK + 0.26, BZ); g.add(road);
  }
  // 遠くの畑と並木、農家
  const far = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), groundMaterial([[0, '#7a9a40'], [0.5, '#a8b850'], [1, '#d0c060']], 457, 40, 16)); far.rotation.x = -Math.PI / 2; far.position.set(0, BANK - 0.02, -190); g.add(far);
  for (let k = 0; k < 14; k++) { const f = foliage([[0, '#3a5a2a'], [1, '#6a8a3a']], 3, 3, 3, 1.2, 1.8, 460 + k); f.position.set(-60 + k * 9, BANK, -105 - (k % 3) * 3); g.add(f); }
  const house = new THREE.Group(); house.position.set(30, BANK, -80);
  const hw = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 5), plasterMaterial([[0, '#e0c890'], [1, '#f0dcb0']], 470, 1, 1)); hw.position.y = 2; house.add(hw);
  const hr = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0xc8603a, roughness: 0.8 })); hr.rotation.y = Math.PI / 4; hr.position.y = 5.1; hr.scale.set(1, 1, 0.8); house.add(hr);
  g.add(house);
  // 左岸の草むら（動かない）
  const grass = blades(2500, [-16, CX - CW / 2 - 1.5, -30, 8], 0.5, [0x9a8a30, 0x7a8a2a, 0xb09a3a], 471, { w: 0.012 }); grass.position.y = BANK; g.add(grass);
  return g;
}

export async function buildWorldLanglois(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0xd8ecff, 0x9a8a5a, 1.1));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.8); sun.position.set(-22, 30, 14); sun.target.position.set(0, 0, -14);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 100 });
  root.add(sun, sun.target);

  const defs = [
    { name: '跳ね橋', make: () => makeBridge(), type: 'floor', pos: [CX, DECK + 0.25, BZ], rot: 0, r: 2.5, snapR: 1.6, scatterY: BANK },
    { name: '右のポプラ', make: () => poplars(), type: 'floor', pos: [CX + CW / 2 + 9, BANK, -28], rot: 0, r: 1.5, snapR: 1.4 },
    { name: '洗濯女たち', make: () => washers(), type: 'floor', pos: [CX - CW / 2 - 1.8, BANK - 0.35, -8], rot: 0, r: 1.2, snapR: 1.0, scatterY: BANK },
    { name: '小舟', make: () => boat(), type: 'floor', pos: [CX - 2.6, 0, -4.5], rot: -0.9, r: 1.3, snapR: 1.0, scatterY: BANK },
    { name: '手前の葦', make: () => blades(160, [-1.4, 1.4, -0.9, 0.9], 2.0, [0x9a9a3a, 0x6a7a2a, 0xa8984a], 472, { w: 0.02, lean: 0.35, shadow: true }), type: 'floor', pos: [CX + CW / 2 - 0.8, 0, -2], rot: 0, r: 1.2, snapR: 1.0, scatterY: BANK },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の目：左岸の手前から、橋と運河を見る
  const cam = new THREE.PerspectiveCamera(48, 65 / 54, 0.1, 500);
  cam.position.set(-5.5, 2.6, 6); cam.lookAt(CX + 0.5, 2.6, BZ); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x6aa4de);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    bounds: { x0: -16, x1: 18, z0: -34, z1: 6 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -13, x1: CX - CW / 2 - 1.6, z0: -13, zMax: 3, gap: 2.0, minHome: 4 }),
    aspect: 65 / 54, bg: 0x6aa4de, lift: 2, pivotDist: 12,
    camBox: { x0: -22, x1: 24, y0: 1.4, y1: 18, z0: -42, z1: 16 },
    freeTarget: new THREE.Vector3(-4, 1.5, -10), playOffset: new THREE.Vector3(5, 7, 15), freeMaxDist: 34,
  };
}
