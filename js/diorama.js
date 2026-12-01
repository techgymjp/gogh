// 2.5D ジオラマ：絵を「背景（空・壁）」「地面」「奥行きに立つ切り絵のカード（ピース）」に起こす
// 画家の目から見たときだけ、すべてが一枚の絵に重なる
import * as THREE from 'three';
import { guideFromCanvas, paintLayer, makeProjMaterial, canvasTexture, rng, hex } from './painter.js';

/** 実物の寸法（縦 cm, 横 cm）から、長辺 max px の画素サイズ */
export function sizePx([hCm, wCm], max = 1400) {
  return wCm >= hCm ? [max, Math.round((max * hCm) / wCm)] : [Math.round((max * wCm) / hCm), max];
}

/* ---------- 下絵を描く道具（座標は絵の幅・高さに対する割合） ---------- */
export function sketch(W, H) {
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const cc = mk(), ic = mk();
  const c = cc.getContext('2d'), i = ic.getContext('2d');
  const X = (v) => v * W, Y = (v) => v * H;
  const idc = (id) => `rgb(${id},0,0)`;
  const used = new Set();
  const both = (id, style, path, stroke = 0) => {
    used.add(id);
    for (const [ctx, st] of [[c, style], [i, idc(id)]]) {
      ctx.beginPath(); path(ctx);
      if (stroke) { ctx.lineWidth = stroke; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = st; ctx.stroke(); }
      else { ctx.fillStyle = st; ctx.fill(); }
    }
  };
  const g = {
    W, H, X, Y, c, i,
    /** 多角形 [[x,y],...] */
    poly(id, col, pts) { both(id, col, (k) => { pts.forEach(([x, y], n) => (n ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))); k.closePath(); }); return g; },
    /** なめらかな閉曲線（点を通る2次曲線） */
    blob(id, col, pts) {
      both(id, col, (k) => {
        const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const n = pts.length;
        let s = m(pts[n - 1], pts[0]);
        k.moveTo(X(s[0]), Y(s[1]));
        for (let j = 0; j < n; j++) { const p = pts[j], q = m(p, pts[(j + 1) % n]); k.quadraticCurveTo(X(p[0]), Y(p[1]), X(q[0]), Y(q[1])); }
        k.closePath();
      });
      return g;
    },
    rect(id, col, x, y, w, h) { both(id, col, (k) => k.rect(X(x), Y(y), X(w), Y(h))); return g; },
    /** 楕円：rx は幅に対する割合、ry 省略で正円 */
    ell(id, col, x, y, rx, ry, rot = 0) { both(id, col, (k) => k.ellipse(X(x), Y(y), X(rx), ry == null ? X(rx) : Y(ry), rot, 0, Math.PI * 2)); return g; },
    /** 太い線（折れ線）。w は幅に対する割合 */
    line(id, col, w, pts) { both(id, col, (k) => pts.forEach(([x, y], n) => (n ? k.lineTo(X(x), Y(y)) : k.moveTo(X(x), Y(y)))), X(w)); return g; },
    /** 縦方向グラデーションで塗る矩形 */
    vgrad(id, stops, x, y, w, h) {
      const gr = c.createLinearGradient(0, Y(y), 0, Y(y + h));
      stops.forEach(([o, col]) => gr.addColorStop(o, col));
      both(id, gr, (k) => k.rect(X(x), Y(y), X(w), Y(h)));
      return g;
    },
    /** 色だけ塗る（領域IDは変えない）：光の帯や模様 */
    paint(col, path) { c.beginPath(); path(c, X, Y); c.fillStyle = col; c.fill(); return g; },
    paintLine(col, w, pts) { c.beginPath(); pts.forEach(([x, y], n) => (n ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.lineWidth = X(w); c.lineCap = 'round'; c.strokeStyle = col; c.stroke(); return g; },
    guide() { return guideFromCanvas(cc, ic, used); },
  };
  return g;
}

/* ---------- 筆の流れのひな型 ---------- */
export const F = {
  flow: (a, amp = 0.25) => (x, y) => a + amp * Math.sin(x * 0.011 + y * 0.017),
  V: () => Math.PI / 2,
  Hz: () => 0,
  rand: () => (x, y, R) => R() * Math.PI,
  /** 点 (fx, fy)（割合）へ向かう：遠近の線 */
  toward: (W, H, fx, fy) => (x, y) => Math.atan2(fy * H - y, fx * W - x),
  /** 点のまわりを回る */
  around: (W, H, fx, fy) => (x, y) => Math.atan2(y - fy * H, x - fx * W) + Math.PI / 2,
  /** 点から放射 */
  radial: (W, H, fx, fy) => (x, y) => Math.atan2(y - fy * H, x - fx * W),
  /** 渦の場（空） */
  swirl: (W, H, vortices, base = 0) => (x, y) => {
    let ax = Math.cos(base + 0.15 * Math.sin(x * 0.006 + y * 0.01)), ay = Math.sin(base + 0.15 * Math.sin(x * 0.006 + y * 0.01));
    for (const [vx, vy, r, s] of vortices) {
      const dx = x - vx * W, dy = y - vy * H, d = Math.hypot(dx, dy) || 1;
      const w = Math.exp(-((d / (r * W * 1.3)) ** 2)) * 3;
      ax += (-dy / d) * w * Math.sign(s); ay += (dx / d) * w * Math.sign(s);
    }
    return Math.atan2(ay, ax);
  },
};
export const acc = (...hs) => hs.map(hex);

/* ---------- 組み立て ---------- */
function projAttrs(positions, vp) {
  const n = positions.length / 3, pcl = new Float32Array(n * 3), seen = new Float32Array(n).fill(1);
  const v = new THREE.Vector4();
  for (let k = 0; k < n; k++) {
    v.set(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2], 1).applyMatrix4(vp);
    pcl[k * 3] = v.x; pcl[k * 3 + 1] = v.y; pcl[k * 3 + 2] = v.w;
  }
  return { pcl, seen };
}

/**
 * spec: {
 *   size:[縦cm,横cm], fov, horizon(地平線の行・割合), eyeH, far, backRow(床が奥の壁に接する行),
 *   noGround, regions(W,H)=>{id:{...}}, background(g), ground(g), pieces:[{name, base|air:depth, draw(g)}]
 * }
 */
export async function buildDiorama(renderer, spec, onProgress) {
  // 本物の絵の画像から分けた層（tools/split_photo.py で作成）があれば、それを使う
  const meta = spec.photo ? await (await fetch(`${spec.photo}/meta.json`)).json() : null;
  const [W, H] = meta ? [meta.W, meta.H] : sizePx(spec.size);
  const fov = spec.fov ?? 46, eyeH = spec.eyeH ?? 1.6;
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.05, 1000);
  const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const pitch = -Math.atan((1 - 2 * (spec.horizon ?? 0.5)) * t);
  cam.position.set(0, eyeH, 0); cam.rotation.set(pitch, 0, 0); cam.updateMatrixWorld();
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const eye = cam.position.clone();

  const rayDir = (px, py) => new THREE.Vector3((px / W) * 2 - 1, 1 - (py / H) * 2, 0.5).unproject(cam).sub(eye).normalize();
  const groundAt = (px, py) => { const d = rayDir(px, py); return d.y < -1e-4 ? eye.clone().addScaledVector(d, -eye.y / d.y) : null; };
  const onPlaneZ = (px, py, depth) => { const d = rayDir(px, py); return eye.clone().addScaledVector(d, -depth / d.z); };
  const rowDepth = (fy) => { const p = groundAt(W / 2, fy * H); return p ? -p.z : Infinity; };

  // 奥行きは最大30に抑える（額縁の中に収まる、のぞき箱らしい奥行き）
  const far = spec.backRow ? rowDepth(spec.backRow) : Math.min(spec.far ?? 30, 30);
  const near = rowDepth(1);
  const regions = spec.regions ? spec.regions(W, H) : {};
  const R = rng(spec.seed ?? 7);

  // 層をすべて描く
  const layers = [
    { kind: 'bg', name: '背景', draw: spec.background },
    ...(spec.noGround ? [] : [{ kind: 'ground', name: '地面', draw: spec.ground }]),
    ...spec.pieces.map((p) => ({ kind: 'piece', name: p.name, draw: p.draw, def: p })),
  ];
  const painted = [];
  if (meta) {
    const loadImg = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('画像を読み込めません：' + src)); im.src = src; });
    const toCanvas = (im) => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); return c; };
    onProgress?.(0.1, '本物の絵');
    const bg = toCanvas(await loadImg(`${spec.photo}/bg.webp`));
    const bgTex = canvasTexture(bg);
    painted.push({ kind: 'bg', name: '背景', canvas: bg, crop: { x: 0, y: 0, w: W, h: H }, tex: bgTex });
    // 地面も同じ背景画像（地平線より下の部分が地面に映る）
    if (!spec.noGround) painted.push({ kind: 'ground', name: '地面', canvas: bg, crop: { x: 0, y: 0, w: W, h: H }, tex: bgTex });
    for (let k = 0; k < spec.pieces.length; k++) {
      const def = spec.pieces[k], pm = meta.pieces.find((q) => q.name === def.name) ?? meta.pieces[k];
      const c = toCanvas(await loadImg(`${spec.photo}/${pm.file}`));
      const [x, y, w, h] = pm.crop;
      const a = c.getContext('2d').getImageData(0, 0, w, h).data;
      const id = new Uint8Array(W * H);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (a[(j * w + i) * 4 + 3] > 127) id[(y + j) * W + (x + i)] = 1;
      painted.push({ kind: 'piece', name: def.name, def, canvas: c, crop: { x, y, w, h }, guide: { id, W, H }, tex: canvasTexture(c) });
      onProgress?.(0.2 + (0.8 * (k + 1)) / spec.pieces.length, def.name);
    }
  }
  for (let li = 0; li < (meta ? 0 : layers.length); li++) {
    const L = layers[li];
    const g = sketch(W, H);
    L.draw(g, R);
    const guide = g.guide();
    const res = await paintLayer(guide, regions, {
      seed: 300 + li, alpha: L.kind !== 'bg', scale: W / 1400,
      outlineWidth: spec.outline ?? 3.4, outlineColor: spec.outlineColor,
      onProgress: (f) => onProgress?.((li + f) / layers.length, L.name),
    });
    if (!res) { console.warn('空の層', L.name); continue; }
    painted.push({ ...L, ...res, guide, tex: canvasTexture(res.canvas) });
  }

  const root = new THREE.Group();
  const base = (col) => new THREE.Color(col ?? 0x777777);

  const bgL = painted.find((l) => l.kind === 'bg');
  const gL = painted.find((l) => l.kind === 'ground');
  const halfW = (onPlaneZ(W, H * 0.5, far).x) * 1.05;

  // ピース：奥行きに立つ切り絵
  const pieces = [];
  for (const L of painted.filter((l) => l.kind === 'piece')) {
    const def = L.def, { crop } = L;
    let anchor, depth, type;
    if (def.air != null) {
      type = 'air'; depth = Math.min(def.air, far * 0.93);
      anchor = onPlaneZ(crop.x + crop.w / 2, crop.y + crop.h / 2, depth);
    } else {
      type = 'floor';
      // 地面に接する行：指定がなければ切り絵の一番下
      let by = def.base != null ? def.base * H : 0;
      if (def.base == null) { for (let y = crop.y + crop.h - 1; y >= crop.y && !by; y--) for (let x = crop.x; x < crop.x + crop.w; x++) if (L.guide.id[y * W + x]) { by = y; break; } }
      const gp = groundAt(crop.x + crop.w / 2, by);
      depth = gp ? Math.min(-gp.z, far * 0.97) : far * 0.9;
      anchor = onPlaneZ(crop.x + crop.w / 2, by, depth); anchor.y = Math.max(0, anchor.y);
    }
    const c4 = [[crop.x, crop.y], [crop.x + crop.w, crop.y], [crop.x + crop.w, crop.y + crop.h], [crop.x, crop.y + crop.h]].map(([x, y]) => onPlaneZ(x, y, depth));
    const geo = reliefGeometry(L.guide, crop, depth, anchor, def, { W, H, onPlaneZ, vp, wpp: (2 * depth * t) / H });
    const hl = { value: 0 }, glow = { value: 0 };
    const mesh = new THREE.Mesh(geo, makeProjMaterial(L.tex, crop, W, H, base(0x888888), { alpha: true, side: THREE.DoubleSide, highlight: hl, glow }));
    const group = new THREE.Group();
    group.position.copy(anchor); group.add(mesh);
    group.userData.hl = hl; group.userData.glow = glow;
    const halfWidth = Math.abs(c4[1].x - c4[0].x) / 2;
    const p = { name: def.name, type, group, r: 0, depth, width: halfWidth, snapR: Math.max(0.3, depth * 0.06), home: { pos: anchor.clone(), rot: 0 }, locked: false };
    p.mask = new Uint8Array(W * H); for (let k = 0; k < p.mask.length; k++) p.mask[k] = L.guide.id[k] ? 1 : 0;
    mesh.userData.piece = p;
    root.add(group);
    pieces.push(p);
  }
  computeOrderByMask(pieces, eye);

  /* ---- 額縁の中の空間（のぞき箱）：額縁から奥の背景まで、壁・天井・床で囲む ----
   * 壁は画家の視線に沿っているので、画家の目からは真横になって見えない（絵は変わらない） */
  const minD = Math.min(far, ...pieces.map((p) => p.depth));
  const dn = Math.max(0.4, minD * 0.7);
  const corners = (d) => [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => onPlaneZ(x, y, d));
  const N = corners(dn), Fc = corners(far);
  const inside = onPlaneZ(W / 2, H / 2, (dn + far) / 2);
  // uv：各頂点が絵のどこを映すか（画素座標）。省略時は画家の目からの投影そのもの
  const quad = (a, b, c, d, L, colr, uv = null) => {
    let idx = [0, 1, 2, 0, 2, 3];
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.dot(new THREE.Vector3().subVectors(inside, a)) < 0) idx = [0, 2, 1, 0, 3, 2];
    const P = [a, b, c, d], src = uv ? uv.map(([x, y]) => onPlaneZ(x, y, far)) : P;
    const pos = idx.flatMap((k) => [P[k].x, P[k].y, P[k].z]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const { pcl, seen } = projAttrs(idx.flatMap((k) => [src[k].x, src[k].y, src[k].z]), vp);
    geo.setAttribute('pclip', new THREE.BufferAttribute(pcl, 3)); geo.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
    const m = new THREE.Mesh(geo, makeProjMaterial(L.tex, L.crop, W, H, base(colr), { side: THREE.FrontSide, clampAll: true }));
    root.add(m);
    return m;
  };
  // 一番奥：背景。地平線（室内なら床と壁の境）より下は地面の絵を映して、地面の先とつなげる
  if (gL) {
    const sy = (spec.backRow ?? spec.horizon ?? 0.5) * H;
    const L1 = onPlaneZ(0, sy, far), R1 = onPlaneZ(W, sy, far);
    quad(Fc[0], Fc[1], R1, L1, bgL, spec.bgColor);
    quad(L1, R1, Fc[2], Fc[3], gL, spec.groundColor);
  } else quad(Fc[0], Fc[1], Fc[2], Fc[3], bgL, spec.bgColor);
  // 天井と左右の壁：絵の縁から内側の帯を、鏡に映したように奥から手前へ広げる
  const ins = 0.18, iw = W * ins, ih = H * ins;
  quad(N[0], N[1], Fc[1], Fc[0], bgL, spec.bgColor, [[0, ih], [W, ih], [W, 0], [0, 0]]);
  quad(N[1], N[2], Fc[2], Fc[1], bgL, spec.bgColor, [[W - iw, 0], [W - iw, H], [W, H], [W, 0]]);
  quad(N[3], N[0], Fc[0], Fc[3], bgL, spec.bgColor, [[iw, H], [iw, 0], [0, 0], [0, H]]);
  // 床：地面のある絵は水平な地面（箱の幅に合わせた台形）、ない絵は額縁の下辺から奥へ
  const hwAt = (d) => Math.abs(onPlaneZ(W, H * 0.5, d).x);
  if (gL) {
    const zA = Math.min(dn, near * 0.95), zB = far;
    const g4 = [new THREE.Vector3(-hwAt(zA), 0, -zA), new THREE.Vector3(hwAt(zA), 0, -zA), new THREE.Vector3(hwAt(zB), 0, -zB), new THREE.Vector3(-hwAt(zB), 0, -zB)];
    quad(g4[0], g4[1], g4[2], g4[3], gL, spec.groundColor);
  } else {
    quad(N[2], N[3], Fc[3], Fc[2], bgL, spec.bgColor, [[W, H - ih], [0, H - ih], [0, H], [W, H]]);
  }
  // 額縁は画面上の額（CSS）で示す。3D空間には置かない

  // 完成図
  const preview = document.createElement('canvas'); preview.width = W; preview.height = H;
  const pc = preview.getContext('2d');
  for (const l of [bgL, gL, ...painted.filter((l) => l.kind === 'piece').sort((a, b) => (pieces.find((p) => p.name === b.name)?.depth ?? 0) - (pieces.find((p) => p.name === a.name)?.depth ?? 0))]) if (l) pc.drawImage(l.canvas, l.crop.x, l.crop.y);

  const depths = pieces.map((p) => p.depth);
  const mid = depths.reduce((a, b) => a + b, 0) / Math.max(1, depths.length);
  const bounds = { x0: -halfW * 0.9, x1: halfW * 0.9, z0: -far * 0.95, z1: -dn, hwAt, far, dn };
  const cy = onPlaneZ(W / 2, H / 2, mid).y;
  const target = new THREE.Vector3(0, gL ? Math.min(cy, eyeH * 0.6) : cy, -mid);
  const freePose = { pos: new THREE.Vector3(hwAt(mid) * 1.1, cy + mid * 0.55, -dn + mid * 0.55), target };
  return {
    kind: 'place', root, cam, pieces, preview, bounds, freePose, aspect: W / H, W, H, pivotDist: Math.max(dn * 1.5, mid * 0.9),
    orbit: { min: 1, max: far * 2.2, maxPolar: Math.PI * 0.47 },
    bg: spec.sceneBg ?? 0x14110f,
    scatter: (ps, seed) => scatterDiorama(ps, bounds, seed),
    lift: Math.max(0.6, mid * 0.12),
  };
}

/**
 * 切り絵の輪郭から立体を起こす。輪郭からの距離に応じて、画家の目からの視線に沿って前後へふくらませる。
 * 視線に沿って動かすので、画家の目から見た輪郭と絵は変わらない。
 *   relief: 'round'（細いものは丸い棒、太いものは丸みのある塊） / 'box'（角のはっきりした塊：建物・橋・机・舟）
 */
function reliefGeometry(guide, crop, depth, anchor, def, { W, onPlaneZ, vp, wpp }) {
  const id = guide.id;
  const s = Math.max(3, Math.min(10, Math.round(Math.sqrt((crop.w * crop.h) / 2600))));
  const nx = Math.ceil(crop.w / s) + 1, ny = Math.ceil(crop.h / s) + 1;
  const px = (i) => Math.min(crop.x + crop.w - 1, crop.x + i * s), py = (j) => Math.min(crop.y + crop.h - 1, crop.y + j * s);
  const hit = (x, y) => x >= 0 && y >= 0 && x < W && id[y * W + x] > 0;
  const inside = new Uint8Array(nx * ny);
  const h2 = s >> 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = px(i), y = py(j);
    inside[j * nx + i] = hit(x, y) || hit(x - h2, y) || hit(x + h2, y) || hit(x, y - h2) || hit(x, y + h2) ? 1 : 0;
  }
  // 輪郭までの距離（格子のマス単位、チャンファー距離）
  const D = new Float32Array(nx * ny);
  for (let k = 0; k < D.length; k++) D[k] = inside[k] ? 1e6 : 0;
  const pass = (fw) => {
    const js = fw ? [...Array(ny).keys()] : [...Array(ny).keys()].reverse();
    const is = fw ? [...Array(nx).keys()] : [...Array(nx).keys()].reverse();
    const d = fw ? -1 : 1;
    for (const j of js) for (const i of is) {
      const k = j * nx + i;
      if (!D[k]) continue;
      let v = D[k];
      const i2 = i + d, j2 = j + d;
      if (i2 >= 0 && i2 < nx) v = Math.min(v, D[j * nx + i2] + 1);
      if (j2 >= 0 && j2 < ny) v = Math.min(v, D[j2 * nx + i] + 1);
      if (i2 >= 0 && i2 < nx && j2 >= 0 && j2 < ny) v = Math.min(v, D[j2 * nx + i2] + 1.414);
      D[k] = v;
    }
  };
  pass(true); pass(false);
  const box = def.relief === 'box';
  const T = def.thick ?? (box ? 0.32 : 0.22) * Math.min(crop.w, crop.h) * wpp;
  const hAt = (k) => {
    if (!inside[k]) return 0;
    const dw = D[k] * s * wpp;
    if (box) return T * Math.min(1, dw / (T * 0.18 + 1e-6));
    const u = Math.min(1, dw / (T + 1e-6));
    return T * Math.sqrt(1 - (1 - u) * (1 - u));
  };
  const front = [], back = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, h = hAt(k);
    front.push(onPlaneZ(px(i), py(j), Math.max(0.05, depth - h)));
    back.push(onPlaneZ(px(i), py(j), depth + h));
  }
  const wpos = [];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;
    for (const V of [front, back]) for (const k of [a, c, b, b, c, d]) wpos.push(V[k].x, V[k].y, V[k].z);
  }
  const { pcl, seen } = projAttrs(wpos, vp);
  const lpos = wpos.map((v, k) => v - anchor.getComponent(k % 3));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
  geo.setAttribute('pclip', new THREE.BufferAttribute(pcl, 3)); geo.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
  return geo;
}

/** 重なっている2つのピースは、画家の目から遠い方を先に置く（重ならなければ順不同） */
export function computeOrderByMask(pieces, eye, minOverlap = 150) {
  for (const p of pieces) { p.after = []; p.dist = new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).distanceTo(eye); }
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i].mask, b = pieces[j].mask;
    let n = 0;
    for (let k = 0; k < a.length; k++) n += a[k] & b[k];
    if (n < minOverlap) continue;
    const [farP, nearP] = pieces[i].dist > pieces[j].dist ? [pieces[i], pieces[j]] : [pieces[j], pieces[i]];
    nearP.after.push(farP);
  }
  for (const p of pieces) delete p.mask;
}

export function scatterDiorama(pieces, b, seed) {
  const R = rng(seed);
  const placed = [];
  for (const p of pieces) {
    p.locked = false;
    let v = null;
    for (let t = 0; t < 300 && !v; t++) {
      // 箱の中に散らす。宙に浮くものは、箱からはみ出さないよう元の奥行きより手前には来ない
      const dMin = p.type === 'air' ? p.depth * 0.95 : Math.max(b.dn * 1.4, p.depth * 0.6);
      const dMax = Math.min(b.far * 0.92, Math.max(dMin * 1.3, p.depth * 1.9));
      const d = dMin + R() * (dMax - dMin);
      const hw = Math.max(0.2, b.hwAt(d) * 0.85 - p.width * 0.6);
      const c = new THREE.Vector3((R() * 2 - 1) * hw, p.home.pos.y, -d);
      if (c.distanceTo(p.home.pos) < p.snapR * 3 + 0.6) continue;
      if (placed.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < Math.max(0.6, p.width))) continue;
      v = c;
    }
    v ??= p.home.pos.clone().add(new THREE.Vector3(b.x1 * 0.5, 0, 0));
    placed.push(v);
    p.group.position.copy(v);
    const k = (2 + ((R() * 4) | 0)) * (R() < 0.5 ? -1 : 1); // 30〜75°だけ向きを崩す（箱からはみ出さない）
    p.group.rotation.set(0, p.home.rot + (k * Math.PI) / 12, 0);
  }
}
