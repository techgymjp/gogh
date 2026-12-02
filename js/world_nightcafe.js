// 《夜のカフェ》（1888年、イェール大学美術館）を、アルルの駅前「カフェ・ド・ラ・ガール」の夜の店内として現実に再現する（写実版）
// 絵の色（燃えるような赤と緑）は写さず、当時の店がそうであったろう姿に：赤土色（ベンガラ）に塗った漆喰の壁は色あせて煤け、
// 天井は緑のペンキ、床は擦り減った松の板。ガス灯の暖かい光の下に、キャロム（穴のない仏式）のビリヤード台、
// 亜鉛張りの木のカウンター、大理石の卓と曲げ木の椅子、夜明かしの客たち
// 動かない：壁・腰板・天井と梁・床・奥の部屋への戸口と幕・酒棚・隅の二人連れ
// 動かせる（ピース）：ビリヤード台、カウンター、主人、時計、4つのガス灯、3つの卓、3組の椅子、2人の客
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, woodMaterial, glowSprite, fabricMaterial, noiseCanvas, colorize, normalMap } from './world_common.js';

export const ROOM = { x0: -3.0, x1: 3.0, z0: -5.0, z1: 1.6, h: 3.6 };
const DOOR = { x: -1.55, w: 1.0, h: 2.3 }; // 奥の壁の戸口
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- まとめて作る道具：同じ材質の部品を一つの形に（描く回数を減らす） ---------- */
function worldUV(geo, tile) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
}
function kit() {
  const buckets = new Map();
  const T = new THREE.Matrix4(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const put = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sc = null) => {
    e.set(rx, ry, rz); q.setFromEuler(e); m.compose(v.set(x, y, z), q, sc ?? one);
    geo.applyMatrix4(m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (mat.userData.tile) worldUV(g, mat.userData.tile);
    g.applyMatrix4(T);
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(g);
  };
  return {
    frame(x, y, z, ry = 0) { T.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), one); },
    box(mat, w, h, d, x, y, z, rx, ry, rz) { put(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); },
    cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz) { put(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz); },
    sph(mat, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 12) { put(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.75 | 0)), mat, x, y, z, 0, 0, 0, V(sx, sy, sz)); },
    /** a から b へ渡す丸棒（太さ ra→rb） */
    rod(mat, ra, a, b, seg = 8, rb = ra) {
      const d = new THREE.Vector3().subVectors(b, a), L = d.length();
      const geo = new THREE.CylinderGeometry(rb, ra, L, seg, 1, true);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      put(geo, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    },
    lathe(mat, pts, seg, x, y, z, rx = 0, ry = 0, rz = 0) { put(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat, x, y, z, rx, ry, rz); },
    geo: put,
    /** 行列でそのまま置く */
    mat4(geo, mat, M4) { geo.applyMatrix4(M4); put(geo, mat); },
    build(shadow = true, receive = true) {
      const g = new THREE.Group();
      for (const [mat, list] of buckets) {
        const mesh = new THREE.Mesh(mergeGeometries(list), mat);
        mesh.castShadow = shadow && !mat.transparent && !mat.userData.noShadow; mesh.receiveShadow = receive; g.add(mesh);
      }
      buckets.clear();
      return g;
    },
  };
}

/* ---------- 材質（すべて canvas で描く） ---------- */
/** 赤土色（ベンガラ）のペンキを塗った漆喰の壁：色あせ・塗りむら・はげ・手ずれ */
function paintedWall(seed) {
  const N = 512, R = rng(seed);
  const c = colorize(noiseCanvas(N, seed, [[3, 0.35], [8, 0.3], [24, 0.2], [96, 0.15]]), [[0, '#64302a'], [0.4, '#783e30'], [0.62, '#844836'], [0.85, '#8e5440'], [1, '#9a604a']]);
  const x = c.getContext('2d');
  // 刷毛で塗り重ねた跡（ごく薄い縦の筋）
  for (let k = 0; k < 900; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,220,190,0.02)' : 'rgba(40,10,5,0.025)'; x.fillRect(R() * N, R() * N, 2 + R() * 4, 20 + R() * 70); }
  // 色あせた斑
  for (let k = 0; k < 7; k++) { const px = R() * N, py = R() * N, r = 30 + R() * 70; const g = x.createRadialGradient(px, py, 2, px, py, r); g.addColorStop(0, 'rgba(200,150,120,0.16)'); g.addColorStop(1, 'rgba(200,150,120,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); }
  // 手や椅子の背でこすれた所（つやが出て少し暗い）・薄いしみ
  for (let k = 0; k < 4; k++) { const px = R() * N, py = R() * N, r = 20 + R() * 40; const g = x.createRadialGradient(px, py, 2, px, py, r); g.addColorStop(0, 'rgba(60,25,15,0.12)'); g.addColorStop(1, 'rgba(60,25,15,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); }
  // 細かい粒とひび
  for (let k = 0; k < 5000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,230,210,0.035)' : 'rgba(40,10,5,0.05)'; x.fillRect(R() * N, R() * N, 1 + R() * 1.5, 1 + R() * 1.5); }
  x.strokeStyle = 'rgba(50,20,12,0.3)'; x.lineWidth = 0.7;
  for (let k = 0; k < 5; k++) { let px = R() * N, py = R() * N; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 12; s++) { px += (R() - 0.5) * 18; py += R() * 12; x.lineTo(px, py); } x.stroke(); }
  const fine = noiseCanvas(256, seed + 3, [[32, 0.4], [64, 0.3], [128, 0.3]]);
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(fine, 1.0), roughness: 0.9, vertexColors: true });
  m.userData.tile = 1.8;
  return m;
}
/** 緑のペンキの天井：ガスの煤でくすむ */
function paintedCeiling(seed) {
  const R = rng(seed);
  const c = colorize(noiseCanvas(256, seed, [[4, 0.4], [12, 0.3], [48, 0.3]]), [[0, '#23382a'], [0.5, '#2f4a35'], [1, '#3e5c42']]);
  const x = c.getContext('2d');
  for (let k = 0; k < 2500; k++) { x.fillStyle = R() < 0.5 ? 'rgba(220,240,200,0.05)' : 'rgba(10,15,8,0.07)'; x.fillRect(R() * 256, R() * 256, 1 + R() * 2, 1 + R() * 2); }
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(noiseCanvas(256, seed + 1, [[32, 0.5], [128, 0.5]]), 0.8), roughness: 0.85, vertexColors: true });
  m.userData.tile = 1.6;
  return m;
}
/** 大理石（卓の天板・カウンターの縁）：白地に灰色の筋、酒のしみ */
function marbleMaterial(seed) {
  const N = 256, R = rng(seed);
  const c = colorize(noiseCanvas(N, seed, [[4, 0.5], [16, 0.5]]), [[0, '#cfcabe'], [1, '#ece8de']]);
  const x = c.getContext('2d'); x.strokeStyle = 'rgba(110,105,100,0.35)';
  for (let k = 0; k < 7; k++) { x.lineWidth = 0.6 + R() * 1.4; let px = R() * N, py = R() * N; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 18; s++) { px += 6 + R() * 12; py += (R() - 0.5) * 18; x.lineTo(px, py); } x.stroke(); }
  for (let k = 0; k < 6; k++) { x.strokeStyle = `rgba(${R() < 0.5 ? '120,60,40' : '120,130,60'},0.12)`; x.lineWidth = 2; x.beginPath(); x.arc(R() * N, R() * N, 8 + R() * 6, 0, 7); x.stroke(); } // グラスの輪じみ
  return new THREE.MeshPhysicalMaterial({ map: tex(c), roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 });
}
/** 亜鉛（カウンターの天板）：くすんだ銀色に拭き跡 */
function zincMaterial(seed) {
  const R = rng(seed);
  const c = colorize(noiseCanvas(256, seed, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#7c7e7a'], [1, '#a8aaa4']]);
  const x = c.getContext('2d');
  for (let k = 0; k < 120; k++) { x.strokeStyle = 'rgba(230,230,225,0.07)'; x.lineWidth = 3 + R() * 6; x.beginPath(); x.arc(R() * 256, R() * 256, 20 + R() * 40, R() * 6, R() * 6 + 1.5); x.stroke(); }
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.38, metalness: 0.75 });
}
/** ラシャ（ビリヤードの緑の布） */
function baizeMaterial(seed) {
  const c = colorize(noiseCanvas(256, seed, [[8, 0.4], [32, 0.3], [128, 0.3]]), [[0, '#1f5230'], [1, '#2c6a3e']]);
  const m = fabricMaterial('#ffffff', 0.97); m.map = tex(c, 2, 3); m.sheenColor = new THREE.Color('#5a9a6a'); m.sheen = 0.5;
  return m;
}
/** 曲げ木の椅子の籐の座 */
function caneMaterial() {
  const [c, x] = cnv(64, 64); x.fillStyle = '#a88a52'; x.fillRect(0, 0, 64, 64); x.strokeStyle = 'rgba(70,50,20,0.6)';
  for (let i = 0; i < 64; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 32, 64); x.stroke(); x.beginPath(); x.moveTo(i + 32, 0); x.lineTo(i, 64); x.stroke(); }
  return new THREE.MeshStandardMaterial({ map: tex(c, 3, 3), roughness: 0.7 });
}
/** 時計の文字盤：白い琺瑯にローマ数字 */
function dialMaterial() {
  const [c, x] = cnv(256, 256);
  x.fillStyle = '#ece4cc'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#2a2420'; x.lineWidth = 2; x.beginPath(); x.arc(128, 128, 118, 0, 7); x.stroke(); x.beginPath(); x.arc(128, 128, 100, 0, 7); x.stroke();
  x.fillStyle = '#1e1a16'; x.font = 'bold 22px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const rn = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; x.save(); x.translate(128 + Math.sin(a) * 84, 128 - Math.cos(a) * 84); x.rotate(a); x.fillText(rn[k], 0, 0); x.restore(); }
  for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2; x.fillRect(128 + Math.sin(a) * 104 - 1, 128 - Math.cos(a) * 104 - 1, 2, 2); }
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.3 });
}
/** 酒瓶のラベル */
function labelMaterial(seed) {
  const R = rng(seed), [c, x] = cnv(128, 64);
  const cols = ['#e8dcb8', '#d8c890', '#f0e8d8', '#c8a870'];
  for (let k = 0; k < 4; k++) { x.fillStyle = cols[k]; x.fillRect(k * 32, 0, 32, 64); x.fillStyle = 'rgba(60,30,20,0.7)'; x.fillRect(k * 32 + 6, 14 + R() * 6, 20, 3); x.fillRect(k * 32 + 8, 30 + R() * 8, 16, 2); x.fillStyle = 'rgba(150,30,20,0.6)'; x.fillRect(k * 32 + 4, 50, 24, 4); }
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.7 });
}

/** 床：擦り減った松の板（まっすぐな木目・節・継ぎ目・人の通る所のすり減り） */
function floorMaterial(seed) {
  const N = 512, R = rng(seed), PL = 6, pw = N / PL;
  const [c, x] = cnv(N, N), [hc, hx] = cnv(N, N);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, N, N);
  const tones = ['#94683e', '#8a6038', '#9c7044', '#835a34', '#a07648', '#8e663c'];
  for (let i = 0; i < PL; i++) {
    const y0 = i * pw;
    let u = -R() * N;
    while (u < N) {
      const L = 180 + R() * 300;
      x.fillStyle = tones[(R() * tones.length) | 0]; x.fillRect(u, y0, L, pw);
      // 木目：板の向きにほぼまっすぐな細い筋
      const ph = R() * 10;
      for (let k = 0; k < 16; k++) {
        const gy = y0 + 2 + R() * (pw - 4), amp = 0.6 + R() * 2.2, fr = 0.004 + R() * 0.01;
        x.strokeStyle = R() < 0.6 ? 'rgba(70,40,18,0.22)' : 'rgba(200,160,110,0.12)'; x.lineWidth = 0.6 + R() * 1.4;
        x.beginPath(); for (let t = 0; t <= L; t += 8) { const yy = gy + Math.sin((u + t) * fr + ph + k) * amp; if (yy < y0 + 1 || yy > y0 + pw - 1) continue; t === 0 ? x.moveTo(u + t, yy) : x.lineTo(u + t, yy); } x.stroke();
      }
      if (R() < 0.5) { const kx = u + R() * L, ky = y0 + pw * (0.3 + R() * 0.4); const g = x.createRadialGradient(kx, ky, 0, kx, ky, 6); g.addColorStop(0, 'rgba(50,25,10,0.8)'); g.addColorStop(1, 'rgba(50,25,10,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(kx, ky, 9, 5, 0, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(30,16,6,0.85)'; x.fillRect(u, y0, 2, pw); hx.fillStyle = '#303030'; hx.fillRect(u, y0, 2, pw);
      u += L;
    }
    x.fillStyle = 'rgba(25,14,6,0.9)'; x.fillRect(0, y0, N, 2); hx.fillStyle = '#202020'; hx.fillRect(0, y0, N, 2);
    // 釘の頭
    for (let k = 0; k < 4; k++) { x.fillStyle = 'rgba(30,25,20,0.8)'; x.fillRect(R() * N, y0 + 5, 2, 2); x.fillRect(R() * N, y0 + pw - 7, 2, 2); }
  }
  // ほこりと汚れのむら
  const n = colorize(noiseCanvas(N, seed + 1, [[4, 0.4], [16, 0.35], [64, 0.25]]), [[0, '#9a8a78'], [1, '#ffffff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.5; x.drawImage(n, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(hc, 2.5), roughness: 0.78 });
  return m;
}

let MAT = null;
function makeMats() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const glass = (color, op = 0.4) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0.1, transparent: true, opacity: op, clearcoat: 1 });
  MAT = {
    wall: paintedWall(811), ceil: paintedCeiling(812),
    floor: floorMaterial(813),
    dado: woodMaterial('#5e3e22', '#36220f', 814, 1, 1, 4, { roughness: 0.55, clearcoat: 0.25 }),
    trim: new THREE.MeshPhysicalMaterial({ color: 0x4a301a, roughness: 0.5, clearcoat: 0.3 }),
    mahogany: woodMaterial('#6e2e1a', '#34140a', 815, 1, 1, 3, { roughness: 0.4, clearcoat: 0.6 }),
    oak: woodMaterial('#8a6238', '#4e3418', 816, 1, 1, 4, { roughness: 0.5, clearcoat: 0.35 }),
    baize: baizeMaterial(817), zinc: zincMaterial(818), marble: marbleMaterial(819),
    iron: std({ color: 0x1c1b1a, roughness: 0.45, metalness: 0.6 }),
    brass: std({ color: 0xa8803a, roughness: 0.3, metalness: 0.85 }),
    bentwood: new THREE.MeshPhysicalMaterial({ color: 0x3a2214, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    cane: caneMaterial(),
    ivory: new THREE.MeshPhysicalMaterial({ color: 0xf2ead4, roughness: 0.15, clearcoat: 1 }),
    redBall: new THREE.MeshPhysicalMaterial({ color: 0xa8180e, roughness: 0.15, clearcoat: 1 }),
    cue: woodMaterial('#c8a068', '#8a6030', 820, 1, 1, 1, { roughness: 0.35, clearcoat: 0.5 }),
    chalk: std({ color: 0x3a5a8a, roughness: 0.9 }),
    glass: glass(0xe0ece4, 0.32),
    bottleG: new THREE.MeshPhysicalMaterial({ color: 0x1c3a18, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.92 }),
    bottleB: new THREE.MeshPhysicalMaterial({ color: 0x3a2410, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.9 }),
    bottleC: glass(0xd8e8d0, 0.45),
    absinthe: new THREE.MeshPhysicalMaterial({ color: 0x9ab860, roughness: 0.1, transparent: true, opacity: 0.8 }),
    wine: new THREE.MeshPhysicalMaterial({ color: 0x4a0c10, roughness: 0.1, transparent: true, opacity: 0.88 }),
    label: labelMaterial(821),
    china: std({ color: 0xf0ece2, roughness: 0.3 }),
    dial: dialMaterial(),
    curtain: fabricMaterial('#5a5a3a', 0.95),
    leaf: std({ color: 0x3a5a2a, roughness: 0.8, side: THREE.DoubleSide }),
    petalW: std({ color: 0xe8e0d0, roughness: 0.7 }), petalP: std({ color: 0xd88a8a, roughness: 0.7 }),
    vase: new THREE.MeshPhysicalMaterial({ color: 0x2a4a6a, roughness: 0.2, clearcoat: 1 }),
    paper: std({ color: 0xd8d0b8, roughness: 0.9 }),
    backroom: new THREE.MeshStandardMaterial({ color: 0x6a4a2a, emissive: 0xffb860, emissiveIntensity: 0.55, map: tex(colorize(noiseCanvas(128, 822, [[4, 0.5], [16, 0.5]]), [[0, '#a07850'], [1, '#d0a878']])), emissiveMap: tex(colorize(noiseCanvas(128, 822, [[4, 0.5], [16, 0.5]]), [[0, '#7a5838'], [1, '#c09868']])), roughness: 0.9 }),
    globe: new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 1.6, roughness: 0.4, transparent: true, opacity: 0.92 }),
    shade: new THREE.MeshStandardMaterial({ color: 0xe8e0cc, emissive: 0xffd8a0, emissiveIntensity: 0.18, roughness: 0.4, side: THREE.DoubleSide }),
    flame: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 5 }),
  };
  return MAT;
}

/* =========================================================
 * 人：関節を位置で決める体（腰掛け・突っ伏しも自然に）
 * ========================================================= */
/** 頭：頬骨・あご・目のくぼみ・眉の張り出し */
let _head = null;
function headGeo() {
  if (_head) return _head;
  const geo = new THREE.SphereGeometry(1, 40, 30);
  const p = geo.attributes.position, v = new THREE.Vector3();
  const bump = (v, cx, cy, cz, r, amt) => { const d = Math.hypot(v.x - cx, v.y - cy, v.z - cz); return d < r ? amt * (1 + Math.cos(Math.PI * d / r)) / 2 : 0; };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    if (y < -0.1) { const k = Math.min(1, (-y - 0.1) / 0.9); x *= 1 - 0.4 * k; z *= 1 - 0.12 * k * (z < 0 ? 1.6 : 0.3); }
    if (z > 0) { const f = bump(v, 0, -0.8, 0.55, 0.45, 0.07); z += f; y -= f * 0.3; }
    let n = 0;
    for (const s of [-1, 1]) { n -= bump(v, s * 0.36, 0.1, 0.92, 0.3, 0.09); n += bump(v, s * 0.6, -0.15, 0.75, 0.35, 0.05); }
    n += bump(v, 0, 0.3, 0.95, 0.55, 0.05);
    if (z < -0.3 && y > -0.2) n += 0.04; // 後頭部のふくらみ
    const len = Math.hypot(x, y, z) || 1;
    x += (x / len) * n; y += (y / len) * n; z += (z / len) * n;
    p.setXYZ(i, x * 0.86, y * 1.12, z * 0.98);
  }
  geo.computeVertexNormals();
  _head = geo;
  return geo;
}
/** 顔の肌の濃淡（頭の球の UV に描く）：目のまわりの影、頬の赤み、鼻の下とあごの影、男はひげの剃り跡 */
const _faceTex = {};
function faceTexture(man) {
  if (_faceTex[man]) return _faceTex[man];
  const W = 512, H = 256, [c, x] = cnv(W, H);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  const blob = (u, v, rx, ry, col, a) => { const g = x.createRadialGradient(u * W, v * H, 0, u * W, v * H, rx * W); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); x.save(); x.translate(u * W, v * H); x.scale(1, (ry * H) / (rx * W)); x.translate(-u * W, -v * H); x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore(); };
  for (const k of [-1, 1]) {
    blob(0.25 + k * 0.058, 0.45, 0.05, 0.045, 'rgba(120,70,60,A)', 0.55);   // 目のくぼみの影
    blob(0.25 + k * 0.1, 0.6, 0.06, 0.06, 'rgba(210,110,100,A)', 0.16);    // 頬の赤み
    blob(0.25 + k * 0.17, 0.5, 0.06, 0.12, 'rgba(150,100,80,A)', 0.25);     // こめかみと頬の横
  }
  blob(0.25, 0.6, 0.025, 0.02, 'rgba(120,70,60,A)', 0.35);                 // 鼻の下
  if (man) { // ひげの剃り跡（あご・口のまわり）
    x.save(); x.beginPath(); x.ellipse(0.25 * W, 0.7 * H, 0.15 * W, 0.12 * H, 0, 0, 7); x.clip();
    const R = rng(77); for (let k = 0; k < 2500; k++) { x.fillStyle = `rgba(70,50,45,${0.08 + R() * 0.1})`; x.fillRect(R() * W, R() * H, 1, 1); }
    x.restore();
    blob(0.25, 0.72, 0.13, 0.1, 'rgba(110,90,85,A)', 0.3);
  }
  blob(0.25, 0.8, 0.12, 0.06, 'rgba(110,70,60,A)', 0.3);                    // あごの下の影
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  _faceTex[man] = t;
  return t;
}
/** 二関節の曲げ：根元 a から先 t へ、長さ l1・l2、曲がる向き pole */
function ik(a, t, l1, l2, pole) {
  const d0 = new THREE.Vector3().subVectors(t, a); let d = d0.length();
  d = Math.min(d, (l1 + l2) * 0.995); const dir = d0.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  const j = a.clone().add(dir.clone().multiplyScalar(x)).add(p.multiplyScalar(h));
  return [j, a.clone().add(dir.multiplyScalar(d))];
}
/** 断面が楕円の旋盤形（胴）。phiHalf(y) を与えると前の一部だけの帯（チョッキ・シャツ・襟） */
function torsoLathe(pts, depth, phiHalf = null, out = 0, seg = 28) {
  const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r + out, y)), seg, phiHalf ? -1 : 0, phiHalf ? 2 : Math.PI * 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (phiHalf) { const r = Math.hypot(x, z), a = Math.atan2(x, z) * phiHalf(y); x = r * Math.sin(a); z = r * Math.cos(a); }
    p.setXYZ(i, x, y, z * depth);
  }
  geo.computeVertexNormals();
  return geo;
}
/** 手：手のひら・4本の指（少し曲げる）・親指。手首が原点、指は +y、手の甲は +z */
function handGeo(side, curl = 0.35) {
  const parts = [];
  const add = (g, x, y, z, rx = 0, ry = 0, rz = 0, s = null) => { g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), s ?? V(1, 1, 1))); parts.push(g.index ? g.toNonIndexed() : g); };
  add(new THREE.CapsuleGeometry(0.028, 0.035, 4, 10), 0, 0.045, 0, 0, 0, 0, V(1.3, 1, 0.5));
  for (let k = 0; k < 4; k++) {
    const fx = (k - 1.5) * 0.0165 * side, L = [0.04, 0.046, 0.044, 0.036][k];
    const f = new THREE.CapsuleGeometry(0.0078, L, 3, 6); f.translate(0, L / 2, 0);
    add(f, fx, 0.082 - Math.abs(k - 1.2) * 0.004, 0.0, -curl, 0, -(k - 1.5) * 0.05 * side);
  }
  const th = new THREE.CapsuleGeometry(0.0095, 0.035, 3, 6); th.translate(0, 0.02, 0);
  add(th, -0.03 * side, 0.03, -0.008, -0.3, 0, 0.75 * side);
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries(parts);
}

/**
 * 当時の男（または女）の体を、関節の位置で組み立てる。座標は「椅子の中心・床」が原点、顔は +z
 * s: { pelvis, lean1, lean2, yaw, roll, ankles:[L,R], feetYaw, elbows:[L,R], hands:[L,R], handUp:[L,R],
 *      head:{pitch,yaw,roll}, cloth:{coat,trousers,vest,shirt,tie,hat,hair,skin,shoe}, coatLen, hat:'cap'|'bowler', beard, moustache, woman }
 */
function figure(s) {
  const K = kit(), C = s.cloth;
  const skin = new THREE.MeshPhysicalMaterial({ color: C.skin ?? '#bf927a', roughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color('#e8a890'), sheenRoughness: 0.5 });
  const hair = new THREE.MeshStandardMaterial({ color: C.hair ?? '#2e2218', roughness: 0.75 });
  const shoe = new THREE.MeshPhysicalMaterial({ color: '#1e1814', roughness: 0.45, clearcoat: 0.4 });
  const coat = fabricMaterial(C.coat), trousers = fabricMaterial(C.trousers ?? '#26242a');
  const vest = fabricMaterial(C.vest ?? '#1e1c20'), shirt = fabricMaterial(C.shirt ?? '#e4ddcc', 0.85);
  const tieM = new THREE.MeshStandardMaterial({ color: C.tie ?? '#141214', roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0e0b0a', roughness: 0.4 });
  const white = new THREE.MeshPhysicalMaterial({ color: '#ddd4c8', roughness: 0.25, clearcoat: 0.8 });
  const lipM = new THREE.MeshStandardMaterial({ color: '#8e5a4e', roughness: 0.5 });
  const brass = MAT.brass;
  const W = s.woman;

  // ---- 胴：腰（下）と胸（上）の二つに分け、背を丸められる ----
  const yaw = s.yaw ?? 0, roll = s.roll ?? 0;
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.lean1 ?? 0, yaw, roll, 'YXZ'));
  const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.lean2 ?? 0, yaw, roll * 1.3, 'YXZ'));
  const P = s.pelvis;
  const waist = P.clone().add(V(0, 0.22, 0).applyQuaternion(q1));
  const M1 = new THREE.Matrix4().compose(P, q1, V(1, 1, 1)), M2 = new THREE.Matrix4().compose(waist, q2, V(1, 1, 1));
  const at1 = (x, y, z) => V(x, y, z).applyMatrix4(M1), at2 = (x, y, z) => V(x, y, z).applyMatrix4(M2);
  const fwd = V(Math.sin(yaw), 0, Math.cos(yaw));

  // 腰まわり（ズボンの尻）と上着の裾
  K.mat4(new THREE.SphereGeometry(1, 16, 12).scale(0.165, 0.1, 0.13), W ? coat : trousers, new THREE.Matrix4().compose(at1(0, -0.02, -0.005), q1, V(1, 1, 1)));
  const hem = s.coatLen ?? -0.06; // 上着の裾（腰からの高さ）
  const lowPts = [[0.12, hem - 0.01], [0.178 + Math.max(0, -hem - 0.06) * 0.25, hem], [0.172, 0.04], [0.162, 0.14], [0.158, 0.25]];
  const coatGroupMat = coat; if (W) coat.side = THREE.DoubleSide;
  if (!W) K.mat4(torsoLathe(lowPts, 0.7, null, 0, 28), coatGroupMat, M1);
  else K.mat4(torsoLathe([[0.14, -0.06], [0.155, 0.0], [0.13, 0.12], [0.12, 0.25]], 0.72), coatGroupMat, M1);
  // 胸
  const upPts = W
    ? [[0.12, -0.05], [0.13, 0.06], [0.155, 0.17], [0.16, 0.24], [0.13, 0.29], [0.06, 0.31], [0.0, 0.315]]
    : [[0.155, -0.05], [0.163, 0.06], [0.178, 0.17], [0.183, 0.24], [0.165, 0.29], [0.08, 0.325], [0.0, 0.33]];
  K.mat4(torsoLathe(upPts, W ? 0.7 : 0.64), coatGroupMat, M2);
  if (!W) {
    // 上着の前の合わせ：チョッキ（V字にのぞく）・シャツ・ネクタイ・折り返した襟
    const lin = (a, b, y0, y1) => (y) => { const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); return a + (b - a) * t; };
    const open = s.closed ? lin(0.05, 0.28, 0.16, 0.3) : lin(0.08, 0.5, 0.0, 0.29);
    const vestPts = [[0.165, -0.04], [0.172, 0.06], [0.18, 0.17], [0.183, 0.24], [0.165, 0.29], [0.1, 0.318]];
    K.mat4(torsoLathe(vestPts, 0.64, open, 0.003, 14), s.closed ? coat : vest, M2);
    const shirtOpen = lin(0.0, 0.42, 0.17, 0.3);
    K.mat4(torsoLathe([[0.18, 0.17], [0.183, 0.24], [0.165, 0.29], [0.1, 0.32]], 0.64, shirtOpen, 0.006, 10), shirt, M2);
    K.mat4(torsoLathe([[0.181, 0.19], [0.183, 0.24], [0.166, 0.29], [0.11, 0.315]], 0.64, () => 0.07, 0.009, 4), tieM, M2);
    { // 襟の折り返し：前の開きの両脇の帯だけを残す
      const lap = (y) => open(y) + 0.13;
      const g = torsoLathe([[0.172, 0.08], [0.18, 0.17], [0.184, 0.24], [0.168, 0.29], [0.11, 0.322]], 0.64, lap, 0.007, 12).toNonIndexed();
      const pp = g.attributes.position, keep = [];
      for (let i = 0; i < pp.count; i += 3) {
        let ok = true;
        for (let j = 0; j < 3; j++) { const a = Math.atan2(pp.getX(i + j), pp.getZ(i + j) / 0.64); if (Math.abs(a) < open(pp.getY(i + j)) * 0.98) ok = false; }
        if (ok) for (let j = 0; j < 3; j++) keep.push(pp.getX(i + j), pp.getY(i + j), pp.getZ(i + j));
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); lg.computeVertexNormals();
      lg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(keep.length / 3 * 2), 2));
      K.mat4(lg, coat, M2);
    }
    // チョッキのボタンと時計の鎖
    if (!s.closed) { for (let k = 0; k < 4; k++) { const y = 0.03 + k * 0.045; K.mat4(new THREE.SphereGeometry(0.006, 6, 4), brass, new THREE.Matrix4().makeTranslation(at2(0, y, 0.64 * 0.17 + 0.008))); } }
    else { for (let k = 0; k < 3; k++) { const y = 0.02 + k * 0.07; K.mat4(new THREE.SphereGeometry(0.008, 6, 4), white, new THREE.Matrix4().makeTranslation(at2(0, y, 0.64 * 0.175 + 0.007))); } }
    if (s.chain) K.mat4(new THREE.TorusGeometry(0.05, 0.0025, 4, 12, Math.PI), brass, new THREE.Matrix4().compose(at2(0.04, 0.09, 0.64 * 0.17 + 0.004), q2.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI + 0.2))), V(1, 1, 1)));
  } else {
    // 女：白い肩掛け（フィシュ）を胸の前で交差させる
    K.mat4(torsoLathe([[0.135, 0.12], [0.158, 0.17], [0.163, 0.24], [0.135, 0.29], [0.065, 0.312]], 0.7, null, 0.008), fabricMaterial(C.shawl ?? '#d8d0bc', 0.9), M2);
  }
  // 首
  const neckBase = at2(0, 0.3, 0.0);
  const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.head?.pitch ?? 0, (s.head?.yaw ?? 0) + yaw, s.head?.roll ?? 0, 'YXZ'));
  const neckTop = neckBase.clone().add(V(0, W ? 0.035 : 0.055, 0.012).applyQuaternion(new THREE.Quaternion().slerpQuaternions(q2, hq, 0.5)));
  K.rod(skin, 0.05, neckBase, neckTop, 12, 0.047);
  if (!W) K.rod(shirt, 0.058, neckBase.clone().add(V(0, 0.005, 0)), neckBase.clone().lerp(neckTop, 0.55), 14, 0.054); // 立ち襟
  // ---- 頭 ----
  const hs = W ? 0.9 : 1;
  const HM = new THREE.Matrix4().compose(neckTop.clone().add(V(0, 0.09 * hs, 0.012).applyQuaternion(hq)), hq, V(hs, hs, hs));
  const h = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sc = null) => { geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc ?? V(1, 1, 1))); K.mat4(geo, mat, HM); };
  const S = 0.095;
  const face = skin.clone(); face.map = faceTexture(!W);
  h(headGeo().clone(), face, 0, 0, 0, 0, 0, 0, V(S, S, S));
  h(new THREE.SphereGeometry(1, 12, 10), skin, 0, -0.004, 0.084, -0.35, 0, 0, V(0.0105, 0.026, 0.013)); // 鼻筋
  h(new THREE.SphereGeometry(0.0115, 12, 8), skin, 0, -0.021, 0.097, 0, 0, 0, V(1.15, 0.85, 1)); for (const k of [-1, 1]) h(new THREE.SphereGeometry(0.0075, 8, 6), skin, k * 0.011, -0.025, 0.09); // 鼻先と小鼻
  for (const k of [-1, 1]) {
    h(new THREE.SphereGeometry(0.011, 12, 8), white, k * 0.029, 0.012, 0.072, 0, 0, 0, V(1, 0.8, 0.7));
    h(new THREE.CircleGeometry(0.0058, 12), dark, k * 0.029, 0.012, 0.0795 + 0.0003); h(new THREE.SphereGeometry(0.0108, 10, 4, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), skin, k * 0.029, 0.011, 0.072, 0, 0, 0, V(1.05, 0.8, 0.78)); // 下まぶた
    h(new THREE.SphereGeometry(0.0112, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.4), skin, k * 0.029, 0.013, 0.072, 0.2 + (s.sleepy ? 0.55 : 0), 0, 0, V(1.05, 0.85, 0.78)); // まぶた
    h(new THREE.CapsuleGeometry(0.0026, 0.024, 3, 6), hair, k * 0.03, 0.031, 0.08, 0, 0, Math.PI / 2 + k * 0.15); // 眉
    h(new THREE.SphereGeometry(0.021, 10, 8), skin, k * 0.083, -0.002, -0.01, 0, 0, 0, V(0.45, 1, 0.72)); // 耳
  }
  h(new THREE.CapsuleGeometry(0.0032, 0.02, 3, 6), lipM, 0, -0.047, 0.082, 0, 0, Math.PI / 2);
  h(new THREE.CapsuleGeometry(0.0038, 0.016, 3, 6), lipM, 0, -0.054, 0.08, 0, 0, Math.PI / 2);
  // 髪：頭の上と後ろ、もみあげ
  // 頭頂（前は額の生え際まで）と、後頭部からうなじ
  h(new THREE.SphereGeometry(0.1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), hair, 0, 0.012, -0.008, -0.38, 0, 0, V(0.9, 1.1, 1.0));
  h(new THREE.SphereGeometry(0.1, 16, 10, Math.PI, Math.PI, Math.PI * 0.25, Math.PI * 0.45), hair, 0, 0.005, -0.006, 0, 0, 0, V(0.89, 1.08, 0.98));
  if (!W) { for (const k of [-1, 1]) h(new THREE.BoxGeometry(0.008, 0.04, 0.018), hair, k * 0.077, 0.005, 0.02); } // もみあげ
  else h(new THREE.SphereGeometry(0.042, 12, 10), hair, 0, 0.035, -0.1, 0, 0, 0, V(1.1, 0.95, 0.9)); // まとめ髪（シニヨン）
  if (s.moustache) for (const k of [-1, 1]) h(new THREE.CapsuleGeometry(0.0055, 0.024, 4, 8), hair, k * 0.014, -0.036, 0.087, 0, -k * 0.35, Math.PI / 2 + k * 0.32);
  if (s.beard) { h(new THREE.SphereGeometry(0.086, 18, 8, 0, Math.PI, Math.PI * 0.63, Math.PI * 0.3), hair, 0, -0.008, 0.006, 0, 0, 0, V(0.9, 1.1, 1.06)); } // あごひげ（口から下、あごの線にそって）
  // 帽子
  if (s.hat === 'cap') { // 布の鳥打帽（ハンチング）
    const hm = fabricMaterial(C.hat ?? '#2a2622');
    h(new THREE.SphereGeometry(0.108, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), hm, 0, 0.035, 0.012, 0.12, 0, 0, V(1.0, 0.85, 1.15));
    h(new THREE.CylinderGeometry(0.098, 0.097, 0.03, 20, 1, true), hm, 0, 0.045, 0.0, 0.12, 0, 0, V(0.92, 1, 1.08));
    h(new THREE.CylinderGeometry(0.075, 0.075, 0.006, 16, 1, false, -Math.PI / 2, Math.PI), hm, 0, 0.042, 0.075, 0.28, 0, 0, V(1, 1, 0.8));
  } else if (s.hat === 'bowler') { // 山高帽（メロン帽）
    const hm = new THREE.MeshPhysicalMaterial({ color: C.hat ?? '#141214', roughness: 0.55, sheen: 0.6, sheenColor: new THREE.Color('#3a3a3a') });
    h(new THREE.SphereGeometry(0.092, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hm, 0, 0.055, -0.005, 0.0, 0, 0, V(0.96, 1.15, 1.05));
    h(new THREE.CylinderGeometry(0.094, 0.096, 0.035, 20, 1, true), hm, 0, 0.045, -0.005, 0, 0, 0, V(0.96, 1, 1.05));
    h(new THREE.CylinderGeometry(0.135, 0.135, 0.006, 24), hm, 0, 0.03, -0.005, 0, 0, 0, V(0.92, 1, 1.08));
    h(new THREE.TorusGeometry(0.133, 0.008, 6, 24), hm, 0, 0.034, -0.005, Math.PI / 2, 0, 0, V(0.92, 1.08, 1));
    h(new THREE.CylinderGeometry(0.0955, 0.0965, 0.014, 20, 1, true), dark, 0, 0.038, -0.005, 0, 0, 0, V(0.97, 1, 1.06));
  } else if (s.hat === 'coif') { // アルルの女の小さな頭飾り（黒いリボンと白いレース）
    h(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 16), new THREE.MeshStandardMaterial({ color: '#141214', roughness: 0.5 }), 0, 0.055, -0.08, -0.9);
    h(new THREE.CylinderGeometry(0.06, 0.07, 0.012, 16), shirt, 0, 0.042, -0.07, -0.9);
  }

  // ---- 腕：肩→肘→手首（長さは保ったまま、肘・手の目標へ向ける） ----
  const ARM = W ? [0.27, 0.24] : [0.29, 0.26];
  for (const [i, k] of [[0, -1], [1, 1]]) {
    const sh = at2(k * (W ? 0.15 : 0.168), 0.245, -0.01);
    K.mat4(new THREE.SphereGeometry(W ? 0.048 : 0.056, 12, 10), coatGroupMat, new THREE.Matrix4().makeTranslation(sh));
    let el, wr;
    const hand = s.toHead?.[i] ? s.toHead[i].clone().applyMatrix4(HM) : s.hands[i];
    if (s.elbows?.[i]) { el = sh.clone().add(s.elbows[i].clone().sub(sh).normalize().multiplyScalar(ARM[0])); wr = el.clone().add(hand.clone().sub(el).normalize().multiplyScalar(ARM[1])); }
    else [el, wr] = ik(sh, hand, ARM[0], ARM[1], s.elbowPole?.[i] ?? V(k * 0.4, -0.2, -1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))));
    const sleeve = W ? coatGroupMat : coat;
    K.rod(sleeve, W ? 0.044 : 0.054, sh, el, 12, W ? 0.038 : 0.047);
    K.mat4(new THREE.SphereGeometry(W ? 0.038 : 0.047, 10, 8), sleeve, new THREE.Matrix4().makeTranslation(el));
    const fd = wr.clone().sub(el).normalize();
    K.rod(sleeve, W ? 0.038 : 0.047, el, wr.clone().sub(fd.clone().multiplyScalar(0.01)), 12, W ? 0.032 : 0.042);
    if (!W) K.rod(shirt, 0.036, wr.clone().sub(fd.clone().multiplyScalar(0.012)), wr.clone().add(fd.clone().multiplyScalar(0.01)), 10, 0.034); // カフス
    K.rod(skin, 0.026, wr.clone().sub(fd.clone().multiplyScalar(0.01)), wr.clone().add(fd.clone().multiplyScalar(0.02)), 8, 0.025);
    // 手：手の甲の向き（up）を与える
    const yAx = fd.clone().add(V(0, s.handTilt?.[i] ?? 0, 0)).normalize();
    const up = (s.handUp?.[i] ?? V(0, 1, 0)).clone();
    const zAx = up.sub(yAx.clone().multiplyScalar(up.dot(yAx))).normalize(), xAx = new THREE.Vector3().crossVectors(yAx, zAx);
    const HMt = new THREE.Matrix4().makeBasis(xAx, yAx, zAx).setPosition(wr.clone().add(fd.clone().multiplyScalar(0.012)));
    HMt.scale(V(0.9, 0.9, 0.9));
    K.mat4(handGeo(-k * (s.handFlip?.[i] ?? 1), s.curl?.[i] ?? 0.35), skin, HMt);
  }

  // ---- 脚：股関節→膝→足首、靴 ----
  const knees = [];
  for (const [i, k] of [[0, -1], [1, 1]]) {
    const hip = at1(k * 0.092, -0.035, 0.01);
    const pole = s.kneePole ?? fwd.clone().add(V(0, 0.15, 0));
    const [kn, an] = ik(hip, s.ankles[i], 0.44, 0.43, pole); knees.push(kn);
    if (!W) {
      K.rod(trousers, 0.082, hip, kn, 14, 0.058);
      K.mat4(new THREE.SphereGeometry(0.058, 12, 10), trousers, new THREE.Matrix4().makeTranslation(kn));
      K.rod(trousers, 0.056, kn, an.clone().add(V(0, -0.03, 0)), 12, 0.05);
    }
    const fy = (s.feetYaw?.[i] ?? 0) + yaw + k * 0.12;
    const fq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, fy, 0));
    const fdir = V(0, 0, 1).applyQuaternion(fq);
    const sc = an.clone().add(fdir.clone().multiplyScalar(0.065)); sc.y = 0.04;
    K.mat4(new THREE.CapsuleGeometry(0.04, 0.17, 4, 10).rotateX(Math.PI / 2).scale(0.95, 0.85, 1), shoe, new THREE.Matrix4().compose(sc, fq, V(1, 1, 1)));
    K.mat4(new THREE.CylinderGeometry(0.042, 0.045, 0.06, 10), shoe, new THREE.Matrix4().makeTranslation(V(an.x, 0.07, an.z)));
  }
  // 女の長いスカート：膝から床へ垂れる
  if (W) {
    // 膝の上の布（腿をおおう）と、膝から床まで襞をつけて垂れる裾
    const kn = knees[0].clone().add(knees[1]).multiplyScalar(0.5), ky = kn.y;
    const yq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const lapLen = Math.hypot(kn.x - P.x, kn.z - P.z) + 0.2;
    const lap = new THREE.SphereGeometry(1, 20, 12); lap.scale(0.21, 0.1, lapLen / 2);
    K.mat4(lap, coatGroupMat, new THREE.Matrix4().compose(V((P.x + kn.x) / 2, ky - 0.01, (P.z + kn.z) / 2), yq, V(1, 1, 1)));
    const H = ky + 0.02;
    const sk = new THREE.CylinderGeometry(0.2, 0.31, H, 24, 6, true);
    const p = sk.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), t = 0.5 - y / H, f = 1 + Math.sin(a * 11) * 0.06 * t; p.setX(i, x * f); p.setZ(i, z * f * (z < 0 ? 0.35 : 0.6)); }
    sk.computeVertexNormals();
    K.mat4(sk, coatGroupMat, new THREE.Matrix4().compose(V(kn.x, H / 2, kn.z - 0.06).add(V(0, 0, 0)), yq, V(1, 1, 1)));
  }
  return K.build();
}

/* ---------- 姿勢 ---------- */
/** 椅子に腰掛ける（腰は座面に、腿は水平、足は床に） */
function seatedBase(o = {}) {
  return {
    pelvis: V(0, 0.585, -0.04), lean1: 0.08, lean2: 0.25,
    ankles: [V(-0.13, 0.1, 0.42), V(0.13, 0.1, 0.4)], kneePole: V(0, 1, 0.5),
    ...o,
  };
}

/** 白い上着の主人：ビリヤード台の向こうに立って、こちらを見る */
function proprietor() {
  return figure({
    pelvis: V(0, 0.95, 0), lean1: 0.0, lean2: -0.03,
    ankles: [V(-0.12, 0.1, 0.0), V(0.12, 0.1, 0.03)], kneePole: V(0, 0, 1), feetYaw: [-0.15, 0.2],
    hands: [V(-0.24, 0.86, 0.06), V(0.23, 0.87, 0.05)], handUp: [V(-1, 0, 0), V(1, 0, 0)], elbowPole: [V(-0.3, 0, -1), V(0.3, 0, -1)], curl: [0.7, 0.7],
    head: { pitch: 0.05, yaw: 0, roll: 0 }, coatLen: -0.3, closed: true,
    cloth: { coat: '#e4dfd2', trousers: '#2a2824', shirt: '#ece6d8', tie: '#1a1418', hair: '#1e1610', skin: '#c4987e' },
    moustache: true, beard: false,
  });
}
/** 卓に肘をつき、背を丸めて飲む男（青い作業着、鳥打帽） */
function drinkerBlue() {
  return figure(seatedBase({
    lean1: 0.12, lean2: 0.55,
    // 片方の肘をついて頬づえ、もう片方の手はアブサンのグラスのそば
    elbows: [V(-0.17, 0.8, 0.36), V(0.24, 0.79, 0.34)], hands: [null, V(0.07, 0.79, 0.5)], toHead: [V(-0.045, -0.085, 0.045), null],
    handUp: [V(-1, 0, -0.6), V(0.3, 1, 0)], handTilt: [0, -0.4], curl: [0.8, 0.6],
    head: { pitch: 0.45, yaw: 0.1, roll: 0.22 }, sleepy: true,
    cloth: { coat: '#2c4470', trousers: '#2e2e32', vest: '#2a2622', shirt: '#d8d0bc', tie: '#5a2a1a', hair: '#3a2a1c', hat: '#2c2824', skin: '#c08a6a' },
    hat: 'cap', moustache: true, beard: true,
  }));
}
/** 卓に突っ伏して眠る男（茶の上着）：組んだ腕に額をのせる */
function sleeper() {
  return figure(seatedBase({
    pelvis: V(0, 0.585, -0.0), lean1: 0.35, lean2: 1.2,
    // 腕を卓の上で組み、その上に額をのせる
    elbows: [V(-0.37, 0.81, 0.53), V(0.37, 0.81, 0.53)], hands: [V(0.1, 0.82, 0.5), V(-0.1, 0.835, 0.47)],
    handUp: [V(0, 1, 0), V(0, 1, 0)], curl: [0.6, 0.6],
    head: { pitch: 1.45, yaw: 0, roll: 0.25 }, sleepy: true,
    cloth: { coat: '#4a3626', trousers: '#2a2622', vest: '#3a2e22', shirt: '#cfc6b0', tie: '#1a1410', hair: '#4a3a2a', skin: '#c49070' },
    moustache: true,
  }));
}
/** 隅の二人連れ：山高帽の男と、肩掛けの女 */
function coupleMan() {
  return figure(seatedBase({
    lean1: 0.05, lean2: 0.3, yaw: 0.25,
    elbows: [V(-0.12, 0.79, 0.36), V(0.28, 0.8, 0.3)], hands: [V(-0.02, 0.79, 0.55), V(0.2, 0.8, 0.52)],
    head: { pitch: 0.3, yaw: 0.3, roll: 0.05 },
    cloth: { coat: '#1e1e24', trousers: '#2a2a2e', vest: '#3a3430', shirt: '#e0d8c8', hair: '#2a1e14', hat: '#121012', skin: '#c89474' },
    hat: 'bowler', moustache: true, beard: true, chain: true,
  }));
}
function coupleWoman() {
  return figure(seatedBase({
    pelvis: V(0, 0.575, -0.05), lean1: 0.0, lean2: 0.12, yaw: -0.3, woman: true,
    ankles: [V(-0.1, 0.1, 0.36), V(0.1, 0.1, 0.38)],
    hands: [V(0.0, 0.62, 0.26), V(0.04, 0.63, 0.22)], handUp: [V(0, 1, 0), V(0, 1, 0)], elbowPole: [V(-1, -0.5, 0), V(1, -0.5, 0)],
    head: { pitch: 0.25, yaw: -0.35, roll: -0.05 },
    cloth: { coat: '#2a1e22', trousers: '#2a1e22', shawl: '#d8cfba', hair: '#1e140e', skin: '#d0a084' },
    hat: 'coif',
  }));
}

/** 新聞を読む年寄り（灰色の上着、白いあごひげ、山高帽） */
function reader() {
  return figure(seatedBase({
    lean1: 0.1, lean2: 0.42,
    elbows: [V(-0.24, 0.8, 0.36), V(0.24, 0.8, 0.36)], hands: [V(-0.1, 0.8, 0.56), V(0.1, 0.8, 0.56)],
    handUp: [V(0, 1, 0), V(0, 1, 0)], curl: [0.3, 0.3],
    head: { pitch: 0.65, yaw: 0.05, roll: 0 }, sleepy: true,
    cloth: { coat: '#4a4a48', trousers: '#2e2c2a', vest: '#2a2826', shirt: '#dcd4c2', hair: '#bdb6aa', hat: '#18161a', skin: '#c4987e' },
    hat: 'bowler', moustache: true, beard: true,
  }));
}

/* ---------- 家具・物 ---------- */
/** 曲げ木の椅子（トーネットの14番）：籐の座、背の輪、脚の輪 */
function bentwoodChair(K) {
  const bw = MAT.bentwood, cane = MAT.cane;
  K.cyl(cane, 0.2, 0.2, 0.018, 20, 0, 0.465, 0);
  K.geo(new THREE.TorusGeometry(0.2, 0.017, 6, 24), bw, 0, 0.46, 0, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) {
    K.cyl(bw, 0.017, 0.014, 0.47, 6, s * 0.15, 0.23, 0.13, -0.09, 0, -s * 0.06);
    K.cyl(bw, 0.017, 0.014, 0.47, 6, s * 0.135, 0.23, -0.15, 0.12, 0, -s * 0.05);
    K.cyl(bw, 0.015, 0.015, 0.44, 6, s * 0.135, 0.68, -0.2, -0.12, 0, 0);
  }
  K.geo(new THREE.TorusGeometry(0.135, 0.015, 6, 20, Math.PI), bw, 0, 0.88, -0.226, -0.12, 0, 0);
  K.geo(new THREE.TorusGeometry(0.085, 0.011, 6, 18), bw, 0, 0.67, -0.205, -0.12, 0, 0);
  K.geo(new THREE.TorusGeometry(0.17, 0.011, 6, 24), bw, 0, 0.2, 0, Math.PI / 2, 0, 0);
}
function chairsAt(list) {
  const K = kit();
  for (const [x, z, ry] of list) { K.frame(x, 0, z, ry); bentwoodChair(K); }
  return K.build();
}
/** 卓の上の物：グラス（アブサン・ワイン）、瓶、水差し、受け皿 */
function tableware(K, R, items, cx = 0, cz = 0) {
  const y = 0.765;
  for (const it of items) {
    const [kind, x, z] = it, px = cx + x, pz = cz + z;
    if (kind === 'absinthe' || kind === 'wine') {
      K.lathe(MAT.glass, [[0, 0], [0.03, 0], [0.03, 0.006], [0.008, 0.012], [0.006, 0.05], [0.02, 0.06], [0.034, 0.12], [0.032, 0.122]], 14, px, y, pz);
      K.lathe(kind === 'absinthe' ? MAT.absinthe : MAT.wine, [[0, 0.055], [0.018, 0.058], [0.028, 0.09], [0, 0.09]], 12, px, y, pz);
    } else if (kind === 'tumbler') {
      K.cyl(MAT.glass, 0.032, 0.026, 0.1, 12, px, y + 0.05, pz); K.cyl(MAT.wine, 0.028, 0.025, 0.05, 12, px, y + 0.028, pz);
    } else if (kind === 'bottle') {
      K.lathe(R() < 0.5 ? MAT.bottleG : MAT.bottleB, [[0, 0], [0.036, 0], [0.038, 0.01], [0.038, 0.2], [0.03, 0.235], [0.013, 0.26], [0.012, 0.3], [0.015, 0.305], [0, 0.31]], 14, px, y, pz);
      K.cyl(MAT.label, 0.0385, 0.0385, 0.07, 14, px, y + 0.1, pz);
    } else if (kind === 'carafe') {
      K.lathe(MAT.glass, [[0, 0], [0.05, 0], [0.06, 0.05], [0.045, 0.13], [0.02, 0.18], [0.022, 0.22], [0, 0.22]], 14, px, y, pz);
      K.lathe(MAT.bottleC, [[0, 0.002], [0.048, 0.004], [0.056, 0.05], [0.04, 0.1], [0, 0.1]], 12, px, y, pz);
    } else if (kind === 'saucer') {
      K.cyl(MAT.china, 0.06, 0.045, 0.012, 16, px, y + 0.006, pz);
    } else if (kind === 'paper') {
      K.box(MAT.paper, 0.22, 0.004, 0.3, px, y + 0.002, pz, 0, R() * 0.6 - 0.3, 0);
    }
  }
}
/** 大理石の天板の小卓（壁ぎわに並ぶ）：鋳鉄の二本の脚と横木 */
function cafeTable(seed, items) {
  const R = rng(seed), K = kit();
  const L = 0.9, D = 0.56;
  K.box(MAT.marble, L, 0.028, D, 0, 0.751, 0);
  K.box(MAT.oak, L - 0.08, 0.06, D - 0.08, 0, 0.707, 0);
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - 0.12);
    K.lathe(MAT.iron, [[0.03, 0.06], [0.02, 0.1], [0.016, 0.35], [0.024, 0.38], [0.016, 0.42], [0.018, 0.66], [0.035, 0.677]], 10, x, 0, 0);
    K.box(MAT.iron, 0.03, 0.03, D - 0.1, x, 0.665, 0);
    K.geo(new THREE.TorusGeometry(0.16, 0.014, 6, 14, Math.PI), MAT.iron, x, 0.0, 0, 0, Math.PI / 2, 0);
    for (const z of [-1, 1]) K.sph(MAT.iron, 0.025, x, 0.012, z * 0.17, 1, 0.5, 1, 8);
  }
  K.cyl(MAT.iron, 0.012, 0.012, L - 0.24, 6, 0, 0.12, 0, 0, 0, Math.PI / 2);
  tableware(K, R, items);
  return K.build();
}
/** キャロム（穴のない仏式）ビリヤード台：マホガニーの枠、緑のラシャ、象牙の玉3つ、ろくろ挽きの6本脚 */
function makeBilliard() {
  const K = kit(), L = 2.5, W = 1.35, top = 0.8;
  const mh = MAT.mahogany, brass = MAT.brass;
  K.box(MAT.baize, W - 0.04, 0.04, L - 0.04, 0, top - 0.02, 0);
  // クッション（ラシャ張り）と枠
  for (const s of [-1, 1]) {
    K.box(MAT.baize, 0.05, 0.04, L - 0.04, s * (W / 2 - 0.035), top + 0.02, 0, 0, 0, s * 0.35);
    K.box(MAT.baize, W - 0.04, 0.04, 0.05, 0, top + 0.02, s * (L / 2 - 0.035), -s * 0.35, 0, 0);
    K.box(mh, 0.13, 0.08, L + 0.24, s * (W / 2 + 0.05), top + 0.0, 0);
    K.box(mh, W + 0.02, 0.08, 0.13, 0, top + 0.0, s * (L / 2 + 0.05));
    // 目印の真珠貝（ダイヤモンド）
    for (let k = 1; k < 8; k++) K.sph(MAT.ivory, 0.009, s * (W / 2 + 0.05), top + 0.042, -L / 2 + (L * k) / 8, 1, 0.3, 1, 6);
    for (let k = 1; k < 4; k++) K.sph(MAT.ivory, 0.009, -W / 2 + (W * k) / 4, top + 0.042, s * (L / 2 + 0.05), 1, 0.3, 1, 6);
  }
  // 胴（エプロン）と縁の刳形
  K.box(mh, W + 0.12, 0.2, L + 0.12, 0, top - 0.16, 0);
  for (const s of [-1, 1]) { K.box(mh, 0.03, 0.03, L + 0.16, s * (W / 2 + 0.075), top - 0.27, 0); K.box(mh, W + 0.16, 0.03, 0.03, 0, top - 0.27, s * (L / 2 + 0.075)); }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) K.box(MAT.oak, 0.01, 0.1, 0.62, s * (W / 2 + 0.06), top - 0.16, -0.82 + k * 0.82); // 胴の羽目板
  // ろくろ挽きの脚
  const prof = [[0.06, 0], [0.05, 0.03], [0.04, 0.06], [0.05, 0.12], [0.075, 0.2], [0.06, 0.3], [0.045, 0.36], [0.06, 0.42], [0.065, 0.48], [0.055, 0.52], [0.07, 0.535]];
  for (const sx of [-1, 1]) for (const z of [-L / 2 + 0.12, 0, L / 2 - 0.12]) { K.lathe(mh, prof, 14, sx * (W / 2 - 0.06), 0, z); K.cyl(brass, 0.04, 0.045, 0.02, 12, sx * (W / 2 - 0.06), 0.01, z); }
  // 玉（白2・赤1）
  for (const [m, x, z] of [[MAT.ivory, 0.22, 0.5], [MAT.ivory, -0.3, -0.45], [MAT.redBall, 0.05, -0.15]]) K.sph(m, 0.031, x, top + 0.031, z, 1, 1, 1, 16);
  // キュー（台の上に一本、縁に一本）とチョーク
  const cue = (a, b) => { K.rod(MAT.cue, 0.014, a, b, 10, 0.006); K.rod(MAT.iron, 0.016, a, a.clone().lerp(b, 0.25), 10, 0.0145); };
  cue(V(-0.45, top + 0.03, 1.05), V(0.3, top + 0.055, -0.15));
  cue(V(0.72, top + 0.05, -1.25), V(0.7, top + 0.05, 0.15));
  K.box(MAT.chalk, 0.022, 0.022, 0.022, -W / 2 - 0.04, top + 0.051, 1.1);
  return K.build();
}
/** 亜鉛張りのカウンター（バー）：板張りの胴、瓶・グラス・花瓶 */
function makeCounter() {
  const K = kit(), R = rng(905);
  const L = 1.6, D = 0.55, H = 1.02;
  K.box(MAT.oak, L, H - 0.1, D, 0, (H - 0.1) / 2 + 0.06, 0);
  K.box(MAT.trim, L + 0.02, 0.08, D + 0.02, 0, 0.04, 0);
  // 胴の羽目板
  for (let k = 0; k < 4; k++) { const x = -L / 2 + 0.2 + k * 0.4; K.box(MAT.mahogany, 0.32, 0.6, 0.012, x, 0.52, D / 2 + 0.006); K.box(MAT.trim, 0.36, 0.025, 0.02, x, 0.84, D / 2 + 0.01); K.box(MAT.trim, 0.36, 0.025, 0.02, x, 0.2, D / 2 + 0.01); }
  // 亜鉛の天板（縁を丸めて垂らす）
  K.box(MAT.zinc, L + 0.08, 0.03, D + 0.1, 0, H, 0.02);
  K.cyl(MAT.zinc, 0.025, 0.025, L + 0.08, 12, 0, H - 0.005, D / 2 + 0.07, 0, 0, Math.PI / 2);
  K.cyl(MAT.brass, 0.012, 0.012, L, 8, 0, 0.18, D / 2 + 0.12, 0, 0, Math.PI / 2); // 足かけの真鍮棒
  for (const s of [-1, 1]) K.box(MAT.brass, 0.015, 0.012, 0.12, s * (L / 2 - 0.1), 0.18, D / 2 + 0.06);
  // 瓶とグラス
  const tw = [];
  for (let k = 0; k < 7; k++) tw.push(['bottle', -0.7 + k * 0.1 + (R() - 0.5) * 0.02, -0.15 + (k % 2) * 0.07]);
  tw.push(['absinthe', -0.05, 0.12], ['wine', 0.08, 0.16], ['tumbler', -0.18, 0.1], ['carafe', 0.55, -0.1], ['saucer', 0.3, 0.15]);
  const KB = kit(); tableware(KB, R, tw); const bottles = KB.build(); bottles.position.y = H + 0.015 - 0.765;
  // 花瓶と花（白と淡紅の花、葉）
  K.lathe(MAT.vase, [[0, 0], [0.05, 0], [0.07, 0.06], [0.06, 0.14], [0.035, 0.2], [0.045, 0.24], [0, 0.24]], 16, 0.28, H + 0.015, -0.08);
  for (let k = 0; k < 16; k++) {
    const a = R() * 6.28, r = 0.04 + R() * 0.14, y = H + 0.3 + R() * 0.2, px = 0.28 + Math.cos(a) * r, pz = -0.08 + Math.sin(a) * r * 0.8;
    K.rod(MAT.leaf, 0.004, V(0.28, H + 0.22, -0.08), V(px, y, pz), 4);
    K.sph(R() < 0.5 ? MAT.petalW : MAT.petalP, 0.032 + R() * 0.02, px, y, pz, 1, 0.7, 1, 8);
  }
  for (let k = 0; k < 10; k++) { const a = R() * 6.28; K.geo(new THREE.PlaneGeometry(0.05, 0.1), MAT.leaf, 0.28 + Math.cos(a) * 0.12, H + 0.28 + R() * 0.12, -0.08 + Math.sin(a) * 0.1, R(), a, R()); }
  const g = K.build(); g.add(bottles);
  return g;
}
/** 天井から吊るすガス灯：真鍮の管、乳白の笠、すりガラスの火屋、炎 */
function makeLamp() {
  const g = new THREE.Group(), K = kit();
  const drop = ROOM.h - 2.75;
  K.cyl(MAT.brass, 0.008, 0.008, drop - 0.1, 8, 0, drop / 2 + 0.05, 0);
  K.cyl(MAT.brass, 0.05, 0.035, 0.03, 12, 0, drop - 0.015, 0);       // 天井の座金
  K.lathe(MAT.brass, [[0.012, 0.0], [0.03, 0.02], [0.022, 0.06], [0.014, 0.1]], 12, 0, 0.0, 0); // 栓と飾り
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; K.rod(MAT.brass, 0.005, V(0, 0.02, 0), V(Math.cos(a) * 0.12, -0.02, Math.sin(a) * 0.12), 5); }
  K.geo(new THREE.TorusGeometry(0.12, 0.006, 6, 24), MAT.brass, 0, -0.02, 0, Math.PI / 2, 0, 0);
  // 乳白ガラスの平たい笠（反射傘）
  K.geo(new THREE.LatheGeometry([[0.035, 0.0], [0.12, -0.03], [0.24, -0.08], [0.245, -0.09]].map(([r, y]) => new THREE.Vector2(r, y)), 28), MAT.shade, 0, -0.01, 0);
  const body = K.build(false);
  g.add(body);
  // すりガラスの火屋（チューリップ形）と中の炎
  const globe = new THREE.Mesh(new THREE.LatheGeometry([[0.03, 0.0], [0.07, -0.03], [0.085, -0.1], [0.07, -0.17], [0.03, -0.19], [0.0, -0.19]].map(([r, y]) => new THREE.Vector2(r, y)), 20), MAT.globe);
  globe.position.y = -0.06; g.add(globe);
  const fl = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), MAT.flame); fl.scale.set(1, 1.6, 1); fl.position.y = -0.14; g.add(fl);
  const h1 = glowSprite(0xffd8a0, 0.7, 0.75); h1.position.y = -0.14; g.add(h1);
  const h2 = glowSprite(0xffb060, 2.2, 0.16); h2.position.y = -0.14; g.add(h2);
  // 光のにじみは掴む的にしない（後ろのカウンターや人を掴めなくなるので）。掴むのは灯そのもの
  h1.raycast = h2.raycast = () => {};
  const l = new THREE.PointLight(0xffc27a, 5.5, 0, 1.6); l.position.y = -0.2; g.add(l);
  return g;
}
/** 壁掛け時計：木の枠（八角）、琺瑯の文字盤、針 */
function wallClock() {
  const K = kit();
  // 八角の枠：円柱を自分の軸のまわりで 1/16 回して角を上下左右からずらし、それから壁に寝かせる（先に傾けると半分が文字盤の前に出る）
  K.geo(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 8), MAT.mahogany, 0, 0, 0.035, Math.PI / 2, Math.PI / 8, 0);
  K.geo(new THREE.TorusGeometry(0.235, 0.018, 8, 28), MAT.brass, 0, 0, 0.075);
  K.geo(new THREE.CircleGeometry(0.23, 32), MAT.dial, 0, 0, 0.072);
  const hand = (len, a, w) => K.box(MAT.iron, w, len, 0.004, Math.sin(a) * len / 2, Math.cos(a) * len / 2, 0.08, 0, 0, -a);
  hand(0.13, -2.1, 0.012); hand(0.18, 0.0, 0.008); // 十二時を少し過ぎた夜更け
  K.sph(MAT.brass, 0.012, 0, 0, 0.082, 1, 1, 0.5, 8);
  K.box(MAT.mahogany, 0.08, 0.05, 0.06, 0, -0.32, 0.03);
  return K.build();
}

/* ---------- 部屋（動かない） ---------- */
/** 縦に色を変える頂点色：上は煤、腰の高さは手ずれ */
function shadeVerts(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = fn(p.getX(i), p.getY(i), p.getZ(i)); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
function makeRoom() {
  const g = new THREE.Group();
  const { x0, x1, z0, z1, h } = ROOM, W = x1 - x0, D = z1 - z0;
  const DADO = 1.05;
  const soot = (y) => { const t = Math.max(0, (y - 2.2) / (h - 2.2)); const k = 1 - t * t * 0.45; return [k, k * 0.97, k * 0.95]; };
  // 壁：長方形の板を頂点色つきで（戸口の穴をあける）
  const wall = (w, hh, x, y, z, ry) => {
    const geo = new THREE.PlaneGeometry(w, hh, Math.max(1, Math.round(w)), 10);
    geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(1, 1, 1)));
    worldUV(geo, MAT.wall.userData.tile);
    shadeVerts(geo, (px, py) => soot(py));
    const m = new THREE.Mesh(geo, MAT.wall); m.receiveShadow = true; g.add(m);
  };
  const dl = DOOR.x - DOOR.w / 2, dr = DOOR.x + DOOR.w / 2;
  const yc = (DADO + h) / 2, hh = h - DADO;
  wall(dl - x0, hh, (x0 + dl) / 2, yc, z0, 0);
  wall(x1 - dr, hh, (dr + x1) / 2, yc, z0, 0);
  wall(DOOR.w, h - DOOR.h, DOOR.x, (DOOR.h + h) / 2, z0, 0);
  wall(D, hh, x0, yc, (z0 + z1) / 2, Math.PI / 2);
  wall(D, hh, x1, yc, (z0 + z1) / 2, -Math.PI / 2);
  wall(W, hh, 0, yc, z1, Math.PI);
  // 床：擦り減った松の板（奥へ向かって張る）
  {
    const geo = new THREE.PlaneGeometry(W, D); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (z0 + z1) / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / 1.3, p.getX(i) / 1.3);
    const m = new THREE.Mesh(geo, MAT.floor); m.receiveShadow = true; g.add(m);
  }
  // 天井と、緑に塗った梁
  {
    const geo = new THREE.PlaneGeometry(W, D, 6, 6); geo.rotateX(Math.PI / 2); geo.translate(0, h, (z0 + z1) / 2);
    worldUV(geo, MAT.ceil.userData.tile);
    shadeVerts(geo, () => [1, 1, 1]);
    const m = new THREE.Mesh(geo, MAT.ceil); g.add(m);
  }
  const K = kit();
  const beamM = MAT.ceil.clone(); beamM.vertexColors = false;
  for (const z of [-3.9, -2.2, -0.5, 1.2]) K.box(beamM, W, 0.18, 0.16, 0, h - 0.09, z);
  // 腰板（板張りに横木）・幅木・腰の見切り
  const dadoRun = (xa, za, xb, zb) => {
    const len = Math.hypot(xb - xa, zb - za), ry = Math.atan2(-(zb - za), xb - xa), cx = (xa + xb) / 2, cz = (za + zb) / 2;
    K.frame(cx, 0, cz, ry);
    K.box(MAT.dado, len, DADO, 0.02, 0, DADO / 2, 0.01);
    K.box(MAT.trim, len, 0.045, 0.045, 0, DADO, 0.02);
    K.box(MAT.trim, len, 0.14, 0.03, 0, 0.07, 0.025);
    for (let k = 0; k < Math.floor(len / 0.6); k++) K.box(MAT.trim, 0.05, DADO - 0.2, 0.012, -len / 2 + 0.3 + k * 0.6 + ((len % 0.6) / 2), DADO / 2 + 0.02, 0.026);
    K.box(MAT.trim, len, 0.04, 0.012, 0, DADO - 0.09, 0.026);
    // 軒の蛇腹（天井との境）
    K.box(MAT.trim, len, 0.09, 0.06, 0, h - 0.045, 0.03);
  };
  dadoRun(x0, z0, dl, z0); dadoRun(dr, z0, x1, z0);
  dadoRun(x0, z1, x0, z0); dadoRun(x1, z0, x1, z1);
  dadoRun(x1, z1, x0, z1);
  K.frame(0, 0, 0, 0);
  // 戸口の枠
  K.box(MAT.trim, 0.1, DOOR.h + 0.1, 0.06, dl - 0.05, (DOOR.h + 0.1) / 2, z0 + 0.03);
  K.box(MAT.trim, 0.1, DOOR.h + 0.1, 0.06, dr + 0.05, (DOOR.h + 0.1) / 2, z0 + 0.03);
  K.box(MAT.trim, DOOR.w + 0.3, 0.12, 0.07, DOOR.x, DOOR.h + 0.06, z0 + 0.035);
  for (const s of [-1, 1]) K.box(MAT.dado, 0.12, DOOR.h, 0.4, DOOR.x + s * (DOOR.w / 2 + 0.06), DOOR.h / 2, z0 - 0.2); // 壁の厚み
  K.box(MAT.dado, DOOR.w + 0.2, 0.12, 0.4, DOOR.x, DOOR.h + 0.06, z0 - 0.2);
  // 奥の部屋（明るい）：壁・床・食器棚
  const bz = z0 - 0.4;
  K.box(MAT.backroom, 2.6, 2.8, 0.05, DOOR.x, 1.4, bz - 1.6);
  K.box(MAT.backroom, 0.05, 2.8, 1.6, DOOR.x - 1.3, 1.4, bz - 0.8);
  K.box(MAT.backroom, 0.05, 2.8, 1.6, DOOR.x + 1.3, 1.4, bz - 0.8);
  K.box(MAT.floor, 2.6, 0.02, 1.7, DOOR.x, 0.0, bz - 0.8);
  K.box(MAT.oak, 0.9, 1.7, 0.35, DOOR.x + 0.35, 0.85, bz - 1.4);
  for (let k = 0; k < 3; k++) K.box(MAT.trim, 0.86, 0.02, 0.3, DOOR.x + 0.35, 1.0 + k * 0.28, bz - 1.38);
  K.box(MAT.oak, 0.8, 0.04, 0.5, DOOR.x - 0.6, 0.75, bz - 1.0);
  // 奥の壁の酒棚（カウンターの上）
  const sx = 0.0, sy = 1.7;
  for (let k = 0; k < 2; k++) { K.box(MAT.oak, 1.6, 0.03, 0.22, sx, sy + k * 0.42, z0 + 0.11); for (const s of [-1, 1]) K.box(MAT.trim, 0.025, 0.08, 0.2, sx + s * 0.7, sy + k * 0.42 - 0.05, z0 + 0.1, 0, 0, 0); }
  const R = rng(931);
  for (let k = 0; k < 2; k++) for (let j = 0; j < 12; j++) {
    const px = sx - 0.72 + j * 0.13 + (R() - 0.5) * 0.03, py = sy + 0.015 + k * 0.42, m = [MAT.bottleG, MAT.bottleB, MAT.bottleC][(R() * 3) | 0], tall = 0.24 + R() * 0.08;
    K.lathe(m, [[0, 0], [0.033, 0], [0.034, tall * 0.65], [0.012, tall * 0.85], [0.011, tall], [0, tall]], 10, px, py, z0 + 0.1);
  }
  // 壁の帽子掛けと、掛かった帽子
  for (let k = 0; k < 5; k++) { const z = -0.4 - k * 0.35; K.cyl(MAT.brass, 0.008, 0.008, 0.1, 6, x1 - 0.05, 1.75, z, 0, 0, Math.PI / 2 - 0.4); K.sph(MAT.brass, 0.014, x1 - 0.1, 1.77, z, 1, 1, 1, 6); }
  K.box(MAT.oak, 0.025, 0.08, 1.8, x1 - 0.012, 1.72, -1.1);
  const room = K.build(true, true);
  room.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.add(room);
  // 戸口の幕（重い布、片側に寄せてある）
  {
    const geo = new THREE.PlaneGeometry(0.5, DOOR.h - 0.05, 18, 8);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const t = (y + DOOR.h / 2) / DOOR.h; p.setZ(i, Math.sin((x + 0.25) * 38) * 0.035 * (0.6 + t * 0.4)); p.setX(i, x * (0.75 + t * 0.25) - (1 - t) * 0.06); }
    geo.computeVertexNormals();
    const mat = MAT.curtain.clone(); mat.side = THREE.DoubleSide;
    const c = new THREE.Mesh(geo, mat); c.position.set(dl + 0.22, (DOOR.h - 0.05) / 2, z0 - 0.06); c.castShadow = true; g.add(c);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, DOOR.w + 0.2, 8), MAT.brass); rod.rotation.z = Math.PI / 2; rod.position.set(DOOR.x, DOOR.h - 0.02, z0 - 0.06); g.add(rod);
  }
  // 奥の部屋の明かり
  const bl = new THREE.PointLight(0xffb868, 2.2, 4, 2); bl.position.set(DOOR.x, 2.2, z0 - 1.2); g.add(bl);
  return g;
}

/** 隅の二人連れ（動かない）：卓と椅子と人 */
function cornerCouple() {
  const g = new THREE.Group();
  const t = cafeTable(941, [['wine', -0.12, -0.05], ['wine', 0.12, 0.08], ['bottle', 0.0, -0.12], ['saucer', 0.25, -0.1]]);
  t.position.set(2.15, 0, -4.15); t.rotation.y = Math.PI / 2; g.add(t);
  const place = (fig, x, z, ry) => { fig.position.set(x, 0, z); fig.rotation.y = ry; g.add(fig); };
  place(chairsAt([[0, 0, 0]]), 2.15 + 0.62, -4.38, -Math.PI / 2);
  place(chairsAt([[0, 0, 0]]), 2.15 + 0.62, -3.88, -Math.PI / 2);
  place(coupleMan(), 2.15 + 0.62, -4.38, -Math.PI / 2);
  place(coupleWoman(), 2.15 + 0.62, -3.88, -Math.PI / 2);
  // 戸口の左の隅：新聞を読む年寄り
  const t2 = cafeTable(942, [['paper', 0.02, 0.06], ['tumbler', 0.3, -0.05], ['saucer', -0.3, -0.1]]);
  t2.position.set(-2.45, 0, -4.2); g.add(t2);
  place(chairsAt([[0, 0, 0]]), -2.45, -4.8, 0);
  place(reader(), -2.45, -4.8, 0);
  return g;
}

export async function buildWorldNightCafe(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  makeMats();
  const root = new THREE.Group();
  root.add(makeRoom());
  root.add(cornerCouple());
  root.add(new THREE.HemisphereLight(0xffd8a8, 0x3a2016, 0.35));
  // 影を落とす光は一つだけ（スマホでも軽く）：ビリヤード台の上の天井から
  const key = new THREE.SpotLight(0xffc888, 9, 0, 1.25, 0.8, 1.2); key.position.set(0.1, ROOM.h - 0.2, -2.1); key.target.position.set(0.2, 0, -2.3);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0015; key.shadow.radius = 4;
  root.add(key, key.target);

  // 卓のまわりの配置（卓の中心から）：客は壁を背に、卓の向こうから部屋の方を向いて座る
  const LT = [-2.05, -3.0], RT = [2.05, -2.0], FT = [-2.05, -0.3];
  const OFF = 0.62;
  const onChair = (mk, cx, cz, ry) => () => { const g = new THREE.Group(); const f = mk(); f.position.set(cx, 0, cz); f.rotation.y = ry; g.add(f); return g; };
  const defs = [
    { name: 'ビリヤード台', make: () => makeBilliard(), type: 'floor', pos: [0.15, 0, -2.0], rot: 0.5, r: 1.1 },
    { name: 'カウンター', make: () => makeCounter(), type: 'floor', pos: [0.0, 0, -4.62], rot: 0, r: 0.7 },
    { name: '白い服の主人', make: () => proprietor(), type: 'floor', pos: [1.05, 0, -3.05], rot: 0.35, r: 0.3 },
    { name: '時計', make: () => wallClock(), type: 'air', scatterY: 1.0, pos: [-0.35, 2.95, ROOM.z0], rot: 0, r: 0.3, snapR: 0.4 },
    { name: '奥の左のランプ', make: () => makeLamp(), type: 'air', scatterY: 1.25, pos: [-1.7, 2.75, -3.9], rot: 0, r: 0.3 },
    { name: '奥の右のランプ', make: () => makeLamp(), type: 'air', scatterY: 1.25, pos: [1.5, 2.75, -4.0], rot: 0, r: 0.3 },
    { name: '左のランプ', make: () => makeLamp(), type: 'air', scatterY: 1.25, pos: [-1.5, 2.75, -2.1], rot: 0, r: 0.3 },
    { name: '右のランプ', make: () => makeLamp(), type: 'air', scatterY: 1.25, pos: [1.3, 2.75, -1.3], rot: 0, r: 0.3 },
    { name: '左の卓', make: () => cafeTable(951, [['absinthe', 0.12, -0.05], ['carafe', -0.22, -0.12], ['saucer', 0.3, 0.12]]), type: 'floor', pos: [LT[0], 0, LT[1]], rot: Math.PI / 2, r: 0.45 },
    { name: '左の椅子', make: () => chairsAt([[-OFF, 0, Math.PI / 2]]), type: 'floor', pos: [LT[0], 0, LT[1]], rot: 0, r: 0.3, recenter: true },
    { name: '青い服の客', make: onChair(drinkerBlue, -OFF, 0, Math.PI / 2), type: 'floor', pos: [LT[0], 0, LT[1]], rot: 0, r: 0.3, recenter: true, needs: ['左の椅子'] },
    { name: '右の卓', make: () => cafeTable(952, [['bottle', -0.25, 0.12], ['tumbler', 0.25, 0.1], ['tumbler', -0.3, -0.15], ['saucer', 0.32, -0.15]]), type: 'floor', pos: [RT[0], 0, RT[1]], rot: Math.PI / 2, r: 0.45 },
    { name: '右の椅子', make: () => chairsAt([[OFF + 0.03, 0, -Math.PI / 2]]), type: 'floor', pos: [RT[0], 0, RT[1]], rot: 0, r: 0.3, recenter: true },
    { name: 'うつぶせの客', make: onChair(sleeper, OFF + 0.03, 0, -Math.PI / 2), type: 'floor', pos: [RT[0], 0, RT[1]], rot: 0, r: 0.3, recenter: true, needs: ['右の椅子'] },
    { name: '手前の卓', make: () => cafeTable(953, [['wine', 0.1, 0.05], ['paper', -0.2, -0.05]]), type: 'floor', pos: [FT[0], 0, FT[1]], rot: Math.PI / 2, r: 0.45 },
    { name: '手前の椅子', make: () => chairsAt([[-OFF, -0.15, Math.PI / 2 - 0.2], [0.55, 0.3, -Math.PI / 2 - 0.5]]), type: 'floor', pos: [FT[0], 0, FT[1]], rot: 0, r: 0.45, recenter: true },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：店の手前の高い所から、奥と右の方を見下ろす
  const cam = new THREE.PerspectiveCamera(62, 92.1 / 72.4, 0.05, 60);
  cam.position.set(-1.1, 2.45, 1.25); cam.lookAt(0.5, 0.6, -3.4); cam.updateMatrixWorld();
  const tm = renderer.toneMapping, te = renderer.toneMappingExposure;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const preview = finishWorld(renderer, root, pieces, cam, 0x1a0e0c);
  // 置く順を縛るのは、物の上に乗る（座る）ものだけ：人は椅子のあと。ランプ・時計・卓・ビリヤード台は絵の中で重なって見えても
  // 実際にはぶつからないので、どの順でも置ける（店は見回せるので、奥の物も視点を変えれば置ける）
  for (const p of pieces) p.after = p.type === 'air' ? p.after.filter((q) => q.type === 'air') : p.after.filter((q) => (p.needs ?? []).includes(q.name));
  renderer.toneMapping = tm; renderer.toneMappingExposure = te;

  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview, ROOM,
    bounds: { x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 - 0.3 },
    walls: [], wallItems: [],
    // 遊ぶ視点（高い所から見下ろす）から見える床の上に散らす（カウンターの裏や手前の死角に隠れないように）
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: ROOM.x0 + 0.3, x1: ROOM.x1 - 0.3, z0: ROOM.z0 + 0.6, zMax: -0.5 }),
    aspect: 92.1 / 72.4, bg: 0x1a0e0c, lift: 0.5, pivotDist: 3,
    camBox: { x0: ROOM.x0 + 0.2, x1: ROOM.x1 - 0.2, y0: 0.4, y1: ROOM.h - 0.25, z0: ROOM.z0 + 0.2, z1: ROOM.z1 - 0.2 },
    freeTarget: new THREE.Vector3(0, 0.3, -2.2), playOffset: new THREE.Vector3(0.3, 2.6, 3.4),
  };
}
