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
const CX = 2;
const LEAF_A = 0;         // 絵では跳ね橋は完全にかかっている（床は水平）
const HALF = (CW + 0.8) / 2;          // 運河の中心x

/** 岸の高さ：運河の両岸はなだらかな土手。橋のそばだけ石の護岸で、その後ろは平ら。左岸の水際には洗濯場の平らな段 */
function bankH(x, z) {
  const d = Math.abs(x - CX) - CW / 2;
  const n = Math.sin(z * 0.37 + x * 0.21) * 0.06 + Math.sin(z * 1.31 + x * 0.9) * 0.03 + Math.sin(x * 0.11 - z * 0.07) * 0.25 * Math.min(1, Math.max(0, (d - 4) / 10));
  const t = Math.min(1, Math.max(0, (d + 0.6) / 3.0)), sm = t * t * (3 - 2 * t);
  let h = -0.7 + (BANK + 0.7) * sm + n * sm;
  const nb = 1 - Math.min(1, Math.max(0, (Math.abs(z - BZ) - 7) / 2));
  if (d > 0.3) h += (BANK - h) * nb;
  if (x < CX && d > 0.7 && d < 2.0 && z > -13 && z < -3) h = 0.22;
  return h;
}
const WASH_Z = -8;

function tileMaterial(seed, rx = 2, ry = 2) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#b85a34', '#c46a3e', '#a8542e', '#cc7a48', '#9a5a3a', '#b0704a'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * 32;
    x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px, py, 25, 32);
    if (R() < 0.3) { x.fillStyle = 'rgba(90,90,60,0.35)'; x.fillRect(px, py + 10, 25, 22); } // 苔・汚れ
    const g = hx.createLinearGradient(0, py, 0, py + 32); g.addColorStop(0, '#202020'); g.addColorStop(1, '#f0f0f0');
    hx.fillStyle = g; hx.fillRect(px, py, 25, 32);
    x.fillStyle = 'rgba(50,20,10,0.4)'; x.fillRect(px, py, 1.5, 32); x.fillRect(px, py + 30, 25, 2);
  }
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 2.5, rx, ry), roughness: 0.85 });
}

/** 石積み：長方形の石をずらして積み、目地を暗く。法線マップで凹凸 */
function stoneMaterial(seed, rx = 4, ry = 1) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#5a5446'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  const cols = ['#cfc6ac', '#c2b89c', '#d8d0b6', '#b4aa90', '#bcb096', '#cac0a4', '#a89e86']; // 灰色がかった石灰岩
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
  const col = colorize(n, [[0, '#1a4060'], [0.5, '#24587a'], [0.75, '#30708e'], [1, '#4a8aa4']]);
  const fine = noiseCanvas(512, 402, [[32, 0.3], [64, 0.35], [128, 0.35]]);
  return new THREE.MeshPhysicalMaterial({ map: tex(col, 3, 10), normalMap: normalMap(fine, 2.2, 4, 14), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.04, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.2 });
}

/** 鉄の鎖：小さな輪を交互に90°ひねってつなぐ */
function chain(parent, a, b, mat) {
  const len = a.distanceTo(b), n = Math.max(2, Math.round(len / 0.085));
  const geo = new THREE.TorusGeometry(0.04, 0.011, 5, 10); geo.scale(1, 1.6, 1);
  const im = new THREE.InstancedMesh(geo, mat, n);
  const q0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  const qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) { p.copy(a).lerp(b, (i + 0.5) / n); const q = q0.clone(); if (i % 2) q.multiply(qt); m.compose(p, q, one); im.setMatrixAt(i, m); }
  im.castShadow = true; parent.add(im); return im;
}

/**
 * 跳ね橋（ラングロワ橋）：絵では橋は完全に下りて（かかって）いる。
 * 両岸に門形の柱が立ち、その上に水平な二本の腕。腕は運河の中央へ張り出すが、左右の腕の先は中央で離れている。
 * 腕の先から鎖が真下の床の先へ下り、陸側の端からも鎖が橋台へ下りる。
 * 原点は橋の床の中央（運河をx方向に渡る）。kind：'leaf'＝床、'gantry'＝門柱と腕
 */
function makeBridge(side, kind) {
  const g = new THREE.Group();
  const wood = woodMaterial('#a8987c', '#6e604c', 411, 2, 1, 6, { roughness: 0.85, clearcoat: 0 }); // 風雨にさらされた木
  const darkWood = woodMaterial('#6a5a48', '#3e342a', 412, 1, 1, 4, { roughness: 0.9, clearcoat: 0 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.5, metalness: 0.7 });
  const L = CW + 0.8, W = 3.2, half = L / 2;
  const s = side, hx = s * half, dir = -s; // hx：蝶番（岸の縁）、dir：蝶番から中央への向き
  const box = (parent, w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; parent.add(b); return b; };
  const rodTo = (parent, a, b2, r, m, sq = false) => { const c = new THREE.Mesh(sq ? new THREE.BoxGeometry(r * 2, a.distanceTo(b2), r * 2) : new THREE.CylinderGeometry(r, r, a.distanceTo(b2), 6), m); c.position.copy(a).add(b2).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b2.clone().sub(a).normalize()); c.castShadow = true; parent.add(c); return c; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const PH = 5.6;   // 腕の高さ（床から）
  const GAP = 0.5;  // 中央で離れている腕の先（中心からの距離）
  const len = half - 0.04; // 床の長さ（中央でわずかにすき間）
  if (kind === 'leaf') {
    const leaf = new THREE.Group(); leaf.position.set(hx, 0, 0); g.add(leaf);
    const X = (t) => dir * t; // 蝶番からの距離→x
    for (let k = 0; k < 12; k++) box(leaf, len / 12 - 0.025, 0.1, W, wood, X((k + 0.5) * (len / 12)), -0.05, 0);
    for (const z of [-W / 2 + 0.15, -W / 6, W / 6, W / 2 - 0.15]) box(leaf, len, 0.26, 0.18, darkWood, X(len / 2), -0.23, z);
    for (let k = 0; k < 5; k++) box(leaf, 0.18, 0.2, W + 0.1, darkWood, X((k + 0.5) * (len / 5)), -0.46, 0);
    for (const sz of [-1, 1]) {
      const z = sz * (W / 2 - 0.06);
      box(leaf, len, 0.14, 0.16, darkWood, X(len / 2), 0.07, z);              // 縁の木
      box(leaf, len, 0.09, 0.09, wood, X(len / 2), 1.05, z);                  // 手すり
      box(leaf, len, 0.06, 0.06, wood, X(len / 2), 0.55, z);
      const nb = 5;
      for (let k = 0; k <= nb; k++) box(leaf, 0.08, 1.05, 0.08, wood, X((k * len) / nb), 0.55, z);
      for (let k = 0; k < nb; k++) { const a = X((k * len) / nb), b = X(((k + 1) * len) / nb); rodTo(leaf, V(a, 0.14, z), V(b, 1.0, z), 0.025, wood, true); rodTo(leaf, V(b, 0.14, z), V(a, 1.0, z), 0.025, wood, true); }
      // 床の下の斜めの支え（橋台の壁から床の中ほどへ）
      rodTo(leaf, V(X(-0.15), -1.9, z * 0.85), V(X(len * 0.45), -0.36, z * 0.85), 0.08, darkWood, true);
      // 床の先の鉄の金具（鎖の掛け金）
      box(leaf, 0.16, 0.16, 0.16, iron, X(len - (GAP - 0.04) + 0.0) - dir * 0.0, 0.08, sz * (W / 2 + 0.06));
    }
    box(leaf, 0.08, 0.2, W, iron, X(len - 0.04), -0.1, 0);
  } else {
    const px = hx + s * 0.6;  // 柱の位置（橋台の上、蝶番の少し陸側）
    const backX = px + s * 3.0;
    for (const sz of [-1, 1]) {
      const z = sz * (W / 2 + 0.3);
      box(g, 0.34, PH, 0.34, wood, px, PH / 2, z);                                   // 柱
      rodTo(g, V(px + s * 1.7, 0.05, z), V(px + s * 0.1, PH * 0.5, z), 0.08, wood, true); // 陸側への方杖
      rodTo(g, V(px - s * 0.1, PH * 0.55, z), V(px + dir * 1.5, 0.05, z), 0.06, wood, true); // 床側の筋交い
      // 水平な腕（中央側の先は離れている）
      const tipX = s * GAP;
      const arm = box(g, Math.abs(backX - tipX), 0.3, 0.3, wood, (backX + tipX) / 2, PH + 0.15, z);
      arm.receiveShadow = false;
      // 腕を支える斜めの方杖（柱から腕の両側へ）
      for (const dd of [dir, s]) rodTo(g, V(px, PH - 1.7, z), V(px + dd * 1.7, PH, z), 0.07, wood, true);
      // 腕の上の吊り材（腕の先と陸側の端をつなぐ斜め材）
      rodTo(g, V(px, PH + 1.0, z), V(tipX + s * 0.6, PH + 0.3, z), 0.045, wood, true);
      rodTo(g, V(px, PH + 1.0, z), V(backX - s * 0.3, PH + 0.3, z), 0.045, wood, true);
      box(g, 0.22, 1.0, 0.22, wood, px, PH + 0.8, z);
      // 鎖：腕の先から床の先へ真下に、陸側の端から橋台へ
      const cx = s * (GAP + 0.08);
      chain(g, V(cx, PH, z + sz * 0.0), V(cx, 0.16, sz * (W / 2 + 0.06)), iron);
      chain(g, V(backX - s * 0.15, PH, z), V(backX - s * 0.15, 0.1, z), iron);
      for (const xx of [cx, backX - s * 0.15]) { const hk = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), iron); hk.position.set(xx, PH, z); g.add(hk); }
    }
    box(g, 0.3, 0.3, W + 1.0, wood, px, PH - 0.15, 0);   // 上の梁
    box(g, 0.24, 0.24, W + 1.0, wood, px, PH - 1.9, 0);  // 中の梁
    for (const sz of [-1, 1]) rodTo(g, V(px, PH - 1.8, sz * (W / 2 + 0.3)), V(px, PH - 0.3, -sz * (W / 2 + 0.3)), 0.05, wood, true);
    for (const sz of [-1, 1]) box(g, 0.5, 0.25, 0.5, iron, px, 0.12, sz * (W / 2 + 0.3)); // 柱の根元の金具
  }
  return g;
}


/** 石積みの橋台（左右）と、その上の道 */
function abutment(sideX) {
  const g = new THREE.Group();
  const stone = stoneMaterial(454, 6, 1);
  const roadMat = groundMaterial([[0, '#b89a6a'], [0.5, '#d0b480'], [1, '#e4cc98']], 455, 4, 1);
  const [x0, x1] = sideX < 0 ? [CX - CW / 2 - 14, CX - CW / 2 - 0.3] : [CX + CW / 2 + 0.3, CX + CW / 2 + 14];
  const w = x1 - x0, cx = (x0 + x1) / 2;
  const abut = new THREE.Mesh(new THREE.BoxGeometry(w, DECK, 4), stoneMaterial(456 + Math.round(x0), w / 3, DECK / 3)); abut.position.set(cx, DECK / 2, BZ); abut.castShadow = true; abut.receiveShadow = true; g.add(abut);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.25, 4.3), stone); cap.position.set(cx, DECK + 0.12, BZ); g.add(cap);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), roadMat); road.rotation.x = -Math.PI / 2; road.position.set(cx, DECK + 0.26, BZ); g.add(road);
  return g;
}
function farmhouse() {
  const g = new THREE.Group();
  const wallM = plasterMaterial([[0, '#a89c86'], [0.35, '#c4b8a0'], [0.7, '#d8ceb8'], [1, '#e8e0cc']], 470, 2, 2);
  const stoneM = stoneMaterial(471, 3, 1);
  const roofM = tileMaterial(472, 5, 3);
  const shutterM = woodMaterial('#8a9a88', '#5a6a5a', 473, 1, 1, 4, { roughness: 0.85, clearcoat: 0 });
  const doorM = woodMaterial('#7a5a3a', '#4a3424', 474, 1, 1, 5, { roughness: 0.85, clearcoat: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 1 });
  const B = (w, h, d, m, x, y, z, par = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; par.add(b); return b; };
  const gable = (W, D, H, rise, x0, over = 0.5) => {
    // 切妻屋根（棟はx方向）と妻壁の三角
    const ang = Math.atan2(rise, D / 2), sl = Math.hypot(rise, D / 2) + over;
    for (const k of [-1, 1]) { const r = B(W + over * 2, 0.16, sl, roofM, x0, H + rise / 2 - 0.02, k * (D / 4 + over * Math.cos(ang) / 2)); r.rotation.x = k * ang; }
    B(W + over * 2, 0.18, 0.22, roofM, x0, H + rise + 0.06, 0); // 棟瓦
    const sh = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise)]);
    for (const k of [-1, 1]) { const t = new THREE.Mesh(new THREE.ShapeGeometry(sh), wallM); t.rotation.y = k * Math.PI / 2; t.position.set(x0 + k * W / 2, H, 0); t.castShadow = true; g.add(t); }
  };
  const window_ = (x, y, z, face, w = 0.8, h = 1.1, shut = true) => {
    // face: 'z'（正面）か 'x'（妻側）。奥まった暗い開口、石の窓枠、少し開いた鎧戸
    const par = new THREE.Group(); par.position.set(x, y, z); if (face === 'x') par.rotation.y = -Math.PI / 2; g.add(par);
    B(w, h, 0.1, dark, 0, 0, -0.02, par);
    B(w + 0.24, 0.14, 0.18, stoneM, 0, -h / 2 - 0.05, 0.05, par); // 窓台
    B(w + 0.24, 0.12, 0.12, stoneM, 0, h / 2 + 0.06, 0.03, par);
    for (const k of [-1, 1]) B(0.1, h, 0.12, stoneM, k * (w / 2 + 0.07), 0, 0.03, par);
    if (shut) for (const k of [-1, 1]) { const sp = B(w / 2, h, 0.05, shutterM, k * (w / 2 + w / 4 + 0.1), 0, 0.12, par); sp.rotation.y = k * 0.25; }
  };
  // 母屋（二階建て）
  const W = 8, D = 6, H = 6.2;
  B(W, H, D, wallM, 0, H / 2, 0);
  B(W + 0.1, 0.6, D + 0.1, stoneM, 0, 0.3, 0); // 腰の石
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 9; k++) B(0.5 + (k % 2) * 0.25, 0.6, 0.5 + ((k + 1) % 2) * 0.25, stoneM, sx * (W / 2 - 0.2 + (k % 2) * 0.05), 0.3 + k * 0.68, sz * (D / 2 - 0.2)); // 隅石
  // 漆喰が剥げて石が見えるところ
  for (const [x, y, w, h] of [[-2.6, 1.6, 1.6, 1.0], [2.2, 4.8, 1.2, 0.8], [0.4, 0.9, 1.0, 0.5]]) B(w, h, 0.04, stoneM, x, y, D / 2 + 0.01);
  gable(W, D, H, 1.5, 0);
  for (const x of [-2.4, 0, 2.4]) window_(x, 4.6, D / 2 + 0.02, 'z');
  for (const x of [-2.4, 2.4]) window_(x, 1.8, D / 2 + 0.02, 'z');
  window_(0.8, 5.0, -W / 2 - 0.02, 'x', 0.6, 0.8, false); window_(-W / 2 - 0.02, 0, 0, 'x'); // 妻側
  // 戸口（石の枠と木の扉）
  B(1.2, 2.3, 0.1, doorM, 0, 1.15, D / 2 + 0.03); B(1.5, 0.22, 0.22, stoneM, 0, 2.4, D / 2 + 0.05);
  for (const k of [-1, 1]) B(0.16, 2.4, 0.16, stoneM, k * 0.68, 1.2, D / 2 + 0.05);
  B(1.6, 0.18, 0.7, stoneM, 0, 0.09, D / 2 + 0.35); // 敷石
  // 煙突
  B(0.7, 1.6, 0.6, wallM, 2.6, H + 1.5, -0.8); B(0.85, 0.15, 0.75, stoneM, 2.6, H + 2.3, -0.8);
  // 下屋（納屋）：低い片流れ屋根
  const aW = 4, aD = 5, aH = 3.4, ax = -W / 2 - aW / 2;
  B(aW, aH, aD, wallM, ax, aH / 2, -0.3);
  const lr = B(aW + 0.6, 0.15, aD + 0.8, roofM, ax - 0.1, aH + 0.45, -0.3); lr.rotation.z = 0.22;
  B(1.8, 2.2, 0.08, doorM, ax, 1.1, -0.3 + aD / 2 + 0.02);
  // 戸口の前の石の腰掛けと、壁沿いの樽
  B(1.4, 0.45, 0.45, stoneM, 2.4, 0.22, D / 2 + 0.4);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.8, 16), doorM); barrel.position.set(-3.4, 0.4, D / 2 + 0.5); barrel.castShadow = true; g.add(barrel);
  // 家のまわりの木（裸に近い冬の木と、低い茂み）
  for (const [x, z, h] of [[6.5, -2, 7], [-9, -3.5, 6]]) {
    const bark = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 0.9 });
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.28, h * 0.55, 8), bark); tr.position.set(x, h * 0.27, z); tr.castShadow = true; g.add(tr);
    const f = foliage([[0, '#5a6a3a'], [0.6, '#8a9a4a'], [1, '#b0b060']], 5, 1.8, h * 0.6, 0.9, 1.5, 476 + Math.round(x)); f.position.set(x, h * 0.4, z); g.add(f);
  }
  for (let k = 0; k < 5; k++) { const f = foliage([[0, '#4a5a2a'], [1, '#7a8a3a']], 3, 0.8, 0.8, 0.4, 0.7, 480 + k); f.position.set(-6 + k * 3.2, 0, D / 2 + 1.6 + (k % 2) * 0.6); g.add(f); }
  return g;
}

/** 馬車：幌のついた荷車と馬（橋へ向かって進む） */
function makeCarriage() {
  // 荷馬車：二輪の大きな車輪、轅（ながえ）、木の荷台、輪に張った暗い色の幌、御者。馬は -x（左岸）の方へ向かって歩く
  const g = new THREE.Group();
  const wood = woodMaterial('#6a5038', '#3e2c1e', 491, 1, 1, 4, { roughness: 0.8, clearcoat: 0 });
  const canvas = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.95, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.4, metalness: 0.7 });
  const add = (m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  // 荷台
  const bed = add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 1.2), wood)); bed.position.set(0.3, 0.95, 0);
  for (const z of [-0.6, 0.6]) { const sd = add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 0.05), wood)); sd.position.set(0.3, 1.17, z); }
  const back = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.35, 1.2), wood)); back.position.set(1.25, 1.17, 0);
  // 幌：3本の輪と、それに張った布
  for (const x of [-0.5, 0.3, 1.1]) { const hoop = add(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 6, 20, Math.PI), wood)); hoop.position.set(x, 1.3, 0); hoop.rotation.y = Math.PI / 2; }
  const hood = add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.7, 20, 1, true, 0, Math.PI), canvas)); hood.rotation.set(0, 0, Math.PI / 2); hood.rotation.order = 'ZYX'; hood.rotateX(Math.PI / 2); hood.position.set(0.3, 1.3, 0);
  // 車輪（鉄の輪・スポーク・こしき）と車軸
  for (const z of [-0.72, 0.72]) {
    const w = new THREE.Group(); w.position.set(0.3, 0.75, z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 8, 32), iron); w.add(rim);
    const felloe = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.05, 6, 32), wood); w.add(felloe);
    for (let k = 0; k < 12; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.64, 6), wood); sp.rotation.z = (k / 12) * Math.PI * 2; sp.position.set(Math.sin(-sp.rotation.z) * 0.33, Math.cos(sp.rotation.z) * 0.33, 0); w.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 12), wood); hub.rotation.x = Math.PI / 2; w.add(hub);
    w.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(w);
  }
  const axle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.6, 8), iron)); axle.rotation.x = Math.PI / 2; axle.position.set(0.3, 0.75, 0);
  // 轅（荷台から馬の脇へのびる2本の棒）
  for (const z of [-0.36, 0.36]) { const sh = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.6, 8), wood)); sh.rotation.z = Math.PI / 2 - 0.08; sh.position.set(-1.6, 1.05, z); }
  // 御者（荷台の前に腰かけて手綱を持つ）
  const driver = personFigure(['#3a3a4a', '#2a2a32'], 1.7, { hat: '#2a2622', pose: 'sit', armsForward: 0.9, bend: 0.4 });
  driver.position.set(-0.45, 1.02 - 0.5, 0.05); driver.rotation.y = -Math.PI / 2; g.add(driver);
  // 馬
  const horse = new THREE.Group(); horse.position.set(-2.4, 0, 0); horse.rotation.y = Math.PI; // 頭は -x
  const hm = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.7 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: 0.8 });
  const H = (m) => { m.castShadow = true; horse.add(m); return m; };
  const body = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.85, 8, 16), hm)); body.rotation.z = Math.PI / 2; body.position.set(0, 1.25, 0); body.scale.set(1, 1, 0.85);
  const chest = H(new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), hm)); chest.position.set(0.55, 1.28, 0); chest.scale.set(1, 1.05, 0.85);
  const rump = H(new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), hm)); rump.position.set(-0.55, 1.3, 0); rump.scale.set(1, 1, 0.9);
  for (const [x, z, ph] of [[0.5, 0.15, 0.25], [0.5, -0.15, -0.1], [-0.55, 0.15, -0.2], [-0.55, -0.15, 0.15]]) {
    const leg = new THREE.Group(); leg.position.set(x, 1.05, z); leg.rotation.z = ph; horse.add(leg);
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 6, 10), hm); up.position.y = -0.25; up.castShadow = true; leg.add(up);
    const low = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.38, 6, 10), hm); low.position.y = -0.68; low.castShadow = true; leg.add(low);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10), dark); hoof.position.y = -0.95; leg.add(hoof);
  }
  const neck = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 6, 12), hm)); neck.position.set(0.85, 1.6, 0); neck.rotation.z = -0.75; neck.scale.set(1, 1, 0.75);
  const head = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.38, 6, 12), hm)); head.position.set(1.15, 1.82, 0); head.rotation.z = -1.95;
  const muzzle = H(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), dark)); muzzle.position.set(1.33, 1.67, 0);
  for (const z of [-0.06, 0.06]) { const ear = H(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 6), hm)); ear.position.set(1.02, 2.0, z); ear.rotation.z = -0.3; }
  const mane = H(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.05), dark)); mane.position.set(0.78, 1.74, 0); mane.rotation.z = -0.75;
  const tail = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.55, 4, 8), dark)); tail.position.set(-0.92, 1.05, 0); tail.rotation.z = 0.35;
  const collar = H(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 18), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.6 }))); collar.position.set(0.68, 1.5, 0); collar.rotation.y = Math.PI / 2; collar.rotation.x = 0.6;
  g.add(horse);
  // 手綱
  const rein = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.75, 1.35, 0.15), new THREE.Vector3(-2.2, 1.45, 0.1), new THREE.Vector3(-3.6, 1.7, 0.05)]), 16, 0.008, 4), dark); g.add(rein);
  return g;
}

function poplars(only = -1) {
  const g = new THREE.Group(); const R = rng(421);
  const bark = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.9 });
  for (const [i, [x, z, h]] of [[0, 0, 11], [1.6, 1.0, 9], [-1.4, 1.4, 9.5], [2.8, -0.6, 7.5]].entries()) {
    if (only >= 0 && i !== only) continue;
    const t = new THREE.Group(); t.position.set(x, 0, z);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, h * 0.6, 8), bark); tr.position.y = h * 0.3; tr.castShadow = true; t.add(tr);
    const f = foliage([[0, '#4a6a2a'], [0.5, '#7a9a3a'], [0.8, '#a8b850'], [1, '#c8c870']], 6, 1.4, h * 0.7, 0.6, 1.0, 430 + Math.round(x * 10));
    f.position.y = h * 0.3; f.scale.set(1, 1.5, 1); t.add(f);
    g.add(t);
  }
  return g;
}

function washers(only = -1) {
  const g = new THREE.Group();
  // 19世紀末の洗濯女：長いスカートとエプロン、白い頭巾、袖をまくり、水際にひざまずいて洗う
  const people = [
    { pos: [0.1, 0, 0], cols: ['#3a5aa8', '#2a3a6a'], apron: '#f0e8d8', lean: 0.75 },
    { pos: [0.0, 0, 1.2], cols: ['#e0703a', '#5a3a2a'], apron: '#e8dcc0', lean: 0.6 },
    { pos: [0.15, 0, 2.4], cols: ['#f0ece0', '#c83a2a'], apron: '#3a5a8a', lean: 0.85 },
    { pos: [-0.05, 0, -1.3], cols: ['#c83a2a', '#2a2a3a'], apron: '#f2ece0', lean: 0.5 },
  ];
  people.forEach((o, i) => {
    if (only >= 0 && i !== only) return;
    const p = personFigure(o.cols, 1.6, { skirt: true, bonnet: '#f6f2ea', apron: o.apron, pose: 'kneel', lean: o.lean, hold: '#f8f6f0' });
    p.position.set(...o.pos); p.rotation.y = Math.PI / 2 + (i - 1.5) * 0.15; g.add(p); // 水（運河）の方を向く
    // 膝つき箱（洗濯女が膝を濡らさないための三方囲いの木箱）と洗濯板
    const bw = woodMaterial('#b09068', '#7a6040', 490 + i, 1, 1, 3, { roughness: 0.9, clearcoat: 0 });
    const kb = new THREE.Group(); kb.position.set(o.pos[0] - 0.15, 0, o.pos[2]); kb.rotation.y = p.rotation.y; g.add(kb);
    for (const [w, h, d, x, y, z] of [[0.6, 0.05, 0.55, 0, 0.025, -0.05], [0.6, 0.35, 0.04, 0, 0.17, -0.32], [0.04, 0.3, 0.55, -0.3, 0.15, -0.05], [0.04, 0.3, 0.55, 0.3, 0.15, -0.05]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bw); b.position.set(x, y, z); b.castShadow = true; kb.add(b); }
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.7), bw); board.position.set(0, 0.02, 0.55); board.rotation.x = 0.35; board.castShadow = true; kb.add(board);
  });
  if (only > 0) return g;
  const linen = new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.9, side: THREE.DoubleSide });
  for (const [x, z, ry] of [[-0.75, 0.5, 0.2], [-0.8, 1.8, -0.3], [-0.7, -0.7, 0.6]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6, 6, 4), linen); const pp = l.geometry.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 7) * 0.03); l.geometry.computeVertexNormals(); l.rotation.set(-Math.PI / 2, 0, ry); l.position.set(x, 0.03, z); l.receiveShadow = true; g.add(l); }
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.32, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8a058, roughness: 0.95, side: THREE.DoubleSide })); basket.position.set(-0.75, 0.16, 3.2); basket.castShadow = true; g.add(basket);
  const pile = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 8, 0, 6.29, 0, 1.4), linen); pile.scale.y = 0.5; pile.position.set(-0.75, 0.3, 3.2); g.add(pile);
  return g;
}

/**
 * 当時の運河の小舟（平底の木造ボート）：板を重ねた舷側（よろい張り）、肋材、腰掛け板、櫂受け、四角い艫（とも）
 * 船首の方へ舷がせり上がる
 */
function boat() {
  const g = new THREE.Group();
  const L = 5.0, W = 1.5, D = 0.6;
  const NU = 40, NV = 14;
  const pos = [], uv = [], idx = [];
  // 断面：上の縁（左）→ 平底 → 上の縁（右）
  const section = (u) => {
    const x = (u - 0.5) * L;
    const t = u; // 0：艫（四角い）、1：船首（とがる）
    const half = (W / 2) * (t < 0.15 ? 0.82 + t * 1.2 : Math.pow(Math.max(0, 1 - Math.pow((t - 0.15) / 0.85, 2.2)), 0.6));
    const sheer = D + 0.25 * Math.pow(t, 3) + 0.06 * Math.pow(1 - t, 2);
    const bottomHalf = half * 0.62;
    return { x, half, sheer, bottomHalf };
  };
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, { x, half, sheer, bottomHalf } = section(u);
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      let y, z;
      if (v < 0.4) { const k = v / 0.4; y = sheer * (1 - k); z = -(half + (bottomHalf - half) * k); }        // 左の舷側（上から下）
      else if (v < 0.6) { const k = (v - 0.4) / 0.2; y = 0; z = -bottomHalf + 2 * bottomHalf * k; }          // 平底
      else { const k = (v - 0.6) / 0.4; y = sheer * k; z = bottomHalf + (half - bottomHalf) * k; }            // 右の舷側（下から上）
      pos.push(x, y, z); uv.push(u * 3, v * 7);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const outside = woodMaterial('#4a7aa8', '#2e5a84', 441, 1, 1, 7, { roughness: 0.55, clearcoat: 0.25 }); outside.side = THREE.DoubleSide;
  const hull = new THREE.Mesh(geo, outside); hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
  // 艫の板
  const s0 = section(0);
  const tr = new THREE.Shape(); tr.moveTo(-s0.half, s0.sheer); tr.lineTo(-s0.bottomHalf, 0); tr.lineTo(s0.bottomHalf, 0); tr.lineTo(s0.half, s0.sheer); tr.closePath();
  const transom = new THREE.Mesh(new THREE.ShapeGeometry(tr), outside); transom.rotation.y = Math.PI / 2; transom.position.x = s0.x; g.add(transom);
  // 赤い縁取り（舷の上の木）と、内側の肋材・腰掛け板・櫂受け
  const red = new THREE.MeshStandardMaterial({ color: 0xc8402a, roughness: 0.55 });
  const inner = woodMaterial('#c8a870', '#8a6a40', 442, 1, 1, 5, { clearcoat: 0 });
  for (const side of [-1, 1]) {
    const pts = []; for (let i = 0; i <= NU; i++) { const se = section(i / NU); pts.push(new THREE.Vector3(se.x, se.sheer, side * se.half)); }
    const gun = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.04, 6), red); gun.castShadow = true; g.add(gun);
  }
  for (let i = 2; i < NU - 4; i += 3) {
    const se = section(i / NU);
    const rib = new THREE.Mesh(new THREE.TorusGeometry(se.bottomHalf * 1.05, 0.025, 4, 12, Math.PI), inner); rib.rotation.y = Math.PI / 2; rib.rotation.z = Math.PI; rib.position.set(se.x, se.sheer * 0.85, 0); rib.scale.set(1, se.sheer / se.bottomHalf * 0.8, 1); g.add(rib);
  }
  const floorB = new THREE.Mesh(new THREE.BoxGeometry(L * 0.7, 0.03, s0.bottomHalf * 1.7), inner); floorB.position.set(-0.2, 0.05, 0); g.add(floorB);
  for (const u of [0.22, 0.55]) { const se = section(u); const th = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, se.half * 2 - 0.05), inner); th.position.set(se.x, se.sheer * 0.72, 0); th.castShadow = true; g.add(th); }
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.7 });
  const oarMat = new THREE.MeshStandardMaterial({ color: 0xc8a068, roughness: 0.7 });
  for (const side of [-1, 1]) {
    const se = section(0.5);
    const lock = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), iron); lock.position.set(se.x, se.sheer + 0.06, side * se.half); g.add(lock);
    // 櫂は舟の中に置いてある
    const oar = new THREE.Group(); oar.position.set(0.2, 0.32, side * 0.25); oar.rotation.y = side * 0.04;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.9, 8), oarMat); sh.rotation.z = Math.PI / 2; oar.add(sh);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.15), oarMat); bl.position.x = 1.55; oar.add(bl);
    oar.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(oar);
  }
  // 船首の環と、岸へ伸びるもやい綱
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12), iron); ring.position.set(L / 2 - 0.15, section(0.97).sheer, 0); g.add(ring);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(L / 2 - 0.15, section(0.97).sheer, 0), new THREE.Vector3(L / 2 + 0.6, 0.15, -0.4), new THREE.Vector3(L / 2 + 1.3, 0.6, -1.0)]), 20, 0.02, 6), new THREE.MeshStandardMaterial({ color: 0x8a7a5a })); g.add(rope);
  g.position.y = -0.15; // 少し水に沈む
  const wrap = new THREE.Group(); wrap.add(g); return wrap;
}


let waterMat = null;
function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#3e7ccc'], [0.32, '#6aa4de'], [0.5, '#b4d4ee'], [1, '#cce0ee']], 451, { clouds: 0.65, cloudColor: '#f8fafc', cloudTop: 0.14, cloudH: 0.38, cloudShade: true }));
  // 水（運河）
  const water = new THREE.Mesh(new THREE.PlaneGeometry(CW + 5, 140), waterMat = waterMaterial()); water.rotation.x = -Math.PI / 2; water.position.set(CX, 0, -40); water.receiveShadow = true; g.add(water);
  // 地形：両岸の土手（なだらかな勾配）と草地。水際は湿った泥、左岸の上には土の道
  {
    const X0 = -60, X1 = 64, Z0 = -112, Z1 = 30;
    const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, 260, 150); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const mud = new THREE.Color('#6a5a44'), sand = new THREE.Color('#c8b088'), dry = new THREE.Color('#c8b468'), green = new THREE.Color('#8aa850'), deep = new THREE.Color('#6a8a3a');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (X0 + X1) / 2, z = pos.getZ(i) + (Z0 + Z1) / 2;
      const h = bankH(x, z); pos.setY(i, h);
      const d = Math.abs(x - CX) - CW / 2, left = x < CX;
      const vary = 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.43) * Math.sin(z * 0.21 - x * 0.13);
      c.copy(left ? dry : green).lerp(left ? green : deep, vary * (left ? 0.45 : 0.6));
      if (h < 0.35) c.lerp(mud, Math.min(1, (0.35 - h) / 0.45));
      if (left && d > 0.7 && d < 2.0 && z > -13 && z < -3) c.copy(sand).lerp(mud, 0.35);   // 洗濯場の踏み固めた土
      if (left && d > 3.4 && d < 5.2) c.lerp(sand, 0.75 * (1 - Math.abs(d - 4.3) / 0.9) ** 0.5); // 土の道
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const mat = groundMaterial([[0, '#b4b0a0'], [0.5, '#d4d0c0'], [1, '#f0ece0']], 452, 40, 46); mat.vertexColors = true;
    const land = new THREE.Mesh(geo, mat); land.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); land.receiveShadow = true; g.add(land);
  }
  // 橋のそばの石の護岸（両岸、橋台の前後）
  const quay = stoneMaterial(459, 3, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const q = new THREE.Mesh(new THREE.BoxGeometry(0.5, BANK + 0.85, 6.2), quay); q.position.set(CX + sx * (CW / 2 + 0.55), (BANK + 0.85) / 2 - 0.7, BZ + sz * 5.1); q.castShadow = true; q.receiveShadow = true; g.add(q);
    const cp = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 6.2), stoneMaterial(463, 3, 0.3)); cp.position.set(q.position.x, BANK + 0.2, q.position.z); cp.receiveShadow = true; g.add(cp);
  }
  // 洗濯場の水際の石の縁
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.75, 10), stoneMaterial(464, 4, 0.5)); ledge.position.set(CX - CW / 2 - 0.55, -0.15, -8); ledge.castShadow = true; ledge.receiveShadow = true; g.add(ledge);
  const roadMat = groundMaterial([[0, '#b89a6a'], [0.5, '#d0b480'], [1, '#e4cc98']], 455, 4, 1);
  // 遠くの畑と並木、農家
  const far = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), groundMaterial([[0, '#7a9a40'], [0.5, '#a8b850'], [1, '#d0c060']], 457, 40, 16)); far.rotation.x = -Math.PI / 2; far.position.set(0, BANK - 0.02, -190); g.add(far);
  for (let k = 0; k < 14; k++) { const f = foliage([[0, '#3a5a2a'], [1, '#6a8a3a']], 3, 3, 3, 1.2, 1.8, 460 + k); f.position.set(-60 + k * 9, BANK, -105 - (k % 3) * 3); g.add(f); }
  // 左の橋台から水辺へ下りる石段と、橋台の袖壁
  const stepMat = stoneMaterial(458, 1, 0.5);
  for (let k = 0; k < 9; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.34, 0.42), stepMat); st.position.set(CX - CW / 2 - 1.2, DECK - 0.17 - k * 0.34, BZ + 2.3 + k * 0.42); st.castShadow = true; st.receiveShadow = true; g.add(st); }
  // 橋脚の前の木の杭（流れから橋台を守る）
  const pileMat = woodMaterial('#6a5a44', '#3e3428', 460, 1, 1, 3, { roughness: 0.9, clearcoat: 0 });
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8 + (k % 2) * 0.3, 8), pileMat); pl.position.set(CX + sx * (CW / 2 - 0.25), 0.5, BZ - 2.5 + k * 1.0); pl.castShadow = true; g.add(pl); }
  // 水辺の草の株と野の花（左岸）
  const R = rng(461);
  const flowerMats = [0xf4f0e0, 0xf0d040, 0xd8402a, 0xb8a0e0].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  for (let k = 0; k < 60; k++) {
    const x = -16 + R() * (CX - CW / 2 - 2.8 + 16), z = -26 + R() * 34;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05 + R() * 0.04, 8, 6), flowerMats[(R() * 4) | 0]); f.scale.y = 0.5; f.position.set(x, bankH(x, z) + 0.3 + R() * 0.2, z); g.add(f);
  }
  for (let k = 0; k < 40; k++) {
    // 両岸の斜面の草の株（洗濯場と橋の護岸は避ける）
    const sx = k % 2 ? 1 : -1, z = -60 + R() * 70;
    if (Math.abs(z - BZ) < 8.5 || (sx < 0 && z > -14 && z < -2)) continue;
    const x = CX + sx * (CW / 2 + 0.9 + R() * 1.6);
    const c = blades(70, [-0.5, 0.5, -0.5, 0.5], 0.7 + R() * 0.5, sx < 0 ? [0x6a8a2a, 0x8a9a38, 0xa89a40] : [0x4a7a2a, 0x6a9a38, 0x5a8a30], 470 + k, { w: 0.016, lean: 0.6 }); c.position.set(x, bankH(x, z) - 0.05, z); g.add(c);
  }
  // 水際の葦の群れ（両岸）
  for (let k = 0; k < 16; k++) {
    const sx = k % 2 ? 1 : -1, z = -70 + R() * 72;
    if (Math.abs(z - BZ) < 9 || (sx < 0 && z > -14 && z < -2) || (sx > 0 && z > -6)) continue;
    const x = CX + sx * (CW / 2 + 0.55);
    const c = blades(90, [-0.35, 0.35, -1.2, 1.2], 1.5 + R() * 0.6, [0x8a8a3a, 0x6a7a2a, 0xa8984a], 520 + k, { w: 0.02, lean: 0.3 }); c.position.set(x, -0.1, z); g.add(c);
  }
  // 土手の上の茂み（右岸、遠く）と、岸の繋船柱の白い石
  for (let k = 0; k < 14; k++) {
    const sx = k % 3 ? 1 : -1, z = -75 + R() * 60, x = CX + sx * (CW / 2 + 3.5 + R() * 8);
    if (Math.abs(z - BZ) < 6) continue;
    const f = foliage([[0, '#3e5a2a'], [0.6, '#6a8a3a'], [1, '#9aa850']], 4, 1.4, 1.6 + R() * 1.4, 0.6, 1.1, 540 + k); f.position.set(x, bankH(x, z) - 0.1, z); g.add(f);
  }
  const bollM = stoneMaterial(465, 0.5, 0.5);
  for (const [sx, dz] of [[-1, 3.2], [-1, -3.4], [1, 3.6], [1, -3.2], [1, -7]]) { const bo = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.45), bollM); bo.position.set(CX + sx * (CW / 2 + 1.6), BANK + 0.27, BZ + dz); bo.castShadow = true; g.add(bo); }
  // 対岸の水際の草と、遠くの丘
  { const gr = blades(2200, [CX + CW / 2 + 2.7, 26, -40, 8], 0.45, [0x5a8a2a, 0x7aa03a, 0x8aa848], 481, { w: 0.012 }); gr.position.y = BANK - 0.02; g.add(gr); }
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 12, 0, Math.PI * 2, 0, 0.35), groundMaterial([[0, '#7a9a6a'], [1, '#a8b890']], 462, 10, 3)); hill.position.set(-40, -55, -160); hill.scale.set(2.2, 1, 1); g.add(hill);

  // 左岸の草むら（動かない）
  const grass = blades(2500, [-16, CX - CW / 2 - 2.7, -30, 8], 0.5, [0x9a8a30, 0x7a8a2a, 0xb09a3a], 471, { w: 0.012 }); grass.position.y = BANK; g.add(grass);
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

  const bridgeAt = [CX, DECK + 0.25, BZ];
  const P = (name, make, pos, extra = {}) => ({ name, make, type: 'floor', pos, rot: 0, r: 1.6, snapR: 1.4, recenter: true, ...extra });
  const defs = [
    P('左の橋台', () => abutment(-1), [0, 0, 0], { r: 3, snapR: 1.8, scatterY: BANK }),
    P('右の橋台', () => abutment(1), [0, 0, 0], { r: 3, snapR: 1.8, scatterY: BANK }),
    P('左の門柱と腕', () => makeBridge(-1, 'gantry'), bridgeAt, { r: 1.8, scatterY: BANK, needs: ['左の橋台'] }),
    P('右の門柱と腕', () => makeBridge(1, 'gantry'), bridgeAt, { r: 1.8, scatterY: BANK, needs: ['右の橋台'] }),
    P('左の跳ね上げ床', () => makeBridge(-1, 'leaf'), bridgeAt, { r: 2.4, scatterY: BANK, needs: ['左の門柱と腕'] }),
    P('右の跳ね上げ床', () => makeBridge(1, 'leaf'), bridgeAt, { r: 2.4, scatterY: BANK, needs: ['右の門柱と腕'] }),
    // 馬車は跳ね橋の左の床の上を、左岸へ向かって渡っている（床と同じ傾き）
    P('馬車', () => { const c = makeCarriage(); c.rotation.z = LEAF_A; const w = new THREE.Group(); w.add(c); return w; }, [CX - HALF * 0.42, DECK + 0.25 + Math.tan(LEAF_A) * HALF * 0.58, BZ - 0.2], { r: 1.4, snapR: 1.1, scatterY: BANK, needs: ['左の跳ね上げ床'], recenter: false }),
    ...[0, 1, 2, 3].map((i) => P(`ポプラ（${i + 1}）`, () => poplars(i), [CX + CW / 2 + 9, BANK, -28], { r: 1, snapR: 1.0 })),
    ...[0, 1, 2, 3].map((i) => P(`洗濯女（${i + 1}）`, () => washers(i), [CX - CW / 2 - 1.2, 0.22, WASH_Z], { r: 0.5, snapR: 0.7, scatterY: BANK })),
    P('小舟', () => boat(), [CX - 2.6, 0, -4.5], { rot: -0.9, r: 1.3, snapR: 1.0, scatterY: BANK, recenter: false }),
    P('手前の葦', () => blades(160, [-1.4, 1.4, -0.9, 0.9], 2.0, [0x9a9a3a, 0x6a7a2a, 0xa8984a], 472, { w: 0.02, lean: 0.35, shadow: true }), [CX + CW / 2 - 0.8, 0, -2], { r: 1.2, snapR: 1.0, scatterY: BANK, recenter: false }),
    P('農家', () => farmhouse(), [30, BANK, -80], { r: 3, snapR: 4, recenter: false }),
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の目：左岸の手前から、橋と運河を見る
  const cam = new THREE.PerspectiveCamera(48, 65 / 54, 0.1, 500);
  cam.position.set(-5.5, 2.6, 6); cam.lookAt(CX + 0.5, 2.6, BZ); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x6aa4de);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    envScene: (() => { const sc = new THREE.Scene(); sc.add(skyDome([[0, '#3e7ccc'], [0.32, '#6aa4de'], [0.5, '#b4d4ee'], [1, '#9aa878']], 451, { clouds: 0.65, cloudColor: '#f8fafc', cloudTop: 0.14, cloudH: 0.38 })); return sc; })(),
    envIntensity: 0.9,
    fog: new THREE.Fog(0xc4dcea, 60, 260),
    update: (dt) => { const nm = waterMat.normalMap; if (nm) { nm.offset.x += dt * 0.004; nm.offset.y += dt * 0.012; } },
    bounds: { x0: -16, x1: 18, z0: -34, z1: 6 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -24, x1: CX - CW / 2 - 1.6, z0: -26, zMax: 6, gap: 1.6, minHome: 3 }),
    aspect: 65 / 54, bg: 0x6aa4de, lift: 2, pivotDist: 12,
    camBox: { x0: -22, x1: 24, y0: 1.4, y1: 18, z0: -42, z1: 16 },
    freeTarget: new THREE.Vector3(-4, 1.5, -10), playOffset: new THREE.Vector3(5, 7, 15), freeMaxDist: 34,
  };
}
