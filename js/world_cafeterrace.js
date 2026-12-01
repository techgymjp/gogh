// 《夜のカフェテラス》（1888年、クレラー＝ミュラー美術館）を現実の夜の街角として3Dで作る
// 動かない：石畳・カフェの黄色い壁と大きな日よけ・テラスの床・青い家並み・壁のランタン・星空
// 動かせる（ピース）：テーブル3組・給仕・道ゆく人々・馬車・右の木
import * as THREE from 'three';
import { rng } from './painter.js';
import { makePieces, finishWorld, scatterFloor, skyDome, cobbleMaterial, plasterMaterial, woodMaterial, glowSprite, personFigure, foliage } from './world_common.js';

const CAFE_X = -4.2;   // カフェの壁（左）
const RIGHT_X = 6.5;   // 右の家並み

function cafeTable(seed, part = 'all') {
  const g = new THREE.Group(); const R = rng(seed);
  const T = part !== 'chairs', C = part !== 'table';
  const marble = new THREE.MeshPhysicalMaterial({ color: 0xf0ece0, roughness: 0.25, clearcoat: 0.6 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.6 });
  if (T) { const top = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 28), marble); top.position.y = 0.74; top.castShadow = true; g.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.72, 10), iron); leg.position.y = 0.36; g.add(leg);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.04, 16), iron); foot.position.y = 0.02; g.add(foot); }
  const wood = new THREE.MeshStandardMaterial({ color: 0xa8703a, roughness: 0.6 });
  for (const a of [0.4, 2.6]) {
    const c = new THREE.Group(); c.position.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); c.rotation.y = -a + Math.PI / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.4), wood); seat.position.y = 0.45; c.add(seat);
    for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.45, 6), wood); l.position.set(x, 0.22, z); c.add(l); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.03), wood); back.position.set(0, 0.68, -0.19); c.add(back);
    c.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (C) g.add(c);
  }
  if (T && R() < 0.7) { const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 10), new THREE.MeshPhysicalMaterial({ color: 0xe8f0e0, roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.6 })); gl.position.set(0.1, 0.82, 0.05); g.add(gl); }
  return g;
}

function carriage() {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.7 }), horse = new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.6), dark); body.position.set(0, 1.1, 0); body.castShadow = true; g.add(body);
  for (const [x, z] of [[-0.6, 0.55], [0.6, 0.55], [-0.6, -0.55], [0.6, -0.55]]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 6, 20), dark); w.rotation.y = Math.PI / 2; w.position.set(x, 0.4, z); g.add(w); }
  const h = new THREE.Group(); h.position.set(0, 0, -1.8);
  const hb = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.9, 4, 10), horse); hb.rotation.x = Math.PI / 2; hb.position.y = 1.1; h.add(hb);
  for (const [x, z] of [[-0.15, -0.35], [0.15, -0.35], [-0.15, 0.35], [0.15, 0.35]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.9, 6), horse); l.position.set(x, 0.45, z); h.add(l); }
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 4, 8), horse); neck.position.set(0, 1.5, -0.65); neck.rotation.x = -0.6; h.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.45), horse); head.position.set(0, 1.72, -0.95); h.add(head);
  h.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(h);
  return g;
}

function facade(len, h, mat, winMat, seed, x, faceDir) {
  // x に建つ壁（faceDir = +1 なら +x 向き）
  const g = new THREE.Group(); const R = rng(seed);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(len, h), mat); wall.rotation.y = faceDir * Math.PI / 2; wall.position.set(x, h / 2, -len / 2 + 4); wall.receiveShadow = true; g.add(wall);
  for (let k = 0; k < len / 2.2; k++) for (let r = 0; r < Math.floor(h / 2.6); r++) {
    if (R() < 0.45) continue;
    const lit = R() < 0.4;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), lit ? winMat : new THREE.MeshStandardMaterial({ color: 0x18203a, roughness: 0.4 }));
    w.rotation.y = faceDir * Math.PI / 2; w.position.set(x + faceDir * 0.02, 1.8 + r * 2.6, 4 - 1.2 - k * 2.2); g.add(w);
  }
  return g;
}

let blue = null, winMat = null;
function awning() {
  const g = new THREE.Group();
  const awnMat = new THREE.MeshStandardMaterial({ color: 0xf0c030, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x806010, emissiveIntensity: 0.45 });
  const awn = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 13), awnMat); awn.position.set(CAFE_X + 1.6, 3.9, -6.5); awn.rotation.z = -0.22; awn.castShadow = true; g.add(awn);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 13), awnMat); valance.position.set(CAFE_X + 3.25, 3.3, -6.5); g.add(valance);
  return g;
}
function terraceFloor() {
  const g = new THREE.Group();
  const terrace = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 13), woodMaterial('#e09a3a', '#b0682a', 255, 3, 1, 6)); terrace.position.set(CAFE_X + 1.6, 0.06, -6.5); terrace.receiveShadow = true; g.add(terrace);
  return g;
}
function lantern() {
  const g = new THREE.Group();
  const lan = glowSprite(0xffe080, 2.6, 1); lan.position.set(CAFE_X + 0.6, 3.1, -2.4); g.add(lan);
  const lanBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0xffe090, emissive: 0xffc040, emissiveIntensity: 2 })); lanBody.position.copy(lan.position); g.add(lanBody);
  return g;
}
function endBuilding() {
  const g = new THREE.Group();
  const end = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), blue); end.position.set(1, 7, -31); g.add(end);
  for (let k = 0; k < 6; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), winMat); w.position.set(-3 + k * 1.6, 2 + (k % 2) * 2.4, -30.98); g.add(w); }
  return g;
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#0c1850'], [0.3, '#16287a'], [0.5, '#2a46a0'], [1, '#101830']], 251, {}));
  // 大きく光る星
  const R = rng(252);
  for (let k = 0; k < 14; k++) { const x = 0 + (R() - 0.3) * 40, y = 22 + R() * 30, z = -60 - R() * 20; const s = glowSprite(0xf8f0c0, 3 + R() * 3, 0.85); s.position.set(x, y, z); g.add(s); const c = glowSprite(0xffffff, 0.8, 1); c.position.set(x, y, z + 0.5); g.add(c); }
  // 石畳の通り
  const street = new THREE.Mesh(new THREE.PlaneGeometry(40, 80), cobbleMaterial([[0, '#7a74a8'], [0.3, '#8c84b4'], [0.6, '#9a8ab0'], [1, '#b0a0b8']], 253, 14, 28));
  street.rotation.x = -Math.PI / 2; street.position.set(1, 0, -20); street.receiveShadow = true; g.add(street);
  // カフェ：黄色い壁（明かりで照らされる）、大きな日よけ、テラスの床
  const yellow = plasterMaterial([[0, '#c89a2a'], [0.5, '#e0b440'], [1, '#f0cc5a']], 254, 4, 2);
  yellow.emissive = new THREE.Color(0x6a4a10); yellow.emissiveIntensity = 0.35;
  const cafe = new THREE.Mesh(new THREE.PlaneGeometry(30, 11), yellow); cafe.rotation.y = Math.PI / 2; cafe.position.set(CAFE_X, 5.5, -11); cafe.receiveShadow = true; g.add(cafe);
  for (let k = 0; k < 4; k++) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.4), new THREE.MeshStandardMaterial({ color: 0xe8a030, emissive: 0xc07010, emissiveIntensity: 0.8 })); d.rotation.y = Math.PI / 2; d.position.set(CAFE_X + 0.02, 1.2, -1 - k * 3.2); g.add(d); }
  // テラスを照らす暖かい光
  for (const z of [-2.5, -6.5, -10.5]) { const l = new THREE.PointLight(0xffc860, 18, 12, 2); l.position.set(CAFE_X + 1.6, 3.1, z); l.castShadow = z === -6.5; g.add(l); }
  // 右の家並み（夜の青）と、通りの奥の家
  blue = plasterMaterial([[0, '#1e2a52'], [0.5, '#2a3a66'], [1, '#3a4a7a']], 256, 5, 2, { cracks: 2 });
  winMat = new THREE.MeshStandardMaterial({ color: 0xf8c050, emissive: 0xf0a030, emissiveIntensity: 1.2 });
  g.add(facade(34, 12, blue, winMat, 257, RIGHT_X, -1));
  const shop = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), winMat); shop.rotation.y = -Math.PI / 2; shop.position.set(RIGHT_X - 0.02, 1.4, -9); g.add(shop);
  return g;
}

export async function buildWorldCafeTerrace(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0x4a62b8, 0x2a2430, 1.0));
  const moon = new THREE.DirectionalLight(0x8aa0ff, 0.8); moon.position.set(15, 25, 10); moon.target.position.set(0, 0, -8); root.add(moon, moon.target);

  const defs = [
    { name: '日よけ', make: () => awning(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: 'テラスの床', make: () => terraceFloor(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2, snapR: 1.2, recenter: true },
    { name: 'ランタン', make: () => lantern(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 0.6, snapR: 0.8, recenter: true },
    { name: '通りの奥の建物', make: () => endBuilding(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 4, snapR: 2.4, recenter: true },
    ...[['手前', 261, [-2.6, 0.12, -2.2], 0.3], ['中ほど', 262, [-2.0, 0.12, -5.4], -0.4], ['奥', 263, [-2.8, 0.12, -9.2], 0.8]].flatMap(([n, sd, pos, rot]) => [
      { name: `${n}のテーブル`, make: () => cafeTable(sd, 'table'), type: 'floor', pos, rot, r: 0.5, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
      { name: `${n}の椅子`, make: () => cafeTable(sd, 'chairs'), type: 'floor', pos, rot, r: 0.7, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
    ]),
    { name: '給仕', make: () => personFigure(['#f2eee4', '#2a2a30'], 1.72, {}), type: 'floor', pos: [-1.6, 0.12, -7.2], rot: 0.4, r: 0.4, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
    { name: '帽子の紳士', make: () => personFigure(['#3a3048', '#24202e'], 1.75, { hat: '#1e1a24' }), type: 'floor', pos: [2.6, 0, -13], rot: 0, r: 0.4, snapR: 0.7 },
    { name: '赤い服の婦人', make: () => personFigure(['#6a3a3a', '#4a2a2a'], 1.62, { skirt: true }), type: 'floor', pos: [3.2, 0, -12.7], rot: 0, r: 0.4, snapR: 0.7 },
    { name: '青い服の男', make: () => personFigure(['#2a3a5a', '#1e2a3a'], 1.7), type: 'floor', pos: [4.2, 0, -13.6], rot: 0, r: 0.4, snapR: 0.7 },
    { name: '馬車', make: () => carriage(), type: 'floor', pos: [3.8, 0, -21], rot: 0.2, r: 1.4, snapR: 1.2 },
    { name: '右の木', make: () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 4, 8), new THREE.MeshStandardMaterial({ color: 0x3a2e24 })); t.position.y = 2; t.castShadow = true; g.add(t); const f = foliage([[0, '#1a3a2a'], [0.5, '#2a5a3a'], [1, '#4a7a4a']], 8, 3.2, 3.2, 0.8, 1.3, 264); f.position.y = 2.6; g.add(f); return g; }, type: 'floor', pos: [5.4, 0, 1.2], rot: 0, r: 1.6, snapR: 1.2 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(58, 65.3 / 80.7, 0.1, 400);
  cam.position.set(0.8, 1.7, 7.5); cam.lookAt(0.2, 4.2, -20); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x16287a);

  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    bounds: { x0: CAFE_X + 0.4, x1: RIGHT_X - 0.4, z0: -28, z1: 6 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -3.5, x1: 5.8, z0: -16, zMax: 5, gap: 1.0, minHome: 2.2 }),
    aspect: 65.3 / 80.7, bg: 0x16287a, lift: 1, pivotDist: 8,
    camBox: { x0: CAFE_X + 0.4, x1: RIGHT_X - 0.4, y0: 1.2, y1: 6.5, z0: -28, z1: 14 },
    freeTarget: new THREE.Vector3(0.5, 1, -6), playOffset: new THREE.Vector3(1.2, 4.5, 12), freeMaxDist: 26,
  };
}
