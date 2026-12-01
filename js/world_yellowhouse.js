// 《黄色い家（通り）》（1888年、ファン・ゴッホ美術館）を現実の街角として3Dで作る（写実版）
// 動かない：深い青の空・土の広場と通り・黄色い家と並びの建物（漆喰・雨戸・瓦屋根）・ピンクの日よけ・石のアーチの鉄道橋
// 動かせる（ピース）：汽車・左の木・街灯・道ゆく男・右の人々
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, plasterMaterial, woodMaterial, foliage, personFigure, noiseCanvas, colorize, normalMap } from './world_common.js';

const RAIL = 4.6;           // 鉄道橋の上の高さ
const BR = { x: 18, z: -26, ry: -0.2 }; // 鉄道橋の位置と向き

/** 瓦屋根：横の段と縦の筋で、オレンジのテラコッタ */
function tileMaterial(seed, rx = 2, ry = 2) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#c8622e', '#d8743a', '#b85a28', '#e08848', '#c46a34'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * 32;
    x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px, py, 25, 32);
    const g = hx.createLinearGradient(0, py, 0, py + 32); g.addColorStop(0, '#202020'); g.addColorStop(1, '#f0f0f0');
    hx.fillStyle = g; hx.fillRect(px, py, 25, 32);
    x.fillStyle = 'rgba(60,20,10,0.35)'; x.fillRect(px, py, 1.5, 32); x.fillRect(px, py + 30, 25, 2);
  }
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 2.5, rx, ry), roughness: 0.8 });
}
function stoneMaterial(seed, rx = 4, ry = 1, base = ['#5a6080', '#6a7090', '#4e5474', '#767c9a']) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#2e3048'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  for (let r = 0; r < 6; r++) { let xx = -(r % 2) * 20; while (xx < N) { const w = 34 + R() * 30; x.fillStyle = base[(R() * base.length) | 0]; x.fillRect(xx + 1.5, r * 42.7 + 1.5, w - 3, 39.7); hx.fillStyle = '#ddd'; hx.fillRect(xx + 2, r * 42.7 + 2, w - 4, 38.7); xx += w; } }
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 2.5, rx, ry), roughness: 0.9 });
}

/** 家：漆喰の壁（窓・雨戸・扉は立体）、寄棟の瓦屋根、煙突 */
function house(o, mats) {
  const { w, h, d, wall, shutter, cols = 3, rows = 2, door = false, roofH = 1.4, front = true } = o;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  // 軒の帯
  const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.18, d + 0.3), mats.trim); eave.position.y = h + 0.05; g.add(eave);
  // 寄棟屋根
  const roofGeo = new THREE.ConeGeometry(Math.SQRT2 / 2, 1, 4, 1); roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, mats.tile); roof.scale.set(w + 0.5, roofH, d + 0.5); roof.position.y = h + 0.14 + roofH / 2; roof.castShadow = true; g.add(roof);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), wall); ch.position.set(w * 0.28, h + roofH * 0.7, -d * 0.15); ch.castShadow = true; g.add(ch);
  // 窓・雨戸（正面と左右）
  const sh = new THREE.MeshStandardMaterial({ color: shutter, roughness: 0.6 });
  const faces = [[0, d / 2, 0], [Math.PI / 2, w / 2, 1], [-Math.PI / 2, w / 2, 1]].slice(0, front ? 3 : 1);
  for (const [ry, off, side] of faces) {
    const fw = side ? d : w, fn = side ? Math.max(1, cols - 1) : cols;
    for (let r = 0; r < rows; r++) for (let k = 0; k < fn; k++) {
      if (door && !side && r === 0 && k === Math.floor(fn / 2)) continue;
      const lx = -fw / 2 + (k + 0.5) * (fw / fn), ly = h * (0.3 + r * (0.55 / Math.max(1, rows - 0.6)));
      const win = new THREE.Group(); win.rotation.y = ry;
      const p = new THREE.Vector3(lx, ly, off); p.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); win.position.copy(p);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.15, 0.06), mats.glass); glass.position.z = -0.02; win.add(glass);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.16), mats.trim); sill.position.set(0, -0.62, 0.05); win.add(sill);
      for (const s of [-1, 1]) { const shu = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.15, 0.05), sh); shu.position.set(s * 0.6, 0, 0.06); shu.rotation.y = s * 0.25; shu.castShadow = true; win.add(shu); }
      g.add(win);
    }
  }
  if (door) { const dr = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.3, 0.1), sh); dr.position.set(0, 1.15, d / 2 + 0.02); g.add(dr); const tr = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 0.2), mats.trim); tr.position.set(0, 2.4, d / 2 + 0.05); g.add(tr); }
  return g;
}

function makeTrain(mats) {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.35, metalness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: 0x8a2a1e, roughness: 0.5, metalness: 0.3 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.3, metalness: 0.8 });
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.6, 24), black); boiler.rotation.z = Math.PI / 2; boiler.position.set(-1.6, 1.15, 0); boiler.castShadow = true; g.add(boiler);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 1.3), black); cab.position.set(0.3, 1.3, 0); cab.castShadow = true; g.add(cab);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.5), black); roof.position.set(0.3, 2.15, 0); g.add(roof);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.9, 14), black); stack.position.set(-2.6, 2.0, 0); g.add(stack);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10, 0, 6.29, 0, 1.6), brass); dome.position.set(-1.4, 1.7, 0); g.add(dome);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 1.2), red); frame.position.set(-1.0, 0.55, 0); g.add(frame);
  for (let k = 0; k < 3; k++) for (const z of [-0.62, 0.62]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 20), red); w.rotation.x = Math.PI / 2; w.position.set(-2.3 + k * 0.9, 0.4, z); g.add(w); }
  // 客車3両
  const car = new THREE.MeshStandardMaterial({ color: 0x3a3a48, roughness: 0.5 }), win = mats.glass;
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.4, 1.3), car); c.position.set(2.8 + k * 3.3, 1.15, 0); c.castShadow = true; g.add(c);
    const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.0, 16, 1, false, 0, Math.PI), car); cr.rotation.z = Math.PI / 2; cr.rotation.y = Math.PI / 2; cr.scale.set(1, 1, 0.3); cr.position.set(2.8 + k * 3.3, 1.85, 0); g.add(cr);
    for (let j = 0; j < 4; j++) for (const z of [-0.66, 0.66]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.4), win); w.position.set(2.0 + k * 3.3 + j * 0.55, 1.35, z); w.rotation.y = z > 0 ? 0 : Math.PI; g.add(w); }
    for (const x of [-1, 1]) for (const z of [-0.6, 0.6]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 16), black); wh.rotation.x = Math.PI / 2; wh.position.set(2.8 + k * 3.3 + x * 1.0, 0.35, z); g.add(wh); }
  }
  // 白い蒸気の煙（やわらかい塊）
  const smoke = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 1, transparent: true, opacity: 0.92 });
  const R = rng(511);
  for (let k = 0; k < 9; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + k * 0.08, 2), smoke); s.position.set(-2.6 + k * 0.75, 2.6 + k * 0.22 + R() * 0.2, (R() - 0.5) * 0.4); s.scale.y = 0.75; g.add(s); }
  return g;
}

function makeLamp() {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x24302a, roughness: 0.4, metalness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xf0e4b0, roughness: 0.2, emissive: 0x6a5020, emissiveIntensity: 0.3 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.6, 12), iron); base.position.y = 0.3; g.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 12), iron); post.position.y = 2.0; post.castShadow = true; g.add(post);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 16), iron); ring.rotation.x = Math.PI / 2; ring.position.y = 3.65; g.add(ring);
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.16, 0.55, 6), glass); lan.position.y = 3.95; g.add(lan);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.32, 6), iron); cap.position.y = 4.38; g.add(cap);
  return g;
}

function makeTree() {
  const g = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: 0x6a5440, roughness: 0.95 });
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 4.4, 10), bark); tr.position.y = 2.2; tr.castShadow = true; g.add(tr);
  for (const [a, l] of [[0.6, 1.8], [-0.7, 1.6], [2.2, 1.4]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, l, 7), bark); b.position.set(Math.cos(a) * 0.5, 3.8, Math.sin(a) * 0.5); b.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); g.add(b); }
  const f = foliage([[0, '#2a4a22'], [0.4, '#4a6a2a'], [0.7, '#8a9a3a'], [1, '#c8a040']], 12, 4.2, 3.4, 1.0, 1.6, 521); f.position.y = 3.2; g.add(f);
  return g;
}

function wallMaterials() {
  const W = (stops, seed) => plasterMaterial(stops, seed, 2, 2, { cracks: 4 });
  const yellow = W([[0, '#d8a830'], [0.5, '#ecc244'], [1, '#f6d868']], 541);
  const yellow2 = W([[0, '#cc9c3a'], [0.5, '#dcb048'], [1, '#e8c460']], 542);
  const pink = W([[0, '#c88a78'], [0.5, '#d8a08c'], [1, '#e8b8a4']], 543);
  const pale = W([[0, '#c8c49a'], [0.5, '#d8d4aa'], [1, '#e8e4c0']], 544);
  const green = W([[0, '#a8bc90'], [0.5, '#b8cca0'], [1, '#cadcb4']], 545);
  return { yellow, yellow2, pink, pale, green };
}

/** 日よけ付きの家（左の店） */
function shopHouse(o, mats) {
  const h = house(o, mats);
  const cloth = plasterMaterial([[0, '#d8a8a0'], [0.5, '#e8bab0'], [1, '#f4d0c8']], 546, 1, 1, { cracks: 0 }); cloth.side = THREE.DoubleSide; cloth.roughness = 0.95;
  const aw = new THREE.Mesh(new THREE.BoxGeometry(o.w - 0.6, 0.04, 1.8), cloth); aw.position.set(0, 2.75, o.d / 2 + 0.85); aw.rotation.x = 0.32; aw.castShadow = true; h.add(aw);
  const val = new THREE.Mesh(new THREE.BoxGeometry(o.w - 0.6, 0.35, 0.03), cloth); val.position.set(0, 2.35, o.d / 2 + 1.72); h.add(val);
  return h;
}

/** 鉄道橋：石のアーチの高架（原点は橋の中央の地面） */
function viaduct() {
  const st = stoneMaterial(551, 10, 1), st2 = stoneMaterial(552, 1, 1);
  const bridge = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 0.9, 3.0), st); deck.position.set(10, RAIL - 0.45, 0); deck.castShadow = true; bridge.add(deck);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(46, 0.5, 0.25), st); parapet.position.set(10, RAIL + 0.25, 1.4); bridge.add(parapet);
  for (let k = 0; k < 10; k++) {
    const x = -12 + k * 4.6;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, RAIL - 0.9, 3.0), st2); pier.position.set(x, (RAIL - 0.9) / 2, 0); pier.castShadow = true; bridge.add(pier);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 3.0, 20, 1, true, Math.PI / 2, Math.PI), st2); arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI; arch.position.set(x + 2.3, RAIL - 0.9 - 0.3, 0); arch.scale.set(1, 1, 0.5); bridge.add(arch);
  }
  const rails = new THREE.MeshStandardMaterial({ color: 0x5a5a60, roughness: 0.3, metalness: 0.9 });
  for (const z of [-0.5, 0.5]) { const r = new THREE.Mesh(new THREE.BoxGeometry(46, 0.08, 0.08), rails); r.position.set(10, RAIL + 0.04, z); bridge.add(r); }
  return bridge;
}

function sandPile(mat, s) { const m = new THREE.Mesh(new THREE.SphereGeometry(2.4 * s, 24, 12, 0, 6.29, 0, 1.2), mat); m.scale.y = 0.28; m.receiveShadow = true; m.castShadow = true; const g = new THREE.Group(); g.add(m); return g; }

let groundMat = null;
function makeLand(mats) {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#0c1c72'], [0.3, '#1a3290'], [0.5, '#2e50ae'], [1, '#3a5ab4']], 531, { clouds: 0.25, cloudColor: '#4a6ac4', cloudTop: 0.2, cloudH: 0.3 }));
  // 土の広場（黄土色、踏み固められたムラ）と、通りの轍
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat = groundMaterial([[0, '#b8925a'], [0.35, '#cfa86a'], [0.65, '#dcb87a'], [1, '#e8cc94']], 532, 30, 30));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(5, 46), groundMaterial([[0, '#9a8060'], [0.5, '#b49470'], [1, '#c8aa84']], 533, 2, 10));
  road.rotation.set(-Math.PI / 2, 0, -1.25); road.position.set(10, 0.01, -14); road.receiveShadow = true; g.add(road);
  return g;
}

export async function buildWorldYellowHouse(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const mats = {
    tile: tileMaterial(561, 3, 3),
    trim: new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1e2a40, roughness: 0.1, metalness: 0.2, clearcoat: 1 }),
  };
  const root = new THREE.Group();
  root.add(makeLand(mats));
  root.add(new THREE.HemisphereLight(0xb8ccff, 0xc8a070, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d0, 3.0); sun.position.set(22, 26, 16); sun.target.position.set(0, 0, -10);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 110 });
  root.add(sun, sun.target);

  // 汽車は鉄道橋の上（橋の向きに合わせる）
  const trainPos = new THREE.Vector3(BR.x, RAIL + 0.08, BR.z).add(new THREE.Vector3(4 * Math.cos(BR.ry), 0, -4 * Math.sin(BR.ry)));
  const wm = wallMaterials();
  const H = (name, o, x, z, shop = false) => ({ name, make: () => (shop ? shopHouse : house)(o, mats), type: 'floor', pos: [x, 0, z], rot: 0.25, r: Math.max(o.w, o.d) / 2, snapR: 1.6 });
  const defs = [
    H('黄色い家', { w: 5, h: 6.5, d: 4.5, wall: wm.yellow, shutter: 0x3e8a4e, cols: 3, rows: 2, door: true }, -1.6, -11),
    H('日よけの店', { w: 5, h: 5.2, d: 4.5, wall: wm.yellow2, shutter: 0x6a8a9a, cols: 3, rows: 2, roofH: 1.1 }, -7, -12, true),
    H('ピンクの家', { w: 5, h: 4.6, d: 4.5, wall: wm.pink, shutter: 0x4a7a6a, cols: 2, rows: 2, roofH: 1.0 }, -12.5, -13.2),
    H('奥の高い家', { w: 6, h: 9, d: 5, wall: wm.pale, shutter: 0x7aa0a0, cols: 4, rows: 3, roofH: 1.2 }, 3.6, -16),
    H('右の家（1）', { w: 4, h: 6.5, d: 4, wall: wm.yellow2, shutter: 0x4a7a6a, cols: 2, rows: 2, roofH: 1.0, front: false }, 8.5, -17.5),
    H('右の家（2）', { w: 4, h: 5.9, d: 4, wall: wm.green, shutter: 0x4a7a6a, cols: 2, rows: 2, roofH: 1.0, front: false }, 12.7, -18.9),
    H('右の家（3）', { w: 4, h: 5.3, d: 4, wall: wm.yellow2, shutter: 0x4a7a6a, cols: 2, rows: 2, roofH: 1.0, front: false }, 16.9, -20.3),
    { name: '鉄道橋', make: () => viaduct(), type: 'floor', pos: [BR.x, 0, BR.z], rot: BR.ry, r: 4, snapR: 2.4 },
    { name: '左の砂山', make: () => sandPile(groundMat, 1), type: 'floor', pos: [-6, 0, -1.5], rot: 0, r: 2.4, snapR: 1.2 },
    { name: '右の砂山', make: () => sandPile(groundMat, 0.7), type: 'floor', pos: [5.5, 0, -7], rot: 0, r: 1.7, snapR: 1.2 },
    { name: '汽車', make: () => makeTrain(mats), type: 'floor', pos: trainPos.toArray(), rot: BR.ry, r: 2.5, snapR: 2.2, scatterY: 0, needs: ['鉄道橋'] },
    { name: '左の木', make: () => makeTree(), type: 'floor', pos: [-13, 0, -8.5], rot: 0, r: 1.6, snapR: 1.4 },
    { name: '街灯', make: () => makeLamp(), type: 'floor', pos: [-7.2, 0, -1.5], rot: 0, r: 0.4, snapR: 1.0 },
    { name: '道ゆく男', make: () => personFigure(['#2a2e46', '#1e2030'], 1.76, { hat: '#1a1a22' }), type: 'floor', pos: [1.2, 0, -6.2], rot: -0.5, r: 0.4, snapR: 0.9 },
    { name: '右の人々', make: () => { const g = new THREE.Group(); const a = personFigure(['#e8c050', '#c09030'], 1.7, { skirt: true, bonnet: '#f4f0e0' }); g.add(a); const b = personFigure(['#f0ece0', '#d8d0bc'], 1.74, { skirt: true }); b.position.set(0.8, 0, -0.3); g.add(b); const c = personFigure(['#8a3a2a', '#3a2a2a'], 1.05); c.position.set(1.4, 0, 0.3); g.add(c); const d = personFigure(['#3a5a8a', '#2a2a3a'], 1.66, { hat: '#2a2a30' }); d.position.set(3.0, 0, -0.8); g.add(d); return g; }, type: 'floor', pos: [6.5, 0, -5.5], rot: 0, r: 1.5, snapR: 1.2 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(52, 91.5 / 72, 0.1, 400);
  cam.position.set(0.5, 1.8, 9); cam.lookAt(2.2, 4.0, -12); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x2546a8);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    bounds: { x0: -18, x1: 30, z0: -30, z1: 8 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -18, x1: 20, z0: -9, zMax: 5, gap: 2.0, minHome: 3 }),
    aspect: 91.5 / 72, bg: 0x2546a8, lift: 2, pivotDist: 10,
    camBox: { x0: -22, x1: 30, y0: 1.2, y1: 20, z0: -32, z1: 16 },
    freeTarget: new THREE.Vector3(0, 1.5, -6), playOffset: new THREE.Vector3(2, 7, 14), freeMaxDist: 30,
  };
}
