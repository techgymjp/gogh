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
  return defs.map((d0) => {
    let d = d0;
    const group = d.make();
    // recenter：部品の座標がまとめて作った物の座標のままでも、その部品自身の足もとを原点にする（散らばり・持ち方が自然になる）
    if (d.recenter) {
      // 作った物そのものに位置が付いていたら、子へ移しておく
      if (group.position.lengthSq() > 0) { for (const c of group.children) c.position.add(group.position); group.position.set(0, 0, 0); }
      group.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(group);
      const off = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2);
      for (const c of group.children) c.position.sub(off);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), d.rot ?? 0);
      d = { ...d, pos: [d.pos[0] + off.x, d.pos[1] + off.y, d.pos[2] + off.z] };
      if (d.scatterY == null) d.scatterY = 0; // ばらけたときは地面に置く
    }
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
  const byName = new Map(pieces.map((q) => [q.name, q]));
  const supports = (p, seen = new Set()) => { for (const n of p.needs ?? []) { const q = byName.get(n); if (q && !seen.has(q)) { seen.add(q); supports(q, seen); } } return seen; };
  for (const p of pieces) for (const n of p.needs ?? []) { const sup = byName.get(n); if (sup && !p.after.includes(sup)) p.after.push(sup); }
  // 支える物は、それに（間接的にでも）乗る物を待たない（順番の行き詰まりを防ぐ）
  for (const p of pieces) for (const sup of supports(p)) sup.after = sup.after.filter((q) => q !== p);
  // それでも残る循環（重なり同士）を、奥行きの近い方から外す
  const reach = (a, b, seen = new Set()) => { if (a === b) return true; if (seen.has(a)) return false; seen.add(a); return a.after.some((x) => reach(x, b, seen)); };
  for (const p of pieces) p.after = p.after.filter((q) => !reach(q, p) || (p.needs ?? []).includes(q.name));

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

/* ---------- 屋外の写実的な部品 ---------- */

/** 空のドーム：縦のグラデーション＋雲のムラ（opt.clouds 0〜1）＋星（opt.stars 個） */
export function skyDome(stops, seed, opt = {}) {
  const W = 1024, H = 512; const [c, x] = cnv(W, H); const R = rng(seed);
  const g = x.createLinearGradient(0, 0, 0, H);
  for (const [t, col] of stops) g.addColorStop(t, col);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (opt.clouds) {
    const n = noiseCanvas(512, seed + 1, [[4, 0.4], [8, 0.3], [16, 0.2], [32, 0.1]]);
    const d = n.getContext('2d').getImageData(0, 0, 512, 512).data;
    const [cc, cx] = cnv(512, 512); const im = cx.createImageData(512, 512);
    const col = new THREE.Color(opt.cloudColor ?? '#ffffff');
    for (let i = 0; i < 512 * 512; i++) { const v = d[i * 4] / 255, th = 0.56 - opt.clouds * 0.12, a = Math.min(1, Math.max(0, (v - th) / 0.1)); im.data[i * 4] = col.r * 255; im.data[i * 4 + 1] = col.g * 255; im.data[i * 4 + 2] = col.b * 255; im.data[i * 4 + 3] = Math.min(255, a * (3 - 2 * a) * a * 255); }
    cx.putImageData(im, 0, 0);
    x.drawImage(cc, 0, H * (opt.cloudTop ?? 0.08), W, H * (opt.cloudH ?? 0.44));
    if (opt.cloudShade) { x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.35; x.drawImage(cc, 6, H * (opt.cloudTop ?? 0.08) + 8, W, H * (opt.cloudH ?? 0.44)); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
  }
  if (opt.stars) for (let k = 0; k < opt.stars; k++) { const sx = R() * W, sy = R() * H * 0.5, r = 0.4 + R() * 1.2; x.fillStyle = `rgba(255,250,220,${0.4 + R() * 0.6})`; x.beginPath(); x.arc(sx, sy, r, 0, 7); x.fill(); }
  const t = tex(c); t.wrapS = THREE.RepeatWrapping;
  return new THREE.Mesh(new THREE.SphereGeometry(opt.radius ?? 160, 48, 24), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false }));
}

/** 地面：色のムラ＋細かい凹凸（草地・畑・土） */
export function groundMaterial(stops, seed, rx = 8, ry = 8, rough = 0.95) {
  const g = noiseCanvas(512, seed, [[4, 0.35], [8, 0.25], [32, 0.2], [128, 0.2]]);
  const fine = noiseCanvas(512, seed + 5, [[64, 0.4], [128, 0.3], [256, 0.3]]);
  return new THREE.MeshStandardMaterial({ map: tex(colorize(g, stops), rx, ry), normalMap: normalMap(fine, 2.5, rx, ry), roughness: rough });
}

/** 石畳：丸みのある石を並べ、目地を暗く */
export function cobbleMaterial(stops, seed, rx = 6, ry = 6) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#3a3428'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  const cols = stops.map((s) => s[1]);
  for (let row = 0; row < 16; row++) for (let k = 0; k < 14; k++) {
    const cx0 = (k + (row % 2) * 0.5) * (N / 14) + (R() - 0.5) * 6, cy0 = row * (N / 16) + (R() - 0.5) * 5;
    const rw = N / 14 / 2 - 2 - R() * 3, rh = N / 16 / 2 - 2 - R() * 2;
    for (const [dx, dy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.beginPath(); x.ellipse(cx0 + dx, cy0 + dy, rw, rh, (R() - 0.5) * 0.3, 0, 7); x.fill();
      const gr = hx.createRadialGradient(cx0 + dx, cy0 + dy, 0, cx0 + dx, cy0 + dy, rw); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#202020');
      hx.fillStyle = gr; hx.beginPath(); hx.ellipse(cx0 + dx, cy0 + dy, rw, rh, 0, 0, 7); hx.fill();
    }
  }
  const n = colorize(noiseCanvas(N, seed + 2, [[16, 0.4], [64, 0.6]]), [[0, '#000000'], [1, '#ffffff']]);
  x.globalAlpha = 0.18; x.globalCompositeOperation = 'multiply'; x.drawImage(n, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 3, rx, ry), roughness: 0.75 });
}

/** やわらかい光のにじみ（ガス灯・窓明かり・星） */
let _glow = null;
export function glowSprite(color, size, opacity = 1) {
  if (!_glow) {
    const [c, x] = cnv(128, 128); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.15)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glow, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.set(size, size, 1);
  return s;
}

/** 草・麦などの細い茎をまとめて（InstancedMesh）。area: [x0,x1,z0,z1]、高さ h±、色の候補 */
export function blades(count, area, h, colors, seed, opt = {}) {
  const R = rng(seed);
  const geo = new THREE.ConeGeometry(opt.w ?? 0.012, 1, 3, 1); geo.translate(0, 0.5, 0);
  const g = new THREE.Group();
  const per = Math.ceil(count / colors.length);
  colors.forEach((col, ci) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }), per);
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < per; i++) {
      const hh = h * (0.6 + R() * 0.8);
      e.set((R() - 0.5) * (opt.lean ?? 0.5), R() * 6.28, (R() - 0.5) * (opt.lean ?? 0.5)); q.setFromEuler(e);
      mt.compose(new THREE.Vector3(area[0] + R() * (area[1] - area[0]), 0, area[2] + R() * (area[3] - area[2])), q, new THREE.Vector3(1, hh, 1));
      m.setMatrixAt(i, mt);
    }
    m.castShadow = !!opt.shadow; m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

/**
 * 人のかたち（19世紀末の南仏の人々）。関節のある体：肩・肘・手、首・頭・髪。
 * colors: [上着（胴）, 下（スカート・ズボン）, エプロンなど]
 * opt: { skirt, hat（色：男の山高帽）, bonnet（色：女の白い頭巾）, apron（色）, pose: 'stand'|'walk'|'kneel'|'sit', armsForward, hold（手に持つ物の色） }
 */
let _weave = null, _fabricNoise = null, _hairTex = null;
function weaveTextures() {
  if (_weave) return;
  // 布の織り目（縦糸と横糸）の凹凸と、色のムラ
  const N = 128; const [c, x] = cnv(N, N);
  x.fillStyle = '#808080'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < N; i += 4) for (let j = 0; j < N; j += 4) { const over = ((i + j) / 4) % 2; x.fillStyle = over ? '#c8c8c8' : '#505050'; x.fillRect(i, j, 4, 2); x.fillStyle = over ? '#505050' : '#c8c8c8'; x.fillRect(i, j + 2, 4, 2); }
  _weave = normalMap(c, 1.6, 60, 60);
  _fabricNoise = tex(colorize(noiseCanvas(128, 901, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#c8c8c8'], [1, '#ffffff']]), 6, 6);
  // 髪：細い筋
  const [hc, hx] = cnv(64, 128); hx.fillStyle = '#808080'; hx.fillRect(0, 0, 64, 128);
  const R = rng(902); for (let k = 0; k < 160; k++) { const px = R() * 64; hx.strokeStyle = R() < 0.5 ? '#b0b0b0' : '#404040'; hx.lineWidth = 1; hx.beginPath(); hx.moveTo(px, 0); hx.quadraticCurveTo(px + (R() - 0.5) * 10, 64, px + (R() - 0.5) * 6, 128); hx.stroke(); }
  _hairTex = normalMap(hc, 2.5, 3, 2);
}
/** 布（ウール・麻）：織り目の凹凸とやわらかい光沢（シーン） */
export function fabricMaterial(color, rough = 0.92) {
  weaveTextures();
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({ color: c, map: _fabricNoise, normalMap: _weave, normalScale: new THREE.Vector2(0.45, 0.45), roughness: rough, sheen: 0.7, sheenRoughness: 0.75, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.35) });
}

/** 頭：頬骨・あご・目のくぼみ・眉の張り出しのある形 */
function headGeometry() {
  const geo = new THREE.SphereGeometry(1, 48, 36);
  const p = geo.attributes.position, v = new THREE.Vector3();
  const bump = (v, cx, cy, cz, r, amt) => { const d = Math.hypot(v.x - cx, v.y - cy, v.z - cz); return d < r ? amt * (1 + Math.cos(Math.PI * d / r)) / 2 : 0; };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    if (y < -0.1) { const k = Math.min(1, (-y - 0.1) / 0.9); x *= 1 - 0.32 * k; z *= 1 - 0.12 * k * (z < 0 ? 1.5 : 0.4); }   // あごへ細く
    if (z > 0) { const f = bump(v, 0, -0.78, 0.55, 0.45, 0.08); z += f; y -= f * 0.3; }                                  // あご先
    let n = 0;
    for (const s of [-1, 1]) { n -= bump(v, s * 0.36, 0.12, 0.92, 0.28, 0.075); n += bump(v, s * 0.55, -0.12, 0.8, 0.35, 0.05); } // 目のくぼみ・頬骨
    n += bump(v, 0, 0.32, 0.95, 0.5, 0.045);                                                                          // 眉の張り出し
    const len = Math.hypot(x, y, z) || 1;
    x += (x / len) * n; y += (y / len) * n; z += (z / len) * n;
    p.setXYZ(i, x * 0.9, y * 1.15, z);
  }
  geo.computeVertexNormals();
  return geo;
}
let _headGeo = null;

export function personFigure(colors, h = 1.7, opt = {}) {
  const S = h / 1.7;
  const g = new THREE.Group();
  const mat = (c, r = 0.9) => fabricMaterial(c, r);
  _headGeo ??= headGeometry();
  weaveTextures();
  const skin = new THREE.MeshPhysicalMaterial({ color: opt.skin ?? '#d8a486', roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#f0b8a0'), sheenRoughness: 0.5 });
  const hair = new THREE.MeshStandardMaterial({ color: opt.hair ?? '#3a2a1e', roughness: 0.6, normalMap: _hairTex, normalScale: new THREE.Vector2(0.8, 0.8) });
  const top = mat(colors[0]), low = mat(colors[1] ?? '#2a2a34'), shoe = new THREE.MeshPhysicalMaterial({ color: '#2a201a', roughness: 0.4, clearcoat: 0.4 });
  const add = (parent, mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const lathe = (pts, m, folds = 0, foldAmp = 0) => {
    const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * S, y * S)), 28);
    if (folds) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); const a = Math.atan2(z, x), k = 1 + Math.sin(a * folds) * foldAmp * (1 - y / (pts[pts.length - 1][1] * S)); p.setX(i, x * k); p.setZ(i, z * k); } geo.computeVertexNormals(); }
    return new THREE.Mesh(geo, m);
  };
  const cap = (r, len, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r * S, len * S, 6, 12), m);
  const pose = opt.pose ?? 'stand';
  const kneel = pose === 'kneel', sit = pose === 'sit';
  const hipY = kneel ? 0.42 : sit ? 0.5 : 0.9;

  // ---- 下半身 ----
  if (opt.skirt) {
    if (kneel) add(g, lathe([[0, 0], [0.42, 0], [0.44, 0.04], [0.34, 0.2], [0.2, 0.4], [0.15, 0.45]], low, 9, 0.06)).position.y = 0.0;
    else add(g, lathe([[0, 0.02], [0.33, 0.02], [0.34, 0.06], [0.27, 0.4], [0.19, 0.75], [0.15, 0.92], [0, 0.92]], low, 11, 0.05));
    if (opt.apron) { const ap = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.2 * S, (kneel ? 0.36 : 0.3) * S, (kneel ? 0.36 : 0.7) * S, 16, 1, true, -0.9, 1.8), mat(opt.apron))); ap.position.y = (kneel ? 0.24 : 0.5) * S; ap.material.side = THREE.DoubleSide; }
    if (!kneel) for (const k of [-1, 1]) { const sh = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 10, 8), shoe)); sh.scale.set(1, 0.6, 1.8); sh.position.set(k * 0.08 * S, 0.03 * S, 0.06 * S); }
  } else {
    for (const k of [-1, 1]) {
      const thigh = new THREE.Group(); thigh.position.set(k * 0.1 * S, hipY * S, 0); g.add(thigh);
      if (sit) thigh.rotation.x = -Math.PI / 2; else if (pose === 'walk') thigh.rotation.x = k * 0.3;
      add(thigh, cap(0.075, 0.3, low)).position.y = -0.22 * S;
      const knee = new THREE.Group(); knee.position.y = -0.44 * S; thigh.add(knee);
      if (sit) knee.rotation.x = Math.PI / 2; else if (pose === 'walk') knee.rotation.x = k > 0 ? 0.25 : 0;
      add(knee, cap(0.06, 0.32, low)).position.y = -0.22 * S;
      const sh = add(knee, new THREE.Mesh(new THREE.SphereGeometry(0.06 * S, 10, 8), shoe)); sh.scale.set(1, 0.6, 1.9); sh.position.set(0, -0.44 * S, 0.05 * S);
    }
  }
  // ---- 上半身（腰を支点に前へ傾けられる） ----
  const waist = new THREE.Group(); waist.position.y = (opt.skirt ? (kneel ? 0.42 : 0.9) : hipY) * S; g.add(waist);
  waist.rotation.x = opt.lean ?? (kneel ? 0.55 : 0);
  const coat = opt.skirt
    ? lathe([[0.13, 0], [0.14, 0.08], [0.165, 0.25], [0.17, 0.36], [0.13, 0.48], [0.07, 0.52], [0, 0.52]], top)
    : lathe([[0.21, -0.18], [0.18, 0], [0.17, 0.2], [0.2, 0.42], [0.15, 0.52], [0.07, 0.56], [0, 0.56]], top);
  add(waist, coat);
  if (!opt.skirt) { const shirt = add(waist, new THREE.Mesh(new THREE.BoxGeometry(0.08 * S, 0.2 * S, 0.02 * S), mat('#f0ece0'))); shirt.position.set(0, 0.42 * S, 0.16 * S); }
  // 首と頭
  add(waist, new THREE.Mesh(new THREE.CylinderGeometry(0.045 * S, 0.05 * S, 0.1 * S, 10), skin)).position.y = 0.57 * S;
  const head = new THREE.Group(); head.position.y = 0.72 * S; waist.add(head);
  head.rotation.x = kneel ? -0.35 : 0;
  const skull = add(head, new THREE.Mesh(_headGeo, skin)); skull.scale.setScalar(0.1 * S);
  // 鼻（鼻筋と小鼻）
  const nose = add(head, new THREE.Mesh(new THREE.ConeGeometry(0.009 * S, 0.034 * S, 10), skin)); nose.rotation.x = Math.PI / 2 + 0.45; nose.position.set(0, -0.006 * S, 0.096 * S);
  const tip = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.0085 * S, 10, 8), skin)); tip.position.set(0, -0.02 * S, 0.104 * S);
  for (const k of [-1, 1]) { const al = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.006 * S, 8, 6), skin)); al.position.set(k * 0.008 * S, -0.022 * S, 0.099 * S); }
  // 目：白目・虹彩・瞳、まぶた、眉
  const white = new THREE.MeshPhysicalMaterial({ color: '#f2ece4', roughness: 0.2, clearcoat: 1 }), iris = new THREE.MeshStandardMaterial({ color: opt.eyes ?? '#4a3a2a', roughness: 0.3 }), pupil = new THREE.MeshStandardMaterial({ color: '#0a0806', roughness: 0.2 });
  const browMat = new THREE.MeshStandardMaterial({ color: opt.hair ?? '#3a2a1e', roughness: 0.8 });
  for (const k of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(k * 0.03 * S, 0.014 * S, 0.074 * S); head.add(eye);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0125 * S, 14, 10), white); eye.add(ball);
    const ir = new THREE.Mesh(new THREE.CircleGeometry(0.0068 * S, 16), iris); ir.position.z = 0.0126 * S; eye.add(ir);
    const pu = new THREE.Mesh(new THREE.CircleGeometry(0.003 * S, 12), pupil); pu.position.z = 0.0128 * S; eye.add(pu);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0138 * S, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), skin); lid.rotation.x = kneel ? 0.5 : 0.25; eye.add(lid);
    const brow = add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.0025 * S, 0.022 * S, 4, 8), browMat)); brow.rotation.z = Math.PI / 2 + k * 0.15; brow.position.set(k * 0.031 * S, 0.036 * S, 0.09 * S);
    // 耳
    const ear = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.022 * S, 10, 8), skin)); ear.scale.set(0.45, 1, 0.75); ear.position.set(k * 0.092 * S, 0.0, -0.005 * S);
  }
  // 口：上唇と下唇
  const lipMat = new THREE.MeshPhysicalMaterial({ color: opt.lips ?? '#b0685a', roughness: 0.45, clearcoat: 0.3 });
  const ul = add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.0035 * S, 0.02 * S, 4, 8), lipMat)); ul.rotation.z = Math.PI / 2; ul.position.set(0, -0.045 * S, 0.088 * S);
  const ll = add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.004 * S, 0.016 * S, 4, 8), lipMat)); ll.rotation.z = Math.PI / 2; ll.position.set(0, -0.053 * S, 0.086 * S);
  if (opt.beard) { const bd = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.075 * S, 16, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), hair)); bd.scale.set(0.95, 1.1, 1.15); bd.position.set(0, -0.03 * S, 0.012 * S); }
  const hairCap = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.106 * S, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hair)); hairCap.scale.set(0.95, 1.2, 1.05); hairCap.rotation.x = -0.25; hairCap.position.set(0, 0.018 * S, -0.012 * S);
  if (opt.skirt && !opt.bonnet) { const bun = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 10, 8), hair)); bun.position.set(0, 0.04 * S, -0.1 * S); }
  if (opt.bonnet) { // 白い頭巾（コワフ）
    // 頭の後ろ半分を包む小さな白い頭巾（顔は見える）と、うなじに垂れる布
    const coif = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.112 * S, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(opt.bonnet, 0.9))); coif.scale.set(0.98, 1.05, 1.0); coif.rotation.x = -0.75; coif.position.set(0, 0.02 * S, -0.03 * S);
    const lap = add(head, new THREE.Mesh(new THREE.PlaneGeometry(0.16 * S, 0.1 * S), new THREE.MeshStandardMaterial({ color: opt.bonnet, roughness: 0.9, side: THREE.DoubleSide }))); lap.position.set(0, -0.07 * S, -0.09 * S); lap.rotation.x = 0.3;
  }
  if (opt.hat) { // 山高帽
    const hm = mat(opt.hat, 0.5);
    add(head, new THREE.Mesh(new THREE.CylinderGeometry(0.17 * S, 0.17 * S, 0.012 * S, 24), hm)).position.y = 0.075 * S;
    const crown = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.11 * S, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), hm)); crown.scale.set(1, 1.05, 1.08); crown.position.y = 0.08 * S;
  }
  // 腕：肩→肘→手
  for (const k of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(k * 0.19 * S, 0.47 * S, 0); waist.add(shoulder);
    add(shoulder, new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 12, 10), top));
    const fwd = opt.armsForward ?? (kneel ? 1.1 : 0);
    shoulder.rotation.set(-fwd, 0, k * (fwd ? 0.18 : 0.12));
    add(shoulder, cap(0.05, 0.2, top)).position.y = -0.15 * S;
    const elbow = new THREE.Group(); elbow.position.y = -0.3 * S; shoulder.add(elbow);
    elbow.rotation.x = -(opt.bend ?? (kneel ? 0.5 : 0.15));
    const sleeveCol = opt.skirt && opt.rolled !== false ? skin : top; // 洗濯女は袖をまくる
    add(elbow, cap(0.042, 0.19, sleeveCol)).position.y = -0.13 * S;
    const hand = add(elbow, new THREE.Mesh(new THREE.CapsuleGeometry(0.03 * S, 0.05 * S, 6, 10), skin)); hand.scale.set(1, 1, 0.55); hand.position.y = -0.3 * S;
    const thumb = add(elbow, new THREE.Mesh(new THREE.CapsuleGeometry(0.011 * S, 0.03 * S, 4, 6), skin)); thumb.position.set(k * -0.025 * S, -0.29 * S, 0.012 * S); thumb.rotation.z = k * 0.6;
    if (opt.hold && k === 1) { const cloth = add(elbow, new THREE.Mesh(new THREE.PlaneGeometry(0.35 * S, 0.45 * S, 4, 4), new THREE.MeshStandardMaterial({ color: opt.hold, roughness: 0.9, side: THREE.DoubleSide }))); cloth.position.set(-0.17 * S, -0.48 * S, 0.02 * S); const pp = cloth.geometry.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getY(i) * 20) * 0.02); cloth.geometry.computeVertexNormals(); }
  }
  return g;
}

/** 木の葉の塊（低ポリの球をゆがめて重ね、葉のムラのある質感） */
export function foliage(colStops, n, spread, h, rMin, rMax, seed) {
  const R = rng(seed);
  const mat = new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(128, seed, [[8, 0.4], [32, 0.3], [64, 0.3]]), colStops)), normalMap: normalMap(noiseCanvas(128, seed + 1, [[32, 0.5], [64, 0.5]]), 4), roughness: 0.9 });
  const g = new THREE.Group();
  for (let k = 0; k < n; k++) {
    const geo = new THREE.IcosahedronGeometry(rMin + R() * (rMax - rMin), 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + (R() - 0.5) * 0.25; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
    geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, mat); s.position.set((R() - 0.5) * spread, h * (0.3 + R() * 0.7), (R() - 0.5) * spread * 0.7); s.castShadow = true; s.receiveShadow = true;
    g.add(s);
  }
  return g;
}
