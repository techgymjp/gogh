// 《オーヴェルの教会》（1890年）を現実の風景として3Dで作る
// 動かない：紺色の空・草地・二股の小道・教会 / 動かせる（ピース）：歩く女性・右の茂み・左の木立・手前の花（左・右）
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, brushed, M, box, cyl, makePieces, finishWorld, scatterFloor } from './world_common.js';

const CZ = -18; // 教会の中心

function skyTex() {
  const [c, x] = cnv(1024, 512); const R = rng(91);
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0e1a66'); g.addColorStop(0.5, '#1c3290'); g.addColorStop(1, '#2c4cac');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512); x.lineCap = 'round';
  for (let k = 0; k < 3200; k++) { const px = R() * 1024, py = R() * 380, a = R() * 6.28; x.strokeStyle = ['#2a48b0', '#0a1450', '#3a5ac0', '#14247a'][(R() * 4) | 0]; x.globalAlpha = 0.4; x.lineWidth = 4 + R() * 5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * 22, py + Math.sin(a) * 22); x.stroke(); }
  x.globalAlpha = 1; return tex(c);
}

/** 教会の壁：紫がかった青の筆跡に、尖ったアーチ窓 */
function churchWall(cols, seed) {
  const c = brushed(256, 256, '#4c4aa0', ['#5a56b0', '#3a3a8a', '#6a64b8', '#2e2e78', '#e08a3a'], Math.PI / 2, 900, 22, 6, seed);
  const x = c.getContext('2d');
  for (let k = 0; k < cols; k++) {
    const wx = (k + 0.5) * (256 / cols);
    x.fillStyle = '#10205a'; x.strokeStyle = '#e8a050'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(wx - 14, 200); x.lineTo(wx - 14, 110); x.quadraticCurveTo(wx, 70, wx + 14, 110); x.lineTo(wx + 14, 200); x.closePath(); x.fill(); x.stroke();
  }
  return tex(c);
}

function materials() {
  return {
    sky: new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide }),
    grass: M({ map: tex(brushed(512, 512, '#3e7a34', ['#4a8a3c', '#2a6a2a', '#8ab040', '#d8d040', '#6aa040'], -0.6, 3400, 24, 7, 92), 10, 10) }),
    path: M({ map: tex(brushed(256, 256, '#dca878', ['#e8b888', '#c87a5a', '#f0d0a0', '#b88a68'], Math.PI / 2, 1200, 26, 7, 93), 1, 6) }),
    wall: M({ map: churchWall(3, 94), roughness: 0.9 }),
    wall2: M({ map: churchWall(2, 95), roughness: 0.9 }),
    tower: M({ map: churchWall(1, 96), roughness: 0.9 }),
    roof: M({ map: tex(brushed(128, 128, '#d87a3a', ['#e88a48', '#b85a2a', '#f09a50'], 0.4, 400, 18, 5, 97)) }),
    skin: M({ color: 0xe0b090 }), dress: M({ color: 0x2a3a8a }), bonnet: M({ color: 0xf4f0e8 }),
    bush: M({ map: tex(brushed(128, 128, '#2a5a30', ['#3a7a3a', '#1a4a2a', '#5a9a40'], 0.8, 600, 12, 5, 98)) }),
    trunk: M({ color: 0x5a4a3a }), leaves: M({ map: tex(brushed(128, 128, '#2a4a3a', ['#3a6a3a', '#1a3a2a', '#4a7a4a'], 0.5, 600, 12, 5, 99)) }),
    stem: M({ color: 0x4a8a3a }),
    petals: [0xf8f4e0, 0xf0d040, 0xffffff, 0xe8c030].map((c) => M({ color: c, roughness: 0.7 })),
  };
}

/** 切妻屋根（棟がz方向） */
function gableRoof(w, len, h, mat) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}

function makeChurch(m, part = 'all') {
  const g = new THREE.Group(); g.position.set(0, 0, CZ);
  const want = (k) => part === 'all' || part === k;
  // 身廊（奥へのびる）
  if (want('nave')) { g.add(box(7, 9, 14, m.wall, 0, 4.5, -5));
  const navRoof = gableRoof(7.6, 14.4, 3.2, m.roof); navRoof.position.set(0, 9, -5); g.add(navRoof); }
  // 翼廊（左右へのびる）
  if (want('transept')) { g.add(box(18, 8, 4, m.wall2, 0, 4, 0));
  const trRoof = gableRoof(4.6, 18.4, 2.6, m.roof); trRoof.rotation.y = Math.PI / 2; trRoof.position.set(0, 8, 0); g.add(trRoof); }
  // 後陣（手前の丸い部分）
  if (want('apse')) { const apse = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 7, 10, 1, false, -Math.PI / 2, Math.PI), m.wall); apse.position.set(0, 3.5, 2); apse.castShadow = true; g.add(apse);
  const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(3.7, 2.8, 10, 1, false, -Math.PI / 2, Math.PI), m.roof); apseRoof.position.set(0, 8.4, 2); g.add(apseRoof); }
  // 鐘楼と屋根
  if (want('tower')) g.add(box(4, 7, 4, m.tower, 0, 12.5, -2));
  if (want('spire')) { const spire = new THREE.Mesh(new THREE.ConeGeometry(3.0, 3.6, 4), m.roof); spire.rotation.y = Math.PI / 4; spire.position.set(0, 17.8, -2); spire.castShadow = true; g.add(spire); }
  return g;
}

function makeLand(m) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), m.sky));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), m.grass); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  // 二股の小道：手前から伸びて、教会の前で左右へ分かれる
  const strip = (len, w, x, z, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, len), m.path); p.rotation.set(-Math.PI / 2, 0, ry); p.position.set(x, 0.02, z); p.receiveShadow = true; g.add(p); };
  strip(16, 2.4, 0, 2, 0);
  strip(18, 2.0, -7.5, -10, -0.95);
  strip(18, 2.0, 7.5, -10, 0.95);
  return g;
}

function woman(m) {
  const g = new THREE.Group();
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.05, 16), m.dress); skirt.position.y = 0.52; skirt.castShadow = true; g.add(skirt);
  g.add(cyl(0.16, 0.22, 0.55, m.dress, 0, 1.25, 0, 12));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), m.skin); head.position.y = 1.65; head.castShadow = true; g.add(head);
  const bonnet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.bonnet); bonnet.position.y = 1.68; g.add(bonnet);
  g.add(cyl(0.26, 0.26, 0.02, m.bonnet, 0, 1.68, 0, 16));
  return g;
}

function blobs(mat, n, spread, h, rMin, rMax, seed) {
  const g = new THREE.Group(); const R = rng(seed);
  for (let k = 0; k < n; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rMin + R() * (rMax - rMin), 14, 10), mat); s.position.set((R() - 0.5) * spread, h * (0.4 + R() * 0.6), (R() - 0.5) * spread * 0.6); s.castShadow = true; g.add(s); }
  return g;
}

function trees(m, only = -1) {
  const g = new THREE.Group(); const R = rng(101);
  for (const [i, [x, z, h]] of [[0, 0, 6], [2.2, -1, 5], [-2, 0.8, 5.5]].entries()) {
    if (only >= 0 && i !== only) { for (let k = 0; k < 6; k++) { R(); R(); R(); R(); } continue; }
    const t = new THREE.Group(); t.position.set(x, 0, z);
    t.add(cyl(0.15, 0.25, h * 0.55, m.trunk, 0, h * 0.27, 0, 8));
    for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.9 + R() * 0.6, 12, 10), m.leaves); s.position.set((R() - 0.5) * 1.6, h * 0.6 + R() * h * 0.35, (R() - 0.5) * 1.4); s.castShadow = true; t.add(s); }
    g.add(t);
  }
  return g;
}

function flowers(m, seed) {
  const g = new THREE.Group(); const R = rng(seed);
  for (let k = 0; k < 40; k++) {
    const x = (R() - 0.5) * 2.4, z = (R() - 0.5) * 1.6, h = 0.25 + R() * 0.35;
    g.add(cyl(0.008, 0.01, h, m.stem, x, h / 2, z, 5));
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.06 + R() * 0.04, 10, 8), m.petals[(R() * 4) | 0]); f.scale.y = 0.5; f.position.set(x, h, z); f.castShadow = true; g.add(f);
  }
  for (let k = 0; k < 8; k++) { const t = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), m.bush); t.scale.y = 0.5; t.position.set((R() - 0.5) * 2.2, 0.08, (R() - 0.5) * 1.4); g.add(t); }
  return g;
}

export async function buildWorldAuvers(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const root = new THREE.Group();
  root.add(makeLand(m));
  root.add(new THREE.HemisphereLight(0xb8c8ff, 0x6a8a3a, 1.3));
  const sun = new THREE.DirectionalLight(0xffe8c0, 2.8); sun.position.set(-15, 20, 25); sun.target.position.set(0, 0, -12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
  root.add(sun, sun.target);

  const C = (name, part, extra = {}) => ({ name, make: () => makeChurch(m, part), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2.5, snapR: 1.6, recenter: true, ...extra });
  const defs = [
    C('身廊', 'nave', { r: 3.5 }),
    C('翼廊', 'transept', { r: 4, needs: ['身廊'] }),
    C('後陣', 'apse', { needs: ['翼廊'] }),
    C('鐘楼', 'tower', { r: 2, needs: ['身廊'] }),
    C('尖塔の屋根', 'spire', { r: 1.6, snapR: 1.2, needs: ['鐘楼'] }),
    ...[0, 1, 2].map((i) => ({ name: `左の木（${i + 1}）`, make: () => trees(m, i), type: 'floor', pos: [-12, 0, -16], rot: 0, r: 1.2, snapR: 1.3, recenter: true })),
    { name: '右の茂み', make: () => blobs(m.bush, 9, 3.6, 2.2, 0.7, 1.2, 102), type: 'floor', pos: [10.5, 0, -11], rot: 0, r: 1.8, snapR: 1.5 },
    { name: '歩く女性', make: () => woman(m), type: 'floor', pos: [-4.2, 0, -4.5], rot: 0.7, r: 0.5, snapR: 1.0 },
    { name: '手前の花（左）', make: () => flowers(m, 103), type: 'floor', pos: [-3.6, 0, 3.2], rot: 0, r: 1.2, snapR: 1.0 },
    { name: '手前の花（右）', make: () => flowers(m, 104), type: 'floor', pos: [3.8, 0, 2.6], rot: 0, r: 1.2, snapR: 1.0 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：小道の手前から、教会の後陣を見上げる
  const cam = new THREE.PerspectiveCamera(56, 74 / 94, 0.1, 400);
  cam.position.set(0, 1.7, 10); cam.lookAt(0, 6.5, -16); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x1c3290);

  return {
    kind: 'place', free: true, root, cam, pieces, preview,
    bounds: { x0: -20, x1: 20, z0: -26, z1: 8 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -16, x1: 16, z0: -10, zMax: 5, gap: 2.0, minHome: 3 }),
    aspect: 74 / 94, bg: 0x1c3290, lift: 1.5, pivotDist: 10,
    camBox: { x0: -24, x1: 24, y0: 1.2, y1: 22, z0: -32, z1: 18 },
    freeTarget: new THREE.Vector3(0, 1.5, -4), playOffset: new THREE.Vector3(2, 7, 14), freeMaxDist: 32,
  };
}
