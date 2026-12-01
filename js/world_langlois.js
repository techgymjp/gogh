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
  const col = colorize(n, [[0, '#1a4060'], [0.5, '#24587a'], [0.75, '#30708e'], [1, '#4a8aa4']]);
  const fine = noiseCanvas(512, 402, [[32, 0.3], [64, 0.35], [128, 0.35]]);
  return new THREE.MeshPhysicalMaterial({ map: tex(col, 3, 10), normalMap: normalMap(fine, 2.2, 4, 14), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.04, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.2 });
}

/**
 * 跳ね橋（ラングロワ橋）：両側から上がる二枚の跳ね上げ床。開きつつある状態。
 * 各岸の門形の柱の上に長い腕があり、腕の運河側の端から鎖で床の先を吊り上げ、陸側の端には重り。
 * 原点は橋の床の中央（運河をx方向に渡る）
 */
function makeBridge(side, kind) {
  const g = new THREE.Group();
  const wood = woodMaterial('#e8d088', '#bc9e5c', 411, 2, 1, 6, { roughness: 0.75, clearcoat: 0 });
  const darkWood = woodMaterial('#a88a58', '#6a5434', 412, 1, 1, 4, { roughness: 0.8, clearcoat: 0 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x26262a, roughness: 0.4, metalness: 0.75 });
  const L = CW + 0.8, W = 3.2, half = L / 2, A = 0.3; // A：床の上がる角度
  const box = (parent, w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; parent.add(b); return b; };
  const rodTo = (parent, a, b2, r, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b2), 6), m); c.position.copy(a).add(b2).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b2.clone().sub(a).normalize()); c.castShadow = true; parent.add(c); return c; };
  const PH = 6.0; // 腕の支点の高さ
  for (const s of [side]) {
    const hx = s * half; // 蝶番（岸の縁）
    // 跳ね上げ床（蝶番を中心に、運河の中央側の先が上がる）
    const leaf = new THREE.Group(); leaf.position.set(hx, 0, 0); if (kind === 'leaf') g.add(leaf);
    leaf.rotation.z = s > 0 ? -A : A;
    const dir = -s; // 蝶番から中央へ向かう向き（x）
    for (let k = 0; k < 8; k++) box(leaf, half / 8 - 0.03, 0.12, W, wood, dir * (k + 0.5) * (half / 8), -0.06, 0);
    for (const z of [-W / 2 + 0.15, 0, W / 2 - 0.15]) box(leaf, half, 0.22, 0.18, darkWood, dir * half / 2, -0.25, z);
    for (const sz of [-1, 1]) {
      box(leaf, half, 0.08, 0.08, wood, dir * half / 2, 1.0, sz * (W / 2 - 0.05));
      box(leaf, half, 0.06, 0.06, wood, dir * half / 2, 0.55, sz * (W / 2 - 0.05));
      for (let k = 0; k <= 6; k++) box(leaf, 0.07, 1.0, 0.07, wood, dir * (k * half) / 6, 0.5, sz * (W / 2 - 0.05));
    }
    // 床の先（吊り点）の位置（世界＝橋の座標）
    const tipLocal = new THREE.Vector3(dir * (half - 0.2), 0, 0);
    leaf.updateMatrix();
    // 門形の柱（岸側）。床だけのときは見えない仮の入れ物に作る
    const gg = kind === 'gantry' ? g : new THREE.Group();
    const px = hx - dir * 0.6;
    for (const sz of [-1, 1]) {
      box(gg, 0.32, PH, 0.32, wood, px, PH / 2 - 0.3, sz * (W / 2 + 0.25));
      const br = box(gg, 0.14, 3.2, 0.14, wood, px + s * 1.0, 1.3, sz * (W / 2 + 0.25)); br.rotation.z = s * 0.55;
    }
    box(gg, 0.3, 0.3, W + 0.9, wood, px, PH - 0.3, 0);
    box(gg, 0.24, 0.24, W + 0.9, wood, px, PH - 1.7, 0);
    for (const sz of [-1, 1]) { const x1 = box(gg, 0.1, Math.hypot(W + 0.5, 1.4), 0.1, wood, px, PH - 1.0, 0); x1.rotation.x = sz * Math.atan2(W + 0.5, 1.4); }
    // 腕：支点は柱の上。床と同じ角度で傾き、運河側の端が上がり、陸側の重りが下がる
    const pivot = new THREE.Vector3(px, PH, 0);
    const armDir = new THREE.Vector3(dir * Math.cos(A), Math.sin(A), 0);
    for (const sz of [-1, 1]) {
      const z = sz * (W / 2 + 0.25);
      const near = pivot.clone().addScaledVector(armDir, half - 0.2 + 0.6).setZ(z);
      const back = pivot.clone().addScaledVector(armDir, -3.0).setZ(z);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(near.distanceTo(back), 0.26, 0.26), wood);
      arm.position.copy(near).add(back).multiplyScalar(0.5); arm.rotation.z = Math.atan2(near.y - back.y, near.x - back.x); arm.castShadow = true; gg.add(arm);
      const cw = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.6), darkWood); cw.position.copy(back).add(new THREE.Vector3(0, -0.35, 0)); cw.castShadow = true; gg.add(cw);
      // 鎖：腕の先から床の先へ
      const tip = tipLocal.clone().setZ(z).applyMatrix4(leaf.matrix);
      rodTo(gg, near, tip.clone().add(new THREE.Vector3(0, 0.05, 0)), 0.035, iron);
      // 腕の先の金具
      const hook = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), iron); hook.position.copy(near); gg.add(hook);
    }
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
  const house = new THREE.Group();
  const hw = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 5), plasterMaterial([[0, '#e0c890'], [1, '#f0dcb0']], 470, 1, 1)); hw.position.y = 2; house.add(hw);
  const hr = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0xc8603a, roughness: 0.8 })); hr.rotation.y = Math.PI / 4; hr.position.y = 5.1; hr.scale.set(1, 1, 0.8); house.add(hr);
  return house;
}

/** 馬車：幌のついた荷車と馬（橋へ向かって進む） */
function makeCarriage() {
  const cart = new THREE.Group();
  const cm = new THREE.MeshStandardMaterial({ color: 0x5a4a34, roughness: 0.8 }), cover = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.1), cm); body.position.y = 0.9; body.castShadow = true; cart.add(body);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 16, 1, false, 0, Math.PI), cover); hood.rotation.z = Math.PI / 2; hood.rotation.y = Math.PI / 2; hood.position.y = 1.15; hood.castShadow = true; cart.add(hood);
  for (const z of [-0.6, 0.6]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), cover); w.position.set(0, 0.45, z); cart.add(w); }
  const hm = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.8 });
  const horse = new THREE.Group(); horse.position.set(1.7, 0, 0); horse.rotation.y = Math.PI;
  const hb = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.9, 4, 12), hm); hb.rotation.z = Math.PI / 2; hb.position.y = 1.15; horse.add(hb);
  for (const [x, z] of [[-0.4, 0.14], [0.4, 0.14], [-0.4, -0.14], [0.4, -0.14]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.95, 8), hm); l.position.set(x, 0.48, z); horse.add(l); }
  const nk = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 4, 8), hm); nk.position.set(-0.7, 1.5, 0); nk.rotation.z = 0.7; horse.add(nk);
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.2), hm); hd.position.set(-0.95, 1.72, 0); horse.add(hd);
  horse.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  cart.add(horse);
  return cart;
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
    { pos: [0, 0, 0], cols: ['#3a5aa8', '#2a3a6a'], apron: '#f0e8d8', lean: 0.75 },
    { pos: [0.85, 0.05, 0.35], cols: ['#e0703a', '#5a3a2a'], apron: '#e8dcc0', lean: 0.6 },
    { pos: [1.7, 0.05, 0.55], cols: ['#f0ece0', '#c83a2a'], apron: '#3a5a8a', lean: 0.85 },
    { pos: [-0.85, -0.05, 0.75], cols: ['#c83a2a', '#2a2a3a'], apron: '#f2ece0', lean: 0.5 },
  ];
  people.forEach((o, i) => {
    if (only >= 0 && i !== only) return;
    const p = personFigure(o.cols, 1.6, { skirt: true, bonnet: '#f6f2ea', apron: o.apron, pose: 'kneel', lean: o.lean, hold: '#f8f6f0' });
    p.position.set(...o.pos); p.rotation.y = Math.PI / 2 + (i - 1.5) * 0.15; g.add(p); // 水（運河）の方を向く
  });
  if (only > 0) return g;
  const linen = new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.9, side: THREE.DoubleSide });
  for (const [x, z, ry] of [[0.2, -0.9, 0.2], [1.0, -1.1, -0.3], [-0.4, -1.3, 0.6]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6, 6, 4), linen); const pp = l.geometry.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 7) * 0.03); l.geometry.computeVertexNormals(); l.rotation.set(-Math.PI / 2, 0, ry); l.position.set(x, 0.03, z); l.receiveShadow = true; g.add(l); }
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.32, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8a058, roughness: 0.95, side: THREE.DoubleSide })); basket.position.set(0.4, 0.16, -0.5); basket.castShadow = true; g.add(basket);
  const pile = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 8, 0, 6.29, 0, 1.4), linen); pile.scale.y = 0.5; pile.position.set(0.4, 0.3, -0.5); g.add(pile);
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
  const grassL = groundMaterial([[0, '#8a7a2a'], [0.35, '#a8962e'], [0.6, '#c4a840'], [0.85, '#8aa040'], [1, '#6a8a30']], 452, 20, 30);
  const grassR = groundMaterial([[0, '#4a7a2a'], [0.5, '#6a9a3a'], [1, '#9ab84a']], 453, 20, 30);
  const stone = stoneMaterial(454, 30, 1);
  // 水
  const water = new THREE.Mesh(new THREE.PlaneGeometry(CW, 140), waterMat = waterMaterial()); water.rotation.x = -Math.PI / 2; water.position.set(CX, 0, -40); water.receiveShadow = true; g.add(water);
  // 両岸の地面
  const left = new THREE.Mesh(new THREE.PlaneGeometry(80, 140), grassL); left.rotation.x = -Math.PI / 2; left.position.set(CX - CW / 2 - 40 - 1.5, BANK, -40); left.receiveShadow = true; g.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(80, 140), grassR); right.rotation.x = -Math.PI / 2; right.position.set(CX + CW / 2 + 40, BANK, -40); right.receiveShadow = true; g.add(right);
  // 左岸は水辺へゆるい土手、右岸は石の護岸
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 140), grassL); slope.rotation.set(-Math.PI / 2, -0.47, 0); slope.position.set(CX - CW / 2 - 0.75, BANK / 2, -40); slope.receiveShadow = true; g.add(slope);
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.6, BANK + 0.3, 140), stone); wallR.position.set(CX + CW / 2 + 0.3, (BANK + 0.3) / 2 - 0.15, -40); wallR.receiveShadow = true; g.add(wallR);
  const roadMat = groundMaterial([[0, '#b89a6a'], [0.5, '#d0b480'], [1, '#e4cc98']], 455, 4, 1);
  // 遠くの畑と並木、農家
  const far = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), groundMaterial([[0, '#7a9a40'], [0.5, '#a8b850'], [1, '#d0c060']], 457, 40, 16)); far.rotation.x = -Math.PI / 2; far.position.set(0, BANK - 0.02, -190); g.add(far);
  for (let k = 0; k < 14; k++) { const f = foliage([[0, '#3a5a2a'], [1, '#6a8a3a']], 3, 3, 3, 1.2, 1.8, 460 + k); f.position.set(-60 + k * 9, BANK, -105 - (k % 3) * 3); g.add(f); }
  // 左の橋台から水辺へ下りる石段と、橋台の袖壁
  const stepMat = stoneMaterial(458, 1, 0.5);
  for (let k = 0; k < 9; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.34, 0.42), stepMat); st.position.set(CX - CW / 2 - 1.2, DECK - 0.17 - k * 0.34, BZ + 2.3 + k * 0.42); st.castShadow = true; st.receiveShadow = true; g.add(st); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const ww = new THREE.Mesh(new THREE.BoxGeometry(0.5, DECK * 0.8, 3.2), stoneMaterial(459, 1, 1)); ww.position.set(CX + sx * (CW / 2 + 0.25), DECK * 0.4, BZ + sz * 3.4); ww.rotation.y = sz * sx * 0.35; ww.castShadow = true; g.add(ww);
  }
  // 橋脚の前の木の杭（流れから橋台を守る）
  const pileMat = woodMaterial('#6a5a44', '#3e3428', 460, 1, 1, 3, { roughness: 0.9, clearcoat: 0 });
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8 + (k % 2) * 0.3, 8), pileMat); pl.position.set(CX + sx * (CW / 2 - 0.25), 0.5, BZ - 2.5 + k * 1.0); pl.castShadow = true; g.add(pl); }
  // 水辺の草の株と野の花（左岸）
  const R = rng(461);
  const flowerMats = [0xf4f0e0, 0xf0d040, 0xd8402a, 0xb8a0e0].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  for (let k = 0; k < 60; k++) {
    const x = -16 + R() * (CX - CW / 2 - 1.8 + 16), z = -26 + R() * 34;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05 + R() * 0.04, 8, 6), flowerMats[(R() * 4) | 0]); f.scale.y = 0.5; f.position.set(x, BANK + 0.35 + R() * 0.2, z); g.add(f);
  }
  for (let k = 0; k < 18; k++) { const c = blades(70, [-0.5, 0.5, -0.4, 0.4], 0.9, [0x6a8a2a, 0x8a9a38, 0x4a6a24], 470 + k, { w: 0.016, lean: 0.6 }); c.position.set(CX - CW / 2 - 1.2 - R() * 1.0, BANK * 0.55, -28 + k * 2.1); g.add(c); }
  // 対岸の水際の草と、遠くの丘
  for (let k = 0; k < 14; k++) { const c = blades(60, [-0.6, 0.6, -0.3, 0.3], 0.7, [0x5a8a2a, 0x7aa03a], 480 + k, { w: 0.016 }); c.position.set(CX + CW / 2 + 1.2, BANK, -30 + k * 3); g.add(c); }
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 12, 0, Math.PI * 2, 0, 0.35), groundMaterial([[0, '#7a9a6a'], [1, '#a8b890']], 462, 10, 3)); hill.position.set(-40, -55, -160); hill.scale.set(2.2, 1, 1); g.add(hill);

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

  const bridgeAt = [CX, DECK + 0.25, BZ];
  const P = (name, make, pos, extra = {}) => ({ name, make, type: 'floor', pos, rot: 0, r: 1.6, snapR: 1.4, recenter: true, ...extra });
  const defs = [
    P('左の橋台', () => abutment(-1), [0, 0, 0], { r: 3, snapR: 1.8, scatterY: BANK }),
    P('右の橋台', () => abutment(1), [0, 0, 0], { r: 3, snapR: 1.8, scatterY: BANK }),
    P('左の門柱と腕', () => makeBridge(-1, 'gantry'), bridgeAt, { r: 1.8, scatterY: BANK, needs: ['左の橋台'] }),
    P('右の門柱と腕', () => makeBridge(1, 'gantry'), bridgeAt, { r: 1.8, scatterY: BANK, needs: ['右の橋台'] }),
    P('左の跳ね上げ床', () => makeBridge(-1, 'leaf'), bridgeAt, { r: 2.4, scatterY: BANK, needs: ['左の門柱と腕'] }),
    P('右の跳ね上げ床', () => makeBridge(1, 'leaf'), bridgeAt, { r: 2.4, scatterY: BANK, needs: ['右の門柱と腕'] }),
    P('馬車', () => makeCarriage(), [CX - CW / 2 - 3.6, DECK + 0.25, BZ], { r: 1.4, snapR: 1.1, scatterY: BANK, needs: ['左の橋台'], recenter: false }),
    ...[0, 1, 2, 3].map((i) => P(`ポプラ（${i + 1}）`, () => poplars(i), [CX + CW / 2 + 9, BANK, -28], { r: 1, snapR: 1.0 })),
    ...[0, 1, 2, 3].map((i) => P(`洗濯女（${i + 1}）`, () => washers(i), [CX - CW / 2 - 1.8, BANK - 0.35, -8], { r: 0.5, snapR: 0.7, scatterY: BANK })),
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
