// 「現実に再現した世界」を作る共通の道具：絵の具で塗ったような質感、形、ピースの仕上げ
import * as THREE from 'three';
import { rng } from './painter.js';
import { computeOrderByMask } from './diorama.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
/** 動かない物（家具・建物・壁など）の中に散らばったピースがめり込まないよう、真上から調べるための準備 */
function staticBlockers(pieces) {
  const root = pieces[0]?.group.parent;
  if (!root) return [];
  root.updateMatrixWorld(true);
  const pieceSet = new Set(pieces.map((p) => p.group));
  const out = [];
  const walk = (o) => {
    if (pieceSet.has(o)) return; // ピースそのものは別に調べる
    if (o.isMesh && !o.isInstancedMesh && o.visible !== false) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && !m.transparent && !(m.blending && m.blending !== THREE.NormalBlending)) {
        const box = new THREE.Box3().setFromObject(o);
        if (box.max.y - box.min.y > 0.25) out.push({ mesh: o, box }); // 平らな地面や敷物は調べない
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

export function scatterFloor(pieces, seed, room) {
  const R = rng(seed), placed = [];
  const blockers = staticBlockers(pieces);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  // ピースの足もとの大きさ（向きによらない半径）と高さ
  const size = new Map();
  for (const p of pieces) {
    const g = p.group, q = g.quaternion.clone(), pos = g.position.clone();
    g.quaternion.identity(); g.position.set(0, 0, 0); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g);
    g.quaternion.copy(q); g.position.copy(pos); g.updateMatrixWorld(true);
    const rad = Math.max(0.05, Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z)) * 0.8);
    size.set(p, { rad, h: Math.max(0.05, b.max.y - Math.min(0, b.min.y)) });
  }
  /** その場所の足もとに、動かない物が（地面より明らかに高く）あるか */
  const occupied = (p, v) => {
    const { rad, h } = size.get(p);
    const tol = Math.max(0.3, h * 0.15);
    const pts = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45]];
    for (const [ax, az] of pts) {
      const x = v.x + ax * rad, z = v.z + az * rad, top = v.y + h + 0.5;
      const near = blockers.filter((b) => x >= b.box.min.x && x <= b.box.max.x && z >= b.box.min.z && z <= b.box.max.z && b.box.max.y > v.y + tol);
      if (!near.length) continue;
      ray.set(new THREE.Vector3(x, top, z), down); ray.far = top - (v.y + tol);
      if (ray.intersectObjects(near.map((b) => b.mesh), false).length) return true;
      // 先に散らしたピースの上にも置かない（光のスプライトなどメッシュ以外は調べない）
      if (placedMeshes.length && ray.intersectObjects(placedMeshes, false).length) return true;
    }
    return false;
  };
  const placedMeshes = [];
  for (const p of pieces) {
    if (p.type === 'wall') continue;
    p.locked = false;
    const me = size.get(p);
    let best = null, fallback = null, checks = 0;
    for (let t = 0; t < 600 && !best; t++) {
      // 狭い場所では少しずつ条件をゆるめる（重なりの許容を広げ、最後は動かない物の確認だけ）
      const relax = t < 250 ? 1 : t < 450 ? 0.55 : 0;
      const mg = Math.min(me.rad, (room.x1 - room.x0) / 4);
      const v = new THREE.Vector3(room.x0 + mg + R() * (room.x1 - room.x0 - 2 * mg), p.scatterY ?? p.home.pos.y, room.z0 + mg * 0.5 + R() * Math.max(0.01, room.zMax - room.z0 - mg * 0.5));
      if (p.lie && room.lieZ) v.z = room.lieZ[0] + R() * (room.lieZ[1] - room.lieZ[0]); // 倒れる物は、花が手前を向くよう奥に根元
      if (room.avoidX != null && Math.abs(v.x) < room.avoidX) continue;            // 花瓶の前後（隠れる所）は避ける
      const hx = Math.hypot(v.x - p.home.pos.x, v.z - p.home.pos.z);
      if (hx < (room.minHome ?? 1.0)) continue;
      // ほかの散らばったピースと重ならない（足もとの大きさで）
      const gap = Math.min(room.gap ?? 0.7, 0.25);
      if (relax && placed.some((q) => Math.hypot(q.v.x - v.x, q.v.z - v.z) < (q.rad + me.rad) * relax + gap)) continue;
      fallback ??= v;
      if (!p.lie) { // 家具や建物の中には置かない（確認できなかったときは、そのまま置く）
        if (checks++ >= 80) break;
        let busy = false; try { busy = occupied(p, v); } catch (e) { console.warn('scatter check skipped', e); }
        if (busy) continue;
      }
      best = v;
    }
    best ??= fallback ?? new THREE.Vector3(0, p.scatterY ?? p.home.pos.y, room.zMax);
    placed.push({ v: best, rad: me.rad });
    p.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) placedMeshes.push(o); });
    p.group.position.copy(best);
    p.group.rotation.order = 'YXZ';
    const yaw = p.lie && room.lieZ ? (R() - 0.5) * 1.6 : p.home.rot + ((2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1) * Math.PI) / 12;
    p.group.rotation.set(p.lie ?? 0, yaw, 0);
    p.group.updateMatrixWorld(true);
    if (p.lie) { // 横に寝かせて、天板（lieY）の上に乗せる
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

/* 布と髪の質感（人のかたちで使う） */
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

/* ---------- 人のかたち：形をつくる道具 ---------- */
const _sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _se = (c, n) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n); // 超楕円（角の丸い四角に近い断面）
const _G = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy));
/** なめらかな1次元の補間（Catmull-Rom）。knots: [[t, 値], ...]（t は昇順） */
function _spline(knots, t) {
  const n = knots.length;
  if (t <= knots[0][0]) return knots[0][1];
  if (t >= knots[n - 1][0]) return knots[n - 1][1];
  let i = 0; while (t > knots[i + 1][0]) i++;
  const u = (t - knots[i][0]) / (knots[i + 1][0] - knots[i][0]);
  const p0 = knots[Math.max(0, i - 1)][1], p1 = knots[i][1], p2 = knots[i + 1][1], p3 = knots[Math.min(n - 1, i + 2)][1];
  return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
}
/**
 * 網目の曲面：fn(u, v) → [x, y, z]。u は周、v は長さの方向。
 * UV はメートル（布の織り目がどこでも同じ細かさになる）。継ぎ目と極の法線はそろえる。
 * o.hint(p) は外向きの目安の向き（なければ重心から外へ）。o.cap0 / o.cap1 で両端にふたをする。
 */
function _surface(nu, nv, fn, o = {}) {
  const W = nu + 1, N = W * (nv + 1), pos = new Float32Array(N * 3), uv = new Float32Array(N * 2);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.set(fn(i / nu, j / nv), (j * W + i) * 3);
  const d = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  for (let j = 0; j <= nv; j++) { let s = 0; for (let i = 0; i <= nu; i++) { const k = j * W + i; if (i) s += d(k, k - 1); uv[k * 2] = s; } }
  for (let i = 0; i <= nu; i++) { let s = 0; for (let j = 0; j <= nv; j++) { const k = j * W + i; if (j) s += d(k, k - W); uv[k * 2 + 1] = s; } }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, e = c + 1; idx.push(a, b, c, b, e, c); }
  let cx = 0, cy = 0, cz = 0; for (let k = 0; k < N; k++) { cx += pos[k * 3]; cy += pos[k * 3 + 1]; cz += pos[k * 3 + 2]; } cx /= N; cy /= N; cz /= N;
  let flip = o.flip;
  if (flip === undefined) {
    let vol = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const mx = (pos[a] + pos[b] + pos[c]) / 3, my = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, mz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      const h = o.hint ? o.hint(mx, my, mz) : [mx - cx, my - cy, mz - cz];
      vol += nx * h[0] + ny * h[1] + nz * h[2];
    }
    flip = vol < 0;
  }
  if (flip) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.computeVertexNormals();
  const nr = geo.attributes.normal, avg = (list) => { let x = 0, y = 0, z = 0; for (const k of list) { x += nr.getX(k); y += nr.getY(k); z += nr.getZ(k); } const l = Math.hypot(x, y, z) || 1; for (const k of list) nr.setXYZ(k, x / l, y / l, z / l); };
  for (let j = 0; j <= nv; j++) if (d(j * W, j * W + nu) < 1e-6) avg([j * W, j * W + nu]);
  for (const j of [0, nv]) if (d(j * W, j * W + (nu >> 1)) < 1e-6) avg(Array.from({ length: W }, (_, i) => j * W + i));
  // ふた（平らな面）
  const caps = [];
  for (const [on, j] of [[o.cap0, 0], [o.cap1, nv]]) {
    if (!on) continue;
    const cp = [], cu = [], ci = []; let mx = 0, my = 0, mz = 0;
    for (let i = 0; i <= nu; i++) { const k = (j * W + i) * 3; cp.push(pos[k], pos[k + 1], pos[k + 2]); cu.push(pos[k], pos[k + 2]); mx += pos[k] / W; my += pos[k + 1] / W; mz += pos[k + 2] / W; }
    cp.push(mx, my, mz); cu.push(mx, mz);
    for (let i = 0; i < nu; i++) ci.push(W, i, i + 1);
    const ux = cp[3] - cp[0], uy = cp[4] - cp[1], uz = cp[5] - cp[2], vx = mx - cp[0], vy = my - cp[1], vz = mz - cp[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    let s = 0; for (let i = 0; i < nu; i++) { const a = i * 3, b = (i + 1) * 3; const ax = cp[a] - mx, ay = cp[a + 1] - my, az = cp[a + 2] - mz, bx = cp[b] - mx, by = cp[b + 1] - my, bz = cp[b + 2] - mz; s += (ay * bz - az * by) * (mx - cx) + (az * bx - ax * bz) * (my - cy) + (ax * by - ay * bx) * (mz - cz); }
    if (s > 0) for (let t = 0; t < ci.length; t += 3) { const q = ci[t + 1]; ci[t + 1] = ci[t + 2]; ci[t + 2] = q; }
    void n;
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2)); cg.setIndex(ci); cg.computeVertexNormals();
    caps.push(cg);
  }
  if (caps.length) geo = mergeGeometries([geo, ...caps]);
  return geo;
}
/** 球の向き：極を +z（前）に向け、極のまわりに網目を密にする（顔・目のこまかい形のため） */
function _frontDir(u, v, ex, tilt) {
  const th = Math.PI * Math.pow(v, ex), ph = 2 * Math.PI * u;
  const x = Math.sin(th) * Math.sin(ph), y = Math.sin(th) * Math.cos(ph), z = Math.cos(th);
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [x, y * c - z * s, y * s + z * c];
}
const _upDir = (u, v) => { const th = Math.PI * v, ph = 2 * Math.PI * u; return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)]; };

/**
 * 頭の形（メートル、原点は頭の中心＝目の高さ）。方向 d から表面の点を返す。
 * 頭蓋の楕円体に、あごへのすぼまり・額・眉の張り出し・目のくぼみ・鼻・頬骨・唇・あご先を彫りこむ。
 */
function _headPoint(d, fem) {
  const [dx, dy, dz] = d;
  let x = dx * (fem ? 0.071 : 0.074), y = dy * (dy > 0 ? 0.116 : 0.118), z = dz * (dz > 0 ? 0.091 : 0.103);
  const t = Math.max(0, -y / 0.118);
  x *= 1 - (fem ? 0.3 : 0.25) * _sst(0.12, 1, t) + (fem ? 0 : 0.05) * _G(t - 0.55, 0, 0.2, 1); // あごへ細く（男はえらが張る）
  if (z < 0) z *= 1 - 0.55 * _sst(0.05, 0.85, t); // 首のうしろは頭より細い
  else z *= 1 - 0.1 * _sst(0.3, 1, t);
  if (z > 0 && y > 0.02) z *= 1 - 0.06 * _sst(0.02, 0.1, y); // 額は少し後ろへ
  const ax = Math.abs(x), wf = _sst(0.02, 0.065, z);
  let n = 0;
  n += (fem ? 0.0022 : 0.0045) * _G(ax - 0.028, y - 0.021, 0.028, 0.0075);                      // 眉の張り出し
  n -= 0.0065 * _G(ax - 0.031, y - 0.002, 0.016, 0.0105);                                        // 目のくぼみ
  n += 0.0035 * _G(ax - 0.047, y + 0.016, 0.016, 0.012);                                         // 頬骨
  n -= 0.0025 * _G(ax - 0.05, y + 0.05, 0.014, 0.016);                                          // 頬のこけ
  const nb = y > -0.031 ? 0.003 + (fem ? 0.009 : 0.012) * _sst(0.012, -0.03, y) : (fem ? 0.015 : 0.0175) * _sst(-0.043, -0.031, y);
  const nw = 0.007 + 0.0095 * _sst(0.01, -0.033, y);
  n += nb * Math.exp(-(x * x) / (nw * nw)) * _sst(0.016, 0.006, y + 0.0);                         // 鼻（鼻筋→鼻先）
  n += 0.0055 * _G(ax - 0.0125, y + 0.031, 0.007, 0.0055);                                      // 小鼻
  n += 0.0028 * _G(x, y + 0.054, 0.032, 0.024);                                                  // 口もとのふくらみ（歯列）
  n -= 0.0018 * _G(ax - 0.026, y + 0.042, 0.005, 0.012);                                        // ほうれい線
  n += (fem ? 0.0034 : 0.003) * _G(x, y + 0.0505, 0.023, 0.0042);                               // 上唇
  n -= 0.0012 * _G(x, y + 0.0562, 0.025, 0.0013);                                               // 唇の合わせ目
  n += (fem ? 0.0036 : 0.0032) * _G(x, y + 0.0612, 0.019, 0.0048);                              // 下唇
  n -= 0.0028 * _G(x, y + 0.0725, 0.02, 0.0045);                                                // 唇の下のくぼみ
  n += (fem ? 0.0055 : 0.0075) * _G(x, y + 0.093, 0.022, 0.014);                                 // あご先
  n -= 0.0035 * _G(ax - 0.066, y - 0.03, 0.012, 0.02) * _sst(-0.02, 0.03, z);                   // こめかみ
  n *= y > 0.06 ? 1 : wf;
  const l = Math.hypot(x, y, z) || 1;
  return [x + x / l * n, y + y / l * n, z + z / l * n];
}
const _pfCache = new Map();
const _cached = (key, make) => { let v = _pfCache.get(key); if (v === undefined) { v = make(); _pfCache.set(key, v); } return v; };

/** 頭の網目と、色の重み（唇・頬の赤み・目のくぼみの陰・ひげの剃りあと） */
function _headMesh(fem) {
  return _cached('head' + fem, () => {
    const geo = _surface(40, 30, (u, v) => _headPoint(_frontDir(u, v, 1.45, 0.12), fem));
    const p = geo.attributes.position, n = p.count, w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(x), front = _sst(0.03, 0.07, z);
      const lip = Math.max(_G(x, y + 0.0505, 0.019, 0.0036), _G(x, y + 0.0605, 0.016, 0.0042)) * front;
      const cheek = _G(ax - 0.045, y + 0.022, 0.018, 0.018) * front;
      const ao = Math.max(_G(ax - 0.026, y - 0.004, 0.012, 0.009) * front, _G(ax - 0.009, y + 0.036, 0.004, 0.003) * front * 0.4, _sst(-0.08, -0.115, y) * 0.6);
      const stub = _sst(-0.02, -0.045, y) * _sst(-0.01, 0.03, z) * (1 - lip) + _G(x, y + 0.043, 0.03, 0.006) * front * (1 - lip);
      w.set([lip, cheek, ao, stub], i * 4);
    }
    return { geo, w };
  });
}
function _ellipsoid(rx, ry, rz, nu = 12, nv = 8) { return _surface(nu, nv, (u, v) => { const d = _upDir(u, v); return [d[0] * rx, d[1] * ry, d[2] * rz]; }); }

/** 髪：頭の表面から少し浮かせた殻。生え際の外側は頭の中へしまう。fem は分け目が中央で、後ろでまとめる */
// 生え際（頭の中心から見た方位 |az| → 仰角 el）
const _HAIRLINE = [
  [[0, 0.43], [0.55, 0.4], [0.9, 0.32], [1.18, 0.12], [1.33, -0.12], [1.48, -0.12], [1.62, 0.24], [1.9, 0.26], [2.2, -0.2], [2.6, -0.48], [3.15, -0.56]],
  [[0, 0.4], [0.6, 0.36], [0.95, 0.24], [1.25, 0.06], [1.45, 0.08], [1.62, 0.24], [1.95, 0.22], [2.3, -0.22], [2.7, -0.48], [3.15, -0.55]],
];
/** ひげの覆い具合と厚み（頭の表面の点 p と方向 d から） */
function _beardMask(p, d, beard, mous) {
  const x = Math.abs(p[0]), y = p[1], z = p[2];
  const az = Math.abs(Math.atan2(d[0], d[2])), el = Math.asin(Math.max(-1, Math.min(1, d[1])));
  let cover = 0, th = 0;
  if (beard) {
    const lim = _spline([[0, -0.27], [0.6, -0.2], [1.0, -0.1], [1.25, 0.02], [1.42, 0.02], [1.55, -0.7]], az);
    const mb = _sst(lim, lim - 0.08, el) * (1 - Math.exp(-((x / 0.021) ** 4) - (((y + 0.057) / 0.0105) ** 4)));
    cover = Math.max(cover, mb); th += mb * (0.007 + 0.014 * _sst(-0.07, -0.125, y) + 0.004 * _sst(0.03, 0.0, z));
  }
  if (mous) {
    const droop = 0.006 * _sst(0.012, 0.032, x);
    const mm = Math.exp(-((x / 0.033) ** 4) - (((y + 0.0425 + droop) / 0.0065) ** 2)) * _sst(0.045, 0.07, z);
    cover = Math.max(cover, mm); th = Math.max(th, mm * (0.0055 - 0.002 * _sst(0.02, 0.034, x)));
  }
  return [cover, th];
}
function _hairShell(fem) {
  return _cached('hair' + fem, () => {
    const HL = _HAIRLINE[fem ? 1 : 0];
    return _surface(28, 20, (u, v) => {
      const d = _upDir(u, v), p = _headPoint(d, fem);
      const az = Math.abs(Math.atan2(d[0], d[2])), el = Math.asin(Math.max(-1, Math.min(1, d[1])));
      const inside = _sst(0.01, 0.1, el - _spline(HL, az));
      let T;
      if (fem) {
        T = 0.0045 + 0.003 * _sst(0.5, 1, d[1]) + 0.005 * Math.exp(-((az / 0.8) ** 2)) * _sst(0.3, 0.5, el) * _sst(0.75, 0.55, el); // 前髪のふくらみ
        T *= 1 - 0.65 * Math.exp(-((d[0] / 0.035) ** 2)) * _sst(0.25, 0.6, d[1]) * _sst(-0.3, 0.2, d[2]); // 中央の分け目
      } else {
        T = 0.006 + 0.004 * _sst(0.1, 0.9, d[1]) - 0.002 * _sst(0.4, 0.0, d[1]) * _sst(0.5, 0.95, Math.abs(d[0]));
        T += 0.004 * Math.exp(-((az / 0.6) ** 2)) * _sst(0.4, 0.6, el) * _sst(0.95, 0.75, el);                              // 前のふくらみ
        T += 0.004 * _sst(-0.3, 0.1, d[0]) * _sst(0.45, 0.8, d[1]);                                   // 分け目の右側に寄せた量
        T *= 1 - 0.7 * Math.exp(-(((d[0] + 0.32) / 0.04) ** 2)) * _sst(0.3, 0.6, d[1]) * _sst(-0.4, 0.0, d[2]); // 左の分け目
      }
      const wave = 1 + 0.12 * Math.sin(u * 2 * Math.PI * 23 + v * 9) * Math.sin(v * 31);
      const off = -0.003 + (T * wave + 0.003) * inside;
      return [p[0] + d[0] * off, p[1] + d[1] * off, p[2] + d[2] * off];
    });
  });
}
/** ひげ：口ひげ（moustache）とあごひげ（beard）。頭の表面に沿った殻 */
function _beardShell(beard, mous) {
  return _cached('beard' + beard + mous, () => _surface(26, 20, (u, v) => {
    const d = _frontDir(u, v, 1.3, 0.5), p = _headPoint(d, false);
    const [cover, th] = _beardMask(p, d, beard, mous);
    const off = -0.003 + (th + 0.003) * _sst(0.1, 0.55, cover);
    return [p[0] + d[0] * off, p[1] + d[1] * off, p[2] + d[2] * off];
  }));
}
/** 白い頭巾（コワフ）：頭の後ろ半分と頭頂を包む布と、顔のまわりのひだ飾り */
function _coif() {
  return _cached('coif', () => {
    const nC = new THREE.Vector3(0, -0.22, 1).normalize(), cC = 0.28, bun = new THREE.Vector3(0, 0.35, -1).normalize();
    const shell = _surface(30, 20, (u, v) => {
      const d = _upDir(u, v), p = _headPoint(d, true), el = Math.asin(Math.max(-1, Math.min(1, d[1])));
      const dot = d[0] * nC.x + d[1] * nC.y + d[2] * nC.z;
      const cover = _sst(0, 0.035, cC - dot) * _sst(-0.66, -0.58, el);
      const db = (d[0] - bun.x) ** 2 + (d[1] - bun.y) ** 2 + (d[2] - bun.z) ** 2;
      const th = 0.011 + 0.008 * _sst(0.2, -0.6, dot) + 0.03 * Math.exp(-db / 0.12) + 0.0015 * Math.sin(u * 2 * Math.PI * 14) * _sst(0, -0.4, dot);
      const off = -0.004 + (th + 0.004) * cover;
      return [p[0] + d[0] * off, p[1] + d[1] * off, p[2] + d[2] * off];
    });
    // ひだ飾り：前の縁にそって立つ帯
    const e1 = new THREE.Vector3(1, 0, 0), e2 = new THREE.Vector3().crossVectors(nC, e1).normalize(), R = Math.sqrt(1 - cC * cC);
    const frill = _surface(48, 2, (u, v) => {
      const t = -0.55 + u * (Math.PI + 1.1);
      const d = nC.clone().multiplyScalar(cC).addScaledVector(e1, Math.cos(t) * R).addScaledVector(e2, Math.sin(t) * R).normalize();
      const p = _headPoint([d.x, d.y, d.z], true), base = new THREE.Vector3(...p).addScaledVector(d, 0.01);
      const out = nC.clone().multiplyScalar(0.75).addScaledVector(d, 0.65).normalize();
      const w = (0.016 + 0.008 * _sst(0.5, 1, Math.sin(t))) * v, rf = Math.sin(u * Math.PI * 34);
      base.addScaledVector(out, w).addScaledVector(d, 0.004 * rf * v).addScaledVector(nC, 0.003 * rf * v);
      return [base.x, base.y, base.z];
    }, { hint: (x, y, z) => [nC.x, nC.y, nC.z] });
    return { shell, frill };
  });
}
/** 山高帽：丸い山と、両脇が反りあがったつば、リボン */
function _bowler() {
  return _cached('bowler', () => {
    const PR = [[1.0, 0.036], [1.42, 0.04], [1.6, 0.047], [1.64, 0.055], [1.58, 0.061], [1.44, 0.053], [1.05, 0.05], [1.0, 0.058], [1.0, 0.085], [0.97, 0.112], [0.88, 0.138], [0.62, 0.157], [0.3, 0.164], [0, 0.166]];
    const shape = (u, v, rOff = 0) => {
      const f = v * (PR.length - 1), i = Math.min(PR.length - 2, Math.floor(f)), t = f - i;
      const r = PR[i][0] + (PR[i + 1][0] - PR[i][0]) * t + rOff, yy = PR[i][1] + (PR[i + 1][1] - PR[i][1]) * t;
      const a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const brim = _sst(1.08, 1.5, r);
      return [s * r * 0.079, yy + 0.022 * s * s * brim * brim - 0.006 * c * brim, c * r * 0.099 - 0.004];
    };
    const hat = _surface(32, (PR.length - 1) * 2, (u, v) => shape(u, v), { hint: (x, y, z) => [x, y - 0.05, z] });
    const band = _surface(40, 2, (u, v) => shape(u, (7 + v * 0.9) / 13, 0.012));
    return { hat, band };
  });
}
/** 靴（編み上げの革靴）：足首を原点に、つま先は +z */
function _shoe() {
  return _cached('shoe', () => {
    const body = _surface(14, 14, (u, v) => {
      const zz = -0.062 + v * 0.29, a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      let w = _spline([[0, 0.03], [0.2, 0.036], [0.5, 0.04], [0.72, 0.047], [0.9, 0.04], [1, 0.03]], v);
      w *= Math.sqrt(Math.max(0, 1 - ((v - 0.12) / 0.12) ** 2 * (v < 0.12))) * Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2 * (v > 0.86)));
      const top = -0.083 + _spline([[0, 0.1], [0.3, 0.11], [0.5, 0.075], [0.75, 0.05], [0.92, 0.04], [1, 0.022]], v);
      const bot = -0.085 + 0.012 * _sst(0.82, 1, v) ** 2, mid = bot + 0.014;
      const y = c > 0 ? mid + (top - mid) * _se(c, 2.2) : mid + (mid - bot) * _se(c, 5);
      return [w * _se(s, 2.6), y, zz];
    });
    const shaft = _surface(14, 3, (u, v) => { const a = u * Math.PI * 2; const r = 0.041 - 0.003 * v; return [Math.sin(a) * r, -0.04 + v * 0.12, Math.cos(a) * r * 1.1 - 0.005]; });
    const heel = new THREE.BoxGeometry(0.056, 0.022, 0.07); heel.translate(0, -0.08, -0.03);
    return mergeGeometries([body, shaft, heel]);
  });
}
function _indexed(g) { if (g.index) return g; g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); return g; }
/** 手：手のひらと、軽く曲げた指（基節・中節）と親指。手首を原点に指は -y、手のひらは体の側（-k x） */
function _hand(k, fem) {
  return _cached('hand' + k + fem, () => {
    const root = new THREE.Object3D(), m = new THREE.MeshBasicMaterial(), sc = fem ? 0.88 : 1;
    const put = (par, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
    const node = (par, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
    root.scale.setScalar(sc);
    // 手のひら（甲はわずかに丸く、手のひらは平ら）
    put(root, _surface(12, 8, (u, v) => {
      const a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), yy = -0.004 - v * 0.088;
      const wz = 0.03 + 0.012 * _sst(0, 0.5, v), tx = 0.011 + 0.004 * _sst(0, 0.6, v) - 0.004 * _sst(0.85, 1, v);
      return [tx * _se(s, 2.4) * (s * k < 0 ? 0.8 : 1), yy, wz * _se(c, 3)];
    }, {}), 0, 0, 0);
    // 指：前（+z）から人さし指・中指・薬指・小指
    const F = [[0.026, 0.044, 0.038, 0.0082], [0.0088, 0.048, 0.042, 0.0085], [-0.0088, 0.045, 0.039, 0.008], [-0.025, 0.036, 0.031, 0.0071]];
    F.forEach(([zz, l1, l2, r], i) => {
      const curl = 0.35 + i * 0.12;
      const b = node(root, 0, -0.088, zz, -zz * 2.2, 0, -k * curl);
      put(b, _ellipsoid(r, l1 / 2 + r * 0.6, r, 6, 5).translate(0, -l1 / 2, 0), 0, 0, 0);
      const mj = node(b, 0, -l1, 0, 0, 0, -k * (0.55 + i * 0.1));
      put(mj, _ellipsoid(r * 0.88, l2 / 2 + r * 0.4, r * 0.85, 6, 5).translate(0, -l2 / 2, 0), 0, 0, 0);
    });
    // 親指
    const th = node(root, -k * 0.004, -0.024, 0.03, -0.75, 0, -k * 0.45);
    put(th, _ellipsoid(0.0115, 0.027, 0.0105, 6, 5).translate(0, -0.02, 0), 0, 0, 0);
    const t2 = node(th, 0, -0.038, 0, 0.15, 0, -k * 0.4);
    put(t2, _ellipsoid(0.0095, 0.019, 0.009, 6, 5).translate(0, -0.016, 0), 0, 0, 0);
    return _bake(root).get(m)[0];
  });
}
/** 子を持つ Object3D を、材質ごとに1つの形へまとめる（位置・回転・大きさは形に焼きこむ） */
function _bake(root) {
  root.updateMatrixWorld(true);
  const lists = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    if (o.matrixWorld.determinant() < 0 && g.index) { const a = g.index.array; for (let t = 0; t < a.length; t += 3) { const s = a[t + 1]; a[t + 1] = a[t + 2]; a[t + 2] = s; } }
    const keep = ['position', 'normal', 'uv']; if (o.material.vertexColors) keep.push('color');
    for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (o.material.vertexColors && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    _indexed(g);
    if (!lists.has(o.material)) lists.set(o.material, []);
    lists.get(o.material).push(g);
  });
  const out = new Map();
  for (const [m, gs] of lists) out.set(m, [gs.length === 1 ? gs[0] : mergeGeometries(gs)]);
  return out;
}

/* 体の断面（立ち姿、h=1.7 のメートル）。rx：半幅、rzF/rzB：前/後ろの厚み、cz：前後のずれ */
const _BODY_M = {
  rx: [[0.93, 0.152], [1.03, 0.148], [1.15, 0.155], [1.24, 0.163], [1.30, 0.168], [1.36, 0.165], [1.40, 0.146], [1.425, 0.104], [1.447, 0.062]],
  rzF: [[0.93, 0.100], [1.03, 0.098], [1.15, 0.104], [1.24, 0.110], [1.30, 0.106], [1.36, 0.092], [1.40, 0.080], [1.425, 0.068], [1.447, 0.058]],
  rzB: [[0.93, 0.102], [1.03, 0.092], [1.15, 0.096], [1.24, 0.102], [1.30, 0.104], [1.36, 0.098], [1.40, 0.088], [1.425, 0.072], [1.447, 0.058]],
  cz: [[0.9, 0], [1.3, 0], [1.447, -0.012]], s0: 1.32, s1: 1.43, sAmt: 0.05, sw: 0.17,
};
const _JACKET = {
  rx: [[0.74, 0.19], [0.84, 0.181], [0.95, 0.171], [1.03, 0.167], [1.15, 0.172], [1.24, 0.179], [1.30, 0.183], [1.36, 0.181], [1.40, 0.161], [1.425, 0.114], [1.455, 0.071]],
  rzF: [[0.74, 0.128], [0.84, 0.124], [0.95, 0.117], [1.03, 0.114], [1.15, 0.12], [1.24, 0.126], [1.30, 0.12], [1.36, 0.104], [1.40, 0.092], [1.425, 0.08], [1.455, 0.068]],
  rzB: [[0.74, 0.142], [0.84, 0.135], [0.95, 0.122], [1.03, 0.11], [1.15, 0.112], [1.24, 0.118], [1.30, 0.118], [1.36, 0.112], [1.40, 0.1], [1.425, 0.084], [1.455, 0.068]],
  cz: _BODY_M.cz, s0: 1.32, s1: 1.43, sAmt: 0.05, sw: 0.18,
};
const _BODY_F = {
  rx: [[0.90, 0.118], [1.00, 0.107], [1.08, 0.117], [1.18, 0.138], [1.24, 0.145], [1.30, 0.149], [1.35, 0.147], [1.39, 0.128], [1.415, 0.094], [1.437, 0.052]],
  rzF: [[0.90, 0.088], [1.00, 0.082], [1.08, 0.095], [1.18, 0.12], [1.24, 0.116], [1.30, 0.097], [1.35, 0.08], [1.39, 0.07], [1.415, 0.06], [1.437, 0.05]],
  rzB: [[0.90, 0.092], [1.00, 0.082], [1.08, 0.084], [1.18, 0.088], [1.24, 0.092], [1.30, 0.094], [1.35, 0.088], [1.39, 0.078], [1.415, 0.065], [1.437, 0.05]],
  cz: [[0.9, 0], [1.3, 0], [1.437, -0.01]], s0: 1.31, s1: 1.42, sAmt: 0.045, sw: 0.15,
};
function _bodyPt(P, a, y, off = 0, n = 2.5) {
  const s = Math.sin(a), c = Math.cos(a);
  const rx = _spline(P.rx, y) + off, rz = (c > 0 ? _spline(P.rzF, y) : _spline(P.rzB, y)) + off;
  const x = rx * _se(s, n), z = rz * _se(c, n) + _spline(P.cz, y);
  return [x, y - P.sAmt * _sst(P.s0, P.s1, y) * Math.min(1.2, (x / P.sw) ** 2), z];
}

/**
 * 人のかたち（19世紀末の南仏の人々）。関節のある体：腰・膝・足首、肩・肘・手首と指、首・頭・髪。
 * 立ち姿の寸法で作って姿勢の角度で曲げ、最後に材質ごとに1つの形へまとめる（軽くするため）。
 * colors: [上着（胴）, 下（スカート・ズボン）, チョッキなど]
 * opt: { skirt, hat（色：男の山高帽）, bonnet（色：女の頭巾）, apron（色）, shawl（色）, pose: 'stand'|'walk'|'kneel'|'sit',
 *        lean, armsForward, bend, hold（手に持つ布の色）, rolled（袖まくり）, beard, moustache, hair, eyes, lips, skin }
 * 原点は足もと（中央）、顔は +z を向く。
 */
export function personFigure(colors, h = 1.7, opt = {}) {
  const S = h / 1.7, fem = !!opt.skirt, child = h < 1.4;
  const pose = opt.pose ?? 'stand', kneel = pose === 'kneel', sit = pose === 'sit', walk = pose === 'walk';
  weaveTextures();
  // ---- 材質（同じ色は使いまわす） ----
  const hex = (c) => new THREE.Color(c).getHexString();
  const fab = (c, r = 0.9, ds = false) => _cached('fab' + hex(c) + r + ds, () => { const m = fabricMaterial(c, r); if (ds) m.side = THREE.DoubleSide; return m; });
  const skinCol = new THREE.Color(opt.skin ?? '#d2a690');
  const skin = _cached('skin' + skinCol.getHexString(), () => new THREE.MeshPhysicalMaterial({ color: skinCol, roughness: 0.5, sheen: 0.3, sheenColor: new THREE.Color('#f0b8a0'), sheenRoughness: 0.45, vertexColors: true }));
  const eyeMat = _cached('eye', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: true }));
  const hairCol = opt.hair ?? '#3a2a1e';
  const hair = _cached('hair' + hex(hairCol), () => new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.55, normalMap: _hairTex, normalScale: new THREE.Vector2(0.9, 0.9) }));
  const top = fab(colors[0]), low = fab(colors[1] ?? '#2a2a34');
  const shirt = fab('#ece6d8', 0.85);
  const vest = fab(opt.vest ?? colors[2] ?? '#' + new THREE.Color(colors[0]).lerp(new THREE.Color('#2a2420'), 0.45).getHexString(), 0.8);
  const leather = _cached('leather', () => new THREE.MeshPhysicalMaterial({ color: '#241a14', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.4 }));
  const horn = _cached('button', () => new THREE.MeshPhysicalMaterial({ color: '#1c1612', roughness: 0.3, clearcoat: 0.8 }));
  const tie = fab('#1a1616', 0.6);

  const rig = new THREE.Object3D(); rig.scale.setScalar(S);
  const put = (par, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz); par.add(o); return o; };
  const node = (par, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
  const sph = (r, nu = 12, nv = 8) => _ellipsoid(r, r, r, nu, nv);
  // 管（手足・袖・ズボン）：y0→y1 の間を、半径の表 R（[[y, r]]）でつなぐ。crease は前の折り目
  const limb = (y0, y1, R, o = {}) => _surface(o.nu ?? 14, o.nv ?? 10, (u, v) => {
    const y = y0 + (y1 - y0) * v, a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    let r = _spline(R, y);
    if (o.crease) r *= 1 + o.crease * Math.exp(-(Math.atan2(s, c) ** 2) / 0.04);
    if (o.wr) r *= 1 + o.wr(y, a);
    return [s * r * (o.sx ?? 1), y, c * r * (o.sz ?? 1)];
  });

  // ---- 姿勢 ----
  const pivotStand = fem ? 1.0 : 0.9;
  const pivotY = fem ? (kneel ? 0.55 : sit ? 0.66 : walk ? 0.985 : 1.0) : (kneel ? 0.47 : sit ? 0.56 : walk ? 0.875 : 0.9);
  const torso = node(rig, 0, pivotY, 0, opt.lean ?? (kneel ? 0.55 : sit ? 0.06 : walk ? 0.04 : 0));
  const body = node(torso, 0, -pivotStand, 0); // ここから下は立ち姿の座標

  // ---- 脚（男、または腰かけた女） ----
  const footPitch = (k) => (walk ? (k > 0 ? 0.35 : 0) : kneel ? Math.PI / 2 + 0.25 : sit ? 0.08 : 0);
  const legAng = (k) => walk ? (k < 0 ? [-0.28, 0.05] : [0.22, 0.3]) : sit ? [-Math.PI / 2 + 0.05, Math.PI / 2 - 0.05] : kneel ? [-0.15, Math.PI / 2 + 0.15] : [0, 0];
  const shoeAt = (par, k, x, y, z, pitch) => put(par, _shoe(), leather, x, y, z, pitch, k * 0.12, 0, fem ? 0.88 : 1);
  if (!fem || sit) {
    const hipY = fem ? pivotY - 0.1 : pivotY;
    const legMat = low;
    for (const k of [-1, 1]) {
      const [ta, ka] = legAng(k);
      const thigh = node(rig, k * 0.088, hipY, 0, ta, 0, k * (sit ? 0.08 : 0.025));
      const tr = fem ? 1.25 : 1;
      put(thigh, limb(-0.41, 0.07, [[-0.41, 0.057 * tr], [-0.3, 0.062 * tr], [-0.12, 0.073 * tr], [0, 0.08 * tr], [0.07, 0.08 * tr]], { crease: fem ? 0 : 0.05, nu: 14, nv: 7, sz: 1.04 }), legMat);
      const knee = node(thigh, 0, -0.41, 0, ka);
      put(knee, sph(0.058 * tr, 12, 8), legMat);
      put(knee, limb(-0.385, 0.03, [[-0.385, 0.055 * tr], [-0.3, 0.053 * tr], [-0.12, 0.058 * tr], [0, 0.056 * tr], [0.03, 0.056 * tr]], { crease: fem ? 0 : 0.045, nu: 14, nv: 8, wr: (y, a) => 0.03 * _sst(-0.3, -0.37, y) * Math.sin(y * 260 + a * 2) }), legMat);
      shoeAt(node(knee, 0, -0.41, 0), k, 0, 0, 0, footPitch(k) - ta - ka);
    }
    // 腰まわり（ズボンの尻／腰かけた女はスカートの腰）
    const pw = fem ? 1.2 : 1, py0 = fem ? 0.88 : 0.78;
    put(body, _surface(22, 6, (u, v) => {
      const y = py0 + v * (1.07 - py0) - (fem ? 0 : 0), yy = 0.78 + (y - py0) / (1.07 - py0) * 0.29, a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const rx = _spline([[0.78, 0.115], [0.83, 0.155], [0.9, 0.166], [1.0, 0.156], [1.07, 0.15]], yy) * pw;
      const rz = (c > 0 ? _spline([[0.78, 0.075], [0.85, 0.104], [1.07, 0.1]], yy) : _spline([[0.78, 0.085], [0.85, 0.124], [0.95, 0.118], [1.07, 0.098]], yy)) * pw;
      return [rx * _se(s, 2.4), y, rz * _se(c, 2.4)];
    }, { cap0: true }), low);
  } else if (kneel) { // 膝をついた女：すねは地面に、つま先を立てて靴底が後ろに見える
    for (const k of [-1, 1]) shoeAt(rig, k, k * 0.1, 0.07, -0.3, Math.PI / 2 + 0.25);
  } else { // スカートの裾から靴先がのぞく
    for (const k of [-1, 1]) {
      const fz = walk ? (k < 0 ? 0.12 : -0.08) : 0.07, pitch = walk && k > 0 ? 0.3 : 0;
      shoeAt(rig, k, k * 0.085, 0.085 + (pitch ? 0.03 : 0), fz, pitch);
    }
  }

  // ---- スカート（女） ----
  const foldsAt = (a, seed = 0) => 0.55 * Math.sin(9 * a + 0.7 + seed) + 0.35 * Math.sin(14 * a + 2.1 + seed) + 0.2 * Math.sin(23 * a + 4);
  let skirtR = null;
  if (fem && !sit) {
    const top0 = pivotY + 0.04;
    const K = kneel
      ? { rx: [[0.0, 0.34], [0.05, 0.335], [0.15, 0.3], [0.28, 0.25], [0.42, 0.19], [0.53, 0.13], [0.59, 0.118]],
        rzF: [[0.0, 0.4], [0.05, 0.39], [0.15, 0.35], [0.28, 0.26], [0.42, 0.15], [0.53, 0.1], [0.59, 0.088]],
        rzB: [[0.0, 0.42], [0.05, 0.41], [0.15, 0.35], [0.28, 0.28], [0.42, 0.2], [0.53, 0.11], [0.59, 0.09]],
        cz: [[0, 0.02], [0.15, 0.04], [0.3, 0.02], [0.59, 0]] }
      : { rx: [[0.0, 0.3], [0.25, 0.272], [0.55, 0.222], [0.8, 0.176], [0.92, 0.145], [1.04, 0.118]],
        rzF: [[0.0, 0.29], [0.25, 0.25], [0.55, 0.19], [0.8, 0.13], [0.92, 0.1], [1.04, 0.088]],
        rzB: [[0.0, 0.33], [0.25, 0.3], [0.55, 0.25], [0.8, 0.18], [0.92, 0.13], [1.04, 0.09]],
        cz: [[0, walk ? 0.03 : -0.015], [0.5, 0], [1.04, 0]] };
    const span = top0;
    const amp = (y) => (kneel ? 0.085 : 0.075) * Math.pow(Math.max(0, 1 - y / span), 1.3);
    skirtR = (a, yAbs, extra = 0) => { // スカートの表面（yAbs は地面からの高さ）
      const yk = yAbs / span * (kneel ? 0.59 : 1.04);
      const s = Math.sin(a), c = Math.cos(a);
      const rx = _spline(K.rx, yk), rz = c > 0 ? _spline(K.rzF, yk) : _spline(K.rzB, yk);
      const f = 1 + extra + (extra ? amp(yAbs) * 0.85 : amp(yAbs) * foldsAt(a) + 0.012 * Math.sin(30 * a) * _sst(0.7, 1, yAbs / span));
      return [rx * f * _se(s, 2.2), yAbs, rz * f * _se(c, 2.2) + _spline(K.cz, yk)];
    };
    put(rig, _surface(54, 16, (u, v) => {
      const y = 0.012 + v * (top0 - 0.012);
      return skirtR(u * Math.PI * 2, y);
    }, { cap0: true }), low);
    if (opt.apron) { // 前掛け：腰から裾の少し上まで、スカートのひだの上にかかる
      const ap = fab(opt.apron, 0.9, true), yb = kneel ? 0.035 : 0.17;
      put(rig, _surface(24, 14, (u, v) => {
        const a = -1.0 + u * 2.0, y = yb + v * (top0 - 0.03 - yb);
        const p = skirtR(a, y, 0.02 + 0.012 * Math.sin(a * 5 + 1) * (1 - v));
        return [p[0], p[1], p[2] + 0.004];
      }, { hint: (x, y, z) => [x, 0, z] }), ap);
      put(rig, _surface(40, 2, (u, v) => { const p = skirtR(u * Math.PI * 2, top0 - 0.035 + v * 0.03, 0.04); return p; }), ap);
      const bz = -_spline(K.rzB, kneel ? 0.57 : 1.02) - 0.012;
      for (const k of [-1, 1]) put(rig, sph(0.02, 8, 6), ap, k * 0.022, top0 - 0.02, bz, 0, 0, k * 0.5, 1.2, 0.7, 0.45);
    }
  }

  // ---- 胴 ----
  const SH = fem ? [0.145, 1.332] : [0.163, 1.342];
  if (fem) {
    // 身頃（ボディス）：体にそった胴着、前に小さなボタン、高い襟
    put(body, _surface(32, 16, (u, v) => _bodyPt(_BODY_F, u * Math.PI * 2, 0.88 + v * 0.555, 0.004)), top);
    for (let i = 0; i < 8; i++) { const y = 1.03 + i * 0.05, p = _bodyPt(_BODY_F, 0, y, 0.008); put(body, sph(0.0055, 6, 4), horn, p[0], p[1], p[2], 0, 0, 0, 1, 1, 0.5); }
    put(body, limb(1.4, 1.465, [[1.4, 0.06], [1.465, 0.057]], { nu: 20, nv: 2, sz: 1.05 }), opt.collar ? fab(opt.collar, 0.8) : shirt);
    if (opt.shawl) { // 肩掛け：肩をおおって前で合わせる三角の布
      const sm = fab(opt.shawl, 0.92, true);
      put(body, _surface(48, 10, (u, v) => {
        const a = u * Math.PI * 2, c = Math.cos(a), yb = 1.36 - 0.14 * Math.abs(c) - 0.06 * (c < 0 ? -c : 0);
        const y = yb + v * (1.43 - yb);
        return _bodyPt(_BODY_F, a, y, 0.014 + 0.012 * (1 - v) + 0.004 * Math.sin(a * 11) * (1 - v));
      }), sm);
    }
  } else {
    // 男：シャツ・チョッキ・上着（前が開いて下が見える）、折り返した襟、ボタン、ポケットのふた
    put(body, _surface(24, 4, (u, v) => _bodyPt(_BODY_M, u * Math.PI * 2, 1.2 + v * 0.247, 0.003)), shirt);
    const openV = (y) => _spline([[0.93, 0.08], [1.3, 0.02], [1.44, 0.36]], y);
    put(body, _surface(28, 12, (u, v) => { const y = 0.93 + v * 0.515, o = openV(y); return _bodyPt(_BODY_M, o + u * (Math.PI * 2 - 2 * o), y, 0.007); }, { hint: (x, y, z) => [x, 0, z] }), vest);
    for (let i = 0; i < 5; i++) { const y = 0.99 + i * 0.065, p = _bodyPt(_BODY_M, 0.025, y, 0.012); put(body, sph(0.0065, 6, 4), horn, p[0], p[1], p[2], 0, 0, 0, 1, 1, 0.45); }
    const openJ = (y) => _spline([[0.74, 0.34], [0.86, 0.18], [0.98, 0.035], [1.17, 0.025], [1.3, 0.24], [1.455, 0.62]], y);
    put(body, _surface(36, 16, (u, v) => {
      const y = 0.74 + v * 0.715, o = openJ(y), a = o + u * (Math.PI * 2 - 2 * o);
      const p = _bodyPt(_JACKET, a, y);
      const f = 1 + 0.012 * Math.sin(a * 7 + 1) * _sst(1.0, 0.75, y) + 0.008 * Math.sin(a * 5) * _sst(1.1, 1.3, y) * (Math.cos(a) < 0);
      return [p[0] * f, p[1], p[2] * f];
    }, { hint: (x, y, z) => [x, 0, z] }), top);
    // 襟の折り返し（ラペル）：上着の前の縁にそって胸の上へ
    for (const k of [-1, 1]) {
      put(body, _surface(3, 14, (u, v) => {
        const y = 1.16 + v * 0.29, o = openJ(y);
        const w = _spline([[1.16, 0], [1.3, 0.22], [1.36, 0.36], [1.375, 0.2], [1.4, 0.26], [1.455, 0.16]], y);
        const p = _bodyPt(_JACKET, k * (o + u * w), y, 0.004 + 0.003 * u);
        return p;
      }, { hint: (x, y, z) => [x, 0, z] }), top);
    }
    for (const y of [1.06, 1.14]) { const p = _bodyPt(_JACKET, -0.05, y, 0.004); put(body, sph(0.009, 6, 4), horn, p[0], p[1], p[2], 0, 0, 0, 1, 1, 0.45); }
    for (const k of [-1, 1]) { const a = k * 1.0, p = _bodyPt(_JACKET, a, 0.88, 0.004); put(body, new THREE.BoxGeometry(0.11, 0.032, 0.006), top, p[0], p[1], p[2], 0.08, a, 0); }
    // 立ち襟と結んだネクタイ
    put(body, limb(1.39, 1.452, [[1.39, 0.07], [1.452, 0.066]], { nu: 20, nv: 2, sz: 1.04 }), shirt);
    put(body, sph(0.012, 10, 8), tie, 0, 1.405, 0.07, 0, 0, 0, 1.3, 1, 0.8);
    for (const k of [-1, 1]) put(body, sph(0.012, 8, 6), tie, k * 0.014, 1.397, 0.068, 0, 0, k * 0.9, 1.6, 0.7, 0.5);
  }
  // 肩の丸み：胴と袖の付け根をなだらかにつなぐ
  for (const k of [-1, 1]) put(body, _ellipsoid(fem ? 0.052 : 0.06, fem ? 0.03 : 0.034, fem ? 0.05 : 0.058, 12, 8), top, k * (SH[0] - 0.022), SH[1] + 0.018, -0.004, 0, 0, -k * 0.38);
  // 首
  const nr = fem ? 0.051 : 0.061;
  put(body, limb(1.37, 1.56, [[1.37, nr * 1.12], [1.43, nr * 1.02], [1.5, nr], [1.56, nr * 0.96]], { nu: 16, nv: 6, sz: 1.0 }), skin);

  // ---- 頭 ----
  const headPiv = node(body, 0, 1.49, -0.008, kneel ? -0.35 : sit ? -0.05 : 0.03);
  const hs = (child ? Math.min(1.45, Math.pow(1.7 / h, 0.6)) : 1) * 1.04;
  headPiv.scale.setScalar(hs);
  const head = node(headPiv, 0, 0.085, 0.018);
  {
    const { geo, w } = _headMesh(fem);
    const g = geo.clone(), n = g.attributes.position.count, col = new Float32Array(n * 3);
    const ratio = (c) => { const q = new THREE.Color(c); return [q.r / skinCol.r, q.g / skinCol.g, q.b / skinCol.b].map((v) => Math.min(1.3, v)); };
    const lr = ratio(opt.lips ?? (fem ? '#b87468' : '#a87064')), hr = ratio(hairCol), pp = g.attributes.position, HL = _HAIRLINE[fem ? 1 : 0];
    const mous = !fem && !child && (opt.moustache ?? true);
    for (let i = 0; i < n; i++) {
      const [lip0, cheek, ao, stub] = [w[i * 4], w[i * 4 + 1], w[i * 4 + 2], w[i * 4 + 3]], lip = lip0 * (fem ? 0.75 : 0.55);
      const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), l = Math.hypot(x, y, z), d = [x / l, y / l, z / l];
      const az = Math.abs(Math.atan2(d[0], d[2])), el = Math.asin(d[1]), ax = Math.abs(x);
      let hw = _sst(-0.01, 0.05, el - _spline(HL, az));                                                                    // 生え際
      hw = Math.max(hw, (fem ? 0.6 : 0.75) * _G(ax - 0.029, y - 0.022 + 8 * (ax - 0.026) ** 2, fem ? 0.014 : 0.016, fem ? 0.0019 : 0.0028) * _sst(0.05, 0.075, z)); // 眉
      if (!fem && !child && (opt.beard || mous)) hw = Math.max(hw, 0.9 * _sst(0.0, 0.4, _beardMask([x, y, z], d, !!opt.beard, true)[0]));
      let r = 1, gg = 1, b = 1;
      r *= 1 - 0.02 * cheek; gg *= 1 - 0.1 * cheek; b *= 1 - 0.08 * cheek;
      r += (lr[0] - 1) * lip; gg += (lr[1] - 1) * lip; b += (lr[2] - 1) * lip;
      const dk = 1 - 0.32 * ao; r *= dk; gg *= dk; b *= dk;
      if (!fem && !child) { r *= 1 - 0.1 * stub; gg *= 1 - 0.08 * stub; b *= 1 - 0.04 * stub; }
      r += (hr[0] - r) * hw; gg += (hr[1] - gg) * hw; b += (hr[2] - b) * hw;
      col.set([r, gg, b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    put(head, g, skin);
  }
  // 目：眼球（白目・虹彩・瞳を色で）、上下のまぶた、眉
  const eyeGeo = _cached('eyeGeo', () => _surface(14, 10, (u, v) => { const d = _frontDir(u, v, 1.6, 0); return d.map((q) => q * 0.0118); }));
  const irisC = new THREE.Color(opt.eyes ?? '#4a3a2a');
  const eyeG = eyeGeo.clone(); {
    const p = eyeG.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const a = Math.acos(Math.min(1, p.getZ(i) / 0.0118));
      let c;
      if (a < 0.22) c = [0.02, 0.018, 0.016];
      else if (a < 0.6) { const t = (a - 0.22) / 0.38; c = [irisC.r * (0.7 + 0.5 * t), irisC.g * (0.7 + 0.5 * t), irisC.b * (0.7 + 0.5 * t)]; if (a > 0.55) c = c.map((q) => q * 0.6); }
      else { const t = _sst(0.65, 1.5, a); c = [0.66 - 0.12 * t, 0.6 - 0.14 * t, 0.57 - 0.14 * t]; }
      col.set(c, i * 3);
    }
    eyeG.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const lidUp = _cached('lidUp', () => { const g = _indexed(new THREE.SphereGeometry(0.0127, 14, 6, 0, Math.PI, 0, 1.31)), p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const th = Math.acos(p.getY(i) / 0.0127), v = 1 - 0.75 * _sst(1.07, 1.29, th); c.set([v, v * 0.95, v * 0.95], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; });
  const lidLo = _cached('lidLo', () => _indexed(new THREE.SphereGeometry(0.0124, 14, 4, 0, Math.PI, 2.02, 0.7)));
  for (const k of [-1, 1]) {
    const ex = k * 0.031, zs = _headPoint([0.4 * k, 0.0, 0.92].map((q, i, arr) => q / Math.hypot(...arr)), fem);
    void zs;
    const eye = node(head, ex, 0.001, 0.0685, 0, k * 0.08, 0);
    put(eye, eyeG, eyeMat);
    put(eye, lidUp, skin, 0, 0, 0, kneel ? 0.25 : 0.05);
    put(eye, lidLo, skin);
    // 耳
    const ear = _cached('ear', () => _surface(10, 8, (u, v) => { const d = _upDir(u, v); const cup = d[0] > 0 ? -0.004 * Math.max(0, 1 - (d[1] * d[1] + d[2] * d[2]) * 1.6) : 0; return [d[0] * 0.009 + cup, d[1] * 0.03 * (d[1] < 0 ? 0.85 : 1), d[2] * 0.019]; }));
    put(head, ear, skin, k * 0.071, -0.01, -0.012, 0.1, k * 0.35, 0, k, 1, 1);
  }
  // 髪
  put(head, _hairShell(fem), hair);
  const mous = !fem && !child && (opt.moustache ?? true);
  if (!fem && !child && (opt.beard || mous)) put(head, _beardShell(!!opt.beard, mous || !!opt.beard), hair);
  if (fem) { // 後ろでまとめた髷（シニヨン）
    put(head, sph(0.036, 12, 8), hair, 0, 0.03, -0.098, -0.5, 0, 0, 1, 0.8, 0.75);
    put(head, _cached('braid', () => _indexed(new THREE.TorusGeometry(0.03, 0.011, 6, 16))), hair, 0, 0.03, -0.096, -0.5 + Math.PI / 2 - 0.4, 0, 0);
  }
  if (fem && opt.bonnet) {
    const { shell, frill } = _coif();
    put(head, shell, fab(opt.bonnet, 0.88));
    put(head, frill, fab(opt.bonnet, 0.88, true));
  }
  if (opt.hat) {
    const { hat, band } = _bowler();
    put(head, hat, fab(opt.hat, 0.55), 0, 0.012, -0.004, -0.06);
    put(head, band, fab('#0e0c0c', 0.45), 0, 0.012, -0.004, -0.06);
  }

  // ---- 腕：肩→肘→手首→手 ----
  const rolled = fem && opt.rolled !== false;
  for (const k of [-1, 1]) {
    let fwd = opt.armsForward ?? (kneel ? 1.1 : 0);
    if (walk) fwd += k * (opt.armsForward != null ? 0.08 : 0.2);
    const shoulder = node(body, k * SH[0], SH[1], -0.006, -fwd, 0, k * (fwd > 0.3 ? 0.16 : 0.09));
    const ur = fem ? 0.85 : 1;
    put(shoulder, sph(0.049 * ur, 12, 8), top, 0, -0.004, 0, 0, 0, 0, 1, 1, 0.95);
    put(shoulder, limb(-0.29, 0.02, [[-0.29, 0.044 * ur], [-0.2, 0.047 * ur], [-0.08, 0.05 * ur], [0, 0.048 * ur], [0.02, 0.042 * ur]], { nu: 12, nv: 7, sz: 0.95 }), top);
    const elbow = node(shoulder, 0, -0.29, 0, -(opt.bend ?? (kneel ? 0.5 : 0.15)));
    if (rolled) { // 袖をまくって肘の上で巻く
      put(shoulder, limb(-0.31, -0.25, [[-0.31, 0.044], [-0.28, 0.05], [-0.25, 0.045]], { nu: 14, nv: 4, wr: (y, a) => 0.04 * Math.sin(a * 3 + y * 90) }), top);
      put(elbow, sph(0.034, 10, 8), skin);
      put(elbow, limb(-0.25, 0.01, [[-0.25, 0.023], [-0.2, 0.026], [-0.1, 0.031], [-0.03, 0.033], [0.01, 0.033]], { nu: 12, nv: 8, sx: 1.1, sz: 0.9 }), skin);
    } else {
      put(elbow, sph(0.046 * ur, 12, 8), top);
      put(elbow, limb(-0.235, 0.02, [[-0.235, 0.042 * ur], [-0.12, 0.043 * ur], [0, 0.046 * ur], [0.02, 0.046 * ur]], { nu: 12, nv: 7, wr: (y, a) => 0.035 * _sst(-0.06, 0.0, y) * Math.sin(a * 4 + y * 200) * (Math.cos(a) > 0) }), top);
      put(elbow, limb(-0.252, -0.222, [[-0.252, 0.03 * ur], [-0.222, 0.033 * ur]], { nu: 12, nv: 1 }), fem ? top : shirt);
      put(elbow, limb(-0.27, -0.24, [[-0.27, 0.022], [-0.24, 0.024]], { nu: 10, nv: 1, sx: 1.15 }), skin);
    }
    const hand = node(elbow, 0, -0.255, 0, 0.05, 0, -k * 0.05);
    put(hand, _hand(k, fem), skin);
    if (opt.hold && k === 1) {
      const holdM = _cached('hold' + hex(opt.hold), () => new THREE.MeshStandardMaterial({ color: opt.hold, roughness: 0.9, side: THREE.DoubleSide }));
      const cloth = new THREE.PlaneGeometry(0.35, 0.45, 6, 6), pp = cloth.attributes.position;
      for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getY(i) * 20) * 0.02 + Math.sin(pp.getX(i) * 13) * 0.01);
      cloth.computeVertexNormals();
      put(elbow, cloth, holdM, -0.17, -0.43, 0.02);
    }
  }

  // ---- 材質ごとにまとめる ----
  const g = new THREE.Group();
  for (const [m, [geo]] of _bake(rig)) {
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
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
