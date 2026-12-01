// 《ローヌ川の星月夜》（1888年、オルセー美術館）を現実の夜景として3Dで作る
// 動かない：星空（北斗七星）・川・対岸の町とガス灯・水面に映る灯り・手前の岸
// 動かせる（ピース）：帆柱の小舟・小舟・岸の小舟・恋人たち・係留杭・岸辺の草むら
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, blades, glowSprite, personFigure, woodMaterial, noiseCanvas, colorize } from './world_common.js';

const BANK = 0.4;     // 手前の岸の高さ（水面は0）
const FAR = -46;      // 対岸

function streakTex() { // 水面の灯りの映り込み（縦長で、手前ほど薄く、ゆらぐ）
  const [c, x] = cnv(64, 512); const R = rng(201);
  for (let y = 0; y < 512; y += 2) { const a = Math.pow(1 - y / 512, 0.8) * (0.55 + R() * 0.45); const w = 14 + R() * 40; x.fillStyle = `rgba(255,${160 + R() * 50},${30 + R() * 40},${a})`; x.fillRect(32 - w / 2 + (R() - 0.5) * 12, y, w, 2); }
  return tex(c);
}

function boat(colHull, colRim, mast, seed) {
  const g = new THREE.Group();
  const shape = (w) => { const s = new THREE.Shape(); s.moveTo(-2.2, 0); s.quadraticCurveTo(-1.4, w, 0, w); s.quadraticCurveTo(1.6, w, 2.4, 0); s.quadraticCurveTo(1.6, -w, 0, -w); s.quadraticCurveTo(-1.4, -w, -2.2, 0); return s; };
  const hullMat = woodMaterial(colHull[0], colHull[1], seed, 1, 1, 6, { roughness: 0.6, clearcoat: 0.1 });
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.7), { depth: 0.5, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 18 }), hullMat);
  hull.rotation.x = -Math.PI / 2; hull.position.y = -0.1; hull.castShadow = true; g.add(hull);
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(0.74), { depth: 0.06, bevelEnabled: false, curveSegments: 18 }), new THREE.MeshStandardMaterial({ color: colRim, roughness: 0.6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.42; g.add(rim);
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(shape(0.62), 18), new THREE.MeshStandardMaterial({ color: 0x3a3020, roughness: 0.9 })); inner.rotation.x = -Math.PI / 2; inner.position.y = 0.2; g.add(inner);
  if (mast) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 5.5, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); m.position.set(0.3, 2.9, 0); m.castShadow = true; g.add(m);
    const rope = new THREE.MeshStandardMaterial({ color: 0x2a2a2a });
    for (const [x, z] of [[-1.8, 0], [2.0, 0], [0.3, 0.6], [0.3, -0.6]]) { const a = new THREE.Vector3(0.3, 5.5, 0), b = new THREE.Vector3(x, 0.45, z); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, a.distanceTo(b), 4), rope); r.position.copy(a).add(b).multiplyScalar(0.5); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(r); }
  }
  return g;
}

/** 対岸の家並み（8軒ずつのかたまり）と、教会の塔 */
const houseMat = new THREE.MeshStandardMaterial({ color: 0x1a2038, roughness: 0.9 });
const winMat = new THREE.MeshBasicMaterial({ color: 0xffc860 });
function townBlock(part) {
  const g = new THREE.Group(); const R = rng(220 + part);
  for (let k = part * 8; k < part * 8 + 8; k++) {
    const w = 3 + R() * 5, h = 4 + R() * 8, x = -90 + k * 4.6 + R() * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 4), houseMat); b.position.set(x, 1.6 + h / 2, FAR - 4 - R() * 3); g.add(b);
    for (let j = 0; j < 3; j++) if (R() < 0.45) { const wdw = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), winMat); wdw.position.set(x + (R() - 0.5) * w * 0.7, 2.6 + R() * (h - 2), b.position.z + 2.01); g.add(wdw); }
  }
  return g;
}
function churchTower() {
  const g = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 16, 3), houseMat); tower.position.set(8, 9.6, FAR - 6); g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5, 4), houseMat); spire.position.set(8, 20, FAR - 6); g.add(spire);
  return g;
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#0a1440'], [0.35, '#16286a'], [0.5, '#2c4c8e'], [0.53, '#1a2a58'], [1, '#0a1020']], 202, {}));
  // 星（点の光）
  {
    const R0 = rng(209), pos = [];
    for (let k = 0; k < 1400; k++) { const th = R0() * Math.PI * 2, ph = R0() * 1.2; const r = 150; pos.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.9 + 4, Math.sin(th) * Math.sin(ph) * r); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff6dc, size: 1.6, sizeAttenuation: false, fog: false })));
  }
  // 北斗七星（明るい星と光のにじみ）
  const dipper = [[-24, 30], [-16, 32], [-9, 31], [-3, 28], [3, 26], [10, 29], [11, 35]];
  for (const [x, y] of dipper) { const s = glowSprite(0xfff0b0, 4.2, 0.9); s.position.set(x, y, -110); g.add(s); const c = glowSprite(0xffffff, 1.2, 1); c.position.set(x, y, -109); g.add(c); }
  const R = rng(203);
  for (let k = 0; k < 18; k++) { const s = glowSprite(0xe8f0ff, 1.5 + R() * 2, 0.7); s.position.set((R() - 0.5) * 160, 18 + R() * 40, -110 - R() * 20); g.add(s); }
  // 川
  const water = new THREE.Mesh(new THREE.PlaneGeometry(300, 70), new THREE.MeshPhysicalMaterial({ color: 0x14285a, roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -36); water.receiveShadow = true; g.add(water);
  // 手前の岸（緑がかった砂地）と水辺の斜面
  const near = new THREE.Mesh(new THREE.PlaneGeometry(300, 30), groundMaterial([[0, '#2e4a3a'], [0.4, '#4a6a52'], [0.7, '#6a8a6a'], [1, '#9aae88']], 204, 40, 4));
  near.rotation.x = -Math.PI / 2; near.position.set(0, BANK, 11); near.receiveShadow = true; g.add(near);
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(300, 1.6), near.material); slope.rotation.x = -Math.PI / 2 + 0.26; slope.position.set(0, BANK / 2, -4.8); g.add(slope);
  // 対岸：石の岸壁、家並み、ガス灯
  const quay = new THREE.Mesh(new THREE.BoxGeometry(300, 1.6, 2), new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(256, 205), [[0, '#2a3048'], [1, '#4a5068']]), 20, 1), roughness: 0.9 }));
  quay.position.set(0, 0.8, FAR - 1); g.add(quay);
  // ガス灯と、水面に長く伸びる映り込み
  const streak = streakTex();
  for (let k = 0; k < 13; k++) {
    const x = -42 + k * 7 + R() * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.2, 8), new THREE.MeshStandardMaterial({ color: 0x14141c })); post.position.set(x, 3.2, FAR + 0.2); g.add(post);
    const s = glowSprite(0xffc040, 3.2, 1); s.position.set(x, 4.9, FAR + 0.2); g.add(s);
    const core = glowSprite(0xfff0c0, 0.7, 1); core.position.set(x, 4.9, FAR + 0.3); g.add(core);
    const ref = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 30), new THREE.MeshBasicMaterial({ map: streak, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    ref.rotation.x = -Math.PI / 2; ref.position.set(x, 0.02, FAR + 15.5); g.add(ref);
    if (k % 3 === 0) { const l = new THREE.PointLight(0xffb850, 25, 30, 2); l.position.set(x, 5, FAR + 1); g.add(l); }
  }
  return g;
}

export async function buildWorldRhone(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0x5a7ac8, 0x3a4a3a, 1.1));
  const moon = new THREE.DirectionalLight(0xaac0ff, 1.5); moon.position.set(15, 25, 20); moon.target.position.set(0, 0, -5);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 80 });
  root.add(moon, moon.target);
  const warm = new THREE.PointLight(0xffd090, 6, 25, 2); warm.position.set(0, 6, 4); root.add(warm);

  const defs = [
    ...[0, 1, 2, 3, 4].map((i) => ({ name: `対岸の家並み（${i + 1}）`, make: () => townBlock(i), type: 'floor', pos: [0, 1.6, 0], rot: 0, r: 4, snapR: 2.4, recenter: true, scatterY: BANK })),
    { name: '教会の塔', make: () => churchTower(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 1.6, snapR: 2.0, recenter: true, scatterY: BANK },
    { name: '帆柱の小舟', make: () => boat(['#4a6ab0', '#2a3a70'], 0x6a8ac8, true, 211), type: 'floor', pos: [-1.5, 0, -11], rot: 0.25, r: 2.2, snapR: 1.2, scatterY: BANK },
    { name: '小舟', make: () => boat(['#3a5a98', '#1e2e60'], 0xd88a3a, false, 212), type: 'floor', pos: [3.6, 0, -10], rot: -0.3, r: 2.2, snapR: 1.2, scatterY: BANK },
    { name: '岸の小舟', make: () => boat(['#c88a3a', '#8a5a20'], 0x3a5a98, false, 213), type: 'floor', pos: [-7.5, BANK, -2.2], rot: 0.15, r: 2.2, snapR: 1.2 },
    { name: '恋人たち', make: () => { const g = new THREE.Group(); const a = personFigure(['#20263a', '#181c2a'], 1.78, { hat: '#1a1a24' }); a.position.x = -0.3; g.add(a); const b = personFigure(['#e8d8b8', '#c8b890'], 1.65, { skirt: true, bonnet: '#f0e8d8' }); b.position.x = 0.32; g.add(b); return g; }, type: 'floor', pos: [4.6, BANK, -0.8], rot: -0.3, r: 0.6, snapR: 1.0 },
    { name: '係留杭', make: () => { const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 0.9 }); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.8, 10), m); p.position.y = 0.6; p.castShadow = true; g.add(p); const r = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), new THREE.MeshStandardMaterial({ color: 0x8a7a5a })); r.rotation.x = Math.PI / 2; r.position.y = 1.2; g.add(r); return g; }, type: 'floor', pos: [1.0, 0, -7.5], rot: 0, r: 0.3, snapR: 0.8, scatterY: BANK },
    { name: '岸辺の草むら', make: () => blades(500, [-1.6, 1.6, -0.9, 0.9], 0.8, [0x4a6a4a, 0x6a8a5a, 0x3a5a3a], 214, { w: 0.014 }), type: 'floor', pos: [-4.5, BANK, 4.5], rot: 0, r: 1.6, snapR: 1.0 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(50, 92 / 72.5, 0.1, 500);
  cam.position.set(0, 2.6, 9); cam.lookAt(0, 2.4, -40); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x16286a);

  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    bounds: { x0: -20, x1: 20, z0: -20, z1: 12 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -18, x1: 18, z0: -1.5, zMax: 9, gap: 1.6, minHome: 3.5 }),
    aspect: 92 / 72.5, bg: 0x16286a, lift: 1, pivotDist: 12,
    camBox: { x0: -26, x1: 26, y0: 1.2, y1: 18, z0: -30, z1: 20 },
    freeTarget: new THREE.Vector3(0, 1, -2), playOffset: new THREE.Vector3(1, 7, 13), freeMaxDist: 34,
  };
}
