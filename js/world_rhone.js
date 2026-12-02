// 《ローヌ川の星月夜》（1888年、オルセー美術館）を現実の夜景として3Dで作る（写実版）
// 1888年9月のアルル。ローヌ川の岸から、広い川の向こうの岸壁と町並み、岸壁に並ぶガス灯を見る。
// 動かない：星空（北斗七星）・川・対岸の石の岸壁と遊歩道・ガス灯と水面に長く伸びる灯りの映り込み・奥の町並みと遠くの鐘楼・手前の砂と草の岸
// 動かせる（ピース）：対岸の家並み（5つ）・教会の塔・帆柱の小舟・小舟・岸の小舟・恋人たち・係留杭・岸辺の草むら
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, makePieces, finishWorld, scatterFloor, skyDome, groundMaterial, blades, glowSprite, personFigure, woodMaterial, noiseCanvas, colorize, normalMap } from './world_common.js';

const BANK = 0.5;     // 手前の岸の高さ（水面は0）
const FAR = -70;      // 対岸の岸壁の前面のz
const QH = 2.6;       // 対岸の岸壁（遊歩道）の高さ
const PROM = 5.5;     // 岸壁の上の遊歩道の幅（家の前面までの距離）
const BAY = 2.5, FLOOR = 3.0; // 家の窓の柱間と階高（m）
const NC = 8, NR = 4;         // 正面の模様（窓の並び）のアトラス：8柱間×4階

/* ---------- 手前の岸の地形 ---------- */
const shoreZ = (x) => -5.6 + 0.8 * Math.sin(x * 0.09 + 1) + 0.4 * Math.sin(x * 0.23);
const sstep = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 手前の岸の高さ：水の中から砂の斜面がなだらかに上がり、上は草の生えた平らな岸 */
function nearH(x, z) {
  const s = z - shoreZ(x);
  const t = sstep((s + 3) / 8);
  let h = -0.7 + (BANK + 0.7) * t;
  h += Math.min(0.5, Math.max(0, s - 6) * 0.03);                                   // 奥（手前）へ少しずつ上がる
  h += (Math.sin(x * 1.3 + z * 0.7) * 0.02 + Math.sin(x * 0.5 - z * 1.7) * 0.015) * t; // 小さなでこぼこ
  h += Math.sin(x * 0.15 + z * 0.2) * 0.06 * t * sstep((s - 6) / 4);
  return h;
}

/* ---------- 写実的な質感 ---------- */
/** 石積み：長方形の石をずらして積み、目地を暗く。法線マップで凹凸 */
function stoneMaterial(seed, rx = 4, ry = 1, cols = ['#cfc6ac', '#c2b89c', '#d8d0b6', '#b4aa90', '#bcb096', '#cac0a4', '#a89e86']) {
  const N = 512; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  x.fillStyle = '#5a5446'; x.fillRect(0, 0, N, N); hx.fillStyle = '#000'; hx.fillRect(0, 0, N, N);
  const rows = 8, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let xx = (r % 2) * -40 - R() * 30;
    while (xx < N) {
      const w = 60 + R() * 70;
      x.fillStyle = cols[(R() * cols.length) | 0];
      x.fillRect(xx + 2, r * rh + 2, w - 4, rh - 4);
      hx.fillStyle = `rgb(${200 + R() * 40},${200 + R() * 40},${200 + R() * 40})`; hx.fillRect(xx + 3, r * rh + 3, w - 6, rh - 6);
      xx += w;
    }
  }
  const n = colorize(noiseCanvas(N, seed + 1, [[8, 0.4], [32, 0.3], [128, 0.3]]), [[0, '#000000'], [1, '#ffffff']]);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.25; x.drawImage(n, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  // 水に浸かる下の方の黒ずみ・苔
  const gr = x.createLinearGradient(0, N * 0.7, 0, N); gr.addColorStop(0, 'rgba(40,50,30,0)'); gr.addColorStop(1, 'rgba(40,50,30,0.45)'); x.fillStyle = gr; x.fillRect(0, 0, N, N);
  return new THREE.MeshStandardMaterial({ map: tex(c, rx, ry), normalMap: normalMap(h, 3, rx, ry), roughness: 0.9 });
}

/** 南仏の丸瓦（テュイル・カナル）：縦の溝の列と、重なりの段 */
function tileMaterial(seed) {
  const N = 256; const R = rng(seed);
  const [c, x] = cnv(N, N), [h, hx] = cnv(N, N);
  const cols = ['#a8603e', '#b46a44', '#9a5638', '#b87850', '#8e5a40', '#a87050', '#9a6a52'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) {
    const px = k * 25.6 + (r % 2) * 12.8, py = r * 32;
    for (const dx of [0, -N]) {
      x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(px + dx, py, 25, 32);
      if (R() < 0.3) { x.fillStyle = 'rgba(80,80,60,0.35)'; x.fillRect(px + dx, py + 10, 25, 22); } // 苔・汚れ
      const g = hx.createLinearGradient(px + dx, 0, px + dx + 25, 0); g.addColorStop(0, '#303030'); g.addColorStop(0.5, '#f0f0f0'); g.addColorStop(1, '#303030');
      hx.fillStyle = g; hx.fillRect(px + dx, py, 25, 32);
      x.fillStyle = 'rgba(50,20,10,0.45)'; x.fillRect(px + dx, py, 1.5, 32); x.fillRect(px + dx, py + 29, 25, 3);
    }
  }
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: normalMap(h, 2.5), roughness: 0.85, vertexColors: true });
}

/** 夜の川の水：深い紺。細かい波の法線マップを update() で流す */
function waterMaterial() {
  const n = noiseCanvas(512, 231, [[16, 0.4], [32, 0.3], [64, 0.3]]);
  const col = colorize(n, [[0, '#0a1628'], [0.5, '#0e1e38'], [0.8, '#152a4a'], [1, '#1e3658']]);
  const fine = noiseCanvas(512, 232, [[32, 0.3], [64, 0.35], [128, 0.35]]);
  return new THREE.MeshPhysicalMaterial({
    map: tex(col, 6, 4), normalMap: normalMap(fine, 2.4, 14, 10), normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x0c1a38, emissiveIntensity: 0.5,
  });
}

/**
 * 家の正面の模様（アトラス）：漆喰の壁、石の窓枠、鎧戸（閉じたもの・開いたもの）、灯りのともる窓。
 * 一番下の段は一階（戸口・店先）。灯りの窓は emissiveMap にも描く
 */
function facadeAtlas(seed) {
  const CWp = 128, CHp = 128, W = NC * CWp, H = NR * CHp;
  const R = rng(seed);
  const [c, x] = cnv(W, H), [e, ex] = cnv(W, H);
  x.drawImage(colorize(noiseCanvas(256, seed, [[4, 0.4], [16, 0.3], [64, 0.3]]), [[0, '#a89c86'], [0.45, '#cfc3ab'], [1, '#e6dcc6']]), 0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  // 雨だれの筋と、漆喰の剥げ
  for (let k = 0; k < 90; k++) { const px = R() * W, py = R() * H; const g = x.createLinearGradient(0, py, 0, py + 60); g.addColorStop(0, 'rgba(70,60,45,0.18)'); g.addColorStop(1, 'rgba(70,60,45,0)'); x.fillStyle = g; x.fillRect(px, py, 2 + R() * 5, 60); }
  for (let k = 0; k < 30; k++) { x.fillStyle = 'rgba(150,130,105,0.35)'; x.beginPath(); x.ellipse(R() * W, R() * H, 4 + R() * 12, 3 + R() * 8, R() * 3, 0, 7); x.fill(); }
  const pxm = CWp / BAY, pym = CHp / FLOOR; // 1mあたりのピクセル
  const shutCols = ['#5e6e5a', '#6e7c70', '#7a6a52', '#56667a', '#8a8470', '#6a5a48'];
  const glassDark = '#14161e';
  const lit = (ctx, X, Y, w, h) => { const g = ctx.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, '#ffc870'); g.addColorStop(1, '#e8902e'); ctx.fillStyle = g; ctx.fillRect(X, Y, w, h); };
  for (let r = 0; r < NR; r++) {
    const y0 = (NR - 1 - r) * CHp; // この階の上端（canvas）
    // 階の境の帯（石の水切り）
    x.fillStyle = 'rgba(220,210,185,0.5)'; x.fillRect(0, y0 + CHp - 4, W, 4); x.fillStyle = 'rgba(60,50,40,0.25)'; x.fillRect(0, y0 + CHp, W, 1.5);
    for (let col = 0; col < NC; col++) {
      const cx = col * CWp + CWp / 2;
      if (r === 0) {
        const kind = R();
        if (kind < 0.35) { // 戸口（アーチの木の扉）
          const w = 1.2 * pxm, h = 2.4 * pym, X = cx - w / 2, Y = y0 + CHp - h;
          x.fillStyle = '#d6ccb4'; x.fillRect(X - 6, Y - 6, w + 12, h + 6);
          x.fillStyle = '#3e3022'; x.beginPath(); x.moveTo(X, Y + h); x.lineTo(X, Y + w / 2); x.arc(cx, Y + w / 2, w / 2, Math.PI, 0); x.lineTo(X + w, Y + h); x.fill();
          x.strokeStyle = 'rgba(20,15,10,0.6)'; x.lineWidth = 1; for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(X + (w * k) / 4, Y + w / 2); x.lineTo(X + (w * k) / 4, Y + h); x.stroke(); }
        } else if (kind < 0.62) { // 店先・カフェ（大きなガラス窓）
          const w = 1.9 * pxm, h = 2.2 * pym, X = cx - w / 2, Y = y0 + CHp - h - 4;
          x.fillStyle = '#4a3a2a'; x.fillRect(X - 4, Y - 8, w + 8, h + 8); // 木の枠と看板の板
          const on = R() < 0.55;
          if (on) { lit(x, X, Y, w, h); lit(ex, X, Y, w, h); } else { x.fillStyle = glassDark; x.fillRect(X, Y, w, h); }
          x.fillStyle = '#3a2c20'; for (let k = 1; k < 3; k++) x.fillRect(X + (w * k) / 3 - 1.5, Y, 3, h); x.fillRect(X, Y + h * 0.35, w, 3);
          ex.fillStyle = '#000'; for (let k = 1; k < 3; k++) ex.fillRect(X + (w * k) / 3 - 1.5, Y, 3, h); ex.fillRect(X, Y + h * 0.35, w, 3);
        } else { // 鉄格子の小窓
          const w = 0.8 * pxm, h = 1.2 * pym, X = cx - w / 2, Y = y0 + CHp - 2.2 * pym;
          x.fillStyle = '#d6ccb4'; x.fillRect(X - 5, Y - 5, w + 10, h + 12);
          x.fillStyle = glassDark; x.fillRect(X, Y, w, h);
          x.fillStyle = '#2a2a2a'; for (let k = 1; k < 4; k++) x.fillRect(X + (w * k) / 4 - 1, Y, 2, h);
        }
        continue;
      }
      // 上の階の窓
      const top = r === NR - 1;
      const w = 0.95 * pxm, h = (top ? 1.2 : 1.65) * pym, X = cx - w / 2, Y = y0 + CHp - (0.85 * pym) - h;
      x.fillStyle = '#ddd3bc'; x.fillRect(X - 6, Y - 7, w + 12, h + 7);           // 石の窓枠
      x.fillStyle = '#c8bea6'; x.fillRect(X - 9, Y + h, w + 18, 6);               // 窓台
      x.fillStyle = 'rgba(40,30,20,0.35)'; x.fillRect(X - 9, Y + h + 6, w + 18, 2);
      const state = R(), sc = shutCols[(R() * shutCols.length) | 0];
      const louvres = (X0, w0) => { x.fillStyle = sc; x.fillRect(X0, Y, w0, h); x.fillStyle = 'rgba(0,0,0,0.25)'; for (let yy = Y + 3; yy < Y + h; yy += 4) x.fillRect(X0 + 2, yy, w0 - 4, 1.2); x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(X0, Y, 1.5, h); };
      if (state < 0.36) { louvres(X, w / 2); louvres(X + w / 2, w / 2); } // 鎧戸を閉じた窓
      else {
        const on = R() < 0.42;
        if (on) { lit(x, X, Y, w, h); lit(ex, X, Y, w, h); if (R() < 0.5) { x.fillStyle = 'rgba(200,120,50,0.5)'; x.fillRect(X, Y, w * 0.3, h); ex.fillStyle = 'rgba(0,0,0,0.5)'; ex.fillRect(X, Y, w * 0.3, h); } }
        else { x.fillStyle = glassDark; x.fillRect(X, Y, w, h); x.fillStyle = 'rgba(120,140,170,0.12)'; x.fillRect(X + 2, Y + 2, w * 0.4, h * 0.5); }
        x.fillStyle = '#e8e0cc'; x.fillRect(X + w / 2 - 1.5, Y, 3, h); for (let k = 1; k < 3; k++) x.fillRect(X, Y + (h * k) / 3, w, 2); // 窓の桟
        ex.fillStyle = '#000'; ex.fillRect(X + w / 2 - 1.5, Y, 3, h); for (let k = 1; k < 3; k++) ex.fillRect(X, Y + (h * k) / 3, w, 2);
        if (R() < 0.75) { louvres(X - w / 2 - 6, w / 2); louvres(X + w + 6, w / 2); } // 開いた鎧戸（壁に添う）
      }
      if (!top && R() < 0.12) { x.fillStyle = '#2a2a2a'; x.fillRect(X - 10, Y + h - 16, w + 20, 2); for (let k = 0; k <= 8; k++) x.fillRect(X - 10 + ((w + 20) * k) / 8, Y + h - 16, 1.5, 16); } // 鉄の手すり
    }
  }
  const map = tex(c), em = tex(e);
  return new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.92, vertexColors: true });
}

let _mats = null;
function mats() {
  if (_mats) return _mats;
  const plasterTex = tex(colorize(noiseCanvas(256, 241, [[8, 0.4], [32, 0.3], [128, 0.3]]), [[0, '#b0a48c'], [0.5, '#d0c4ac'], [1, '#e4dac4']]), 1, 1);
  _mats = {
    facade: facadeAtlas(240),
    roof: tileMaterial(242),
    trim: new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.92, vertexColors: true }),
    stone: stoneMaterial(243, 1, 1),
    iron: new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.45, metalness: 0.75 }),
    glass: new THREE.MeshBasicMaterial({ color: 0xffd890 }),
  };
  return _mats;
}

/* ---------- 家並み：漆喰の三〜四階建ての町家、低い勾配の瓦屋根、煙突。まとめて結合して軽くする ---------- */
const TINTS = ['#f0e2c4', '#e8d4b0', '#e4cfb8', '#f2e8d6', '#dcc6a4', '#ecd2bc', '#d8ccb4', '#e6d8b8'];
function prepGeo(geo, color) {
  const g = geo.index ? geo : geo; // すべてインデックス付きのまま
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** 箱の各面のUVを、窓の柱間（BAY）と階（FLOOR）の単位にする。off：横のずらし（柱間の数） */
function facadeBox(w, h, d, off) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv, floors = h / FLOOR;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
    if (f === 2 || f === 3) { uv.setXY(i, 0, 0); continue; }
    const span = (f < 2 ? d : w) / BAY;
    uv.setXY(i, (off + u * span) / NC, (v * floors) / NR);
  }
  return geo;
}
/**
 * 家を一列に並べる。x0〜x1 の範囲、正面のz（zf）。opt: {floors:[min,max], gapP（路地の確率）, back（奥の列）}
 * 戻り値：{ facade, roof, trim } のジオメトリの配列
 */
function houseRow(out, x0, x1, zf, seed, opt = {}) {
  const R = rng(seed);
  const [fmin, fmax] = opt.floors ?? [2, 4];
  let x = x0;
  while (x < x1 - 3) {
    if (x > x0 + 4 && R() < (opt.gapP ?? 0.12)) { x += 3.5 + R() * 2.5; continue; } // 路地
    const nb = 2 + ((R() * 3) | 0), w = Math.min(nb * BAY, Math.max(BAY, Math.floor((x1 - x) / BAY) * BAY));
    const floors = fmin + Math.floor(R() * (fmax - fmin + 1)), H = floors * FLOOR;
    const d = 9 + R() * 4, z0 = zf - R() * 1.4, zc = z0 - d / 2, cx = x + w / 2;
    const tint = new THREE.Color(TINTS[(R() * TINTS.length) | 0]).multiplyScalar(opt.dim ?? 1);
    const body = facadeBox(w, H, d, (R() * NC) | 0); body.translate(cx, QH + H / 2, zc); out.facade.push(prepGeo(body, tint));
    // 軒の蛇腹
    const cor = new THREE.BoxGeometry(w + 0.25, 0.32, d + 0.5); cor.translate(cx, QH + H - 0.1, zc); out.trim.push(prepGeo(cor, tint));
    // 低い勾配の切妻屋根（棟は川と平行）。屋根の色のムラは頂点色で
    const o = 0.45, rise = (d / 2) * (0.26 + R() * 0.08), ang = Math.atan2(rise, d / 2), sl = (d / 2 + o) / Math.cos(ang);
    const rc = new THREE.Color().setHSL(0.05 + R() * 0.03, 0.25 + R() * 0.2, 0.75 + R() * 0.25);
    for (const k of [1, -1]) {
      const p = new THREE.PlaneGeometry(w + 0.3, sl);
      const uvA = p.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * (w + 0.3) / 2.2, uvA.getY(i) * sl / 3.2);
      p.rotateX(-Math.PI / 2 + ang); if (k < 0) p.rotateY(Math.PI);
      const mid = (d / 2 + o) / 2;
      p.translate(cx, QH + H + rise - mid * Math.tan(ang), zc + k * mid);
      out.roof.push(prepGeo(p, rc));
    }
    const ridge = new THREE.BoxGeometry(w + 0.3, 0.18, 0.3); ridge.translate(cx, QH + H + rise + 0.05, zc); out.roof.push(prepGeo(ridge, rc));
    // 妻壁（両端の三角）
    const sh = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
    for (const k of [-1, 1]) { const t = new THREE.ShapeGeometry(sh); t.rotateY(k * Math.PI / 2); t.translate(cx + k * w / 2, QH + H, zc); out.trim.push(prepGeo(t, tint)); }
    // 煙突（漆喰の角柱と笠石）
    const nch = R() < 0.25 ? 2 : 1;
    for (let k = 0; k < nch; k++) {
      const chx = x + 0.8 + R() * (w - 1.6), chz = zc + (R() - 0.5) * d * 0.5, ch = 1.1 + R() * 0.8;
      const yb = QH + H + rise - Math.abs(chz - zc) * Math.tan(ang);
      const cb = new THREE.BoxGeometry(0.7, ch + 0.4, 0.55); cb.translate(chx, yb + ch / 2 - 0.2, chz); out.trim.push(prepGeo(cb, tint.clone().multiplyScalar(0.92)));
      const cap = new THREE.BoxGeometry(0.9, 0.12, 0.75); cap.translate(chx, yb + ch, chz); out.trim.push(prepGeo(cap, new THREE.Color('#b8ac94')));
    }
    x += w;
  }
  return out;
}
function rowsToGroup(out) {
  const m = mats(), g = new THREE.Group();
  for (const [k, mat] of [['facade', m.facade], ['roof', m.roof], ['trim', m.trim]]) {
    if (!out[k].length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(out[k]), mat); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
  }
  return g;
}

/** 対岸の家並み（ピース）：川に面した一列 */
const BLOCKS = [[-54, -32], [-32, -12], [-12, 8], [8, 30], [30, 54]];
function townBlock(part) {
  const [x0, x1] = BLOCKS[part];
  const out = { facade: [], roof: [], trim: [] };
  houseRow(out, x0, x1, FAR - PROM, 250 + part * 7, { floors: [2, 4], gapP: part === 2 ? 0 : 0.12 });
  return rowsToGroup(out);
}

/**
 * 教会の塔（サン・トロフィーム聖堂の鐘楼に倣う）：四角いロマネスクの石の塔。
 * 段ごとの帯、上の段に半円アーチの鐘の窓、低い四角錐の瓦屋根。下に身廊の屋根
 */
function churchTower() {
  const g = new THREE.Group();
  const stone = stoneMaterial(261, 2, 6, ['#cec4a8', '#c4b898', '#d6ccb0', '#b8ac90']);
  const dark = new THREE.MeshStandardMaterial({ color: 0x14141a, roughness: 1 });
  const roofM = mats().roof.clone(); roofM.vertexColors = false;
  const X = -16, Z = FAR - PROM - 16;
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(X + x, QH + y, Z + z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  // 身廊（川と直角）と低い切妻屋根
  B(11, 15, 26, stone, 0, 7.5, -8);
  for (const k of [-1, 1]) { const r = B(6.6, 0.3, 26.6, roofM, k * 2.9, 16.0, -8); r.rotation.z = -k * 0.3; }
  // 塔
  const S = 6.4;
  B(S, 26, S, stone, 0, 13, 4);
  const stages = [9, 15.5, 21];
  for (const y of stages) B(S + 0.4, 0.4, S + 0.4, stone, 0, y, 4); // 段の帯
  B(S + 0.7, 0.6, S + 0.7, stone, 0, 26.2, 4); // 軒
  // 鐘の窓（上の二段、各面に二つずつの半円アーチ）
  for (const [y, h, n] of [[18.2, 3.6, 2], [23.5, 3.6, 2]]) for (let f = 0; f < 4; f++) for (let k = 0; k < n; k++) {
    const a = (f * Math.PI) / 2, off = (k - (n - 1) / 2) * 2.2;
    const sh = new THREE.Shape(); sh.moveTo(-0.6, 0); sh.lineTo(-0.6, h - 0.6); sh.absarc(0, h - 0.6, 0.6, Math.PI, 0, true); sh.lineTo(0.6, 0); sh.closePath();
    const op = new THREE.Mesh(new THREE.ShapeGeometry(sh, 8), dark);
    op.position.set(X + Math.sin(a) * (S / 2 + 0.02) + Math.cos(a) * off, QH + y - h / 2 - 0.4, Z + 4 + Math.cos(a) * (S / 2 + 0.02) - Math.sin(a) * off); op.rotation.y = a; g.add(op);
  }
  // 低い四角錐の屋根
  const pyr = new THREE.Mesh(new THREE.ConeGeometry(S * 0.75, 3.2, 4, 1), roofM); pyr.rotation.y = Math.PI / 4; pyr.position.set(X, QH + 26.5 + 1.6, Z + 4); pyr.castShadow = true; g.add(pyr);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), mats().iron); cross.position.set(X, QH + 30.6, Z + 4); g.add(cross);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.1), mats().iron); arm.position.set(X, QH + 30.9, Z + 4); g.add(arm);
  return g;
}

/* ---------- ガス灯（鋳鉄の柱、四角いガラスの灯籠、はしご掛けの腕） ---------- */
function lampGeos(x, y, z, iron, glass) {
  const add = (geo, list, px, py, pz) => { geo.translate(x + px, y + py, z + pz); list.push(geo); };
  add(new THREE.CylinderGeometry(0.2, 0.26, 0.5, 8), iron, 0, 0.25, 0);       // 台座
  add(new THREE.CylinderGeometry(0.07, 0.11, 3.0, 8), iron, 0, 2.0, 0);       // 柱
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 8), iron, 0, 1.0, 0);       // 柱の帯
  add(new THREE.BoxGeometry(0.7, 0.05, 0.05), iron, 0, 3.15, 0);              // はしご掛けの腕
  add(new THREE.CylinderGeometry(0.16, 0.08, 0.15, 4), iron, 0, 3.55, 0);     // 灯籠の受け
  const gl = new THREE.CylinderGeometry(0.26, 0.17, 0.55, 4); gl.rotateY(Math.PI / 4); add(gl, glass, 0, 3.9, 0); // ガラスの灯籠（上が広い）
  const cap = new THREE.ConeGeometry(0.34, 0.3, 4); cap.rotateY(Math.PI / 4); add(cap, iron, 0, 4.33, 0);
  add(new THREE.SphereGeometry(0.06, 6, 4), iron, 0, 4.52, 0);
}
function cleanGeo(geo) { for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k); return geo.index ? geo : geo; }

/** 水面の灯りの映り込み：波頭のきらめき（横の短い筋が縦に並ぶ）。下へ流して揺らす */
function glintTex(seed) {
  const [c, x] = cnv(64, 512); const R = rng(seed);
  const base = x.createLinearGradient(0, 0, 64, 0); base.addColorStop(0, 'rgba(255,255,255,0)'); base.addColorStop(0.5, 'rgba(255,255,255,0.22)'); base.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = base; x.fillRect(0, 0, 64, 512); // 映り込みの芯（ぼんやりした光の柱）
  for (let y = 0; y < 512; y += 3) {
    if (R() < 0.12) continue;
    const w = 12 + R() * 46, a = 0.5 + R() * 0.5;
    const g = x.createLinearGradient(32 - w / 2, 0, 32 + w / 2, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(32 - w / 2 + (R() - 0.5) * 14, y, w, 1.5 + R() * 2.5);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); return t;
}
function fadeTex() { // 遠く（灯りの真下）ほど明るく、手前へ消えていく。横は中央が濃い
  const [c, x] = cnv(64, 256); const im = x.createImageData(64, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 64; i++) {
    const v = 1 - j / 256, u = Math.abs(i - 31.5) / 32;
    const a = Math.pow(v, 0.55) * (1 - u * u) * (j < 6 ? j / 6 : 1);
    const k = (j * 64 + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = a * 255; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  // canvas の上（j=0）が v=1：灯りに近い奥の端
  const t = new THREE.CanvasTexture(c); return t;
}

/* ---------- 小舟（langlois の運河の舟を、川の小舟に合わせて変えたもの） ---------- */
let _innerWood = null;
/**
 * 当時のローヌの小舟：板を重ねた舷側、肋材、腰掛け板、櫂受け、四角い艫。船首の方へ舷がせり上がる。
 * o: { L, W, D, out:[明,暗], trim, seed, mast }
 */
function rowBoat(o) {
  const g = new THREE.Group();
  const L = o.L ?? 5.0, W = o.W ?? 1.5, D = o.D ?? 0.6;
  const NU = 40, NV = 14;
  const pos = [], uv = [], idx = [];
  const section = (u) => {
    const x = (u - 0.5) * L, t = u;
    const half = (W / 2) * (t < 0.15 ? 0.82 + t * 1.2 : Math.pow(Math.max(0, 1 - Math.pow((t - 0.15) / 0.85, 2.2)), 0.6));
    const sheer = D + 0.25 * Math.pow(t, 3) + 0.06 * Math.pow(1 - t, 2);
    return { x, half, sheer, bottomHalf: half * 0.62 };
  };
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, { x, half, sheer, bottomHalf } = section(u);
    for (let j = 0; j <= NV; j++) {
      const v = j / NV; let y, z;
      if (v < 0.4) { const k = v / 0.4; y = sheer * (1 - k); z = -(half + (bottomHalf - half) * k); }
      else if (v < 0.6) { const k = (v - 0.4) / 0.2; y = 0; z = -bottomHalf + 2 * bottomHalf * k; }
      else { const k = (v - 0.6) / 0.4; y = sheer * k; z = bottomHalf + (half - bottomHalf) * k; }
      pos.push(x, y, z); uv.push(u * 3, v * 7);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const outside = woodMaterial(o.out[0], o.out[1], o.seed, 1, 1, 7, { roughness: 0.6, clearcoat: 0.2 }); outside.side = THREE.DoubleSide;
  const hull = new THREE.Mesh(geo, outside); hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
  const s0 = section(0);
  const tr = new THREE.Shape(); tr.moveTo(-s0.half, s0.sheer); tr.lineTo(-s0.bottomHalf, 0); tr.lineTo(s0.bottomHalf, 0); tr.lineTo(s0.half, s0.sheer); tr.closePath();
  const transom = new THREE.Mesh(new THREE.ShapeGeometry(tr), outside); transom.rotation.y = Math.PI / 2; transom.position.x = s0.x; g.add(transom);
  const trim = new THREE.MeshStandardMaterial({ color: o.trim, roughness: 0.6 });
  _innerWood ??= woodMaterial('#b09068', '#7a5a38', 271, 1, 1, 5, { clearcoat: 0, roughness: 0.8 });
  const inner = _innerWood;
  for (const side of [-1, 1]) {
    const pts = []; for (let i = 0; i <= NU; i++) { const se = section(i / NU); pts.push(new THREE.Vector3(se.x, se.sheer, side * se.half)); }
    const gun = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.04, 6), trim); gun.castShadow = true; g.add(gun);
  }
  for (let i = 2; i < NU - 4; i += 3) {
    const se = section(i / NU);
    const rib = new THREE.Mesh(new THREE.TorusGeometry(se.bottomHalf * 1.05, 0.025, 4, 12, Math.PI), inner); rib.rotation.y = Math.PI / 2; rib.rotation.z = Math.PI; rib.position.set(se.x, se.sheer * 0.85, 0); rib.scale.set(1, se.sheer / se.bottomHalf * 0.8, 1); g.add(rib);
  }
  const floorB = new THREE.Mesh(new THREE.BoxGeometry(L * 0.7, 0.03, s0.bottomHalf * 1.7), inner); floorB.position.set(-0.2, 0.05, 0); g.add(floorB);
  for (const u of [0.22, 0.55]) { const se = section(u); const th = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, se.half * 2 - 0.05), inner); th.position.set(se.x, se.sheer * 0.72, 0); th.castShadow = true; g.add(th); }
  const iron = mats().iron;
  const oarMat = new THREE.MeshStandardMaterial({ color: 0xb89868, roughness: 0.7 });
  for (const side of [-1, 1]) {
    const se = section(0.5);
    const lock = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), iron); lock.position.set(se.x, se.sheer + 0.06, side * se.half); g.add(lock);
    const oar = new THREE.Group(); oar.position.set(0.2, 0.32, side * 0.25); oar.rotation.y = side * 0.04;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.9, 8), oarMat); sh.rotation.z = Math.PI / 2; oar.add(sh);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.15), oarMat); bl.position.x = 1.55; oar.add(bl);
    oar.traverse((m) => { if (m.isMesh) m.castShadow = true; }); g.add(oar);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12), iron); ring.position.set(L / 2 - 0.15, section(0.97).sheer, 0); g.add(ring);
  if (o.mast) {
    // 帆柱と、巻いて縛った帆（夜は帆を下ろしている）、前と左右の支索
    const spar = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.7 });
    const mx = section(0.68).x, MH = 4.6;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, MH, 8), spar); m.position.set(mx, MH / 2 + 0.05, 0); m.castShadow = true; g.add(m);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.8, 8), spar); boom.rotation.z = Math.PI / 2 - 0.05; boom.position.set(mx - 1.35, 1.25, 0); g.add(boom);
    const sail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 2.3, 4, 10), new THREE.MeshStandardMaterial({ color: 0xd8ceb4, roughness: 0.95 })); sail.rotation.z = Math.PI / 2 - 0.05; sail.position.set(mx - 1.3, 1.38, 0); sail.scale.set(1, 1, 0.8); sail.castShadow = true; g.add(sail);
    for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 4, 10), new THREE.MeshStandardMaterial({ color: 0x5a4a3a })); t.rotation.y = Math.PI / 2; t.position.set(mx - 0.4 - k * 0.6, 1.38, 0); g.add(t); }
    const rope = new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.9 });
    const se = section(0.68);
    for (const [x, z] of [[L / 2 - 0.1, 0], [mx - 0.2, se.half], [mx - 0.2, -se.half]]) { const a = new THREE.Vector3(mx, MH, 0), b = new THREE.Vector3(x, x > mx ? section(0.98).sheer : se.sheer, z); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, a.distanceTo(b), 4), rope); r.position.copy(a).add(b).multiplyScalar(0.5); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(r); }
  }
  g.position.y = o.sink ?? -0.15; // 少し水に沈む
  const wrap = new THREE.Group(); wrap.add(g); return wrap;
}

/* ---------- 手前の岸の草と石 ---------- */
/** 草の株：spots（[x,y,z,半径,本数]）ごとに、細い葉をまとめて InstancedMesh で */
function tufts(spots, h, colors, seed, w = 0.014) {
  const R = rng(seed);
  const geo = new THREE.ConeGeometry(w, 1, 3, 1); geo.translate(0, 0.5, 0);
  const g = new THREE.Group();
  const all = []; for (const [x, y, z, r, n] of spots) for (let k = 0; k < n; k++) { const a = R() * 6.28, d = Math.sqrt(R()) * r; all.push([x + Math.cos(a) * d, y, z + Math.sin(a) * d, d / (r || 1)]); }
  const per = Math.ceil(all.length / colors.length);
  colors.forEach((col, ci) => {
    const list = all.slice(ci * per, (ci + 1) * per); if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }), list.length);
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach(([x, y, z, d], i) => {
      const hh = h * (0.5 + R() * 0.8) * (1.1 - d * 0.5);
      e.set((R() - 0.5) * 0.7, R() * 6.28, (R() - 0.5) * 0.7); q.setFromEuler(e);
      mt.compose(new THREE.Vector3(x, y - 0.02, z), q, new THREE.Vector3(1, hh, 1)); m.setMatrixAt(i, mt);
    });
    m.receiveShadow = true; g.add(m);
  });
  return g;
}
function stones(list, seed) {
  // list: [x,y,z,大きさ]。丸みのある河原の石（形をゆがめた多面体）
  const R = rng(seed);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = 0.85 + R() * 0.3; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.6, p.getZ(i) * f); }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: tex(colorize(noiseCanvas(128, seed, [[8, 0.5], [32, 0.5]]), [[0, '#8a8478'], [1, '#c8c0b0']])), roughness: 0.8 });
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach(([x, y, z, s], i) => { e.set((R() - 0.5) * 0.4, R() * 6.28, (R() - 0.5) * 0.4); q.setFromEuler(e); mt.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * (0.8 + R() * 0.5), s, s * (0.7 + R() * 0.5))); m.setMatrixAt(i, mt); m.setColorAt(i, c.setHSL(0.08 + R() * 0.05, 0.08 + R() * 0.1, 0.45 + R() * 0.35)); });
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/* ---------- 星空 ---------- */
/** 赤経（度）・赤緯（度）を、画家の前の空の方向へ（北斗七星の中心を、真正面のやや右・高さ17°に置く） */
const DIPPER = [[165.93, 61.75], [165.46, 56.38], [178.46, 53.69], [183.86, 57.03], [193.51, 55.96], [200.98, 54.93], [206.89, 49.31]];
function skyDir(ra, dec, r = 140) {
  const x = -(ra - 186) * Math.cos((56 * Math.PI) / 180), y = dec - 55.5;
  const az = THREE.MathUtils.degToRad(6 + x * 1.0), el = THREE.MathUtils.degToRad(17 + y * 1.0);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r + 2, -Math.cos(az) * Math.cos(el) * r);
}

let waterMat = null, glint = null;
const streakMats = [];
function makeLand() {
  const g = new THREE.Group();
  const m = mats();
  g.add(skyDome([[0, '#040a1e'], [0.22, '#081434'], [0.4, '#10224c'], [0.49, '#1c3060'], [0.505, '#243862'], [0.52, '#0c1426'], [1, '#05080e']], 202, { radius: 160 })); // 星は描き込まない（拡大でぼやけた四角になる）。点の光で
  // 星（点の光）：明るさの違う三つの群れ
  {
    const R0 = rng(209);
    for (const [n, size, col] of [[2400, 1.0, 0x9aa8d0], [700, 1.6, 0xdce4ff], [160, 2.2, 0xfff4dc], [30, 3.0, 0xffffff]]) {
      const pos = [];
      for (let k = 0; k < n; k++) { const th = R0() * Math.PI * 2, el = Math.asin(0.06 + R0() * 0.94); const r = 150; pos.push(Math.cos(th) * Math.cos(el) * r, Math.sin(el) * r + 2, Math.sin(th) * Math.cos(el) * r); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: col, size, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85, depthWrite: false })));
    }
  }
  // 北斗七星（実際の星の並び。明るい星と、まわりの光のにじみ）
  const dpos = [];
  for (const [ra, dec] of DIPPER) {
    const p = skyDir(ra, dec);
    const s = glowSprite(0xc8d8ff, 3.2, 0.5); s.position.copy(p); g.add(s);
    dpos.push(p.x * 0.99, p.y * 0.99, p.z * 0.99);
  }
  { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3)); g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 4.0, sizeAttenuation: false, fog: false }))); }
  // そのほかの明るい星（アルクトゥルスなど）
  const R = rng(203);
  for (let k = 0; k < 10; k++) { const az = (R() - 0.5) * 2.2, el = 0.12 + R() * 0.9; const s = glowSprite(R() < 0.3 ? 0xffe2b8 : 0xe0e8ff, 1.0 + R() * 1.0, 0.45); s.position.set(Math.sin(az) * Math.cos(el) * 140, Math.sin(el) * 140, -Math.cos(az) * Math.cos(el) * 140); g.add(s); }

  // 川
  const water = new THREE.Mesh(new THREE.PlaneGeometry(420, 120), waterMat = waterMaterial());
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -40); water.receiveShadow = true; g.add(water);

  // 手前の岸：砂の斜面と草の生えた平らな岸（高さ関数＋頂点色）
  {
    const X0 = -80, X1 = 80, Z0 = -14, Z1 = 30;
    const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, 240, 110); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const wet = new THREE.Color('#5e5444'), sand = new THREE.Color('#b4a486'), pebble = new THREE.Color('#9a9282'), dry = new THREE.Color('#8a8a58'), green = new THREE.Color('#5e7040'), path = new THREE.Color('#a89a7c');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (X0 + X1) / 2, z = pos.getZ(i) + (Z0 + Z1) / 2;
      const h = nearH(x, z); pos.setY(i, h);
      const s = z - shoreZ(x), vary = 0.5 + 0.5 * Math.sin(x * 0.6 + z * 0.43) * Math.sin(z * 0.27 - x * 0.19);
      c.copy(green).lerp(dry, vary * 0.7);
      const sandK = 1 - sstep((s - 3.5) / 3 + (vary - 0.5) * 0.6);
      c.lerp(sand.clone().lerp(pebble, vary), sandK);
      if (h < 0.12) c.lerp(wet, Math.min(1, (0.12 - h) / 0.35));
      const pd = Math.abs(z - (1.4 + x * 0.12 + Math.sin(x * 0.3) * 0.4)); if (pd < 1.0) c.lerp(path, 0.7 * (1 - pd));  // 岸の上の踏み分け道
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const mat = groundMaterial([[0, '#b4b0a0'], [0.5, '#d4d0c0'], [1, '#f0ece0']], 204, 60, 18); mat.vertexColors = true;
    const land = new THREE.Mesh(geo, mat); land.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); land.receiveShadow = true; g.add(land);
  }
  // 河原の石と、岸の草の株
  {
    const R1 = rng(205), list = [], spots = [], reeds = [];
    for (let k = 0; k < 260; k++) { const x = -40 + R1() * 80, s = -0.5 + Math.pow(R1(), 1.6) * 5, z = shoreZ(x) + s; const sz = 0.06 + Math.pow(R1(), 3) * 0.35; list.push([x, nearH(x, z) + sz * 0.15, z, sz]); }
    for (let k = 0; k < 40; k++) { const x = -30 + R1() * 60, z = shoreZ(x) + 5 + R1() * 16; const sz = 0.1 + R1() * 0.3; list.push([x, nearH(x, z) + sz * 0.1, z, sz]); }
    g.add(stones(list, 206));
    for (let k = 0; k < 220; k++) {
      const x = -45 + R1() * 90, z = shoreZ(x) + 3.5 + Math.pow(R1(), 0.8) * 22;
      if (Math.abs(x - 2.2) < 1.6 && Math.abs(z + 0.6) < 1.6) continue;    // 恋人たちの足もと
      if (Math.abs(x) < 4 && z > 3 && z < 8) continue;                     // 画家の足もと
      spots.push([x, nearH(x, z), z, 0.2 + R1() * 0.45, 24 + ((R1() * 36) | 0)]);
    }
    g.add(tufts(spots, 0.45, [0x7a8a4c, 0x9a9a5c, 0x66784a, 0xaaa46a], 207));
    // 水際のまばらな葦
    for (let k = 0; k < 26; k++) { const x = -50 + R1() * 100; if (Math.abs(x) < 7) continue; const z = shoreZ(x) + 1.2 + R1() * 1.5; reeds.push([x, nearH(x, z), z, 0.3 + R1() * 0.4, 14 + ((R1() * 14) | 0)]); }
    g.add(tufts(reeds, 1.1, [0x7a7a48, 0x5e6a3a, 0x9a8e58], 208, 0.018));
  }
  // 手前の岸のガス灯（画の外、右手。恋人たちを照らす）
  {
    const iron = [], glass = []; const lx = 6.8, lz = 3.4;
    lampGeos(lx, nearH(lx, lz), lz, iron, glass);
    g.add(new THREE.Mesh(mergeGeometries(iron.map(cleanGeo)), m.iron), new THREE.Mesh(mergeGeometries(glass.map(cleanGeo)), m.glass));
    const s = glowSprite(0xffc060, 2.4, 0.9); s.position.set(lx, nearH(lx, lz) + 3.9, lz); g.add(s);
    const l = new THREE.PointLight(0xffb868, 40, 24, 2); l.position.set(lx, nearH(lx, lz) + 3.6, lz); g.add(l);
  }

  // 対岸：石積みの岸壁、笠石、低い胸壁、遊歩道
  {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(420, QH + 1.5, 3), stoneMaterial(210, 105, 1));
    wall.position.set(0, (QH - 1.5) / 2, FAR - 1.5); wall.receiveShadow = true; g.add(wall);
    const capM = stoneMaterial(211, 140, 0.3);
    const cope = new THREE.Mesh(new THREE.BoxGeometry(420, 0.28, 0.9), capM); cope.position.set(0, QH + 0.12, FAR - 0.4); g.add(cope);
    const para = new THREE.Mesh(new THREE.BoxGeometry(420, 0.75, 0.45), capM); para.position.set(0, QH + 0.6, FAR - 0.5); para.receiveShadow = true; g.add(para);
    const prom = new THREE.Mesh(new THREE.PlaneGeometry(420, 60), groundMaterial([[0, '#6a6458'], [0.5, '#8a8270'], [1, '#a49a84']], 213, 80, 12));
    prom.rotation.x = -Math.PI / 2; prom.position.set(0, QH, FAR - 30); prom.receiveShadow = true; g.add(prom);
    // 岸壁から水へ下りる石段（二か所）
    const stepM = mats().stone;
    for (const sx of [-24, 38]) for (let k = 0; k < 8; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.4), stepM); st.position.set(sx, QH - 0.16 - k * 0.32, FAR + 0.2 + k * 0.4); g.add(st); }
  }
  // 対岸の奥の町並み（動かない）：川沿いの家並みの左右の続きと、その奥の二列目・三列目
  {
    const out = { facade: [], roof: [], trim: [] };
    houseRow(out, -150, -54, FAR - PROM, 291, { floors: [2, 3] });
    houseRow(out, 54, 150, FAR - PROM, 292, { floors: [2, 3] });
    houseRow(out, -150, 150, FAR - PROM - 17, 293, { floors: [3, 5], gapP: 0.08, dim: 0.85 });
    houseRow(out, -120, 120, FAR - PROM - 34, 294, { floors: [3, 6], gapP: 0.1, dim: 0.75 });
    g.add(rowsToGroup(out));
  }
  // 遠くの細い尖塔の鐘楼（町の右手奥）
  {
    const st = stoneMaterial(215, 1, 6, ['#c4baa0', '#b8ae94', '#ccc2a8']);
    const X = 26, Z = FAR - PROM - 44;
    const t = new THREE.Mesh(new THREE.BoxGeometry(4, 24, 4), st); t.position.set(X, QH + 12, Z); g.add(t);
    const oct = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 4, 8), st); oct.position.set(X, QH + 26, Z); g.add(oct);
    const sp = new THREE.Mesh(new THREE.ConeGeometry(1.8, 9, 8), st); sp.position.set(X, QH + 32.5, Z); g.add(sp);
    for (let f = 0; f < 4; f++) { const a = (f * Math.PI) / 2; const op = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.4), new THREE.MeshBasicMaterial({ color: 0x0e0e14 })); op.position.set(X + Math.sin(a) * 2.02, QH + 21, Z + Math.cos(a) * 2.02); op.rotation.y = a; g.add(op); }
  }
  // 岸壁のガス灯の列と、水面に長く伸びる映り込み
  {
    const iron = [], glass = [], lamps = [];
    for (let k = 0; k < 19; k++) { const x = -66 + k * 7.4 + Math.sin(k * 2.3) * 0.6; lamps.push(x); lampGeos(x, QH, FAR - 1.1, iron, glass); }
    g.add(new THREE.Mesh(mergeGeometries(iron.map(cleanGeo)), m.iron), new THREE.Mesh(mergeGeometries(glass.map(cleanGeo)), m.glass));
    glint = glintTex(216);
    const fade = fadeTex();
    const mk = (col, op) => { const mm = new THREE.MeshBasicMaterial({ color: col, map: glint, alphaMap: fade, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, toneMapped: false, blending: THREE.AdditiveBlending, fog: false }); streakMats.push(mm); return mm; };
    const strong = mk(new THREE.Color(1.0, 0.55, 0.06), 1.0), soft = mk(new THREE.Color(0.8, 0.34, 0.0), 0.7), coreM = mk(new THREE.Color(1.0, 0.78, 0.3), 1.0);
    const camX = 0, camZ = 6;
    const streak = (x, w, len, mat, z0 = FAR + 0.4) => {
      const dx = camX - x, dz = camZ - z0, n = Math.hypot(dx, dz), ux = dx / n, uz = dz / n;
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(w, len), mat);
      sm.rotation.order = 'YXZ'; sm.rotation.set(-Math.PI / 2, Math.atan2(ux, uz), 0);
      sm.position.set(x + ux * len / 2, 0.08, z0 + uz * len / 2); sm.renderOrder = 2; g.add(sm); return sm;
    };
    const R2 = rng(217);
    for (const x of lamps) {
      const yl = QH + 3.9;
      const halo = glowSprite(0xffb040, 7, 0.35); halo.position.set(x, yl, FAR - 1.1); g.add(halo);
      const s = glowSprite(0xffc860, 2.6, 0.95); s.position.set(x, yl, FAR - 1.0); g.add(s);
      const core = glowSprite(0xfff4d8, 0.8, 1); core.position.set(x, yl, FAR - 0.9); g.add(core);
      streak(x, 1.6 + R2() * 0.6, 58 + R2() * 6, strong);
      streak(x + (R2() - 0.5) * 0.6, 4.5, 46 + R2() * 10, soft);
      streak(x, 0.7, 40 + R2() * 10, coreM);
    }
    // 窓明かりの、細く淡い映り込み
    const faint = mk(new THREE.Color(0.9, 0.45, 0.04), 0.35);
    for (let k = 0; k < 26; k++) streak(-56 + R2() * 112, 0.5 + R2() * 0.5, 20 + R2() * 18, faint);
    // 岸壁の灯りが家の正面を照らす（数を抑えた点光源）
    for (const x of [-30, 4, 38]) { const l = new THREE.PointLight(0xffb050, 120, 34, 2); l.position.set(x, QH + 3.8, FAR - 1.5); g.add(l); }
  }
  return g;
}

export async function buildWorldRhone(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const root = new THREE.Group();
  root.add(makeLand());
  root.add(new THREE.HemisphereLight(0x5a74b8, 0x3a3428, 1.25));
  // 月の光：画家の左うしろの高い所から（青白い）
  const moon = new THREE.DirectionalLight(0xa8bcf0, 1.0); moon.position.set(-18, 30, 22); moon.target.position.set(0, 0, -4);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
  root.add(moon, moon.target);
  // 遠くの町は月明かりを横から受ける（影なし）
  const moonFar = new THREE.DirectionalLight(0x8aa0d8, 0.5); moonFar.position.set(-40, 50, 30); moonFar.target.position.set(0, 0, FAR); root.add(moonFar, moonFar.target);

  const bankY = (x, z) => nearH(x, z);
  // 岸に引き上げた小舟：船首を岸の上へ向け、斜面に沿って傾ける
  const beached = () => {
    const w = rowBoat({ out: ['#5a7a8a', '#3a5868'], trim: 0xb8a070, seed: 213, sink: -0.05, L: 4.4, W: 1.35 });
    const bx = -4.6, bz = -2.4, rot = -1.9;
    const fx = Math.cos(rot) * 2, fz = -Math.sin(rot) * 2;
    const pitch = Math.atan2(bankY(bx + fx, bz + fz) - bankY(bx - fx, bz - fz), 4);
    w.children[0].rotation.z = pitch; w.children[0].rotation.x = 0.06;
    return w;
  };
  const couple = () => {
    const g = new THREE.Group();
    const a = personFigure(['#262c3c', '#20222a'], 1.78, { hat: '#1a1a20', pose: 'walk', armsForward: 0.12, bend: 0.25 }); a.position.x = -0.28; g.add(a);
    const b = personFigure(['#4a3e4a', '#3a3440'], 1.62, { skirt: true, bonnet: '#2a2430', armsForward: 0.15, bend: 0.5, rolled: false }); b.position.set(0.3, 0, 0.05); g.add(b);
    return g;
  };
  const post = () => {
    const g = new THREE.Group();
    const wd = woodMaterial('#6a5a46', '#3e3428', 218, 1, 1, 3, { roughness: 0.9, clearcoat: 0 });
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.0, 10), wd); p.position.y = 0.5; p.castShadow = true; g.add(p);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), wd); top.position.y = 1.5; g.add(top);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 16), mats().iron); r.rotation.x = Math.PI / 2; r.position.y = 1.15; g.add(r);
    const rope = new THREE.MeshStandardMaterial({ color: 0x7a6a50, roughness: 0.95 });
    for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 14), rope); t.rotation.x = Math.PI / 2; t.position.y = 0.92 + k * 0.045; g.add(t); }
    const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.1, 1.0, -0.1), new THREE.Vector3(0.3, 0.1, -1.0), new THREE.Vector3(0.6, 0.05, -2.2)]), 16, 0.018, 5), rope); g.add(line);
    return g;
  };
  const grassClump = () => {
    const g = new THREE.Group();
    g.add(blades(520, [-1.5, 1.5, -0.8, 0.8], 0.55, [0x6a7a44, 0x8a8a52, 0x56683a], 214, { w: 0.014, lean: 0.6 }));
    g.add(stones([[-0.9, 0.04, 0.3, 0.22], [0.6, 0.03, -0.4, 0.16], [1.2, 0.02, 0.5, 0.12], [0.1, 0.02, 0.6, 0.09]], 219));
    return g;
  };
  const PX = (x, z) => [x, bankY(x, z), z];

  const defs = [
    ...[0, 1, 2, 3, 4].map((i) => ({ name: `対岸の家並み（${i + 1}）`, make: () => townBlock(i), type: 'floor', pos: [0, 0, 0], rot: 0, r: 9, snapR: 2.4, recenter: true, scatterY: BANK })), // 家並みは幅が広いので、散らすときの間隔を大きく
    { name: '教会の塔', make: () => churchTower(), type: 'floor', pos: [0, 0, 0], rot: 0, r: 2, snapR: 2.0, recenter: true, scatterY: BANK },
    { name: '帆柱の小舟', make: () => rowBoat({ out: ['#4a6a8a', '#2e4a66'], trim: 0xb8502e, seed: 211, mast: true }), type: 'floor', pos: [-1.4, 0, -8.6], rot: 0.35, r: 2.2, snapR: 1.2, scatterY: BANK },
    { name: '小舟', make: () => rowBoat({ out: ['#7a6a4e', '#4e4232'], trim: 0x3a5a7a, seed: 212, L: 4.6, W: 1.4 }), type: 'floor', pos: [3.8, 0, -7.8], rot: -0.45, r: 2.2, snapR: 1.2, scatterY: BANK },
    { name: '岸の小舟', make: beached, type: 'floor', pos: PX(-4.6, -2.4), rot: -1.9, r: 2.2, snapR: 1.2, scatterY: BANK },
    { name: '恋人たち', make: couple, type: 'floor', pos: PX(2.2, -0.6), rot: -0.5, r: 0.6, snapR: 1.0, scatterY: BANK },
    { name: '係留杭', make: post, type: 'floor', pos: PX(-2.5, -4.4), rot: 0.3, r: 0.3, snapR: 0.8, scatterY: BANK },
    { name: '岸辺の草むら', make: grassClump, type: 'floor', pos: PX(-3.6, 2.6), rot: 0, r: 1.6, snapR: 1.0, scatterY: BANK },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の目：手前の岸に立ち、川と対岸の町、星空を見る
  const cam = new THREE.PerspectiveCamera(50, 92 / 72.5, 0.1, 600);
  cam.position.set(0, 2.3, 6); cam.lookAt(0, 4.2, -40); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x0c1838);

  let tt = 0;
  return {
    kind: 'place', free: true, realistic: true, night: true, root, cam, pieces, preview,
    envScene: (() => { const sc = new THREE.Scene(); sc.add(skyDome([[0, '#040a1e'], [0.3, '#0a1838'], [0.48, '#1c3060'], [0.52, '#0c1426'], [1, '#05080e']], 202, {})); return sc; })(),
    envIntensity: 0.6,
    fog: new THREE.Fog(0x0b1430, 90, 360),
    update: (dt) => {
      tt += dt;
      const nm = waterMat?.normalMap; if (nm) { nm.offset.x += dt * 0.003; nm.offset.y += dt * 0.01; }
      if (glint) glint.offset.y = (glint.offset.y + dt * 0.05) % 1; // 波頭のきらめきが流れる
      streakMats.forEach((mm, i) => { mm.userData.o0 ??= mm.opacity; mm.opacity = mm.userData.o0 * (0.85 + 0.15 * Math.sin(tt * (1.7 + i) + i)); });
    },
    bounds: { x0: -70, x1: 70, z0: -125, z1: 26 }, // 対岸（奥の教会の塔のあたり）まで運んで置ける
    walls: [], wallItems: [],
    // 手前の岸に広く散らす（大きな家並みが重ならず、高い所から全体を見渡せるように）
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -64, x1: 64, z0: 2.0, zMax: 25, gap: 7, minHome: 3.5 }),
    aspect: 92 / 72.5, bg: 0x0c1838, lift: 1, pivotDist: 12,
    // 始めは高い所から両岸を見渡す（跳ね橋と同じ遠景）。川の上を渡って、対岸の近くから振り返ることもできる
    camBox: { x0: -100, x1: 100, y0: 1.2, y1: 110, z0: -92, z1: 28 },
    freeTarget: new THREE.Vector3(0, 0, -30), playOffset: new THREE.Vector3(0, 50, 45), freeMaxDist: 70,
  };
}
