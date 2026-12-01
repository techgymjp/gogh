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
      if (p.lie && room.lieZ) v.z = room.lieZ[0] + R() * (room.lieZ[1] - room.lieZ[0]); // 倒れる物は、花が手前を向くよう奥に根元
      if (room.avoidX != null && Math.abs(v.x) < room.avoidX) continue;            // 花瓶の前後（隠れる所）は避ける
      const hx = Math.hypot(v.x - p.home.pos.x, v.z - p.home.pos.z);
      if (hx < (room.minHome ?? 1.0) || placed.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < (room.gap ?? 0.7) + (p.r ?? 0.3) * 0.6)) continue;
      best = v;
    }
    best ??= new THREE.Vector3(0, p.scatterY ?? p.home.pos.y, room.zMax);
    placed.push(best);
    p.group.position.copy(best);
    p.group.rotation.order = 'YXZ';
    const yaw = p.lie && room.lieZ ? (R() - 0.5) * 1.6 : p.home.rot + ((2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1) * Math.PI) / 12;
    p.group.rotation.set(p.lie ?? 0, yaw, 0);
    if (p.lie) { // 支えがないので倒れて、天板（lieY）の上に乗る
      p.group.updateMatrixWorld(true);
      const minY = new THREE.Box3().setFromObject(p.group).min.y;
      p.group.position.y += p.lieY - minY;
    }
  }
}

/* =========================================================
 * 写実的な質感（筆跡ではなく、現実の素材らしいムラ・凹凸・木目）
 * ========================================================= */

/** 多重のなめらかなノイズ（0〜1のグレー）。canvas の拡大補間で高速に作る */
export function noiseCanvas(size, seed, octaves = [[4, 0.5], [8, 0.25], [16, 0.13], [32, 0.07], [64, 0.05]], tileable = true) {
  const R = rng(seed);
  const [c, x] = cnv(size, size);
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  for (const [n, w] of octaves) {
    const [s, sx] = cnv(n + (tileable ? 1 : 0), n + (tileable ? 1 : 0));
    const im = sx.createImageData(s.width, s.height);
    const vals = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) vals.push(R() * 255);
    for (let j = 0; j < s.height; j++) for (let i = 0; i < s.width; i++) {
      const v = vals[(j % n) * n + (i % n)], k = (j * s.width + i) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255;
    }
    sx.putImageData(im, 0, 0);
    x.globalAlpha = w * 1.6; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const scale = size / n;
    x.filter = `blur(${scale * 0.45}px)`; // 格子の跡を消してなめらかに
    for (const [dx, dy] of [[0, 0], [-size, 0], [0, -size], [-size, -size], [size, 0], [0, size]]) x.drawImage(s, 0, 0, s.width, s.height, dx - scale / 2, dy - scale / 2, s.width * scale, s.height * scale);
    x.filter = 'none';
  }
  x.globalAlpha = 1;
  return c;
}

/** グレーの canvas を、色の段階（[[0..1, '#rrggbb'], ...]）で塗る */
export function colorize(gray, stops) {
  const w = gray.width, h = gray.height;
  const src = gray.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, x] = cnv(w, h); const im = x.createImageData(w, h);
  const cs = stops.map(([t, col]) => [t, new THREE.Color(col)]);
  for (let i = 0; i < w * h; i++) {
    const v = src[i * 4] / 255;
    let k = 0; while (k < cs.length - 2 && v > cs[k + 1][0]) k++;
    const [t0, c0] = cs[k], [t1, c1] = cs[k + 1];
    const f = Math.min(1, Math.max(0, (v - t0) / (t1 - t0 || 1)));
    im.data[i * 4] = (c0.r + (c1.r - c0.r) * f) * 255;
    im.data[i * 4 + 1] = (c0.g + (c1.g - c0.g) * f) * 255;
    im.data[i * 4 + 2] = (c0.b + (c1.b - c0.b) * f) * 255;
    im.data[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** 高さ（グレー）から法線マップ */
export function normalMap(gray, strength = 2, rx = 1, ry = 1) {
  const w = gray.width, h = gray.height;
  const s = gray.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, x] = cnv(w, h); const im = x.createImageData(w, h);
  const H = (i, j) => s[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
    const n = new THREE.Vector3(-dx, dy, 1).normalize(), k = (j * w + i) * 4;
    im.data[k] = (n.x * 0.5 + 0.5) * 255; im.data[k + 1] = (n.y * 0.5 + 0.5) * 255; im.data[k + 2] = (n.z * 0.5 + 0.5) * 255; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}

/** 漆喰の壁：ムラ・小さなひび・下の方のくすみ */
export function plasterMaterial(stops, seed, rx = 1, ry = 1, opt = {}) {
  const g = noiseCanvas(512, seed);
  const col = colorize(g, stops);
  const x = col.getContext('2d'); const R = rng(seed + 7);
  // 細かい斑点（漆喰の粒）
  for (let k = 0; k < 9000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,255,240,0.10)' : 'rgba(80,60,20,0.08)'; x.fillRect(R() * 512, R() * 512, 1 + R() * 2, 1 + R() * 2); }
  // ひび
  x.strokeStyle = 'rgba(90,70,30,0.25)'; x.lineWidth = 0.8;
  for (let k = 0; k < (opt.cracks ?? 7); k++) { let px = R() * 512, py = R() * 512; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 14; s++) { px += (R() - 0.5) * 22; py += R() * 14; x.lineTo(px, py); } x.stroke(); }
  const fine = noiseCanvas(512, seed + 3, [[64, 0.4], [128, 0.3], [256, 0.3]]);
  return new THREE.MeshStandardMaterial({ map: tex(col, rx, ry), normalMap: normalMap(fine, 1.2, rx, ry), roughness: 0.92, metalness: 0 });
}

/** 木の板：木目（ゆがんだ年輪の縞）・板の継ぎ目・ニス */
export function woodMaterial(light, dark, seed, rx = 1, ry = 1, planks = 4, opt = {}) {
  const N = 512; const R = rng(seed);
  const warp = noiseCanvas(N, seed + 1, [[3, 0.6], [8, 0.3], [24, 0.1]]).getContext('2d').getImageData(0, 0, N, N).data;
  const [c, x] = cnv(N, N); const im = x.createImageData(N, N);
  const [hc, hx] = cnv(N, N); const him = hx.createImageData(N, N);
  const L = new THREE.Color(light), D = new THREE.Color(dark);
  const offs = Array.from({ length: planks }, () => R() * 100), tones = Array.from({ length: planks }, () => 0.85 + R() * 0.3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = Math.floor((j / N) * planks), w = warp[(j * N + i) * 4] / 255;
    const ring = Math.sin((j / N) * planks * 5 + w * 14 + offs[p] + Math.sin(i * 0.006 + offs[p]) * 2.5);
    const fine = Math.sin(i * 0.35 + j * 0.9 + w * 40) * 0.05;
    let t = Math.pow((ring + 1) / 2, 3) * 0.6 + fine + w * 0.25;
    const seam = (j % (N / planks)) < 2 ? 0.55 : 1;
    const k = (j * N + i) * 4, tone = tones[p];
    im.data[k] = Math.min(255, (L.r + (D.r - L.r) * t) * 255 * tone * seam);
    im.data[k + 1] = Math.min(255, (L.g + (D.g - L.g) * t) * 255 * tone * seam);
    im.data[k + 2] = Math.min(255, (L.b + (D.b - L.b) * t) * 255 * tone * seam);
    im.data[k + 3] = 255;
    const hgt = seam < 1 ? 0 : 128 + ring * 10 + fine * 40;
    him.data[k] = him.data[k + 1] = him.data[k + 2] = hgt; him.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); hx.putImageData(him, 0, 0);
  // 使い込んだ傷とくすみ
  for (let k = 0; k < 160; k++) { x.strokeStyle = 'rgba(60,35,10,0.12)'; x.lineWidth = 0.7; const px = R() * N, py = R() * N; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 10 + R() * 40, py + (R() - 0.5) * 3); x.stroke(); }
  return new THREE.MeshPhysicalMaterial({ map: tex(c, rx, ry), normalMap: normalMap(hc, 1.5, rx, ry), roughness: opt.roughness ?? 0.42, clearcoat: opt.clearcoat ?? 0.35, clearcoatRoughness: 0.4 });
}
