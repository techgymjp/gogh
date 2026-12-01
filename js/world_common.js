// 「現実に再現した世界」を作る共通の道具：絵の具で塗ったような質感、形、ピースの仕上げ
import * as THREE from 'three';
import { rng } from './painter.js';
import { computeOrderByMask } from './diorama.js';

/* ---------- 絵の具で塗ったような質感（UVで貼る） ---------- */
export function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
export function tex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}
/** 筆跡の質感：base の上に、角度 ang のまわりで短いストロークを重ねる */
export function brushed(w, h, base, cols, ang = Math.PI / 2, n = 2600, len = 26, wid = 6, seed = 1) {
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
export function planks(w, h, cols, seam, n, grain, seed = 2, along = 'v') {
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

export const M = (opt) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...opt });


/* ---------- 形 ---------- */
export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** ふくらんだ布（枕・掛け布）：角の丸い箱 */
export function soft(w, h, d, mat, x, y, z, r = 0.05) {
  const s = new THREE.Shape();
  const hw = w / 2 - r, hd = d / 2 - r;
  s.moveTo(-hw, -d / 2); s.lineTo(hw, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -hd); s.lineTo(w / 2, hd);
  s.quadraticCurveTo(w / 2, d / 2, hw, d / 2); s.lineTo(-hw, d / 2); s.quadraticCurveTo(-w / 2, d / 2, -w / 2, hd); s.lineTo(-w / 2, -hd); s.quadraticCurveTo(-w / 2, -d / 2, -hw, -d / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - r * 2, bevelEnabled: true, bevelSize: r * 0.9, bevelThickness: r, bevelSegments: 4, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, -(h - r * 2) / 2, 0);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}


/**
 * ピースの仕上げ：光らせる仕組み、重なり順（画家の目から見て重なる物は奥から）、完成図
 * defs: [{name, make, type:'floor'|'air'|'wall', pos, rot, r}]
 */
export function makePieces(root, defs, setWallPose) {
  return defs.map((d) => {
    const group = d.make();
    const p = { ...d, group, locked: false };
    if (d.type === 'wall') setWallPose(p, d.wall, d.pos); else { group.position.set(...d.pos); group.rotation.y = d.rot ?? 0; }
    p.home = { pos: group.position.clone(), rot: group.rotation.y, wall: d.wall };
    if (d.type === 'air') { p.depth = 1; p.snapR = d.snapR ?? 0.35; }
    const mats = [];
    group.traverse((o) => {
      if (o.isSprite) o.userData.piece = p; // ランプの光の輪も掴める
      if (!o.isMesh) return;
      o.userData.piece = p;
      if (o.material.emissive) { o.material = o.material.clone(); o.material.userData.e0 = o.material.emissive.clone(); o.material.userData.ei0 = o.material.emissiveIntensity; mats.push(o.material); }
    });
    let hv = 0, gv = 0;
    const apply = () => mats.forEach((mm) => { const k = 0.25 * hv + 0.45 * gv; if (k > 0.001) { mm.emissive.setRGB(1, 0.82, 0.4); mm.emissiveIntensity = k; } else { mm.emissive.copy(mm.userData.e0); mm.emissiveIntensity = mm.userData.ei0; } });
    group.userData.hl = { get value() { return hv; }, set value(v) { hv = v; apply(); } };
    group.userData.glow = { get value() { return gv; }, set value(v) { gv = v; apply(); } };
    root.add(group);
    return p;
  });
}

export function finishWorld(renderer, root, pieces, cam, bg = 0x15110e) {
  // 重なり順：画家の目から見て重なる物は奥から
  const MW = 240, MH = Math.round(240 / cam.aspect);
  const rt = new THREE.WebGLRenderTarget(MW, MH);
  const sc = new THREE.Scene(); sc.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const p of pieces) {
    const parent = p.group.parent; sc.add(p.group);
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(sc, cam);
    const buf = new Uint8Array(MW * MH * 4); renderer.readRenderTargetPixels(rt, 0, 0, MW, MH, buf);
    p.mask = new Uint8Array(MW * MH); for (let k = 0; k < p.mask.length; k++) p.mask[k] = buf[k * 4] > 0 ? 1 : 0;
    parent.add(p.group);
  }
  renderer.setRenderTarget(null); rt.dispose();
  computeOrderByMask(pieces, cam.position, 6);
  // 重力：支え（needs）がないと立てない物は、支えを先に置く。支えの方は逆に待たない
  for (const p of pieces) for (const n of p.needs ?? []) {
    const sup = pieces.find((q) => q.name === n);
    if (!sup) continue;
    if (!p.after.includes(sup)) p.after.push(sup);
    sup.after = sup.after.filter((q) => q !== p);
  }

  // 完成図（ギャラリーの見本）：画家の視点から一枚
  const PW = 640, PH = Math.round(640 / cam.aspect);
  const rt2 = new THREE.WebGLRenderTarget(PW, PH, { colorSpace: THREE.SRGBColorSpace });
  const sc2 = new THREE.Scene(); sc2.add(root); sc2.background = new THREE.Color(bg);
  const prevOut = renderer.outputColorSpace; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.setRenderTarget(rt2); renderer.render(sc2, cam);
  const px = new Uint8Array(PW * PH * 4); renderer.readRenderTargetPixels(rt2, 0, 0, PW, PH, px);
  renderer.setRenderTarget(null); renderer.outputColorSpace = prevOut; rt2.dispose(); sc2.remove(root);
  const preview = document.createElement('canvas'); preview.width = PW; preview.height = PH;
  const im = preview.getContext('2d').createImageData(PW, PH);
  for (let y = 0; y < PH; y++) im.data.set(px.subarray((PH - 1 - y) * PW * 4, (PH - y) * PW * 4), y * PW * 4);
  preview.getContext('2d').putImageData(im, 0, 0);
  return preview;
}

/** 床の上（と宙）に散らす。room: {x0,x1,z0,zMax}。回転は15°刻み */
export function scatterFloor(pieces, seed, room) {
  const R = rng(seed), placed = [];
  for (const p of pieces) {
    if (p.type === 'wall') continue;
    p.locked = false;
    let best = null;
    for (let t = 0; t < 400 && !best; t++) {
      const mg = (p.r ?? 0.3) * 0.8;
      const v = new THREE.Vector3(room.x0 + mg + R() * (room.x1 - room.x0 - 2 * mg), p.scatterY ?? p.home.pos.y, room.z0 + mg + R() * (room.zMax - room.z0 - mg));
      const hx = Math.hypot(v.x - p.home.pos.x, v.z - p.home.pos.z);
      if (hx < (room.minHome ?? 1.0) || placed.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < (room.gap ?? 0.7) + (p.r ?? 0.3) * 0.6)) continue;
      best = v;
    }
    best ??= new THREE.Vector3(0, p.scatterY ?? p.home.pos.y, room.zMax);
    placed.push(best);
    p.group.position.copy(best);
    p.group.rotation.order = 'YXZ';
    p.group.rotation.set(p.lie ?? 0, p.home.rot + ((2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1) * Math.PI) / 12, 0);
    if (p.lie) { // 支えがないので倒れて、天板（lieY）の上に乗る
      p.group.updateMatrixWorld(true);
      const minY = new THREE.Box3().setFromObject(p.group).min.y;
      p.group.position.y += p.lieY - minY;
    }
  }
}
