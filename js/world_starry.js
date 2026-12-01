// 《星月夜》（1889年、ニューヨーク近代美術館）を現実の夜景として3Dで作る（写実版）
// 1889年6月、サン＝レミ＝ド＝プロヴァンスの夜明け前。療養院の裏の丘の斜面から、谷の村と、その向こうのアルピーユ山脈を見る。
// 動かない：星と三日月と明けの明星の夜空・天の川・アルピーユの石灰岩の稜線・手前の丘（枯れ草・ガリーグの低木・石・石垣）・谷の畑と道・防風の糸杉の列・村はずれの家と農家（マス）
// 動かせる（ピース）：糸杉2本・教会（身廊・塔・尖塔）・家並み8つ・木立2つ・オリーブの林
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, groundMaterial, glowSprite, noiseCanvas, colorize, normalMap } from './world_common.js';

/* =========================================================
 * なめらかなノイズ（地形・木の葉の塊の凹凸に使う）
 * ========================================================= */
function hash3(i, j, k) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash3(xi + a, yi + b, zi + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy), L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
/** -1〜1 のフラクタルノイズ */
function fbm(x, y, z, oct = 4) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < oct; o++) { s += a * (vnoise(x * f, y * f, z * f) * 2 - 1); f *= 2.03; a *= 0.5; } return s; }
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const sst = (a, b, t) => { const u = clamp01((t - a) / (b - a)); return u * u * (3 - 2 * u); };

/* =========================================================
 * 地形：画家の立つ丘の斜面（手前）→ 平らな谷（畑と村）→ 奥のなだらかな丘
 * ========================================================= */
const CAM = new THREE.Vector3(0, 9.2, 20); // 画家の目
function H(x, z) {
  // 手前の丘（療養院の裏の斜面）：谷へなだらかに下りる。斜面には小さな起伏
  const slope = sst(-9, 22, z + Math.sin(x * 0.05) * 1.5);
  let h = 7.6 * slope + 0.7 * fbm(x * 0.06, 0.3, z * 0.06, 3) * sst(-6, 6, z);
  // 谷：村と畑はほぼ平ら（ピースを散らす所は高さ0）。遠くだけ少し波打つ
  const far = Math.max(sst(60, 95, Math.abs(x)), sst(-95, -125, z));
  h += 0.6 * (fbm(x * 0.02, 1.7, z * 0.02, 3) + 0.3) * far;
  // 奥の丘（村の向こう）：左（東）ほど高く、オリーブ畑の段がある
  h += sst(-112, -158, z) * (9 + 7 * fbm(x * 0.012, 4.1, z * 0.012, 3)) + sst(-20, -140, x) * sst(-80, -150, z) * 16;
  return h;
}

/* =========================================================
 * 組み立ての道具：形を材質ごとに集めて、一つのジオメトリに結合する（描画を軽くする）
 * ========================================================= */
function worldUV(geo, tile, ox = 0, oy = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, (u + ox) / tile, (v + oy) / tile);
  }
}
function kit() {
  const buckets = new Map();
  const T = new THREE.Matrix4(), L = new THREE.Matrix4(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color(1, 1, 1);
  let ox = 0;
  const put = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    e.set(rx, ry, rz); q.setFromEuler(e); m.compose(v.set(x, y, z), q, one);
    geo.applyMatrix4(m); geo.applyMatrix4(L);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    const n = geo.attributes.position.count;
    if (!geo.index) geo.setIndex(Array.from({ length: n }, (_, i) => i));
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (mat.userData.tile) worldUV(geo, mat.userData.tile, ox, 0);
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geo.applyMatrix4(T);
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(geo);
  };
  return {
    /** 家一軒の置き場所：(x,y,z) に、y 軸まわりに ry 回して置く */
    place(x, y, z, ry = 0) { T.makeRotationY(ry).setPosition(x, y, z); ox = ((x * 7.31 + z * 3.7) % 9 + 9) % 9; L.identity(); },
    /** 家の中の、壁の面：y 軸まわりに ry 回し、外へ d 出す（壁の外の面が z=0、外向きが +z） */
    side(ry, d) { L.makeRotationY(ry).multiply(new THREE.Matrix4().makeTranslation(0, 0, d)); },
    flat() { L.identity(); },
    tint(c) { col.set(c); return this; },
    tintC(c) { col.copy(c); return this; },
    box(mat, w, h, d, x, y, z, rx, ry, rz) { if (w > 0.004 && h > 0.004 && d > 0.004) put(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); },
    cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz) { put(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz); },
    geo: put,
    get count() { let n = 0; for (const l of buckets.values()) n += l.length; return n; },
    build(cast = false, receive = true) {
      const g = new THREE.Group();
      for (const [mat, list] of buckets) {
        const mesh = new THREE.Mesh(mergeGeometries(list), mat);
        mesh.castShadow = cast && !mat.userData.noShadow; mesh.receiveShadow = receive; g.add(mesh);
      }
      buckets.clear();
      return g;
    },
  };
}

/* =========================================================
 * 材質（すべて canvas で描く）。色は頂点色で家ごとに変える
 * ========================================================= */
/** 石灰の漆喰（クレピ）：ムラ・雨だれ・剥げて下の石が見える所 */
function plasterMaterial(seed) {
  const N = 512; const R = rng(seed);
  const c = colorize(noiseCanvas(N, seed, [[4, 0.35], [16, 0.3], [64, 0.2], [128, 0.15]]), [[0, '#bdb4a2'], [0.45, '#e2dccf'], [1, '#f6f2e8']]);
  const x = c.getContext('2d');
  for (let k = 0; k < 7000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,255,245,0.12)' : 'rgba(70,60,40,0.10)'; x.fillRect(R() * N, R() * N, 1 + R() * 2, 1 + R() * 2); }
  for (let k = 0; k < 40; k++) { const px = R() * N, py = R() * N, L = 40 + R() * 120; const g = x.createLinearGradient(0, py, 0, py + L); g.addColorStop(0, 'rgba(60,55,40,0.22)'); g.addColorStop(1, 'rgba(60,55,40,0)'); x.fillStyle = g; x.fillRect(px, py, 2 + R() * 6, L); }
  // 剥げた所：下の荒石（モエロン）がのぞく
  for (let k = 0; k < 6; k++) {
    const px = R() * N, py = R() * N, rw = 20 + R() * 40;
    x.fillStyle = 'rgba(150,135,110,0.9)'; x.beginPath(); x.ellipse(px, py, rw, rw * 0.6, R() * 3, 0, 7); x.fill();
    for (let s = 0; s < 14; s++) { x.fillStyle = ['#a89878', '#b8a888', '#988868'][(R() * 3) | 0]; x.beginPath(); x.ellipse(px + (R() - 0.5) * rw * 1.4, py + (R() - 0.5) * rw * 0.8, 5 + R() * 6, 3 + R() * 4, R() * 3, 0, 7); x.fill(); }
  }
  const fine = noiseCanvas(256, seed + 3, [[32, 0.4], [64, 0.3], [128, 0.3]]);
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(fine, 1.4), roughness: 0.95, vertexColors: true });
  m.userData.tile = 4.2;
  return m;
}
/** 荒石積み（納屋・塀・教会の後陣）：丸みのある石を不揃いに積み、目地のしっくい */
function rubbleMaterial(seed, tile = 2.6) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#8a8270'; x.fillRect(0, 0, N, N); hx.fillStyle = '#202020'; hx.fillRect(0, 0, N, N);
  const cols = ['#c4b89c', '#b4a888', '#d0c4a8', '#a89c80', '#bcae90', '#9c9078', '#c8bca0'];
  for (let row = 0; row < 15; row++) for (let k = 0; k < 11; k++) {
    const cx0 = (k + (row % 2) * 0.5 + (R() - 0.5) * 0.3) * (N / 11), cy0 = (row + 0.5 + (R() - 0.5) * 0.2) * (N / 15);
    const rw = N / 11 / 2 - 2 - R() * 6, rh = N / 15 / 2 - 2 - R() * 4, a = (R() - 0.5) * 0.4;
    for (const [dx, dy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.beginPath(); x.ellipse(cx0 + dx, cy0 + dy, rw, rh, a, 0, 7); x.fill();
      const g = hx.createRadialGradient(cx0 + dx, cy0 + dy - rh * 0.3, 0, cx0 + dx, cy0 + dy, rw); g.addColorStop(0, '#f0f0f0'); g.addColorStop(1, '#606060');
      hx.fillStyle = g; hx.beginPath(); hx.ellipse(cx0 + dx, cy0 + dy, rw, rh, a, 0, 7); hx.fill();
    }
  }
  const n = colorize(noiseCanvas(256, seed + 1, [[8, 0.5], [32, 0.5]]), [[0, '#000'], [1, '#fff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.3; x.drawImage(n, 0, 0, N, N); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 3), roughness: 0.95, vertexColors: true });
  m.userData.tile = tile;
  return m;
}
/** 切石（教会・窓台・隅石）：水平の段に長方形の石 */
function ashlarMaterial(seed, tile = 2.4) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.drawImage(colorize(noiseCanvas(N, seed, [[8, 0.4], [32, 0.3], [128, 0.3]]), [[0, '#b8b0a0'], [0.5, '#d8d2c4'], [1, '#ece6da']]), 0, 0);
  hx.fillStyle = '#c0c0c0'; hx.fillRect(0, 0, N, N);
  const rows = 6, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let xx = -R() * 40;
    while (xx < N) {
      const w = 50 + R() * 50;
      x.fillStyle = `rgba(${R() < 0.5 ? '255,250,235' : '90,80,60'},${0.06 + R() * 0.1})`; x.fillRect(xx, r * rh, w, rh);
      x.fillStyle = 'rgba(70,62,48,0.55)'; x.fillRect(xx, r * rh, 2, rh); hx.fillStyle = '#303030'; hx.fillRect(xx, r * rh, 2, rh);
      xx += w;
    }
    x.fillStyle = 'rgba(70,62,48,0.6)'; x.fillRect(0, r * rh, N, 2); hx.fillStyle = '#303030'; hx.fillRect(0, r * rh, N, 2);
  }
  // 雨の黒ずみ
  for (let k = 0; k < 40; k++) { const px = R() * N, py = R() * N, L = 30 + R() * 80; const g = x.createLinearGradient(0, py, 0, py + L); g.addColorStop(0, 'rgba(40,38,30,0.25)'); g.addColorStop(1, 'rgba(40,38,30,0)'); x.fillStyle = g; x.fillRect(px, py, 3 + R() * 8, L); }
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.9, vertexColors: true });
  m.userData.tile = tile;
  return m;
}
/** 南仏の丸瓦（テュイル・カナル）：縦の溝の列と、重なりの段。苔と煤のムラ */
function tileMaterial(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#a8603e', '#b46a44', '#9a5638', '#b87850', '#8e5a40', '#a87050', '#9a6a52', '#7e5a48'];
  for (let r = 0; r < 6; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * (N / 6);
    for (const dx of [0, -N]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px + dx, py, 25.6, N / 6);
      if (R() < 0.35) { x.fillStyle = 'rgba(70,74,50,0.35)'; x.fillRect(px + dx, py + 12, 25.6, N / 6 - 12); }
      const g = hx.createLinearGradient(px + dx, 0, px + dx + 25.6, 0); g.addColorStop(0, '#202020'); g.addColorStop(0.5, '#f4f4f4'); g.addColorStop(1, '#202020');
      hx.fillStyle = g; hx.fillRect(px + dx, py, 25.6, N / 6);
      const g2 = x.createLinearGradient(px + dx, 0, px + dx + 25.6, 0); g2.addColorStop(0, 'rgba(40,15,5,0.45)'); g2.addColorStop(0.5, 'rgba(255,220,180,0.12)'); g2.addColorStop(1, 'rgba(40,15,5,0.45)');
      x.fillStyle = g2; x.fillRect(px + dx, py, 25.6, N / 6);
      x.fillStyle = 'rgba(40,15,5,0.5)'; x.fillRect(px + dx, py + N / 6 - 3, 25.6, 3);
    }
  }
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.85, vertexColors: true });
  m.userData.tile = 2.0;
  return m;
}
/** 鎧戸（ペルシエンヌ）：羽板の列。色は頂点色で */
function shutterMaterial(seed) {
  const W = 64, Hh = 160; const R = rng(seed);
  const [c, x] = cnv(W, Hh), [h, hx] = cnv(W, Hh);
  x.fillStyle = '#e0e0dc'; x.fillRect(0, 0, W, Hh); hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, Hh);
  for (let y = 8; y < Hh - 8; y += 5) {
    const g = x.createLinearGradient(0, y, 0, y + 5); g.addColorStop(0, '#f6f6f2'); g.addColorStop(1, '#7a7a76'); x.fillStyle = g; x.fillRect(6, y, W - 12, 5);
    const gh = hx.createLinearGradient(0, y, 0, y + 5); gh.addColorStop(0, '#e8e8e8'); gh.addColorStop(1, '#181818'); hx.fillStyle = gh; hx.fillRect(6, y, W - 12, 5);
  }
  x.fillStyle = '#d0d0cc'; for (const [a, b, cw, ch] of [[0, 0, 6, Hh], [W - 6, 0, 6, Hh], [0, 0, W, 8], [0, Hh - 8, W, 8], [0, Hh / 2 - 3, W, 6]]) x.fillRect(a, b, cw, ch);
  for (let k = 0; k < 160; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(40,30,20,0.25)'; x.fillRect(R() * W, R() * Hh, 1 + R() * 4, 1 + R() * 2); } // 剥げた塗装
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.8, vertexColors: true });
}
/** 板戸：縦の板と、打ち付けた横木 */
function doorMaterial(seed) {
  const W = 64, Hh = 128; const R = rng(seed);
  const [c, x] = cnv(W, Hh);
  for (let k = 0; k < 5; k++) { x.fillStyle = `rgb(${190 + R() * 40},${185 + R() * 40},${175 + R() * 40})`; x.fillRect(k * W / 5, 0, W / 5, Hh); x.fillStyle = 'rgba(30,20,10,0.6)'; x.fillRect(k * W / 5, 0, 1.5, Hh); }
  for (let k = 0; k < 200; k++) { x.fillStyle = 'rgba(60,45,30,0.18)'; x.fillRect(R() * W, R() * Hh, 1, 6 + R() * 16); }
  x.fillStyle = 'rgba(40,30,20,0.35)'; x.fillRect(0, Hh * 0.2, W, 5); x.fillRect(0, Hh * 0.75, W, 5);
  x.fillStyle = '#2a2420'; x.fillRect(W * 0.78, Hh * 0.52, 5, 5);
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.85, vertexColors: true });
}
/** 灯りのともる窓：部屋の奥の暖かいランプの光、カーテン、窓の桟の影 */
function litWindowMaterial(seed, k = 2.2) {
  const W = 64, Hh = 128; const R = rng(seed);
  const [c, x] = cnv(W, Hh);
  const g = x.createRadialGradient(W * (0.3 + R() * 0.4), Hh * (0.45 + R() * 0.2), 3, W / 2, Hh * 0.5, Hh * 0.8);
  g.addColorStop(0, '#ffe6a8'); g.addColorStop(0.4, '#f0a450'); g.addColorStop(1, '#6a3410');
  x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  x.fillStyle = 'rgba(40,15,5,0.45)'; x.fillRect(R() * 30, Hh * 0.6, 16 + R() * 20, Hh * 0.4); // 家具の影
  const cw = 8 + R() * 10;
  for (const s of [0, 1]) for (let i = 0; i < cw; i += 2) { x.fillStyle = (i / 2) % 2 ? 'rgba(255,215,160,0.3)' : 'rgba(90,35,10,0.45)'; x.fillRect(s ? W - i - 2 : i, 0, 2, Hh); }
  x.fillStyle = 'rgba(20,10,5,0.85)'; x.fillRect(W / 2 - 2, 0, 4, Hh); x.fillRect(0, Hh * 0.36, W, 3); x.fillRect(0, Hh * 0.68, W, 3); // 桟
  const t = tex(c);
  return new THREE.MeshStandardMaterial({ color: 0x1a1008, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k, roughness: 0.4 });
}
/** 木の葉：葉の房のムラ（明るい葉裏の点）。色は頂点色で木ごとに */
function leafMaterial(seed, stops, tile = 1.6) {
  const N = 256; const R = rng(seed);
  const c = colorize(noiseCanvas(N, seed, [[8, 0.3], [32, 0.35], [64, 0.35]]), stops);
  const x = c.getContext('2d');
  for (let k = 0; k < 2600; k++) { x.fillStyle = R() < 0.55 ? 'rgba(255,255,240,0.16)' : 'rgba(0,0,0,0.3)'; x.beginPath(); x.ellipse(R() * N, R() * N, 1.5 + R() * 2.5, 0.8 + R(), R() * 3, 0, 7); x.fill(); }
  const nm = normalMap(noiseCanvas(N, seed + 1, [[32, 0.4], [64, 0.3], [128, 0.3]]), 2.5);
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9, vertexColors: true });
  return m;
}
function barkMaterial(seed) {
  const c = colorize(noiseCanvas(128, seed, [[4, 0.3], [16, 0.4], [64, 0.3]]), [[0, '#5a5048'], [0.5, '#8a8070'], [1, '#aaa090']]);
  const x = c.getContext('2d'); const R = rng(seed);
  for (let k = 0; k < 90; k++) { x.strokeStyle = 'rgba(30,25,20,0.5)'; x.lineWidth = 1 + R(); const px = R() * 128; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + (R() - 0.5) * 20, 40, px + (R() - 0.5) * 20, 90, px + (R() - 0.5) * 10, 128); x.stroke(); }
  return new THREE.MeshStandardMaterial({ map: tex(c, 2, 1), normalMap: normalMap(noiseCanvas(128, seed + 1, [[16, 0.5], [64, 0.5]]), 4, 2, 1), roughness: 0.95, vertexColors: true });
}

let _M = null;
function mats() {
  if (_M) return _M;
  const iron = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.5, metalness: 0.7, vertexColors: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 0.12, metalness: 0.4, vertexColors: true });
  _M = {
    plaster: plasterMaterial(611),
    rubble: rubbleMaterial(612),
    ashlar: ashlarMaterial(613),
    tile: tileMaterial(614),
    shutter: shutterMaterial(615),
    door: doorMaterial(616),
    lit: Array(3).fill(litWindowMaterial(617, 2.4)), // 描画を軽くするため一つの材質で
    iron, glass,
    dark: new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 1, vertexColors: true }),
    pot: new THREE.MeshStandardMaterial({ color: 0x9a5a3a, roughness: 0.85, vertexColors: true }),
    olive: leafMaterial(621, [[0, '#5a6650'], [0.45, '#96a086'], [0.8, '#bcc4ac'], [1, '#d8dece']], 1.4),   // 葉裏の銀色が混じる灰緑
    leaf: leafMaterial(622, [[0, '#3a4a2a'], [0.5, '#62784a'], [0.85, '#8a9a5c'], [1, '#a8b878']], 2.2),   // プラタナス・桑・アーモンド
    cyp: leafMaterial(623, [[0, '#16241a'], [0.4, '#263c26'], [0.8, '#3a5432'], [1, '#526a3e']], 1.2),     // 糸杉（ごく濃い緑）
    bark: barkMaterial(624),
  };
  return _M;
}

/* =========================================================
 * 南仏の村の家（メゾン・ド・ヴィラージュ）
 * 荒石を積んで石灰の漆喰を塗った厚い壁、ゆるい勾配の丸瓦屋根、軒のジェノワーズ（瓦を重ねた軒蛇腹）、
 * 縦長の窓と鎧戸、屋根裏の小窓（フネストロン）、漆喰の煙突
 * ========================================================= */
const TINTS = ['#e8dcc0', '#e0cca4', '#d8b888', '#e6d2b4', '#d4c0a0', '#ead8bc', '#cdb894', '#e2c6a8', '#dcd4c4', '#e4c49c'];
const SHUT = ['#6f8a86', '#4f6f78', '#7a8c5a', '#8a6a4a', '#a8a898', '#5a7090', '#8a9a8a', '#6a5a48', '#c0bca8'];
const DOORS = ['#6a4a30', '#4a5a5a', '#5a4030', '#3e4e40', '#7a6650'];

/** 開口（窓・戸口）のまわりの壁を帯と柱で埋める（窓は厚い壁の奥に引っ込む）。壁の局所：x は -len/2〜len/2、外の面 z=0 */
function band(K, mat, len, t, y0, y1, ops) {
  const x0 = -len / 2;
  if (!ops.length) { K.box(mat, len, y1 - y0, t, 0, (y0 + y1) / 2, -t / 2); return; }
  const yb = Math.min(...ops.map((o) => o.yb)), yt = Math.max(...ops.map((o) => o.yt));
  K.box(mat, len, yb - y0, t, 0, (y0 + yb) / 2, -t / 2);
  K.box(mat, len, y1 - yt, t, 0, (yt + y1) / 2, -t / 2);
  let xc = x0;
  for (const op of [...ops].sort((a, b) => a.xL - b.xL)) {
    K.box(mat, op.xL - xc, yt - yb, t, (xc + op.xL) / 2, (yb + yt) / 2, -t / 2);
    K.box(mat, op.w, op.yb - yb, t, op.cx, (yb + op.yb) / 2, -t / 2);
    K.box(mat, op.w, yt - op.yt, t, op.cx, (op.yt + yt) / 2, -t / 2);
    xc = op.xR;
  }
  K.box(mat, x0 + len - xc, yt - yb, t, (xc + x0 + len) / 2, (yb + yt) / 2, -t / 2);
}
/** 窓・戸口の中身：縁取り、窓台、ガラス（灯り）、窓枠、鎧戸 */
function opening(K, M, op, o, R, t) {
  const { cx, w, yb, yt, kind } = op, h = yt - yb, cy = (yb + yt) / 2;
  if (kind === 'door') {
    K.tint('#d8d0bc');
    for (const s of [-1, 1]) K.box(M.ashlar, 0.22, h + 0.22, 0.05, cx + s * (w / 2 + 0.11), cy + 0.11, 0.02);
    K.box(M.ashlar, w + 0.44, 0.26, 0.06, cx, yt + 0.13, 0.02);
    K.tint(o.doorColor); K.box(M.door, w, h, 0.07, cx, cy, -0.2);
    K.tint('#c8c0ac'); K.box(M.ashlar, w + 0.3, 0.14, 0.3, cx, 0.07, 0.12);
    if (op.fan) { K.tint('#fff'); K.geo(new THREE.PlaneGeometry(w * 0.9, 0.35), op.lit ? M.lit[0] : M.glass, cx, yt - 0.2, -0.16); }
    return;
  }
  if (kind === 'barn') { // 納屋の大戸（アーチの石の枠）
    K.tint('#d0c8b4');
    for (const s of [-1, 1]) K.box(M.ashlar, 0.32, h, 0.06, cx + s * (w / 2 + 0.16), cy, 0.02);
    K.geo(new THREE.TorusGeometry(w / 2 + 0.16, 0.17, 4, 12, Math.PI), M.ashlar, cx, yt - w / 2, 0.02);
    K.tint(o.doorColor); K.box(M.door, w, h, 0.07, cx, cy, -0.25);
    return;
  }
  const small = kind === 'attic' || kind === 'gwin';
  // 縁取り（明るい漆喰の帯）と、石の窓台
  K.tint(o.trim);
  if (!small || kind === 'gwin') {
    for (const s of [-1, 1]) K.box(M.plaster, 0.13, h + 0.13, 0.025, cx + s * (w / 2 + 0.065), cy + 0.065, 0.012);
    K.box(M.plaster, w + 0.26, 0.13, 0.025, cx, yt + 0.065, 0.012);
  }
  K.tint('#d6cebc'); K.box(M.ashlar, w + 0.24, 0.07, small ? 0.1 : 0.16, cx, yb - 0.035, small ? 0.02 : 0.05);
  // ガラス（灯りのある部屋か、暗い部屋か）
  K.tint('#ffffff');
  K.geo(new THREE.PlaneGeometry(w, h), op.lit ? M.lit[(R() * 3) | 0] : M.glass, cx, cy, -t + 0.12);
  if (kind === 'gwin') { K.tint('#303030'); for (let k = 1; k < 4; k++) K.box(M.glass, 0.025, h, 0.025, cx - w / 2 + (k * w) / 4, cy, -0.12); return; }
  if (kind === 'attic') return;
  K.tint('#e6e0d2');
  K.box(M.plaster, 0.05, h, 0.05, cx, cy, -t + 0.15);
  K.box(M.plaster, w, 0.045, 0.05, cx, yb + h * 0.62, -t + 0.15);
  // 鎧戸：夜は閉めた家が多い。灯りの窓は開けている
  K.tint(o.shut);
  const st = op.lit ? (R() < 0.8 ? 'open' : 'half') : R() < 0.6 ? 'closed' : R() < 0.75 ? 'half' : 'open';
  const lw = w / 2;
  if (st === 'closed') for (const s of [-1, 1]) K.box(M.shutter, lw - 0.01, h - 0.02, 0.04, cx + s * lw / 2, cy, -0.06);
  else if (st === 'open') for (const s of [-1, 1]) K.box(M.shutter, lw, h, 0.035, cx + s * (w / 2 + 0.15 + lw / 2), cy, 0.04);
  else for (const s of [-1, 1]) { const a = 0.9 + R() * 0.5; K.box(M.shutter, lw, h, 0.035, cx + s * (w / 2 - Math.cos(a) * lw / 2), cy, Math.sin(a) * lw / 2, 0, -s * a, 0); }
}

/**
 * 家一軒（局所座標：正面は +z、中心は原点、地面 y=0）。
 * o = { W, D, floors:[各階の高さ], attic, wall:'plaster'|'rubble', tint, trim, shut, doorColor, doorAt, lit, pitch, back, sides, barn, simple }
 */
function maison(K, M, o, R) {
  const { W, D } = o, t = o.simple ? 0.3 : 0.45;
  const floors = o.floors, Hw = floors.reduce((a, b) => a + b, 0) + (o.attic ? 1.25 : 0);
  const wall = o.wall === 'rubble' ? M.rubble : M.plaster;
  const wallTint = new THREE.Color(o.wall === 'rubble' ? '#e8e0d0' : o.tint);
  // 中身（壁の裏をふさぐ）
  K.flat(); K.tintC(wallTint);
  if (o.simple) K.box(wall, W, Hw, D, 0, Hw / 2, 0); else K.box(wall, W - 2 * t + 0.02, Hw, D - 2 * t + 0.02, 0, Hw / 2, 0);
  const sides = [[0, D / 2, W, 'front'], [Math.PI, D / 2, W, 'back'], [Math.PI / 2, W / 2, D - 2 * t, 'right'], [-Math.PI / 2, W / 2, D - 2 * t, 'left']];
  for (const [ry, d, len, which] of sides) {
    K.side(ry, d);
    const isFront = which === 'front', isBack = which === 'back';
    const ncol = Math.max(1, Math.floor(len / 2.4));
    let y0 = 0;
    const bands = [...floors, ...(o.attic ? [1.25] : [])];
    bands.forEach((fh, f) => {
      const y1 = y0 + fh, attic = o.attic && f === bands.length - 1, ground = f === 0;
      const ops = [];
      for (let k = 0; k < ncol; k++) {
        const cx = -len / 2 + (k + 0.5) * len / ncol + (isFront ? 0 : (R() - 0.5) * 0.3);
        if (!isFront && !isBack) { if (R() > (o.sides ?? 0.18) || ground) continue; }
        else if (isBack && R() > (o.back ?? 0.45)) continue;
        if (ground) {
          if (isFront && k === o.doorAtor) { ops.push(o.barn ? { kind: 'barn', cx, w: 2.4, yb: 0, yt: Math.min(fh - 0.25, 2.9) } : { kind: 'door', cx, w: 1.05, yb: 0.02, yt: 2.25, fan: R() < 0.4, lit: R() < 0.3 }); continue; }
          if (R() < 0.6) ops.push({ kind: 'gwin', cx, w: 0.6, yb: 1.2, yt: 2.0, lit: R() < (o.lit ?? 0.3) * 0.6 });
        } else if (attic) {
          ops.push({ kind: 'attic', cx, w: 0.5, yb: y0 + 0.3, yt: y0 + 0.75, lit: R() < 0.12 });
        } else {
          ops.push({ kind: 'win', cx, w: 0.82, yb: y0 + 0.85, yt: y1 - 0.5, lit: R() < (isFront ? (o.lit ?? 0.3) : 0.15) });
        }
      }
      for (const op of ops) { op.xL = op.cx - op.w / 2; op.xR = op.cx + op.w / 2; }
      K.tintC(wallTint);
      if (o.simple) {
        // 遠くの家：壁は中身の箱のまま。窓だけ面に貼る
        for (const op of ops) {
          const h = op.yt - op.yb, cy = (op.yb + op.yt) / 2;
          if (op.kind === 'door' || op.kind === 'barn') { K.tint(o.doorColor); K.box(M.door, op.w, h, 0.05, op.cx, cy, 0.0); continue; }
          K.tint('#fff'); K.geo(new THREE.PlaneGeometry(op.w, h), op.lit ? M.lit[(R() * 3) | 0] : M.glass, op.cx, cy, 0.012);
          if (op.kind === 'win' && !op.lit && R() < 0.6) { K.tint(o.shut); K.box(M.shutter, op.w, h, 0.04, op.cx, cy, 0.02); }
          else if (op.kind === 'win') { K.tint(o.shut); for (const s of [-1, 1]) K.box(M.shutter, op.w / 2, h, 0.03, op.cx + s * (op.w * 0.75 + 0.05), cy, 0.02); }
        }
      } else {
        band(K, wall, len, t, y0, y1, ops);
        for (const op of ops) opening(K, M, op, o, R, t);
      }
      y0 = y1;
    });
    // 隅石（切石を交互に）：石積みの家の角
    if (!o.simple && o.quoins && (isFront || isBack)) { K.tint('#e0d8c6'); for (let k = 0; k * 0.34 < Hw - 0.3; k++) for (const s of [-1, 1]) K.box(M.ashlar, k % 2 ? 0.48 : 0.3, 0.32, 0.04, s * (len / 2 - (k % 2 ? 0.24 : 0.15)), 0.17 + k * 0.34, 0.015); }
  }
  K.flat();
  // 軒のジェノワーズ（丸瓦を二段に重ねた軒蛇腹）：正面と背面
  K.tint('#e8dcc8');
  for (const s of [-1, 1]) {
    K.box(M.plaster, W, 0.14, 0.16, 0, Hw - 0.3, s * (D / 2 + 0.07));
    K.tint('#ffffff'); K.box(M.tile, W, 0.13, 0.26, 0, Hw - 0.16, s * (D / 2 + 0.12)); K.box(M.tile, W + 0.04, 0.13, 0.4, 0, Hw - 0.03, s * (D / 2 + 0.18)); K.tint('#e8dcc8');
  }
  // 屋根：ゆるい勾配（約17°）の丸瓦の切妻。棟は正面と平行
  const p = o.pitch ?? 0.3, over = 0.42, rise = Math.tan(p) * D / 2;
  const roofTint = new THREE.Color().setHSL(0.045 + R() * 0.03, 0.15 + R() * 0.25, 0.72 + R() * 0.28);
  K.tintC(roofTint);
  const Ls = (D / 2 + over) / Math.cos(p), yr = Hw + rise + 0.1;
  for (const s of [1, -1]) {
    const mz = s * (D / 2 + over) / 2;
    K.box(M.tile, W + 0.24, 0.13, Ls, 0, yr - Math.tan(p) * Math.abs(mz) + 0.03, mz, s * p, 0, 0);
  }
  K.cyl(M.tile, 0.12, 0.12, W + 0.26, 8, 0, yr + 0.1, 0, 0, 0, Math.PI / 2); // 棟の瓦
  // 妻壁（両端の三角）
  K.tintC(wallTint);
  const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise + 0.1)]);
  for (const s of [-1, 1]) K.geo(new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }), wall, s > 0 ? W / 2 - 0.3 : -W / 2, Hw, 0, 0, Math.PI / 2, 0);
  // 煙突：漆喰の角柱、平石の笠と、二枚の瓦を合わせた雨よけ
  const nc = o.chimneys ?? (R() < 0.35 ? 2 : 1);
  for (let k = 0; k < nc; k++) {
    const cx = (nc === 1 ? (R() - 0.5) * 0.6 : (k - 0.5) * 0.7) * W, cz = -(0.4 + R() * 1.4), ys = yr - Math.tan(p) * Math.abs(cz), ch = 0.9 + R() * 0.7;
    K.tintC(wallTint); K.box(M.plaster, 0.62, ch + 0.5, 0.5, cx, ys + ch / 2 - 0.25, cz);
    K.tint('#c8c0b0'); K.box(M.ashlar, 0.74, 0.07, 0.62, cx, ys + ch, cz);
    K.tintC(roofTint); for (const s2 of [-1, 1]) K.box(M.tile, 0.36, 0.05, 0.6, cx + s2 * 0.13, ys + ch + 0.17, cz, 0, 0, s2 * 0.75);
  }
  // 片流れの差し掛け小屋（納屋・物置）
  if (o.annex) {
    const aw = 3 + R() * 2, ah = 2.6, ad = D * 0.7, ax = (o.annex > 0 ? 1 : -1) * (W / 2 + aw / 2);
    K.tintC(wallTint); K.box(o.wall === 'rubble' ? M.rubble : M.rubble, aw, ah, ad, ax, ah / 2, -D / 2 + ad / 2);
    K.tint(o.doorColor); K.box(M.door, 1.6, 2.0, 0.06, ax, 1.0, -D / 2 + ad + 0.02);
    K.tintC(roofTint); K.box(M.tile, aw + 0.3, 0.12, ad + 0.5, ax, ah + 0.35, -D / 2 + ad / 2 + 0.1, 0.2, 0, 0);
  }
  return Hw + rise;
}
/** 家の注文書をランダムに作る */
function houseSpec(R, W, D, opt = {}) {
  const nf = opt.floors ?? (R() < 0.3 ? 1 : R() < 0.75 ? 2 : 3);
  const floors = [3.0]; for (let k = 1; k <= nf; k++) floors.push(2.75 - R() * 0.15);
  const spec = {
    W, D, floors, attic: R() < 0.55,
    wall: R() < (opt.rubble ?? 0.14) ? 'rubble' : 'plaster',
    tint: TINTS[(R() * TINTS.length) | 0], trim: R() < 0.5 ? '#f4efe4' : '#e6dcc8',
    shut: SHUT[(R() * SHUT.length) | 0], doorColor: DOORS[(R() * DOORS.length) | 0],
    doorAt: (R() * Math.max(1, Math.floor(W / 2.4))) | 0,
    lit: opt.lit ?? 0.32, pitch: 0.27 + R() * 0.07, quoins: R() < 0.3, simple: !!opt.simple, back: 0.45,
  };
  delete opt.floors;
  return Object.assign(spec, opt);
}
/**
 * 家並み：通りに沿って軒を連ねる家々。rows: [{x0, x1, z, rot}]（(ox,oz) からの局所座標、正面は +z）。
 * 家の幅・奥行・階数・壁の色がそれぞれ違い、屋根の高さが段々になる
 */
function streetRows(K, M, ox, oz, rows, seed, opt = {}) {
  const R = rng(seed);
  let n = 0;
  for (const rw of rows) {
    let x = rw.x0;
    const rot = rw.rot ?? 0, c = Math.cos(rot), s = Math.sin(rot);
    while (x < rw.x1 - 3.5) {
      if (x > rw.x0 + 3 && R() < (rw.gapP ?? opt.gapP ?? 0.12)) { x += 2.5 + R() * 2.5; continue; } // 路地
      const W = Math.min(rw.x1 - x, 4.8 + R() * 3.6), D = rw.D ?? (7 + R() * 3), set = (R() - 0.5) * 0.9;
      const { gapP, ...o2 } = opt;
      const spec = houseSpec(R, W, D, { ...o2, ...(rw.floors != null ? { floors: rw.floors } : {}) });
      const lx = x + W / 2, lz = rw.z + set - D / 2;
      K.place(ox + lx * c + lz * s, 0, oz - lx * s + lz * c, rot);
      maison(K, M, spec, R);
      x += W; n++;
    }
  }
  return n;
}

/* =========================================================
 * 教会：サン＝マルタン参事会教会に倣う。1820年代に建て直された新古典様式の正面と身廊・側廊・後陣、
 * 14世紀から残るゴシックの四角い鐘楼と、八角の石の尖塔（四隅の小尖塔とルカルヌ）
 * 教会の局所座標：身廊の軸は x（正面は -x、後陣は +x）、塔は +z 側（画家の側）
 * ========================================================= */
const NL = 20, NW = 9, NH = 11, AW = 3.2, AH = 6.6; // 身廊の長さ・幅・壁の高さ、側廊の幅・高さ
const TS = 5.0, TH = 18, TX = 5.5, TZ = NW / 2 + AW + TS / 2; // 鐘楼の太さ・高さ・位置
const SP = 18;                                                 // 尖塔の高さ
const STONE = '#d6ccb4';
function archShape(w, h) { // 半円アーチ
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); s.lineTo(w / 2, 0); s.closePath(); return s;
}
function pointedShape(w, h) { // 尖頭アーチ（ゴシック）
  const s = new THREE.Shape(), hs = h - w * 0.85;
  s.moveTo(-w / 2, 0); s.lineTo(-w / 2, hs); s.quadraticCurveTo(-w / 2, hs + w * 0.55, 0, h); s.quadraticCurveTo(w / 2, hs + w * 0.55, w / 2, hs); s.lineTo(w / 2, 0); s.closePath(); return s;
}
function churchNave() {
  const M = mats(), K = kit(); K.place(0, 0, 0, 0);
  K.tint(STONE);
  K.box(M.ashlar, NL, NH, NW, 0, NH / 2, 0);                                     // 身廊
  for (const s of [-1, 1]) {
    K.tint(STONE); K.box(M.ashlar, NL, AH, AW, 0, AH / 2, s * (NW / 2 + AW / 2));  // 側廊
    for (let k = 0; k < 5; k++) { // 控え壁
      const x = -NL / 2 + 1.2 + k * (NL - 2.4) / 4;
      K.box(M.ashlar, 0.7, AH - 0.7, 0.6, x, (AH - 0.7) / 2, s * (NW / 2 + AW + 0.3));
      K.box(M.ashlar, 0.7, 0.5, 0.45, x, AH - 0.6, s * (NW / 2 + AW + 0.2), s * 0.6, 0, 0);
      K.box(M.ashlar, 0.6, NH - AH - 1.2, 0.4, x, AH + (NH - AH - 1.2) / 2 + 0.6, s * (NW / 2 + 0.2));
    }
    for (let k = 0; k < 4; k++) { // 窓（側廊の半円アーチと、身廊の高窓）
      const x = -NL / 2 + 1.2 + (k + 0.5) * (NL - 2.4) / 4, ry = s > 0 ? 0 : Math.PI;
      K.tint('#ffffff');
      K.geo(new THREE.ShapeGeometry(archShape(1.1, 3.1), 6), M.glass, x, 1.9, s * (NW / 2 + AW + 0.012), 0, ry, 0);
      K.geo(new THREE.ShapeGeometry(archShape(1.0, 2.4), 6), M.glass, x, AH + 1.2, s * (NW / 2 + 0.012), 0, ry, 0);
      K.tint('#e0d8c4'); K.box(M.ashlar, 1.4, 0.12, 0.2, x, 1.85, s * (NW / 2 + AW + 0.08));
    }
    // 側廊の片流れ屋根
    const pa = 0.3, Ls = (AW + 0.5) / Math.cos(pa);
    K.tint('#d8b8a0'); K.box(M.tile, NL + 0.3, 0.14, Ls, 0, AH + Math.tan(pa) * (AW + 0.5) / 2 + 0.05, s * (NW / 2 + (AW + 0.5) / 2), s * pa, 0, 0);
    K.tint(STONE); K.box(M.ashlar, NL, 0.25, 0.4, 0, NH - 0.1, s * (NW / 2 + 0.1)); // 身廊の軒の蛇腹
  }
  // 身廊の屋根
  const p = 0.42, over = 0.5, yr = NH + Math.tan(p) * NW / 2 + 0.1, Ls = (NW / 2 + over) / Math.cos(p);
  K.tint('#d0b098');
  for (const s of [1, -1]) { const mz = s * (NW / 2 + over) / 2; K.box(M.tile, NL + 0.4, 0.15, Ls, 0, yr - Math.tan(p) * Math.abs(mz) + 0.03, mz, s * p, 0, 0); }
  K.cyl(M.tile, 0.14, 0.14, NL + 0.4, 8, 0, yr + 0.1, 0, 0, 0, Math.PI / 2);
  K.tint(STONE);
  const tri = new THREE.Shape([new THREE.Vector2(-NW / 2, 0), new THREE.Vector2(NW / 2, 0), new THREE.Vector2(0, yr - NH)]);
  K.geo(new THREE.ExtrudeGeometry(tri, { depth: 0.4, bevelEnabled: false }), M.ashlar, NL / 2 - 0.4, NH, 0, 0, Math.PI / 2, 0);
  // 後陣（半円）と、半円錐の瓦屋根、三つの窓
  const AHp = NH - 1.6, ar = NW / 2;
  K.geo(new THREE.CylinderGeometry(ar, ar, AHp, 20, 1, false, 0, Math.PI), M.rubble, NL / 2, AHp / 2, 0);
  K.tint('#d0b098'); K.geo(new THREE.ConeGeometry(ar + 0.45, 2.6, 20, 1, false, 0, Math.PI), M.tile, NL / 2, AHp + 1.3, 0);
  for (const a of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
    K.tint('#ffffff'); K.geo(new THREE.ShapeGeometry(archShape(0.9, 3.0), 6), M.glass, NL / 2 + Math.sin(a) * (ar + 0.02), 3.5, Math.cos(a) * (ar + 0.02), 0, a, 0);
    K.tint(STONE); K.box(M.ashlar, 0.6, AHp, 0.5, NL / 2 + Math.sin(a + 0.4) * (ar + 0.15), AHp / 2, Math.cos(a + 0.4) * (ar + 0.15), 0, a + 0.4, 0);
  }
  // 西の正面（新古典様式）：壁、四本の柱とエンタブラチュア、三角の破風、丸窓、大扉、石段
  const FX = -NL / 2 - 0.4, FW = NW + 2 * AW + 0.6, FH = 12.5, PH = 2.8;
  K.tint('#e0d8c4');
  K.box(M.ashlar, 0.8, FH, FW, FX, FH / 2, 0);
  const ptri = new THREE.Shape([new THREE.Vector2(-FW / 2, 0), new THREE.Vector2(FW / 2, 0), new THREE.Vector2(0, PH)]);
  K.geo(new THREE.ExtrudeGeometry(ptri, { depth: 0.8, bevelEnabled: false }), M.ashlar, FX - 0.4, FH, 0, 0, Math.PI / 2, 0);
  K.box(M.ashlar, 1.2, 0.45, FW + 0.5, FX - 0.1, FH, 0);
  const ra = Math.atan(PH / (FW / 2)), rl = Math.hypot(FW / 2, PH) + 0.4;
  for (const s of [-1, 1]) K.box(M.ashlar, 1.1, 0.35, rl, FX - 0.1, FH + PH / 2 + 0.25, s * FW / 4, s * ra, 0, 0);
  for (const zc of [-3.7, -1.35, 1.35, 3.7]) {
    K.box(M.ashlar, 1.3, 1.0, 1.3, FX - 0.95, 1.0, zc);
    K.cyl(M.ashlar, 0.4, 0.46, 7.6, 14, FX - 0.95, 1.5 + 3.8, zc);
    K.box(M.ashlar, 1.1, 0.4, 1.1, FX - 0.95, 9.3, zc);
  }
  K.box(M.ashlar, 1.5, 1.1, 9.4, FX - 0.9, 10.05, 0);
  K.geo(new THREE.TorusGeometry(0.8, 0.12, 6, 24), M.ashlar, FX - 0.84, FH + 1.15, 0, 0, -Math.PI / 2, 0);
  K.tint('#ffffff'); K.geo(new THREE.CircleGeometry(0.72, 24), M.glass, FX - 0.81, FH + 1.15, 0, 0, -Math.PI / 2, 0);
  K.tint('#5a4030'); K.box(M.door, 0.12, 4.0, 2.3, FX - 0.42, 2.0 + 0.5, 0);
  K.tint('#e0d8c4'); K.box(M.ashlar, 0.2, 0.5, 3.1, FX - 0.45, 4.75, 0);
  for (let k = 0; k < 3; k++) K.box(M.ashlar, 2.2 - k * 0.55, 0.17 * (k + 1), 8.6, FX - 0.4 - (2.2 - k * 0.55) / 2, 0.17 * (k + 1) / 2, 0);
  return K.build(false, true);
}
function churchTower() {
  const M = mats(), K = kit(); K.place(TX, 0, TZ, 0);
  K.tint('#d0c6ae');
  K.box(M.ashlar, TS + 0.5, 1.2, TS + 0.5, 0, 0.6, 0);
  K.box(M.ashlar, TS, TH, TS, 0, TH / 2, 0);
  for (const y of [7, 12.6]) K.box(M.ashlar, TS + 0.3, 0.3, TS + 0.3, 0, y, 0);
  // 隅の控え壁（段々に細くなる）
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    K.box(M.ashlar, 0.7, 7, 0.9, sx * (TS / 2 - 0.35), 3.5, sz * (TS / 2 + 0.45));
    K.box(M.ashlar, 0.9, 7, 0.7, sx * (TS / 2 + 0.45), 3.5, sz * (TS / 2 - 0.35));
    K.box(M.ashlar, 0.55, 5.4, 0.5, sx * (TS / 2 - 0.3), 9.8, sz * (TS / 2 + 0.25));
    K.box(M.ashlar, 0.5, 5.4, 0.55, sx * (TS / 2 + 0.25), 9.8, sz * (TS / 2 - 0.3));
  }
  // 各面：中段の細い窓、鐘の窓（尖頭アーチ二つずつ、木の鎧板）、正面の戸口
  for (let f = 0; f < 4; f++) {
    K.side((f * Math.PI) / 2, TS / 2);
    K.tint('#ffffff'); K.geo(new THREE.ShapeGeometry(pointedShape(0.45, 1.8), 6), M.dark, 0, 8.4, 0.012);
    for (const k of [-1, 1]) {
      K.tint('#ffffff'); K.geo(new THREE.ShapeGeometry(pointedShape(1.0, 3.8), 6), M.dark, k * 1.1, 13.4, 0.012);
      K.tint('#8a7a62'); for (let j = 0; j < 6; j++) K.box(M.door, 0.92, 0.06, 0.28, k * 1.1, 13.7 + j * 0.48, -0.05, 0.6, 0, 0);
      K.tint('#c8bea6'); K.box(M.ashlar, 1.3, 0.14, 0.2, k * 1.1, 13.35, 0.06);
    }
    K.tint('#c8bea6'); K.box(M.ashlar, 0.2, 3.6, 0.14, 0, 13.4 + 1.8, 0.05);
    if (f === 0) { K.tint('#4a3a2a'); K.geo(new THREE.ShapeGeometry(pointedShape(1.2, 2.6), 6), M.door, 0, 1.2, 0.012); }
  }
  K.flat();
  // 軒の蛇腹と低い胸壁
  K.tint('#c8bea6'); K.box(M.ashlar, TS + 0.7, 0.55, TS + 0.7, 0, TH - 0.1, 0);
  for (const s of [-1, 1]) { K.box(M.ashlar, TS + 0.7, 0.8, 0.28, 0, TH + 0.55, s * (TS / 2 + 0.21)); K.box(M.ashlar, 0.28, 0.8, TS + 0.14, s * (TS / 2 + 0.21), TH + 0.55, 0); }
  return K.build(false, true);
}
function churchSpire() {
  const M = mats(), K = kit(); K.place(TX, TH, TZ, 0);
  K.tint('#c4baa2');
  const r0 = (TS / 2 - 0.5) / Math.cos(Math.PI / 8);
  K.geo(new THREE.CylinderGeometry(r0, r0, 0.7, 8), M.ashlar, 0, 0.35, 0, 0, Math.PI / 8, 0);
  K.geo(new THREE.ConeGeometry(r0, SP, 8, 6), M.ashlar, 0, SP / 2 + 0.7, 0, 0, Math.PI / 8, 0);
  for (const k of [0.22, 0.46, 0.7]) { const rr = r0 * (1 - k); K.geo(new THREE.CylinderGeometry(rr + 0.06, rr + 0.12, 0.24, 8), M.ashlar, 0, 0.7 + SP * k, 0, 0, Math.PI / 8, 0); }
  // 四方のルカルヌ（切妻の小屋根の開口）
  for (let f = 0; f < 4; f++) {
    const a = (f * Math.PI) / 2, d = r0 * 0.72, px = Math.sin(a) * d, pz = Math.cos(a) * d;
    K.tint('#c4baa2');
    K.box(M.ashlar, 0.9, 1.9, 0.9, px, 1.6, pz, 0, a, 0);
    K.geo(new THREE.ConeGeometry(0.72, 1.1, 4), M.ashlar, px, 3.1, pz, 0, Math.PI / 4 + a, 0);
    K.tint('#ffffff'); K.geo(new THREE.ShapeGeometry(pointedShape(0.42, 1.15), 6), M.dark, px + Math.sin(a) * 0.46, 0.95, pz + Math.cos(a) * 0.46, 0, a, 0);
  }
  // 四隅の小尖塔（ピナクル）
  K.tint('#c4baa2');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = TS / 2 - 0.05;
    K.box(M.ashlar, 0.55, 1.5, 0.55, sx * c, 0.75, sz * c);
    K.geo(new THREE.ConeGeometry(0.4, 3.0, 4), M.ashlar, sx * c, 1.5 + 1.5, sz * c, 0, Math.PI / 4, 0);
  }
  // 頂の十字と風見の球
  K.tint('#4a4a4a');
  K.cyl(M.iron, 0.05, 0.06, 2.6, 6, 0, SP + 0.7 + 1.2, 0);
  K.box(M.iron, 1.0, 0.08, 0.08, 0, SP + 0.7 + 1.9, 0);
  K.geo(new THREE.SphereGeometry(0.18, 10, 8), M.iron, 0, SP + 0.7 + 0.5, 0);
  return K.build(false, true);
}

/* =========================================================
 * 木々：糸杉・オリーブ・プラタナス
 * ========================================================= */
/** 糸杉の表面：縦に長い炎のような輪郭。房の凹凸と、縦に流れる大きなうねり */
function cypressSurf(h, w, seed) {
  const ph = (seed * 1.37) % 50;
  return (t, a) => {
    const y = h * (0.035 + 0.965 * t);
    const prof = t < 0.14 ? 0.1 + 0.9 * Math.pow(Math.sin((t / 0.14) * Math.PI / 2), 0.7) : Math.pow(1 - (t - 0.14) / 0.86, 0.78) * (1 + 0.1 * Math.sin(t * Math.PI));
    const cx = Math.cos(a), cz = Math.sin(a);
    let r = (w / 2) * prof;
    const lump = fbm(cx * r * 1.1 + ph, y * 0.9, cz * r * 1.1, 3);
    const flame = vnoise(cx * 1.9 + ph, y * 0.2, cz * 1.9 + 7) - 0.5;
    r *= 1 + 0.3 * lump + 0.42 * flame;
    const bx = 0.12 * w * Math.sin(t * 2.3 + ph) * t, bz = 0.08 * w * Math.cos(t * 1.7 + ph) * t;
    return [cx * r + bx, y, cz * r + bz];
  };
}
function cypressGeo(h, w, seed, segU = 40, segV = 80) {
  const S = cypressSurf(h, w, seed);
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) { const [x, y, z] = S(j / segV, (i / segU) * Math.PI * 2); pos.push(x, y, z); uv.push((i / segU) * w * 2, y * 0.8); }
  for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) { const a = j * (segU + 1) + i, b = a + segU + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
/** 葉の塊：球をノイズでゆがめる（なめらかな法線） */
const _lumps = [];
function lumpGeo(k, detail = 2) {
  const key = k * 4 + detail;
  if (!_lumps[key]) {
    let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = 1 + 0.34 * fbm(x * 1.6 + k * 3.1, y * 1.6, z * 1.6 + k, 3); p.setXYZ(i, x * f, y * f, z * f); }
    g.computeVertexNormals();
    // 球の UV（三角形ごとに UV がつぶれないように。つぶれると法線マップが壊れて黒くなる）
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (Math.atan2(p.getZ(i), p.getX(i)) / Math.PI + 1) * 1.6; uv[i * 2 + 1] = p.getY(i) * 1.1; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    _lumps[key] = g;
  }
  return _lumps[key].clone();
}
/** 一本の糸杉（ピース用）：幹と、細かな房をまとう（InstancedMesh） */
function cypressTree(h, w, seed, extra = []) {
  const M = mats(), g = new THREE.Group(), R = rng(seed);
  const cypT = M.cypT ??= (() => { const m = M.cyp.clone(); m.vertexColors = false; m.normalMap = null; return m; })();
  const barkM = M.barkT ??= (() => { const m = M.bark.clone(); m.vertexColors = false; m.color.set('#7a7064'); return m; })();
  const trees = [[0, 0, h, w, seed], ...extra];
  const tuftGeo = lumpGeo(5, 0);
  const tuftList = [];
  for (const [x0, z0, th, tw, ts] of trees) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tw * 0.05, tw * 0.09, th * 0.3, 8), barkM); trunk.position.set(x0, th * 0.1, z0); trunk.castShadow = true; g.add(trunk);
    const body = new THREE.Mesh(cypressGeo(th, tw, ts), cypT); body.position.set(x0, 0, z0); body.castShadow = true; g.add(body);
    const S = cypressSurf(th, tw, ts), n = Math.round(th * tw * 8);
    for (let k = 0; k < n; k++) {
      const t = 0.03 + Math.pow(R(), 0.85) * 0.93, a = R() * Math.PI * 2;
      const [x, y, z] = S(t, a), out = 0.95 - R() * 0.1;
      const s = tw * (0.085 + R() * 0.075) * (1.15 - t * 0.6);
      tuftList.push([x0 + x * out, y, z0 + z * out, s, a]);
    }
  }
  const im = new THREE.InstancedMesh(tuftGeo, cypT, tuftList.length);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  tuftList.forEach(([x, y, z, s, a], i) => {
    e.set((R() - 0.5) * 0.5, -a, (R() - 0.5) * 0.5 + 0.25); q.setFromEuler(e);
    mt.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * 1.1, s * 2.1, s)); im.setMatrixAt(i, mt);
    im.setColorAt(i, c.setHSL(0.25 + R() * 0.08, 0.25 + R() * 0.2, 0.7 + R() * 0.3).multiplyScalar(1.3));
  });
  g.add(im);
  return g;
}
const OLIVE_T = ['#e4ecd8', '#d8e4cc', '#eef0e4', '#ccd8c0'];
const LEAF_T = ['#e8f0d8', '#d8e4c4', '#f0f0dc', '#d4e0bc', '#c8d8b4'];
/** オリーブの木：太く低い株からねじれた枝が二、三本に分かれ、灰緑の葉の塊がまばらに */
function olive(K, M, x, y, z, s, R, detail = true) {
  K.tint('#a49c8c');
  K.cyl(M.bark, 0.22 * s, 0.36 * s, 1.0 * s, 8, x, y + 0.45 * s, z, (R() - 0.5) * 0.25, 0, (R() - 0.5) * 0.25);
  const nL = 2 + ((R() * 2) | 0), tops = [];
  for (let l = 0; l < nL; l++) {
    const a = R() * Math.PI * 2 + l * 2, lean = 0.5 + R() * 0.5;
    const top = new THREE.Vector3(x + Math.cos(a) * lean * 1.4 * s, y + (2.2 + R() * 0.5) * s, z + Math.sin(a) * lean * 1.4 * s); tops.push(top);
    if (detail) K.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, y + 0.8 * s, z), new THREE.Vector3(x + Math.cos(a + 0.8) * lean * 0.5 * s, y + 1.5 * s, z + Math.sin(a + 0.8) * lean * 0.5 * s), top]), 5, 0.11 * s, 5), M.bark);
  }
  K.tint(OLIVE_T[(R() * OLIVE_T.length) | 0]);
  const nb = detail ? 7 : 3;
  for (let b = 0; b < nb; b++) {
    const t = tops[b % tops.length], r = (detail ? 0.75 + R() * 0.55 : 1.2 + R() * 0.4) * s;
    const g = lumpGeo(b % 6, detail ? 2 : 1); g.scale(r * 1.15, r * 0.95, r * 1.15);
    K.geo(g, M.olive, t.x + (R() - 0.5) * 1.4 * s, t.y + (R() - 0.2) * 0.7 * s, t.z + (R() - 0.5) * 1.4 * s);
  }
}
/** プラタナス・桑などの広葉樹：まっすぐな幹と、こんもりした丸い樹冠 */
function broadTree(K, M, x, y, z, s, R, detail = true) {
  K.tint('#b4ac9c');
  const th = (3.6 + R()) * s;
  K.cyl(M.bark, 0.18 * s, 0.3 * s, th, 8, x, y + th / 2, z);
  if (detail) for (let k = 0; k < 3; k++) { const a = R() * 6.28 + k * 2.1; K.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, y + th * 0.8, z), new THREE.Vector3(x + Math.cos(a) * 1.0 * s, y + th + 1.2 * s, z + Math.sin(a) * 1.0 * s), new THREE.Vector3(x + Math.cos(a) * 1.8 * s, y + th + 2.6 * s, z + Math.sin(a) * 1.8 * s)]), 4, 0.1 * s, 5), M.bark); }
  K.tint(LEAF_T[(R() * LEAF_T.length) | 0]);
  const nb = detail ? 8 : 4;
  for (let b = 0; b < nb; b++) {
    const r = (detail ? 1.3 + R() * 0.9 : 2.0 + R() * 0.6) * s, g = lumpGeo((b + 2) % 6, detail ? 2 : 1); g.scale(r, r * 0.85, r);
    const a = R() * 6.28, d = (b === 0 ? 0 : 1.2 + R() * 1.4) * s;
    K.geo(g, M.leaf, x + Math.cos(a) * d, y + th + (1.4 + R() * 2.2) * s, z + Math.sin(a) * d);
  }
}
/** 細い糸杉（防風林・村の中）：低ポリゴンの炎の形 */
function slimCypress(K, M, x, y, z, h, w, seed) {
  K.tint('#e0e8d8'); K.geo(cypressGeo(h, w, seed, 8, 12), M.cyp, x, y, z);
}

/* ---------- ピース：木立 ---------- */
function oliveGrove() {
  const M = mats(), K = kit(), R = rng(741); K.place(0, 0, 0, 0);
  // 実際のオリーブ畑：6〜7m間隔の格子（ずれと欠けがある）
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { if (R() < 0.08) continue; olive(K, M, (i - 1.5) * 6.4 + (R() - 0.5) * 0.8, 0, (j - 1) * 6.4 + (R() - 0.5) * 0.8, 0.85 + R() * 0.3, R); }
  return K.build(false, true);
}
function frontGrove() {
  // 丘のふもとの木立：アーモンドと桑の木、ガリーグの茂み（ケルメスナラ）、若いオリーブ
  const M = mats(), K = kit(), R = rng(742); K.place(0, 0, 0, 0);
  broadTree(K, M, -2.5, 0, 0.5, 1.0, R); broadTree(K, M, 3.2, 0, -1.6, 0.8, R);
  olive(K, M, 0.6, 0, 3.4, 0.9, R); olive(K, M, -5.6, 0, -2.4, 0.8, R);
  K.tint('#c0ccb0');
  for (let k = 0; k < 9; k++) { const g = lumpGeo(k % 6, 1), r = 0.6 + R() * 0.6; g.scale(r * 1.3, r * 0.8, r * 1.3); K.geo(g, M.leaf, (R() - 0.5) * 12, r * 0.45, (R() - 0.5) * 8); }
  return K.build(false, true);
}
function villageTrees() {
  // 村の広場と庭の木：プラタナス、糸杉、桑
  const M = mats(), K = kit(), R = rng(743); K.place(0, 0, 0, 0);
  broadTree(K, M, -3.5, 0, 1.5, 1.25, R); broadTree(K, M, 3.5, 0, 2.5, 1.15, R); broadTree(K, M, 0.5, 0, -3.5, 1.05, R);
  slimCypress(K, M, -6.2, 0, -2.5, 11, 2.0, 751); slimCypress(K, M, 6.8, 0, -3.2, 9, 1.7, 752);
  return K.build(false, true);
}

/* =========================================================
 * 家並みのピース：前の通りに面した列と、背中合わせに建つ後ろの列（裏通りに面する）
 * ========================================================= */
const CLUSTERS = {
  '左の家並み（1）': { x: -38, z: -48, rot: 0.06, seed: 811 },
  '中央の家並み（1）': { x: -13, z: -49, rot: -0.03, seed: 812 },
  '中央の家並み（2）': { x: 12, z: -48, rot: 0.04, seed: 813 },
  '右の家並み（1）': { x: 37, z: -50, rot: -0.1, seed: 814 },
  '左の家並み（2）': { x: -46, z: -72, rot: 0.1, seed: 815 },
  '右の家並み（2）': { x: 42, z: -73, rot: -0.06, seed: 816 },
  '奥の家並み（1）': { x: -24, z: -82, rot: 0.02, seed: 817 },
  '奥の家並み（2）': { x: 28, z: -94, rot: -0.04, seed: 818 },
};
function cluster(name) {
  const c = CLUSTERS[name], M = mats(), K = kit();
  const R = rng(c.seed);
  const w1 = 8 + R() * 2, w2 = 6 + R() * 2;
  // 前の列（正面は画家の側の通りへ）と、後ろの列（裏の通りへ向く）
  streetRows(K, M, c.x, c.z, [{ x0: -w1, x1: w1, z: 0, rot: c.rot }], c.seed, { lit: 0.45 });
  streetRows(K, M, c.x + Math.sin(c.rot) * -9.5, c.z - 19.5 * Math.cos(c.rot), [{ x0: -w2, x1: w2, z: 0, rot: c.rot + Math.PI, D: 8 }], c.seed + 1, { lit: 0.2 });
  return K.build(false, true);
}

/* =========================================================
 * 夜空：深い紺のグラデーション、天の川、点の星（明るさの違う群れ）、明るい星、明けの明星（金星）、三日月
 * ========================================================= */
const SKY_R = 250;
function skyDir(az, el, r) { const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el); return new THREE.Vector3(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, -Math.cos(a) * Math.cos(e) * r); }
function skyTexture() {
  const W = 1024, Hh = 512; const [c, x] = cnv(W, Hh);
  const g = x.createLinearGradient(0, 0, 0, Hh);
  for (const [t, col] of [[0, '#020510'], [0.18, '#040a20'], [0.33, '#081634'], [0.43, '#10224a'], [0.485, '#1a3260'], [0.5, '#223a64'], [0.51, '#141e34'], [0.56, '#0a0e18'], [1, '#05070c']]) g.addColorStop(t, col);
  x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  // 天の川：大円は、正距円筒図では正弦波の帯になる（前方の空を斜めに横切る）
  const nz = noiseCanvas(256, 731, [[4, 0.3], [8, 0.3], [16, 0.2], [32, 0.2]]).getContext('2d').getImageData(0, 0, 256, 256).data;
  const inc = THREE.MathUtils.degToRad(48);
  x.globalCompositeOperation = 'lighter';
  for (let u = 0; u < W; u++) {
    const el = Math.atan(Math.tan(inc) * Math.sin(2 * Math.PI * (u / W - 0.5) + 0.35));
    const vc = (0.5 - el / Math.PI) * Hh, bw = 26 + 10 * Math.sin(u * 0.02);
    for (let v = Math.max(0, vc - bw * 2); v < Math.min(Hh * 0.5, vc + bw * 2); v += 2) {
      const d = (v - vc) / bw, n = nz[((((v * 0.5) | 0) % 256) * 256 + ((u * 0.25) | 0) % 256) * 4] / 255;
      const a = Math.exp(-d * d * 1.6) * Math.max(0, n * 1.5 - 0.45) * 0.32 * (v > Hh * 0.42 ? (Hh * 0.5 - v) / (Hh * 0.08) : 1);
      if (a > 0.003) { x.fillStyle = `rgba(150,165,200,${a})`; x.fillRect(u, v, 1, 2); }
    }
  }
  x.globalCompositeOperation = 'source-over';
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
function moonTexture() {
  // 明け方の東の空の、欠けていく三日月（光る縁は左下、太陽の側）。残りの円盤は地球照でうっすら見える
  const [c, x] = cnv(256, 256);
  x.translate(128, 128); x.rotate(-0.55);
  x.fillStyle = 'rgba(70,80,110,0.28)'; x.beginPath(); x.arc(0, 0, 100, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(0, 0, 100, -Math.PI / 2, Math.PI / 2, true); x.ellipse(0, 0, 52, 100, 0, Math.PI / 2, -Math.PI / 2, false); x.closePath();
  const g = x.createRadialGradient(-60, 0, 5, -20, 0, 110); g.addColorStop(0, '#fffbea'); g.addColorStop(1, '#eadcb0');
  x.fillStyle = g; x.fill();
  x.save(); x.clip(); const R = rng(733); for (let k = 0; k < 30; k++) { x.fillStyle = 'rgba(150,140,115,0.22)'; x.beginPath(); x.arc(-100 + R() * 70, -90 + R() * 180, 3 + R() * 9, 0, 7); x.fill(); } x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const twinkle = [];
function makeSky() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })));
  g.children[0].renderOrder = -10;
  // 点の星
  const R0 = rng(734);
  for (const [n, size, col, op] of [[2600, 1.0, 0x8a98c0, 0.7], [800, 1.5, 0xd4dcff, 0.85], [180, 2.2, 0xfff2d8, 0.95], [40, 3.0, 0xffffff, 1]]) {
    const pos = [];
    for (let k = 0; k < n; k++) { const th = R0() * Math.PI * 2, el = Math.asin(0.04 + R0() * 0.96); const r = SKY_R - 10; pos.push(Math.cos(th) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(th) * Math.cos(el) * r); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: col, size, sizeAttenuation: false, fog: false, transparent: true, opacity: op, depthWrite: false })));
  }
  // 明るい星（光のにじみ）。絵の中の大きな星々のあたりに、実際に明るい星がある
  for (const [az, el, s] of [[-25, 44, 3.2], [-13, 52, 2.6], [-1, 40, 2.4], [13, 49, 2.8], [-28, 31, 2.2], [6, 30, 2.0], [22, 38, 2.4], [-6, 58, 2.2], [32, 20, 1.8], [-17, 24, 2.0], [40, 44, 2.0]]) {
    const p = skyDir(az, el, SKY_R - 12);
    const halo = glowSprite(0xcad8ff, s * 3.4, 0.45); halo.position.copy(p); g.add(halo);
    const core = glowSprite(0xfff6e0, s * 0.9, 1); core.position.copy(p); g.add(core); twinkle.push(halo);
  }
  // 明けの明星（金星）：糸杉のすぐ右、低い空に
  { const p = skyDir(-8, 16, SKY_R - 12); const h = glowSprite(0xe8f0ff, 16, 0.55); h.position.copy(p); g.add(h); const c = glowSprite(0xffffff, 3.2, 1); c.position.copy(p); g.add(c); }
  // 三日月と、月のまわりの光の暈
  { const p = skyDir(27, 31, SKY_R - 14);
    const h = glowSprite(0xf0e4b0, 34, 0.38); h.position.copy(p); g.add(h);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), transparent: true, fog: false, depthWrite: false })); m.scale.set(13, 13, 1); m.position.copy(p); g.add(m); }
  g.traverse((o) => { if (o.isSprite || o.isPoints) o.renderOrder = -9; });
  return g;
}

/* =========================================================
 * 土地：丘の斜面・谷の畑と道・奥の丘、アルピーユの稜線
 * ========================================================= */
const VINE = { x0: -34, x1: -9, z0: -40, z1: -17 };
const ROADS = [
  // 谷を横切る村の前の道、丘のふもとから村へ下る道、村から奥へ
  (x, z) => Math.abs(z - (-44.5 + 2.2 * Math.sin(x * 0.018) - 0.02 * x)),
  (x, z) => (z > -45 && z < 0 ? Math.abs(x - (-6 + (z + 45) * 0.55 + 4 * Math.sin(z * 0.06))) : 99),
  (x, z) => (z < -60 && z > -150 ? Math.abs(x - (-2 + (z + 60) * -0.25 + 5 * Math.sin(z * 0.05))) : 99),
];
function groundColor(x, z, h, c) {
  const nA = fbm(x * 0.05, 2.2, z * 0.05, 3), nB = fbm(x * 0.21, 5.1, z * 0.21, 2);
  const hill = sst(-8, 2, z), far = sst(-108, -128, z) + sst(-40, -120, x) * sst(-75, -110, z) * 0.8;
  // 谷の畑：少し斜めの区画。麦（6月の熟れかけ）、刈り株、耕した畑、牧草地、ぶどう畑、オリーブ畑の下草
  const a = 0.12, u = x * Math.cos(a) + z * Math.sin(a), v = -x * Math.sin(a) + z * Math.cos(a);
  const i = Math.floor(u / 26), j = Math.floor(v / 17), fu = u / 26 - i, fv = v / 17 - j;
  const k = hash3(i, j, 7);
  if (k < 0.22) c.set('#b8a868'); else if (k < 0.38) c.set('#a89a6c'); else if (k < 0.52) c.set('#7a6650'); else if (k < 0.7) c.set('#6a7a48'); else if (k < 0.86) { c.set('#8a7658').lerp(new THREE.Color('#5e6a3a'), 0.5 + 0.5 * Math.sin(fv * 17 * 2.4)); } else c.set('#8a8460');
  c.offsetHSL(0, 0, nB * 0.04);
  const edge = Math.min(fu, 1 - fu, fv * 1.5, (1 - fv) * 1.5);
  if (edge < 0.05) c.lerp(new THREE.Color('#4a4a30'), 0.6 * (1 - edge / 0.05));
  // 丘のふもとのぶどう畑（株仕立ての低いぶどうの列）
  if (x > VINE.x0 - 1 && x < VINE.x1 + 1 && z > VINE.z0 - 1 && z < VINE.z1 + 1) c.set('#8a765a').offsetHSL(0, 0, nB * 0.05);
  // 村の中の踏み固めた土と石畳
  if (z < -44 && z > -118 && x > -62 && x < 64) c.lerp(new THREE.Color('#8e8470'), 0.85);
  // 手前の丘：枯れ草、ガリーグ（ローズマリー・タイム・ケルメスナラ）、石灰岩の露頭
  const hc = new THREE.Color('#8c8458').lerp(new THREE.Color('#a49868'), 0.5 + nB).lerp(new THREE.Color('#5a6040'), clamp01(nA * 1.6 + 0.1)).lerp(new THREE.Color('#b0aa9c'), clamp01((nB - 0.3) * 3));
  c.lerp(hc, hill);
  // 奥の丘：段々のオリーブ畑とガリーグ
  const fc = new THREE.Color('#566042').lerp(new THREE.Color('#7a8064'), 0.5 + nA).lerp(new THREE.Color('#a8a494'), clamp01((nB - 0.25) * 2.5));
  c.lerp(fc, clamp01(far));
  // 道（白い土ぼこりの道）
  const rd = Math.min(...ROADS.map((f) => f(x, z)));
  if (rd < 2.2) c.lerp(new THREE.Color('#c8bca0'), 0.85 * (1 - sst(1.2, 2.2, rd)));
  return c;
}
function makeTerrain() {
  const X0 = -170, X1 = 170, Z0 = -165, Z1 = 60;
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, 180, 116); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (X0 + X1) / 2, z = pos.getZ(i) + (Z0 + Z1) / 2;
    const h = H(x, z); pos.setY(i, h);
    groundColor(x, z, h, c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mat = groundMaterial([[0, '#a8a498'], [0.5, '#cfcbc0'], [1, '#eeeae0']], 761, 85, 56); mat.vertexColors = true; mat.normalMap = null; // 夜は細かな凹凸は見えない（描画を軽く）
  const land = new THREE.Mesh(geo, mat); land.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); land.receiveShadow = true;
  return land;
}
/** アルピーユ山脈：画家から見て半円の帯。石灰岩の尖った稜線（ムーラン・ド・ゴーシエのあたり）と、遠さのかすみ */
function makeAlpilles() {
  const NU = 260, NV = 26, A0 = -1.95, A1 = 1.95, r0 = 138, r1 = 232;
  const pos = [], col = [], idx = [], c = new THREE.Color(), haze = new THREE.Color('#2a3c64');
  const ridge = (a) => {
    const x = a * 60;
    let h = 26 + 14 * Math.sin(a * 2.3 + 0.8) + 10 * (1 - Math.abs(fbm(x * 0.09, 1.3, 0.5, 4))) + 6 * fbm(x * 0.35, 2.1, 0.7, 2);
    h += 16 * Math.exp(-Math.pow((a + 0.42) / 0.12, 2)) + 9 * Math.exp(-Math.pow((a - 0.2) / 0.08, 2)); // 尖った岩峰
    return h * (0.55 + 0.45 * sst(1.9, 0.6, Math.abs(a)));
  };
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const a = A0 + (A1 - A0) * (i / NU), v = j / NV, r = r0 + (r1 - r0) * v;
    const prof = v < 0.7 ? Math.pow(Math.sin((v / 0.7) * Math.PI / 2), 1.3) : 1 - 0.5 * sst(0.7, 1, v);
    const h = -4 + (ridge(a) + 4) * prof + fbm(a * 30, v * 6, 3.3, 3) * 3 * prof;
    pos.push(Math.sin(a) * r, h, -Math.cos(a) * r);
    const rock = clamp01((h / ridge(a) - 0.55) * 2.2 + fbm(a * 40, v * 8, 1, 2) * 0.8);
    c.set('#4a5638').lerp(new THREE.Color('#6a7056'), 0.5 + fbm(a * 20, v * 4, 2, 2)).lerp(new THREE.Color('#b8b4a8'), rock * 0.85);
    c.lerp(haze, 0.25 + 0.2 * v);
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 8; uv[i * 2 + 1] = pos[i * 3 + 2] / 8; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const mat = groundMaterial([[0, '#b4b0a4'], [0.5, '#d4d0c4'], [1, '#f0ece4']], 762, 1, 1); mat.vertexColors = true; mat.normalMap = null;
  return new THREE.Mesh(geo, mat);
}
/** 丘の斜面の草（細い葉を InstancedMesh で）と、ガリーグの低木、石灰岩の石 */
function hillsideDetail() {
  const g = new THREE.Group(), R = rng(771);
  // 枯れかけた草
  const bladeGeo = new THREE.ConeGeometry(0.016, 1, 3, 1, true); bladeGeo.translate(0, 0.5, 0);
  const cols = [0x9a9060, 0x7e7a4a, 0xb0a470, 0x6a7040];
  const per = 1700, mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  for (const col of cols) {
    const m = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 }), per);
    for (let i = 0; i < per; i++) {
      // 塊になって生える
      const cx = -34 + R() * 70, cz = -6 + Math.pow(R(), 0.7) * 44;
      const x = cx + (R() - 0.5) * 0.6, z = cz + (R() - 0.5) * 0.6;
      e.set((R() - 0.5) * 0.7, R() * 6.28, (R() - 0.5) * 0.7); q.setFromEuler(e);
      mt.compose(v.set(x, H(x, z) - 0.03, z), q, s.set(1, 0.25 + R() * 0.45, 1)); m.setMatrixAt(i, mt);
    }
    m.receiveShadow = true; g.add(m);
  }
  // ガリーグの低木
  const M = mats();
  const bushM = M.leaf.clone(); bushM.vertexColors = false;
  const bush = new THREE.InstancedMesh(lumpGeo(3, 1), bushM, 320), c = new THREE.Color();
  for (let i = 0; i < 320; i++) {
    let x, z;
    if (i < 220) { x = -60 + R() * 120; z = -7 + Math.pow(R(), 0.8) * 50; } else { x = -150 + R() * 300; z = -40 - R() * 10; if (Math.abs(x) < 70) { x = 70 * Math.sign(x || 1) + x; } }
    if (Math.abs(x - 0) < 3 && Math.abs(z - 20) < 3) continue;
    const r = 0.35 + Math.pow(R(), 2) * 0.9;
    e.set(0, R() * 6.28, 0); q.setFromEuler(e);
    mt.compose(v.set(x, H(x, z) + r * 0.25, z), q, s.set(r * 1.3, r * 0.75, r * 1.3)); bush.setMatrixAt(i, mt);
    bush.setColorAt(i, c.setHSL(0.18 + R() * 0.1, 0.12 + R() * 0.15, 0.5 + R() * 0.3));
  }
  bush.castShadow = true; bush.receiveShadow = true; g.add(bush);
  // 石灰岩の石
  const rg = new THREE.IcosahedronGeometry(1, 1); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const f = 0.8 + hash3(Math.round(p.getX(i) * 50), Math.round(p.getY(i) * 50), Math.round(p.getZ(i) * 50)) * 0.4; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.6, p.getZ(i) * f); } rg.computeVertexNormals(); }
  const rock = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(128, 772, [[8, 0.5], [32, 0.5]]), [[0, '#8a8478'], [1, '#d0c8b8']])), roughness: 0.85 }), 140);
  for (let i = 0; i < 140; i++) {
    const x = -40 + R() * 80, z = -6 + Math.pow(R(), 0.8) * 46, r = 0.15 + Math.pow(R(), 3) * 0.8;
    e.set((R() - 0.5) * 0.4, R() * 6.28, (R() - 0.5) * 0.4); q.setFromEuler(e);
    mt.compose(v.set(x, H(x, z) + r * 0.1, z), q, s.set(r * (0.8 + R() * 0.6), r, r * (0.7 + R() * 0.5))); rock.setMatrixAt(i, mt);
    rock.setColorAt(i, c.setHSL(0.1, 0.05 + R() * 0.08, 0.6 + R() * 0.3));
  }
  rock.castShadow = true; rock.receiveShadow = true; g.add(rock);
  // ぶどう畑：株仕立て（ゴブレ）の低いぶどうの株が列に並ぶ
  {
    const vm = M.leaf.clone(); vm.vertexColors = false;
    const list = []; for (let z = VINE.z0; z <= VINE.z1; z += 2.2) for (let x = VINE.x0; x <= VINE.x1; x += 1.3) list.push([x + (R() - 0.5) * 0.2, z + (R() - 0.5) * 0.2]);
    const vine = new THREE.InstancedMesh(lumpGeo(4, 0), vm, list.length);
    list.forEach(([x, z], i) => { const r = 0.32 + R() * 0.14; e.set(0, R() * 6.28, 0); q.setFromEuler(e); mt.compose(v.set(x, r * 0.75, z), q, s.set(r * 1.2, r * 0.8, r * 1.2)); vine.setMatrixAt(i, mt); vine.setColorAt(i, c.setHSL(0.22 + R() * 0.06, 0.3, 0.6 + R() * 0.3)); });
    vine.receiveShadow = true; g.add(vine);
  }
  // 丘のふもとの石垣（乾いた石積みの段々畑の土留め）
  const K = kit(); K.place(0, 0, 0, 0);
  let px = -70, pz = null;
  const wz = (x) => -7.5 + 1.2 * Math.sin(x * 0.07);
  for (let x = -70; x < 70; x += 2) {
    const x2 = x + 2, z1 = wz(x), z2 = wz(x2);
    if (Math.abs((x + x2) / 2 - (-6 + 37.5 * 0.55 + 4 * Math.sin(-7.5 * 0.06))) < 3) continue; // 道のところは切る
    const mx = (x + x2) / 2, mz = (z1 + z2) / 2, len = Math.hypot(2, z2 - z1), ry = -Math.atan2(z2 - z1, 2), y0 = H(mx, mz);
    K.tint('#e0d8c8'); K.box(M.rubble, len + 0.05, 1.0, 0.55, mx, y0 + 0.4, mz, 0, ry, 0);
    K.tint('#d8d0c0'); for (let k = 0; k < 4; k++) K.box(M.rubble, 0.42 + R() * 0.2, 0.18, 0.5, x + 0.25 + k * 0.5, y0 + 0.98, wz(x + 0.25 + k * 0.5), 0, ry + (R() - 0.5) * 0.3, (R() - 0.5) * 0.4);
  }
  g.add(K.build(false, true));
  return g;
}
/** 動かない村はずれ：周りの家々、谷の農家（マス）、防風の糸杉の列、オリーブ畑、村の木 */
function staticVillage() {
  const M = mats(), K = kit(), R = rng(781);
  // 村の周り（左右と奥）。遠いので窓は面に貼る簡単な作り
  const rows = [
    [-82, -52, [{ x0: -14, x1: 14, z: 0, rot: 0.12 }]], [-76, -76, [{ x0: -12, x1: 14, z: 0, rot: 0.05 }]], [-64, -98, [{ x0: -10, x1: 12, z: 0, rot: 0.15 }]],
    [64, -52, [{ x0: -12, x1: 14, z: 0, rot: -0.14 }]], [70, -76, [{ x0: -12, x1: 12, z: 0, rot: -0.1 }]], [62, -100, [{ x0: -12, x1: 14, z: 0, rot: -0.05 }]],
    [-2, -112, [{ x0: -22, x1: 20, z: 0, rot: 0.02 }]], [-40, -106, [{ x0: -12, x1: 10, z: 0, rot: 0.06 }]], [40, -116, [{ x0: -14, x1: 12, z: 0, rot: -0.08 }]],
    [-12, -64, [{ x0: -6, x1: 6, z: 0, rot: 0.04 }]], [15, -70, [{ x0: -7, x1: 6, z: 0, rot: -0.02 }]],
  ];
  rows.forEach(([x, z, rw], i) => streetRows(K, M, x, z, rw, 790 + i, { simple: true, lit: 0.3 }));
  // 谷の農家（マス）：長い二階建てと納屋
  for (const [x, z, ry] of [[-95, -28, 0.3], [92, -30, -0.4], [-120, -62, 0.1], [118, -66, -0.2], [70, -134, 0.1], [-72, -134, -0.1], [-140, -20, 0.5], [140, -24, -0.6]]) {
    K.place(x, H(x, z), z, ry);
    maison(K, M, { ...houseSpec(R, 13 + R() * 5, 8.5, { floors: 1, simple: true, lit: 0.35 }), attic: true, barn: true, annex: R() < 0.5 ? 1 : -1, doorAt: 0 }, R);
  }
  K.place(0, 0, 0, 0);
  // 防風の糸杉の列（ミストラルよけ）
  for (const [x0, x1, z, sp] of [[-150, -60, -24, 2.4], [55, 150, -30, 2.3], [-140, -70, -86, 2.6], [76, 150, -92, 2.5], [-60, 60, -128, 2.8]]) for (let x = x0; x < x1; x += sp * (0.85 + R() * 0.3)) { const zz = z + (R() - 0.5) * 0.6; slimCypress(K, M, x, H(x, zz) - 0.2, zz, 8 + R() * 4, 1.7 + R() * 0.5, 800 + ((x * 7) | 0)); }
  // オリーブ畑（谷のはずれと、奥の丘の段々）
  for (const [cx, cz, ni, nj] of [[-80, -42, 6, 3], [86, -48, 6, 3], [-60, -142, 8, 3], [56, -146, 7, 3], [-110, -100, 5, 4], [112, -104, 5, 4]]) for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const x = cx + (i - ni / 2) * 6.5 + (R() - 0.5), z = cz + (j - nj / 2) * 6.5 + (R() - 0.5); olive(K, M, x, H(x, z), z, 0.9 + R() * 0.2, R, false); }
  // 村の中と周りの木
  for (const [x, z] of [[-55, -62], [-30, -60], [-4, -62], [25, -62], [54, -64], [-58, -88], [-36, -92], [14, -102], [52, -90], [-14, -100], [-50, -112], [26, -124], [0, -56], [-26, -110], [60, -112]]) { if (R() < 0.3) slimCypress(K, M, x, 0, z, 9 + R() * 4, 1.8, 900 + x); else broadTree(K, M, x + (R() - 0.5) * 3, 0, z + (R() - 0.5) * 3, 0.9 + R() * 0.4, R, false); }
  return K.build(false, true);
}

export async function buildWorldStarry(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  _M = null; twinkle.length = 0;
  const root = new THREE.Group();
  root.add(makeSky(), makeTerrain(), makeAlpilles(), hillsideDetail(), staticVillage());
  // 夜の光：空からの青い光（地面からの照り返し）と、前方右上の三日月の光（影は手前の糸杉のまわりだけ）
  root.add(new THREE.HemisphereLight(0x6a80c8, 0x3a362e, 2.3));
  const md = skyDir(27, 31, 1);
  const moonL = new THREE.DirectionalLight(0xc0ccf0, 1.05);
  moonL.target.position.set(-3, 4, 6); moonL.position.copy(moonL.target.position).addScaledVector(md, 70);
  moonL.castShadow = true; moonL.shadow.mapSize.set(2048, 2048); moonL.shadow.bias = -0.0006; moonL.shadow.normalBias = 0.04;
  Object.assign(moonL.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 150 });
  root.add(moonL, moonL.target);

  const cyX = -5.0, cyZ = 3.0, cy2X = -3.2, cy2Z = -1.0;
  const CH = { x: 2, z: -96, rot: 0.08 };
  const defs = [
    { name: '大きな糸杉', make: () => cypressTree(20, 3.0, 821, [[1.1, -0.7, 15, 2.2, 825]]), type: 'floor', pos: [cyX, H(cyX, cyZ) - 0.3, cyZ], rot: 0, r: 2.0, snapR: 1.8, scatterY: 0 },
    { name: '小さな糸杉', make: () => cypressTree(10.5, 2.2, 822), type: 'floor', pos: [cy2X, H(cy2X, cy2Z) - 0.2, cy2Z], rot: 0, r: 1.3, snapR: 1.4, scatterY: 0 },
    { name: '教会の身廊', make: () => churchNave(), type: 'floor', pos: [CH.x, 0, CH.z], rot: CH.rot, r: 5.5, snapR: 3.2, recenter: true },
    { name: '教会の塔', make: () => churchTower(), type: 'floor', pos: [CH.x, 0, CH.z], rot: CH.rot, r: 2.4, snapR: 2.2, recenter: true },
    { name: '教会の尖塔', make: () => churchSpire(), type: 'floor', pos: [CH.x, 0, CH.z], rot: CH.rot, r: 2.0, snapR: 2.0, recenter: true, needs: ['教会の塔'] },
    ...Object.keys(CLUSTERS).map((name) => ({ name, make: () => cluster(name), type: 'floor', pos: [0, 0, 0], rot: 0, r: 4.6, snapR: 3.0, recenter: true })),
    { name: '手前の木立', make: () => frontGrove(), type: 'floor', pos: [17, 0, -24], rot: 0.2, r: 3.4, snapR: 2.4 , scatterY: 0 },
    { name: '村の木立', make: () => villageTrees(), type: 'floor', pos: [22, 0, -78], rot: 0, r: 3.4, snapR: 2.6, scatterY: 0 },
    { name: 'オリーブの林', make: () => oliveGrove(), type: 'floor', pos: [33, 0, -36], rot: 0.1, r: 4.2, snapR: 2.8, scatterY: 0 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の目：丘の斜面に立ち、糸杉ごしに谷の村とアルピーユ、広い夜空を見上げぎみに見る
  const cam = new THREE.PerspectiveCamera(50, 92.1 / 73.7, 0.5, 300);
  cam.position.copy(CAM); cam.lookAt(9, CAM.y + 100 * Math.tan(THREE.MathUtils.degToRad(10.5)), CAM.z - 100); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x0a1430);

  let tt = 0;
  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    update: (dt) => { tt += dt; twinkle.forEach((s, i) => { s.material.opacity = 0.32 + 0.12 * Math.sin(tt * (1.3 + (i % 5) * 0.37) + i * 1.7); }); },
    bounds: { x0: -44, x1: 50, z0: -44, z1: -10 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -40, x1: 46, z0: -40, zMax: -13, gap: 3.0, minHome: 7 }),
    aspect: 92.1 / 73.7, bg: 0x0a1430, lift: 3, pivotDist: 34,
    camBox: { x0: -70, x1: 70, y0: 1.5, y1: 45, z0: -120, z1: 30 },
    freeTarget: new THREE.Vector3(4, 2, -34), playOffset: new THREE.Vector3(0, 14, 30), freeMaxDist: 70,
  };
}
