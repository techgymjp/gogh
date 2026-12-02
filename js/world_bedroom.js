// 《アルルの寝室》（1889年版）を「現実に再現した部屋」として3Dで作る
// 黄色い家の2階、台形のゆがんだ小部屋：石灰塗りの漆喰の壁、六角形の赤いテラコッタタイル（トメット）、
// 板の扉、小さなガラス枠の開き窓と外の鎧戸、白木の重いベッド、藁座の椅子、洗面の小机、額絵
// 絵の具の「ありえない色」はまねず、当時の実物らしい素材と色にする。光は窓からの昼の光が主役
import * as THREE from 'three';
import { rng } from './painter.js';
import { cnv, tex, M, box, cyl, soft, makePieces, finishWorld, scatterFloor, noiseCanvas, colorize, normalMap, woodMaterial, fabricMaterial } from './world_common.js';

export const ROOM = { x0: -1.75, x1: 1.75, z0: -3.4, z1: 1.2, h: 2.9 };
// 右の壁は斜め（奥ほど部屋がせまい台形）。xR(z) がその壁の位置
const SLANT = 0.2;
const xR = (z) => ROOM.x1 - SLANT * (ROOM.z1 - z) / (ROOM.z1 - ROOM.z0);
const RA = Math.atan2(SLANT, ROOM.z1 - ROOM.z0); // 右の壁の傾き
const WIN = { x: -0.55, y: 1.8, w: 0.74, h: 1.1, T: 0.42 }; // 窓の穴（T は壁の厚み）

/* ---------- 質感（すべて手続きで描く） ---------- */
/** 石灰塗りの壁：u は壁に沿って 2.4m、v は床から天井まで。下の方の汚れ・巾木・しみ・ひびを描き込む */
function limeWall(seed) {
  const W = 1024, H = 1024; const R = rng(seed);
  const [c, x] = cnv(W, H);
  const mott = colorize(noiseCanvas(256, seed, [[3, 0.45], [6, 0.3], [12, 0.15], [24, 0.1]]), [[0, '#aeb0c8'], [0.45, '#bdbfd6'], [0.7, '#c8c9dc'], [1, '#d4d4e0']]);
  x.drawImage(mott, 0, 0, W, H);
  // 刷毛の跡（石灰を重ね塗りした、ごく淡いむら）
  x.lineCap = 'round';
  for (let k = 0; k < 900; k++) {
    const px = R() * W, py = R() * H, a = R() * Math.PI, L = 30 + R() * 90;
    x.strokeStyle = R() < 0.5 ? 'rgba(236,236,246,0.025)' : 'rgba(120,126,160,0.02)'; x.lineWidth = 14 + R() * 26;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * L * 0.5 + (R() - 0.5) * 20, py + Math.sin(a) * L * 0.5, px + Math.cos(a) * L, py + Math.sin(a) * L); x.stroke();
  }
  // 細かい粒
  for (let k = 0; k < 14000; k++) { x.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(60,55,70,0.07)'; x.fillRect(R() * W, R() * H, 1 + R() * 1.5, 1 + R() * 1.5); }
  // 剥がれ（下地のベージュの漆喰がのぞく）
  for (let k = 0; k < 10; k++) {
    const px = R() * W, py = H * (0.4 + R() * 0.55), r = 1.5 + R() * 4;
    x.fillStyle = 'rgba(200,188,170,0.6)'; x.beginPath();
    for (let a = 0; a < 7; a++) { const rr = r * (0.6 + R() * 0.7); x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.8); }
    x.fill(); x.strokeStyle = 'rgba(110,100,110,0.35)'; x.lineWidth = 0.8; x.stroke();
  }
  // ひび
  for (let k = 0; k < 9; k++) {
    let px = R() * W, py = R() * H * 0.8; x.strokeStyle = 'rgba(90,85,100,0.32)'; x.lineWidth = 0.7 + R() * 0.5; x.beginPath(); x.moveTo(px, py);
    for (let s = 0; s < 10 + R() * 14; s++) { px += (R() - 0.5) * 16; py += 4 + R() * 12; x.lineTo(px, py); } x.stroke();
  }
  // 雨じみ・手あか（茶色い輪）
  for (let k = 0; k < 4; k++) {
    const px = R() * W, py = H * (0.15 + R() * 0.6), r = 30 + R() * 70;
    const g = x.createRadialGradient(px, py, r * 0.2, px, py, r);
    g.addColorStop(0, 'rgba(160,140,110,0.05)'); g.addColorStop(0.8, 'rgba(150,125,95,0.12)'); g.addColorStop(1, 'rgba(150,125,95,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(px, py, r, r * 1.3, 0, 0, 7); x.fill();
  }
  // 釘の穴
  for (let k = 0; k < 10; k++) { x.fillStyle = 'rgba(50,45,50,0.6)'; x.beginPath(); x.arc(R() * W, R() * H * 0.6, 1.5, 0, 7); x.fill(); }
  // 天井ぎわのすす、床ぎわの汚れ
  let g = x.createLinearGradient(0, 0, 0, H * 0.12); g.addColorStop(0, 'rgba(70,64,74,0.22)'); g.addColorStop(1, 'rgba(70,64,74,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H * 0.12);
  g = x.createLinearGradient(0, H, 0, H * 0.72); g.addColorStop(0, 'rgba(96,78,60,0.4)'); g.addColorStop(1, 'rgba(96,78,60,0)'); x.fillStyle = g; x.fillRect(0, H * 0.72, W, H * 0.28);
  // 巾木：トメットと同じテラコッタの細長いタイル（高さ 9cm、長さ 30cm）
  const bh = Math.round(H * 0.09 / ROOM.h), jw = W * 0.3 / 2.4;
  for (let i = 0; i * jw < W; i++) {
    x.fillStyle = ['#8e4630', '#9a5036', '#84402c', '#a0573c'][(R() * 4) | 0]; x.fillRect(i * jw, H - bh, jw, bh);
    x.fillStyle = 'rgba(60,40,30,0.8)'; x.fillRect(i * jw, H - bh, 2, bh);
  }
  x.fillStyle = 'rgba(70,55,45,0.85)'; x.fillRect(0, H - bh - 2, W, 2);
  x.fillStyle = 'rgba(255,220,190,0.12)'; x.fillRect(0, H - bh, W, 2);
  return c;
}
/** トメット：六角形の赤いテラコッタタイル（対辺 15cm）。すり減り・欠け・目地 */
const TILE_SPAN = 1.8; // 1枚の絵で覆う床の幅（m）
function tomette(seed) {
  const W = 1024, H = 1036, NC = 12, NR = 14; const R = rng(seed);
  const [c, x] = cnv(W, H), [hc, hx] = cnv(W, H);
  const dx = W / NC, dy = H / NR, s = dy / 1.5;
  x.fillStyle = '#5a4234'; x.fillRect(0, 0, W, H);
  hx.fillStyle = '#202020'; hx.fillRect(0, 0, W, H);
  const cols = ['#9c4a30', '#a8543a', '#8f412a', '#b25e40', '#a04c2e', '#96462e', '#b8694a', '#87402c'];
  const hex = (ctx, cx0, cy0, k) => {
    ctx.beginPath();
    for (const [ax, ay] of [[0, -s], [dx / 2, -s / 2], [dx / 2, s / 2], [0, s], [-dx / 2, s / 2], [-dx / 2, -s / 2]]) ctx.lineTo(cx0 + ax * k, cy0 + ay * k);
    ctx.closePath();
  };
  for (let r = -1; r <= NR; r++) for (let q = -1; q <= NC; q++) {
    const cx0 = q * dx + (r & 1 ? dx / 2 : 0), cy0 = r * dy;
    // 一枚ずつ焼きむらのある色
    const base = new THREE.Color(cols[(R() * cols.length) | 0]).offsetHSL((R() - 0.5) * 0.02, (R() - 0.5) * 0.08, (R() - 0.5) * 0.06);
    // 端の絵の外にはみ出す分は、反対側にも同じ物を描く（つなぎ目なく繰り返す）
    for (const [ox, oy] of [[0, 0], [W, 0], [-W, 0], [0, H], [0, -H]]) {
      const X = cx0 + ox, Y = cy0 + oy;
      if (X < -dx || X > W + dx || Y < -dy || Y > H + dy) continue;
      x.fillStyle = `#${base.getHexString()}`; hex(x, X, Y, 0.93); x.fill();
      const g = x.createRadialGradient(X - dx * 0.15, Y - s * 0.2, 2, X, Y, s);
      g.addColorStop(0, 'rgba(210,140,100,0.18)'); g.addColorStop(1, 'rgba(60,20,10,0.18)');
      x.fillStyle = g; hex(x, X, Y, 0.93); x.fill();
      hx.fillStyle = '#d0d0d0'; hex(hx, X, Y, 0.93); hx.fill();
      hx.fillStyle = '#e8e8e8'; hex(hx, X, Y, 0.8); hx.fill();
    }
  }
  // 焼きむら・すり減り（細かいノイズを重ねる）
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.5;
  x.drawImage(colorize(noiseCanvas(256, seed + 1, [[8, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#b89a90'], [1, '#ffffff']]), 0, 0, W, H);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  for (let k = 0; k < 90; k++) { // すり減って白っぽくなった所
    const px = R() * W, py = R() * H, r = 20 + R() * 50;
    const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(200,150,120,0.12)'); g.addColorStop(1, 'rgba(214,160,128,0)');
    x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r);
  }
  for (let k = 0; k < 9000; k++) { x.fillStyle = R() < 0.6 ? 'rgba(50,20,10,0.18)' : 'rgba(240,200,170,0.15)'; x.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 1.5); }
  for (let k = 0; k < 70; k++) { // 角の欠け
    const px = R() * W, py = R() * H, r = 2 + R() * 4;
    x.fillStyle = 'rgba(90,64,50,0.9)'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
    hx.fillStyle = '#404040'; hx.beginPath(); hx.arc(px, py, r, 0, 7); hx.fill();
  }
  for (let k = 0; k < 40; k++) { x.strokeStyle = 'rgba(60,30,20,0.3)'; x.lineWidth = 0.8; const px = R() * W, py = R() * H; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 30, py + (R() - 0.5) * 30); x.stroke(); }
  hx.filter = 'blur(1.5px)'; hx.drawImage(hc, 0, 0); hx.filter = 'none';
  return [c, hc];
}
/** 塗った木（扉・窓・鎧戸）：板目、継ぎ目の溝、はげた塗装から下の木がのぞく */
function paintedWood(base, seed, nPlanks = 0, W = 256, H = 512) {
  const [c, x] = cnv(W, H), [hc, hx] = cnv(W, H); const R = rng(seed);
  const b = new THREE.Color(base);
  x.fillStyle = base; x.fillRect(0, 0, W, H); hx.fillStyle = '#909090'; hx.fillRect(0, 0, W, H);
  for (let i = 0; i < Math.max(1, nPlanks); i++) {
    const pw = W / Math.max(1, nPlanks), t = b.clone().offsetHSL(0, (R() - 0.5) * 0.04, (R() - 0.5) * 0.05);
    x.fillStyle = `#${t.getHexString()}`; x.fillRect(i * pw, 0, pw, H);
  }
  // 塗りの下の木目が筋になって浮く
  for (let k = 0; k < 500; k++) {
    const px = R() * W, py = R() * H, L = 30 + R() * 120;
    x.strokeStyle = R() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'; x.lineWidth = 1 + R() * 2;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 3, py + L); x.stroke();
    hx.strokeStyle = R() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)'; hx.lineWidth = 1.5; hx.beginPath(); hx.moveTo(px, py); hx.lineTo(px, py + L); hx.stroke();
  }
  for (let i = 1; i < nPlanks; i++) { const px = i * W / nPlanks; x.fillStyle = 'rgba(30,30,30,0.55)'; x.fillRect(px - 1.5, 0, 3, H); hx.fillStyle = '#000'; hx.fillRect(px - 2.5, 0, 5, H); }
  // 塗装のはげ（縁と下の方に多い）
  for (let k = 0; k < 60; k++) {
    const edge = R() < 0.5, px = edge ? (R() < 0.5 ? R() * 14 : W - R() * 14) : R() * W, py = edge ? R() * H : H * (0.7 + R() * 0.3);
    x.fillStyle = R() < 0.5 ? 'rgba(120,92,62,0.7)' : 'rgba(150,118,84,0.6)';
    x.beginPath(); x.ellipse(px, py, 1 + R() * 5, 2 + R() * 10, 0, 0, 7); x.fill();
  }
  const g = x.createLinearGradient(0, H, 0, H * 0.75); g.addColorStop(0, 'rgba(60,48,36,0.35)'); g.addColorStop(1, 'rgba(60,48,36,0)'); x.fillStyle = g; x.fillRect(0, H * 0.75, W, H * 0.25);
  return [c, hc];
}
/** 藁座（い草を編んだ座面）：4つの三角形に、各辺と平行な撚った草の列 */
function rushSeat(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N);
  x.fillStyle = '#7a6434'; x.fillRect(0, 0, N, N);
  for (let side = 0; side < 4; side++) {
    x.save(); x.translate(N / 2, N / 2); x.rotate(side * Math.PI / 2); x.translate(-N / 2, -N / 2);
    for (let k = 0; k < N / 2; k += 5) {
      for (let s = k; s < N - k; s += 6) {
        const t = 0.75 + R() * 0.35;
        x.fillStyle = `rgb(${(196 * t) | 0},${(168 * t) | 0},${(98 * t) | 0})`;
        x.beginPath(); x.ellipse(s + 3, k + 2.5, 3.4, 2.1, 0.5, 0, 7); x.fill();
      }
    }
    x.restore();
  }
  x.strokeStyle = 'rgba(60,44,20,0.6)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, 0); x.lineTo(N, N); x.moveTo(N, 0); x.lineTo(0, N); x.stroke();
  return c;
}
/** 油絵（額の中の絵）：筆の跡を重ねて描く */
function oil(x, R, cols, n, area, len = 6, wid = 3) {
  const [ax, ay, aw, ah] = area;
  for (let k = 0; k < n; k++) {
    const px = ax + R() * aw, py = ay + R() * ah, a = R() * Math.PI;
    x.strokeStyle = cols[(R() * cols.length) | 0]; x.globalAlpha = 0.5 + R() * 0.4; x.lineWidth = wid * (0.6 + R() * 0.8); x.lineCap = 'round';
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
  }
  x.globalAlpha = 1;
}
function paintingCanvas(kind, seed) {
  const R = rng(seed);
  if (kind === 'landscape') {
    const [c, x] = cnv(300, 210);
    let g = x.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, '#9fb8c8'); g.addColorStop(1, '#e0dcc0'); x.fillStyle = g; x.fillRect(0, 0, 300, 100);
    oil(x, R, ['#c8d4d8', '#e8e4d0', '#a8c0cc'], 300, [0, 0, 300, 95], 10, 4);
    x.fillStyle = '#7f8c6a'; x.beginPath(); x.moveTo(0, 96); x.quadraticCurveTo(80, 78, 160, 92); x.quadraticCurveTo(240, 84, 300, 94); x.lineTo(300, 110); x.lineTo(0, 110); x.fill();
    oil(x, R, ['#6f8a4a', '#8aa058', '#5c7440', '#a8a860'], 700, [0, 95, 300, 50], 8, 3);
    oil(x, R, ['#c8a850', '#d8bc60', '#b89440', '#a8a050'], 900, [0, 140, 300, 70], 12, 3);
    for (const [tx, ty, tr] of [[60, 98, 18], [220, 92, 24], [250, 96, 14]]) oil(x, R, ['#3e5a30', '#2e4a28', '#4e6a38'], 120, [tx - tr, ty - tr * 1.6, tr * 2, tr * 1.7], 5, 3);
    return c;
  }
  if (kind === 'drawing') {
    const [c, x] = cnv(200, 170);
    x.fillStyle = '#e6dcc4'; x.fillRect(0, 0, 200, 170);
    x.fillStyle = '#d8ccb0'; x.fillRect(22, 20, 156, 130);
    x.strokeStyle = 'rgba(50,40,30,0.75)'; x.lineCap = 'round';
    for (let k = 0; k < 80; k++) { x.lineWidth = 0.6 + R() * 0.8; const px = 30 + R() * 140, py = 90 + R() * 50; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 4 + R() * 10, py - 1 + R() * 2); x.stroke(); }
    x.lineWidth = 1.2; x.beginPath(); x.moveTo(26, 92); x.lineTo(174, 88); x.stroke();
    x.beginPath(); x.moveTo(70, 88); x.lineTo(70, 64); x.lineTo(90, 50); x.lineTo(110, 64); x.lineTo(110, 88); x.stroke();
    for (let k = 0; k < 40; k++) { x.lineWidth = 0.6; const px = 120 + R() * 40, py = 40 + R() * 44; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 8, py + 6); x.stroke(); }
    return c;
  }
  // 肖像：背景・服・顔・髪（1889年版：自画像と女性の肖像）
  const [c, x] = cnv(192, 240);
  const P = kind === 'portrait1'
    ? { bg: ['#5e7c8a', '#6c8a96', '#4e6a7a', '#7a96a0'], coat: ['#2c3c5a', '#34466a', '#24324c'], skin: '#d6a07a', hair: ['#b8602c', '#c87838', '#9a4a22'], beard: true }
    : { bg: ['#6f8458', '#7c9064', '#5c7048', '#8a9a6a'], coat: ['#26222a', '#34303a', '#1e1a20'], skin: '#e0b494', hair: ['#2a1e18', '#3a2a20', '#20160f'], beard: false };
  x.fillStyle = P.bg[0]; x.fillRect(0, 0, 192, 240); oil(x, R, P.bg, 900, [0, 0, 192, 240], 9, 4);
  x.fillStyle = P.coat[0]; x.beginPath(); x.moveTo(20, 240); x.quadraticCurveTo(30, 168, 96, 160); x.quadraticCurveTo(162, 168, 172, 240); x.fill();
  oil(x, R, P.coat, 300, [30, 170, 132, 70], 7, 3);
  x.fillStyle = P.skin; x.fillRect(84, 140, 24, 28);
  const fg = x.createRadialGradient(88, 100, 6, 96, 108, 46); fg.addColorStop(0, '#f0c8a4'); fg.addColorStop(0.6, P.skin); fg.addColorStop(1, '#9a6a4a');
  x.fillStyle = fg; x.beginPath(); x.ellipse(96, 106, 32, 42, 0, 0, 7); x.fill();
  x.fillStyle = P.hair[0];
  if (P.beard) {
    x.beginPath(); x.ellipse(96, 72, 34, 18, 0, Math.PI, 0); x.fill();
    oil(x, R, P.hair, 140, [64, 56, 64, 24], 5, 2);
    x.beginPath(); x.moveTo(66, 108); x.quadraticCurveTo(70, 156, 96, 158); x.quadraticCurveTo(122, 156, 126, 108); x.quadraticCurveTo(110, 132, 96, 130); x.quadraticCurveTo(82, 132, 66, 108); x.fill();
    oil(x, R, P.hair, 160, [68, 116, 56, 40], 4, 2);
  } else {
    x.beginPath(); x.ellipse(96, 80, 38, 30, 0, Math.PI * 0.95, Math.PI * 2.05); x.fill(); x.beginPath(); x.arc(96, 56, 16, 0, 7); x.fill();
    oil(x, R, P.hair, 160, [58, 44, 76, 44], 5, 2);
  }
  x.fillStyle = '#3a2a22'; for (const ex of [83, 109]) { x.beginPath(); x.ellipse(ex, 100, 4.5, 2.6, 0, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(110,60,40,0.7)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(96, 102); x.lineTo(93, 120); x.lineTo(99, 121); x.stroke();
  x.strokeStyle = P.beard ? 'rgba(150,60,40,0.8)' : 'rgba(170,70,70,0.9)'; x.lineWidth = 2; x.beginPath(); x.moveTo(88, 132); x.quadraticCurveTo(96, 135, 104, 132); x.stroke();
  oil(x, R, ['rgba(255,230,200,0.5)', 'rgba(150,90,60,0.4)'], 120, [70, 70, 52, 70], 4, 2);
  // 少しなじませてから、上に筆の跡を薄く重ねる（離れて見た油絵の質感）
  const [c2, x2] = cnv(192, 240); x2.filter = 'blur(1.4px)'; x2.drawImage(c, 0, 0); x.drawImage(c2, 0, 0);
  x.globalAlpha = 0.3; oil(x, R, [...P.bg, ...P.coat], 300, [0, 0, 192, 240], 6, 2); x.globalAlpha = 1;
  return c;
}
/** 窓の外：ラマルティーヌ広場の公園の木々と向かいの家並み、明るい昼の空 */
function outsideView() {
  const [c, x] = cnv(512, 512); const R = rng(77);
  let g = x.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#a8c8e8'); g.addColorStop(1, '#f2f2ea'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  // 向かいの家（黄土色の漆喰、瓦屋根）
  x.fillStyle = '#d8c4a0'; x.fillRect(260, 210, 252, 170); x.fillStyle = '#b06a48'; x.fillRect(250, 198, 262, 16);
  for (let k = 0; k < 4; k++) { x.fillStyle = '#6a7060'; x.fillRect(290 + k * 56, 240, 22, 36); x.fillRect(290 + k * 56, 310, 22, 40); }
  // 公園の木（プラタナス）：明るい外なので輪郭はぼやける
  x.filter = 'blur(2.5px)';
  for (let k = 0; k < 900; k++) {
    const cx0 = R() < 0.6 ? 120 + (R() - 0.5) * 260 : 420 + (R() - 0.5) * 220, cy0 = 230 + (R() - 0.5) * 220 * R();
    const t = R(); x.fillStyle = t < 0.3 ? '#5e7a3c' : t < 0.6 ? '#7a9448' : t < 0.85 ? '#45622e' : '#a8b868';
    x.globalAlpha = 0.8; x.beginPath(); x.arc(cx0, cy0, 6 + R() * 10, 0, 7); x.fill();
  }
  x.filter = 'none'; x.globalAlpha = 1; x.fillStyle = '#c8b890'; x.fillRect(0, 380, 512, 132);
  x.fillStyle = '#5a4a38'; for (const tx of [90, 170, 440]) x.fillRect(tx, 300, 8, 90);
  return c;
}
/** 床に落ちる柔らかい接地影（家具の足もと） */
let _blob = null;
function blobTex() {
  if (_blob) return _blob;
  const [c, x] = cnv(128, 128);
  x.filter = 'blur(14px)'; x.fillStyle = 'rgba(0,0,0,1)'; x.fillRect(24, 24, 80, 80); x.filter = 'none';
  _blob = tex(c); return _blob;
}
function contactShadow(w, d, op = 0.5, x = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, d * 1.5), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: op, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.004, z); m.renderOrder = 1;
  return m;
}

function materials() {
  const wall = limeWall(31);
  const wallN = normalMap(noiseCanvas(512, 33, [[32, 0.3], [64, 0.3], [128, 0.25], [256, 0.15]]), 1.4, 4, 4);
  const [floorC, floorH] = tomette(41);
  const [doorC, doorH] = paintedWood('#7f8c94', 51, 5, 512, 1024);
  const [winC, winH] = paintedWood('#55705a', 52, 0);
  const [shutC, shutH] = paintedWood('#6a7f62', 53, 4);
  const rush = rushSeat(61);
  // 白木：木目の絵と凹凸だけ借りて、軽い材質にする（スマホでも軽く）
  const pw = woodMaterial('#e2c8a2', '#c9a77e', 71, 1, 1, 4);
  const pine = new THREE.MeshStandardMaterial({ map: pw.map, normalMap: pw.normalMap, roughness: 0.55 }); pw.dispose();
  const pineMap = pine.map;
  const ceilC = colorize(noiseCanvas(256, 35, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#d2d0d4'], [1, '#e6e4e2']]);
  const hatC = cnv(64, 256); { const [, hx] = hatC; const R = rng(81); for (let y = 0; y < 256; y += 3) { hx.fillStyle = `rgb(${(214 + R() * 30) | 0},${(178 + R() * 30) | 0},${(104 + R() * 30) | 0})`; hx.fillRect(0, y, 64, 3); } }
  const towelC = cnv(128, 256); { const [, tx] = towelC; tx.fillStyle = '#eee6d6'; tx.fillRect(0, 0, 128, 256); const R = rng(82); for (let k = 0; k < 3000; k++) { tx.fillStyle = R() < 0.5 ? 'rgba(180,170,150,0.15)' : 'rgba(255,255,255,0.2)'; tx.fillRect(R() * 128, R() * 256, 1, 2); } tx.fillStyle = '#b0322a'; for (const sx of [8, 16, 108, 116]) tx.fillRect(sx, 0, 4, 256); }
  const mirC = cnv(128, 160); { const [, mx] = mirC; const g = mx.createLinearGradient(0, 0, 128, 160); g.addColorStop(0, '#c8ccd0'); g.addColorStop(0.45, '#8a9098'); g.addColorStop(0.55, '#e4e8ea'); g.addColorStop(1, '#6a7078'); mx.fillStyle = g; mx.fillRect(0, 0, 128, 160); mx.fillStyle = 'rgba(240,236,220,0.5)'; mx.fillRect(70, 20, 30, 50); }
  const red = fabricMaterial('#9a1a12', 0.9); red.sheen = 0.35; red.sheenColor.set('#b83a2a');
  const floorRx = 1 / TILE_SPAN, floorRy = 1 / (TILE_SPAN * floorC.height / floorC.width);
  return {
    wall: M({ map: tex(wall), normalMap: wallN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95 }),
    plaster: M({ color: 0xc4c6dc, normalMap: wallN, roughness: 0.95 }),
    ceiling: M({ map: tex(ceilC, 2, 2), normalMap: wallN, roughness: 0.95 }),
    floor: M({ map: tex(floorC, floorRx, floorRy), normalMap: normalMap(floorH, 2.2, floorRx, floorRy), roughness: 0.62 }),
    pine, oak: new THREE.MeshStandardMaterial({ map: pineMap, color: 0x8a6448, roughness: 0.55 }),
    frameWood: new THREE.MeshStandardMaterial({ map: pineMap, color: 0x6e4c34, roughness: 0.5 }),
    beam: new THREE.MeshStandardMaterial({ map: pineMap, color: 0x8a7a68, roughness: 0.8 }),
    rush: M({ map: tex(rush), normalMap: normalMap(rush, 3), roughness: 0.9 }),
    door: M({ map: tex(doorC), normalMap: normalMap(doorH, 1.5), roughness: 0.7 }),
    win: M({ map: tex(winC), normalMap: normalMap(winH, 1.2), roughness: 0.6 }),
    shutter: M({ map: tex(shutC), normalMap: normalMap(shutH, 1.5), roughness: 0.75 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xdfe8ec, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }),
    iron: M({ color: 0x2a2826, roughness: 0.55, metalness: 0.6 }),
    brass: M({ color: 0xb08a48, roughness: 0.35, metalness: 0.8 }),
    sheet: fabricMaterial('#f2efe6', 0.95), ticking: fabricMaterial('#e4dccc', 0.95),
    red,
    coat: fabricMaterial('#2c4472', 0.95), smock: fabricMaterial('#5878a8', 0.95),
    straw: M({ map: tex(hatC[0]), roughness: 0.85, side: THREE.DoubleSide }), ribbon: M({ color: 0x2a2a30, roughness: 0.7 }),
    towel: M({ map: tex(towelC[0]), roughness: 0.95, side: THREE.DoubleSide }),
    faience: new THREE.MeshPhysicalMaterial({ color: 0xf0ece2, roughness: 0.2, clearcoat: 0.6 }),
    jugGlaze: new THREE.MeshPhysicalMaterial({ color: 0x6e8aa6, roughness: 0.25, clearcoat: 0.6 }),
    bottle: new THREE.MeshStandardMaterial({ color: 0x3e6a48, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.72 }),
    bottle2: new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.78 }),
    cork: M({ color: 0x9a7650 }), bristle: M({ color: 0x3a3028, roughness: 1 }),
    mirror: M({ map: tex(mirC[0]), roughness: 0.08, metalness: 0.5 }),
    view: new THREE.MeshBasicMaterial({ map: tex(outsideView()), color: 0xffffff }),
  };
}

/* ---------- 形の道具 ---------- */
const V2 = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));
function lathe(pts, mat, seg = 20, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(V2(pts), seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
/** 四角い面（4つの角を、内側から見て左下・右下・右上・左上の順に）。UV は壁ぞいの距離と高さ（m） */
function quad(a, b, cc, d, mat, uScale = 1, vScale = 1, u0 = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...cc, ...d], 3));
  const wd = Math.hypot(b[0] - a[0], b[2] - a[2]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0 * uScale, a[1] * vScale, (u0 + wd) * uScale, b[1] * vScale, (u0 + wd) * uScale, cc[1] * vScale, u0 * uScale, d[1] * vScale], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true;
  return m;
}
/** 枕：角がうすく、まん中がふくらんだ形 */
function pillowGeo(w, h, d) {
  const g = new THREE.BoxGeometry(1, 1, 1, 14, 4, 10); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2, y = p.getY(i), z = p.getZ(i) * 2;
    const k = (1 - Math.pow(Math.abs(x), 3)) * (1 - Math.pow(Math.abs(z), 3));
    p.setXYZ(i, x * w / 2 * (1 - 0.06 * Math.abs(y * 2)), y * h * (0.12 + 0.88 * Math.max(0, k)), z * d / 2 * (1 - 0.06 * Math.abs(y * 2)));
  }
  g.computeVertexNormals(); return g;
}
/** 掛け布：断面（片側の裾→上→反対の裾）を長さ方向にのばし、しわと垂れのゆらぎを付ける */
function drapeGeo(W, topY, hang, zA, zB, seed) {
  const R = rng(seed); const r = 0.06;
  const path = [];
  const NS = 8, NA = 6, NT = 16;
  for (let i = 0; i <= NS; i++) path.push([-W / 2 - 0.01, topY - hang + (hang - r) * i / NS]);
  for (let i = 1; i <= NA; i++) { const a = Math.PI - (Math.PI / 2) * i / NA; path.push([-W / 2 + r + Math.cos(a) * (r + 0.01), topY - r + Math.sin(a) * r]); }
  for (let i = 1; i < NT; i++) path.push([-W / 2 + r + (W - 2 * r) * i / NT, topY]);
  for (let i = 0; i <= NA; i++) { const a = Math.PI / 2 - (Math.PI / 2) * i / NA; path.push([W / 2 - r + Math.cos(a) * (r + 0.01), topY - r + Math.sin(a) * r]); }
  for (let i = 1; i <= NS; i++) path.push([W / 2 + 0.01, topY - r - (hang - r) * i / NS]);
  const NZ = 26, pos = [], uv = [], idx = [];
  const ph = Array.from({ length: 4 }, () => R() * 6);
  const len = [0]; for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  for (let j = 0; j <= NZ; j++) {
    const z = zA + (zB - zA) * j / NZ;
    for (let i = 0; i < path.length; i++) {
      let [x, y] = path[i];
      const down = Math.max(0, topY - r - y) / hang; // 裾に近いほど大きく揺れる
      if (Math.abs(x) > W / 2 - 0.001) x += Math.sign(x) * (0.012 * Math.sin(z * 17 + ph[0]) + 0.008 * Math.sin(z * 31 + ph[1])) * (0.3 + down * 1.4) + Math.sign(x) * down * 0.05;
      else y += 0.012 * Math.sin(x * 9 + z * 5 + ph[2]) * Math.sin(z * 7 + ph[3]) + 0.006 * Math.sin(z * 23 + x * 4);
      pos.push(x, y, z); uv.push(len[i] * 2, (z - zA) * 2);
    }
  }
  const n = path.length;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---------- 家具（動かせるピース） ---------- */
// 白木の重いベッド：ろくろ挽きの柱、縦板を並べた頭板と足板（上は弓なりの笠木）
const BED_W = 1.3, BED_L = 2.0;
function archPanel(W, hSide, hMid, t, mat) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, hSide);
  s.quadraticCurveTo(0, 2 * hMid - hSide, -W / 2, hSide); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, -t / 2);
  // 縦の板目になるよう、UV の向きを入れかえる
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i) * 0.7, (p.getX(i) + W / 2) / W);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function makeBed(m) {
  const g = new THREE.Group(); const W = BED_W, L = BED_L;
  const postProf = (H) => [[0, 0], [0.045, 0], [0.045, H - 0.16], [0.05, H - 0.14], [0.05, H - 0.12], [0.038, H - 0.1], [0.05, H - 0.06], [0.04, H - 0.02], [0.02, H], [0, H]];
  for (const sx of [-1, 1]) {
    const hp = lathe(postProf(1.36), m.pine, 12, sx * (W / 2 - 0.045), 0, -L / 2 + 0.045);
    const fp = lathe(postProf(1.0), m.pine, 12, sx * (W / 2 - 0.045), 0, L / 2 - 0.045);
    g.add(hp, fp);
    g.add(box(0.045, 0.22, L - 0.1, m.pine, sx * (W / 2 - 0.035), 0.4, 0)); // 横木
  }
  const head = archPanel(W - 0.09, 0.88, 1.0, 0.035, m.pine); head.position.set(0, 0.28, -L / 2 + 0.045); g.add(head);
  g.add(box(W - 0.09, 0.07, 0.06, m.pine, 0, 0.32, -L / 2 + 0.045));
  const foot = archPanel(W - 0.09, 0.6, 0.7, 0.035, m.pine); foot.position.set(0, 0.24, L / 2 - 0.045); g.add(foot);
  g.add(box(W - 0.09, 0.07, 0.06, m.pine, 0, 0.27, L / 2 - 0.045));
  // マットレス（縞の布）・敷布・枕・赤い掛け布
  g.add(soft(W - 0.2, 0.2, L - 0.22, m.ticking, 0, 0.52, 0, 0.05));
  g.add(soft(W - 0.14, 0.05, L - 0.2, m.sheet, 0, 0.635, 0, 0.02));
  for (const sx of [-1, 1]) {
    const pl = new THREE.Mesh(pillowGeo(0.56, 0.17, 0.4), m.sheet); pl.position.set(sx * 0.29, 0.73, -L / 2 + 0.3); pl.rotation.set(-0.35, sx * 0.04, sx * 0.03);
    pl.castShadow = true; pl.receiveShadow = true; g.add(pl);
  }
  const cover = new THREE.Mesh(drapeGeo(W - 0.06, 0.69, 0.3, -0.35, L / 2 - 0.08, 91), m.red); cover.castShadow = true; cover.receiveShadow = true; g.add(cover);
  // 折り返した敷布の縁（掛け布の頭側）
  g.add(soft(W - 0.04, 0.045, 0.18, m.sheet, 0, 0.705, -0.38, 0.02));
  g.add(contactShadow(W, L, 0.55));
  return g;
}
// プロヴァンスの藁座の椅子：ろくろ挽きの脚、はしご状の背、い草の座面
function makeChair(m) {
  const g = new THREE.Group(); const w = 0.44, d = 0.4, sh = 0.45;
  const leg = (H, x, z) => lathe([[0, 0], [0.018, 0], [0.02, 0.06], [0.017, H * 0.4], [0.02, H * 0.42], [0.016, H * 0.45], [0.018, H - 0.03], [0.012, H], [0, H]], m.pine, 10, x, 0, z);
  for (const sx of [-1, 1]) {
    g.add(leg(sh, sx * w / 2, d / 2));
    const bl = leg(0.98, sx * (w / 2 - 0.02), -d / 2); bl.rotation.x = -0.06; g.add(bl);
  }
  // 貫（脚をつなぐ棒）
  const rung = (len, x, y, z, ry) => { const r = cyl(0.009, 0.009, len, m.pine, x, y, z, 8); r.rotation.z = Math.PI / 2; r.rotation.y = ry; return r; };
  for (const y of [0.14, 0.26]) { g.add(rung(w, 0, y, d / 2, 0)); g.add(rung(w - 0.04, 0, y + 0.04, -d / 2, 0)); }
  for (const sx of [-1, 1]) for (const y of [0.12, 0.24]) g.add(rung(d, sx * w / 2 * 0.98, y, 0, Math.PI / 2));
  // 座面：い草を編んで少し盛り上がる
  const seat = soft(w + 0.03, 0.045, d + 0.03, m.rush, 0, sh - 0.01, 0, 0.018); g.add(seat);
  const seatG = seat.geometry; const p = seatG.attributes.position, uv = seatG.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) / (w + 0.03)) + 0.5, (p.getZ(i) / (d + 0.03)) + 0.5);
  // 背の横板（ゆるく反った3枚）
  for (const y of [0.88, 0.75, 0.62]) { const sl = box(w - 0.03, 0.05, 0.014, m.pine, 0, y, -d / 2 - y * 0.06); sl.rotation.x = -0.06; g.add(sl); }
  g.add(contactShadow(w, d, 0.45));
  return g;
}
// 洗面の小机：白木（くすんだ茶）の天板と引き出し、ファイアンスの水差しと洗面器、瓶、ブラシ
function makeTable(m) {
  const g = new THREE.Group(); const w = 0.68, d = 0.5, H = 0.74;
  g.add(box(w, 0.03, d, m.oak, 0, H - 0.015, 0));
  g.add(box(w - 0.08, 0.11, d - 0.08, m.oak, 0, H - 0.085, 0));
  g.add(box(0.32, 0.08, 0.005, m.oak, 0, H - 0.085, d / 2 - 0.035)); // 引き出し
  g.add(cyl(0.012, 0.012, 0.02, m.brass, 0, H - 0.085, d / 2 - 0.025, 8).rotateX(Math.PI / 2));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = box(0.04, H - 0.03, 0.04, m.oak, sx * (w / 2 - 0.05), (H - 0.03) / 2, sz * (d / 2 - 0.05)); g.add(l);
  }
  g.add(box(w - 0.12, 0.02, 0.02, m.oak, 0, 0.12, -(d / 2 - 0.05)));
  // 水差し（青みのある釉薬）：胴・口・取っ手
  const jug = lathe([[0, 0], [0.055, 0], [0.065, 0.02], [0.08, 0.08], [0.075, 0.14], [0.05, 0.2], [0.045, 0.23], [0.058, 0.26], [0.055, 0.262], [0.04, 0.24], [0, 0.24]], m.jugGlaze, 24, -0.19, H, -0.08);
  g.add(jug);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 8, 16, Math.PI * 1.2), m.jugGlaze); handle.position.set(-0.19 - 0.075, H + 0.16, -0.08); handle.rotation.z = Math.PI * 0.4; handle.castShadow = true; g.add(handle);
  // 洗面器（白いファイアンス）
  g.add(lathe([[0, 0], [0.08, 0], [0.12, 0.03], [0.17, 0.075], [0.18, 0.082], [0.172, 0.085], [0.11, 0.035], [0, 0.03]], m.faience, 32, 0.06, H, 0.02));
  // 瓶（緑と琥珀のガラス）と栓
  const bottle = (mat, x, z, s) => { g.add(lathe([[0, 0], [0.03, 0], [0.032, 0.01], [0.032, 0.14], [0.012, 0.19], [0.01, 0.24], [0.013, 0.245], [0, 0.245]].map(([a, b]) => [a * s, b * s]), mat, 16, x, H, z)); g.add(cyl(0.009 * s, 0.009 * s, 0.03, m.cork, x, H + 0.25 * s, z, 8)); };
  bottle(m.bottle, 0.25, -0.15, 1); bottle(m.bottle2, 0.29, -0.06, 0.8);
  // ブラシと石けん
  const br = new THREE.Group(); br.position.set(0.18, H + 0.012, 0.17); br.rotation.y = 0.5;
  br.add(box(0.15, 0.018, 0.04, m.pine, 0, 0.012, 0)); br.add(box(0.13, 0.02, 0.032, m.bristle, 0, -0.004, 0)); g.add(br);
  g.add(soft(0.07, 0.03, 0.05, M({ color: 0xe8dcb8, roughness: 0.6 }), -0.02, H + 0.015, 0.19, 0.01));
  g.add(contactShadow(w, d, 0.45));
  return g;
}
/** 額：簡素な木の額縁（内側に面取りの縁）、中に油絵か、マットとガラス付きの素描 */
function makeFrame(w, h, canvas, frameMat, opt = {}) {
  const g = new THREE.Group(); const inner = new THREE.Group(); inner.rotation.z = opt.tilt ?? 0; g.add(inner);
  const t = opt.t ?? 0.045, dep = 0.03;
  inner.add(box(w, t, dep, frameMat, 0, h / 2 - t / 2, dep / 2));
  inner.add(box(w, t, dep, frameMat, 0, -h / 2 + t / 2, dep / 2));
  inner.add(box(t, h - 2 * t, dep, frameMat, -w / 2 + t / 2, 0, dep / 2));
  inner.add(box(t, h - 2 * t, dep, frameMat, w / 2 - t / 2, 0, dep / 2));
  // 内縁（少し明るい細い桟）
  const lip = frameMat.clone(); lip.color = frameMat.color.clone().multiplyScalar(1.35);
  for (const [bw, bh, bx, by] of [[w - 2 * t, 0.01, 0, h / 2 - t - 0.005], [w - 2 * t, 0.01, 0, -h / 2 + t + 0.005], [0.01, h - 2 * t, -w / 2 + t + 0.005, 0], [0.01, h - 2 * t, w / 2 - t - 0.005, 0]]) inner.add(box(bw, bh, 0.012, lip, bx, by, dep - 0.006));
  const map = tex(canvas);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, h - 2 * t), new THREE.MeshStandardMaterial({ map, roughness: opt.glass ? 0.9 : 0.55, ...(opt.mirror ? opt.mirror : {}) }));
  pic.position.z = 0.012; pic.receiveShadow = true; inner.add(pic);
  if (opt.glass) { const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, h - 2 * t), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.12, depthWrite: false })); gl.position.z = 0.02; inner.add(gl); }
  return g;
}

/* ---------- 部屋（動かない所と、部屋につく部品） ---------- */
function makeRoom(m) {
  const g = new THREE.Group();
  const { x0, z0, z1, h } = ROOM;
  const xb = xR(z0), xf = xR(z1);
  const U = 1 / 2.4, Vv = 1 / h; // 壁の絵は幅 2.4m で繰り返し、高さは床から天井まで
  const wq = (a, b, cc, d, wall, u0 = 0) => { const q = quad(a, b, cc, d, m.wall, U, Vv, u0); q.castShadow = false; q.userData.wall = wall; g.add(q); return q; };
  // 床と天井：台形の平面
  const shape = new THREE.Shape(V2([[x0, -z1], [xf, -z1], [xb, -z0], [x0, -z0]]));
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), m.floor); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const cshape = new THREE.Shape(V2([[x0, z0], [xb, z0], [xf, z1], [x0, z1]]));
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(cshape), m.ceiling); ceil.rotation.x = Math.PI / 2; ceil.position.y = h; g.add(ceil);
  // 床の隅の暗がり（壁ぎわ・角に光が回りにくい）
  {
    const [c, x] = cnv(256, 256);
    for (const [gx0, gy0, gx1, gy1] of [[0, 0, 22, 0], [256, 0, 234, 0], [0, 0, 0, 18], [0, 256, 0, 238]]) {
      const gr = x.createLinearGradient(gx0, gy0, gx1, gy1); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    }
    const t = tex(c); const W = xf - x0, D = z1 - z0; t.repeat.set(1 / W, 1 / D); t.offset.set(-x0 / W, z1 / D); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const ao = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    ao.rotation.x = -Math.PI / 2; ao.position.y = 0.002; ao.renderOrder = 1; g.add(ao);
  }
  // 影だけを落とす外殻（壁の継ぎ目から日が漏れないよう、厚みのある箱で部屋を外から囲む）
  const shellMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const shell = (w, hh, d, x, y, z, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), shellMat); b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = true; b.renderOrder = -1; g.add(b); };
  const L0 = z1 - z0 + 0.6, zc = (z0 + z1) / 2;
  shell(0.12, h + 0.4, L0, x0 - 0.07, h / 2, zc);
  shell(0.12, h + 0.4, L0, (xb + xf) / 2 + 0.07, h / 2, zc, RA);
  shell(4.2, 0.12, L0, 0, h + 0.07, zc);
  shell(4.2, 0.12, 0.12, 0, h / 2, z1 + 0.07);
  // 奥の壁：窓の穴をあけて4枚に
  const { x: wx, y: wy, w: ww, h: wh, T } = WIN;
  const wl = wx - ww / 2, wr = wx + ww / 2, wb = wy - wh / 2, wt = wy + wh / 2;
  wq([x0, 0, z0], [wl, 0, z0], [wl, h, z0], [x0, h, z0], 'back', 0);
  wq([wr, 0, z0], [xb, 0, z0], [xb, h, z0], [wr, h, z0], 'back', wr - x0);
  wq([wl, 0, z0], [wr, 0, z0], [wr, wb, z0], [wl, wb, z0], 'back', wl - x0);
  wq([wl, wt, z0], [wr, wt, z0], [wr, h, z0], [wl, h, z0], 'back', wl - x0);
  wq([x0, 0, z1], [x0, 0, z0], [x0, h, z0], [x0, h, z1], 'left', 0.6);
  wq([xb, 0, z0], [xf, 0, z1], [xf, h, z1], [xb, h, z0], 'right', 1.1);
  wq([xf, 0, z1], [x0, 0, z1], [x0, h, z1], [xf, h, z1], 'front', 0.3);
  for (const [bx0, bx1, by0, by1] of [[x0 - 0.3, wl - 0.05, -0.2, h + 0.2], [wr + 0.05, xb + 0.3, -0.2, h + 0.2], [wl - 0.06, wr + 0.06, -0.2, wb], [wl - 0.06, wr + 0.06, wt + 0.03, h + 0.2]]) shell(bx1 - bx0, by1 - by0, 0.1, (bx0 + bx1) / 2, (by0 + by1) / 2, z0 - T - 0.05);
  // 窓の抱き（壁の厚み）：少し外へ広がる漆喰の面と、木の窓台
  const pz = z0 - T;
  const rev = (a, b, cc, d) => { const q = quad(a, b, cc, d, m.plaster); g.add(q); return q; };
  rev([wl - 0.05, wb, pz], [wl, wb, z0], [wl, wt, z0], [wl - 0.05, wt, pz]);
  rev([wr, wb, z0], [wr + 0.05, wb, pz], [wr + 0.05, wt, pz], [wr, wt, z0]);
  rev([wl, wt, z0], [wr, wt, z0], [wr + 0.05, wt + 0.03, pz], [wl - 0.05, wt + 0.03, pz]);
  g.add(box(ww + 0.12, 0.035, T + 0.06, m.oak, wx, wb - 0.0175, z0 - T / 2 + 0.03));
  // 外の景色（明るい昼）と、外壁に開いた鎧戸
  const view = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), m.view); view.position.set(wx + 0.3, wy - 0.2, z0 - 2.2); g.add(view);
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.position.set(wx + s * (ww / 2 + 0.05), wy, pz); hinge.rotation.y = s * 1.05;
    const sh = new THREE.Group(); sh.position.x = s * 0.22; hinge.add(sh);
    sh.add(box(0.42, wh + 0.04, 0.03, m.shutter, 0, 0, -0.015));
    for (const y of [-0.38, 0.38]) sh.add(box(0.4, 0.08, 0.02, m.shutter, 0, y, -0.04));
    g.add(hinge);
  }
  // 動かせる部品は parts に分けておく（あとでピースにする）
  const parts = {}; const P = (k) => (parts[k] ??= (() => { const q = new THREE.Group(); g.add(q); return q; })());
  // 窓枠（壁の内側の面にそろえた木の枠）
  const fz = z0 - 0.05;
  P('窓枠').add(box(ww + 0.1, 0.06, 0.08, m.win, wx, wb + 0.03, fz));
  P('窓枠').add(box(ww + 0.1, 0.06, 0.08, m.win, wx, wt - 0.03, fz));
  for (const s of [-1, 1]) P('窓枠').add(box(0.06, wh, 0.08, m.win, wx + s * (ww / 2 - 0.03 + 0.02), wy, fz));
  P('窓枠').add(box(ww + 0.08, 0.035, 0.05, m.win, wx, wb + 0.075, fz + 0.04)); // 水切り
  // 内開きの窓：小さなガラスが縦に3段×2列
  const casement = (side, ang) => {
    const hinge = new THREE.Group(); hinge.position.set(wx + side * (ww / 2 - 0.05), wy, fz + 0.03); hinge.rotation.y = side * ang;
    const pw = ww / 2 - 0.045, ph = wh - 0.1, p = new THREE.Group(); p.position.x = -side * pw / 2; hinge.add(p);
    const rail = 0.045;
    p.add(box(pw, rail, 0.04, m.win, 0, ph / 2 - rail / 2, 0)); p.add(box(pw, rail * 1.4, 0.04, m.win, 0, -ph / 2 + rail * 0.7, 0));
    p.add(box(rail, ph, 0.04, m.win, -pw / 2 + rail / 2, 0, 0)); p.add(box(rail, ph, 0.04, m.win, pw / 2 - rail / 2, 0, 0));
    const gw = pw - 2 * rail, gh = ph - rail * 2.4, gy = rail * 0.2;
    for (let k = 1; k < 3; k++) p.add(box(gw, 0.018, 0.026, m.win, 0, gy - gh / 2 + gh * k / 3, 0));
    p.add(box(0.018, gh, 0.026, m.win, 0, gy, 0));
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), m.glass); gl.position.set(0, gy, 0); p.add(gl);
    if (side > 0) { const esp = cyl(0.008, 0.008, ph + 0.04, m.iron, -pw / 2 + 0.012, 0, 0.03, 6); p.add(esp); p.add(box(0.012, 0.06, 0.02, m.iron, -pw / 2 + 0.03, 0, 0.04)); }
    for (const y of [ph / 2 - 0.12, -ph / 2 + 0.12]) p.add(box(0.012, 0.07, 0.01, m.iron, side * (pw / 2 - 0.004), y, 0.022));
    P(side < 0 ? '左の窓' : '右の窓').add(hinge);
  };
  casement(-1, 0.55); casement(1, 0.42);
  // 服掛け：板に木の釘（ペグ）を並べたもの（奥の壁、窓の右）
  const ry0 = 1.72, rx0 = 0.6;
  P('服掛け').add(box(0.82, 0.08, 0.022, m.oak, rx0, ry0, z0 + 0.011));
  for (const dx of [-0.3, -0.1, 0.1, 0.3]) { const pg = lathe([[0, 0], [0.013, 0], [0.011, 0.07], [0.017, 0.085], [0.012, 0.095], [0, 0.095]], m.oak, 8, rx0 + dx, ry0, z0 + 0.02); pg.rotation.x = Math.PI / 2 - 0.25; P('服掛け').add(pg); }
  // 青い上着：仕事着の上着と、色あせたブラウス（ペグに襟で掛ける）
  const garment = (wd, L, mat, x, y, z, seed) => {
    const gg = new THREE.Group(); gg.position.set(x, y, z);
    // 身ごろ：襟でペグに掛けると、肩が落ちて裾へ広がる
    const s = new THREE.Shape(V2([[-0.05, 0], [0.05, 0], [wd * 0.4, -0.09], [wd * 0.5, -0.2], [wd * 0.52, -L * 0.7], [wd * 0.56, -L], [wd * 0.1, -L - 0.012], [-wd * 0.56, -L + 0.01], [-wd * 0.52, -L * 0.7], [-wd * 0.5, -0.2], [-wd * 0.4, -0.09]]));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 4, steps: 1 });
    const p = geo.attributes.position, R = rng(seed), ph = R() * 6;
    for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i); p.setZ(i, p.getZ(i) + 0.012 * Math.sin(px * 30 + ph) * Math.min(1, -py / L * 1.5) + 0.025 * (-py / L)); }
    geo.computeVertexNormals();
    const body = new THREE.Mesh(geo, mat); body.castShadow = true; body.receiveShadow = true; gg.add(body);
    // 袖：肩から体の脇にだらりと下がる
    for (const sx of [-1, 1]) {
      const sl = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, L * 0.62, 4, 10), mat); sl.scale.z = 0.7;
      sl.position.set(sx * wd * 0.44, -0.2 - L * 0.33, 0.07); sl.rotation.z = sx * 0.06; sl.castShadow = true; gg.add(sl);
    }
    // 襟と、前のボタン
    gg.add(soft(0.16, 0.05, 0.06, mat, 0, -0.03, 0.04, 0.02));
    for (let k = 0; k < 4; k++) gg.add(cyl(0.008, 0.008, 0.006, m.iron, wd * 0.06, -0.16 - k * L * 0.18, 0.058, 8).rotateX(Math.PI / 2));
    return gg;
  };
  P('青い上着').add(garment(0.4, 0.66, m.coat, rx0 - 0.3, ry0 + 0.02, z0 + 0.03, 3));
  P('青い上着').add(garment(0.36, 0.58, m.smock, rx0 - 0.1, ry0 + 0.02, z0 + 0.09, 4));
  // 麦わら帽子（ペグに掛ける）
  const hat = new THREE.Group(); hat.position.set(rx0 + 0.3, ry0 - 0.06, z0 + 0.1); hat.rotation.set(Math.PI / 2 - 0.35, 0, 0.15);
  hat.add(lathe([[0.19, 0], [0.17, 0.006], [0.1, 0.012], [0.092, 0.05], [0.088, 0.095], [0.065, 0.105], [0.0, 0.108]], m.straw, 28));
  hat.add(cyl(0.093, 0.096, 0.025, m.ribbon, 0, 0.026, 0, 24));
  hat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  P('麦わら帽子').add(hat);
  // 板の扉：縦板に掛け金と鉄の蝶番（左右の壁の手前）。枠は壁に残る
  const doorAt = (x, z, ry, name) => {
    const frame = new THREE.Group(); frame.position.set(x, 0, z); frame.rotation.y = ry; g.add(frame);
    for (const s of [-1, 1]) frame.add(box(0.07, 2.12, 0.03, m.oak, s * 0.475, 1.06, 0.015));
    frame.add(box(1.02, 0.08, 0.03, m.oak, 0, 2.14, 0.015));
    // 扉の板は自分の座標で作る（ばらけたときは床に寝かせる＝ lie）
    const d = new THREE.Group(); d.userData.home = { pos: [x, 0, z], rot: ry };
    d.add(box(0.88, 2.08, 0.035, m.door, 0, 1.04, 0.02));
    for (const y of [0.35, 1.75]) { d.add(box(0.86, 0.1, 0.012, m.door, 0, y, 0.043)); d.add(box(0.36, 0.035, 0.006, m.iron, -0.26, y, 0.051)); }
    d.add(box(0.018, 0.1, 0.012, m.iron, 0.36, 1.02, 0.045));
    const lat = box(0.16, 0.012, 0.012, m.iron, 0.3, 1.06, 0.055); lat.rotation.z = 0.05; d.add(lat);
    d.add(box(0.035, 0.05, 0.006, m.brass, 0.35, 0.92, 0.04));
    parts[name] = d; g.add(d); d.position.set(x, 0, z); d.rotation.y = ry;
  };
  doorAt(x0 + 0.002, -0.45, Math.PI / 2, '左の扉');
  doorAt(xR(-0.5) - 0.002, -0.5, -Math.PI / 2 + RA, '右の扉');
  // 手ぬぐい（左の壁の奥、木の釘に掛けた麻の布）
  const towel = new THREE.Group(); towel.position.set(x0, 1.62, -2.78); towel.rotation.y = Math.PI / 2;
  const pegT = lathe([[0, 0], [0.012, 0], [0.01, 0.06], [0.015, 0.07], [0, 0.075]], m.oak, 8); pegT.rotation.x = Math.PI / 2; towel.add(pegT);
  {
    const tg = new THREE.PlaneGeometry(0.4, 0.72, 12, 14); const p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i), k = (0.36 - py) / 0.72; p.setXYZ(i, px * (0.55 + 0.45 * Math.min(1, k * 4)), py, 0.045 - 0.025 * (1 - Math.min(1, k * 3)) + 0.02 * Math.sin(px * 26 + py * 4) * Math.min(1, k * 2)); }
    tg.translate(0, -0.34, 0); tg.computeVertexNormals();
    const tw = new THREE.Mesh(tg, m.towel); tw.castShadow = true; tw.receiveShadow = true; towel.add(tw);
  }
  P('手ぬぐい').add(towel);
  g.userData.parts = parts;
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

  // 照明：窓からの昼の光（日なたができる）＋窓の明るさが部屋に回る柔らかい光
  root.add(new THREE.HemisphereLight(0xdfe4f2, 0x7a5040, 0.3));
  const sun = new THREE.DirectionalLight(0xffe2b8, 11);
  sun.position.set(-2.2, 4.6, -7.4); sun.target.position.set(-0.2, 0, -1.9);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -3.8, right: 3.8, top: 3.8, bottom: -3.8, near: 1, far: 18 });
  root.add(sun, sun.target);
  const sky = new THREE.SpotLight(0xe8eeff, 9, 0, 1.25, 1, 1.6);
  sky.position.set(WIN.x, WIN.y, ROOM.z0 - 0.1); sky.target.position.set(0.3, 0.3, -0.6);
  root.add(sky, sky.target);

  const defs = [
    { name: 'ベッド', make: () => makeBed(m), type: 'floor', pos: [0.86, 0, ROOM.z0 + 0.1 + BED_L / 2], rot: 0, r: 0.9 },
    { name: '奥の椅子', make: () => makeChair(m), type: 'floor', pos: [-0.12, 0, -2.55], rot: -0.25, r: 0.3 },
    { name: '手前の椅子', make: () => makeChair(m), type: 'floor', pos: [-0.98, 0, -1.2], rot: 0.6, r: 0.3 },
    { name: '机と水差し', make: () => makeTable(m), type: 'floor', pos: [-1.33, 0, -3.1], rot: 0, r: 0.4 },
    { name: '自画像', make: () => makeFrame(0.4, 0.5, paintingCanvas('portrait1', 101), m.frameWood, { tilt: 0.03 }), type: 'wall', wall: 'right', pos: [0, 2.02, -2.95] },
    { name: '女性の肖像', make: () => makeFrame(0.4, 0.5, paintingCanvas('portrait2', 102), m.frameWood, { tilt: -0.02 }), type: 'wall', wall: 'right', pos: [0, 2.05, -2.3] },
    { name: '素描', make: () => makeFrame(0.36, 0.3, paintingCanvas('drawing', 103), m.oak, { glass: true, t: 0.03 }), type: 'wall', wall: 'right', pos: [0, 1.56, -2.62] },
    { name: '風景画', make: () => makeFrame(0.62, 0.44, paintingCanvas('landscape', 104), m.frameWood), type: 'wall', wall: 'back', pos: [0.62, 2.22, 0] },
    { name: '鏡', make: () => makeFrame(0.3, 0.4, cnv(8, 8)[0], m.frameWood, { t: 0.035, mirror: { map: m.mirror.map, roughness: 0.08, metalness: 0.5 } }), type: 'wall', wall: 'back', pos: [-1.38, 1.62, 0] },
  ];
  // 部屋の構造（窓・扉・服掛けなど）もピースに。支えのない物は床にばらける
  const rp = room.userData.parts;
  // 扉：大きな板なので、ばらけたときは床に倒れて寝ている（持つと起きる）
  const DP = (name) => { const d = rp[name], hm = d.userData.home; return { name, make: () => { room.remove(d); d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); return d; }, type: 'air', pos: hm.pos, rot: hm.rot, r: 0.55, snapR: 0.4, lie: -Math.PI / 2, lieY: 0, scatterY: 0 }; };
  const RP = (name, extra = {}) => ({ name, make: () => { room.remove(rp[name]); return rp[name]; }, type: 'air', pos: [0, 0, 0], rot: 0, r: 0.35, snapR: 0.4, recenter: true, ...extra });
  defs.push(RP('窓枠', { r: 0.5 }), RP('左の窓', { needs: ['窓枠'] }), RP('右の窓', { needs: ['窓枠'] }), RP('服掛け'), RP('青い上着', { needs: ['服掛け', 'ベッド'] }), RP('麦わら帽子', { needs: ['服掛け'] }), DP('左の扉'), DP('右の扉'), RP('手ぬぐい'));
  const pieces = makePieces(root, defs, setWallPose);
  THREE.ColorManagement.enabled = cm;

  // 画家の視点（絵の構図になる位置）
  const cam = new THREE.PerspectiveCamera(64, 92.3 / 73.6, 0.05, 60);
  cam.position.set(-0.22, 1.95, 0.55); cam.lookAt(0.08, 0.72, -3.4); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview, ROOM,
    bounds: { x0: ROOM.x0, x1: ROOM.x1 - 0.2, z0: ROOM.z0, z1: ROOM.z1 - 0.3 },
    walls: room.children.filter((o) => o.userData.wall && o.userData.wall !== 'front'),
    wallItems: [], setWallPose, scatter: (ps, seed) => scatter(ps, seed),
    aspect: 92.3 / 73.6, bg: 0x15110e, lift: 0.5, pivotDist: 2.6,
    camBox: { x0: ROOM.x0 + 0.2, x1: ROOM.x1 - 0.35, y0: 0.4, y1: ROOM.h - 0.25, z0: ROOM.z0 + 0.2, z1: ROOM.z1 - 0.2 },
    freeTarget: new THREE.Vector3(0, 0.5, -1.7),
    playOffset: new THREE.Vector3(0.25, 1.9, 2.5),
    // 照り返し：薄暗い部屋と、明るい窓
    envScene: (() => {
      const sc = new THREE.Scene();
      sc.add(new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.9, 4.6), new THREE.MeshBasicMaterial({ color: 0x6a6c80, side: THREE.BackSide })));
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 4.6), new THREE.MeshBasicMaterial({ color: 0x6a3424 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -1.44; sc.add(fl);
      const wn = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.8, 3.4) })); wn.position.set(-0.55, 0.35, -2.28); sc.add(wn);
      return sc;
    })(),
    envIntensity: 0.6,
  };
}

/** 壁に掛けるピースの姿勢：group の +z が壁の内側。右の壁は斜めなので z から位置と向きを決める */
export function setWallPose(p, wall, pos) {
  if (p.type !== 'wall') return;
  const g = p.group, eps = 0.012;
  if (wall === 'back') { g.position.set(pos[0], pos[1], ROOM.z0 + eps); g.rotation.set(0, 0, 0); }
  if (wall === 'left') { g.position.set(ROOM.x0 + eps, pos[1], pos[2]); g.rotation.set(0, Math.PI / 2, 0); }
  if (wall === 'right') { g.position.set(xR(pos[2]) - eps, pos[1], pos[2]); g.rotation.set(0, -Math.PI / 2 + RA, 0); }
  p.wall = wall;
}

function scatter(all, seed) {
  const air = all.filter((p) => p.type === 'air');
  const pieces = all.filter((p) => p.type !== 'air');
  const R = rng(seed), placed = [];
  for (const p of pieces) {
    p.locked = false;
    if (p.type === 'floor') {
      let best = null;
      for (let t = 0; t < 300 && !best; t++) {
        const v = new THREE.Vector3(ROOM.x0 + 0.4 + R() * (ROOM.x1 - ROOM.x0 - 0.8), 0, ROOM.z0 + 0.4 + R() * (-0.3 - ROOM.z0 - 0.4));
        const mg = p.r * 0.8;
        v.x = THREE.MathUtils.clamp(v.x, ROOM.x0 + mg, xR(v.z) - mg); v.z = THREE.MathUtils.clamp(v.z, ROOM.z0 + mg, -0.3);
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
  // 窓・扉・服掛けなどの部品は、床の空いた所にばらける。家具の下にもぐって見えなくならないよう、家具の足もとは避ける
  scatterFloor(air, seed + 7, { x0: ROOM.x0 + 0.3, x1: xR(ROOM.z0) - 0.3, z0: ROOM.z0 + 0.4, zMax: 0.4, gap: 0.35, minHome: 0.8 });
  const boxes = pieces.filter((p) => p.type === 'floor').map((p) => { p.group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(p.group).expandByScalar(0.12); });
  const under = (x, z) => boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z);
  const done = [];
  for (const p of air) {
    const v = p.group.position;
    if (under(v.x, v.z) || done.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < 0.35)) {
      let best = null, bd = -1;
      for (let z = ROOM.z0 + 0.45; z <= 0.4; z += 0.2) for (let x = ROOM.x0 + 0.35; x <= xR(z) - 0.35; x += 0.2) {
        if (under(x, z) || Math.hypot(x - p.home.pos.x, z - p.home.pos.z) < 0.6) continue;
        const d = Math.min(1, ...done.map((q) => Math.hypot(q.x - x, q.z - z)));
        if (d > bd) { bd = d; best = [x, z]; }
      }
      if (best) {
        const y0 = v.y; v.x = best[0]; v.z = best[1]; v.y = y0;
      }
    }
    done.push(v.clone());
  }
}
