// 《夜のカフェテラス》（1888年、クレラー＝ミュラー美術館）を現実の夜の街角として3Dで作る（写実版）
// 舞台：アルルのフォルム広場。左に石灰塗りの三階建てのカフェ（大きな麻の日よけ・壁のガス灯・木のテラス）、
// 中央に石畳（敷石）の通りが奥の細い路地へ消え、右に夜の暗い家並み（鎧戸・鉄の手すりのバルコニー・瓦の軒）
// 動かない：石畳・カフェと家並み（窓・鎧戸・石の窓枠・軒蛇腹・瓦屋根・煙突）・奥の路地・星空
// 動かせる（ピース）：日よけ・テラスの床・ランタン・通りの奥の建物・テーブル3組・椅子3組・給仕・道ゆく人々・馬車・右の木
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, plasterMaterial, woodMaterial, glowSprite, personFigure, fabricMaterial, noiseCanvas, colorize, normalMap } from './world_common.js';

const CAFE_X = -4.2;   // カフェの壁（左）
const RIGHT_X = 6.5;   // 右の家並み
const FLOOR_Y = 0.15;  // テラスの床の上面
const TER = { x0: CAFE_X, x1: CAFE_X + 3.3, z0: 0.2, z1: -13.2 }; // テラスの範囲
const AWN = { out: 3.5, yWall: 4.2, drop: 1.25, z0: 0.6, z1: -13.6 }; // 日よけ：壁からの出・壁際の高さ・前の下がり
const LAN = { x: CAFE_X + 0.62, y: 3.05, z: -3.9 }; // 壁のガス灯

/* ---------- まとめて作る道具：同じ材質の部品を一つの形に（描く回数を減らす） ---------- */
/** 面の向きで、その場の大きさどおりに貼る（tile m で模様が一回り） */
function worldUV(geo, tile, ox = 0, oy = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, (u + ox) / tile, (v + oy) / tile);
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
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (mat.userData.tile) worldUV(g, mat.userData.tile, ox, 0); // 家ごとの向きで貼る（瓦の段が軒と平行になる）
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
/** 瓦屋根（丸瓦）：段ごとの影とムラ。夜はくすんだテラコッタ */
function tileMaterial(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#9a5634', '#a86440', '#8c4c2e', '#b07048', '#9e5a3a', '#7e4a30'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * 32;
    for (const dx of [0, -N]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px + dx, py, 25, 32);
      const g = hx.createLinearGradient(px + dx, 0, px + dx + 25, 0); g.addColorStop(0, '#303030'); g.addColorStop(0.5, '#f0f0f0'); g.addColorStop(1, '#303030');
      hx.fillStyle = g; hx.fillRect(px + dx, py, 25, 32);
      x.fillStyle = 'rgba(40,15,5,0.45)'; x.fillRect(px + dx, py, 1.5, 32); x.fillRect(px + dx, py + 29, 25, 3);
    }
  }
  for (let k = 0; k < 400; k++) { x.fillStyle = R() < 0.5 ? 'rgba(90,100,70,0.18)' : 'rgba(30,25,20,0.2)'; x.fillRect(R() * N, R() * N, 2 + R() * 6, 1 + R() * 3); } // 苔と煤
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.85 });
  m.userData.tile = 2.2; return m;
}
/** 石灰岩（窓枠・窓台・軒蛇腹） */
function limestone(seed, stops, tile = 2) {
  const R = rng(seed);
  const col = colorize(noiseCanvas(256, seed, [[4, 0.3], [16, 0.3], [64, 0.4]]), stops);
  const x = col.getContext('2d');
  for (let k = 0; k < 2500; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(50,45,35,0.12)'; x.fillRect(R() * 256, R() * 256, 1 + R() * 2, 1 + R() * 2); }
  const m = new THREE.MeshStandardMaterial({ map: tex(col), normalMap: normalMap(noiseCanvas(256, seed + 1, [[32, 0.5], [128, 0.5]]), 1.8), roughness: 0.9 });
  m.userData.tile = tile; return m;
}
/** 切石積み（腰の石・隅石） */
function ashlar(seed, tile = 2.6) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const base = ['#8e8676', '#9c9482', '#a8a08c', '#848070', '#b0a68e'];
  x.fillStyle = '#4a463e'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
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
  const m = new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.92 });
  m.userData.tile = tile; return m;
}
/** 鎧戸（ペルシエンヌ）：框と斜めの羽板、ペンキの剥げ */
function shutterMaterial(color, seed) {
  const W = 128, H = 256; const R = rng(seed);
  const [c, x] = cnv(W, H), [h, hx] = cnv(W, H);
  x.fillStyle = color; x.fillRect(0, 0, W, H); hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  for (let y = 12; y < H - 12; y += 8) {
    const g = x.createLinearGradient(0, y, 0, y + 8); g.addColorStop(0, 'rgba(255,255,240,0.22)'); g.addColorStop(0.6, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    x.fillStyle = g; x.fillRect(12, y, W - 24, 8);
    const gh = hx.createLinearGradient(0, y, 0, y + 8); gh.addColorStop(0, '#e8e8e8'); gh.addColorStop(1, '#181818'); hx.fillStyle = gh; hx.fillRect(12, y, W - 24, 8);
  }
  x.fillStyle = color; hx.fillStyle = '#c8c8c8';
  for (const [a, b, cw, ch] of [[0, 0, 12, H], [W - 12, 0, 12, H], [0, 0, W, 12], [0, H - 12, W, 12], [0, H / 2 - 5, W, 10]]) { x.fillRect(a, b, cw, ch); hx.fillRect(a, b, cw, ch); }
  x.strokeStyle = 'rgba(0,0,0,0.4)'; x.lineWidth = 1.5; x.strokeRect(12, 12, W - 24, H / 2 - 17); x.strokeRect(12, H / 2 + 5, W - 24, H / 2 - 17);
  for (let k = 0; k < 320; k++) { x.fillStyle = R() < 0.55 ? 'rgba(190,180,150,0.22)' : 'rgba(25,20,12,0.22)'; x.fillRect(R() * W, R() * H, 1 + R() * 5, 1 + R() * 2); }
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 3), roughness: 0.78 });
}
/** 灯りのついた部屋の窓：奥の暖かい光、両脇に寄せたカーテン、レース */
function litWindowMaterial(seed, k = 1.3) {
  const W = 64, H = 128; const R = rng(seed);
  const [c, x] = cnv(W, H);
  const g = x.createRadialGradient(W * (0.3 + R() * 0.4), H * 0.4, 3, W / 2, H * 0.5, H * 0.75);
  g.addColorStop(0, '#ffe0a0'); g.addColorStop(0.45, '#e89a48'); g.addColorStop(1, '#5a2a0c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 部屋の奥の家具の影
  x.fillStyle = 'rgba(40,15,5,0.5)'; x.fillRect(R() * 30, H * 0.62, 18 + R() * 20, H * 0.38);
  // レースの目
  for (let k2 = 0; k2 < 300; k2++) { x.fillStyle = 'rgba(255,245,220,0.16)'; x.fillRect(R() * W, R() * H, 1.2, 1.2); }
  // カーテンのひだ
  const cw = 12 + R() * 8;
  for (const s of [0, 1]) for (let i = 0; i < cw; i += 2) { x.fillStyle = (i / 2) % 2 ? 'rgba(255,210,150,0.35)' : 'rgba(90,30,10,0.55)'; x.fillRect(s ? W - i - 2 : i, 0, 2, H); }
  return new THREE.MeshStandardMaterial({ color: 0x140c06, emissive: 0xffffff, emissiveMap: tex(c), emissiveIntensity: k, roughness: 0.3 });
}
/** カフェの店内：ガスの灯り・鏡・カウンター・人影 */
function cafeInteriorMaterial(seed) {
  const W = 256, H = 256; const R = rng(seed);
  const [c, x] = cnv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f0b860'); g.addColorStop(0.45, '#ffd890'); g.addColorStop(1, '#a8601c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 奥の壁の鏡（金の額）
  for (let k = 0; k < 2; k++) { const mx = 20 + k * 120 + R() * 20; x.fillStyle = 'rgba(120,70,20,0.6)'; x.fillRect(mx, 40, 90, 80); x.fillStyle = 'rgba(255,240,200,0.5)'; x.fillRect(mx + 6, 46, 78, 68); }
  // ガス灯の玉
  for (let k = 0; k < 3; k++) { const lx = 40 + k * 88 + R() * 10, rg = x.createRadialGradient(lx, 30, 0, lx, 30, 34); rg.addColorStop(0, 'rgba(255,255,235,1)'); rg.addColorStop(1, 'rgba(255,230,160,0)'); x.fillStyle = rg; x.fillRect(lx - 34, 0, 68, 68); }
  // カウンターと、腰かけた客・立つ客の影
  x.fillStyle = 'rgba(70,30,8,0.75)'; x.fillRect(0, 165, W, 90);
  x.fillStyle = 'rgba(160,90,30,0.6)'; x.fillRect(0, 160, W, 8);
  for (let k = 0; k < 4; k++) { // 腰かけた客（肩から上）と小さな卓
    const px = 20 + R() * (W - 40), hy = 150 + R() * 14;
    x.fillStyle = 'rgba(45,20,8,0.62)'; x.beginPath(); x.ellipse(px, hy, 7, 8.5, 0, 0, 7); x.fill();
    x.beginPath(); x.moveTo(px - 16, 256); x.lineTo(px - 13, hy + 14); x.quadraticCurveTo(px, hy + 6, px + 13, hy + 14); x.lineTo(px + 16, 256); x.fill();
    x.fillStyle = 'rgba(60,28,10,0.55)'; x.fillRect(px + 18, 196, 30, 4); x.fillRect(px + 31, 200, 3, 56);
  }
  // 瓶の棚
  for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(${60 + R() * 80 | 0},${40 + R() * 60 | 0},20,0.7)`; x.fillRect(R() * W, 128 + R() * 10, 4, 20); }
  return new THREE.MeshStandardMaterial({ color: 0x140c06, emissive: 0xffffff, emissiveMap: tex(c), emissiveIntensity: 1.25, roughness: 0.25 });
}
/** 敷石（17〜25cmの石を横の列に並べ、目地の砂、すり減った丸み） */
function settMaterial(seed, rx, ry) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#2e2a24'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  const cols = ['#7a766e', '#6c6860', '#88827a', '#5e5a54', '#8e8676', '#76705e', '#545250', '#968c7a'];
  const rows = 18, rh = N / rows;
  const stone = (sx, sy, sw, sh, col) => {
    const r = Math.min(sw, sh) * (0.25 + R() * 0.2);
    const path = (ctx) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(sx, sy, sw, sh, r); else ctx.rect(sx, sy, sw, sh); };
    x.fillStyle = col; path(x); x.fill();
    const hg = hx.createRadialGradient(sx + sw / 2, sy + sh / 2, 0, sx + sw / 2, sy + sh / 2, Math.max(sw, sh) * 0.62);
    hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.6, '#c0c0c0'); hg.addColorStop(1, '#303030');
    hx.fillStyle = hg; path(hx); hx.fill();
  };
  for (let r = 0; r < rows; r++) {
    let px = -R() * 30; const y0 = r * rh + (R() - 0.5) * 1.5;
    while (px < N) {
      const w = rh * (0.95 + R() * 0.85);
      const sx = px + 1.6 + R() * 1.4, sw = w - 3.2 - R() * 1.8, sy = y0 + 1.5 + R() * 1.6, sh = rh - 3.2 - R() * 1.6;
      const col = cols[(R() * cols.length) | 0];
      stone(sx, sy, sw, sh, col);
      if (sx + sw > N) stone(sx - N, sy, sw, sh, col);
      // 石の表面のムラ（粒）
      for (let k = 0; k < 14; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,250,235,0.10)' : 'rgba(20,18,14,0.14)'; x.fillRect(sx + R() * sw, sy + R() * sh, 1 + R() * 3, 1 + R() * 2); }
      px += w;
    }
  }
  const n = colorize(noiseCanvas(N, seed + 2, [[8, 0.5], [32, 0.5]]), [[0, '#000000'], [1, '#ffffff']]);
  x.globalAlpha = 0.22; x.globalCompositeOperation = 'multiply'; x.drawImage(n, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  // すり減った石は少し艶がある
  const rough = colorize(noiseCanvas(N, seed + 4, [[4, 0.5], [16, 0.5]]), [[0, '#909090'], [1, '#e8e8e8']]);
  const rt = tex(rough, rx / 3, ry / 3); rt.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 4, rx, ry), normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.85, roughnessMap: rt });
}
/** 大理石（テーブルの天板）：白地に灰色の筋 */
function marbleMaterial(seed) {
  const N = 256; const R = rng(seed);
  const c = colorize(noiseCanvas(N, seed, [[4, 0.5], [16, 0.5]]), [[0, '#d8d4ca'], [1, '#f2efe6']]);
  const x = c.getContext('2d'); x.strokeStyle = 'rgba(120,115,110,0.35)';
  for (let k = 0; k < 7; k++) { x.lineWidth = 0.6 + R() * 1.4; let px = R() * N, py = R() * N; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 18; s++) { px += 6 + R() * 12; py += (R() - 0.5) * 18; x.lineTo(px, py); } x.stroke(); }
  return new THREE.MeshPhysicalMaterial({ map: tex(c), roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.15 });
}
/** 日よけの麻布：生成りを黄土で染めた厚い帆布、織り目と雨じみ */
function canvasMaterial(seed, band = false) {
  const W = 256, H = 256; const R = rng(seed);
  const c = colorize(noiseCanvas(W, seed, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#b88e4c'], [0.5, '#c8a05c'], [1, '#d6b070']]);
  const x = c.getContext('2d');
  for (let i = 0; i < W; i += 2) { x.fillStyle = 'rgba(80,50,20,0.06)'; x.fillRect(i, 0, 1, H); x.fillRect(0, i, W, 1); }
  for (let k = 0; k < 10; k++) { const g = x.createRadialGradient(R() * W, R() * H, 2, R() * W, R() * H, 30 + R() * 40); g.addColorStop(0, 'rgba(90,60,25,0.16)'); g.addColorStop(1, 'rgba(90,60,25,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  if (band) { x.fillStyle = 'rgba(70,40,18,0.65)'; x.fillRect(0, H * 0.12, W, H * 0.06); x.fillRect(0, H * 0.78, W, H * 0.04); }
  const m = fabricMaterial('#ffffff', 0.9); m.map = tex(c, band ? 6 : 1, band ? 1 : 4); m.side = THREE.DoubleSide; m.sheen = 0.3;
  // 帆布は薄く光を通す：下のガス灯と店の明かりが布ごしに透けて、外からもぼんやり暖かく見える
  m.emissive = new THREE.Color(0xc07a28); m.emissiveMap = m.map; m.emissiveIntensity = band ? 0.32 : 0.26;
  return m;
}
/** プラタナスの樹皮：はがれた斑 */
function barkMaterial(seed) {
  const c = colorize(noiseCanvas(256, seed, [[6, 0.5], [12, 0.3], [24, 0.2]]), [[0, '#4a4a3a'], [0.45, '#6a6650'], [0.55, '#9a9478'], [1, '#b8b096']]);
  return new THREE.MeshStandardMaterial({ map: tex(c, 1, 2), normalMap: normalMap(noiseCanvas(256, seed + 1, [[32, 0.5], [64, 0.5]]), 2, 1, 2), roughness: 0.9 });
}
function signMaterial() {
  const [c, x] = cnv(2048, 64);
  x.fillStyle = '#25321f'; x.fillRect(0, 0, 2048, 64);
  x.strokeStyle = '#b08a3a'; x.lineWidth = 3; x.strokeRect(6, 6, 2036, 52);
  x.fillStyle = '#d8b060'; x.font = 'bold 40px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const [px, t] of [[512, 'CAFÉ'], [1024, 'BILLARD'], [1536, 'CAFÉ']]) x.fillText(t, px, 34);
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.5 });
}

let M = null; // 材質のまとめ（build のたびに作る）
function makeMats() {
  const P = (stops, seed) => { const m = plasterMaterial(stops, seed, 1, 1, { cracks: 3 }); m.userData.tile = 5; return m; };
  const fixed = (o) => new THREE.MeshStandardMaterial(o);
  M = {
    walls: {
      cafe: P([[0, '#a88a50'], [0.5, '#bc9c5e'], [1, '#ccb070']], 701),  // 黄土の石灰塗り
      cream: P([[0, '#a69a80'], [0.5, '#b8ac92'], [1, '#c8bea4']], 702),
      grey: P([[0, '#8a8680'], [0.5, '#9a968e'], [1, '#aaa69c']], 703),
      rose: P([[0, '#9e8272'], [0.5, '#b09484'], [1, '#c0a694']], 704),
      ochre: P([[0, '#9e845a'], [0.5, '#b0966a'], [1, '#c0a87c']], 705),
    },
    stone: limestone(711, [[0, '#968e7c'], [0.5, '#aea692'], [1, '#c2baa4']]),
    ashlar: ashlar(712),
    tile: tileMaterial(713),
    frame: fixed({ color: 0xbcb4a4, roughness: 0.6 }),                 // 窓の框（白っぽいペンキ）
    glass: new THREE.MeshStandardMaterial({ color: 0x07090e, roughness: 0.08, metalness: 0.3 }),
    lit: [litWindowMaterial(721, 1.4), litWindowMaterial(722, 1.1), litWindowMaterial(723, 1.7)],
    cafeLit: cafeInteriorMaterial(724), cafeLit2: cafeInteriorMaterial(725),
    shutters: [shutterMaterial('#5c6c56', 731), shutterMaterial('#64747c', 732), shutterMaterial('#6a5240', 733), shutterMaterial('#4e6460', 734), shutterMaterial('#8a8676', 735)],
    door: woodMaterial('#5a3e2a', '#33241a', 741, 1, 1, 5, { roughness: 0.65, clearcoat: 0.15 }),
    shopWood: fixed({ color: 0x24301f, roughness: 0.45, metalness: 0.05 }), // 濃い緑に塗った店構え
    iron: fixed({ color: 0x18181a, roughness: 0.5, metalness: 0.6 }),
    zinc: fixed({ color: 0x5a5e62, roughness: 0.45, metalness: 0.7 }),
    pot: fixed({ color: 0x8a4a30, roughness: 0.85 }),
    sign: signMaterial(),
  };
  M.door.userData.tile = 1.4;
}

/* ---------- 町家：kit の局所座標で正面は z=0（+z 向き）、幅 x=0..W、奥行き z=-D ---------- */
/** 鎧戸2枚：a=0 で閉じ、a=π で壁に開ききる（蝶番は開口の両脇） */
function leaves(K, mat, xL, xR, yb, yt, a) {
  const lw = (xR - xL) / 2, h = yt - yb, cy = (yb + yt) / 2, hz = 0.075;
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
/** 小さなバルコニー：石の床板と持ち送り、鋳鉄の手すり（縦の桟と輪の飾り） */
function balcony(K, cx, y, w) {
  const bw = w + 0.7, dp = 0.62, iron = M.iron, rz = dp - 0.05;
  K.box(M.stone, bw, 0.12, dp, cx, y - 0.02, dp / 2);
  for (const s of [-1, 1]) { K.box(M.stone, 0.12, 0.3, 0.45, cx + s * (bw / 2 - 0.15), y - 0.22, 0.22); K.box(M.stone, 0.12, 0.12, 0.2, cx + s * (bw / 2 - 0.15), y - 0.42, 0.1); }
  const ry = y + 0.04, top = ry + 0.95;
  K.box(iron, bw, 0.035, 0.05, cx, top, rz); K.box(iron, bw, 0.025, 0.025, cx, ry + 0.1, rz); K.box(iron, bw, 0.02, 0.02, cx, top - 0.16, rz);
  const nb = Math.round(bw / 0.11);
  for (let k = 0; k <= nb; k++) K.box(iron, 0.016, 0.95, 0.016, cx - bw / 2 + 0.03 + k * (bw - 0.06) / nb, ry + 0.475, rz);
  for (const s of [-1, 1]) {
    const sx = cx + s * (bw / 2 - 0.03);
    K.box(iron, 0.05, 0.035, rz, sx, top, rz / 2);
    for (let k = 0; k < 5; k++) K.box(iron, 0.016, 0.95, 0.016, sx, ry + 0.475, 0.05 + k * (rz - 0.05) / 5);
    K.geo(new THREE.TorusGeometry(0.09, 0.008, 4, 16), iron, cx + s * 0.13, top - 0.3, rz);
  }
  K.geo(new THREE.TorusGeometry(0.12, 0.009, 4, 18), iron, cx, top - 0.3, rz);
}

function opening(K, op, shut, R, o) {
  const { xL, xR, yb, yt, cx, w, kind } = op, h = yt - yb, cy = (yb + yt) / 2, gz = -0.25;
  if (kind === 'win' || kind === 'bal' || kind === 'gwin') {
    // 石の額縁（両脇・まぐさ・要石）と窓台
    K.box(M.stone, 0.13, h + 0.14, 0.09, xL - 0.065, cy + 0.07, 0.0);
    K.box(M.stone, 0.13, h + 0.14, 0.09, xR + 0.065, cy + 0.07, 0.0);
    K.box(M.stone, w + 0.26, 0.17, 0.1, cx, yt + 0.085, 0.005);
    if (o.keystone) K.box(M.stone, 0.2, 0.26, 0.13, cx, yt + 0.1, 0.02);
    if (kind !== 'bal') K.box(M.stone, w + 0.36, 0.08, 0.22, cx, yb - 0.04, 0.07);
    const lit = kind !== 'gwin' && R() < (o.lit ?? 0.22);
    K.geo(new THREE.PlaneGeometry(w, h), lit ? M.lit[(R() * 3) | 0] : M.glass, cx, cy, gz);
    casement(K, cx, cy, w, h, gz + 0.03, kind === 'bal' ? 4 : 3);
    // 鎧戸：夜は閉めた家が多い。灯りの窓は開けている
    const r = R(), a = lit ? Math.PI - 0.15 - R() * 0.5 : r < 0.55 ? 0.0 : r < 0.8 ? Math.PI - 0.08 : 0.5 + R() * 1.2;
    if (kind !== 'gwin') leaves(K, shut, xL, xR, yb, yt, a);
    if (kind === 'bal') balcony(K, cx, yb - 0.04, w);
    if (kind === 'gwin') for (let k = 1; k < 7; k++) K.cyl(M.iron, 0.011, 0.011, h + 0.04, 5, xL + (k * w) / 7, cy, -0.03); // 一階の窓の鉄格子
    if (kind === 'gwin') K.box(M.iron, w, 0.02, 0.03, cx, cy, -0.03);
  } else if (kind === 'door') {
    // 戸口：石の枠と要石、羽目板の両開き戸、上の明かり取り、石の段
    for (const s of [-1, 1]) K.box(M.stone, 0.22, h + 0.3, 0.1, cx + s * (w / 2 + 0.11), cy + 0.15, 0.0);
    K.box(M.stone, w + 0.44, 0.3, 0.12, cx, yt + 0.15, 0.01); K.box(M.stone, 0.26, 0.38, 0.16, cx, yt + 0.12, 0.03);
    const dh = h - 0.55;
    K.box(M.door, w, dh, 0.08, cx, yb + dh / 2, -0.2);
    for (const s of [-1, 1]) for (const fy of [0.28, 0.72]) K.box(M.door, w / 2 - 0.2, dh * 0.36, 0.03, cx + s * w / 4, yb + dh * fy, -0.15);
    K.box(M.door, 0.03, dh, 0.1, cx, yb + dh / 2, -0.19);
    K.box(M.door, w, 0.08, 0.1, cx, yb + dh + 0.04, -0.2);
    K.geo(new THREE.PlaneGeometry(w, 0.5), R() < 0.35 ? M.lit[0] : M.glass, cx, yt - 0.25, -0.26);
    for (let k = -1; k <= 1; k++) K.box(M.iron, 0.02, 0.5, 0.02, cx + k * w / 4, yt - 0.25, -0.22, 0, 0, k * 0.4);
    K.geo(new THREE.SphereGeometry(0.03, 8, 6), M.zinc, cx + 0.1, yb + 1.05, -0.14);
    K.box(M.stone, w + 0.5, 0.14, 0.38, cx, 0.07, 0.19);
  } else if (kind === 'shop') {
    // 店：閉店後は板戸を立てる。灯りの店は硝子越しに明るい
    K.box(M.shopWood, w + 0.3, 0.3, 0.12, cx, yt + 0.15, 0.04);
    for (const s of [-1, 1]) K.box(M.shopWood, 0.15, h, 0.1, cx + s * (w / 2 + 0.075), cy, 0.02);
    if (op.lit) {
      K.box(M.shopWood, w, 0.6, 0.08, cx, yb + 0.3, -0.2);
      K.geo(new THREE.PlaneGeometry(w, h - 0.6), M.lit[2], cx, cy + 0.3, -0.24);
      K.box(M.shopWood, 0.06, h - 0.6, 0.08, cx, cy + 0.3, -0.2); K.box(M.shopWood, w, 0.05, 0.08, cx, yt - 0.4, -0.2);
    } else {
      for (let k = 0; k < Math.round(w / 0.24); k++) K.box(M.door, w / Math.round(w / 0.24) - 0.012, h, 0.05, xL + (k + 0.5) * w / Math.round(w / 0.24), cy, -0.12);
      K.box(M.iron, w + 0.1, 0.05, 0.04, cx, cy, -0.07);
    }
  } else if (kind === 'bay') {
    // カフェの店構え：腰板・大きな硝子・欄間、灯りのともった店内
    const sw = M.shopWood, gb = op.door ? 0.02 : 0.75, top = yt;
    if (!op.door) K.box(sw, w, 0.75, 0.1, cx, 0.375, -0.2);
    K.geo(new THREE.PlaneGeometry(w, top - gb), op.alt ? M.cafeLit2 : M.cafeLit, cx, (gb + top) / 2, -0.26);
    K.box(sw, w, 0.07, 0.08, cx, gb, -0.21); K.box(sw, w, 0.07, 0.08, cx, top - 0.6, -0.21);
    K.box(sw, 0.06, top - gb, 0.08, cx, (gb + top) / 2, -0.21);
    if (op.door) { K.box(M.stone, w + 0.2, 0.06, 0.4, cx, 0.03, -0.08); for (const s of [-1, 1]) K.box(sw, 0.06, top - 0.6, 0.08, cx + s * w / 4, (top - 0.6) / 2, -0.21); }
    else for (const s of [-1, 1]) K.box(sw, 0.04, top - 0.6 - gb, 0.06, cx + s * w / 4, (gb + top - 0.6) / 2, -0.21);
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
/**
 * 町家一軒。o = { W, D, floors:[各階の高さ], cols, wall, shutter, seed, lit, balcony:[階], balCols, ground:'door'|'shop'|'cafe'|'plain', doorCol, litShop, quoins, keystone, chimneys }
 */
function townhouse(K, o) {
  const R = rng(o.seed);
  const { W, D = 9, floors, cols: n, wall } = o;
  const H = floors.reduce((a, b) => a + b, 0), t = 0.32;
  const shut = o.shutter ?? M.shutters[(R() * M.shutters.length) | 0];
  K.box(wall, W, H, D - t, W / 2, H / 2, -t - (D - t) / 2); // 本体
  let y0 = 0;
  floors.forEach((fh, f) => {
    const y1 = y0 + fh, top = f === floors.length - 1;
    const ops = [];
    if (f === 0 && o.ground === 'cafe') {
      for (let k = 0; k < n; k++) ops.push({ kind: 'bay', cx: (k + 0.5) * W / n, w: W / n - 0.34, yb: 0, yt: 3.35, door: (o.cafeDoors ?? []).includes(k), alt: k % 2 });
    } else for (let k = 0; k < n; k++) {
      const cx = (k + 0.5) * W / n;
      if (f === 0) {
        if (k === o.doorCol) ops.push({ kind: 'door', cx, w: 1.3, yb: 0.14, yt: Math.min(fh - 0.55, 3.1) });
        else if (o.ground === 'shop') ops.push({ kind: 'shop', cx, w: Math.min(2.3, W / n - 0.7), yb: 0.14, yt: Math.min(fh - 0.6, 2.9), lit: (o.litShop ?? []).includes(k) });
        else if (o.ground !== 'plain' || R() < 0.7) ops.push({ kind: 'gwin', cx, w: 0.85, yb: 1.15, yt: 2.5 });
      } else {
        const bal = (o.balcony ?? []).includes(f) && (!o.balCols || o.balCols.includes(k));
        ops.push({ kind: bal ? 'bal' : 'win', cx, w: top ? 0.8 : 0.9, yb: y0 + (bal ? 0.04 : top ? 0.75 : 0.85), yt: y1 - (top ? 0.5 : 0.6) });
      }
    }
    for (const op of ops) { op.xL = op.cx - op.w / 2; op.xR = op.cx + op.w / 2; }
    skin(K, wall, W, t, y0, y1, ops);
    if (f > 0) K.box(M.stone, W, 0.14, 0.08, W / 2, y0 + 0.02, 0.02); // 階を分ける石の帯
    for (const op of ops) opening(K, op, shut, R, o);
    if (f === 0 && o.ground !== 'cafe') {
      // 腰の切石（戸口のところは切る）
      let xc = 0;
      for (const op of [...ops].filter((p) => p.yb < 0.7).sort((a, b) => a.xL - b.xL)) { K.box(M.ashlar, op.xL - xc - (op.kind === 'door' ? 0.22 : 0.15), 0.7, 0.06, (xc + op.xL - (op.kind === 'door' ? 0.22 : 0.15)) / 2, 0.35, 0.03); xc = op.xR + (op.kind === 'door' ? 0.22 : 0.15); }
      K.box(M.ashlar, W - xc, 0.7, 0.06, (xc + W) / 2, 0.35, 0.03);
    }
    y0 = y1;
  });
  // 隅石
  if (o.quoins) for (const sx of [0.25, W - 0.25]) for (let k = 0; k * 0.36 < H - 0.6; k++) K.box(M.ashlar, k % 2 ? 0.5 : 0.32, 0.34, 0.05, sx + (k % 2 ? (sx < 1 ? 0.09 : -0.09) : 0), 0.7 + k * 0.36 + 0.17, 0.025);
  // 軒蛇腹（石の段）と、瓦を重ねた軒（ジェノワーズ）
  K.box(M.stone, W, 0.12, 0.14, W / 2, H - 0.34, 0.07);
  K.box(M.stone, W, 0.16, 0.24, W / 2, H - 0.2, 0.12);
  K.box(M.tile, W + 0.04, 0.1, 0.38, W / 2, H - 0.07, 0.19);
  K.box(M.tile, W + 0.08, 0.1, 0.52, W / 2, H + 0.03, 0.26);
  for (let k = 0; k < Math.floor(W / 0.2); k++) K.geo(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6, 1, false, 0, Math.PI), M.tile, 0.1 + k * 0.2, H - 0.13, 0.36, Math.PI / 2, 0, 0); // 丸瓦の小口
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
    const cx = W * (0.2 + 0.6 * (nc === 1 ? R() : k / (nc - 1))), cz = -D / 2 + (R() - 0.5) * 2, ch = Yr - H + 1.1 + R() * 0.6;
    K.box(wall, 0.72, ch, 0.52, cx, H + ch / 2, cz);
    K.box(M.stone, 0.86, 0.1, 0.66, cx, H + ch + 0.05, cz);
    for (const s of [-1, 1]) K.cyl(M.pot, 0.09, 0.11, 0.35, 8, cx + s * 0.17, H + ch + 0.27, cz);
  }
  // 雨樋の縦管（亜鉛）
  if (o.pipe) { K.cyl(M.zinc, 0.05, 0.05, H, 8, o.pipe === 'L' ? 0.12 : W - 0.12, H / 2, 0.08); K.box(M.zinc, 0.16, 0.25, 0.16, o.pipe === 'L' ? 0.12 : W - 0.12, H - 0.45, 0.1); }
  return H;
}
/** 家並み：左端から順に建てる。frame(x,z,ry) は左端の地面の点 */
function row(K, x, z, ry, dir, houses, out = null, receive = true) {
  let s = 0;
  for (const h of houses) {
    const dx = dir[0] * s, dz = dir[1] * s;
    K.frame(x + dx, 0, z + dz, ry, s * 1.7);
    townhouse(K, h);
    if (out) out.add(K.build(false, receive)); // 一軒ずつ別の形に（手前から順に描けて、重ね塗りが減る）
    s += h.W;
  }
}

/* ---------- 動かない土地：石畳の通り・建物・星空 ---------- */
function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#040a26'], [0.2, '#0a1850'], [0.42, '#16286c'], [0.5, '#22346e'], [0.56, '#141a30'], [1, '#08080c']], 251, {}));
  // 星：画面の上で1〜2画素の点（空のドームに描くと拡大されてぼやけるので、点で置く）
  {
    const R0 = rng(250), n = 1800, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = R0() * Math.PI * 2, el = Math.asin(0.06 + R0() * 0.94), r = 150;
      pos.set([Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r], i * 3);
      const b = 0.25 + Math.pow(R0(), 3) * 0.9; c.setHSL(0.1 + R0() * 0.5, 0.25, b); col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true }));
    g.add(pts);
  }
  // 大きく光る星（金星や一等星）
  const R = rng(252);
  for (let k = 0; k < 18; k++) {
    const x = (R() - 0.35) * 70, y = 26 + R() * 40, z = -70 - R() * 20, s = R() * R();
    if (s > 0.35) { const a = glowSprite(0xfff0c8, 2.5 + s * 3, 0.12 + s * 0.12); a.position.set(x, y, z); g.add(a); }
    const c = glowSprite(0xffffff, 0.14 + s * 0.3, 1); c.position.set(x, y, z + 0.5); g.add(c);
  }
  for (let k = 0; k < 50; k++) { const c = glowSprite(R() < 0.7 ? 0xffffff : 0xffe8c0, 0.08 + R() * 0.1, 0.5 + R() * 0.5); c.position.set((R() - 0.4) * 110, 16 + R() * 60, -75 - R() * 15); g.add(c); }
  // 石畳の通り（敷石）
  const street = new THREE.Mesh(new THREE.PlaneGeometry(64, 110), settMaterial(253, 64 / 2.4, 110 / 2.4));
  street.rotation.x = -Math.PI / 2; street.position.set(1, 0, -28); street.receiveShadow = true; g.add(street);

  const K = kit();
  const W = M.walls, sh = M.shutters;
  // 左：カフェの建物（店構えは7つの間口）と、その先の家
  K.frame(CAFE_X, 0, 6.0, Math.PI / 2);
  townhouse(K, { W: 19.6, D: 11, floors: [4.4, 3.3, 3.1, 2.6], cols: 7, wall: W.cafe, shutter: sh[0], seed: 801, lit: 0.35, ground: 'cafe', cafeDoors: [2, 5], balcony: [1], balCols: [1, 3, 5], keystone: true, chimneys: 3, pipe: 'R' });
  // 店の看板（帯）と、その上の小さな軒
  K.box(M.shopWood, 19.6, 0.62, 0.14, 9.8, 3.72, 0.1);
  K.geo(new THREE.PlaneGeometry(19.4, 0.56), M.sign, 9.8, 3.72, 0.175);
  K.box(M.shopWood, 19.8, 0.1, 0.3, 9.8, 4.08, 0.15);
  for (let k = 0; k <= 7; k++) { const px = k * 19.6 / 7; K.box(M.shopWood, 0.34, 3.4, 0.14, px, 1.7, 0.07); K.box(M.shopWood, 0.44, 0.14, 0.2, px, 3.35, 0.1); K.box(M.shopWood, 0.42, 0.2, 0.18, px, 0.1, 0.09); }
  g.add(K.build(false, true));
  row(K, CAFE_X, -13.6, Math.PI / 2, [0, -1], [
    { W: 7.4, D: 10, floors: [3.8, 3.1, 3.0, 2.6], cols: 3, wall: W.cream, seed: 811, ground: 'door', doorCol: 1, balcony: [1], balCols: [1], lit: 0.3, pipe: 'L' },
    { W: 9.0, D: 10, floors: [4.0, 3.2, 3.0], cols: 4, wall: W.ochre, seed: 812, ground: 'shop', doorCol: 3, quoins: true, lit: 0.2 },
  ], g, false);
  // 右：夜の暗い家並み（奥から手前へ）
  row(K, RIGHT_X, -30, -Math.PI / 2, [0, 1], [
    { W: 7.0, D: 9, floors: [3.9, 3.1, 3.0, 2.7], cols: 3, wall: W.grey, seed: 821, ground: 'door', doorCol: 0, balcony: [1], lit: 0.3, keystone: true },
    { W: 6.0, D: 9, floors: [3.7, 3.0, 2.8], cols: 2, wall: W.rose, seed: 822, ground: 'shop', doorCol: 1, lit: 0.25, pipe: 'R' },
    { W: 8.2, D: 10, floors: [4.2, 3.3, 3.1, 3.0, 2.6], cols: 4, wall: W.cream, seed: 823, ground: 'shop', doorCol: 0, litShop: [1, 2], balcony: [1, 2], balCols: [1, 2], lit: 0.28, quoins: true, keystone: true },
    { W: 5.4, D: 9, floors: [3.8, 3.0, 2.9], cols: 2, wall: W.ochre, seed: 824, ground: 'door', doorCol: 1, lit: 0.2, pipe: 'L' },
    { W: 6.6, D: 9, floors: [3.9, 3.2, 3.0, 2.6], cols: 3, wall: W.grey, seed: 825, ground: 'shop', doorCol: 2, balcony: [1], balCols: [1], lit: 0.3 },
    { W: 6.0, D: 9, floors: [3.8, 3.0, 2.8], cols: 2, wall: W.rose, seed: 826, ground: 'door', doorCol: 0, lit: 0.2 },
    { W: 5.6, D: 9, floors: [3.9, 3.1, 3.0, 2.6], cols: 2, wall: W.ochre, seed: 827, ground: 'shop', doorCol: 1, lit: 0.25 },
  ], g, false);
  // 画家の背中側：広場を囲む家並み（見回したときに抜けないように）
  row(K, CAFE_X, 13.6, Math.PI / 2, [0, -1], [
    { W: 7.6, D: 9, floors: [3.8, 3.1, 3.0, 2.6], cols: 3, wall: W.cream, seed: 828, ground: 'door', doorCol: 1, balcony: [1], balCols: [1], lit: 0.3 },
  ], g, false);
  row(K, RIGHT_X + 1.2, 14.8, Math.PI, [-1, 0], [
    { W: 6.2, D: 9, floors: [3.9, 3.2, 3.0], cols: 3, wall: W.grey, seed: 829, ground: 'shop', doorCol: 0, lit: 0.3 },
    { W: 7.4, D: 9, floors: [4.0, 3.2, 3.1, 2.7], cols: 3, wall: W.rose, seed: 830, ground: 'door', doorCol: 1, balcony: [1], lit: 0.3, quoins: true },
  ], g, false);
  // 奥の路地（通りの奥の建物の向こうへ細く続く）
  row(K, 0.8, -39.4, Math.PI / 2, [0, -1], [
    { W: 9, D: 6, floors: [3.6, 3.0, 2.9, 2.6], cols: 3, wall: W.grey, seed: 831, ground: 'door', doorCol: 1, lit: 0.2 },
    { W: 9, D: 6, floors: [3.6, 3.0, 2.8], cols: 3, wall: W.cream, seed: 832, ground: 'plain', lit: 0.15 },
  ], g, false);
  row(K, 3.8, -57.4, -Math.PI / 2, [0, 1], [
    { W: 9, D: 6, floors: [3.6, 3.0, 2.9], cols: 3, wall: W.rose, seed: 833, ground: 'door', doorCol: 0, lit: 0.25 },
    { W: 9, D: 6, floors: [3.8, 3.1, 2.9, 2.6], cols: 3, wall: W.ochre, seed: 834, ground: 'shop', doorCol: 2, lit: 0.2, balcony: [1] },
  ], g, false);
  K.frame(-1.5, 0, -57.4, 0);
  townhouse(K, { W: 7, D: 8, floors: [3.8, 3.1, 3.0, 2.7], cols: 3, wall: W.cream, seed: 835, ground: 'door', doorCol: 1, lit: 0.45, keystone: true });
  g.add(K.build(false, false)); // 建物は影を落とさない（ガス灯の影の計算を軽く）

  // 灯り：カフェの店内からこぼれる光、右の店の灯り、路地の奥の窓
  const spill = new THREE.PointLight(0xffb868, 22, 16, 2); spill.position.set(CAFE_X + 0.9, 2.9, -7.5); g.add(spill);
  // 日よけの上の壁と右の家並みの一階を照らす広場の光（照り返し）
  const bounce = new THREE.PointLight(0xffc070, 9, 18, 2); bounce.position.set(1.0, 6.0, -8); g.add(bounce);
  return g;
}

/* ---------- ピース ---------- */
/** 日よけ：麻の帆布（骨の間で少したるむ）、波形の垂れ幕、鉄の腕木と前の竿 */
function awning() {
  const g = new THREE.Group();
  const cloth = canvasMaterial(601), band = canvasMaterial(602, true);
  const len = AWN.z0 - AWN.z1, nb = 6, bay = len / nb;
  const yAt = (u) => AWN.yWall - AWN.drop * (u / AWN.out);
  const geo = new THREE.PlaneGeometry(AWN.out, len, 12, 72);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + AWN.out / 2, v = p.getY(i) + len / 2;
    const fr = (v / bay) % 1, sag = Math.sin(Math.PI * fr) * 0.07 * Math.sin(Math.PI * Math.min(1, u / AWN.out * 1.05)) + Math.sin(Math.PI * u / AWN.out) * 0.04;
    p.setXYZ(i, CAFE_X + 0.05 + u, yAt(u) - sag, AWN.z0 - v);
  }
  geo.computeVertexNormals();
  const top = new THREE.Mesh(geo, cloth); top.castShadow = true; top.receiveShadow = true; g.add(top);
  // 前の垂れ幕（半円の波形）
  const vh = 0.36, s = new THREE.Shape(); const nS = Math.round(len / 0.4), sw = len / nS;
  s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, -vh + 0.12);
  for (let k = nS - 1; k >= 0; k--) s.quadraticCurveTo(k * sw + sw / 2, -vh - 0.1, k * sw, -vh + 0.12);
  s.lineTo(0, 0);
  const vgeo = new THREE.ShapeGeometry(s, 4);
  { const vp = vgeo.attributes.position, uv = vgeo.attributes.uv; for (let i = 0; i < vp.count; i++) { uv.setXY(i, vp.getX(i) / len, (vp.getY(i) + vh) / vh); } }
  const val = new THREE.Mesh(vgeo, band); val.rotation.y = Math.PI / 2; val.position.set(CAFE_X + 0.05 + AWN.out + 0.02, yAt(AWN.out) + 0.02, AWN.z0); val.castShadow = true; g.add(val);
  // 両端の三角の布
  for (const z of [AWN.z0, AWN.z1]) {
    const ts = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(AWN.out, -AWN.drop), new THREE.Vector2(AWN.out, -AWN.drop - vh + 0.05), new THREE.Vector2(0, -0.5)]);
    const tm = new THREE.Mesh(new THREE.ShapeGeometry(ts), cloth); tm.position.set(CAFE_X + 0.05, AWN.yWall, z); g.add(tm);
  }
  // 鉄の骨：壁の竿・前の竿・壁から斜めに出る腕木（折りたたみ式）
  const K = kit(), iron = M.iron, V = (x, y, z) => new THREE.Vector3(x, y, z);
  K.rod(iron, 0.035, V(CAFE_X + 0.08, AWN.yWall + 0.02, AWN.z0 + 0.05), V(CAFE_X + 0.08, AWN.yWall + 0.02, AWN.z1 - 0.05), 8);
  K.rod(iron, 0.03, V(CAFE_X + 0.05 + AWN.out, yAt(AWN.out) + 0.01, AWN.z0), V(CAFE_X + 0.05 + AWN.out, yAt(AWN.out) + 0.01, AWN.z1), 8);
  for (let k = 0; k <= nb; k++) {
    const z = AWN.z0 - k * bay;
    K.rod(iron, 0.018, V(CAFE_X + 0.06, AWN.yWall - 0.02, z), V(CAFE_X + 0.05 + AWN.out, yAt(AWN.out) - 0.02, z)); // 骨
    if (k > 0 && k < nb) {
      K.rod(iron, 0.024, V(CAFE_X + 0.06, AWN.yWall - 1.35, z), V(CAFE_X + 0.05 + AWN.out * 0.92, yAt(AWN.out * 0.92) - 0.06, z)); // 腕木
      K.box(iron, 0.04, 0.24, 0.14, CAFE_X + 0.03, AWN.yWall - 1.35, z); // 壁の座金
    }
    K.box(iron, 0.04, 0.16, 0.12, CAFE_X + 0.03, AWN.yWall, z);
  }
  g.add(K.build());
  return g;
}
/** テラス：板張りの床（縁は框で段）と、両端の植木箱（ベルサイユ箱の月桂樹） */
function terraceFloor() {
  const g = new THREE.Group();
  const L = TER.z0 - TER.z1, Wd = TER.x1 - TER.x0;
  const wood = woodMaterial('#9a7450', '#5e4430', 255, 1, L / 1.0, 7, { roughness: 0.6, clearcoat: 0.1 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(Wd, FLOOR_Y - 0.03, L), wood); deck.position.set(TER.x0 + Wd / 2, (FLOOR_Y - 0.03) / 2 + 0.03, (TER.z0 + TER.z1) / 2); deck.receiveShadow = true; deck.castShadow = true; g.add(deck);
  const K = kit(), edge = M.door;
  K.box(edge, 0.12, FLOOR_Y + 0.01, L + 0.02, TER.x1 - 0.06, FLOOR_Y / 2 + 0.005, (TER.z0 + TER.z1) / 2);
  for (const z of [TER.z0, TER.z1]) K.box(edge, Wd, FLOOR_Y + 0.01, 0.12, TER.x0 + Wd / 2, FLOOR_Y / 2 + 0.005, z);
  K.box(M.stone, 0.4, 0.03, L, TER.x1 + 0.2, 0.015, (TER.z0 + TER.z1) / 2); // 段の前の石
  // 植木箱
  const green = new THREE.MeshStandardMaterial({ color: 0x2e3e30, roughness: 0.6 });
  for (const z of [TER.z1 + 0.4]) {
    const x = TER.x1 - 0.4;
    K.box(green, 0.55, 0.55, 0.55, x, FLOOR_Y + 0.3, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { K.box(green, 0.07, 0.65, 0.07, x + sx * 0.28, FLOOR_Y + 0.33, z + sz * 0.28); K.geo(new THREE.SphereGeometry(0.045, 8, 6), M.zinc, x + sx * 0.28, FLOOR_Y + 0.68, z + sz * 0.28); }
    K.cyl(M.door, 0.04, 0.05, 0.6, 6, x, FLOOR_Y + 0.85, z);
  }
  g.add(K.build());
  g.add(leafCanopy(612, 260, [TER.x1 - 0.4, FLOOR_Y + 1.35, TER.z1 + 0.4], [0.42, 0.42, 0.42], 0.32)); // 月桂樹の丸い刈り込み
  return g;
}
/** 壁のガス灯：鋳鉄の腕木と渦巻き、六角の灯籠（硝子・笠・煙突）、マントルの光 */
function lantern() {
  const g = new THREE.Group();
  const K = kit(), iron = M.iron, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const { x, y, z } = LAN, x0 = CAFE_X;
  K.box(iron, 0.04, 0.42, 0.18, x0 + 0.02, y + 0.32, z);
  K.rod(iron, 0.022, V(x0 + 0.02, y + 0.5, z), V(x + 0.02, y + 0.5, z), 8);
  K.rod(iron, 0.016, V(x0 + 0.02, y + 0.14, z), V(x - 0.18, y + 0.5, z), 6);
  K.geo(new THREE.TorusGeometry(0.1, 0.012, 5, 18), iron, x0 + 0.28, y + 0.36, z);
  K.geo(new THREE.TorusGeometry(0.055, 0.01, 5, 14), iron, x0 + 0.13, y + 0.23, z);
  K.rod(iron, 0.012, V(x, y + 0.5, z), V(x, y + 0.36, z));
  K.geo(new THREE.ConeGeometry(0.25, 0.16, 6), iron, x, y + 0.26, z);
  K.cyl(iron, 0.05, 0.06, 0.1, 6, x, y + 0.38, z);
  K.geo(new THREE.SphereGeometry(0.035, 8, 6), iron, x, y + 0.45, z);
  K.cyl(iron, 0.21, 0.21, 0.03, 6, x, y + 0.17, z);
  K.cyl(iron, 0.14, 0.14, 0.03, 6, x, y - 0.2, z);
  K.geo(new THREE.ConeGeometry(0.14, 0.14, 6), iron, x, y - 0.28, z, Math.PI, 0, 0);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; K.rod(iron, 0.01, V(x + Math.sin(a) * 0.205, y + 0.16, z + Math.cos(a) * 0.205), V(x + Math.sin(a) * 0.14, y - 0.19, z + Math.cos(a) * 0.14), 4); }
  const body = K.build(false); g.add(body);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.135, 0.36, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0xffe8b0, emissive: 0xffb050, emissiveIntensity: 1.8, transparent: true, opacity: 0.8, side: THREE.DoubleSide, roughness: 0.1 }));
  glass.position.set(x, y - 0.01, z); g.add(glass);
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 4 })); mantle.position.set(x, y - 0.04, z); g.add(mantle);
  const halo = glowSprite(0xffd080, 1.9, 0.9); halo.position.set(x, y - 0.02, z); g.add(halo);
  const halo2 = glowSprite(0xffb050, 5, 0.25); halo2.position.set(x, y - 0.02, z); g.add(halo2);
  const l = new THREE.PointLight(0xffb45a, 26, 14, 2); l.position.set(x + 0.02, y - 0.05, z); l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.004; l.shadow.radius = 3; g.add(l);
  return g;
}
/** 通りの奥の建物：路地の入口をはさむ二組の町家 */
function endBuilding() {
  const K = kit(), W = M.walls;
  row(K, -12.4, -31, 0, [1, 0], [
    { W: 6.6, D: 8, floors: [3.8, 3.1, 3.0, 2.7], cols: 3, wall: W.ochre, seed: 841, ground: 'shop', doorCol: 0, balcony: [1], balCols: [1], lit: 0.35 },
    { W: 6.6, D: 8, floors: [4.0, 3.2, 3.1, 3.0, 2.6], cols: 3, wall: W.cream, seed: 842, ground: 'door', doorCol: 1, lit: 0.4, quoins: true, keystone: true, chimneys: 2 },
  ]);
  row(K, 3.8, -31, 0, [1, 0], [
    { W: 5.4, D: 8, floors: [3.8, 3.0, 2.9, 2.6], cols: 2, wall: W.rose, seed: 843, ground: 'shop', doorCol: 1, litShop: [0], lit: 0.4 },
    { W: 6.8, D: 8, floors: [3.9, 3.1, 3.0], cols: 3, wall: W.grey, seed: 844, ground: 'door', doorCol: 2, balcony: [1], lit: 0.35 },
  ]);
  return K.build(false, false);
}

/** テーブル（大理石の丸い天板・鋳鉄の三本脚）と、その上の物 */
function cafeTable(seed) {
  const R = rng(seed);
  const K = kit(), iron = M.iron, marble = marbleMaterial(seed);
  K.cyl(marble, 0.3, 0.3, 0.03, 28, 0, 0.735, 0);
  K.cyl(iron, 0.27, 0.27, 0.02, 20, 0, 0.71, 0);
  K.geo(new THREE.LatheGeometry([[0.06, 0], [0.05, 0.03], [0.025, 0.08], [0.02, 0.4], [0.03, 0.42], [0.018, 0.5], [0.02, 0.68], [0.05, 0.7]].map(([r, y]) => new THREE.Vector2(r, y)), 10), iron, 0, 0.0, 0);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.3;
    K.box(iron, 0.3, 0.035, 0.03, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, 0, -a, -0.25);
    K.cyl(iron, 0.03, 0.035, 0.025, 8, Math.cos(a) * 0.29, 0.0125, Math.sin(a) * 0.29);
  }
  const glassM = new THREE.MeshStandardMaterial({ color: 0xe8f0e8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45 });
  const drink = new THREE.MeshStandardMaterial({ color: R() < 0.5 ? 0x8ab060 : 0x6a1a20, roughness: 0.2, transparent: true, opacity: 0.85 });
  const china = new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.3 });
  const n = 1 + ((R() * 3) | 0);
  for (let k = 0; k < n; k++) {
    const a = R() * 6.28, r = 0.1 + R() * 0.12, px = Math.cos(a) * r, pz = Math.sin(a) * r;
    if (R() < 0.6) { K.cyl(glassM, 0.035, 0.028, 0.13, 12, px, 0.815, pz); K.cyl(drink, 0.03, 0.026, 0.06, 12, px, 0.785, pz); }
    else { K.cyl(china, 0.065, 0.06, 0.012, 16, px, 0.756, pz); K.cyl(china, 0.035, 0.028, 0.06, 12, px, 0.79, pz); }
  }
  if (R() < 0.5) { K.geo(new THREE.LatheGeometry([[0, 0], [0.06, 0.005], [0.07, 0.08], [0.03, 0.17], [0.025, 0.22], [0.03, 0.23]].map(([r, y]) => new THREE.Vector2(r, y)), 14), glassM, -0.12, 0.75, 0.1); } // 水差し
  const g = K.build();
  g.traverse((o) => { if (o.isMesh && o.material.transparent) o.castShadow = false; });
  return g;
}
/** 曲げ木の椅子（トーネットの14番）：籐の座、背の輪、脚の輪 */
function bentwoodChair(K, bw, cane) {
  K.cyl(cane, 0.2, 0.2, 0.018, 20, 0, 0.465, 0);
  K.geo(new THREE.TorusGeometry(0.2, 0.017, 6, 24), bw, 0, 0.46, 0, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) {
    K.cyl(bw, 0.017, 0.014, 0.47, 6, s * 0.15, 0.23, 0.13, -0.09, 0, -s * 0.06);  // 前脚
    K.cyl(bw, 0.017, 0.014, 0.47, 6, s * 0.135, 0.23, -0.15, 0.12, 0, -s * 0.05); // 後ろ脚
    K.cyl(bw, 0.015, 0.015, 0.44, 6, s * 0.135, 0.68, -0.2, -0.12, 0, 0);          // 背の柱
  }
  K.geo(new THREE.TorusGeometry(0.135, 0.015, 6, 20, Math.PI), bw, 0, 0.88, -0.226, -0.12, 0, 0);
  K.geo(new THREE.TorusGeometry(0.085, 0.011, 6, 18), bw, 0, 0.67, -0.205, -0.12, 0, 0);
  K.geo(new THREE.TorusGeometry(0.17, 0.011, 6, 24), bw, 0, 0.2, 0, Math.PI / 2, 0, 0);
}
function chairs(seed) {
  const R = rng(seed);
  const K = kit();
  const bw = new THREE.MeshPhysicalMaterial({ color: 0x3a2416, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const cane = new THREE.MeshStandardMaterial({ map: (() => { const [c, x] = cnv(64, 64); x.fillStyle = '#b89a62'; x.fillRect(0, 0, 64, 64); x.strokeStyle = 'rgba(70,50,20,0.6)'; for (let i = 0; i < 64; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 32, 64); x.stroke(); x.beginPath(); x.moveTo(i + 32, 0); x.lineTo(i, 64); x.stroke(); } return tex(c, 3, 3); })(), roughness: 0.7 });
  const n = 3;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + 0.5 + (R() - 0.5) * 0.5, r = 0.6 + R() * 0.12;
    const th = Math.atan2(-Math.cos(a), -Math.sin(a)) + (R() - 0.5) * 0.5;
    K.frame(Math.cos(a) * r, 0, Math.sin(a) * r, th);
    bentwoodChair(K, bw, cane);
  }
  return K.build();
}

/** 馬車（辻馬車）：漆塗りの箱型の車体、ばね、四つの車輪、御者台と角灯、馬と御者 */
function carriage() {
  const g = new THREE.Group(), inner = new THREE.Group(); inner.rotation.y = -Math.PI / 2; g.add(inner); // 局所の -x が進む向き（-z）
  const K = kit();
  const lac = new THREE.MeshPhysicalMaterial({ color: 0x15171c, roughness: 0.35, clearcoat: 0.8 });
  const red = new THREE.MeshStandardMaterial({ color: 0x5a1e18, roughness: 0.5 });
  const iron = M.iron, glass = M.glass;
  K.box(lac, 1.3, 1.0, 1.2, 0.55, 1.4, 0);                  // 客室
  K.box(lac, 1.42, 0.08, 1.3, 0.55, 1.94, 0);
  K.box(lac, 1.0, 0.34, 1.05, 0.6, 0.78, 0);                // 下の箱
  for (const s of [-1, 1]) { K.geo(new THREE.PlaneGeometry(0.5, 0.42), glass, 0.3, 1.55, s * 0.605, 0, s > 0 ? 0 : Math.PI, 0); K.geo(new THREE.PlaneGeometry(0.3, 0.42), glass, 0.95, 1.55, s * 0.605, 0, s > 0 ? 0 : Math.PI, 0); K.box(red, 1.3, 0.04, 0.02, 0.55, 1.1, s * 0.61); }
  K.geo(new THREE.PlaneGeometry(0.9, 0.4), glass, -0.105, 1.55, 0, 0, -Math.PI / 2, 0);
  K.box(lac, 0.5, 0.1, 1.05, -0.45, 1.5, 0);                // 御者台
  K.box(lac, 0.1, 0.5, 1.0, -0.2, 1.25, 0);
  K.box(lac, 0.4, 0.04, 0.9, -0.75, 1.05, 0, 0, 0, 0.3);    // 足台
  for (const s of [-1, 1]) {
    K.geo(new THREE.TorusGeometry(0.25, 0.025, 6, 16, Math.PI), iron, 0.9, 0.62, s * 0.45, Math.PI, 0, 0);  // 板ばね
    K.box(iron, 0.06, 0.24, 0.06, -0.2, 1.68, s * 0.62);      // 角灯
    K.box(new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb050, emissiveIntensity: 1.6 }), 0.1, 0.16, 0.1, -0.2, 1.86, s * 0.64);
  }
  // 車輪：鉄の輪・木の輪縁・12本のスポーク・こしき
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a1c14, roughness: 0.6 });
  for (const [wx, wr] of [[0.95, 0.58], [-0.35, 0.44]]) for (const s of [-1, 1]) {
    K.geo(new THREE.TorusGeometry(wr, 0.035, 6, 28), iron, wx, wr, s * 0.7);
    K.geo(new THREE.TorusGeometry(wr - 0.05, 0.035, 5, 28), wood, wx, wr, s * 0.7);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; K.cyl(wood, 0.014, 0.018, wr - 0.06, 5, wx + Math.sin(a) * (wr - 0.06) / 2, wr + Math.cos(a) * (wr - 0.06) / 2, s * 0.7, 0, 0, -a); }
    K.cyl(wood, 0.07, 0.07, 0.16, 10, wx, wr, s * 0.7, Math.PI / 2, 0, 0);
  }
  K.cyl(iron, 0.03, 0.03, 1.4, 6, 0.95, 0.58, 0, Math.PI / 2, 0, 0); K.cyl(iron, 0.03, 0.03, 1.4, 6, -0.35, 0.44, 0, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) K.cyl(wood, 0.03, 0.035, 2.3, 6, -1.6, 1.0, s * 0.33, 0, 0, Math.PI / 2 - 0.05); // 轅
  inner.add(K.build());
  const driver = personFigure(['#2a2a34', '#22222a'], 1.72, { hat: '#151418', pose: 'sit', armsForward: 0.8, bend: 0.5 });
  driver.position.set(-0.45, 1.55 - 0.5, 0); driver.rotation.y = -Math.PI / 2; inner.add(driver);
  // 馬（栗毛）
  const horse = new THREE.Group(); horse.position.set(-2.4, 0, 0); horse.rotation.y = Math.PI;
  const hm = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.8 });
  const H = (m) => { m.castShadow = true; horse.add(m); return m; };
  const body = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.85, 8, 16), hm)); body.rotation.z = Math.PI / 2; body.position.set(0, 1.25, 0); body.scale.set(1, 1, 0.85);
  H(new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), hm)).position.set(0.55, 1.28, 0);
  H(new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), hm)).position.set(-0.55, 1.3, 0);
  for (const [x, z, ph] of [[0.5, 0.15, 0.25], [0.5, -0.15, -0.1], [-0.55, 0.15, -0.2], [-0.55, -0.15, 0.15]]) {
    const leg = new THREE.Group(); leg.position.set(x, 1.05, z); leg.rotation.z = ph; horse.add(leg);
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 6, 10), hm); up.position.y = -0.25; up.castShadow = true; leg.add(up);
    const low = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.38, 6, 10), hm); low.position.y = -0.68; low.castShadow = true; leg.add(low);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10), dark); hoof.position.y = -0.95; leg.add(hoof);
  }
  const neck = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 6, 12), hm)); neck.position.set(0.85, 1.6, 0); neck.rotation.z = -0.75; neck.scale.set(1, 1, 0.75);
  const head = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.38, 6, 12), hm)); head.position.set(1.15, 1.82, 0); head.rotation.z = -1.95;
  H(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), dark)).position.set(1.33, 1.67, 0);
  for (const z of [-0.06, 0.06]) { const ear = H(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 6), hm)); ear.position.set(1.02, 2.0, z); ear.rotation.z = -0.3; }
  const mane = H(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.05), dark)); mane.position.set(0.78, 1.74, 0); mane.rotation.z = -0.75;
  const tail = H(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.55, 4, 8), dark)); tail.position.set(-0.92, 1.05, 0); tail.rotation.z = 0.35;
  const collar = H(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 18), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.6 }))); collar.position.set(0.68, 1.5, 0); collar.rotation.y = Math.PI / 2; collar.rotation.x = 0.6;
  inner.add(horse);
  const rein = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.6, 1.45, 0.12), new THREE.Vector3(-2.0, 1.5, 0.1), new THREE.Vector3(-3.5, 1.72, 0.05)]), 16, 0.008, 4), dark); inner.add(rein);
  return g;
}
/** 右の木：プラタナス（まだらの樹皮、張り出した枝、夜の暗い葉） */
function planeTree() {
  const g = new THREE.Group();
  const bark = barkMaterial(265);
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 4.2, 12), bark); tr.position.y = 2.1; tr.castShadow = true; g.add(tr);
  for (const [a, l, t] of [[3.4, 2.4, 0.7], [2.4, 2.0, 0.6], [4.4, 1.8, 0.8], [0.8, 1.6, 0.5]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, l, 8), bark);
    b.position.set(Math.cos(a) * Math.sin(t) * l / 2, 3.9 + Math.cos(t) * l / 2, Math.sin(a) * Math.sin(t) * l / 2);
    b.rotation.set(Math.sin(a) * t, 0, -Math.cos(a) * t); b.castShadow = true; g.add(b);
  }
  // 根元の鉄の囲い
  const iron = M.iron;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 4, 24), iron); ring.rotation.x = Math.PI / 2; ring.position.y = 0.5; g.add(ring);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4), iron); p.position.set(Math.cos(a) * 0.55, 0.25, Math.sin(a) * 0.55); g.add(p); }
  g.add(leafCanopy(264, 1100, [-0.9, 5.6, 0], [3.0, 1.9, 2.6]));
  return g;
}
/** 葉の茂み：プラタナスの掌の形の葉を描いた小さな板を、楕円の殻のなかにたくさん（InstancedMesh で一度に描く） */
function leafCanopy(seed, n, c, r, size = 0.85) {
  const R = rng(seed);
  const [cv, x] = cnv(128, 128);
  for (let k = 0; k < 7; k++) {
    const px = 20 + R() * 88, py = 20 + R() * 88, s = 14 + R() * 10, a = R() * 6.28;
    x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = ['#2e4a2a', '#3a5a32', '#24402a', '#4a6a3a'][k % 4];
    x.beginPath(); // 五つに裂けた葉
    for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI * 2, rr = s * (i % 2 ? 0.55 : 1); x.lineTo(Math.cos(t) * rr, Math.sin(t) * rr); }
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(20,30,15,0.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, s * 1.4); x.stroke(); // 葉柄
    x.restore();
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex(cv), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  const geo = new THREE.PlaneGeometry(size, size);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    // 外側ほど多く（殻）、下は少し平ら。いくつかの塊に分ける
    const lobe = i % 5, lc = [[0, 0, 0], [-1.2, -0.4, 0.6], [1.0, -0.3, -0.5], [-0.4, 0.5, -0.9], [0.6, 0.6, 0.8]][lobe];
    let u, v, w; do { u = R() * 2 - 1; v = R() * 2 - 1; w = R() * 2 - 1; } while (u * u + v * v + w * w > 1);
    const k = 0.55 + 0.45 * Math.cbrt(R());
    const len = Math.hypot(u, v, w) || 1;
    p.set(c[0] + lc[0] + (u / len) * k * r[0] * 0.75, c[1] + lc[1] + (v / len) * k * r[1] * 0.75, c[2] + lc[2] + (w / len) * k * r[2] * 0.75);
    e.set(R() * 6.28, R() * 6.28, R() * 6.28); q.setFromEuler(e);
    const s = 0.7 + R() * 0.6; sc.set(s, s, s);
    mt.compose(p, q, sc); mesh.setMatrixAt(i, mt);
    col.setHSL(0.25 + R() * 0.06, 0.25 + R() * 0.2, 0.35 + R() * 0.35); mesh.setColorAt(i, col);
  }
  mesh.castShadow = false; mesh.receiveShadow = true;
  return mesh;
}
/** 給仕：黒いチョッキ、白いシャツ、足首までの白い前掛け、盆 */
function waiter() {
  const g = personFigure(['#1a1a1e', '#18181c'], 1.74, { armsForward: 0.5, bend: 1.0, hair: '#1e1610' });
  const white = fabricMaterial('#ece8de', 0.85); white.side = THREE.DoubleSide;
  const ap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.86, 18, 1, true, -1.15, 2.3), white); ap.position.y = 0.5; ap.castShadow = true; g.add(ap);
  const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 14, 1, true, -0.5, 1.0), white); shirt.position.y = 1.31; g.add(shirt);
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.015, 24), M.zinc); tray.position.set(0, 1.12, 0.42); tray.castShadow = true; g.add(tray);
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x8ab060, roughness: 0.1, transparent: true, opacity: 0.7 })); gl.position.set(0.05, 1.19, 0.42); g.add(gl);
  return g;
}
function lady() {
  const g = personFigure(['#4a1e22', '#3a181c'], 1.62, { skirt: true, bonnet: '#e8e2d4' });
  const shawl = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.32, 18, 1, true), fabricMaterial('#e6dfcc', 0.9)); shawl.material.side = THREE.DoubleSide; shawl.position.y = 1.28; shawl.castShadow = true; g.add(shawl); // 白い肩掛け（フィシュ）
  return g;
}

/** 遠くの物はガス灯の影を落とさない（点光源の影は六方向に描くので重い） */
function noCast(g) { g.traverse((o) => { if (o.isMesh) o.castShadow = false; }); return g; }

export async function buildWorldCafeTerrace(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  makeMats();
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0x3a4e98, 0x1a1814, 0.75));
  const moon = new THREE.DirectionalLight(0x7088d0, 0.55); moon.position.set(15, 25, 10); moon.target.position.set(0, 0, -8); root.add(moon, moon.target);

  const ty = FLOOR_Y;
  const defs = [
    { name: '日よけ', make: () => awning(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2, snapR: 1.4, recenter: true },
    { name: 'テラスの床', make: () => terraceFloor(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2, snapR: 1.2, recenter: true },
    { name: 'ランタン', make: () => lantern(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 0.6, snapR: 0.8, recenter: true },
    { name: '通りの奥の建物', make: () => endBuilding(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 4, snapR: 2.4, recenter: true },
    ...[['手前', 261, [-2.5, ty, -2.4], 0.3], ['中ほど', 262, [-2.3, ty, -6.0], -0.4], ['奥', 263, [-2.6, ty, -9.8], 0.8]].flatMap(([n, sd, pos, rot]) => [
      { name: `${n}のテーブル`, make: () => cafeTable(sd), type: 'floor', pos, rot, r: 0.5, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
      { name: `${n}の椅子`, make: () => chairs(sd), type: 'floor', pos, rot, r: 0.7, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
    ]),
    { name: '給仕', make: () => waiter(), type: 'floor', pos: [-1.5, ty, -7.8], rot: 0.5, r: 0.4, snapR: 0.6, scatterY: 0, needs: ['テラスの床'] },
    { name: '帽子の紳士', make: () => noCast(personFigure(['#26242c', '#1e1c22'], 1.76, { hat: '#121114', pose: 'walk', beard: true })), type: 'floor', pos: [2.4, 0, -13], rot: 0.15, r: 0.4, snapR: 0.7 },
    { name: '赤い服の婦人', make: () => noCast(lady()), type: 'floor', pos: [3.0, 0, -12.6], rot: -0.1, r: 0.4, snapR: 0.7 },
    { name: '青い服の男', make: () => noCast(personFigure(['#2c4064', '#2a2a30'], 1.7, { hat: '#1c1c20', pose: 'walk' })), type: 'floor', pos: [4.3, 0, -14.4], rot: Math.PI - 0.3, r: 0.4, snapR: 0.7 },
    { name: '馬車', make: () => noCast(carriage()), type: 'floor', pos: [3.6, 0, -22], rot: 0.25, r: 1.4, snapR: 1.2 },
    { name: '右の木', make: () => noCast(planeTree()), type: 'floor', pos: [5.6, 0, -1.0], rot: 0, r: 1.6, snapR: 1.2 },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  const cam = new THREE.PerspectiveCamera(58, 65.3 / 80.7, 0.1, 400);
  cam.position.set(0.8, 1.7, 7.5); cam.lookAt(0.2, 4.2, -20); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x0a1850);

  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    bounds: { x0: CAFE_X + 0.4, x1: RIGHT_X - 0.4, z0: -28, z1: 6 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -0.6, x1: 5.8, z0: -16, zMax: 5, gap: 1.0, minHome: 2.2 }),
    aspect: 65.3 / 80.7, bg: 0x0a1850, lift: 1, pivotDist: 8,
    camBox: { x0: CAFE_X + 0.4, x1: RIGHT_X - 0.4, y0: 1.2, y1: 6.5, z0: -28, z1: 14 },
    freeTarget: new THREE.Vector3(0.5, 1, -6), playOffset: new THREE.Vector3(1.2, 4.5, 12), freeMaxDist: 26,
  };
}
