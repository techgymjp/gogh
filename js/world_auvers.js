// 《オーヴェルの教会》（1890年）を現実の風景として3Dで作る（写実版）
// オーヴェル＝シュル＝オワーズのノートルダム教会を、東の端（後陣の側）から見る。
// 灰色がかった石灰岩の切石の壁（ロマネスク〜初期ゴシック）、スレート葺きの屋根、交差部の四角い鐘楼（二連のアーチ窓と低い四角錐の屋根）、
// 控え壁、鉛の枠の暗いステンドグラスの尖頭窓、多角形の後陣。手前で二股に分かれる砂の小道、野の花の咲く草の縁、低い石垣、木立
// 動かない：空・地形（草地と小道）・石垣・村の家・遠くの木立 / 動かせる（ピース）：教会の各部・左の木・右の茂み・歩く女性・手前の花
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, plasterMaterial, personFigure, noiseCanvas, colorize, normalMap } from './world_common.js';

// ---- 教会の寸法（m）。+z が東（画家の側） ----
const NW = 9, NH = 11, NRISE = 5;               // 身廊：幅・壁の高さ・屋根の高さ
const NZ0 = -40, NZ1 = -19;                     // 身廊の西端と東端
const TX = 12.5, TZ0 = -19, TZ1 = -12, TH = 10, TRISE = 4.5; // 翼廊
const AZ = -8, AR = 4.5, AH = 10.5, ARISE = 5;  // 後陣（多角形の中心z・半径・壁の高さ・屋根）
const TWZ = -15.5, TW = 5.4, TB = 9.5, TT = 21.5, TRF = 3.8; // 鐘楼（中心z・幅・根元・軒・屋根の高さ）
const CHX = 8.6, CHR = 2.2, CHH = 4.6;          // 翼廊の東の小礼拝堂（半円）
const S_ST = 3.2, S_SL = 3.0;                   // 石・スレートの模様 1枚が何mか

let MT = null;   // 材質（build のたびに作る）
let R0 = rng(1); // 模様のずれ用

/* ================= 材質 ================= */

/** 切石積み：石灰岩の長方形の石。明るい目地、雨だれの筋。法線マップで凹凸 */
function ashlarMaterial(seed, opt = {}) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = opt.mortar ?? '#9c9480'; x.fillRect(0, 0, N, N); hx.fillStyle = '#202020'; hx.fillRect(0, 0, N, N);
  const cols = opt.cols ?? ['#d4c9ae', '#c8bc9f', '#dcd2ba', '#bfb396', '#cfc3a6', '#b8ad92', '#e0d7c0', '#c4b99e'];
  const rows = opt.rows ?? 10, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let xx = -R() * 60;
    const hh = rh * (opt.irregular ? 0.7 + R() * 0.3 : 1);
    while (xx < N) {
      const w = (opt.wMin ?? 55) + R() * (opt.wVar ?? 80);
      const col = cols[(R() * cols.length) | 0];
      const j = opt.irregular ? 3 + R() * 3 : 1.6;
      for (const dx of [0, N]) { // 横に繋がるように
        x.fillStyle = col; x.fillRect(xx + j - dx, r * rh + j, w - 2 * j, hh - 2 * j);
        const v = 175 + R() * 60; hx.fillStyle = `rgb(${v},${v},${v})`; hx.fillRect(xx + j + 1 - dx, r * rh + j + 1, w - 2 * j - 2, hh - 2 * j - 2);
        // 石の角の欠けと面のムラ
        x.fillStyle = 'rgba(255,250,235,0.10)'; x.fillRect(xx + j - dx, r * rh + j, w - 2 * j, 3);
        x.fillStyle = 'rgba(60,50,35,0.10)'; x.fillRect(xx + j - dx, r * rh + hh - j - 4, w - 2 * j, 3);
      }
      xx += w;
    }
  }
  // 石の表面の細かなムラ
  const n = colorize(noiseCanvas(N, seed + 1, [[8, 0.35], [32, 0.3], [128, 0.35]]), [[0, '#6a6a6a'], [1, '#ffffff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.35; x.drawImage(n, 0, 0);
  // 雨だれの縦の筋（くすんだ灰色と、わずかな苔）
  for (let k = 0; k < 70; k++) {
    const px = R() * N, py = R() * N, len = 40 + R() * 200;
    const g = x.createLinearGradient(0, py, 0, py + len); g.addColorStop(0, 'rgba(70,66,58,0.0)'); g.addColorStop(0.3, `rgba(${R() < 0.3 ? '70,80,55' : '70,66,58'},0.35)`); g.addColorStop(1, 'rgba(70,66,58,0)');
    x.fillStyle = g; x.fillRect(px, py, 3 + R() * 10, len);
  }
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  const fine = noiseCanvas(N, seed + 2, [[64, 0.4], [128, 0.3], [256, 0.3]]);
  hx.globalAlpha = 0.25; hx.drawImage(fine, 0, 0); hx.globalAlpha = 1;
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, opt.bump ?? 3), roughness: 0.92 });
}

/** スレート：灰青色の薄い石板を一段ずつずらして重ねる。下端に影 */
function slateMaterial(seed) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#4c5058', '#555962', '#454950', '#5c5f66', '#4a4d52', '#53565c', '#3f434a', '#60636a'];
  const rows = 24, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let xx = (r % 2) * 10 - R() * 6;
    while (xx < N + 20) {
      const w = 16 + R() * 8;
      for (const dx of [0, N]) {
        x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(xx - dx, r * rh, w - 1, rh);
        const g = hx.createLinearGradient(0, r * rh, 0, r * rh + rh); g.addColorStop(0, '#303030'); g.addColorStop(1, '#e0e0e0');
        hx.fillStyle = g; hx.fillRect(xx - dx, r * rh, w - 1, rh);
        if (R() < 0.06) { x.fillStyle = 'rgba(150,150,110,0.45)'; x.beginPath(); x.arc(xx - dx + R() * w, r * rh + R() * rh, 2 + R() * 4, 0, 7); x.fill(); } // 地衣類
      }
      x.fillStyle = 'rgba(20,22,26,0.7)'; x.fillRect(xx - 1, r * rh, 1.2, rh); // 縦の継ぎ目
      xx += w;
    }
    x.fillStyle = 'rgba(15,16,20,0.75)'; x.fillRect(0, r * rh + rh - 2, N, 2); // 下端の影
  }
  const n = colorize(noiseCanvas(N, seed + 1, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#8a8a8a'], [1, '#ffffff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.4; x.drawImage(n, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.6, metalness: 0.05 });
}

/** 瓦（村の家の屋根） */
function tileMaterial(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#a65a3a', '#b4673f', '#98533a', '#b87650', '#8e5a40', '#a46a4c'];
  for (let r = 0; r < 12; r++) for (let k = 0; k < 12; k++) {
    const px = k * 21.4 + (r % 2) * 10.7, py = r * 21.4;
    x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px, py, 21, 21.4); x.fillRect(px - N, py, 21, 21.4);
    if (R() < 0.35) { x.fillStyle = 'rgba(80,85,60,0.35)'; x.fillRect(px, py + 8, 21, 13); }
    const g = hx.createLinearGradient(0, py, 0, py + 21.4); g.addColorStop(0, '#202020'); g.addColorStop(1, '#f0f0f0');
    hx.fillStyle = g; hx.fillRect(px, py, 21, 21.4); hx.fillRect(px - N, py, 21, 21.4);
    x.fillStyle = 'rgba(50,20,10,0.4)'; x.fillRect(px, py + 20, 21, 1.4);
  }
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.85 });
}

/** 鉛の枠（菱形の小さなガラス）の、外から見ると暗いステンドグラス */
function glassMaterial() {
  const N = 128; const [c, x] = cnv(N, N); const R = rng(77);
  x.fillStyle = '#1e242a'; x.fillRect(0, 0, N, N);
  for (let k = 0; k < 120; k++) { x.fillStyle = ['#26303a', '#2c2a34', '#202a30', '#343a40', '#3a3028', '#22303e'][(R() * 6) | 0]; x.fillRect(R() * N, R() * N, 14, 14); }
  x.strokeStyle = '#0c0c0e'; x.lineWidth = 2;
  for (let k = -N; k < 2 * N; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + N, N); x.stroke(); x.beginPath(); x.moveTo(k, N); x.lineTo(k + N, 0); x.stroke(); }
  x.lineWidth = 3; x.beginPath(); x.moveTo(0, 64); x.lineTo(N, 64); x.stroke(); // 鉄の横桟
  const t = tex(c, 2.2, 2.2);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.18, metalness: 0.55, color: 0xb8c4d0 });
}

/** 木の皮：灰褐色、縦の割れ目 */
function barkMaterial(seed) {
  const n = noiseCanvas(256, seed, [[4, 0.3], [16, 0.3], [64, 0.4]]);
  const col = colorize(n, [[0, '#3a332a'], [0.5, '#5e564a'], [1, '#857c6c']]);
  const [hc, hx] = cnv(256, 256); const R = rng(seed + 1);
  hx.fillStyle = '#909090'; hx.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 120; k++) { hx.strokeStyle = R() < 0.6 ? '#303030' : '#d0d0d0'; hx.lineWidth = 1 + R() * 3; const px = R() * 256; hx.beginPath(); hx.moveTo(px, 0); hx.bezierCurveTo(px + (R() - 0.5) * 20, 80, px + (R() - 0.5) * 20, 170, px + (R() - 0.5) * 10, 256); hx.stroke(); }
  return new THREE.MeshStandardMaterial({ map: tex(col, 1, 2), normalMap: normalMap(hc, 3, 1, 2), roughness: 0.95 });
}

function materials() {
  const iron = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.7 });
  return {
    stone: ashlarMaterial(301),
    stone2: ashlarMaterial(302, { rows: 7, mortar: '#7e7664', cols: ['#aea58c', '#a0977e', '#b6ac92', '#968e78', '#a8a088'] }), // 地面に近い湿った石
    trim: ashlarMaterial(303, { rows: 6, cols: ['#d6cfba', '#cdc5ae', '#dcd5c2'], bump: 1.5 }), // 窓枠・笠石（きめの細かい石）
    rubble: ashlarMaterial(304, { rows: 18, wMin: 22, wVar: 50, irregular: true, mortar: '#8a8270', cols: ['#b8ae94', '#a89e84', '#c4ba9e', '#9a9078', '#b0a488', '#8e8670', '#c8c0a8'] }),
    slate: slateMaterial(311),
    tile: tileMaterial(312),
    lead: new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.45, metalness: 0.5 }), // 棟の鉛板
    glass: glassMaterial(),
    void: new THREE.MeshStandardMaterial({ color: 0x0c0b0a, roughness: 1 }),
    louver: new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 }),
    iron,
    bark: barkMaterial(321),
    plaster: plasterMaterial([[0, '#b8ac94'], [0.4, '#d0c6b0'], [0.75, '#ddd4c0'], [1, '#e8e0cc']], 331, 1, 1),
    shutter: new THREE.MeshStandardMaterial({ color: 0x6a7468, roughness: 0.85 }),
  };
}

/* ================= 形の道具 ================= */

/** 箱の UV を寸法（m）に合わせる：模様が伸びない。swapTop：上面の u・v を入れ替え（屋根で段の向きを棟と平行に） */
function uvBox(w, h, d, S, swapTop = false) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv; const ou = R0() * 4, ov = R0() * 4;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
    if (swapTop && f < 4 && f >= 2) uv.setXY(i, v * d / S + ou, u * w / S + ov);
    else uv.setXY(i, u * dims[f][0] / S + ou, v * dims[f][1] / S + ov);
  }
  return g;
}
const metersUV = (geo, S) => { const uv = geo.attributes.uv; const ou = R0() * 4; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / S + ou, uv.getY(i) / S); return geo; };
function mk(geo, mat, x, y, z, par) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; if (par) par.add(m); return m; }
const sbox = (par, w, h, d, x, y, z, mat = MT.stone) => mk(uvBox(w, h, d, mat === MT.slate ? S_SL : S_ST), mat, x, y, z, par);

/** 尖頭アーチ（正三角形アーチ）か半円アーチの形。下端 y=oy、幅 w、頂点まで h */
function archShape(w, h, pointed = true, ox = 0, oy = 0, s = new THREE.Shape()) {
  const hw = w / 2;
  if (pointed) {
    const hs = oy + h - w * 0.866;
    s.moveTo(ox - hw, oy); s.lineTo(ox + hw, oy); s.lineTo(ox + hw, hs);
    s.absarc(ox - hw, hs, w, 0, Math.PI / 3, false); s.absarc(ox + hw, hs, w, (2 * Math.PI) / 3, Math.PI, false);
  } else {
    const hs = oy + h - hw;
    s.moveTo(ox - hw, oy); s.lineTo(ox + hw, oy); s.lineTo(ox + hw, hs); s.absarc(ox, hs, hw, 0, Math.PI, false);
  }
  s.closePath(); return s;
}

/**
 * 窓：壁の面（局所 +z が外向き）に、少し奥まった暗いガラスと、石の枠（額縁のように張り出す）、下の水切り。
 * opt.round：半円アーチ（ロマネスク）、opt.open：鐘楼の開口（鎧板）
 */
function windowAt(par, x, y, z, ry, w, h, opt = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; par.add(g);
  const pointed = !opt.round, t = opt.frame ?? Math.min(0.24, w * 0.18), dep = opt.depth ?? 0.22;
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(archShape(w, h, pointed), 10), opt.open ? MT.void : MT.glass); glass.position.z = 0.015; g.add(glass);
  // 側面（抱き）：奥行きのある開口に見えるよう、内側の面を額縁の厚みで囲む
  const outer = archShape(w + 2 * t, h + t * 1.6, pointed, 0, -t * 0.4);
  outer.holes.push(archShape(w, h, pointed));
  const fr = mk(metersUV(new THREE.ExtrudeGeometry(outer, { depth: dep, bevelEnabled: false, curveSegments: 10 }), S_ST), MT.trim, 0, 0, 0, g);
  fr.castShadow = true;
  sbox(g, w + 2 * t + 0.12, 0.14, dep + 0.16, 0, -t * 0.4 - 0.05, (dep + 0.16) / 2, MT.trim); // 水切り
  if (opt.mullion) { // 縦の石の中方立て
    sbox(g, 0.09, h - w * 0.5, 0.12, 0, (h - w * 0.5) / 2, 0.07, MT.trim);
  }
  if (opt.open) { // 鎧板（音を外へ出す斜めの板）
    const n = Math.floor((h - w * 0.5) / 0.32);
    for (let k = 0; k < n; k++) { const b = mk(new THREE.BoxGeometry(w * 0.98, 0.04, 0.32), MT.louver, 0, 0.25 + k * 0.32, 0.1, g); b.rotation.x = 0.55; }
  }
  return g;
}

/** 控え壁：二段で上ほど薄く、段ごとに斜めの水切り石。局所 +z が外向き、z=0 が壁の面 */
function buttress(par, x, z, ry, h, w = 0.75, d = 1.4, y0 = 0) {
  const g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = ry; par.add(g);
  const h1 = h * 0.55, d2 = d * 0.6;
  sbox(g, w, h1, d, 0, h1 / 2, d / 2 - 0.05);
  sbox(g, w * 0.9, h - h1, d2, 0, h1 + (h - h1) / 2, d2 / 2 - 0.05);
  const c1 = sbox(g, w + 0.08, 0.16, Math.hypot(d - d2, 0.45) + 0.1, 0, h1 + 0.18, d2 + (d - d2) / 2 - 0.05, MT.trim); c1.rotation.x = Math.atan2(0.45, d - d2);
  const c2 = sbox(g, w * 0.9 + 0.08, 0.16, Math.hypot(d2, 0.7) + 0.1, 0, h + 0.3, d2 / 2 - 0.05, MT.trim); c2.rotation.x = Math.atan2(0.7, d2);
  sbox(g, w + 0.16, 0.7, d + 0.16, 0, 0.35, d / 2 - 0.05, MT.stone2); // 根元の張り出し
  return g;
}

/**
 * 切妻屋根：スレートの二枚の斜面（局所の棟は z 方向）と、棟の鉛、両端の石の妻壁（三角）。
 * alongX なら棟を x 方向に
 */
function gableRoof(par, cx, cz, L, D, H, rise, alongX, opt = {}) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); if (alongX) g.rotation.y = Math.PI / 2; par.add(g);
  const over = opt.over ?? 0.5, endOver = opt.endOver ?? 0.3, th = 0.14;
  const ang = Math.atan2(rise, D / 2), sl = Math.hypot(rise, D / 2) + over;
  const mat = opt.mat ?? MT.slate, S = mat === MT.slate ? S_SL : 2.2;
  for (const k of [-1, 1]) {
    const r = mk(uvBox(sl, th, L + 2 * endOver, S, true), mat, k * Math.cos(ang) * (sl / 2 - 0.02), H + rise - Math.sin(ang) * (sl / 2 - 0.02) + th / 2, 0, g);
    r.rotation.z = -k * ang;
  }
  mk(new THREE.BoxGeometry(0.26, 0.16, L + 2 * endOver), opt.ridge ?? MT.lead, 0, H + rise + 0.12, 0, g);
  const ends = opt.ends ?? [true, true];
  const sh = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise)]);
  const gm = opt.gableMat ?? MT.stone;
  ends.forEach((e, i) => {
    if (!e) return;
    const dep = 0.7, t = mk(metersUV(new THREE.ExtrudeGeometry(sh, { depth: dep, bevelEnabled: false }), S_ST), gm, 0, H, i ? L / 2 - dep : -L / 2, g);
    if (opt.copings !== false) for (const k of [-1, 1]) { // 妻の笠石
      const cp = sbox(g, Math.hypot(D / 2, rise) + 0.25, 0.22, 0.85, k * D / 4, H + rise / 2 + 0.12, i ? L / 2 - 0.35 : -L / 2 + 0.35, MT.trim); cp.rotation.z = -k * ang;
    }
    void t;
  });
  return g;
}

/** 扇形の屋根：頂点から多角形の軒へ（後陣・鐘楼の四角錐） */
function fanRoof(par, apex, pts, mat = MT.slate) {
  const pos = [], uv = [];
  for (let i = 0; i < pts.length - 1; i++) {
    let a = pts[i], b = pts[i + 1];
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(apex, a));
    if (n.y < 0) [a, b] = [b, a];
    const L = a.distanceTo(b), sl = a.clone().add(b).multiplyScalar(0.5).distanceTo(apex), ou = R0() * 3;
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, apex.x, apex.y, apex.z);
    // 段（スレートの列）が軒と平行になるように：u は軒に沿って、v は勾配に沿って
    uv.push(ou, 0, ou + L / S_SL, 0, ou + L / 2 / S_SL, sl / S_SL);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  const m = mk(geo, mat, 0, 0, 0, par); return m;
}

/**
 * 草：細い三角形の葉を数枚ずつ束ねた「株」を InstancedMesh で並べる（数が多いので、株ごとにまとめて軽く）。
 * n は葉の枚数のめやす。sample(R) が [x, y, z, 高さ?] か null を返す
 */
function grassField(n, sample, h, colors, seed, opt = {}) {
  const R = rng(seed), B = opt.per ?? 10, w = (opt.w ?? 0.014) * 0.7, lean = opt.lean ?? 0.6, rad = opt.tuft ?? 0.1;
  // 株の形：根元を少しずらした葉を、向きと傾きを変えて B 枚
  const pos = [], nor = [];
  for (let i = 0; i < B; i++) {
    const a = R() * 6.28, ox = (R() - 0.5) * rad * 2, oz = (R() - 0.5) * rad * 2, hh = 0.6 + R() * 0.6, la = (R() - 0.5) * lean * 2, lb = R() * 6.28;
    const ca = Math.cos(a), sa = Math.sin(a);
    const tx = ox + Math.cos(lb) * Math.sin(la) * hh, tz = oz + Math.sin(lb) * Math.sin(la) * hh;
    pos.push(ox - ca * w, 0, oz - sa * w, ox + ca * w, 0, oz + sa * w, tx, hh * Math.cos(la), tz);
    for (let k = 0; k < 3; k++) nor.push(-sa * 0.6, 0.8, ca * 0.6); // 法線は上向き寄り（地面と同じように日を受ける）
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const cnt = Math.ceil(n / B);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), cnt); // 草は数が多いので軽い材質で
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let k = 0;
  for (let t = 0; t < cnt * 4 && k < cnt; t++) {
    const at = sample(R); if (!at) continue;
    const hh = (at[3] ?? h) * (0.7 + R() * 0.6), sw = 0.8 + R() * 0.5;
    e.set(0, R() * 6.28, 0); q.setFromEuler(e);
    p.set(at[0], at[1], at[2]); s.set(sw, hh, sw);
    mt.compose(p, q, s); im.setMatrixAt(k, mt);
    c.set(colors[(R() * colors.length) | 0]).multiplyScalar(0.8 + R() * 0.35); im.setColorAt(k, c);
    k++;
  }
  im.count = k; im.castShadow = !!opt.shadow; im.receiveShadow = true;
  im.computeBoundingBox?.(); im.computeBoundingSphere?.();
  return im;
}

/** 野の花：茎の先に平たい花（白いヒナギク・黄色いキンポウゲ・赤いヒナゲシ・青いヤグルマギク）。茎と花を一つの形にして並べる */
function wildflowers(n, sample, seed, palette) {
  const R = rng(seed);
  const head = new THREE.CircleGeometry(1, 7); head.rotateX(-Math.PI / 2); head.translate(0, 1, 0);
  const hp = head.index ? head.toNonIndexed().attributes.position.array : head.attributes.position.array;
  const pos = [-0.2, 0, 0, 0.2, 0, 0, 0, 1, 0, ...hp], col = [];
  for (let i = 0; i < 3; i++) col.push(0.42, 0.6, 0.3);       // 茎（緑）
  for (let i = 9; i < pos.length; i += 3) col.push(1, 1, 1);  // 花（色は一本ずつ）
  const nor = []; for (let i = 0; i < pos.length; i += 3) nor.push(0, 1, 0.2);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }), n);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const pal = palette ?? [['#f6f4ec', 0.035, 0.5], ['#f6f4ec', 0.03, 0.5], ['#f2d23a', 0.022, 0.4], ['#e8c020', 0.02, 0.35], ['#c8281e', 0.04, 0.2], ['#f6f4ec', 0.03, 0.4], ['#f2d23a', 0.022, 0.3], ['#5a74c8', 0.025, 0.07]];
  let k = 0;
  for (let t = 0; t < n * 4 && k < n; t++) {
    const at = sample(R); if (!at) continue;
    const [cl, r, hm] = pal[(R() * pal.length) | 0];
    const hh = 0.18 + R() * 0.35 * (hm * 2), rr = r * (0.8 + R() * 0.4);
    e.set((R() - 0.5) * 0.4, R() * 6.28, (R() - 0.5) * 0.4); q.setFromEuler(e);
    p.set(at[0], at[1], at[2]); s.set(rr, hh, rr); mt.compose(p, q, s); im.setMatrixAt(k, mt);
    c.set(cl).multiplyScalar(0.85 + R() * 0.2); im.setColorAt(k, c);
    k++;
  }
  im.count = k; im.castShadow = false; im.receiveShadow = true; im.computeBoundingBox?.(); im.computeBoundingSphere?.();
  return im;
}

/**
 * 木の葉：ゆがめた球の塊（中の暗い葉の量感）と、その表面に散らした小さな葉（InstancedMesh）。
 * blobs: [[x, y, z, r], ...]
 */
function leafMass(blobs, cols, seed, nLeaves = 1800, leafSize = 0.22) {
  const R = rng(seed), g = new THREE.Group();
  const inner = new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(128, seed, [[8, 0.4], [32, 0.3], [64, 0.3]]), [[0, cols[0]], [1, cols[1]]])), normalMap: normalMap(noiseCanvas(128, seed + 1, [[32, 0.5], [64, 0.5]]), 4), roughness: 0.95 });
  for (const [x, y, z, r] of blobs) {
    const geo = new THREE.IcosahedronGeometry(r * 0.92, 1);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + (R() - 0.5) * 0.3; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.9, p.getZ(i) * f); }
    geo.computeVertexNormals();
    mk(geo, inner, x, y, z, g);
  }
  // 葉：ひし形の小さな面
  // 葉：ひし形の小さな面を LB 枚ずつ小枝のようにまとめて一つの実体に（数を減らして軽く）
  const LB = 6, lp = [], ln = [], ev = new THREE.Euler(), qv = new THREE.Quaternion(), tv = new THREE.Vector3();
  for (let i = 0; i < LB; i++) {
    ev.set(R() * 6.28, R() * 6.28, R() * 6.28); qv.setFromEuler(ev); const o = new THREE.Vector3((R() - 0.5) * 1.6, (R() - 0.5) * 1.6, (R() - 0.5) * 1.6);
    const quad = [[0, 0, 0], [0.35, 0.5, 0.05], [0, 1, 0], [0, 0, 0], [0, 1, 0], [-0.35, 0.5, 0.05]];
    for (const [a, b, cc] of quad) { tv.set(a, b, cc).applyQuaternion(qv).add(o); lp.push(tv.x, tv.y, tv.z); }
    const nn = new THREE.Vector3(0, 0, 1).applyQuaternion(qv); if (nn.y < 0) nn.negate(); nn.y += 0.5; nn.normalize();
    for (let k = 0; k < 6; k++) ln.push(nn.x, nn.y, nn.z);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3));
  nLeaves = Math.ceil(nLeaves / LB) + blobs.length;
  const im = new THREE.InstancedMesh(lg, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), nLeaves);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const total = blobs.reduce((a, b) => a + b[3] * b[3], 0);
  let k = 0;
  for (const [x, y, z, r] of blobs) {
    const nb = Math.round(nLeaves * (r * r) / total);
    for (let i = 0; i < nb && k < nLeaves; i++) {
      v.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
      if (v.y < -0.6 && R() < 0.7) v.y *= -0.5; // 下側は少なめ
      v.multiplyScalar(r * (0.88 + R() * 0.2)); v.y *= 0.9; v.add(new THREE.Vector3(x, y, z));
      e.set(R() * 6.28, R() * 6.28, R() * 6.28); q.setFromEuler(e); const sz = leafSize * (0.8 + R() * 0.5); s.set(sz, sz, sz);
      mt.compose(v, q, s); im.setMatrixAt(k, mt);
      const up = Math.min(1, Math.max(0, (v.y - y) / r * 0.5 + 0.5));
      c.set(cols[2 + ((R() * (cols.length - 2)) | 0)]).multiplyScalar(0.8 + up * 0.55 + R() * 0.2); im.setColorAt(k, c);
      k++;
    }
  }
  im.count = k; im.castShadow = true; im.receiveShadow = true; im.computeBoundingBox?.(); im.computeBoundingSphere?.();
  g.add(im);
  return g;
}


/** 同じ材質の小さな部品を一つの形にまとめる（描画の呼び出し回数を減らす）。InstancedMesh などはそのまま */
function mergeStatic(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), byMat = new Map(), drop = [];
  g.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o === g) return;
    const a = o.geometry.attributes;
    if (!a.position || !a.normal || !a.uv || Object.keys(a).length !== 3) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.clearGroups();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo); drop.push(o);
  });
  for (const o of drop) o.parent.remove(o);
  for (const [mat, geos] of byMat) { const m = new THREE.Mesh(mergeGeometries(geos, false), mat); m.castShadow = true; m.receiveShadow = true; g.add(m); geos.forEach((x) => x.dispose()); }
  return g;
}

/* ================= 地形 ================= */

const PATHS = [
  { w: 1.4, pts: [[0.4, 60], [0.7, 30], [0.5, 18], [0.2, 9]] },                                                  // 手前から来る道
  { w: 1.2, pts: [[0.2, 9], [-2.5, 6.5], [-6, 3.2], [-10, -0.6], [-14, -5], [-20, -10], [-34, -18]] },            // 左へ
  { w: 1.2, pts: [[0.2, 9], [2.8, 6.8], [6.6, 3.6], [10.8, 0.2], [15.5, -3.6], [22, -7], [36, -11]] },             // 右へ
];
function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
/** 道の縁からの距離（負なら道の上）。縁は少し波打つ */
function pathD(x, z) {
  let d = 1e9;
  for (const P of PATHS) for (let i = 0; i < P.pts.length - 1; i++) { const [a, b] = [P.pts[i], P.pts[i + 1]]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1]) - P.w); }
  return d + Math.sin(x * 2.1 + z * 0.7) * 0.08 + Math.sin(z * 3.3 - x) * 0.05;
}
const sdBox = (x, z, x0, x1, z0, z1) => { const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1); return Math.hypot(dx, dz) - (x > x0 && x < x1 && z > z0 && z < z1 ? 0.01 : 0); };
/** 教会の足もとからの距離（おおよそ） */
function churchD(x, z) {
  return Math.min(
    sdBox(x, z, -8.4, 8.4, NZ0, NZ1), sdBox(x, z, -TX, TX, TZ0, TZ1), sdBox(x, z, -AR, AR, TZ1, AZ),
    z > AZ ? Math.hypot(x, z - AZ) - AR - 0.3 : 99,
    Math.hypot(x - CHX, z - TZ1) - CHR - 0.2, Math.hypot(x + CHX, z - TZ1) - CHR - 0.2,
  );
}
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 地面の高さ：道は踏まれて少し低く、両側は草の土手。教会の敷地はほぼ平ら、遠くはゆるやかに波打つ */
function groundH(x, z) {
  const pd = pathD(x, z);
  let h = 0.035 * Math.sin(x * 0.9 + z * 0.7) * Math.sin(z * 1.3 - x * 0.4) + 0.02 * Math.sin(x * 3.1) * Math.sin(z * 2.7);
  h += pd < 0 ? -0.09 * sstep(0, 0.5, -pd) : 0.07 * Math.exp(-pd / 0.5);
  const far = sstep(30, 70, Math.hypot(x * 0.9, z + 12));
  h += far * (1.6 + 1.4 * Math.sin(x * 0.045 + 1) + 1.0 * Math.sin(z * 0.06 + x * 0.02));
  return h;
}

function makeLand() {
  const g = new THREE.Group();
  g.add(skyDome([[0, '#1b3c8c'], [0.22, '#2a56a8'], [0.42, '#5b88c4'], [0.5, '#9cb8d8'], [1, '#a8b8b0']], 351, { radius: 220 }));
  // 地形：草地・砂の小道・教会のまわりの土。頂点の色で塗り分け
  {
    const X0 = -80, X1 = 80, Z0 = -110, Z1 = 50;
    // 格子は手前（画家の足もと〜教会の前）だけ細かく、遠くは粗く
    const warp = (lo, a, b, hi, fine, coarse) => { const xs = []; for (let v = lo; v < a; v += coarse) xs.push(v); for (let v = a; v < b; v += fine) xs.push(v); for (let v = b; v <= hi + 1e-6; v += coarse) xs.push(v); return xs; };
    const XS = warp(X0, -17, 17, X1, 0.3, 2.5), ZS = warp(Z0, -16, 27, Z1, 0.32, 2.5);
    const geo = new THREE.PlaneGeometry(1, 1, XS.length - 1, ZS.length - 1); geo.rotateX(-Math.PI / 2);
    { const p = geo.attributes.position; for (let j = 0; j < ZS.length; j++) for (let i = 0; i < XS.length; i++) { const k = j * XS.length + i; p.setX(k, XS[i] - (X0 + X1) / 2); p.setZ(k, ZS[j] - (Z0 + Z1) / 2); } }
    { const uv = geo.attributes.uv, p = geo.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, (p.getX(k) + (X0 + X1) / 2 - X0) / (X1 - X0), 1 - (p.getZ(k) + (Z0 + Z1) / 2 - Z0) / (Z1 - Z0)); }
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const sand = new THREE.Color('#f0e0bc'), sand2 = new THREE.Color('#dcc8a0'), rut = new THREE.Color('#c4ae88'), earth = new THREE.Color('#7a6a50');
    const g1 = new THREE.Color('#6a8c36'), g2 = new THREE.Color('#88a444'), g3 = new THREE.Color('#a4ac58'), g4 = new THREE.Color('#567630');
    const nz = noiseCanvas(256, 352, [[6, 0.4], [16, 0.3], [48, 0.3]]).getContext('2d').getImageData(0, 0, 256, 256).data;
    const N = (x, z) => nz[((((Math.floor(z * 3) % 256) + 256) % 256) * 256 + (((Math.floor(x * 3) % 256) + 256) % 256)) * 4] / 255;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (X0 + X1) / 2, z = pos.getZ(i) + (Z0 + Z1) / 2;
      pos.setY(i, groundH(x, z));
      const n = N(x, z), n2 = N(z * 0.7 + 50, x * 0.7);
      c.copy(g1).lerp(g2, n).lerp(n2 > 0.55 ? g3 : g4, Math.abs(n2 - 0.5) * 0.9);
      const pd = pathD(x, z);
      const pm = 1 - sstep(-0.15, 0.25, pd + (n - 0.5) * 0.5);
      if (pm > 0) { const s = sand.clone().lerp(sand2, n * 0.8); if (pd < -0.45 && pd > -0.85) s.lerp(rut, 0.35); c.lerp(s, pm); }
      const cd = churchD(x, z);
      if (cd < 1.2) c.lerp(earth, (1 - sstep(0, 1.2, cd)) * 0.7);
      const far = sstep(40, 90, Math.hypot(x, z + 10)); c.lerp(new THREE.Color('#8a9a5a'), far * 0.5);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const mat = groundMaterial([[0, '#a8a498'], [0.5, '#d0ccbe'], [1, '#f2eee2']], 353, 60, 60); mat.vertexColors = true;
    const land = new THREE.Mesh(geo, mat); land.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); land.receiveShadow = true; g.add(land);
    const far = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0x7e8e54, roughness: 1 })); far.rotation.x = -Math.PI / 2; far.position.y = -0.4; g.add(far);
  }
  // 草：手前ほど密に。道の上と教会の足もとは避ける
  const onGrass = (x0, x1, z0, z1, hgt) => (R) => { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); const pd = pathD(x, z); if (pd < 0.05 + R() * 0.15 || churchD(x, z) < 0.6) return null; return [x, groundH(x, z) - 0.02, z, hgt * (pd < 0.6 ? 1.3 : 1)]; };
  const greens = ['#6a8a30', '#7e9a3a', '#8eaa44', '#9aaa4c', '#5a7a2c', '#a8b050', '#b4aa62'];
  // 画家の足もと：見える範囲（視野の台形）だけに密に
  g.add(grassField(18000, (R) => { const z = 6 + R() * 16, hw = 1.5 + (24 - z) * 0.48, x = (R() - 0.5) * 2 * hw; const pd = pathD(x, z); if (pd < 0.05 + R() * 0.15) return null; return [x, groundH(x, z) - 0.02, z, 0.2 * (pd < 0.5 ? 1.3 : 1)]; }, 0.2, greens, 361, { w: 0.011 }));
  g.add(grassField(3000, onGrass(-16, 16, 6, 22, 0.24), 0.24, greens, 367, { w: 0.014 }));
  g.add(grassField(10000, onGrass(-28, 28, -14, 6, 0.3), 0.3, greens, 362, { w: 0.018 }));
  g.add(grassField(2500, onGrass(-34, 34, -30, -14, 0.45), 0.45, greens, 363, { w: 0.03 }));
  // 道の縁の背の高い草（刈られていない縁）
  g.add(grassField(3000, (R) => { const P = PATHS[(R() * 3) | 0], i = (R() * (P.pts.length - 1)) | 0, t = R(); const [a, b] = [P.pts[i], P.pts[i + 1]]; const x0 = a[0] + (b[0] - a[0]) * t, z0 = a[1] + (b[1] - a[1]) * t; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), sd = R() < 0.5 ? -1 : 1, o = P.w + 0.15 + R() * 0.5; const x = x0 - dz / L * o * sd, z = z0 + dx / L * o * sd; if (pathD(x, z) < 0.05 || churchD(x, z) < 0.5 || z > 26) return null; return [x, groundH(x, z) - 0.02, z]; }, 0.32, ['#7a8a3a', '#8a9442', '#9a9a50', '#6a7a30'], 364, { w: 0.018, lean: 0.7 }));
  // 野の花：手前の草地と道の縁
  g.add(wildflowers(1800, (R) => { const x = -16 + R() * 32, z = -8 + R() * 32; const pd = pathD(x, z); if (pd < 0.15 || churchD(x, z) < 1) return null; if (pd > 2.5 && R() < 0.6) return null; return [x, groundH(x, z) - 0.02, z]; }, 365));
  // 道の小石
  {
    const n = 1200, R = rng(366), geo = new THREE.OctahedronGeometry(1, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), n);
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let k = 0;
    for (let t = 0; t < n * 6 && k < n; t++) {
      const P = PATHS[(R() * 3) | 0], i = (R() * (P.pts.length - 1)) | 0, tt = R(); const [a, b] = [P.pts[i], P.pts[i + 1]];
      const x = a[0] + (b[0] - a[0]) * tt + (R() - 0.5) * 2.6, z = a[1] + (b[1] - a[1]) * tt + (R() - 0.5) * 2.6;
      if (pathD(x, z) > -0.1 || z > 30 || Math.abs(x) > 30) continue;
      const r = 0.008 + R() * R() * 0.03; e.set(R() * 6, R() * 6, R() * 6); q.setFromEuler(e); s.set(r * (1 + R()), r * 0.6, r * (1 + R()));
      p.set(x, groundH(x, z) + r * 0.1, z); mt.compose(p, q, s); im.setMatrixAt(k, mt);
      c.set(['#bdb29a', '#a89c84', '#d2c8b0', '#8e8676', '#c8bca0'][(R() * 5) | 0]); im.setColorAt(k, c); k++;
    }
    im.count = k; im.receiveShadow = true; g.add(im);
  }
  // 低い石垣（教会の敷地と畑・庭の境）：乱石積みに笠石
  const wall = (ax, az, bx, bz, hgt = 0.95) => {
    const L = Math.hypot(bx - ax, bz - az), w = new THREE.Group(); w.position.set((ax + bx) / 2, groundH((ax + bx) / 2, (az + bz) / 2) - 0.1, (az + bz) / 2); w.rotation.y = Math.atan2(-(bz - az), bx - ax); g.add(w);
    mk(uvBox(L, hgt, 0.55, 2.4), MT.rubble, 0, hgt / 2, 0, w);
    const cp = mk(uvBox(L + 0.1, 0.16, 0.66, 2.4), MT.trim, 0, hgt + 0.08, 0, w); cp.scale.y = 1;
    // 石垣の根元の草
    w.add(grassField(Math.round(L * 60), (R) => [(R() - 0.5) * L, 0.05, (R() < 0.5 ? -1 : 1) * (0.3 + R() * 0.25)], 0.45, ['#6a7a30', '#7a8a3a', '#5a6a2a'], 370 + Math.round(L * 10), { w: 0.02 }));
  };
  wall(-10.5, -9.6, -19, -15.3); wall(-19, -15.3, -30, -21);
  wall(10.2, -8.4, 18.5, -11.6); wall(18.5, -11.6, 30, -15);
  // 村の家（右奥、石垣の向こう）：漆喰の壁と瓦屋根、鎧戸
  const house = (x, z, ry, W, D, H, rise) => {
    const h = new THREE.Group(); h.position.set(x, groundH(x, z) - 0.1, z); h.rotation.y = ry; g.add(h);
    mk(new THREE.BoxGeometry(W, H, D), MT.plaster, 0, H / 2, 0, h);
    sbox(h, W + 0.08, 0.5, D + 0.08, 0, 0.25, 0, MT.rubble);
    gableRoof(h, 0, 0, W, D, H, rise, true, { mat: MT.tile, ridge: MT.tile, gableMat: MT.plaster, copings: false, over: 0.4 });
    for (const wx of [-W / 3, 0, W / 3]) for (const wy of [1.5, H - 1.4]) {
      if (wx === 0 && wy === 1.5) { mk(new THREE.BoxGeometry(1.0, 2.1, 0.08), MT.louver, 0, 1.05, D / 2 + 0.02, h); continue; }
      mk(new THREE.BoxGeometry(0.75, 1.05, 0.06), MT.void, wx, wy, D / 2 + 0.02, h);
      for (const k of [-1, 1]) mk(new THREE.BoxGeometry(0.38, 1.05, 0.05), MT.shutter, wx + k * 0.6, wy, D / 2 + 0.06, h);
    }
    sbox(h, 0.7, 1.6, 0.6, W / 3, H + rise * 0.6 + 0.5, -D / 5, MT.rubble);
  };
  house(19, -24, -0.35, 8, 6, 5.6, 2.6);
  house(-24, -30, 0.4, 7, 5.5, 5, 2.4);
  house(27, -34, -0.2, 9, 6, 6, 2.8);
  // 遠くの木立（オワーズ川の谷の斜面）
  for (let k = 0; k < 16; k++) {
    const R = rng(380 + k), x = -70 + k * 9.3 + R() * 4, z = -62 - R() * 18;
    if (Math.abs(x) < 10) continue;
    const blobs = []; for (let i = 0; i < 6; i++) blobs.push([(R() - 0.5) * 7, 3 + R() * 5, (R() - 0.5) * 4, 2.2 + R() * 1.8]);
    const f = leafMass(blobs, ['#3a5228', '#56703a', '#4e6a32', '#64803e', '#748a46'], 390 + k, 400, 0.7); f.position.set(x, groundH(x, z) - 0.3, z); f.traverse((o) => { o.castShadow = false; }); g.add(f);
  }
  // 教会の壁ぎわの低い茂み
  for (const [x, z, s] of [[-5.2, -11.5, 1], [5.4, -11.4, 0.8], [-12.3, -10.8, 1.1], [12.6, -11, 0.9]]) {
    const R = rng(400 + Math.round(x * 10)); const blobs = []; for (let i = 0; i < 4; i++) blobs.push([(R() - 0.5) * 1.8 * s, 0.4 + R() * 0.4, (R() - 0.5) * 0.8, (0.45 + R() * 0.3) * s]);
    const f = leafMass(blobs, ['#2a3a1e', '#43582a', '#3e5626', '#55702e', '#64783a'], 410 + Math.round(x), 500, 0.14); f.position.set(x, 0, z); g.add(f);
  }
  return mergeStatic(g);
}

/* ================= 教会 ================= */

function makeChurch(part) { return mergeStatic(makeChurch0(part)); }
function makeChurch0(part) {
  const g = new THREE.Group();
  const PI = Math.PI;
  if (part === 'nave') {
    // 身廊（翼廊の西へ伸びる、高い切妻）と、その両脇の低い側廊（片流れ屋根）
    const L = NZ1 - NZ0, cz = (NZ0 + NZ1) / 2;
    sbox(g, NW, NH, L, 0, NH / 2, cz);
    gableRoof(g, 0, cz, L, NW, NH, NRISE, false, { ends: [true, false] });
    sbox(g, NW + 0.5, 0.25, L, 0, NH - 0.2, cz, MT.trim); // 軒の蛇腹
    for (const s of [-1, 1]) {
      const ax = s * (NW / 2 + 1.9);
      sbox(g, 3.8, 6, L - 2, ax, 3, cz - 1, MT.stone2);
      sbox(g, 4.0, 0.7, L - 1.8, ax, 0.35, cz - 1, MT.stone);
      const ang = Math.atan2(2.2, 3.8), sl = Math.hypot(2.2, 3.8) + 0.5;
      const r = mk(uvBox(sl, 0.14, L - 1.6, S_SL, true), MT.slate, s * (NW / 2 + Math.cos(ang) * sl / 2 - 0.05), 6 + 2.2 / 2 + 0.1 - 0.15, cz - 1, g); r.rotation.z = -s * ang;
      for (let k = 0; k < 4; k++) {
        const z = NZ1 - 3.2 - k * 4.4;
        windowAt(g, s * (NW / 2 + 3.8), 1.9, z, s * PI / 2, 1.0, 2.8);
        windowAt(g, s * NW / 2, 8.6, z, s * PI / 2, 0.8, 1.8);           // 高窓
        buttress(g, s * (NW / 2 + 3.8), z - 2.2, s * PI / 2, 5.2, 0.6, 1.0);
      }
    }
    return g;
  }
  if (part === 'transept') {
    // 翼廊：左右へ伸びる腕。端の妻壁に二連の尖頭窓と丸窓、角に控え壁。東の面には半円の小礼拝堂
    const cz = (TZ0 + TZ1) / 2, D = TZ1 - TZ0;
    sbox(g, 2 * TX, TH, D, 0, TH / 2, cz);
    sbox(g, 2 * TX + 0.3, 0.8, D + 0.3, 0, 0.4, cz, MT.stone2);
    sbox(g, 2 * TX + 0.4, 0.25, D + 0.4, 0, TH - 0.15, cz, MT.trim);
    gableRoof(g, 0, cz, 2 * TX, D, TH, TRISE, true, { over: 0.45 });
    for (const s of [-1, 1]) {
      const ex = s * TX;
      windowAt(g, ex, 3.4, cz - 1.15, s * PI / 2, 1.15, 4.6);
      windowAt(g, ex, 3.4, cz + 1.15, s * PI / 2, 1.15, 4.6);
      // 妻の丸窓
      const oc = new THREE.Group(); oc.position.set(ex + s * 0.06, TH + 1.5, cz); oc.rotation.y = s * PI / 2; g.add(oc);
      mk(new THREE.CircleGeometry(0.62, 24), MT.glass, 0, 0, 0.36, oc);
      mk(new THREE.TorusGeometry(0.72, 0.15, 8, 28), MT.trim, 0, 0, 0.4, oc);
      // 角の控え壁（二方向）
      for (const zs of [TZ1, TZ0]) {
        const fz = zs === TZ1 ? 1 : -1;
        buttress(g, ex - s * 0.45, zs, fz > 0 ? 0 : PI, 8.4, 0.8, 1.5);
        buttress(g, ex, zs - fz * 0.5, s * PI / 2, 8.4, 0.8, 1.5);
      }
      // 東の面：小礼拝堂（半円）と、その上の窓
      const cx = s * CHX;
      const cyl = new THREE.CylinderGeometry(CHR, CHR, CHH, 24, 1, true, -PI / 2, PI);
      { const uv = cyl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * PI * CHR / S_ST, uv.getY(i) * CHH / S_ST); }
      mk(cyl, MT.stone, cx, CHH / 2, TZ1, g);
      const pl = new THREE.CylinderGeometry(CHR + 0.15, CHR + 0.2, 0.7, 24, 1, false, -PI / 2, PI); mk(pl, MT.stone2, cx, 0.35, TZ1, g);
      const cor = new THREE.CylinderGeometry(CHR + 0.2, CHR + 0.2, 0.22, 24, 1, false, -PI / 2, PI); mk(cor, MT.trim, cx, CHH, TZ1, g);
      const pts = []; for (let i = 0; i <= 8; i++) { const a = -PI / 2 + (i / 8) * PI; pts.push(new THREE.Vector3(cx + Math.sin(a) * (CHR + 0.35), CHH - 0.05, TZ1 + Math.cos(a) * (CHR + 0.35))); }
      fanRoof(g, new THREE.Vector3(cx, CHH + 2.0, TZ1 + 0.05), pts);
      for (const a of [-0.9, 0, 0.9]) windowAt(g, cx + Math.sin(a) * CHR, 1.5, TZ1 + Math.cos(a) * CHR, a, 0.55, 1.8, { frame: 0.12, depth: 0.14 });
      windowAt(g, cx, 7.0, TZ1, 0, 0.9, 2.3);
      windowAt(g, s * (TX - 2.0), 3.0, TZ1, 0, 0.9, 3.2);
    }
    return g;
  }
  if (part === 'apse') {
    // 内陣（まっすぐな一間）と、半十角形の後陣。各面に高い尖頭窓、角に控え壁、スレートの扇形屋根
    const bz0 = TZ1 - 0.2, bl = AZ - bz0;
    sbox(g, NW, AH, bl, 0, AH / 2, bz0 + bl / 2);
    sbox(g, NW + 0.3, 0.8, bl, 0, 0.4, bz0 + bl / 2, MT.stone2);
    sbox(g, NW + 0.45, 0.28, bl, 0, AH - 0.1, bz0 + bl / 2, MT.trim);
    sbox(g, NW + 0.24, 0.18, bl, 0, 4.0, bz0 + bl / 2, MT.trim);
    gableRoof(g, 0, bz0 + bl / 2 - 0.15, bl + 0.3, NW, AH, ARISE, false, { ends: [false, false], endOver: 0 });
    for (const s of [-1, 1]) windowAt(g, s * NW / 2, 4.2, bz0 + bl / 2, s * PI / 2, 1.2, 5.0, { mullion: true });
    const nF = 5, ph = (i) => -PI / 2 + (i / nF) * PI;
    const V = (a, r) => [Math.sin(a) * r, AZ + Math.cos(a) * r];
    const apothem = AR * Math.cos(PI / (2 * nF));
    for (let i = 0; i < nF; i++) {
      const a0 = ph(i), a1 = ph(i + 1), am = (a0 + a1) / 2;
      const [x0, z0] = V(a0, AR), [x1, z1] = V(a1, AR), chord = Math.hypot(x1 - x0, z1 - z0);
      const face = new THREE.Group(); face.position.set(Math.sin(am) * apothem, 0, AZ + Math.cos(am) * apothem); face.rotation.y = am; g.add(face);
      sbox(face, chord + 0.1, AH, 0.9, 0, AH / 2, -0.45);
      sbox(face, chord + 0.35, 0.8, 1.05, 0, 0.4, -0.4, MT.stone2);           // 腰の張り出し
      sbox(face, chord + 0.5, 0.28, 1.2, 0, AH - 0.1, -0.45, MT.trim);         // 軒の蛇腹
      sbox(face, chord + 0.2, 0.18, 1.1, 0, 4.0, -0.45, MT.trim);              // 窓の下の水平帯
      windowAt(face, 0, 4.25, 0, 0, 1.25, 5.0, { mullion: true });
      // 軒下の持ち送り（コーベル）
      for (let k = 0; k < 4; k++) sbox(face, 0.2, 0.25, 0.25, (k - 1.5) * chord / 4.2, AH - 0.38, 0.1, MT.trim);
    }
    for (let i = 0; i <= nF; i++) { const a = ph(i); const [x, z] = V(a, AR - 0.05); buttress(g, x, z, a, 8.8, 0.8, 1.6); }
    // 屋根：内陣の切妻の端から、多角形の軒へ
    const over = 0.5, ang = Math.atan2(ARISE, NW / 2), eY = AH - over * Math.sin(ang) + 0.1, eR = AR + over * Math.cos(ang);
    const pts = []; for (let i = 0; i <= nF; i++) { const a = ph(i); const r = i === 0 || i === nF ? eR : eR / Math.cos(PI / (2 * nF)) * 1.0; const [x, z] = V(a, r); pts.push(new THREE.Vector3(x, eY, z)); }
    pts[0].z = pts[nF].z = AZ;
    fanRoof(g, new THREE.Vector3(0, AH + ARISE + 0.1, AZ), pts);
    mk(new THREE.SphereGeometry(0.18, 10, 8), MT.lead, 0, AH + ARISE + 0.2, AZ, g); // 頂部の鉛の飾り
    return g;
  }
  if (part === 'tower') {
    // 交差部の鐘楼：下の段は簡素、上の段（鐘の階）に各面二連の半円アーチの開口（鎧板）、隅の付柱、軒の蛇腹
    const h = TT - TB;
    sbox(g, TW, h, TW, 0, TB + h / 2, TWZ);
    sbox(g, TW + 0.3, 0.3, TW + 0.3, 0, 16.4, TWZ, MT.trim);
    sbox(g, TW + 0.5, 0.4, TW + 0.5, 0, TT - 0.1, TWZ, MT.trim);
    for (let f = 0; f < 4; f++) {
      const a = (f * PI) / 2, nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
      const face = new THREE.Group(); face.position.set(nx * TW / 2, 0, TWZ + nz * TW / 2); face.rotation.y = a; g.add(face);
      for (const k of [-1, 1]) {
        windowAt(face, k * 0.85, 17.0, 0, 0, 0.95, 3.2, { round: true, open: true, frame: 0.16, depth: 0.3 });
        sbox(face, 0.55, TT - 16.6, 0.18, k * (TW / 2 - 0.27), (TT + 16.6) / 2, 0.06);    // 隅の付柱
      }
      // 二連の開口の間の小円柱と柱頭
      const col = mk(new THREE.CylinderGeometry(0.11, 0.12, 2.3, 10), MT.trim, 0, 18.1, 0.18, face);
      sbox(face, 0.36, 0.2, 0.36, 0, 19.35, 0.18, MT.trim); void col;
      // 下の段の細い窓（ロマネスクの小窓）
      windowAt(face, 0, 14.4, 0, 0, 0.45, 1.3, { round: true, frame: 0.1, depth: 0.14 });
      // 軒下の持ち送り
      for (let k = 0; k < 7; k++) sbox(face, 0.18, 0.24, 0.24, (k - 3) * 0.75, TT - 0.42, 0.1, MT.trim);
      void tx; void tz;
    }
    return g;
  }
  if (part === 'spire') {
    // 鐘楼の屋根：低い四角錐のスレート屋根、頂部に鉄の十字架と風見鶏
    const o = TW / 2 + 0.45, y = TT + 0.05;
    const pts = [[-o, -o], [o, -o], [o, o], [-o, o], [-o, -o]].map(([x, z]) => new THREE.Vector3(x, y, TWZ + z));
    const top = new THREE.Vector3(0, TT + TRF, TWZ);
    fanRoof(g, top, pts);
    // 隅棟の鉛
    for (const [x, z] of [[-o, -o], [o, -o], [o, o], [-o, o]]) {
      const a = new THREE.Vector3(x, y, TWZ + z), len = a.distanceTo(top);
      const r = mk(new THREE.BoxGeometry(0.14, len, 0.14), MT.lead, 0, 0, 0, g); r.position.copy(a).add(top).multiplyScalar(0.5); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(a).normalize());
    }
    mk(new THREE.SphereGeometry(0.2, 12, 10), MT.lead, 0, TT + TRF + 0.05, TWZ, g);
    mk(new THREE.CylinderGeometry(0.04, 0.05, 1.8, 8), MT.iron, 0, TT + TRF + 0.9, TWZ, g);
    mk(new THREE.BoxGeometry(0.7, 0.06, 0.06), MT.iron, 0, TT + TRF + 1.25, TWZ, g);
    const cock = new THREE.Shape([[0, 0], [0.35, 0.05], [0.45, 0.3], [0.3, 0.25], [0.25, 0.4], [0.1, 0.2], [-0.25, 0.35], [-0.2, 0.05]].map(([a, b]) => new THREE.Vector2(a, b)));
    mk(new THREE.ExtrudeGeometry(cock, { depth: 0.02, bevelEnabled: false }), MT.iron, -0.1, TT + TRF + 1.82, TWZ, g);
    return g;
  }
  return g;
}

/* ================= 動かせる小物 ================= */

/** 左の木（落葉樹）：幹から太い枝が分かれ、枝先に葉の塊 */
function makeTree(i) {
  const spec = [[0, 0, 9, 501], [2.6, -1.4, 7.5, 502], [-2.4, 1.1, 8, 503]][i];
  const [x, z, h, seed] = spec; const R = rng(seed);
  const t = new THREE.Group(); t.position.set(x, 0, z);
  const up = new THREE.Vector3(0, 1, 0);
  const trunkH = h * 0.42;
  mk(new THREE.CylinderGeometry(h * 0.025, h * 0.04, trunkH, 10), MT.bark, 0, trunkH / 2, 0, t);
  const blobs = [];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + R() * 0.8, out = 0.35 + R() * 0.4, len = h * (0.3 + R() * 0.12);
    const dir = new THREE.Vector3(Math.cos(a) * out, 1, Math.sin(a) * out).normalize();
    const base = new THREE.Vector3(0, trunkH * (0.85 + R() * 0.15), 0);
    const br = mk(new THREE.CylinderGeometry(h * 0.008, h * 0.02, len, 7), MT.bark, 0, 0, 0, t);
    br.quaternion.setFromUnitVectors(up, dir); br.position.copy(base).addScaledVector(dir, len / 2);
    const tip = base.clone().addScaledVector(dir, len);
    blobs.push([tip.x, tip.y + h * 0.02, tip.z, h * (0.13 + R() * 0.05)]);
    blobs.push([tip.x * 0.6 + (R() - 0.5), tip.y - h * 0.1, tip.z * 0.6 + (R() - 0.5), h * (0.11 + R() * 0.04)]);
  }
  blobs.push([0, h * 0.82, 0, h * 0.17]);
  t.add(leafMass(blobs, ['#26361c', '#40562e', '#4a682e', '#5e7c38', '#6e8a42', '#3e5a2a'], seed + 10, 2600, 0.24));
  const g = new THREE.Group(); g.add(t); return mergeStatic(g);
}

/** 右の茂み：低い灌木の塊（ニワトコ・サンザシのような） */
function makeBush() {
  const R = rng(511); const blobs = [];
  for (let k = 0; k < 10; k++) blobs.push([(R() - 0.5) * 4.2, 0.7 + R() * 1.4, (R() - 0.5) * 2.0, 0.7 + R() * 0.55]);
  const g = leafMass(blobs, ['#26361c', '#3c522e', '#46622e', '#587436', '#68823e'], 512, 2600, 0.2);
  // 白い花房（ニワトコ）を少し
  g.add(wildflowers(60, (R2) => { const b = blobs[(R2() * blobs.length) | 0]; const v = new THREE.Vector3(R2() - 0.5, R2() * 0.8, R2() - 0.5).normalize().multiplyScalar(b[3] * 0.95); return [b[0] + v.x, b[1] + v.y - 0.05, b[2] + v.z]; }, 513, [['#f2eee0', 0.07, 0.05]]));
  return g;
}

/** 歩く農婦：濃い色の長いスカート、ブラウス、前掛け、白い頭巾。左の道を奥へ歩いていく */
function makeWoman() {
  const g = new THREE.Group();
  const p = personFigure(['#4a5468', '#272b36'], 1.6, { skirt: true, bonnet: '#f2eee4', apron: '#5a5a62', pose: 'walk', armsForward: 0.15, bend: 0.35, rolled: false });
  g.add(p);
  // 腕にかけた籠
  const basket = mk(new THREE.CylinderGeometry(0.2, 0.15, 0.2, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x9a7a4a, roughness: 0.95, side: THREE.DoubleSide }), 0.3, 0.85, 0.05, g);
  const handle = mk(new THREE.TorusGeometry(0.19, 0.012, 6, 16, Math.PI), basket.material, 0.3, 0.95, 0.05, g); handle.rotation.y = Math.PI / 2;
  return g;
}

/** 手前の花：野の花（ヒナギク・キンポウゲ）と、穂の出た草の株 */
function makeFlowers(seed) {
  const g = new THREE.Group();
  const area = (R) => { const a = R() * 6.28, r = Math.sqrt(R()); return [Math.cos(a) * r * 1.3, 0, Math.sin(a) * r * 0.9]; };
  g.add(grassField(900, (R) => area(R), 0.45, ['#5a7a2a', '#6e8a34', '#7e9a3c', '#8a9a44', '#9a9a50'], seed, { w: 0.018, lean: 0.7, shadow: true }));
  g.add(wildflowers(280, (R) => area(R), seed + 1, [['#f6f4ec', 0.05, 0.6], ['#f6f4ec', 0.045, 0.55], ['#f2d23a', 0.038, 0.5], ['#e8c020', 0.032, 0.45], ['#d23a24', 0.05, 0.4]]));
  return g;
}

export async function buildWorldAuvers(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  R0 = rng(1);
  MT = materials();
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0xb8ccf0, 0x7a7a52, 0.9));
  // 午後の日：教会の左奥（南西）から。東の面（後陣）は半ば影になり、手前の道は日なた（絵と同じ）
  const sun = new THREE.DirectionalLight(0xfff0d6, 3.2); sun.position.set(-34, 30, -6); sun.target.position.set(0, 0, -10);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 140 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  root.add(sun, sun.target);

  const C = (name, part, extra = {}) => ({ name, make: () => makeChurch(part), type: 'floor', pos: [0, 0, 0], rot: 0, r: 3, snapR: 1.8, recenter: true, ...extra });
  const defs = [
    C('身廊', 'nave', { r: 5 }),
    C('翼廊', 'transept', { r: 5, needs: ['身廊'] }),
    C('後陣', 'apse', { r: 3.5, needs: ['翼廊'] }),
    C('鐘楼', 'tower', { r: 2.2, needs: ['翼廊'] }),
    C('尖塔の屋根', 'spire', { r: 2, snapR: 1.3, needs: ['鐘楼'] }),
    ...[0, 1, 2].map((i) => ({ name: `左の木（${i + 1}）`, make: () => makeTree(i), type: 'floor', pos: [-14.8, 0, -9.8], rot: 0, r: 1.8, snapR: 1.5, recenter: true })),
    { name: '右の茂み', make: () => makeBush(), type: 'floor', pos: [13.5, 0, -12.5], rot: 0.2, r: 2, snapR: 1.5, recenter: true },
    { name: '歩く女性', make: () => makeWoman(), type: 'floor', pos: [-4.4, -0.06, 4.7], rot: -2.33, r: 0.6, snapR: 1.0, recenter: true },
    { name: '手前の花（左）', make: () => makeFlowers(521), type: 'floor', pos: [-3.6, 0, 14.5], rot: 0, r: 1.2, snapR: 1.0, recenter: true },
    { name: '手前の花（右）', make: () => makeFlowers(531), type: 'floor', pos: [4.0, 0, 16], rot: 0.5, r: 1.2, snapR: 1.0, recenter: true },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：小道の手前（二股の少し手前）から、教会の後陣を見上げる
  const cam = new THREE.PerspectiveCamera(60, 74 / 94, 0.1, 600);
  cam.position.set(0, 1.75, 24); cam.lookAt(0, 4.0, -14); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x2a56a8);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    envScene: (() => { const sc = new THREE.Scene(); sc.add(skyDome([[0, '#1b3c8c'], [0.22, '#2a56a8'], [0.42, '#5b88c4'], [0.5, '#9cb8d8'], [1, '#6a7a48']], 351)); return sc; })(),
    envIntensity: 0.8,
    fog: new THREE.Fog(0xa4b8d4, 90, 320),
    bounds: { x0: -26, x1: 26, z0: -34, z1: 24 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -20, x1: 20, z0: -1, zMax: 18, gap: 2.2, minHome: 3 }),
    aspect: 74 / 94, bg: 0x2a56a8, lift: 1.5, pivotDist: 14,
    camBox: { x0: -32, x1: 32, y0: 1.2, y1: 30, z0: -46, z1: 32 },
    freeTarget: new THREE.Vector3(0, 2, -6), playOffset: new THREE.Vector3(3, 9, 20), freeMaxDist: 44,
  };
}
