// 《星月夜》（1889年、ニューヨーク近代美術館）を現実の夜景として3Dで作る（最終作）
// 動かない：星と三日月の夜空・光る雲の帯・青い丘・地面
// 動かせる（ピース）：糸杉2本・教会・家並み4つ・木立3つ
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, glowSprite, foliage, plasterMaterial, noiseCanvas, colorize } from './world_common.js';

function cypress(h, w, seed) {
  const R = rng(seed);
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.06, w * 0.12, h * 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.9 }));
  trunk.position.y = h * 0.15; g.add(trunk);
  const n = Math.round(h * 2);
  for (let k = 0; k < n; k++) {
    const t = k / n, y = h * (0.06 + t * 0.92);
    const r = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)), 0.8) * (1 - t * 0.6) * (0.8 + R() * 0.4);
    const f = foliage([[0, '#0c1a14'], [0.5, '#1a2e1e'], [0.8, '#2a3e24'], [1, '#4a5a2e']], 3, r * 1.2, r * 0.4, r * 0.55, r * 0.9, seed * 10 + k);
    f.position.set((R() - 0.5) * r * 0.5, y, (R() - 0.5) * r * 0.5);
    g.add(f);
  }
  return g;
}

/** 家：壁・屋根・灯りのともる窓 */
function house(w, h, d, wallMat, roofMat, winMat, R) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); b.position.y = h / 2; b.castShadow = true; b.receiveShadow = true; g.add(b);
  const s = new THREE.Shape(); s.moveTo(-w / 2 - 0.15, 0); s.lineTo(w / 2 + 0.15, 0); s.lineTo(0, h * 0.45); s.closePath();
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d + 0.3, bevelEnabled: false }), roofMat); roof.position.set(0, h, -(d + 0.3) / 2); roof.castShadow = true; g.add(roof);
  for (let k = 0; k < 2; k++) if (R() < 0.7) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.45), winMat); win.position.set((k - 0.5) * w * 0.5, h * 0.55, d / 2 + 0.01); g.add(win); }
  return g;
}
function village(n, spread, seed, m, part = -1) {
  const g = new THREE.Group(); const R = rng(seed);
  for (let k = 0; k < n; k++) {
    const hs = house(1.6 + R() * 1.4, 1.6 + R() * 1.4, 1.6 + R() * 1.2, m.walls[(R() * m.walls.length) | 0], m.roof, m.win, R);
    hs.position.set((R() - 0.5) * spread, 0, (R() - 0.5) * spread * 0.6); hs.rotation.y = (R() - 0.5) * 0.5;
    if (part < 0 || (k < n / 2 ? 0 : 1) === part) g.add(hs);
  }
  return g;
}
function church(m, part = 'all') {
  const g = new THREE.Group(); const W = (k) => part === 'all' || part === k;
  const nave = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3, 5), m.walls[0]); nave.position.set(0, 1.5, -1); nave.castShadow = true; if (W('nave')) g.add(nave);
  const s = new THREE.Shape(); s.moveTo(-1.35, 0); s.lineTo(1.35, 0); s.lineTo(0, 1.4); s.closePath();
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 5.2, bevelEnabled: false }), m.roof); roof.position.set(0, 3, -3.6); if (W('nave')) g.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1.3, 5, 1.3), m.walls[0]); tower.position.set(0, 2.5, 1.6); tower.castShadow = true; if (W('tower')) g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6.5, 4), m.spire); spire.rotation.y = Math.PI / 4; spire.position.set(0, 8.2, 1.6); spire.castShadow = true; if (W('spire')) g.add(spire);
  return g;
}
function grove(n, spread, h, seed, stops) {
  const g = new THREE.Group(); const R = rng(seed);
  for (let k = 0; k < n; k++) {
    const t = new THREE.Group(); t.position.set((R() - 0.5) * spread, 0, (R() - 0.5) * spread * 0.6);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, h * 0.45, 7), new THREE.MeshStandardMaterial({ color: 0x2a2420 })); tr.position.y = h * 0.22; t.add(tr);
    const f = foliage(stops, 4, h * 0.5, h * 0.45, h * 0.18, h * 0.3, seed * 7 + k); f.position.y = h * 0.4; t.add(f);
    g.add(t);
  }
  return g;
}

function moonSprite() {
  const [c, x] = cnv(256, 256);
  x.fillStyle = '#f8d860'; x.beginPath(); x.arc(128, 128, 90, 0, 7); x.fill();
  x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(170, 100, 82, 0, 7); x.fill();
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false }));
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#081040'], [0.3, '#142a78'], [0.48, '#2a4aa0'], [0.52, '#1a2a60'], [1, '#080c1c']], 301, { clouds: 0.5, cloudColor: '#7a9ad8', cloudTop: 0.22, cloudH: 0.28 }));
  // 星（点）と、光の輪をまとった大きな星
  const R = rng(302), pos = [];
  for (let k = 0; k < 1200; k++) { const th = R() * Math.PI * 2, ph = R() * 1.2, r = 150; pos.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.9 + 4, Math.sin(th) * Math.sin(ph) * r); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff6dc, size: 1.6, sizeAttenuation: false, fog: false })));
  for (const [x, y, s] of [[-40, 52, 7], [-22, 60, 6], [-6, 44, 5], [12, 58, 6], [26, 48, 5], [-30, 36, 5], [6, 34, 4], [-14, 30, 4], [34, 38, 4], [20, 28, 3.5]]) {
    const halo = glowSprite(0xd8e8f8, s * 2.2, 0.55); halo.position.set(x, y, -100); g.add(halo);
    const core = glowSprite(0xfff0a0, s * 0.8, 1); core.position.set(x, y, -99); g.add(core);
  }
  const mh = glowSprite(0xf8e090, 30, 0.7); mh.position.set(48, 58, -100); g.add(mh);
  const moon = moonSprite(); moon.scale.set(12, 12, 1); moon.position.set(48, 58, -99); g.add(moon);
  // 地面と青い丘
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMaterial([[0, '#2a3e52'], [0.5, '#3e5a66'], [1, '#5a7a74']], 303, 30, 30));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const hp = new THREE.PlaneGeometry(280, 60, 140, 30), p = hp.attributes.position;
  const ridge = (x) => 7 + Math.sin(x * 0.04 + 0.5) * 4 + Math.sin(x * 0.11) * 2 + Math.max(0, x * 0.06);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), v = (p.getY(i) + 30) / 60; p.setY(i, Math.max(0, v * ridge(x))); p.setZ(i, -v * 20); }
  hp.computeVertexNormals();
  const hills = new THREE.Mesh(hp, new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(256, 304), [[0, '#1e2e66'], [0.5, '#2e4482'], [1, '#4a62a0']]), 8, 2), roughness: 1 }));
  hills.position.set(0, 0, -52); g.add(hills);
  return g;
}

export async function buildWorldStarry(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0x6a88e0, 0x3a4a5a, 1.5));
  const moonL = new THREE.DirectionalLight(0xc8d4ff, 1.8); moonL.position.set(30, 40, -10); moonL.target.position.set(0, 0, -15);
  moonL.castShadow = true; moonL.shadow.mapSize.set(2048, 2048); Object.assign(moonL.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  root.add(moonL, moonL.target);

  const m = {
    walls: [plasterMaterial([[0, '#5a6a8a'], [1, '#8a98b0']], 311, 1, 1, { cracks: 1 }), plasterMaterial([[0, '#3a4a6a'], [1, '#5a6a88']], 312, 1, 1, { cracks: 1 }), plasterMaterial([[0, '#6a7088'], [1, '#9aa0b0']], 313, 1, 1, { cracks: 1 })],
    roof: new THREE.MeshStandardMaterial({ color: 0x2a3050, roughness: 0.8 }),
    spire: new THREE.MeshStandardMaterial({ color: 0x3a4a70, roughness: 0.6 }),
    win: new THREE.MeshStandardMaterial({ color: 0xf8c850, emissive: 0xf0a830, emissiveIntensity: 1.4 }),
  };
  const dark = [[0, '#0e1a1e'], [0.5, '#1a2e2e'], [1, '#2e4a3a']];
  const defs = [
    { name: '大きな糸杉', make: () => cypress(17, 3, 321), type: 'floor', pos: [-7, 0, -1], rot: 0, r: 2.2, snapR: 1.6 },
    { name: '小さな糸杉', make: () => cypress(9, 1.7, 322), type: 'floor', pos: [-3.8, 0, -3], rot: 0, r: 1.4, snapR: 1.3 },
    { name: '教会の身廊', make: () => church(m, 'nave'), type: 'floor', pos: [3, 0, -24], rot: 0.15, r: 1.6, snapR: 1.4, recenter: true },
    { name: '教会の塔', make: () => church(m, 'tower'), type: 'floor', pos: [3, 0, -24], rot: 0.15, r: 0.8, snapR: 1.2, recenter: true },
    { name: '教会の尖塔', make: () => church(m, 'spire'), type: 'floor', pos: [3, 0, -24], rot: 0.15, r: 0.8, snapR: 1.2, recenter: true, needs: ['教会の塔'] },
    { name: '左の家並み（1）', make: () => village(5, 7, 331, m, 0), type: 'floor', pos: [-2.5, 0, -22], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '左の家並み（2）', make: () => village(5, 7, 331, m, 1), type: 'floor', pos: [-2.5, 0, -22], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '中央の家並み（1）', make: () => village(6, 8, 332, m, 0), type: 'floor', pos: [8, 0, -21], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '中央の家並み（2）', make: () => village(6, 8, 332, m, 1), type: 'floor', pos: [8, 0, -21], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '右の家並み（1）', make: () => village(5, 7, 333, m, 0), type: 'floor', pos: [15, 0, -26], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '右の家並み（2）', make: () => village(5, 7, 333, m, 1), type: 'floor', pos: [15, 0, -26], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '奥の家並み（1）', make: () => village(5, 8, 334, m, 0), type: 'floor', pos: [5, 0, -32], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '奥の家並み（2）', make: () => village(5, 8, 334, m, 1), type: 'floor', pos: [5, 0, -32], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: '手前の木立', make: () => grove(4, 5, 4, 341, dark), type: 'floor', pos: [12, 0, -13], rot: 0, r: 2.5, snapR: 1.6 },
    { name: '村の木立', make: () => grove(5, 7, 3.5, 342, dark), type: 'floor', pos: [-1, 0, -30], rot: 0, r: 3, snapR: 1.8 },
    { name: 'オリーブの林', make: () => grove(5, 8, 3, 343, [[0, '#1a2a3a'], [0.5, '#2e4a52'], [1, '#4a6a6a']]), type: 'floor', pos: [20, 0, -18], rot: 0, r: 3, snapR: 1.8 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(56, 92.1 / 73.7, 0.1, 500);
  cam.position.set(1, 5.5, 12); cam.lookAt(4, 9, -30); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x142a78);

  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    bounds: { x0: -24, x1: 30, z0: -40, z1: 10 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -14, x1: 26, z0: -18, zMax: 5, gap: 2.6, minHome: 4 }),
    aspect: 92.1 / 73.7, bg: 0x142a78, lift: 2, pivotDist: 14,
    camBox: { x0: -30, x1: 36, y0: 1.5, y1: 26, z0: -44, z1: 24 },
    freeTarget: new THREE.Vector3(4, 1, -10), playOffset: new THREE.Vector3(1, 10, 18), freeMaxDist: 46,
  };
}
