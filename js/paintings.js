// 各作品の「起こし方」：背景・地面・ピース（奥行き）と筆の流れ。座標は絵の幅・高さに対する割合
// どれも原画（パブリックドメイン）の構図をもとにしたオマージュ
import { F, acc } from './diorama.js';

/* ---------- 共通の小道具 ---------- */
const lerp = (a, b, t) => a + (b - a) * t;

/** 5弁の花（アーモンド） */
function blossom(g, x, y, r, R, petal = '#f6f2e6') {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + R() * 0.5;
    g.ell(21, R() < 0.25 ? '#f0dcdc' : petal, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8 * (g.W / g.H), r * 0.62, null, a);
  }
  g.ell(22, R() < 0.5 ? '#c89a50' : '#b86a50', x, y, r * 0.35);
}
/** 枝（太い線＋小枝＋花） */
function branch(g, R, main, subs, flowers, wood = '#3d4a34') {
  g.line(20, wood, 0.016, main);
  for (const s of subs) g.line(20, wood, 0.009, s);
  for (const [x, y, r] of flowers) blossom(g, x, y, r, R);
}

/** ひまわりの花 */
function sunflower(g, x, y, r, R, wilt = false) {
  const n = wilt ? 9 : 16;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R() * 0.3;
    const len = r * (wilt ? 0.9 + R() * 0.5 : 1.0 + R() * 0.25);
    g.ell(40, ['#f2bc2a', '#e8a81e', '#f6cc44'][k % 3], x + Math.cos(a) * len * 0.62, y + Math.sin(a) * len * 0.62 * (g.W / g.H) + (wilt ? r * 0.25 : 0), len * 0.42, len * 0.16 * (g.W / g.H), a);
  }
  g.ell(41, wilt ? '#7a4a1a' : '#8a5a1e', x, y, r * (wilt ? 0.62 : 0.5));
  g.ell(41, wilt ? '#5a3412' : '#6a4416', x, y, r * (wilt ? 0.42 : 0.3));
}

/** 人影（頭・胴・脚）。h は高さ（割合） */
function figure(g, id, x, yb, h, body = '#2a3a7a', head = '#e0b090', hat = null, skirt = false) {
  const w = h * 0.32 * (g.H / g.W);
  if (skirt) g.poly(id, body, [[x - w * 0.35, yb - h * 0.75], [x + w * 0.35, yb - h * 0.75], [x + w * 0.65, yb], [x - w * 0.65, yb]]);
  else {
    g.poly(id, body, [[x - w * 0.45, yb - h * 0.78], [x + w * 0.45, yb - h * 0.78], [x + w * 0.4, yb - h * 0.38], [x - w * 0.4, yb - h * 0.38]]);
    g.line(id, '#2a2a3a', w * 0.22, [[x - w * 0.2, yb - h * 0.4], [x - w * 0.25, yb]]);
    g.line(id, '#2a2a3a', w * 0.22, [[x + w * 0.2, yb - h * 0.4], [x + w * 0.25, yb]]);
  }
  g.ell(id + 1, head, x, yb - h * 0.87, w * 0.32);
  if (hat) g.ell(id + 1, hat, x, yb - h * 0.94, w * 0.5, w * 0.16 * (g.W / g.H));
}

/** 飛ぶカラス（M字） */
function crow(g, x, y, s, R) {
  const a = (R() - 0.5) * 0.5;
  const pts = [[-1, 0.1], [-0.45, -0.35], [0, 0.05], [0.45, -0.3], [1, 0.15]].map(([u, v]) => [x + (u * Math.cos(a) - v * Math.sin(a)) * s, y + (u * Math.sin(a) + v * Math.cos(a)) * s * (g.W / g.H)]);
  g.line(60, '#14141c', s * 0.32, pts);
}

/** 星（光の輪つき） */
function star(g, x, y, r, core = '#f4e88a', halo = '#9fc0d8') {
  g.ell(70, halo, x, y, r * 2.1);
  g.ell(71, '#d8e4d0', x, y, r * 1.4);
  g.ell(72, core, x, y, r);
}

/** 炎のような糸杉 */
function cypress(g, id, cx, top, bottom, halfW, R, cols = ['#1d3a26', '#2c4a2a']) {
  const L = [], Rt = [];
  const N = 24;
  for (let k = 0; k <= N; k++) {
    const t = k / N, y = lerp(bottom, top, t), w = halfW * Math.sin(Math.PI * Math.min(1, (1 - t) * 0.9 + 0.1)) ** 0.7 * (1 - t * 0.85);
    L.push([cx - w + Math.sin(t * 19) * halfW * 0.12, y]);
    Rt.push([cx + w + Math.sin(t * 17 + 1) * halfW * 0.12, y]);
  }
  g.poly(id, cols[0], [...L, ...Rt.reverse()]);
  g.paint(cols[1], (c, X, Y) => { c.ellipse(X(cx), Y(lerp(bottom, top, 0.45)), X(halfW * 0.5), Y((bottom - top) * 0.35), 0, 0, 7); });
}

const sky = (W, H, more = {}) => ({ angle: F.flow(0.15, 0.3), accents: acc(0xa8d0e8, 0x5a8ac0, 0xd8ecf0), accentP: 0.22, len: 1.3, spread: 0.25, outline: false, ...more });

/* =========================================================
 * 作品
 * ========================================================= */
export const PAINTINGS = {
  /* ---------- 花咲くアーモンドの木の枝 ---------- */
  almond: {
    size: [73.3, 92.4], fov: 40, horizon: 0.5, noGround: true, far: 18, outline: 2.6, outlineColor: [40, 50, 40],
    regions: (W, H) => ({
      1: { angle: F.flow(-0.5, 0.35), accents: acc(0x8ccad8, 0x4f9ab8, 0xb8e0e0, 0x6fb0c8), accentP: 0.3, len: 0.9, spread: 0.35, outline: false },
      20: { angle: F.flow(0.6, 0.6), accents: acc(0x5a6a3a, 0x2a3424, 0x8a6a3a), accentP: 0.25, len: 0.8 },
      21: { angle: F.rand(), accents: acc(0xffffff, 0xe8d8d0, 0xd8e8e0), accentP: 0.3, len: 0.45, spread: 1 },
      22: { angle: F.rand(), len: 0.35 },
    }),
    background(g) { g.vgrad(1, [[0, '#5fa6c2'], [0.6, '#7fbccd'], [1, '#97cad4']], 0, 0, 1, 1); },
    pieces: [
      { name: '下の枝', air: 5, draw(g, R) { branch(g, R, [[0.0, 0.98], [0.16, 0.8], [0.3, 0.66], [0.36, 0.5], [0.33, 0.34]], [[[0.16, 0.8], [0.06, 0.66]], [[0.3, 0.66], [0.44, 0.72]], [[0.36, 0.5], [0.46, 0.44]]], [[0.06, 0.65, 0.022], [0.2, 0.74, 0.02], [0.44, 0.71, 0.022], [0.38, 0.55, 0.02], [0.47, 0.43, 0.024], [0.33, 0.33, 0.02], [0.28, 0.42, 0.016], [0.12, 0.86, 0.018]]); } },
      { name: '左上の枝', air: 7, draw(g, R) { branch(g, R, [[0.0, 0.12], [0.14, 0.24], [0.3, 0.26], [0.48, 0.18], [0.62, 0.06]], [[[0.14, 0.24], [0.18, 0.4]], [[0.3, 0.26], [0.36, 0.08]], [[0.48, 0.18], [0.56, 0.3]]], [[0.18, 0.41, 0.024], [0.36, 0.07, 0.022], [0.56, 0.31, 0.024], [0.24, 0.22, 0.02], [0.42, 0.24, 0.022], [0.63, 0.05, 0.02], [0.07, 0.15, 0.018], [0.5, 0.12, 0.016]]); } },
      { name: '右の枝', air: 9, draw(g, R) { branch(g, R, [[1.0, 0.3], [0.86, 0.4], [0.72, 0.46], [0.6, 0.58], [0.56, 0.74]], [[[0.86, 0.4], [0.9, 0.58]], [[0.72, 0.46], [0.74, 0.28]], [[0.6, 0.58], [0.68, 0.7]]], [[0.9, 0.59, 0.024], [0.74, 0.27, 0.022], [0.68, 0.71, 0.022], [0.8, 0.43, 0.02], [0.56, 0.75, 0.024], [0.64, 0.52, 0.018], [0.95, 0.34, 0.018], [0.82, 0.62, 0.016]]); } },
    ],
  },

  /* ---------- ひまわり ---------- */
  sunflowers: {
    size: [92.1, 73], fov: 38, horizon: 0.42, backRow: 0.79, eyeH: 1.2, outline: 3.2, outlineColor: [70, 50, 20],
    regions: (W, H) => ({
      1: { angle: F.flow(1.1, 0.6), accents: acc(0xf2d870, 0xd0a030, 0xf6e090, 0xe8c050), accentP: 0.3, outline: false },
      10: { angle: F.flow(0.02, 0.1), accents: acc(0xe8b040, 0xb87a20, 0xf0c860), accentP: 0.3, len: 1.4, spread: 0.15 },
      30: { angle: F.V, accents: acc(0xf6d870, 0xd0a030), accentP: 0.3 }, 31: { angle: F.V, accents: acc(0xb87420, 0xe8a040) }, 32: { angle: F.Hz },
      40: { angle: F.rand(), accents: acc(0xf8d850, 0xc88a18, 0xe07a10), accentP: 0.3, len: 0.6, spread: 1 },
      41: { angle: F.rand(), accents: acc(0x3a2a10, 0xa86a20, 0x5a7a20), accentP: 0.35, len: 0.4, spread: 1 },
      42: { angle: F.V, accents: acc(0x6a8a2a, 0x3a5a1a) }, 43: { angle: F.flow(0.8, 0.8), accents: acc(0x8aa040, 0x4a6a20) },
    }),
    background(g) { g.vgrad(1, [[0, '#ecca4c'], [1, '#e2b63c']], 0, 0, 1, 1); },
    ground(g) { g.vgrad(10, [[0, '#dca434'], [1, '#d09028']], 0, 0.79, 1, 0.21); },
    pieces: [
      { name: '奥のひまわり', base: 0.86, draw(g, R) {
        for (const [x, y] of [[0.5, 0.45], [0.4, 0.42], [0.6, 0.44], [0.48, 0.3]]) g.line(42, '#5a7a2a', 0.012, [[x, y], [0.48 + (x - 0.5) * 0.3, 0.64]]);
        g.ell(43, '#6a8a30', 0.62, 0.36, 0.05, 0.02, -0.5);
        sunflower(g, 0.5, 0.16, 0.085, R); sunflower(g, 0.33, 0.27, 0.07, R); sunflower(g, 0.66, 0.24, 0.075, R); sunflower(g, 0.52, 0.36, 0.06, R, true);
      } },
      { name: '左のひまわり', base: 0.875, draw(g, R) {
        g.line(42, '#5a7a2a', 0.012, [[0.2, 0.52], [0.3, 0.5], [0.42, 0.62]]);
        g.line(42, '#5a7a2a', 0.012, [[0.14, 0.33], [0.26, 0.4], [0.42, 0.62]]);
        sunflower(g, 0.17, 0.52, 0.075, R, true); sunflower(g, 0.14, 0.33, 0.07, R); sunflower(g, 0.27, 0.42, 0.055, R);
      } },
      { name: '花瓶', base: 0.9, draw(g) {
        g.blob(30, '#ebc24c', [[0.38, 0.6], [0.58, 0.6], [0.6, 0.72], [0.56, 0.75], [0.4, 0.75], [0.36, 0.72]]);
        g.blob(31, '#cf8e2a', [[0.4, 0.74], [0.56, 0.74], [0.59, 0.84], [0.55, 0.9], [0.41, 0.9], [0.37, 0.84]]);
        g.line(32, '#3a62a8', 0.007, [[0.385, 0.745], [0.575, 0.745]]);
        g.paintLine('#3a62a8', 0.004, [[0.44, 0.82], [0.46, 0.8], [0.48, 0.82], [0.5, 0.8]]);
      } },
      { name: '手前のひまわり', base: 0.92, draw(g, R) {
        g.line(42, '#5a7a2a', 0.012, [[0.72, 0.56], [0.62, 0.6], [0.54, 0.63]]);
        g.line(42, '#5a7a2a', 0.012, [[0.8, 0.4], [0.7, 0.5], [0.56, 0.62]]);
        g.ell(43, '#7a9a38', 0.72, 0.62, 0.05, 0.018, 0.4);
        sunflower(g, 0.74, 0.56, 0.08, R, true); sunflower(g, 0.81, 0.39, 0.07, R); sunflower(g, 0.46, 0.6, 0.05, R);
      } },
    ],
  },

  /* ---------- 種まく人 ---------- */
  sower: {
    size: [64, 80.5], fov: 44, horizon: 0.38, far: 70, outline: 3, outlineColor: [40, 30, 70],
    regions: (W, H) => ({
      1: { angle: F.around(W, H, 0.5, 0.26), accents: acc(0xf0f0a0, 0xc8d060, 0xe8e070, 0xa8c070), accentP: 0.3, outline: false },
      2: { angle: F.V, accents: acc(0xf0c840, 0xc89020, 0xe8a030), accentP: 0.3, len: 0.7 },
      3: { angle: F.V, accents: acc(0xc87050) },
      10: { angle: F.toward(W, H, 0.5, 0.38), accents: acc(0xd88a3a, 0x3a3a90, 0x8a7ad0, 0xe0a050), accentP: 0.35, len: 1.2, spread: 0.12 },
      50: { angle: F.around(W, H, 0.5, 0.25), accents: acc(0xf8e878, 0xe8b020), accentP: 0.3, outline: false },
      51: { angle: F.flow(-0.6, 0.5), accents: acc(0x1a2a6a, 0x4a6ac0) }, 52: { angle: F.V },
      53: { angle: F.rand(), len: 0.5 }, 54: { angle: F.rand(), accents: acc(0xd8883a, 0x2a2a6a), accentP: 0.4, len: 0.6 },
    }),
    background(g) {
      g.vgrad(1, [[0, '#c8cc6a'], [0.7, '#e2dc80'], [1, '#ece49a']], 0, 0, 1, 0.33);
      g.vgrad(2, [[0, '#e6be3c'], [1, '#d8a030']], 0, 0.3, 1, 0.12);
      for (const x of [0.8, 0.86, 0.92]) g.rect(3, '#c87a5a', x, 0.27, 0.04, 0.035).poly(3, '#a84a3a', [[x - 0.005, 0.27], [x + 0.02, 0.25], [x + 0.045, 0.27]]);
    },
    ground(g) { g.vgrad(10, [[0, '#6a5aa8'], [0.5, '#5a4e9a'], [1, '#4a4688']], 0, 0.38, 1, 0.62); },
    pieces: [
      { name: '太陽', air: 60, draw(g) { g.ell(50, '#f0d23a', 0.5, 0.24, 0.13); g.ell(50, '#f6e47a', 0.5, 0.24, 0.07); } },
      { name: 'カラス', base: 0.6, draw(g, R) { for (const [x, y] of [[0.66, 0.58], [0.72, 0.56], [0.77, 0.6]]) { g.ell(53, '#1a1a24', x, y, 0.018, 0.012); g.ell(53, '#1a1a24', x + 0.014, y - 0.012, 0.007); } } },
      { name: '種まく人', base: 0.82, draw(g) {
        g.poly(51, '#2a4a9a', [[0.25, 0.48], [0.33, 0.47], [0.36, 0.62], [0.3, 0.64], [0.24, 0.62]]);
        g.line(51, '#2a4a9a', 0.022, [[0.32, 0.5], [0.4, 0.55], [0.44, 0.52]]);
        g.line(51, '#24388a', 0.024, [[0.27, 0.62], [0.22, 0.81]]);
        g.line(51, '#24388a', 0.024, [[0.31, 0.62], [0.37, 0.8]]);
        g.ell(52, '#d8a070', 0.29, 0.44, 0.022);
        g.ell(52, '#e0c060', 0.29, 0.42, 0.03, 0.012);
        g.ell(52, '#d8c8a0', 0.25, 0.55, 0.025, 0.04);
      } },
      { name: '手前の土くれ', base: 1.0, draw(g, R) { for (let k = 0; k < 14; k++) g.ell(54, ['#4a3a8a', '#d0803a', '#6a5ab0'][k % 3], 0.45 + R() * 0.5, 0.88 + R() * 0.1, 0.02 + R() * 0.025, 0.012 + R() * 0.012); } },
    ],
  },

  /* ---------- アルルの跳ね橋 ---------- */
  langlois: {
    size: [54, 65], fov: 44, horizon: 0.52, far: 60, outline: 3, outlineColor: [30, 40, 70],
    regions: (W, H) => ({
      1: sky(W, H), 2: { angle: F.Hz, accents: acc(0x8ab060, 0xd0b060), accentP: 0.3 },
      10: { angle: F.Hz, accents: acc(0x8ac0e0, 0x2a5a90, 0xd8e8f0), accentP: 0.35, len: 1.3, spread: 0.1 },
      11: { angle: F.toward(W, H, 0.6, 0.52), accents: acc(0xe8b060, 0x8aa040, 0xb87a30), accentP: 0.3, len: 1.1 },
      20: { angle: F.V, accents: acc(0xe8b860, 0xb07a30), accentP: 0.3 }, 21: { angle: F.Hz }, 22: { angle: F.V },
      30: { angle: F.Hz, accents: acc(0x4a9aa8, 0x2a5a6a) }, 31: { angle: F.Hz, accents: acc(0xe8a050) },
      40: { angle: F.rand(), len: 0.5 }, 41: { angle: F.rand(), len: 0.5 },
      45: { angle: F.flow(-1.3, 0.4), accents: acc(0x3a6a3a, 0x1a3a2a) },
      46: { angle: F.flow(-1.4, 0.5), accents: acc(0x9ac050, 0x4a7a2a, 0xd8c060), accentP: 0.35, len: 0.8 },
    }),
    background(g) {
      g.vgrad(1, [[0, '#7cbbe0'], [1, '#bfe0ee']], 0, 0, 1, 0.53);
      g.poly(2, '#7aa060', [[0, 0.5], [0.4, 0.49], [0.9, 0.5], [1, 0.5], [1, 0.54], [0, 0.54]]);
    },
    ground(g) {
      g.vgrad(10, [[0, '#4a86b8'], [1, '#3a76a8']], 0, 0.52, 1, 0.24);
      g.poly(11, '#d8a048', [[0, 0.7], [0.5, 0.76], [1, 0.74], [1, 1], [0, 1]]);
      g.paint('#7aa84a', (c, X, Y) => c.ellipse(X(0.8), Y(0.92), X(0.2), Y(0.06), 0, 0, 7));
      for (let k = 0; k < 6; k++) g.paintLine('#d8ecf4', 0.004, [[0.1 + k * 0.14, 0.58 + (k % 3) * 0.04], [0.18 + k * 0.14, 0.58 + (k % 3) * 0.04]]);
    },
    pieces: [
      { name: '跳ね橋', relief: 'box', base: 0.57, draw(g) {
        g.poly(20, '#d8a24c', [[0.4, 0.44], [0.5, 0.44], [0.52, 0.57], [0.38, 0.57]]);
        g.poly(20, '#d8a24c', [[0.72, 0.44], [0.82, 0.44], [0.84, 0.57], [0.7, 0.57]]);
        g.line(21, '#4a3a2a', 0.012, [[0.38, 0.435], [0.84, 0.435]]);
        for (const x of [0.56, 0.66]) g.line(22, '#5a4632', 0.01, [[x, 0.435], [x, 0.18]]);
        g.line(21, '#4a3a2a', 0.012, [[0.5, 0.2], [0.72, 0.2]]);
        g.line(21, '#4a3a2a', 0.01, [[0.5, 0.25], [0.72, 0.25]]);
        for (const [a, b] of [[[0.5, 0.2], [0.44, 0.435]], [[0.72, 0.2], [0.78, 0.435]]]) g.line(22, '#3a3a3a', 0.004, [a, b]);
        g.rect(21, '#2a3a6a', 0.58, 0.4, 0.05, 0.03);
      } },
      { name: '岸の木', base: 0.56, draw(g, R) { cypress(g, 45, 0.92, 0.22, 0.56, 0.035, R, ['#2a5a32', '#3a7a3a']); } },
      { name: '洗濯女たち', base: 0.75, draw(g) {
        figure(g, 40, 0.17, 0.75, 0.09, '#e0703a', '#e0b090', null, true);
        figure(g, 40, 0.23, 0.74, 0.08, '#3a5aa8', '#e0b090', null, true);
        figure(g, 40, 0.29, 0.75, 0.085, '#e8e0c8', '#e0b090', null, true);
        figure(g, 40, 0.34, 0.76, 0.08, '#c83a2a', '#e0b090', null, true);
      } },
      { name: '小舟', relief: 'box', base: 0.85, draw(g) {
        g.poly(30, '#3a8a9a', [[0.04, 0.76], [0.36, 0.77], [0.32, 0.85], [0.08, 0.84]]);
        g.poly(31, '#e08a3a', [[0.07, 0.765], [0.33, 0.772], [0.31, 0.79], [0.09, 0.785]]);
      } },
      { name: '手前の草むら', base: 1.0, draw(g, R) { for (let k = 0; k < 30; k++) { const x = 0.55 + R() * 0.45; g.line(46, ['#7aa840', '#a8c050', '#4a7a2a'][k % 3], 0.006, [[x, 1], [x + (R() - 0.5) * 0.04, 0.86 + R() * 0.06]]); } } },
    ],
  },

  /* ---------- 黄色い家 ---------- */
  yellowhouse: {
    size: [72, 91.5], fov: 46, horizon: 0.6, far: 70, outline: 3.4, outlineColor: [30, 30, 70],
    regions: (W, H) => ({
      1: { angle: F.flow(0.3, 0.4), accents: acc(0x1a3080, 0x3a60c0, 0x2a48a8), accentP: 0.35, len: 0.9, outline: false },
      10: { angle: F.toward(W, H, 0.55, 0.6), accents: acc(0xe8b860, 0xc89040, 0xf0c870), accentP: 0.3 },
      11: { angle: F.rand(), accents: acc(0x2a6a2a, 0x7aa040), accentP: 0.35, len: 0.6 },
      20: { angle: F.V, accents: acc(0xf0d050, 0xd0a030), accentP: 0.3 }, 21: { angle: F.V, accents: acc(0x2a6a3a) }, 22: { angle: F.Hz },
      24: { angle: F.V, accents: acc(0xe8a890, 0xb87060), accentP: 0.3 }, 26: { angle: F.V, accents: acc(0xd8c088, 0x9a8a60), accentP: 0.3 },
      28: { angle: F.Hz }, 29: { angle: F.rand(), outline: false, len: 0.6 },
      40: { angle: F.V }, 41: { angle: F.V },
    }),
    background(g) { g.vgrad(1, [[0, '#1c3890'], [1, '#2e56b4']], 0, 0, 1, 0.62); },
    ground(g) {
      g.vgrad(10, [[0, '#dcae58'], [1, '#e2b862']], 0, 0.6, 1, 0.4);
      g.blob(11, '#4a8a46', [[0, 0.74], [0.18, 0.76], [0.3, 0.86], [0.26, 1], [0, 1]]);
    },
    pieces: [
      { name: '鉄道橋と汽車', relief: 'box', base: 0.61, draw(g) {
        g.rect(28, '#3a3e5e', 0.7, 0.52, 0.3, 0.03);
        for (let k = 0; k < 4; k++) g.rect(28, '#3a3e5e', 0.72 + k * 0.075, 0.55, 0.018, 0.06);
        g.rect(28, '#2a2a3a', 0.78, 0.48, 0.12, 0.04);
        g.blob(29, '#e8eaf2', [[0.8, 0.47], [0.84, 0.4], [0.9, 0.42], [0.88, 0.47]]);
      } },
      { name: '右の建物', relief: 'box', base: 0.66, draw(g) {
        g.poly(26, '#cbb072', [[0.52, 0.3], [0.78, 0.33], [0.78, 0.66], [0.52, 0.66]]);
        g.poly(22, '#9a6a4a', [[0.51, 0.3], [0.65, 0.26], [0.79, 0.33]]);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) g.rect(21, '#3a4a5a', 0.545 + k * 0.058, 0.37 + r * 0.09, 0.025, 0.05);
      } },
      { name: '隣の家', relief: 'box', base: 0.7, draw(g) {
        g.poly(24, '#d8927a', [[0.04, 0.34], [0.28, 0.32], [0.28, 0.7], [0.04, 0.7]]);
        g.poly(22, '#8a8a9a', [[0.03, 0.34], [0.16, 0.29], [0.29, 0.32]]);
        for (let k = 0; k < 3; k++) g.rect(21, '#4a7a6a', 0.07 + k * 0.07, 0.42, 0.03, 0.08);
      } },
      { name: '黄色い家', relief: 'box', base: 0.73, draw(g) {
        g.poly(20, '#ecc443', [[0.28, 0.24], [0.5, 0.22], [0.52, 0.73], [0.28, 0.73]]);
        g.poly(22, '#d48a40', [[0.27, 0.24], [0.4, 0.18], [0.52, 0.22]]);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) g.rect(21, '#3e8a4e', 0.3 + k * 0.07, 0.3 + r * 0.12, 0.035, 0.07);
        g.rect(21, '#3e7a4e', 0.44, 0.62, 0.05, 0.11);
      } },
      { name: '道ゆく人', base: 0.85, draw(g) {
        figure(g, 40, 0.6, 0.85, 0.12, '#2a2a4a', '#d8a080', '#2a2a3a');
        figure(g, 40, 0.66, 0.83, 0.1, '#5a3a6a', '#d8a080', null, true);
      } },
    ],
  },

  /* ---------- オーヴェルの教会 ---------- */
  auvers: {
    size: [94, 74], fov: 46, horizon: 0.62, far: 50, outline: 4, outlineColor: [20, 20, 60],
    regions: (W, H) => ({
      1: { angle: F.flow(0.4, 0.8), accents: acc(0x1a2a80, 0x3a5ac0, 0x0f1a5a), accentP: 0.35, len: 1.1, outline: false },
      10: { angle: F.flow(-0.3, 0.6), accents: acc(0x2a6a2a, 0x8ab040, 0xf0e8a0, 0xd8d040), accentP: 0.35, len: 0.8 },
      11: { angle: F.toward(W, H, 0.5, 0.62), accents: acc(0xe8b080, 0xc87a5a, 0xf0d0a0), accentP: 0.35, len: 1.2 },
      20: { angle: F.V, accents: acc(0x6a5ab0, 0x3a3a8a, 0x8a7ac0), accentP: 0.3 }, 21: { angle: F.V, accents: acc(0x0a1a5a, 0xe08a3a), accentP: 0.25 },
      22: { angle: F.flow(-0.5, 0.4), accents: acc(0xe8a050, 0xb85a2a), accentP: 0.3 },
      30: { angle: F.V }, 31: { angle: F.V },
      34: { angle: F.V, accents: acc(0xe0a070) }, 35: { angle: F.flow(-0.5) },
      36: { angle: F.rand(), accents: acc(0x1a4a2a, 0x4a8a3a), accentP: 0.3, len: 0.7 },
      38: { angle: F.rand(), accents: acc(0xffffff, 0xf0d040, 0x4a8a3a), accentP: 0.4, len: 0.4 },
    }),
    background(g) { g.vgrad(1, [[0, '#14247a'], [0.6, '#1e3896'], [1, '#2c4cac']], 0, 0, 1, 0.66); },
    ground(g) {
      g.vgrad(10, [[0, '#4a8a3c'], [1, '#3e7a34']], 0, 0.62, 1, 0.38);
      g.poly(11, '#dca878', [[0.42, 1], [0.6, 1], [0.56, 0.8], [1, 0.7], [1, 0.75], [0.6, 0.86], [0.55, 0.74], [0.0, 0.7], [0, 0.75], [0.5, 0.8]]);
    },
    pieces: [
      { name: '左の家', relief: 'box', base: 0.68, draw(g) { g.rect(34, '#d8b088', 0.0, 0.58, 0.13, 0.1); g.poly(35, '#c8603a', [[0, 0.58], [0.065, 0.53], [0.14, 0.58]]); } },
      { name: '教会', relief: 'box', base: 0.71, draw(g) {
        g.poly(20, '#4c4aa0', [[0.12, 0.42], [0.42, 0.38], [0.42, 0.71], [0.14, 0.71]]);
        g.poly(20, '#4c4aa0', [[0.58, 0.38], [0.88, 0.42], [0.86, 0.71], [0.58, 0.71]]);
        g.poly(20, '#5a56b0', [[0.42, 0.2], [0.58, 0.2], [0.58, 0.71], [0.42, 0.71]]);
        g.poly(22, '#d87a3a', [[0.1, 0.42], [0.42, 0.3], [0.42, 0.38]]);
        g.poly(22, '#d87a3a', [[0.58, 0.3], [0.9, 0.42], [0.58, 0.38]]);
        g.poly(22, '#c86a30', [[0.41, 0.2], [0.5, 0.08], [0.59, 0.2]]);
        for (const x of [0.2, 0.3, 0.66, 0.76]) g.blob(21, '#14246a', [[x, 0.6], [x, 0.5], [x + 0.03, 0.46], [x + 0.06, 0.5], [x + 0.06, 0.6]]);
        g.blob(21, '#14246a', [[0.47, 0.32], [0.47, 0.26], [0.5, 0.23], [0.53, 0.26], [0.53, 0.32]]);
      } },
      { name: '右の茂み', base: 0.75, draw(g) { g.blob(36, '#2a5a30', [[0.78, 0.75], [0.8, 0.6], [0.9, 0.56], [1, 0.58], [1, 0.75]]); } },
      { name: '歩く女性', base: 0.87, draw(g) { figure(g, 30, 0.24, 0.87, 0.14, '#2a3a8a', '#e0b090', '#f0f0f0', true); } },
      { name: '手前の花', base: 1.0, draw(g, R) { for (let k = 0; k < 40; k++) g.ell(38, ['#f8f4e0', '#f0d040', '#5a9a3a'][k % 3], 0.6 + R() * 0.4, 0.88 + R() * 0.11, 0.008 + R() * 0.008); } },
    ],
  },

  /* ---------- カラスのいる麦畑 ---------- */
  crows: {
    size: [50.5, 103], fov: 32, horizon: 0.47, far: 70, outline: 3, outlineColor: [20, 20, 40],
    regions: (W, H) => ({
      1: { angle: F.swirl(W, H, [[0.3, 0.2, 0.08, 1], [0.7, 0.15, 0.1, -1]]), accents: acc(0x0f2270, 0x3a64c0, 0x8fb0d8, 0x1a3a8a), accentP: 0.3, len: 1.2, outline: false },
      10: { angle: F.flow(-1.3, 0.5), accents: acc(0xf0d050, 0xc88a18, 0xe8b830, 0x8a6a20), accentP: 0.35, len: 1.2 },
      11: { angle: F.toward(W, H, 0.5, 0.47), accents: acc(0x2a6a2a, 0x6aa040), accentP: 0.3 },
      12: { angle: F.toward(W, H, 0.5, 0.47), accents: acc(0xc85a2a, 0xe08a4a), accentP: 0.3 },
      60: { angle: F.flow(0.2, 0.6), len: 0.4 },
      62: { angle: F.flow(-1.4, 0.6), accents: acc(0xf8e070, 0xc88a18), accentP: 0.35, len: 0.9 },
    }),
    background(g) {
      g.vgrad(1, [[0, '#132a78'], [0.7, '#24489c'], [1, '#3a64b0']], 0, 0, 1, 0.5);
      g.paint('#7fa0d0', (c, X, Y) => { c.ellipse(X(0.3), Y(0.3), X(0.08), Y(0.06), 0, 0, 7); c.ellipse(X(0.75), Y(0.32), X(0.06), Y(0.05), 0, 0, 7); });
    },
    ground(g) {
      g.vgrad(10, [[0, '#d8a828'], [1, '#e2b430']], 0, 0.47, 1, 0.53);
      g.poly(11, '#3a7a3a', [[0.38, 1], [0.62, 1], [0.52, 0.5], [0.48, 0.5]]);
      g.poly(12, '#c86a3a', [[0.44, 1], [0.56, 1], [0.505, 0.52], [0.495, 0.52]]);
      g.poly(11, '#3a7a3a', [[0, 0.78], [0, 0.92], [0.26, 0.55], [0.22, 0.55]]);
      g.poly(11, '#3a7a3a', [[1, 0.8], [1, 0.95], [0.78, 0.6], [0.82, 0.56]]);
    },
    pieces: [
      { name: '遠くのカラス', air: 40, draw(g, R) { for (let k = 0; k < 5; k++) crow(g, 0.62 + R() * 0.12, 0.2 + R() * 0.1, 0.008, R); } },
      { name: '右のカラス', air: 26, draw(g, R) { for (let k = 0; k < 5; k++) crow(g, 0.78 + R() * 0.16, 0.12 + R() * 0.18, 0.012, R); } },
      { name: '中央のカラス', air: 18, draw(g, R) { for (let k = 0; k < 5; k++) crow(g, 0.42 + R() * 0.14, 0.24 + R() * 0.16, 0.014, R); } },
      { name: '左上のカラス', air: 14, draw(g, R) { for (let k = 0; k < 4; k++) crow(g, 0.08 + R() * 0.18, 0.08 + R() * 0.16, 0.016, R); } },
      { name: '低く飛ぶカラス', air: 9, draw(g, R) { for (let k = 0; k < 3; k++) crow(g, 0.28 + R() * 0.12, 0.42 + R() * 0.08, 0.02, R); } },
      { name: '手前の麦', base: 1.0, draw(g, R) { for (let k = 0; k < 50; k++) { const x = R(); g.line(62, ['#f0c840', '#d8a020', '#e8b830'][k % 3], 0.004, [[x, 1], [x + (R() - 0.5) * 0.03, 0.82 + R() * 0.1]]); } } },
    ],
  },

  /* ---------- 糸杉のある麦畑 ---------- */
  cypresses: {
    size: [73, 93.4], fov: 44, horizon: 0.55, far: 70, outline: 3.2, outlineColor: [30, 40, 60],
    regions: (W, H) => ({
      1: { angle: F.swirl(W, H, [[0.25, 0.25, 0.08, 1], [0.5, 0.15, 0.1, -1], [0.85, 0.2, 0.07, 1]]), accents: acc(0x6aa0d8, 0xd8ecf8, 0x9fc8e8), accentP: 0.3, len: 1.1, outline: false },
      2: { angle: F.flow(0.1, 0.3), accents: acc(0x8a98d0, 0x5a68a8, 0xb8c0e0), accentP: 0.3 },
      10: { angle: F.flow(-0.9, 0.9), accents: acc(0xf0d050, 0xc89020, 0x8aa040, 0xe8c040), accentP: 0.35, len: 1.0 },
      45: { angle: F.flow(-1.4, 0.6), accents: acc(0x0f2a1a, 0x3a6a2a, 0x5a7a3a), accentP: 0.35, len: 1.3 },
      46: { angle: F.flow(0.6, 1), accents: acc(0x8ab050, 0x2a5a2a, 0x6a9a40), accentP: 0.35 },
      47: { angle: F.flow(0.4, 1.2), accents: acc(0xffffff, 0xb8d0e8, 0xe0e8f0), accentP: 0.35, outline: false, len: 1.1 },
      48: { angle: F.flow(-1.2, 0.7), accents: acc(0xf8d850, 0xd83a2a, 0xc89020), accentP: 0.35, len: 0.8 },
    }),
    background(g) {
      g.vgrad(1, [[0, '#6aa4d8'], [1, '#a8d0ec']], 0, 0, 1, 0.5);
      g.blob(2, '#7f8cc4', [[0, 0.56], [0, 0.48], [0.2, 0.44], [0.4, 0.47], [0.6, 0.43], [0.8, 0.46], [1, 0.45], [1, 0.56]]);
    },
    ground(g) { g.vgrad(10, [[0, '#c8a03a'], [1, '#e4ba44']], 0, 0.55, 1, 0.45); },
    pieces: [
      { name: '遠くの雲', air: 55, draw(g) { g.blob(47, '#e8f0f8', [[0.32, 0.25], [0.36, 0.1], [0.48, 0.06], [0.6, 0.12], [0.62, 0.24], [0.5, 0.3]]); } },
      { name: '左の雲', air: 40, draw(g) { g.blob(47, '#eef4fa', [[0.02, 0.3], [0.06, 0.18], [0.16, 0.16], [0.26, 0.22], [0.24, 0.32]]); } },
      { name: 'オリーブの茂み', base: 0.64, draw(g) { g.blob(46, '#5a8a48', [[0.28, 0.64], [0.32, 0.52], [0.44, 0.49], [0.56, 0.52], [0.62, 0.64]]); } },
      { name: '小さな糸杉', base: 0.65, draw(g, R) { cypress(g, 45, 0.84, 0.36, 0.65, 0.03, R); } },
      { name: '大きな糸杉', base: 0.68, draw(g, R) { cypress(g, 45, 0.7, 0.04, 0.68, 0.075, R); } },
      { name: '手前の麦とひなげし', base: 1.0, draw(g, R) {
        for (let k = 0; k < 45; k++) { const x = R() * 0.55; g.line(48, ['#f0c848', '#d8a428'][k % 2], 0.005, [[x, 1], [x + (R() - 0.3) * 0.05, 0.78 + R() * 0.12]]); }
        for (let k = 0; k < 6; k++) g.ell(48, '#d83a2a', 0.05 + R() * 0.45, 0.82 + R() * 0.12, 0.008);
      } },
    ],
  },

  /* ---------- ローヌ川の星月夜 ---------- */
  rhone: {
    size: [72.5, 92], fov: 44, horizon: 0.5, far: 70, outline: 3, outlineColor: [10, 20, 50],
    regions: (W, H) => ({
      1: { angle: F.flow(0.05, 0.3), accents: acc(0x14205a, 0x3a5aa0, 0x2a8a9a), accentP: 0.3, len: 1.3, outline: false },
      2: { angle: F.Hz, accents: acc(0x1a2a4a, 0xf0c040), accentP: 0.2 },
      10: { angle: F.Hz, accents: acc(0x0f2a6a, 0x3a6aa8, 0x2a7a8a), accentP: 0.3, len: 1.4, spread: 0.1 },
      11: { angle: F.flow(0.3, 0.5), accents: acc(0x5a8a6a, 0x9ab088), accentP: 0.3 },
      30: { angle: F.Hz, accents: acc(0x3a5aa8, 0x2a3a6a) }, 31: { angle: F.Hz, accents: acc(0xe08a3a) },
      40: { angle: F.V }, 41: { angle: F.V },
      70: { angle: F.rand(), outline: false, len: 0.5 }, 71: { angle: F.rand(), outline: false, len: 0.4 }, 72: { angle: F.rand(), outline: false, len: 0.3 },
      80: { angle: F.V, accents: acc(0xf8e070, 0xe08a20), accentP: 0.35, outline: false, len: 0.6 },
      85: { angle: F.flow(-1.2, 0.6), accents: acc(0x6a9a5a, 0x2a4a3a), accentP: 0.3, len: 0.7 },
    }),
    background(g) {
      g.vgrad(1, [[0, '#18245e'], [0.7, '#28407e'], [1, '#2e6a86']], 0, 0, 1, 0.5);
      g.rect(2, '#24304e', 0, 0.44, 1, 0.08);
    },
    ground(g) {
      g.vgrad(10, [[0, '#1c3c7c'], [1, '#24488a']], 0, 0.5, 1, 0.5);
      for (let k = 0; k < 9; k++) { const x = 0.08 + k * 0.105; g.paintLine('#f0b83a', 0.006, [[x, 0.53], [x + 0.005, 0.62 + (k % 3) * 0.06]]); g.paintLine('#e8d060', 0.003, [[x + 0.01, 0.55], [x + 0.012, 0.66 + (k % 2) * 0.08]]); }
      g.poly(11, '#5a8a72', [[0, 0.9], [0.5, 0.86], [1, 0.88], [1, 1], [0, 1]]);
    },
    pieces: [
      { name: '北斗七星', air: 60, draw(g) { for (const [x, y] of [[0.42, 0.14], [0.5, 0.12], [0.57, 0.15], [0.63, 0.19], [0.66, 0.28], [0.75, 0.27], [0.74, 0.18]]) star(g, x, y, 0.009); } },
      { name: 'ちらばる星', air: 50, draw(g, R) { for (let k = 0; k < 9; k++) star(g, 0.05 + R() * 0.9, 0.04 + R() * 0.34, 0.005 + R() * 0.004); } },
      { name: '対岸の街灯り', base: 0.53, draw(g) { for (let k = 0; k < 9; k++) { const x = 0.08 + k * 0.105; g.ell(80, '#f6d050', x, 0.47, 0.009); g.line(80, '#f0b83a', 0.004, [[x, 0.47], [x, 0.52]]); } } },
      { name: '小舟', relief: 'box', base: 0.84, draw(g) {
        g.poly(30, '#3a5ab0', [[0.04, 0.76], [0.3, 0.77], [0.27, 0.83], [0.07, 0.82]]);
        g.poly(31, '#e0883a', [[0.18, 0.79], [0.4, 0.8], [0.37, 0.85], [0.21, 0.84]]);
        g.line(30, '#2a2a3a', 0.004, [[0.15, 0.76], [0.15, 0.6]]);
        g.line(30, '#2a2a3a', 0.004, [[0.3, 0.79], [0.31, 0.64]]);
      } },
      { name: '恋人たち', base: 0.97, draw(g) {
        figure(g, 40, 0.72, 0.97, 0.22, '#2a2a3a', '#e0a070', '#2a2a3a');
        figure(g, 40, 0.79, 0.97, 0.2, '#e8d8b0', '#e0a070', null, true);
      } },
      { name: '岸の草', base: 1.0, draw(g, R) { for (let k = 0; k < 30; k++) { const x = R() * 0.5; g.line(85, ['#6a9a5a', '#3a6a4a'][k % 2], 0.005, [[x, 1], [x + (R() - 0.5) * 0.04, 0.9 + R() * 0.06]]); } } },
    ],
  },

  /* ---------- 夜のカフェテラス ---------- */
  cafeterrace: {
    size: [80.7, 65.3], fov: 48, horizon: 0.5, far: 50, outline: 3.6, outlineColor: [20, 20, 50],
    regions: (W, H) => ({
      1: { angle: F.flow(0.6, 0.5), accents: acc(0x14206a, 0x3a5ab0), accentP: 0.3, outline: false },
      2: { angle: F.V, accents: acc(0x1a2a4a, 0x3a5a6a), accentP: 0.3 }, 3: { angle: F.V, accents: acc(0xf0c040, 0xe89030, 0xf8e080), accentP: 0.35 },
      4: { angle: F.V, outline: false },
      10: { angle: F.rand(), accents: acc(0x7a7ab8, 0xc89a88, 0x5a5a9a, 0xd8b098), accentP: 0.4, len: 0.45, spread: 1 },
      11: { angle: F.toward(W, H, 0.6, 0.5), accents: acc(0xe8c060, 0xc89040), accentP: 0.3 },
      20: { angle: F.flow(0.2, 0.3), accents: acc(0xf8d840, 0xe8a020), accentP: 0.3 }, 21: { angle: F.Hz },
      30: { angle: F.rand(), len: 0.6 }, 31: { angle: F.rand(), len: 0.5 },
      40: { angle: F.V }, 41: { angle: F.V },
      70: { angle: F.rand(), outline: false, len: 0.5 }, 71: { angle: F.rand(), outline: false, len: 0.4 }, 72: { angle: F.rand(), outline: false, len: 0.3 },
      75: { angle: F.rand(), outline: false, len: 0.4 },
    }),
    background(g) {
      g.vgrad(2, [[0, '#24344c'], [1, '#2c3c52']], 0, 0, 1, 1);
      g.poly(1, '#1c2e78', [[0.5, 0], [1, 0], [1, 0.3], [0.62, 0.42], [0.55, 0.42]]);
      g.poly(3, '#e8ae3c', [[0, 0], [0.48, 0.1], [0.5, 0.5], [0, 0.58]]);
      for (let r = 0; r < 4; r++) g.rect(4, '#d8a040', 0.72 + (r % 2) * 0.12, 0.42 + r * 0.06, 0.03, 0.04);
    },
    ground(g) {
      g.vgrad(10, [[0, '#7a78b0'], [1, '#8c84b8']], 0, 0.5, 1, 0.5);
      g.poly(11, '#dcb052', [[0, 0.58], [0.5, 0.5], [0.58, 0.52], [0.46, 1], [0, 1]]);
    },
    pieces: [
      { name: '星空', air: 45, draw(g, R) { for (const [x, y, r] of [[0.62, 0.05, 0.012], [0.75, 0.1, 0.014], [0.88, 0.06, 0.012], [0.68, 0.2, 0.01], [0.82, 0.24, 0.012], [0.93, 0.17, 0.01], [0.58, 0.3, 0.008]]) star(g, x, y, r); } },
      { name: '馬車', base: 0.58, draw(g) { g.rect(40, '#2a2a3a', 0.66, 0.5, 0.05, 0.04); g.ell(40, '#1a1a2a', 0.68, 0.56, 0.012); g.poly(40, '#3a2a2a', [[0.72, 0.52], [0.76, 0.5], [0.77, 0.56], [0.72, 0.56]]); } },
      { name: '道ゆく人々', base: 0.66, draw(g) { figure(g, 40, 0.6, 0.66, 0.13, '#2a2a3a', '#c89070', '#2a2a3a'); figure(g, 40, 0.65, 0.65, 0.12, '#3a3a5a', '#c89070', null, true); } },
      { name: '奥のテーブル', base: 0.68, draw(g) {
        for (const [x, y] of [[0.22, 0.66], [0.32, 0.64], [0.4, 0.62]]) { g.ell(30, '#e8e0c0', x, y - 0.06, 0.03, 0.008); g.line(30, '#3a3a3a', 0.004, [[x, y - 0.06], [x, y]]); }
        figure(g, 40, 0.28, 0.66, 0.1, '#2a3a5a', '#d0a080', null, false);
      } },
      { name: '給仕', base: 0.72, draw(g) { figure(g, 40, 0.46, 0.72, 0.17, '#f0ece0', '#d0a080', null, false); } },
      { name: '黄色い日よけ', relief: 'box', air: 7, draw(g) { g.poly(20, '#f0c230', [[0, 0.02], [0.5, 0.12], [0.5, 0.2], [0, 0.32]]); g.line(21, '#d8802a', 0.008, [[0, 0.32], [0.5, 0.2]]); } },
      { name: '手前のテーブル', base: 0.86, draw(g) {
        for (const [x, y] of [[0.1, 0.84], [0.28, 0.86]]) { g.ell(30, '#f0e8d0', x, y - 0.08, 0.05, 0.012); g.line(30, '#3a3a3a', 0.006, [[x, y - 0.08], [x, y]]); g.line(31, '#3a5a3a', 0.004, [[x + 0.05, y - 0.04], [x + 0.06, y]]); }
      } },
    ],
  },

  /* ---------- 夜のカフェ ---------- */
  nightcafe: {
    size: [72.4, 92.1], fov: 50, horizon: 0.42, backRow: 0.56, outline: 3.6, outlineColor: [40, 20, 20], eyeH: 1.6,
    regions: (W, H) => ({
      1: { angle: F.V, accents: acc(0xd03a2a, 0x8a1a1a, 0xe85a3a), accentP: 0.3 },
      2: { angle: F.Hz, accents: acc(0x3a8a4a, 0x1a5a2a, 0x6aa050), accentP: 0.3 },
      3: { angle: F.V, accents: acc(0xf0c060, 0xe8a030), accentP: 0.3 },
      10: { angle: F.toward(W, H, 0.5, 0.42), accents: acc(0xe8c060, 0xc89040, 0xf0d880), accentP: 0.35, len: 1.3, spread: 0.12 },
      20: { angle: F.Hz, accents: acc(0x3a8a3a, 0x1a5a2a), accentP: 0.3 }, 21: { angle: F.V },
      30: { angle: F.V }, 31: { angle: F.V },
      32: { angle: F.Hz, accents: acc(0x7a4a2a) }, 33: { angle: F.V, accents: acc(0x5a8a3a, 0xc8a030) },
      50: { angle: F.around(W, H, 0.3, 0.17), accents: acc(0xf8f080, 0x8ac040, 0xe8a030), accentP: 0.35, outline: false, len: 0.6 },
      52: { angle: F.around(W, H, 0.7, 0.17), accents: acc(0xf8f080, 0x8ac040, 0xe8a030), accentP: 0.35, outline: false, len: 0.6 },
      60: { angle: F.Hz }, 61: { angle: F.V },
    }),
    background(g) {
      g.rect(1, '#b8302a', 0, 0, 1, 1);
      g.vgrad(2, [[0, '#2e7a40'], [1, '#3a8a4a']], 0, 0, 1, 0.13);
      g.rect(3, '#e8b050', 0.45, 0.3, 0.09, 0.26);
      g.ell(3, '#f0d060', 0.5, 0.2, 0.025);
    },
    ground(g) { g.vgrad(10, [[0, '#d8a848'], [1, '#e8bc58']], 0, 0.56, 1, 0.44); },
    pieces: [
      { name: '奥のカウンター', relief: 'box', base: 0.6, draw(g) {
        g.rect(32, '#8a5a3a', 0.62, 0.48, 0.24, 0.12);
        for (let k = 0; k < 6; k++) g.rect(33, ['#4a8a3a', '#c8a030', '#3a6a3a'][k % 3], 0.64 + k * 0.035, 0.42, 0.012, 0.06);
      } },
      { name: '左のランプ', air: 9, draw(g) { for (const x of [0.22, 0.36]) { g.ell(50, '#e8d060', x, 0.17, 0.05); g.ell(50, '#f8f0a0', x, 0.17, 0.02); } } },
      { name: '右のランプ', air: 9, draw(g) { for (const x of [0.64, 0.78]) { g.ell(52, '#e8d060', x, 0.17, 0.05); g.ell(52, '#f8f0a0', x, 0.17, 0.02); } } },
      { name: '白い服の主人', base: 0.66, draw(g) { figure(g, 60, 0.58, 0.66, 0.2, '#f2eee0', '#e0b090', null, false); } },
      { name: 'ビリヤード台', relief: 'box', base: 0.73, draw(g) {
        g.poly(20, '#3a8a3a', [[0.34, 0.6], [0.62, 0.6], [0.66, 0.68], [0.3, 0.68]]);
        g.rect(21, '#5a3a24', 0.3, 0.68, 0.36, 0.02);
        for (const x of [0.32, 0.47, 0.63]) g.line(21, '#3a2a1a', 0.008, [[x, 0.69], [x, 0.73]]);
        g.ell(21, '#f8f8f0', 0.44, 0.64, 0.006); g.ell(21, '#d83a2a', 0.5, 0.63, 0.006);
      } },
      { name: '左の卓と客', base: 0.82, draw(g) {
        g.ell(30, '#e8e0c0', 0.14, 0.72, 0.07, 0.016); g.line(30, '#3a2a1a', 0.006, [[0.14, 0.72], [0.14, 0.82]]);
        figure(g, 30, 0.06, 0.8, 0.16, '#3a4a6a', '#d8a080', '#3a3a3a');
        figure(g, 30, 0.22, 0.8, 0.15, '#6a4a3a', '#d8a080', null, true);
      } },
      { name: '右の卓', base: 0.95, draw(g) {
        g.ell(30, '#f0e8d0', 0.82, 0.82, 0.1, 0.022); g.line(30, '#3a2a1a', 0.008, [[0.82, 0.82], [0.82, 0.95]]);
        g.rect(31, '#3a7a4a', 0.78, 0.77, 0.012, 0.05); g.rect(31, '#f0f0e0', 0.85, 0.79, 0.014, 0.03);
      } },
    ],
  },
};
