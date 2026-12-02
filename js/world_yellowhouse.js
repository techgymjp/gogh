// 《黄色い家（通り）》（1888年、ファン・ゴッホ美術館）を、1888年9月のアルルのラマルティーヌ広場として3Dで作る（写実版）
// 舞台：広場の北の角。黄土色の石灰を塗った二階建ての「黄色い家」（緑の鎧戸と扉）、その左に桃色の日よけのヴニサック食堂と隣家、
// 奥に四階建ての家、右にモンマジュール通りへ下がる家並み。通りの奥を PLM 線の石の高架と鉄の桁橋が横切り、汽車が煙を引いて渡る。
// 足もとはガス管工事で掘り返した砂利と土の広場（轍・小石・砂の山）、左手前は広場の公園の植え込み
// 動かない：空・砂利の広場と通り・歩道の敷石・公園・まわりの家並み・高架の続き・遠くの丘
// 動かせる（ピース）：家7軒・鉄道橋・汽車・砂山2つ・左の木（プラタナス）・街灯（ガス灯）・道ゆく男・右の人々
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, plasterMaterial, woodMaterial, personFigure, fabricMaterial, noiseCanvas, colorize, normalMap, blades } from './world_common.js';

const RAIL = 7.0;                      // 高架の線路の高さ（レールの上面）
const BR = { x: 8.6, z: -31, ry: 0.05 };    // 鉄道橋（通りを渡る桁橋のまんなか）の位置と向き
const TRACK_Z = 1.5;                   // 手前の線路（橋の中心からの奥行きのずれ）
const VIA_W = 6.6;                     // 高架の幅（複線）

/* ---------- まとめて作る道具：同じ材質の部品を一つの形に（描く回数を減らす） ---------- */
/** 面の向きで、その場の大きさどおりに貼る（tile m で模様が一回り） */
function worldUV(geo, tile, ox = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, (u + ox) / tile, v / tile);
  }
  uv.needsUpdate = true;
}
function kit() {
  const buckets = new Map();
  const T = new THREE.Matrix4(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let ox = 0;
  const put = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    e.set(rx, ry, rz); q.setFromEuler(e); m.compose(v.set(x, y, z), q, one);
    geo.applyMatrix4(m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (mat.userData.tile) worldUV(g, mat.userData.tile, ox);
    g.applyMatrix4(T);
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(g);
  };
  return {
    /** 局所座標の置き場所：(x,y,z) に、y 軸まわりに ry 回して置く */
    frame(x, y, z, ry = 0, off = 0) { T.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), one); ox = off; },
    box(mat, w, h, d, x, y, z, rx, ry, rz) { if (w > 0.002 && h > 0.002 && d > 0.002) put(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); },
    cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz) { put(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz); },
    /** a から b へ渡す丸棒 */
    rod(mat, r, a, b, seg = 6) {
      const d = new THREE.Vector3().subVectors(b, a), L = d.length();
      const geo = new THREE.CylinderGeometry(r, r, L, seg);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      put(geo, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    },
    geo: put,
    build(shadow = true, receive = true) {
      const g = new THREE.Group();
      for (const [mat, list] of buckets) {
        const mesh = new THREE.Mesh(mergeGeometries(list), mat);
        mesh.castShadow = shadow && !mat.userData.noShadow; mesh.receiveShadow = receive; g.add(mesh);
      }
      buckets.clear();
      return g;
    },
  };
}

/* ---------- 材質（すべて canvas で描く） ---------- */
/** 石灰塗りの壁：ムラ・ひびの上に、雨だれの縦の筋、剥げて下の石積みがのぞく所、軒下の煤 */
function renderMaterial(stops, seed, tile = 5) {
  const m = plasterMaterial(stops, seed, 1, 1, { cracks: 6 });
  const c = m.map.image, x = c.getContext('2d'), R = rng(seed + 11), N = c.width;
  // 雨だれ（上から下へ細く薄れる筋）
  for (let k = 0; k < 70; k++) {
    const px = R() * N, py = R() * N * 0.6, L = 40 + R() * 220, w = 2 + R() * 10;
    const g = x.createLinearGradient(0, py, 0, py + L); g.addColorStop(0, `rgba(70,60,45,${0.12 + R() * 0.14})`); g.addColorStop(1, 'rgba(70,60,45,0)');
    x.fillStyle = g; x.fillRect(px, py, w, L);
  }
  // 漆喰が剥げて、下の荒石積みがのぞく
  for (let k = 0; k < 5; k++) {
    const px = R() * N, py = R() * N, rw = 14 + R() * 34, rh = 8 + R() * 22;
    x.save(); x.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, rr = 0.7 + R() * 0.5; x.lineTo(px + Math.cos(a) * rw * rr, py + Math.sin(a) * rh * rr); } x.closePath();
    x.fillStyle = 'rgba(150,135,110,0.9)'; x.fill(); x.clip();
    for (let i = 0; i < 14; i++) { x.fillStyle = ['#a8987a', '#968668', '#b4a688', '#8a7c62'][i % 4]; x.beginPath(); x.ellipse(px + (R() - 0.5) * rw * 2, py + (R() - 0.5) * rh * 2, 4 + R() * 7, 3 + R() * 4, R(), 0, 7); x.fill(); }
    x.restore();
    x.strokeStyle = 'rgba(60,50,35,0.35)'; x.lineWidth = 1.2; x.stroke();
  }
  // 色のムラ（塗り直しの跡）
  for (let k = 0; k < 6; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,230,0.07)' : 'rgba(90,70,40,0.07)'; x.fillRect(R() * N, R() * N, 60 + R() * 160, 40 + R() * 120); }
  m.map.needsUpdate = true;
  m.userData.tile = tile;
  return m;
}
/** 南仏の丸瓦（テュイル・カナル）：日に焼けた赤茶、段ごとの影、苔と地衣類 */
function tileMaterial(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#a4643f', '#b2724b', '#94583a', '#bb7e56', '#8c5840', '#a86e50', '#c08a64'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * 32;
    for (const dx of [0, -N]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px + dx, py, 25, 32);
      const g = hx.createLinearGradient(px + dx, 0, px + dx + 25, 0); g.addColorStop(0, '#303030'); g.addColorStop(0.5, '#f0f0f0'); g.addColorStop(1, '#303030');
      hx.fillStyle = g; hx.fillRect(px + dx, py, 25, 32);
      const sg = x.createLinearGradient(0, py, 0, py + 32); sg.addColorStop(0, 'rgba(255,240,220,0.18)'); sg.addColorStop(1, 'rgba(40,15,5,0.25)');
      x.fillStyle = sg; x.fillRect(px + dx, py, 25, 32);
      x.fillStyle = 'rgba(40,15,5,0.45)'; x.fillRect(px + dx, py, 1.5, 32); x.fillRect(px + dx, py + 29, 25, 3);
    }
  }
  for (let k = 0; k < 500; k++) { x.fillStyle = ['rgba(140,140,110,0.25)', 'rgba(200,190,140,0.22)', 'rgba(40,32,25,0.2)'][(R() * 3) | 0]; x.beginPath(); x.ellipse(R() * N, R() * N, 1 + R() * 4, 1 + R() * 2, 0, 0, 7); x.fill(); } // 地衣類と煤
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.88 });
  m.userData.tile = 2.2; return m;
}
/** 石灰岩（窓枠・窓台・軒蛇腹・縁石） */
function limestone(seed, stops, tile = 2) {
  const R = rng(seed);
  const col = colorize(noiseCanvas(256, seed, [[4, 0.3], [16, 0.3], [64, 0.4]]), stops);
  const x = col.getContext('2d');
  for (let k = 0; k < 2500; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(50,45,35,0.12)'; x.fillRect(R() * 256, R() * 256, 1 + R() * 2, 1 + R() * 2); }
  const m = new THREE.MeshStandardMaterial({ map: tex(col), normalMap: normalMap(noiseCanvas(256, seed + 1, [[32, 0.5], [128, 0.5]]), 1.8), roughness: 0.9 });
  m.userData.tile = tile; return m;
}
/** 切石積み（高架・腰の石）：石灰岩の塊を横にずらして積み、目地を暗く */
function ashlar(seed, tile = 2.6, base = ['#b8ad94', '#c6bca2', '#aea48c', '#d0c6ac', '#bcb096', '#a89c82']) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#6a6252'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  for (let r = 0; r < 6; r++) {
    let xx = -(r % 2) * 30;
    while (xx < N) {
      const w = 50 + R() * 50;
      x.fillStyle = base[(R() * base.length) | 0]; x.fillRect(xx + 1.5, r * 42.7 + 1.5, w - 3, 39.7);
      for (let k = 0; k < 40; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,230,0.1)' : 'rgba(40,35,25,0.14)'; x.fillRect(xx + R() * w, r * 42.7 + R() * 40, 1 + R() * 3, 1 + R() * 2); }
      hx.fillStyle = '#d8d8d8'; hx.fillRect(xx + 2, r * 42.7 + 2, w - 4, 38.7);
      xx += w;
    }
  }
  // 雨と煤の黒ずみ
  const n = colorize(noiseCanvas(N, seed + 2, [[4, 0.5], [16, 0.5]]), [[0, '#ffffff'], [0.6, '#ffffff'], [1, '#807868']]);
  x.globalCompositeOperation = 'multiply'; x.drawImage(n, 0, 0); x.globalCompositeOperation = 'source-over';
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.92 });
  m.userData.tile = tile; return m;
}
/** 鎧戸（ペルシエンヌ）：框と斜めの羽板、日に焼けて剥げたペンキ */
function shutterMaterial(color, seed) {
  const W = 128, H = 256; const R = rng(seed);
  const [c, x] = cnv(W, H), [h, hx] = cnv(W, H);
  x.fillStyle = color; x.fillRect(0, 0, W, H); hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  for (let y = 12; y < H - 12; y += 8) {
    const g = x.createLinearGradient(0, y, 0, y + 8); g.addColorStop(0, 'rgba(255,255,240,0.25)'); g.addColorStop(0.6, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
    x.fillStyle = g; x.fillRect(12, y, W - 24, 8);
    const gh = hx.createLinearGradient(0, y, 0, y + 8); gh.addColorStop(0, '#e8e8e8'); gh.addColorStop(1, '#181818'); hx.fillStyle = gh; hx.fillRect(12, y, W - 24, 8);
  }
  x.fillStyle = color; hx.fillStyle = '#c8c8c8';
  for (const [a, b, cw, ch] of [[0, 0, 12, H], [W - 12, 0, 12, H], [0, 0, W, 12], [0, H - 12, W, 12], [0, H / 2 - 5, W, 10]]) { x.fillRect(a, b, cw, ch); hx.fillRect(a, b, cw, ch); }
  x.strokeStyle = 'rgba(0,0,0,0.4)'; x.lineWidth = 1.5; x.strokeRect(12, 12, W - 24, H / 2 - 17); x.strokeRect(12, H / 2 + 5, W - 24, H / 2 - 17);
  for (let k = 0; k < 420; k++) { x.fillStyle = R() < 0.6 ? 'rgba(215,205,175,0.28)' : 'rgba(25,20,12,0.2)'; x.fillRect(R() * W, R() * H, 1 + R() * 5, 1 + R() * 2); }
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 3), roughness: 0.8 });
}
/** 昼の窓ガラス：薄暗い部屋の奥、レースのカーテン、空の映り込み */
function windowMaterial(seed) {
  const W = 128, H = 192; const R = rng(seed);
  const [c, x] = cnv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#16171a'); g.addColorStop(0.7, '#2a2622'); g.addColorStop(1, '#3a332a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (R() < 0.7) { // レースのカーテン（片側か両側）
    const both = R() < 0.6, cw = W * (0.3 + R() * 0.25);
    for (const s of both ? [0, 1] : [R() < 0.5 ? 0 : 1]) {
      const x0 = s ? W - cw : 0;
      x.fillStyle = 'rgba(225,220,205,0.55)'; x.fillRect(x0, 0, cw, H);
      for (let k = 0; k < cw; k += 5) { x.fillStyle = 'rgba(120,110,95,0.25)'; x.fillRect(x0 + k, 0, 2, H); }
      for (let k = 0; k < 40; k++) { x.fillStyle = 'rgba(255,255,250,0.25)'; x.beginPath(); x.arc(x0 + R() * cw, R() * H, 2 + R() * 3, 0, 7); x.fill(); }
    }
  }
  // 空の映り込み（斜めの明るい帯）
  x.globalCompositeOperation = 'screen';
  const r = x.createLinearGradient(0, 0, W, H); r.addColorStop(0, 'rgba(120,150,190,0.45)'); r.addColorStop(0.35, 'rgba(90,110,140,0.12)'); r.addColorStop(0.55, 'rgba(160,180,210,0.3)'); r.addColorStop(1, 'rgba(40,50,60,0.05)');
  x.fillStyle = r; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.12, metalness: 0.1 });
}
/** 食料品店・食堂の店先：棚の瓶や缶、奥の暗がり */
function shopInteriorMaterial(seed) {
  const W = 256, H = 192; const R = rng(seed);
  const [c, x] = cnv(W, H);
  x.fillStyle = '#231e18'; x.fillRect(0, 0, W, H);
  for (let s = 0; s < 4; s++) {
    const y = 30 + s * 40; x.fillStyle = '#4a3a28'; x.fillRect(0, y + 26, W, 4);
    for (let k = 0; k < 30; k++) { x.fillStyle = ['#6a5a3a', '#8a6a3a', '#3a4a3a', '#a08050', '#7a3a2a', '#c8b890'][(R() * 6) | 0]; const w = 4 + R() * 7, hh = 10 + R() * 14; x.fillRect(R() * W, y + 26 - hh, w, hh); }
  }
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(W * 0.4, 0, W * 0.2, H);
  x.globalCompositeOperation = 'screen';
  const r = x.createLinearGradient(0, 0, W, H); r.addColorStop(0, 'rgba(110,140,180,0.35)'); r.addColorStop(0.5, 'rgba(60,70,90,0.05)'); r.addColorStop(1, 'rgba(120,140,170,0.2)');
  x.fillStyle = r; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.15, metalness: 0.1 });
}
/** 日よけの帆布：褪せた桃色と生成りの縞、織り目と雨じみ */
function awningMaterial(seed) {
  const W = 256, H = 128; const R = rng(seed);
  const [c, x] = cnv(W, H);
  for (let k = 0; k < 16; k++) { x.fillStyle = k % 2 ? '#d9b4a4' : '#c38a7c'; x.fillRect(k * 16, 0, 16, H); }
  for (let k = 0; k < 3000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(60,30,20,0.07)'; x.fillRect(R() * W, R() * H, 1, 1 + R() * 3); }
  const n = colorize(noiseCanvas(128, seed + 1, [[4, 0.6], [16, 0.4]]), [[0, '#ffffff'], [0.5, '#f4eee6'], [1, '#b8a89c']]);
  x.globalCompositeOperation = 'multiply'; x.drawImage(n, 0, 0, W, H); x.globalCompositeOperation = 'source-over';
  const m = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.95, side: THREE.DoubleSide });
  return m;
}
/** 砂利まじりの土：踏み固めた石灰質の土に、小石と砂 */
function gravelMaterial(seed, rx, ry, stops) {
  const N = 512; const R = rng(seed);
  const col = colorize(noiseCanvas(N, seed, [[4, 0.3], [16, 0.25], [64, 0.25], [256, 0.2]]), stops);
  const x = col.getContext('2d');
  const hgt = noiseCanvas(N, seed + 1, [[64, 0.4], [128, 0.3], [256, 0.3]]); const hx = hgt.getContext('2d');
  for (let k = 0; k < 5200; k++) {
    const px = R() * N, py = R() * N, r = 0.8 + R() * R() * 4.5, a = R() * 3;
    const t = R();
    x.fillStyle = t < 0.35 ? 'rgba(232,224,204,0.85)' : t < 0.6 ? 'rgba(150,135,110,0.8)' : t < 0.8 ? 'rgba(190,170,135,0.8)' : 'rgba(110,98,80,0.7)';
    x.beginPath(); x.ellipse(px, py, r, r * (0.6 + R() * 0.4), a, 0, 7); x.fill();
    x.fillStyle = 'rgba(40,30,20,0.25)'; x.beginPath(); x.ellipse(px + r * 0.3, py + r * 0.35, r, r * 0.5, a, 0, 7); x.fill();
    const g = hx.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(128,128,128,0)');
    hx.fillStyle = g; hx.beginPath(); hx.arc(px, py, r, 0, 7); hx.fill();
  }
  return new THREE.MeshStandardMaterial({ map: tex(col, rx, ry), normalMap: normalMap(hgt, 3, rx, ry), roughness: 0.97 });
}
/** 河砂（工事の砂山）：細かな粒と、湿った所の濃い色 */
function sandMaterial(seed) {
  const N = 256; const R = rng(seed);
  const col = colorize(noiseCanvas(N, seed, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#a89676'], [0.45, '#c4b08c'], [1, '#d8c8a6']]);
  const x = col.getContext('2d');
  for (let k = 0; k < 6000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(240,230,205,0.35)' : 'rgba(90,75,55,0.3)'; x.fillRect(R() * N, R() * N, 1, 1); }
  for (let k = 0; k < 300; k++) { x.fillStyle = R() < 0.5 ? 'rgba(200,195,180,0.9)' : 'rgba(120,110,95,0.9)'; x.beginPath(); x.arc(R() * N, R() * N, 0.8 + R() * 2, 0, 7); x.fill(); }
  return new THREE.MeshStandardMaterial({ map: tex(col), normalMap: normalMap(noiseCanvas(N, seed + 1, [[32, 0.4], [128, 0.6]]), 2.5), roughness: 1 });
}
/** プラタナスの樹皮：はがれた斑（灰緑・クリーム・茶） */
function barkMaterial(seed) {
  const c = colorize(noiseCanvas(256, seed, [[6, 0.5], [12, 0.3], [24, 0.2]]), [[0, '#6a6a52'], [0.42, '#8a8668'], [0.5, '#bdb592'], [0.62, '#d2cba8'], [1, '#a49c7c']]);
  return new THREE.MeshStandardMaterial({ map: tex(c, 1, 2), normalMap: normalMap(noiseCanvas(256, seed + 1, [[32, 0.5], [64, 0.5]]), 2, 1, 2), roughness: 0.9 });
}
/** 客車の側板：茶色のニス塗りに、羽目板の枠と窓 */
function coachMaterial(seed) {
  const W = 512, H = 128; const R = rng(seed);
  const [c, x] = cnv(W, H);
  x.fillStyle = '#3e2a1e'; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 600; k++) { x.fillStyle = R() < 0.5 ? 'rgba(90,60,40,0.2)' : 'rgba(20,12,8,0.2)'; x.fillRect(R() * W, R() * H, 2 + R() * 10, 1); }
  x.strokeStyle = '#a8864a'; x.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const x0 = 14 + k * 124;
    x.strokeRect(x0, 8, 112, 112);
    x.fillStyle = '#0e1014'; x.fillRect(x0 + 18, 18, 76, 44);
    x.fillStyle = 'rgba(140,160,190,0.35)'; x.fillRect(x0 + 18, 18, 76, 14);
    x.strokeRect(x0 + 10, 72, 92, 40);
  }
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.4, metalness: 0.05 });
}

let M = null; // 材質のまとめ（build のたびに作る）
function makeMats() {
  const fixed = (o) => new THREE.MeshStandardMaterial(o);
  M = {
    walls: {
      // 黄色い家：黄土を混ぜた石灰の上塗り（日に焼けて少し褪せ、下の方は泥はね）
      yellow: renderMaterial([[0, '#c8a858'], [0.45, '#dcbe6a'], [0.75, '#e4c878'], [1, '#ecd48e']], 541),
      venissac: renderMaterial([[0, '#c0a678'], [0.5, '#d0b88a'], [1, '#dcc89e']], 542),
      rose: renderMaterial([[0, '#b8907c'], [0.5, '#c8a28e'], [1, '#d6b6a2']], 543),
      cream: renderMaterial([[0, '#c2b698'], [0.5, '#d2c8aa'], [1, '#e0d8bc']], 544),
      grey: renderMaterial([[0, '#a8a296'], [0.5, '#bab4a6'], [1, '#cac4b4']], 545),
      ochre: renderMaterial([[0, '#b49c78'], [0.5, '#c4ae8a'], [1, '#d2be9c']], 546),
    },
    stone: limestone(711, [[0, '#b0a68e'], [0.5, '#c4bba2'], [1, '#d6ceb6']]),
    ashlar: ashlar(712),
    tile: tileMaterial(713),
    frame: fixed({ color: 0xd8d2c2, roughness: 0.6 }),                 // 窓の框（白っぽいペンキ）
    glass: [windowMaterial(721), windowMaterial(722), windowMaterial(723)],
    shopIn: shopInteriorMaterial(724),
    shutters: [shutterMaterial('#74806c', 731), shutterMaterial('#7d8a86', 732), shutterMaterial('#6e5a46', 733), shutterMaterial('#5c706a', 734), shutterMaterial('#a09a88', 735)],
    green: shutterMaterial('#4c6a40', 736), // 黄色い家の緑の鎧戸
    door: woodMaterial('#6a4c34', '#3e2c1e', 741, 1, 1, 5, { roughness: 0.7, clearcoat: 0.1 }),
    greenDoor: woodMaterial('#4e6a42', '#34482c', 742, 1, 1, 5, { roughness: 0.7, clearcoat: 0.1 }),
    shopWood: fixed({ color: 0x3a4232, roughness: 0.55 }), // 濃い緑に塗った店構え
    iron: fixed({ color: 0x2a2c2a, roughness: 0.55, metalness: 0.55 }),
    zinc: fixed({ color: 0x8a8e8c, roughness: 0.5, metalness: 0.6 }),
    pot: fixed({ color: 0x9a5a3a, roughness: 0.85 }),
    awning: awningMaterial(747),
    gravel: null,
  };
  M.door.userData.tile = 1.4; M.greenDoor.userData.tile = 1.4;
  // 窓まわりの細かな部品は影を落とさない（影の計算を軽く）
  for (const m of [...M.glass, M.shopIn, M.frame, M.door, M.greenDoor, M.zinc, M.pot, M.iron, M.green, ...M.shutters]) m.userData.noShadow = true;
}

/* ---------- 町家：kit の局所座標で正面は z=0（+z 向き）、幅 x=0..W、奥行き z=-D ---------- */
let LOD = false; // 遠くの家：軒の丸瓦の小口を省く（三角形を減らす）
/** 鎧戸2枚：a=0 で閉じ、a=π で壁に開ききる（蝶番は開口の両脇） */
function leaves(K, mat, xL, xR, yb, yt, a, hz = 0.075) {
  const lw = (xR - xL) / 2, h = yt - yb, cy = (yb + yt) / 2;
  K.box(mat, lw - 0.01, h, 0.035, xL + Math.cos(a) * lw / 2, cy, hz + Math.sin(a) * lw / 2, 0, -a, 0);
  K.box(mat, lw - 0.01, h, 0.035, xR - Math.cos(a) * lw / 2, cy, hz + Math.sin(a) * lw / 2, 0, a - Math.PI, 0);
}
/** 開き窓の框：外枠・召し合わせ・ガラスを区切る桟 */
function casement(K, cx, cy, w, h, z, rows) {
  const f = M.frame, b = 0.055;
  K.box(f, w, b, 0.06, cx, cy + h / 2 - b / 2, z); K.box(f, w, b, 0.06, cx, cy - h / 2 + b / 2, z);
  K.box(f, b, h, 0.06, cx - w / 2 + b / 2, cy, z); K.box(f, b, h, 0.06, cx + w / 2 - b / 2, cy, z);
  K.box(f, 0.05, h, 0.07, cx, cy, z + 0.005);
  for (let r = 1; r < rows; r++) K.box(f, w, 0.025, 0.04, cx, cy - h / 2 + r * h / rows, z);
}
/** 鎧戸の開き具合：昼は暑さを避けて閉めた窓、半ば開けた窓、壁に開ききった窓が混じる */
function shutAngle(R) { const r = R(); return r < 0.35 ? 0.0 : r < 0.8 ? Math.PI - 0.06 : 0.4 + R() * 1.4; }

function opening(K, op, shut, R, o) {
  const { xL, xR, yb, yt, cx, w, kind } = op, h = yt - yb, cy = (yb + yt) / 2, gz = -0.25;
  if (kind === 'win' || kind === 'gwin') {
    // 石の額縁（両脇・まぐさ）と窓台
    K.box(M.stone, 0.13, h + 0.14, 0.07, xL - 0.065, cy + 0.07, 0.0);
    K.box(M.stone, 0.13, h + 0.14, 0.07, xR + 0.065, cy + 0.07, 0.0);
    K.box(M.stone, w + 0.26, 0.16, 0.08, cx, yt + 0.08, 0.005);
    K.box(M.stone, w + 0.34, 0.07, 0.2, cx, yb - 0.035, 0.06);
    K.geo(new THREE.PlaneGeometry(w, h), M.glass[(R() * 3) | 0], cx, cy, gz);
    casement(K, cx, cy, w, h, gz + 0.03, 3);
    if (kind === 'win' || o.gshut) leaves(K, shut, xL, xR, yb, yt, o.allOpen ? Math.PI - 0.06 : shutAngle(R));
    if (kind === 'gwin' && o.bars !== false) { for (let k = 1; k < 6; k++) K.cyl(M.iron, 0.011, 0.011, h + 0.04, 5, xL + (k * w) / 6, cy, -0.04); K.box(M.iron, w, 0.02, 0.03, cx, cy, -0.04); }
  } else if (kind === 'door') {
    // 戸口：石の枠、羽目板の両開き戸、上の明かり取り、石の段
    const dm = o.doorMat ?? M.door;
    for (const s of [-1, 1]) K.box(M.stone, 0.2, h + 0.2, 0.08, cx + s * (w / 2 + 0.1), cy + 0.1, 0.0);
    K.box(M.stone, w + 0.4, 0.22, 0.1, cx, yt + 0.11, 0.01);
    const dh = h - 0.5;
    K.box(dm, w, dh, 0.08, cx, yb + dh / 2, -0.2);
    for (const s of [-1, 1]) for (const fy of [0.28, 0.72]) K.box(dm, w / 2 - 0.2, dh * 0.36, 0.03, cx + s * w / 4, yb + dh * fy, -0.15);
    K.box(dm, 0.03, dh, 0.1, cx, yb + dh / 2, -0.19);
    K.box(dm, w, 0.08, 0.1, cx, yb + dh + 0.04, -0.2);
    K.geo(new THREE.PlaneGeometry(w, 0.46), M.glass[0], cx, yt - 0.23, -0.26);
    for (let k = -1; k <= 1; k++) K.box(M.iron, 0.02, 0.46, 0.02, cx + k * w / 4, yt - 0.23, -0.22, 0, 0, k * 0.4);
    K.geo(new THREE.SphereGeometry(0.03, 8, 6), M.zinc, cx + 0.1, yb + 1.05, -0.14);
    K.box(M.stone, w + 0.5, 0.14, 0.36, cx, 0.07, 0.18);
  } else if (kind === 'shop') {
    // 店：濃い緑の木の店構え、大きなガラスと棚、開けた戸口
    K.box(M.shopWood, w + 0.3, 0.32, 0.12, cx, yt + 0.16, 0.04);
    for (const s of [-1, 1]) K.box(M.shopWood, 0.15, h, 0.1, cx + s * (w / 2 + 0.075), cy, 0.02);
    K.box(M.shopWood, w, 0.62, 0.08, cx, yb + 0.31, -0.2);
    K.geo(new THREE.PlaneGeometry(w, h - 0.62), M.shopIn, cx, cy + 0.31, -0.24);
    K.box(M.shopWood, 0.06, h - 0.62, 0.08, cx, cy + 0.31, -0.2); K.box(M.shopWood, w, 0.05, 0.08, cx, yt - 0.4, -0.2);
  }
}
/** 壁の表皮：開口のまわりを帯と柱で埋める（窓は壁の厚みの奥に引っ込む） */
function skin(K, wall, W, t, y0, y1, ops) {
  if (!ops.length) { K.box(wall, W, y1 - y0, t, W / 2, (y0 + y1) / 2, -t / 2); return; }
  const yb = Math.min(...ops.map((o) => o.yb)), yt = Math.max(...ops.map((o) => o.yt));
  K.box(wall, W, yb - y0, t, W / 2, (y0 + yb) / 2, -t / 2);
  K.box(wall, W, y1 - yt, t, W / 2, (yt + y1) / 2, -t / 2);
  let xc = 0;
  for (const op of [...ops].sort((a, b) => a.xL - b.xL)) {
    K.box(wall, op.xL - xc, yt - yb, t, (xc + op.xL) / 2, (yb + yt) / 2, -t / 2);
    K.box(wall, op.w, op.yb - yb, t, op.cx, (yb + op.yb) / 2, -t / 2);
    K.box(wall, op.w, yt - op.yt, t, op.cx, (op.yt + yt) / 2, -t / 2);
    xc = op.xR;
  }
  K.box(wall, W - xc, yt - yb, t, (xc + W) / 2, (yb + yt) / 2, -t / 2);
}
/** 横の壁の窓（壁の面に付ける：石の額縁・窓台・鎧戸） */
function sideWindow(K, cx, yb, w, h, shut, R, a) {
  const cy = yb + h / 2;
  K.geo(new THREE.PlaneGeometry(w, h), M.glass[(R() * 3) | 0], cx, cy, 0.012);
  K.box(M.stone, 0.13, h + 0.14, 0.05, cx - w / 2 - 0.065, cy + 0.07, 0.02);
  K.box(M.stone, 0.13, h + 0.14, 0.05, cx + w / 2 + 0.065, cy + 0.07, 0.02);
  K.box(M.stone, w + 0.26, 0.16, 0.06, cx, yb + h + 0.08, 0.025);
  K.box(M.stone, w + 0.34, 0.07, 0.2, cx, yb - 0.035, 0.08);
  casement(K, cx, cy, w, h, 0.04, 3);
  leaves(K, shut, cx - w / 2, cx + w / 2, yb, yb + h, a ?? shutAngle(R), 0.1);
}
/**
 * 町家一軒。o = { W, D, floors:[各階の高さ], cols, wall, shutter, seed, ground:'door'|'shop'|'plain', doorCol, shopCols, quoins, chimneys, pipe, side:'L'|'R'（横の壁にも窓）, pitch }
 */
function townhouse(K, o) {
  const R = rng(o.seed);
  const { W, D = 7, floors, cols: n, wall } = o;
  const H = floors.reduce((a, b) => a + b, 0), t = 0.32;
  const shut = o.shutter ?? M.shutters[(R() * M.shutters.length) | 0];
  K.box(wall, W, H, D - t, W / 2, H / 2, -t - (D - t) / 2); // 本体
  let y0 = 0;
  floors.forEach((fh, f) => {
    const y1 = y0 + fh, top = f === floors.length - 1;
    const ops = [];
    for (let k = 0; k < n; k++) {
      const cx = (k + 0.5) * W / n;
      if (f === 0) {
        if (k === o.doorCol) ops.push({ kind: 'door', cx, w: 1.2, yb: 0.14, yt: Math.min(fh - 0.5, 2.9) });
        else if (o.ground === 'shop' && (!o.shopCols || o.shopCols.includes(k))) ops.push({ kind: 'shop', cx, w: Math.min(2.0, W / n - 0.5), yb: 0.14, yt: Math.min(fh - 0.55, 2.8) });
        else if (o.ground !== 'plain' || R() < 0.7) ops.push({ kind: 'gwin', cx, w: 0.85, yb: 1.0, yt: 2.45 });
      } else {
        ops.push({ kind: 'win', cx, w: top && floors.length > 2 ? 0.8 : 0.9, yb: y0 + (top ? 0.75 : 0.85), yt: y1 - (top ? 0.5 : 0.6) });
      }
    }
    for (const op of ops) { op.xL = op.cx - op.w / 2; op.xR = op.cx + op.w / 2; }
    skin(K, wall, W, t, y0, y1, ops);
    if (f > 0 && o.bands !== false) K.box(M.stone, W, 0.12, 0.06, W / 2, y0 + 0.02, 0.02); // 階を分ける帯
    for (const op of ops) opening(K, op, shut, R, o);
    if (f === 0) {
      // 腰の部分：泥はねで汚れた灰色の塗り（戸口のところは切る）
      let xc = 0;
      for (const op of [...ops].filter((p) => p.yb < 0.7).sort((a, b) => a.xL - b.xL)) { const m = op.kind === 'door' ? 0.2 : 0.15; K.box(M.ashlar, op.xL - xc - m, 0.55, 0.04, (xc + op.xL - m) / 2, 0.275, 0.02); xc = op.xR + m; }
      K.box(M.ashlar, W - xc, 0.55, 0.04, (xc + W) / 2, 0.275, 0.02);
    }
    // 横の壁の窓（角の家）
    if (o.side && f > 0 || (o.side && f === 0 && o.sideGround)) {
      const sx = o.side === 'R' ? W : 0;
      const ns = Math.max(1, Math.floor((D - 1) / 2.2));
      for (let k = 0; k < ns; k++) {
        const pz = -(k + 0.5) * (D - 0.6) / ns - 0.3;
        const yb = f === 0 ? 1.0 : y0 + 0.85, hh = f === 0 ? 1.45 : fh - 1.45;
        // 局所の横の壁：x=sx, 法線は ±x。窓は z の位置 pz に
        const rot = o.side === 'R' ? Math.PI / 2 : -Math.PI / 2;
        const w = 0.85, cy = yb + hh / 2, sgn = o.side === 'R' ? 1 : -1;
        K.geo(new THREE.PlaneGeometry(w, hh), M.glass[(R() * 3) | 0], sx + sgn * 0.012, cy, pz, 0, rot, 0);
        K.box(M.stone, 0.05, hh + 0.14, 0.13, sx + sgn * 0.02, cy + 0.07, pz - w / 2 - 0.065);
        K.box(M.stone, 0.05, hh + 0.14, 0.13, sx + sgn * 0.02, cy + 0.07, pz + w / 2 + 0.065);
        K.box(M.stone, 0.06, 0.16, w + 0.26, sx + sgn * 0.025, yb + hh + 0.08, pz);
        K.box(M.stone, 0.2, 0.07, w + 0.34, sx + sgn * 0.08, yb - 0.035, pz);
        K.box(M.frame, 0.06, hh, 0.05, sx + sgn * 0.04, cy, pz);
        K.box(M.frame, 0.05, 0.05, w, sx + sgn * 0.04, cy + hh / 2, pz); K.box(M.frame, 0.05, 0.05, w, sx + sgn * 0.04, cy - hh / 2, pz);
        if (f > 0) { const a = shutAngle(R), lw = w / 2; for (const s of [-1, 1]) K.box(shut, 0.035, hh, lw - 0.01, sx + sgn * (0.1 + Math.sin(a) * lw / 2), cy, pz + s * (w / 2 - Math.cos(a) * lw / 2), 0, s * sgn * -a, 0); }
      }
    }
    y0 = y1;
  });
  // 隅石
  if (o.quoins) for (const sx of [0.25, W - 0.25]) for (let k = 0; k * 0.36 < H - 0.6; k++) K.box(M.stone, k % 2 ? 0.5 : 0.32, 0.34, 0.05, sx + (k % 2 ? (sx < 1 ? 0.09 : -0.09) : 0), 0.6 + k * 0.36 + 0.17, 0.025);
  // 瓦を三段に重ねた軒（ジェノワーズ）
  K.box(wall, W, 0.12, 0.12, W / 2, H - 0.36, 0.06);
  K.box(M.tile, W + 0.04, 0.1, 0.24, W / 2, H - 0.25, 0.12);
  K.box(M.tile, W + 0.06, 0.1, 0.38, W / 2, H - 0.13, 0.19);
  K.box(M.tile, W + 0.08, 0.1, 0.52, W / 2, H - 0.01, 0.26);
  if (!LOD) for (let r = 0; r < 3; r++) for (let k = 0; k < Math.floor(W / 0.2); k++) K.geo(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 6, 1, false, 0, Math.PI), M.tile, 0.1 + k * 0.2 + (r % 2) * 0.1, H - 0.3 + r * 0.12, 0.24 + r * 0.14, Math.PI / 2, 0, 0); // 丸瓦の小口
  // 屋根（ゆるい勾配の丸瓦）と妻壁
  const p = o.pitch ?? 0.3, over = 0.55, rise = Math.tan(p) * D / 2;
  const L1 = (D / 2 + over) / Math.cos(p);
  K.box(M.tile, W + 0.12, 0.12, L1, W / 2, H + 0.12 + Math.tan(p) * (D / 2 + over) / 2, over - (D / 2 + over) / 2, p, 0, 0);
  const L2 = (D / 2 + 0.3) / Math.cos(p), Yr = H + 0.12 + Math.tan(p) * (D / 2 + over);
  K.box(M.tile, W + 0.12, 0.12, L2, W / 2, Yr - Math.tan(p) * (D / 2 + 0.3) / 2, -D / 2 - (D / 2 + 0.3) / 2, -p, 0, 0);
  K.cyl(M.tile, 0.13, 0.13, W + 0.15, 8, W / 2, Yr + 0.06, -D / 2, 0, 0, Math.PI / 2);
  const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(D, 0), new THREE.Vector2(D / 2, rise + 0.1)]);
  K.geo(new THREE.ExtrudeGeometry(tri, { depth: W - 0.04, bevelEnabled: false }), wall, 0.02, H, 0, 0, Math.PI / 2, 0);
  // 煙突：漆喰の角柱、石の笠、土管
  const nc = o.chimneys ?? 1 + ((R() * 2) | 0);
  for (let k = 0; k < nc; k++) {
    const cx = W * (0.2 + 0.6 * (nc === 1 ? R() : k / (nc - 1))), cz = -D / 2 + (R() - 0.5) * 1.6, ch = Yr - H + 0.9 + R() * 0.6;
    K.box(wall, 0.62, ch, 0.48, cx, H + ch / 2, cz);
    K.box(M.stone, 0.76, 0.1, 0.62, cx, H + ch + 0.05, cz);
    for (const s of [-1, 1]) K.cyl(M.pot, 0.08, 0.1, 0.32, 8, cx + s * 0.15, H + ch + 0.26, cz);
  }
  // 雨樋の縦管（亜鉛）
  if (o.pipe) { const px = o.pipe === 'L' ? 0.12 : W - 0.12; K.cyl(M.zinc, 0.05, 0.05, H - 0.4, 8, px, (H - 0.4) / 2, 0.08); K.box(M.zinc, 0.16, 0.25, 0.16, px, H - 0.45, 0.1); K.box(M.zinc, W, 0.1, 0.1, W / 2, H - 0.42, 0.52); }
  return { H, Yr };
}
/** 家並み：左端から順に建てる。dir は家の並ぶ向き（ry の家の横の向き） */
function row(K, x, z, ry, houses) {
  let s = 0;
  const dx = Math.cos(ry), dz = -Math.sin(ry);
  for (const h of houses) {
    K.frame(x + dx * s, 0, z + dz * s, ry, s * 1.7);
    townhouse(K, h);
    s += h.W + (h.gap ?? 0);
  }
}

/* ---------- 地面：踏み固めた砂利の広場、轍、歩道の敷石 ---------- */
// 荷車の通り道（轍の中心線）：右奥のモンマジュール通りから広場を横切って左へ、手前へ
const PATHS = [
  [[-40, -6.5], [-20, -7.2], [-6, -7.6], [3, -8.6], [6.8, -12], [7.0, -21], [8.6, -31], [10.5, -46], [13, -70]],
  [[1.5, 22], [3, 8], [4.5, -2], [6.0, -8], [6.8, -12]],
];
function segDist(x, z, a, b) {
  const vx = b[0] - a[0], vz = b[1] - a[1], wx = x - a[0], wz = z - a[1];
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz)));
  return Math.hypot(wx - vx * t, wz - vz * t);
}
function pathDist(x, z, P) { let d = 1e9; for (let i = 0; i < P.length - 1; i++) d = Math.min(d, segDist(x, z, P[i], P[i + 1])); return d; }
const sstep = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 地面の高さ：ほぼ平ら（数cmの凹凸）、轍は少し凹む */
function groundH(x, z) {
  let h = -0.015 + 0.012 * Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 0.7 - x * 0.3) + 0.008 * Math.sin(x * 2.3 + 1) * Math.sin(z * 2.1);
  for (const P of PATHS) { const d = pathDist(x, z, P); for (const off of [0.72]) { const r = Math.abs(d - off); if (r < 0.22) h -= 0.05 * (1 - r / 0.22) ** 1.5; } if (d < 0.35) h += 0.01; }
  return Math.min(0, h);
}

function makeLand() {
  const g = new THREE.Group();
  // 空：南仏の秋の澄んだ青（天頂は濃く、地平は白っぽく霞む）
  g.add(skyDome([[0, '#1d4796'], [0.25, '#2f5fae'], [0.42, '#5d88c4'], [0.49, '#a9c0da'], [0.52, '#c8d2d8'], [1, '#bdb6a0']], 531, { clouds: 0.08, cloudColor: '#e8eef6', cloudTop: 0.36, cloudH: 0.12 }));
  // 地面：砂利まじりの土。色のムラは頂点の色で（轍は濃く湿った土、壁ぎわは灰色、まん中は白く乾く、遠くは草）
  {
    const X0 = -70, X1 = 80, Z0 = -110, Z1 = 40;
    const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, 170, 150); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const rut = new THREE.Color('#b8a48c'), dry = new THREE.Color('#fff8ec'), grey = new THREE.Color('#d8d4cc'), weed = new THREE.Color('#c8c89a');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (X0 + X1) / 2, z = pos.getZ(i) + (Z0 + Z1) / 2;
      pos.setY(i, groundH(x, z));
      c.setRGB(1, 1, 1);
      const n = 0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.23 - x * 0.11 + 1.3);
      c.lerp(dry, n * 0.5);
      let dmin = 1e9; for (const P of PATHS) dmin = Math.min(dmin, pathDist(x, z, P));
      if (dmin < 1.6) c.lerp(rut, 0.5 * (1 - sstep(Math.abs(dmin - 0.72) / 0.55)));
      if (dmin > 3) c.lerp(weed, 0.22 * sstep((dmin - 3) / 6) * (0.5 + 0.5 * Math.sin(x * 0.7) * Math.sin(z * 0.9)));
      if (z < -9.5 && z > -12 && x < 2) c.lerp(grey, 0.5); // 壁ぎわの日陰の湿り
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const mat = gravelMaterial(532, 60, 60, [[0, '#ac9e84'], [0.4, '#c4b698'], [0.75, '#d2c6a8'], [1, '#ded4b8']]); mat.vertexColors = true;
    M.gravel = mat;
    const land = new THREE.Mesh(geo, mat); land.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); land.receiveShadow = true; g.add(land);
  }
  // 小石：轍のまわりと広場に散らばる
  {
    const R = rng(533), n = 700;
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), n);
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = -22 + R() * 46, z = -14 + R() * 26, s = 0.012 + R() * R() * R() * 0.07;
      e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
      mt.compose(new THREE.Vector3(x, groundH(x, z) + s * 0.2, z), q, new THREE.Vector3(s * (1 + R() * 0.6), s * 0.6, s)); mesh.setMatrixAt(i, mt);
      cc.set(['#b8b09c', '#a89c84', '#8e826e', '#c4bca8', '#7e7464'][(R() * 5) | 0]); mesh.setColorAt(i, cc);
    }
    mesh.receiveShadow = true; g.add(mesh);
  }
  // 雑草：壁ぎわと広場の隅に乾いた草の株
  {
    const R = rng(534);
    for (let k = 0; k < 26; k++) {
      const x = -24 + R() * 50, z = -10 + R() * 22;
      if (x < -2.2 && z > -1) continue; // 公園の中は別に
      if (pathDist(x, z, PATHS[0]) < 2 || pathDist(x, z, PATHS[1]) < 2) continue;
      const c = blades(40 + ((R() * 40) | 0), [-0.3, 0.3, -0.3, 0.3], 0.18 + R() * 0.2, [0x9a9a5a, 0xb0a868, 0x7a8a4a], 600 + k, { w: 0.01, lean: 0.9 });
      c.position.set(x, 0, z); g.add(c);
    }
  }
  // 歩道：家の前の石灰岩の敷石と縁石（家並みの前に細く）
  {
    const K = kit();
    const pave = limestone(535, [[0, '#a29a86'], [0.5, '#b6ae98'], [1, '#c8c0aa']], 1.2);
    const kerb = M.stone;
    const strip = (x0, z0, x1, z1, wd) => {
      const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
      K.frame(x0, 0, z0, ry);
      K.box(pave, L, 0.06, wd, L / 2, 0.0, wd / 2);
      K.box(kerb, L, 0.16, 0.22, L / 2, 0.0, wd + 0.11);
    };
    strip(-23, -12.9, -11.2, -12.2, 1.1);
    strip(-11.2, -11.2, 1.6, -11.0, 1.1);
    g.add(K.build(false, true));
  }
  // 左手前：広場の公園（芝と植え込み、低い石の縁と鉄の柵）
  {
    const R = rng(536);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(25.4, 16.6), (() => { const m = gravelMaterial(537, 8, 10, [[0, '#4c5e2e'], [0.5, '#64763a'], [1, '#7e8a48']]); m.roughness = 1; return m; })());
    grass.rotation.x = -Math.PI / 2; grass.position.set(-15.3, 0.012, 7.7); grass.receiveShadow = true; g.add(grass);
    const tuft = blades(3600, [-27.5, -2.8, -0.3, 16], 0.22, [0x5a7a2e, 0x6e8a36, 0x8a9a46, 0x4a6a2a], 538, { w: 0.014, lean: 0.7 }); g.add(tuft);
    const K = kit();
    // 縁石と、低い鉄の柵（鋳鉄の柱と横棒、上の槍先）
    const GX = -2.6, GZ = -0.6; // 公園の角
    K.box(M.stone, 0.25, 0.2, 16.6, GX, 0.1, GZ + 8.3); K.box(M.stone, 25.4, 0.2, 0.25, GX - 12.7, 0.1, GZ);
    for (let k = 0; k <= 16; k++) K.box(M.iron, 0.03, 0.75, 0.03, GX, 0.55, GZ + k);
    for (let k = 0; k <= 25; k++) K.box(M.iron, 0.03, 0.75, 0.03, GX - k, 0.55, GZ);
    for (const y of [0.4, 0.85]) { K.box(M.iron, 0.025, 0.025, 16.6, GX, y, GZ + 8.3); K.box(M.iron, 25.4, 0.025, 0.025, GX - 12.7, y, GZ); }
    for (let k = 0; k < 66; k++) K.box(M.iron, 0.012, 0.5, 0.012, GX, 0.62, GZ + k * 0.25);
    for (let k = 0; k < 101; k++) K.box(M.iron, 0.012, 0.5, 0.012, GX - k * 0.25, 0.62, GZ);
    g.add(K.build(false, true));
    // 植え込み（月桂樹や夾竹桃の茂み）
    for (let k = 0; k < 9; k++) {
      const x = -26 + R() * 22, z = 0.5 + R() * 15;
      const f = shrub(540 + k, 1.0 + R() * 0.8);
      f.position.set(x, 0, z); g.add(f);
    }
  }
  // 遠くの丘（モンマジュールの岩山）と、通りの奥の並木
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 12, 0, Math.PI * 2, 0, 0.3), new THREE.MeshStandardMaterial({ color: 0x9a9c80, roughness: 1 }));
  hill.position.set(45, -52, -118); hill.scale.set(2.0, 1, 0.5); g.add(hill);
  // 町の外：乾いた畑と牧草地が地平まで（地面の端を見せない）
  const outer = new THREE.Mesh(new THREE.CircleGeometry(420, 48), (() => { const m = gravelMaterial(539, 90, 90, [[0, '#8e8a62'], [0.5, '#a8a07a'], [1, '#bdb48e']]); return m; })());
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.08; g.add(outer);
  // 遠くの並木と防風の糸杉（霞のなかの濃い緑の塊。広葉樹は三つの塊を重ねる）
  {
    const R = rng(541), n = 120;
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: false }), n * 3);
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), cc = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, d = 92 + R() * 40, x = Math.cos(a) * d, z = Math.sin(a) * d - 15, cyp = R() < 0.35;
      const far = z < -50 && x > -50 && x < 90; // 画家の正面（通りの奥）は家並みが続くので木は置かない
      for (let k = 0; k < 3; k++) {
        const sx = cyp ? 1.1 : 2 + R() * 1.6, sy = cyp ? 5 + R() * 3 : 2.2 + R() * 1.5;
        const ox = cyp ? 0 : (R() - 0.5) * 3.5, oz = cyp ? 0 : (R() - 0.5) * 3.5;
        if (far || (cyp && k > 0)) mt.makeScale(0, 0, 0); else mt.compose(new THREE.Vector3(x + ox, sy * 0.9 + (cyp ? 0 : 1.2 + R()), z + oz), q, new THREE.Vector3(sx, sy, sx));
        mesh.setMatrixAt(i * 3 + k, mt);
        cc.setHSL(0.22 + R() * 0.05, 0.3, cyp ? 0.07 : 0.1 + R() * 0.05); mesh.setColorAt(i * 3 + k, cc);
      }
    }
    g.add(mesh);
  }
  return g;
}

/** 植え込みの茂み：小さな葉の板を楕円の中にたくさん */
let _leafTex = null;
function leafTexture() {
  if (_leafTex) return _leafTex;
  const R = rng(990);
  const [cv, x] = cnv(128, 128);
  for (let k = 0; k < 9; k++) {
    const px = 18 + R() * 92, py = 18 + R() * 92, s = 12 + R() * 9, a = R() * 6.28;
    x.save(); x.translate(px, py); x.rotate(a);
    x.fillStyle = ['#8a9a6a', '#a8b480', '#7a8c5a', '#c0c490'][k % 4];
    x.beginPath(); // 五つに裂けたプラタナスの葉
    for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI * 2, rr = s * (i % 2 ? 0.55 : 1); x.lineTo(Math.cos(t) * rr, Math.sin(t) * rr); }
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(60,70,40,0.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, s * 1.4); x.stroke();
    x.restore();
  }
  _leafTex = tex(cv);
  return _leafTex;
}
function leafCloud(seed, n, c, r, size, hue = [0.2, 0.06], light = [0.28, 0.22]) {
  const R = rng(seed);
  const mat = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  const geo = new THREE.PlaneGeometry(size, size);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const lobe = i % 5, lc = [[0, 0, 0], [-0.4, -0.15, 0.25], [0.35, -0.1, -0.2], [-0.15, 0.2, -0.35], [0.2, 0.22, 0.3]][lobe];
    let u, v, w; do { u = R() * 2 - 1; v = R() * 2 - 1; w = R() * 2 - 1; } while (u * u + v * v + w * w > 1);
    const k = 0.55 + 0.45 * Math.cbrt(R()), len = Math.hypot(u, v, w) || 1;
    p.set(c[0] + lc[0] * r[0] + (u / len) * k * r[0] * 0.8, c[1] + lc[1] * r[1] + (v / len) * k * r[1] * 0.8, c[2] + lc[2] * r[2] + (w / len) * k * r[2] * 0.8);
    e.set(R() * 6.28, R() * 6.28, R() * 6.28); q.setFromEuler(e);
    const s = 0.7 + R() * 0.6; sc.set(s, s, s);
    mt.compose(p, q, sc); mesh.setMatrixAt(i, mt);
    // 上の外側は日に明るく、内側と下は暗く
    const up = (p.y - c[1]) / r[1];
    col.setHSL(hue[0] + R() * hue[1], 0.32 + R() * 0.2, Math.max(0.08, light[0] + up * 0.08 + R() * light[1] * 0.5)); mesh.setColorAt(i, col);
  }
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.45 }); // 葉の形の影
  return mesh;
}
function shrub(seed, s) {
  const g = new THREE.Group();
  const m = leafCloud(seed, 260, [0, 0.7 * s, 0], [0.9 * s, 0.7 * s, 0.9 * s], 0.32, [0.22, 0.05], [0.16, 0.2]); m.castShadow = false; g.add(m);
  return g;
}

/** 荷車（シャレット）：二つの大きな木の車輪、荷台と横板、地面に下ろした梶棒 */
function cart() {
  const K = kit(), wood = new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x4a3c2e, roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.6, metalness: 0.5 });
  const V = (a, b, c) => new THREE.Vector3(a, b, c), rW = 0.75, tilt = 0.18; // 梶棒を下ろして前へ傾く
  for (const s of [-1, 1]) {
    K.geo(new THREE.TorusGeometry(rW, 0.05, 6, 28), dark, 0, rW, s * 0.85);
    K.geo(new THREE.TorusGeometry(rW - 0.02, 0.015, 4, 28), iron, 0, rW, s * 0.85 + s * 0.03);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; K.rod(wood, 0.022, V(0, rW, s * 0.85), V(Math.cos(a) * (rW - 0.04), rW + Math.sin(a) * (rW - 0.04), s * 0.85), 5); }
    K.cyl(dark, 0.1, 0.1, 0.3, 10, 0, rW, s * 0.85, Math.PI / 2, 0, 0);
  }
  K.cyl(iron, 0.04, 0.04, 1.9, 6, 0, rW, 0, Math.PI / 2, 0, 0);
  const bed = new THREE.Group(); // 荷台は車軸のまわりに傾ける
  const K2 = kit();
  K2.box(wood, 2.4, 0.06, 1.3, 0.2, 0.1, 0);
  for (const s of [-1, 1]) { K2.box(wood, 2.4, 0.35, 0.05, 0.2, 0.32, s * 0.65); for (let k = 0; k < 5; k++) K2.box(dark, 0.05, 0.4, 0.06, -0.9 + k * 0.55, 0.3, s * 0.66); }
  for (const s of [-1, 1]) K2.box(dark, 4.6, 0.09, 0.09, -0.6, 0.02, s * 0.5); // 梶棒
  const bg = K2.build(true, true); bg.position.set(0, rW + 0.05, 0); bg.rotation.z = tilt; bed.add(bg);
  const g = K.build(true, true); g.add(bed);
  return g;
}
/** 店の看板：濃い緑の板に金の文字 */
function signBoard(text, w) {
  const [c, x] = cnv(1024, 96);
  x.fillStyle = '#2e3a2a'; x.fillRect(0, 0, 1024, 96);
  x.strokeStyle = '#a8905a'; x.lineWidth = 3; x.strokeRect(8, 8, 1008, 80);
  x.fillStyle = '#d8c48a'; x.font = 'bold 56px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 512, 52);
  const R = rng(text.length); for (let k = 0; k < 400; k++) { x.fillStyle = 'rgba(200,190,160,0.15)'; x.fillRect(R() * 1024, R() * 96, 2 + R() * 6, 1); }
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.6 });
}

/* ---------- まわりの家並み（動かない） ---------- */
function townAround() {
  const K = kit(), W = M.walls;
  LOD = true;
  // 黄色い家の並びの左奥へ続く家
  row(K, -28.4, -13.3, 0.04, [
    { W: 6.0, D: 7, floors: [3.6, 3.1, 2.8], cols: 2, wall: W.grey, seed: 801, ground: 'door', doorCol: 0, pipe: 'R' },
    { W: 4.6, D: 7, floors: [3.6, 3.0], cols: 2, wall: W.ochre, seed: 802, ground: 'door', doorCol: 1 },
  ]);
  // 奥の高い家の後ろと左：屋根並み
  row(K, -21.2, -22, 0, [
    { W: 6.5, D: 4.5, floors: [3.6, 3.1, 2.9], cols: 3, wall: W.cream, seed: 803, ground: 'plain' },
    { W: 7.0, D: 4.5, floors: [3.7, 3.1, 3.0], cols: 3, wall: W.rose, seed: 804, ground: 'plain' },
    { W: 6.0, D: 4.5, floors: [3.6, 3.0], cols: 2, wall: W.grey, seed: 805, ground: 'plain' },
  ]);
  // モンマジュール通り：高架の向こうへ続く左右の家並み（低い家と倉庫）
  row(K, 4.6, -36, 1.43, [
    { W: 7, D: 6, floors: [3.6, 3.0], cols: 3, wall: W.cream, seed: 806, ground: 'door', doorCol: 1 },
    { W: 6, D: 6, floors: [3.5, 2.8], cols: 2, wall: W.ochre, seed: 807, ground: 'plain' },
    { W: 8, D: 6, floors: [4.2], cols: 3, wall: W.grey, seed: 808, ground: 'door', doorCol: 1 },
  ]);
  row(K, 16.5, -64, -1.71, [
    { W: 6, D: 6, floors: [3.6, 3.0], cols: 2, wall: W.rose, seed: 809, ground: 'door', doorCol: 0 },
    { W: 8, D: 6, floors: [4.0], cols: 3, wall: W.grey, seed: 823, ground: 'door', doorCol: 1 },
    { W: 7, D: 6, floors: [3.5, 2.9], cols: 3, wall: W.cream, seed: 810, ground: 'plain' },
  ]);
  // 右の家並みの先（通りの右側、画面の右の外へ）
  row(K, 25.4, -21.8, 0.3, [
    { W: 6.4, D: 7, floors: [3.6, 3.0], cols: 3, wall: W.grey, seed: 811, ground: 'door', doorCol: 1 },
    { W: 5.4, D: 7, floors: [3.5, 2.9], cols: 2, wall: W.cream, seed: 812, ground: 'plain' },
  ]);
  // 画家の背中側：広場を囲む家並み（見回したときに抜けないように）
  row(K, 26, 24, Math.PI, [
    { W: 7, D: 7, floors: [3.7, 3.1, 2.9], cols: 3, wall: W.cream, seed: 813, ground: 'door', doorCol: 1 },
    { W: 6, D: 7, floors: [3.6, 3.0], cols: 2, wall: W.ochre, seed: 814, ground: 'shop', doorCol: 0 },
    { W: 7.5, D: 7, floors: [3.8, 3.1, 3.0], cols: 3, wall: W.grey, seed: 815, ground: 'door', doorCol: 2 },
    { W: 6, D: 7, floors: [3.6, 3.0], cols: 2, wall: W.rose, seed: 816, ground: 'plain' },
    { W: 7, D: 7, floors: [3.7, 3.1], cols: 3, wall: W.cream, seed: 817, ground: 'door', doorCol: 1 },
    { W: 6.5, D: 7, floors: [3.6, 3.0, 2.8], cols: 3, wall: W.ochre, seed: 818, ground: 'plain' },
    { W: 6, D: 7, floors: [3.6, 3.0], cols: 2, wall: W.grey, seed: 819, ground: 'door', doorCol: 0 },
    { W: 6, D: 7, floors: [3.5, 3.0], cols: 2, wall: W.cream, seed: 820, ground: 'plain' },
  ]);
  row(K, 35, 3, -Math.PI / 2, [
    { W: 7, D: 7, floors: [3.6, 3.0], cols: 3, wall: W.rose, seed: 821, ground: 'door', doorCol: 1 },
    { W: 7, D: 7, floors: [3.6, 3.0, 2.8], cols: 3, wall: W.cream, seed: 822, ground: 'plain' },
  ]);
  LOD = false;
  return K.build(false, true);
}

/* ---------- ピース：家 ---------- */
/** 一軒を世界の位置に建てて、まとめる（ピースの原点は recenter で足もとの中央へ） */
function housePiece(x, z, ry, o, extra) {
  const K = kit();
  K.frame(x, 0, z, ry);
  const r = townhouse(K, o);
  if (extra) { K.frame(x, 0, z, ry); extra(K, r); }
  return K.build(true, true);
}
/** ヴニサック食堂の日よけ：桃色の縞の帆布（少したるむ）、波形の垂れ幕、鉄の腕木 */
function shopAwning(K, W) {
  const y0 = 3.15, out = 1.7, drop = 0.55, w = W - 0.8, x0 = 0.4;
  const geo = new THREE.PlaneGeometry(w, Math.hypot(out, drop), 16, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + w / 2) / w, v = 0.5 - p.getY(i) / Math.hypot(out, drop); p.setZ(i, -0.06 * Math.sin(v * Math.PI) * (0.6 + 0.4 * Math.abs(Math.sin(u * Math.PI * 4)))); }
  geo.computeVertexNormals();
  K.geo(geo, M.awning, x0 + w / 2, y0 - drop / 2, out / 2, -Math.PI / 2 + Math.atan2(drop, out), 0, 0);
  // 垂れ幕：半円の波を連ねる
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(w, 0); sh.lineTo(w, -0.18);
  const nw = 14; for (let k = nw; k > 0; k--) { const a = (k / nw) * w, b = ((k - 1) / nw) * w; sh.quadraticCurveTo((a + b) / 2, -0.42, b, -0.18); }
  sh.lineTo(0, 0);
  K.geo(new THREE.ShapeGeometry(sh, 4), M.awning, x0, y0 - drop, out + 0.01);
  const V = (a, b, c) => new THREE.Vector3(a, b, c);
  K.rod(M.iron, 0.02, V(x0, y0 - drop, out), V(x0 + w, y0 - drop, out), 6);
  for (const sx of [x0 + 0.05, x0 + w - 0.05]) { K.rod(M.iron, 0.018, V(sx, y0 - 0.9, 0.02), V(sx, y0 - drop, out), 6); K.rod(M.iron, 0.016, V(sx, y0 + 0.02, 0.02), V(sx, y0 - drop, out), 6); }
  K.box(M.shopWood, w + 0.1, 0.14, 0.14, x0 + w / 2, y0 + 0.05, 0.07);
}

/* ---------- ピース：鉄道橋（石のアーチの高架と、通りを渡る鉄の桁橋） ---------- */
let viaMats = null;
function viaductMats() {
  if (viaMats) return viaMats;
  const stone = ashlar(551, 2.2, ['#c8bea4', '#d4caae', '#bcb298', '#ddd4ba', '#c2b89c', '#b0a68c']);
  const ballast = gravelMaterial(553, 1, 1, [[0, '#6a665e'], [0.5, '#86827a'], [1, '#a29e94']]); ballast.userData.tile = 2.5;
  viaMats = {
    stone,
    cope: limestone(552, [[0, '#bcb49c'], [0.5, '#ccc4ac'], [1, '#dcd4bc']], 1.5),
    ballast,
    sleeper: new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x6a645c, roughness: 0.35, metalness: 0.85 }),
    girder: new THREE.MeshStandardMaterial({ color: 0x59625a, roughness: 0.65, metalness: 0.35 }), // 灰緑に塗った鉄
  };
  return viaMats;
}
/** 石の高架（x0〜x1）：アーチの開口をくりぬいた壁を押し出し、上に笠石・胸壁・砂利と線路。arches: アーチの開口 [cx, 半幅] の並び */
function stoneViaduct(K, x0, x1, arches, opt = {}) {
  const V = viaductMats(), top = RAIL - 0.75;
  const sh = new THREE.Shape(); sh.moveTo(x0, 0); sh.lineTo(x1, 0); sh.lineTo(x1, top); sh.lineTo(x0, top); sh.lineTo(x0, 0);
  for (const [cx, hw] of arches) {
    const hole = new THREE.Path(), sp = top - 1.1 - hw; // 起拱点の高さ
    hole.moveTo(cx - hw, 0); hole.lineTo(cx + hw, 0); hole.lineTo(cx + hw, sp); hole.absarc(cx, sp, hw, 0, Math.PI, false); hole.lineTo(cx - hw, 0);
    sh.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: VIA_W, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -VIA_W / 2);
  K.geo(geo, V.stone);
  // アーチの迫石の縁取りと、橋脚の水切りの段
  for (const [cx, hw] of arches) {
    const sp = top - 1.1 - hw;
    for (const s of [-1, 1]) K.geo(new THREE.TorusGeometry(hw + 0.2, 0.2, 4, 14, Math.PI), V.cope, cx, sp, s * (VIA_W / 2 + 0.02), 0, 0, 0);
    for (const s of [-1, 1]) K.box(V.cope, 0.5, 0.25, VIA_W + 0.24, cx + s * (hw + 0.25), sp, 0);
  }
  // 帯石・胸壁・笠石
  K.box(V.cope, x1 - x0, 0.3, VIA_W + 0.3, (x0 + x1) / 2, top - 0.15, 0);
  for (const s of [-1, 1]) { K.box(V.stone, x1 - x0, 0.85, 0.4, (x0 + x1) / 2, top + 0.42, s * (VIA_W / 2 - 0.05)); K.box(V.cope, x1 - x0, 0.12, 0.5, (x0 + x1) / 2, top + 0.9, s * (VIA_W / 2 - 0.05)); }
  track(K, x0, x1, top, opt.sleepers ?? true);
}
/** 線路：砂利の道床、枕木、二本のレール（複線） */
function track(K, x0, x1, top, sleepers = true) {
  const V = viaductMats();
  K.box(V.ballast, x1 - x0, 0.35, VIA_W - 0.8, (x0 + x1) / 2, top + 0.17, 0);
  for (const tz of [-TRACK_Z, TRACK_Z]) {
    if (sleepers) for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.75) K.box(V.sleeper, 0.24, 0.14, 2.5, x, top + 0.38, tz);
    for (const s of [-1, 1]) { K.box(V.rail, x1 - x0, 0.13, 0.07, (x0 + x1) / 2, RAIL - 0.065, tz + s * 0.72); K.box(V.rail, x1 - x0, 0.03, 0.14, (x0 + x1) / 2, RAIL - 0.115, tz + s * 0.72); }
  }
}
/** 鉄の桁橋：左右の格子桁（上下の弦材・縦の補剛材・斜めの格子）と横桁、床 */
function girderSpan(K, x0, x1) {
  const V = viaductMats(), top = RAIL - 0.75, gh = 1.9, L = x1 - x0, cx = (x0 + x1) / 2;
  for (const s of [-1, 1]) {
    const z = s * (VIA_W / 2 - 0.15);
    K.box(V.girder, L + 0.4, 0.14, 0.5, cx, top - 0.55, z); K.box(V.girder, L + 0.4, 0.14, 0.5, cx, top - 0.55 + gh, z);
    K.box(V.girder, L + 0.4, gh, 0.03, cx, top - 0.55 + gh / 2, z + s * 0.0); // 腹板の陰（奥の板）
    const nb = Math.round(L / 0.9);
    for (let k = 0; k <= nb; k++) K.box(V.girder, 0.1, gh, 0.22, x0 + (k * L) / nb, top - 0.55 + gh / 2, z + s * 0.05);
    for (let k = 0; k < nb; k++) {
      const a = new THREE.Vector3(x0 + (k * L) / nb, top - 0.5, z + s * 0.08), b = new THREE.Vector3(x0 + ((k + 1) * L) / nb, top - 0.6 + gh, z + s * 0.08);
      K.rod(V.girder, 0.035, a, b, 4); K.rod(V.girder, 0.035, new THREE.Vector3(a.x, b.y, a.z), new THREE.Vector3(b.x, a.y, a.z), 4);
    }
    for (let k = 0; k < Math.round(L / 0.25); k++) K.cyl(V.girder, 0.025, 0.025, 0.04, 6, x0 + k * 0.25, top - 0.55 + gh + 0.08, z, 0, 0, 0); // 鋲
  }
  for (let k = 0; k <= Math.round(L / 1.5); k++) K.box(V.girder, 0.25, 0.5, VIA_W - 0.3, x0 + (k * L) / Math.round(L / 1.5), top - 0.45, 0); // 横桁
  K.box(V.girder, L, 0.08, VIA_W - 0.3, cx, top - 0.18, 0);
  track(K, x0, x1, top, true);
}
/** 鉄道橋のピース：通りを渡る鉄の桁橋（局所座標：x は橋の向き、原点は桁橋の中央の地面） */
function viaductPiece() {
  const K = kit();
  girderSpan(K, -4.0, 4.0);
  return K.build(true, true);
}
/** 動かない高架の続き（左右へ長く）と電信柱 */
function viaductRest() {
  const K = kit(), V = viaductMats();
  const arches = (x0, x1) => { const a = []; for (let x = x0 + 2.1; x < x1 - 1.5; x += 4.0) a.push([x, 1.6]); return a; };
  const top = RAIL - 0.75;
  // 桁橋を受ける石の橋台
  for (const s of [-1, 1]) {
    const ax = s * 5.0;
    K.box(V.stone, 2.0, top, VIA_W + 0.4, ax, top / 2, 0);
    K.box(V.cope, 2.3, 0.3, VIA_W + 0.7, ax, top - 0.15, 0);
    K.box(V.cope, 2.2, 0.4, VIA_W + 0.6, ax, 0.2, 0);
    for (const z of [-1, 1]) { K.box(V.stone, 2.0, 0.85, 0.4, ax, top + 0.42, z * (VIA_W / 2 - 0.05)); K.box(V.cope, 2.0, 0.12, 0.5, ax, top + 0.9, z * (VIA_W / 2 - 0.05)); }
  }
  track(K, -6.0, -4.0, top); track(K, 4.0, 6.0, top);
  stoneViaduct(K, 6.0, 14.0, [[8.1, 1.6], [12.1, 1.6]]);
  stoneViaduct(K, -14.0, -6.0, [[-8.1, 1.6], [-12.1, 1.6]]);
  stoneViaduct(K, -70, -14, arches(-70, -14), { sleepers: false });
  stoneViaduct(K, 14, 90, arches(14, 90), { sleepers: false });
  // 線路わきの電信柱（木の柱と腕木、白い碍子）
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4a38, roughness: 0.9 }), ins = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.4 });
  for (let x = -60; x < 90; x += 18) {
    K.cyl(wood, 0.09, 0.12, 6, 6, x, RAIL + 2.7, VIA_W / 2 - 0.3);
    for (const y of [RAIL + 5.0, RAIL + 5.5]) { K.box(wood, 0.1, 0.1, 1.2, x, y, VIA_W / 2 - 0.3); for (const s of [-1, 1]) K.cyl(ins, 0.05, 0.05, 0.12, 6, x, y + 0.1, VIA_W / 2 - 0.3 + s * 0.5); }
  }
  const g = K.build(false, true);
  g.position.set(BR.x, 0, BR.z); g.rotation.y = BR.ry;
  return g;
}

/* ---------- ピース：汽車（PLM の旅客用機関車と炭水車、二軸の客車二両、白い煙） ---------- */
function makeTrain() {
  const K = kit(), V = (a, b, c) => new THREE.Vector3(a, b, c);
  const body = new THREE.MeshStandardMaterial({ color: 0x1e2a22, roughness: 0.38, metalness: 0.45 }); // 濃い緑に塗った鋼板
  const black = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5, metalness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0x7a2418, roughness: 0.5, metalness: 0.2 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc09a48, roughness: 0.25, metalness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.3, metalness: 0.9 });
  const coach = coachMaterial(561), roofM = new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.8 });
  const wheel = (x, r, z) => { K.cyl(black, r, r, 0.12, 20, x, r, z, Math.PI / 2, 0, 0); K.cyl(steel, r * 0.98, r * 0.98, 0.03, 20, x, r, z + Math.sign(z) * 0.065, Math.PI / 2, 0, 0); K.cyl(red, r * 0.25, r * 0.25, 0.16, 10, x, r, z, Math.PI / 2, 0, 0); };
  // 機関車（前は -x）：長い缶胴、煙室、背の高い煙突、蒸気ドームと砂箱、運転室
  const bx = -5.6;
  K.box(red, 0.3, 0.45, 2.7, bx - 3.0, 1.05, 0); // 前の緩衝梁
  for (const s of [-1, 1]) { K.cyl(steel, 0.17, 0.17, 0.35, 12, bx - 3.3, 1.05, s * 0.85, 0, 0, Math.PI / 2); K.cyl(black, 0.08, 0.08, 0.35, 8, bx - 3.05, 1.05, s * 0.85, 0, 0, Math.PI / 2); }
  K.box(black, 6.2, 0.35, 2.0, bx, 1.15, 0);                         // 台枠
  K.cyl(body, 0.68, 0.68, 4.2, 24, bx - 0.4, 2.35, 0, 0, 0, Math.PI / 2); // 缶胴
  for (let k = 0; k < 4; k++) K.cyl(brass, 0.7, 0.7, 0.05, 24, bx - 2.2 + k * 1.2, 2.35, 0, 0, 0, Math.PI / 2);
  K.cyl(black, 0.75, 0.75, 1.0, 24, bx - 2.6, 2.35, 0, 0, 0, Math.PI / 2);  // 煙室
  K.cyl(black, 0.62, 0.62, 0.06, 24, bx - 3.12, 2.35, 0, 0, 0, Math.PI / 2);
  K.cyl(black, 0.22, 0.2, 1.3, 16, bx - 2.6, 3.65, 0); K.cyl(black, 0.32, 0.22, 0.25, 16, bx - 2.6, 4.35, 0); // 煙突
  K.geo(new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass, bx - 0.6, 3.0, 0); K.cyl(brass, 0.36, 0.4, 0.25, 16, bx - 0.6, 3.0, 0); // 蒸気ドーム
  K.geo(new THREE.SphereGeometry(0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, bx + 0.6, 3.0, 0); K.cyl(body, 0.28, 0.3, 0.2, 14, bx + 0.6, 3.0, 0);
  K.cyl(brass, 0.06, 0.06, 0.45, 8, bx + 1.3, 3.2, 0.2); K.cyl(brass, 0.06, 0.06, 0.45, 8, bx + 1.3, 3.2, -0.2); // 安全弁
  for (const s of [-1, 1]) { K.box(black, 4.2, 0.05, 0.45, bx - 0.4, 1.55, s * 1.0); K.cyl(black, 0.3, 0.3, 1.2, 14, bx - 2.2, 1.35, s * 0.95, 0, 0, Math.PI / 2); } // 歩み板・シリンダー
  // 運転室：前の眼鏡板、屋根、横は開いている
  K.box(body, 0.1, 1.9, 2.3, bx + 2.0, 2.45, 0);
  for (const s of [-1, 1]) { K.box(body, 1.3, 1.1, 0.06, bx + 2.6, 1.9, s * 1.12); K.cyl(brass, 0.18, 0.18, 0.04, 14, bx + 2.0, 3.0, s * 0.6, 0, 0, Math.PI / 2); }
  K.box(body, 1.6, 0.08, 2.4, bx + 2.65, 3.45, 0);
  // 動輪三対と先輪、連結棒
  for (const s of [-1, 1]) {
    const z = s * 0.78;
    wheel(bx - 2.1, 0.55, z); for (let k = 0; k < 3; k++) wheel(bx - 0.6 + k * 1.75, 0.85, z);
    K.box(steel, 3.6, 0.1, 0.06, bx + 1.15, 0.85, s * 0.9);
    K.box(steel, 1.9, 0.1, 0.06, bx - 1.6, 1.0, s * 0.92);
  }
  // 炭水車：箱と石炭、三軸
  const tx = bx + 5.0;
  K.box(body, 3.6, 1.6, 2.4, tx, 2.0, 0); K.box(black, 3.8, 0.3, 2.2, tx, 1.05, 0);
  K.geo(new THREE.SphereGeometry(1.0, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), black, tx - 0.3, 2.8, 0, 0, 0, 0);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) wheel(tx - 1.2 + k * 1.2, 0.5, s * 0.78);
  // 客車二両：茶色のニス塗り、丸い屋根、緩衝器
  for (let c = 0; c < 2; c++) {
    const cx = tx + 4.8 + c * 5.9, Lc = 5.3;
    K.box(black, Lc, 0.3, 2.2, cx, 1.05, 0);
    K.box(coach, Lc - 0.04, 1.9, 2.6, cx, 2.15, 0);
    K.geo(new THREE.CylinderGeometry(1.5, 1.5, Lc + 0.1, 20, 1, false, -0.9, 1.8), roofM, cx, 2.1, 0, 0, 0, Math.PI / 2);
    for (const e of [-1, 1]) for (const s of [-1, 1]) K.cyl(steel, 0.14, 0.14, 0.3, 10, cx + e * (Lc / 2 + 0.15), 1.05, s * 0.85, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) for (const e of [-1, 1]) wheel(cx + e * 1.6, 0.5, s * 0.78);
    K.box(black, 0.15, 0.4, 0.15, cx - 1.0, 3.6, 0); // 屋根の灯火の煙突
  }
  const g = K.build(true, true);
  // 白い煙：煙突から後ろへ流れて上がり、ほどけていく（やわらかい塊をまとめて一つの形に）
  const R = rng(571), puffs = [];
  for (let k = 0; k < 30; k++) {
    const t = k / 29, r = 0.4 + t * 1.3;
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = 1 + 0.12 * Math.sin(x * 3 + k) * Math.sin(y * 2.6 + z * 2.1 + k * 0.7) + 0.05 * Math.sin(x * 7 + z * 5 + k); p.setXYZ(i, x * n * r, y * n * r * 0.75, z * n * r); }
    geo.translate(bx - 2.6 + t * 16 + (R() - 0.5) * 0.9, 4.6 + Math.sqrt(t) * 2.2 + t * t * 2.5 + (R() - 0.5) * 0.6, (R() - 0.5) * 1.0 - t * 1.5);
    puffs.push(geo);
  }
  const smokeGeo = mergeGeometries(puffs.map((gg) => { for (const k of Object.keys(gg.attributes)) if (!['position', 'normal'].includes(k)) gg.deleteAttribute(k); return gg; }));
  smokeGeo.computeVertexNormals();
  const smoke = new THREE.Mesh(smokeGeo, new THREE.MeshStandardMaterial({ color: 0xdfe2e6, roughness: 1, transparent: true, opacity: 0.58, depthWrite: false }));
  g.add(smoke);
  return g;
}

/* ---------- ピース：街灯・木・砂山・人 ---------- */
/** ガス灯：鋳鉄の柱（溝のある胴と台座）、梯子を掛ける横棒、四角い灯籠（ガラス・笠・冠） */
function makeLamp() {
  const K = kit(), iron = new THREE.MeshStandardMaterial({ color: 0x2c3430, roughness: 0.5, metalness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xd8dccc, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55 });
  K.cyl(iron, 0.2, 0.26, 0.5, 8, 0, 0.25, 0); K.cyl(iron, 0.16, 0.2, 0.3, 8, 0, 0.65, 0); K.cyl(iron, 0.22, 0.22, 0.06, 8, 0, 0.52, 0);
  K.cyl(iron, 0.075, 0.1, 2.4, 12, 0, 2.0, 0);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; K.box(iron, 0.02, 1.8, 0.02, Math.cos(a) * 0.088, 1.75, Math.sin(a) * 0.088); } // 胴の溝
  K.cyl(iron, 0.12, 0.08, 0.15, 10, 0, 3.25, 0);
  K.box(iron, 0.7, 0.04, 0.04, 0, 3.05, 0); for (const s of [-1, 1]) K.geo(new THREE.SphereGeometry(0.035, 8, 6), iron, s * 0.35, 3.05, 0); // 梯子掛け
  // 灯籠：下すぼまりの四角錐台
  const y = 3.6;
  K.cyl(iron, 0.07, 0.07, 0.2, 8, 0, 3.4, 0);
  K.box(iron, 0.26, 0.04, 0.26, 0, 3.5, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.rod(iron, 0.012, new THREE.Vector3(sx * 0.13, 3.5, sz * 0.13), new THREE.Vector3(sx * 0.21, 3.98, sz * 0.21), 4);
  K.box(iron, 0.44, 0.04, 0.44, 0, 3.99, 0);
  K.geo(new THREE.ConeGeometry(0.36, 0.26, 4, 1), iron, 0, 4.14, 0, 0, Math.PI / 4, 0);
  K.cyl(iron, 0.05, 0.07, 0.14, 8, 0, 4.32, 0); K.geo(new THREE.SphereGeometry(0.05, 8, 6), iron, 0, 4.42, 0);
  const g = K.build(true, true);
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.18, 0.47, 4, 1, true), glass); lan.rotation.y = Math.PI / 4; lan.position.y = y + 0.14; g.add(lan);
  const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xb09050, metalness: 0.8, roughness: 0.3 })); burner.position.y = 3.62; g.add(burner);
  return g;
}
/** 左の木：公園のプラタナス（まだらの樹皮、張り出した枝、九月の濃い葉） */
function planeTree() {
  const g = new THREE.Group();
  const bark = barkMaterial(265);
  const K = kit();
  K.cyl(bark, 0.26, 0.4, 4.6, 12, 0, 2.3, 0);
  K.cyl(bark, 0.42, 0.55, 0.4, 12, 0, 0.2, 0);
  const V = (a, b, c) => new THREE.Vector3(a, b, c);
  for (const [a, l, t] of [[0.3, 3.2, 0.75], [2.2, 3.0, 0.7], [4.0, 2.8, 0.8], [5.3, 2.4, 0.55], [1.2, 2.0, 0.3]]) {
    const b0 = V(0, 4.2, 0), b1 = V(Math.cos(a) * Math.sin(t) * l, 4.2 + Math.cos(t) * l, Math.sin(a) * Math.sin(t) * l);
    K.rod(bark, 0.14, b0, b1, 8);
    for (const da of [-0.5, 0.5]) K.rod(bark, 0.06, b1, V(b1.x + Math.cos(a + da) * 1.2, b1.y + 0.8, b1.z + Math.sin(a + da) * 1.2), 6);
  }
  g.add(K.build(true, true));
  g.add(leafCloud(264, 2200, [0, 7.3, 0], [3.6, 2.3, 3.4], 0.42, [0.2, 0.06], [0.22, 0.24]));
  return g;
}
/** 砂山：ガス管工事で掘り出した砂と砂利の山。崩れた裾と、かきとった跡、スコップや管 */
function sandPile(s, seed, extra) {
  const g = new THREE.Group();
  const R = rng(seed), ph = [R() * 6, R() * 6, R() * 6, R() * 6];
  const Rx = 2.5 * s, Rz = 2.1 * s, Hh = 1.15 * s;
  const geo = new THREE.PlaneGeometry(2 * Rx + 1.2, 2 * Rz + 1.2, 56, 48); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z / Rz, x / Rx);
    // 裾の線は波打ち、かきとった所は低い。頂は丸く、斜面は安息角に近い
    const edge = 1 + 0.1 * Math.sin(a * 3 + ph[0]) + 0.06 * Math.sin(a * 7 + ph[1]) + 0.03 * Math.sin(a * 15 + ph[2]);
    const d = Math.hypot(x / Rx, z / Rz) / edge;
    let h = d < 1 ? Hh * Math.pow(1 - Math.pow(d, 1.7), 0.85) : 0;
    h *= 1 - 0.25 * Math.max(0, Math.cos(a - ph[3])) * (1 - d); // 片側をスコップでかきとった跡
    h += 0.025 * Math.sin(x * 9 + ph[1]) * Math.sin(z * 8 + ph[2]) * Math.min(1, h * 4);
    p.setY(i, d < 1.08 ? Math.max(h, 0.012) : -0.03);
    uv.setXY(i, x / 1.6, z / 1.6);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, sandMaterial(seed + 3)); m.castShadow = true; m.receiveShadow = true; g.add(m);
  if (extra) extra(g, s);
  return g;
}
function shovel(g, s) {
  const K = kit(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.8 }), iron = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.6, metalness: 0.6 });
  const b = new THREE.Vector3(0.9 * s, 0.85 * s, 0.7 * s), t = new THREE.Vector3(1.3 * s, 0.85 * s + 1.15, 1.05 * s);
  K.rod(wood, 0.022, b, t, 8);
  K.box(iron, 0.26, 0.3, 0.02, b.x - 0.05, b.y - 0.12, b.z - 0.03, 0.3, 0.9, 0.35);
  g.add(K.build(true, true));
}
/** ガス管（鋳鉄の管）を二本、砂山のわきに */
function pipes(g, s) {
  const iron = new THREE.MeshStandardMaterial({ color: 0x5a4a3e, roughness: 0.8, metalness: 0.3 }); // 錆の出た鋳鉄
  const K = kit();
  for (const [x, z, ry] of [[2.6 * s + 0.4, 0.7, 1.2], [2.6 * s + 0.75, 0.2, 1.25]]) {
    K.cyl(iron, 0.11, 0.11, 2.4, 14, x, 0.11, z, 0, ry, Math.PI / 2);
    K.cyl(iron, 0.15, 0.15, 0.25, 14, x + Math.cos(ry) * 1.1, 0.15, z - Math.sin(ry) * 1.1, 0, ry, Math.PI / 2); // 受け口
  }
  g.add(K.build(true, true));
}

export async function buildWorldYellowHouse(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  makeMats(); viaMats = null;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(townAround());
  root.add(viaductRest());
  { const c = cart(); c.position.set(18.5, 0, -15.2); c.rotation.y = 2.6; root.add(c); }
  // 九月の午後の日差し：画家の左後ろの高い太陽が、広場に面した壁を照らす
  root.add(new THREE.HemisphereLight(0xbcd2f0, 0xb0a080, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.1); sun.position.set(-24, 34, 26); sun.target.position.set(2, 0, -12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 120 });
  root.add(sun, sun.target);

  const W = M.walls;
  // 右の家並み：広場の右の角から、モンマジュール通りに沿って右奥へ下がる
  const RY = 0.3, rdx = Math.cos(RY), rdz = -Math.sin(RY), R0 = [11.6, -17.5];
  const rightAt = (s) => [R0[0] + rdx * s, R0[1] + rdz * s];
  const H = (name, make, extra = {}) => ({ name, make, type: 'floor', pos: [0, 0, 0], rot: 0, r: 3.2, snapR: 1.6, recenter: true, ...extra });
  const trainPos = new THREE.Vector3(4.5, RAIL, TRACK_Z).applyAxisAngle(new THREE.Vector3(0, 1, 0), BR.ry).add(new THREE.Vector3(BR.x, 0, BR.z));
  // 奥の物から順に並べる（重なりの順番どおりに、一巡で続けて置ける）
  const defs = [
    { name: '鉄道橋', make: () => viaductPiece(), type: 'floor', pos: [BR.x, 0, BR.z], rot: BR.ry, r: 3, snapR: 2.4, recenter: true },
    { name: '汽車', make: () => makeTrain(), type: 'floor', pos: trainPos.toArray(), rot: BR.ry, r: 3, snapR: 2.2, scatterY: 0, needs: ['鉄道橋'] },
    H('右の家（3）', () => housePiece(...rightAt(9.4), RY, { W: 4.8, D: 5.5, floors: [3.6, 3.1], cols: 2, wall: W.rose, seed: 907, ground: 'door', doorCol: 1, pipe: 'L' })),
    H('右の家（2）', () => housePiece(...rightAt(4.9), RY, { W: 4.4, D: 5.5, floors: [3.6, 3.0], cols: 2, wall: W.grey, seed: 906, ground: 'shop', doorCol: 1, chimneys: 1 })),
    H('右の家（1）', () => housePiece(...rightAt(0), RY, { W: 4.8, D: 5.5, floors: [3.7, 3.1, 2.8], cols: 2, wall: W.ochre, seed: 905, ground: 'door', doorCol: 0, side: 'L', pipe: 'R' })),
    H('奥の高い家', () => housePiece(-1.6, -20.5, 0, { W: 6.6, D: 6.5, floors: [3.8, 3.2, 3.0, 2.7], cols: 3, wall: W.cream, seed: 904, ground: 'shop', doorCol: 2, shopCols: [0], quoins: true, chimneys: 2, side: 'R', pipe: 'R' }), { r: 3.6 }),
    H('ピンクの家', () => housePiece(-17.6, -12.4, 0.06, { W: 6.0, D: 6.5, floors: [3.6, 3.1], cols: 2, wall: W.rose, seed: 903, ground: 'door', doorCol: 0, chimneys: 1, pipe: 'R' })),
    H('日よけの店', () => housePiece(-11.4, -11.15, 0, { W: 6.4, D: 6.5, floors: [3.8, 3.2], cols: 3, wall: W.venissac, seed: 902, ground: 'shop', doorCol: 1, shopCols: [0, 2], chimneys: 1 }, (K) => { shopAwning(K, 6.4); K.geo(new THREE.PlaneGeometry(4.6, 0.42), signBoard('RESTAURANT', 4.6), 3.2, 3.48, 0.09); })),
    H('黄色い家', () => housePiece(-5.0, -11.0, 0, { W: 6.6, D: 7.5, floors: [3.8, 3.3], cols: 3, wall: W.yellow, shutter: M.green, doorMat: M.greenDoor, seed: 901, ground: 'door', doorCol: 1, bars: false, gshut: true, side: 'R', chimneys: 2, pipe: 'L', pitch: 0.28 })),
    { name: '右の人々', make: () => {
      const g = new THREE.Group();
      const a = personFigure(['#4a3a4a', '#2e2a30'], 1.62, { skirt: true, bonnet: '#ece6d8', apron: '#d8d0bc' }); g.add(a);
      const shawl = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.32, 18, 1, true), fabricMaterial('#e6dfcc', 0.9)); shawl.material.side = THREE.DoubleSide; shawl.position.y = 1.26; shawl.castShadow = true; a.add(shawl); // 白い肩掛け（フィシュ）
      const c = personFigure(['#7a4a3a', '#3a3430'], 1.08); c.position.set(0.55, 0, 0.2); g.add(c);
      const d = personFigure(['#3e5a82', '#4a4640'], 1.72, { hat: '#2a2622', pose: 'walk' }); d.position.set(2.2, 0, -0.9); d.rotation.y = 0.6; g.add(d); // 青い仕事着の男
      return g;
    }, type: 'floor', pos: [7.4, 0, -8.0], rot: -0.25, r: 1.3, snapR: 1.2 },
    { name: '道ゆく男', make: () => personFigure(['#3c3a38', '#2e2c2a'], 1.74, { hat: '#1c1c1e', pose: 'walk', beard: true }), type: 'floor', pos: [1.0, 0, -6.6], rot: -0.4, r: 0.4, snapR: 0.9 },
    { name: '右の砂山', make: () => sandPile(0.7, 582, pipes), type: 'floor', pos: [5.6, 0, -5.4], rot: -0.3, r: 1.8, snapR: 1.2 },
    { name: '左の砂山', make: () => sandPile(1.0, 581, shovel), type: 'floor', pos: [-2.4, 0, -3.4], rot: 0.4, r: 2.4, snapR: 1.2 },
    { name: '街灯', make: () => makeLamp(), type: 'floor', pos: [-7.4, 0, -5.2], rot: 0, r: 0.4, snapR: 1.0 },
    { name: '左の木', make: () => planeTree(), type: 'floor', pos: [-6.6, 0, 0.8], rot: 0, r: 1.6, snapR: 1.4 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(52, 91.5 / 72, 0.1, 400);
  cam.position.set(0.5, 1.8, 9); cam.lookAt(2.8, 4.0, -12); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x5d88c4);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    envScene: (() => { const sc = new THREE.Scene(); sc.add(skyDome([[0, '#2f5fae'], [0.42, '#6a92c8'], [0.5, '#b8c8d8'], [1, '#b4a888']], 531, {})); return sc; })(),
    envIntensity: 0.7,
    fog: new THREE.Fog(0xb8c8d8, 70, 280),
    bounds: { x0: -18, x1: 30, z0: -30, z1: 8 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => {
      // 家・橋・汽車（大きな物）は広場の右の空き地に、小さな物は手前の中ほどに散らす（黄色い家の前をふさがない）
      const big = ps.filter((p) => (p.r ?? 0) >= 3);
      scatterFloor(big, seed, { x0: 7, x1: 33, z0: -14, zMax: 4, gap: 0.8, minHome: 3 });
      scatterFloor(ps.filter((p) => !big.includes(p)), seed + 7, { x0: -1.5, x1: 11, z0: -8, zMax: 4.5, gap: 1.0, minHome: 3 });
    },
    aspect: 91.5 / 72, bg: 0x5d88c4, lift: 2, pivotDist: 10,
    camBox: { x0: -22, x1: 30, y0: 1.2, y1: 20, z0: -32, z1: 16 },
    freeTarget: new THREE.Vector3(0, 1.5, -6), playOffset: new THREE.Vector3(2, 7, 14), freeMaxDist: 30,
  };
}
