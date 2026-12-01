// 《アルルの寝室》を「現実に再現した部屋」として3Dで作る（展示で再現された寝室のように）
// 動かない：壁・床・天井・窓・扉・服掛け・手ぬぐい / 動かせる（ピース）：家具と額縁
import * as THREE from 'three';
import { rng } from './painter.js';
import { miniCanvas } from './bedroom.js';
import { computeOrderByMask } from './diorama.js';

export const ROOM = { x0: -1.75, x1: 1.75, z0: -3.4, z1: 1.2, h: 2.9 };

/* ---------- 絵の具で塗ったような質感（UVで貼る） ---------- */
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}
/** 筆跡の質感：base の上に、角度 ang のまわりで短いストロークを重ねる */
function brushed(w, h, base, cols, ang = Math.PI / 2, n = 2600, len = 26, wid = 6, seed = 1) {
  const [c, x] = cnv(w, h); const R = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  x.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const px = R() * w, py = R() * h, a = ang + (R() - 0.5) * 0.9, L = len * (0.5 + R());
    x.strokeStyle = cols[(R() * cols.length) | 0]; x.globalAlpha = 0.18 + R() * 0.3; x.lineWidth = wid * (0.7 + R() * 0.9);
    x.beginPath(); x.moveTo(px - Math.cos(a) * L / 2, py - Math.sin(a) * L / 2); x.lineTo(px + Math.cos(a) * L / 2, py + Math.sin(a) * L / 2); x.stroke();
  }
  x.globalAlpha = 1;
  return c;
}
function planks(w, h, cols, seam, n, grain, seed = 2, along = 'v') {
  const [c, x] = cnv(w, h); const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const s = along === 'v' ? w / n : h / n;
    let v = -R() * 80;
    while (v < (along === 'v' ? h : w)) {
      const L = 60 + R() * 160;
      x.fillStyle = cols[(R() * cols.length) | 0];
      if (along === 'v') x.fillRect(i * s, v, s + 1, L); else x.fillRect(v, i * s, L, s + 1);
      x.fillStyle = seam;
      if (along === 'v') { x.fillRect(i * s, v, s, 2); } else { x.fillRect(v, i * s, 2, s); }
      v += L;
    }
    x.fillStyle = seam;
    if (along === 'v') x.fillRect(i * s, 0, 2, h); else x.fillRect(0, i * s, w, 2);
  }
  // 木目・筆跡
  x.lineCap = 'round';
  for (let k = 0; k < 1400; k++) {
    x.strokeStyle = grain[(R() * grain.length) | 0]; x.globalAlpha = 0.35; x.lineWidth = 2 + R() * 3;
    const px = R() * w, py = R() * h, L = 20 + R() * 40;
    x.beginPath();
    if (along === 'v') { x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 3, py + L); } else { x.moveTo(px, py); x.lineTo(px + L, py + (R() - 0.5) * 3); }
    x.stroke();
  }
  x.globalAlpha = 1;
  return c;
}

const M = (opt) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...opt });

function materials() {
  const wall = tex(brushed(512, 512, '#8f9be0', ['#a2acea', '#808dd6', '#b0b8ee', '#8894dc'], Math.PI / 2, 2600, 30, 9, 3), 2, 1);
  const floor = tex(planks(512, 512, ['#9fc7b0', '#b59aa0', '#86c4a2', '#c4a6a2', '#a8ad9c'], '#6e5f6c', 9, ['#7fd0a8', '#d8b8b4', '#6a8a7a'], 4), 2, 3);
  const wood = tex(planks(256, 256, ['#dc9c34', '#d08e2a', '#e4a640', '#d69630'], '#8a5418', 5, ['#f0c050', '#b07020'], 5), 1, 1);
  const chairWood = tex(brushed(128, 128, '#e8b838', ['#f4d060', '#c8961e', '#e0a830'], Math.PI / 2, 500, 20, 5, 6));
  const rush = tex(brushed(128, 128, '#c8b440', ['#a89a28', '#e0cc60', '#8a8a30', '#d8c050'], 0.7, 900, 14, 4, 7));
  const red = tex(brushed(256, 256, '#d8361e', ['#f05030', '#a8200e', '#e8603a'], -0.5, 1200, 30, 8, 8));
  const sheet = tex(brushed(256, 256, '#f4f0c8', ['#ffffff', '#e0e4a8', '#f8f4d8'], 0.3, 900, 26, 7, 9));
  const ceiling = tex(brushed(256, 256, '#c8cce8', ['#d8dcf0', '#b0b6e0'], 0.2, 800, 30, 8, 10), 2, 2);
  const door = tex(brushed(256, 256, '#7a88d0', ['#8e9ade', '#6070c0', '#a0aae8'], Math.PI / 2, 900, 30, 7, 11));
  const table = tex(brushed(128, 128, '#c8783a', ['#e08a48', '#a85a24', '#d88440'], 0, 500, 24, 5, 12));
  return {
    wall: M({ map: wall }), floor: M({ map: floor, roughness: 0.7 }), ceiling: M({ map: ceiling }),
    wood: M({ map: wood, roughness: 0.6 }), chair: M({ map: chairWood, roughness: 0.6 }), rush: M({ map: rush, roughness: 1 }),
    red: M({ map: red, roughness: 0.95 }), sheet: M({ map: sheet, roughness: 0.95 }), door: M({ map: door, roughness: 0.6 }),
    table: M({ map: table, roughness: 0.6 }),
    green: M({ color: 0x2f6a30, roughness: 0.6 }), glass: M({ color: 0xd8e070, roughness: 0.2, emissive: 0x6a7020, emissiveIntensity: 0.3 }),
    jug: M({ color: 0xa8c4dc, roughness: 0.3 }), basin: M({ color: 0xbcd0e4, roughness: 0.3 }),
    bottle: M({ color: 0x8ab0a0, roughness: 0.2, transparent: true, opacity: 0.85 }),
    gold: M({ color: 0xd0a040, roughness: 0.4, metalness: 0.3 }), dark: M({ color: 0x1c1c2a, roughness: 0.5 }),
    coat: M({ color: 0x5a78b8 }), coat2: M({ color: 0x7088c0 }), straw: M({ color: 0xe8c460 }), peg: M({ color: 0xb07830 }),
    towel: M({ map: tex(brushed(128, 128, '#e2d6b8', ['#c85a40', '#f0e8d0'], Math.PI / 2, 300, 40, 6, 13)) }),
  };
}

/* ---------- 形 ---------- */
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function archBoard(W, hSide, hMid, t, mat) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, hSide);
  s.quadraticCurveTo(0, 2 * hMid - hSide, -W / 2, hSide); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 20 });
  g.translate(0, 0, -t / 2);
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + W / 2) / W, p.getY(i) / hMid);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** ふくらんだ布（枕・掛け布）：角の丸い箱 */
function soft(w, h, d, mat, x, y, z, r = 0.05) {
  const s = new THREE.Shape();
  const hw = w / 2 - r, hd = d / 2 - r;
  s.moveTo(-hw, -d / 2); s.lineTo(hw, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -hd); s.lineTo(w / 2, hd);
  s.quadraticCurveTo(w / 2, d / 2, hw, d / 2); s.lineTo(-hw, d / 2); s.quadraticCurveTo(-w / 2, d / 2, -w / 2, hd); s.lineTo(-w / 2, -hd); s.quadraticCurveTo(-w / 2, -d / 2, -hw, -d / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - r * 2, bevelEnabled: true, bevelSize: r * 0.9, bevelThickness: r, bevelSegments: 4, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, -(h - r * 2) / 2, 0);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

function makeBed(m) {
  const g = new THREE.Group(); const W = 1.35, L = 2.0;
  for (const sx of [-1, 1]) {
    g.add(box(0.1, 1.42, 0.1, m.wood, sx * (W / 2 - 0.05), 0.71, -L / 2 + 0.05));
    g.add(box(0.1, 1.0, 0.1, m.wood, sx * (W / 2 - 0.05), 0.5, L / 2 - 0.05));
    g.add(box(0.06, 0.26, L - 0.1, m.wood, sx * (W / 2 - 0.03), 0.42, 0));
  }
  const head = archBoard(W - 0.1, 1.18, 1.38, 0.06, m.wood); head.position.z = -L / 2 + 0.05; g.add(head);
  const foot = archBoard(W - 0.1, 0.86, 1.0, 0.06, m.wood); foot.position.z = L / 2 - 0.05; g.add(foot);
  g.add(soft(W - 0.12, 0.2, L - 0.2, m.sheet, 0, 0.6, 0, 0.04));
  g.add(soft(0.52, 0.17, 0.34, m.sheet, -0.3, 0.78, -0.75, 0.07));
  g.add(soft(0.52, 0.17, 0.34, m.sheet, 0.3, 0.78, -0.75, 0.07));
  const cover = soft(W - 0.04, 0.14, 1.05, m.red, 0, 0.74, 0.35, 0.06); g.add(cover);
  for (const sx of [-1, 1]) g.add(box(0.025, 0.34, 1.0, m.red, sx * (W / 2 - 0.02), 0.6, 0.35));
  return g;
}
function makeChair(m) {
  const g = new THREE.Group(); const w = 0.46, d = 0.44;
  for (const sx of [-1, 1]) {
    g.add(cyl(0.024, 0.026, 0.48, m.chair, sx * w / 2, 0.24, d / 2, 10));
    g.add(cyl(0.024, 0.026, 1.0, m.chair, sx * w / 2, 0.5, -d / 2, 10));
    g.add(box(0.03, 0.03, d, m.chair, sx * w / 2, 0.2, 0));
  }
  g.add(soft(w + 0.05, 0.07, d + 0.05, m.rush, 0, 0.49, 0, 0.025));
  for (const y of [0.94, 0.8, 0.66]) g.add(box(w, 0.06, 0.025, m.chair, 0, y, -d / 2));
  g.add(box(w, 0.03, 0.03, m.chair, 0, 0.18, d / 2));
  return g;
}
function makeTable(m) {
  const g = new THREE.Group(); const w = 0.7, d = 0.52;
  g.add(box(w, 0.05, d, m.table, 0, 0.74, 0));
  g.add(box(w - 0.08, 0.12, 0.02, m.table, 0, 0.65, d / 2 - 0.03));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.045, 0.72, 0.045, m.table, sx * (w / 2 - 0.04), 0.36, sz * (d / 2 - 0.04)));
  const prof = [[0, 0], [0.06, 0], [0.08, 0.06], [0.07, 0.15], [0.045, 0.21], [0.055, 0.25], [0.0, 0.25]].map(([a, b]) => new THREE.Vector2(a, b));
  const jug = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), m.jug); jug.position.set(-0.2, 0.765, -0.06); jug.castShadow = true; g.add(jug);
  g.add(cyl(0.17, 0.11, 0.08, m.basin, 0.02, 0.805, 0.0, 24));
  g.add(cyl(0.05, 0.05, 0.12, m.jug, 0.02, 0.86, 0.0, 16));
  g.add(cyl(0.02, 0.026, 0.17, m.bottle, 0.22, 0.85, -0.12, 10));
  g.add(cyl(0.018, 0.022, 0.13, m.bottle, 0.27, 0.83, -0.06, 10));
  g.add(box(0.14, 0.04, 0.08, m.sheet, 0.2, 0.785, 0.14));
  return g;
}
function makeFrame(w, h, kind, frameMat, tilt = 0) {
  const g = new THREE.Group(); const inner = new THREE.Group(); inner.rotation.z = tilt; g.add(inner);
  const t = 0.04;
  inner.add(box(w, t, 0.035, frameMat, 0, h / 2 - t / 2, 0.018));
  inner.add(box(w, t, 0.035, frameMat, 0, -h / 2 + t / 2, 0.018));
  inner.add(box(t, h, 0.035, frameMat, -w / 2 + t / 2, 0, 0.018));
  inner.add(box(t, h, 0.035, frameMat, w / 2 - t / 2, 0, 0.018));
  const pic = miniCanvas(kind); pic.colorSpace = THREE.SRGBColorSpace;
  inner.add(box(w - 2 * t, h - 2 * t, 0.012, M({ map: pic, roughness: 0.5 }), 0, 0, 0.01));
  return g;
}

/* ---------- 部屋（動かない） ---------- */
function makeRoom(m) {
  const g = new THREE.Group();
  const { x0, x1, z0, z1, h } = ROOM, W = x1 - x0, D = z1 - z0;
  const plane = (w, hh, mat, rx = 1, ry = 1) => {
    const geo = new THREE.PlaneGeometry(w, hh);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
    const p = new THREE.Mesh(geo, mat); p.receiveShadow = true; return p;
  };
  const floor = plane(W, D, m.floor, W / 1.7, D / 1.7); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (z0 + z1) / 2); g.add(floor);
  const ceil = plane(W, D, m.ceiling); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, (z0 + z1) / 2); g.add(ceil);
  const wallMesh = (w, hh, x, y, z, ry, wall) => { const p = plane(w, hh, m.wall, w / 1.8, hh / 1.8); p.position.set(x, y, z); p.rotation.y = ry; p.userData.wall = wall; g.add(p); return p; };
  // 奥の壁（窓の穴をあける）
  const wx = -0.55, wy = 1.78, ww = 0.74, wh = 1.08;
  wallMesh(wx - ww / 2 - x0, h, (x0 + wx - ww / 2) / 2, h / 2, z0, 0, 'back');
  wallMesh(x1 - (wx + ww / 2), h, (wx + ww / 2 + x1) / 2, h / 2, z0, 0, 'back');
  wallMesh(ww, wy - wh / 2, wx, (wy - wh / 2) / 2, z0, 0, 'back');
  wallMesh(ww, h - (wy + wh / 2), wx, (wy + wh / 2 + h) / 2, z0, 0, 'back');
  wallMesh(D, h, x0, h / 2, (z0 + z1) / 2, Math.PI / 2, 'left');
  wallMesh(D, h, x1, h / 2, (z0 + z1) / 2, -Math.PI / 2, 'right');
  wallMesh(W, h, 0, h / 2, z1, Math.PI, 'front');
  // 窓：外の景色、窓枠、内開きの窓
  const [vc, vx] = cnv(256, 256);
  const sky = vx.createLinearGradient(0, 0, 0, 150); sky.addColorStop(0, '#9fd0f0'); sky.addColorStop(1, '#e8f4f0');
  vx.fillStyle = sky; vx.fillRect(0, 0, 256, 150); vx.fillStyle = '#6aa040'; vx.fillRect(0, 140, 256, 116);
  vx.fillStyle = '#2f5a2a'; vx.beginPath(); vx.ellipse(170, 130, 40, 60, 0, 0, 7); vx.fill(); vx.fillStyle = '#e8c050'; vx.fillRect(0, 200, 256, 56);
  const view = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.2), new THREE.MeshBasicMaterial({ map: tex(vc) }));
  view.position.set(wx, wy, z0 - 1.2); g.add(view);
  g.add(box(ww + 0.08, 0.06, 0.16, m.green, wx, wy - wh / 2 - 0.03, z0 + 0.02));
  g.add(box(ww + 0.08, 0.06, 0.12, m.green, wx, wy + wh / 2 + 0.03, z0));
  for (const s of [-1, 1]) g.add(box(0.06, wh + 0.12, 0.12, m.green, wx + s * (ww / 2 + 0.03), wy, z0));
  const casement = (side, ang) => {
    const hinge = new THREE.Group(); hinge.position.set(wx + side * ww / 2, wy, z0 + 0.04); hinge.rotation.y = side * ang;
    const pw = ww / 2, p = new THREE.Group(); p.position.x = -side * pw / 2; hinge.add(p);
    p.add(box(pw, wh, 0.04, m.green, 0, 0, 0));
    for (let k = 0; k < 3; k++) p.add(box(pw - 0.09, wh / 3 - 0.07, 0.045, m.glass, 0, (1 - k) * wh / 3, 0));
    g.add(hinge);
  };
  casement(-1, 0.75); casement(1, 0.6);
  // 服掛け（奥の壁）
  g.add(box(0.75, 0.05, 0.05, m.peg, 0.55, 1.68, z0 + 0.03));
  g.add(soft(0.2, 0.5, 0.07, m.coat, 0.3, 1.42, z0 + 0.07, 0.03));
  g.add(soft(0.16, 0.42, 0.07, m.coat2, 0.51, 1.46, z0 + 0.08, 0.03));
  const brim = cyl(0.17, 0.17, 0.015, m.straw, 0.8, 1.62, z0 + 0.18, 24); brim.rotation.x = Math.PI / 2 - 0.3; g.add(brim);
  const crown = cyl(0.08, 0.09, 0.09, m.straw, 0.8, 1.66, z0 + 0.2, 20); crown.rotation.x = Math.PI / 2 - 0.3; g.add(crown);
  // 扉（左右の壁の手前）
  for (const [x, ry] of [[x0 + 0.02, Math.PI / 2], [x1 - 0.02, -Math.PI / 2]]) {
    const d = new THREE.Group(); d.position.set(x, 0, -0.45); d.rotation.y = ry;
    d.add(box(0.95, 2.1, 0.04, m.door, 0, 1.05, 0));
    for (const [px, py, ph] of [[-0.2, 1.45, 0.8], [0.2, 1.45, 0.8], [-0.2, 0.5, 0.7], [0.2, 0.5, 0.7]]) d.add(box(0.34, ph, 0.02, m.door, px, py, 0.03));
    d.add(cyl(0.02, 0.02, 0.06, m.gold, 0.36, 1.0, 0.05, 10));
    g.add(d);
  }
  // 手ぬぐい（左の壁）
  const tw = box(0.22, 0.75, 0.03, m.towel, x0 + 0.03, 1.28, -2.75); tw.rotation.y = Math.PI / 2; g.add(tw);
  return g;
}

/* ---------- 組み立て ---------- */
export async function buildWorldBedroom(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true; // 現実の照明で正しく見えるよう、色を正しく扱う
  const m = materials();
  const root = new THREE.Group();
  const room = makeRoom(m);
  root.add(room);

  // 照明：天井のスポット（展示のような暖かい光）＋窓からの光
  root.add(new THREE.HemisphereLight(0xe8ecff, 0x8a7a5a, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
  sun.position.set(-0.8, 3.2, -6); sun.target.position.set(0.3, 0, -1.5);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
  root.add(sun, sun.target);
  for (const [x, z] of [[-0.9, -2.6], [0.9, -2.6], [0, -0.8], [-0.9, -0.2], [0.9, -0.2]]) {
    const l = new THREE.PointLight(0xffe2b8, 3.2, 0, 2); l.position.set(x, ROOM.h - 0.15, z); root.add(l);
    root.add(cyl(0.03, 0.05, 0.08, m.dark, x, ROOM.h - 0.05, z, 10));
  }

  const defs = [
    { name: 'ベッド', make: () => makeBed(m), type: 'floor', pos: [1.0, 0, -2.38], rot: 0, r: 0.9 },
    { name: '奥の椅子', make: () => makeChair(m), type: 'floor', pos: [-0.12, 0, -2.6], rot: -0.25, r: 0.3 },
    { name: '手前の椅子', make: () => makeChair(m), type: 'floor', pos: [-0.98, 0, -1.2], rot: 0.6, r: 0.3 },
    { name: '机と水差し', make: () => makeTable(m), type: 'floor', pos: [-1.3, 0, -3.02], rot: 0, r: 0.4 },
    { name: '自画像', make: () => makeFrame(0.4, 0.5, 'portrait1', m.gold, 0.14), type: 'wall', wall: 'right', pos: [1, 2.05, -2.95] },
    { name: '女性の肖像', make: () => makeFrame(0.44, 0.52, 'portrait2', m.gold, -0.1), type: 'wall', wall: 'right', pos: [1, 2.12, -2.25] },
    { name: '素描', make: () => makeFrame(0.34, 0.3, 'print', M({ color: 0xece2a0 }), 0.08), type: 'wall', wall: 'right', pos: [1, 1.55, -2.6] },
    { name: '風景画', make: () => makeFrame(0.62, 0.44, 'landscape', m.gold), type: 'wall', wall: 'back', pos: [0.32, 2.05, 0] },
    { name: '鏡', make: () => makeFrame(0.32, 0.44, 'mirror', m.dark), type: 'wall', wall: 'back', pos: [-1.42, 1.78, 0] },
  ];
  const pieces = defs.map((d) => {
    const group = d.make();
    const p = { ...d, group, locked: false };
    if (d.type === 'wall') setWallPose(p, d.wall, d.pos); else { group.position.set(...d.pos); group.rotation.y = d.rot; }
    p.home = { pos: group.position.clone(), rot: group.rotation.y, wall: d.wall };
    // 摘んだとき・はまったときに光らせる（ShaderMaterial の uniform と同じ使い方ができるように）
    const mats = [];
    group.traverse((o) => { if (o.isMesh) { o.userData.piece = p; o.material = o.material.clone(); o.material.userData.e0 = o.material.emissive.clone(); o.material.userData.ei0 = o.material.emissiveIntensity; mats.push(o.material); } });
    let hv = 0, gv = 0;
    const apply = () => mats.forEach((mm) => { const k = 0.25 * hv + 0.45 * gv; if (k > 0.001) { mm.emissive.setRGB(1, 0.82, 0.4); mm.emissiveIntensity = k; } else { mm.emissive.copy(mm.userData.e0); mm.emissiveIntensity = mm.userData.ei0; } });
    group.userData.hl = { get value() { return hv; }, set value(v) { hv = v; apply(); } };
    group.userData.glow = { get value() { return gv; }, set value(v) { gv = v; apply(); } };
    root.add(group);
    return p;
  });
  THREE.ColorManagement.enabled = cm;

  // 画家の視点（絵の構図になる位置）
  const cam = new THREE.PerspectiveCamera(64, 92.3 / 73.6, 0.05, 60);
  cam.position.set(-0.22, 1.95, 0.55); cam.lookAt(0.08, 0.72, -3.4); cam.updateMatrixWorld();

  // 重なり順：画家の視点から見て重なる物は奥から
  const MW = 240, MH = 190;
  const rt = new THREE.WebGLRenderTarget(MW, MH);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sc = new THREE.Scene(); sc.overrideMaterial = white;
  for (const p of pieces) {
    const parent = p.group.parent; sc.add(p.group);
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(sc, cam);
    const buf = new Uint8Array(MW * MH * 4); renderer.readRenderTargetPixels(rt, 0, 0, MW, MH, buf);
    p.mask = new Uint8Array(MW * MH); for (let k = 0; k < p.mask.length; k++) p.mask[k] = buf[k * 4] > 0 ? 1 : 0;
    parent.add(p.group);
  }
  renderer.setRenderTarget(null); rt.dispose();
  computeOrderByMask(pieces, cam.position, 6);

  // 完成図（ギャラリーの見本）：画家の視点から一枚
  const PW = 640, PH = 510;
  const rt2 = new THREE.WebGLRenderTarget(PW, PH, { colorSpace: THREE.SRGBColorSpace });
  const sc2 = new THREE.Scene(); sc2.add(root); sc2.background = new THREE.Color(0x15110e);
  const prevOut = renderer.outputColorSpace; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.setRenderTarget(rt2); renderer.render(sc2, cam);
  const px = new Uint8Array(PW * PH * 4); renderer.readRenderTargetPixels(rt2, 0, 0, PW, PH, px);
  renderer.setRenderTarget(null); renderer.outputColorSpace = prevOut; rt2.dispose(); sc2.remove(root);
  const preview = document.createElement('canvas'); preview.width = PW; preview.height = PH;
  const im = preview.getContext('2d').createImageData(PW, PH);
  for (let y = 0; y < PH; y++) im.data.set(px.subarray((PH - 1 - y) * PW * 4, (PH - y) * PW * 4), y * PW * 4);
  preview.getContext('2d').putImageData(im, 0, 0);

  return {
    kind: 'place', free: true, root, cam, pieces, preview, ROOM,
    bounds: { x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 - 0.3 },
    walls: room.children.filter((o) => o.userData.wall && o.userData.wall !== 'front'),
    wallItems: [], setWallPose, scatter: (ps, seed) => scatter(ps, seed),
    aspect: 92.3 / 73.6, bg: 0x15110e, lift: 0.5, pivotDist: 2.6,
    camBox: { x0: ROOM.x0 + 0.2, x1: ROOM.x1 - 0.2, y0: 0.4, y1: ROOM.h - 0.25, z0: ROOM.z0 + 0.2, z1: ROOM.z1 - 0.2 },
    freeTarget: new THREE.Vector3(0, 0.5, -1.7),
    playOffset: new THREE.Vector3(0.25, 1.9, 2.5),
  };
}

/** 壁に掛けるピースの姿勢：group の +z が壁の内側 */
export function setWallPose(p, wall, pos) {
  if (p.type !== 'wall') return;
  const g = p.group, eps = 0.012;
  if (wall === 'back') { g.position.set(pos[0], pos[1], ROOM.z0 + eps); g.rotation.set(0, 0, 0); }
  if (wall === 'left') { g.position.set(ROOM.x0 + eps, pos[1], pos[2]); g.rotation.set(0, Math.PI / 2, 0); }
  if (wall === 'right') { g.position.set(ROOM.x1 - eps, pos[1], pos[2]); g.rotation.set(0, -Math.PI / 2, 0); }
  p.wall = wall;
}

function scatter(pieces, seed) {
  const R = rng(seed), placed = [];
  for (const p of pieces) {
    p.locked = false;
    if (p.type === 'floor') {
      let best = null;
      for (let t = 0; t < 300 && !best; t++) {
        const v = new THREE.Vector3(ROOM.x0 + 0.4 + R() * (ROOM.x1 - ROOM.x0 - 0.8), 0, ROOM.z0 + 0.4 + R() * (-0.3 - ROOM.z0 - 0.4));
        const mg = p.r * 0.8;
        v.x = THREE.MathUtils.clamp(v.x, ROOM.x0 + mg, ROOM.x1 - mg); v.z = THREE.MathUtils.clamp(v.z, ROOM.z0 + mg, -0.3);
        if (v.distanceTo(p.home.pos) < 1.0 || placed.some((q) => q.distanceTo(v) < 0.75 + p.r * 0.5)) continue;
        best = v;
      }
      best ??= new THREE.Vector3(0, 0, -0.5);
      placed.push(best);
      p.group.position.copy(best);
      p.group.rotation.y = p.home.rot + ((2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1) * Math.PI) / 12;
    } else {
      const walls = ['back', 'left', 'right'].filter((w) => w !== p.home.wall);
      const w = walls[(R() * walls.length) | 0];
      const y = 1.0 + R() * 1.2, along = w === 'back' ? -1.3 + R() * 2.6 : ROOM.z0 + 0.4 + R() * 2.6;
      setWallPose(p, w, w === 'back' ? [along, y, 0] : [0, y, along]);
    }
  }
}
