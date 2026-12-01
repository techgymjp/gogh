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
  const [W, H] = sizePx(spec.size);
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

  const far = spec.backRow ? rowDepth(spec.backRow) : (spec.far ?? 60);
  const near = rowDepth(1);
  const regions = spec.regions(W, H);
  const R = rng(spec.seed ?? 7);

  // 層をすべて描く
  const layers = [
    { kind: 'bg', name: '背景', draw: spec.background },
    ...(spec.noGround ? [] : [{ kind: 'ground', name: '地面', draw: spec.ground }]),
    ...spec.pieces.map((p) => ({ kind: 'piece', name: p.name, draw: p.draw, def: p })),
  ];
  const painted = [];
  for (let li = 0; li < layers.length; li++) {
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

  // 背景のカード（一番奥）
  const bgL = painted.find((l) => l.kind === 'bg');
  {
    const p = 0.04;
    const pts = [[-p, -p], [1 + p, -p], [1 + p, 1 + p], [-p, 1 + p]].map(([x, y]) => onPlaneZ(x * W, y * H, far));
    const pos = [pts[0], pts[3], pts[1], pts[1], pts[3], pts[2]].flatMap((v) => [v.x, v.y, v.z]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const { pcl, seen } = projAttrs(pos, vp);
    geo.setAttribute('pclip', new THREE.BufferAttribute(pcl, 3)); geo.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
    root.add(new THREE.Mesh(geo, makeProjMaterial(bgL.tex, bgL.crop, W, H, base(spec.bgColor), { side: THREE.DoubleSide })));
  }
  // 地面
  const gL = painted.find((l) => l.kind === 'ground');
  const halfW = (onPlaneZ(W, H * 0.5, far).x) * 1.05;
  if (gL) {
    const z0 = -near * 0.55, z1 = -far;
    const pos = [[-halfW, z0], [halfW, z0], [halfW, z1], [-halfW, z0], [halfW, z1], [-halfW, z1]].flatMap(([x, z]) => [x, 0, z]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const { pcl, seen } = projAttrs(pos, vp);
    geo.setAttribute('pclip', new THREE.BufferAttribute(pcl, 3)); geo.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
    const m = new THREE.Mesh(geo, makeProjMaterial(gL.tex, gL.crop, W, H, base(spec.groundColor), { side: THREE.DoubleSide }));
    root.add(m);
  }

  // ピース：奥行きに立つ切り絵
  const pieces = [];
  for (const L of painted.filter((l) => l.kind === 'piece')) {
    const def = L.def, { crop } = L;
    let anchor, depth, type;
    if (def.air != null) {
      type = 'air'; depth = def.air;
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
    const wpos = [c4[0], c4[3], c4[1], c4[1], c4[3], c4[2]].flatMap((v) => [v.x, v.y, v.z]);
    const { pcl, seen } = projAttrs(wpos, vp);
    const lpos = wpos.map((v, k) => v - anchor.getComponent(k % 3));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
    geo.setAttribute('pclip', new THREE.BufferAttribute(pcl, 3)); geo.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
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

  // 完成図
  const preview = document.createElement('canvas'); preview.width = W; preview.height = H;
  const pc = preview.getContext('2d');
  for (const l of [bgL, gL, ...painted.filter((l) => l.kind === 'piece').sort((a, b) => (pieces.find((p) => p.name === b.name)?.depth ?? 0) - (pieces.find((p) => p.name === a.name)?.depth ?? 0))]) if (l) pc.drawImage(l.canvas, l.crop.x, l.crop.y);

  const depths = pieces.map((p) => p.depth);
  const mid = depths.reduce((a, b) => a + b, 0) / Math.max(1, depths.length);
  const bounds = { x0: -halfW * 0.9, x1: halfW * 0.9, z0: -far * 0.95, z1: -near * 0.6 };
  const target = new THREE.Vector3(0, eyeH * 0.5, -mid);
  const freePose = { pos: target.clone().add(new THREE.Vector3(mid * 0.75, mid * 0.75, mid * 0.95)), target };
  return {
    kind: 'place', root, cam, pieces, preview, bounds, freePose, aspect: W / H, W, H,
    orbit: { min: 1, max: far * 2.2, maxPolar: Math.PI * 0.47 },
    bg: spec.sceneBg ?? 0x14110f,
    scatter: (ps, seed) => scatterDiorama(ps, bounds, seed),
    lift: Math.max(0.6, mid * 0.12),
  };
}

/** 重なっている2つのピースは、画家の目から遠い方を先に置く（重ならなければ順不同） */
export function computeOrderByMask(pieces, eye) {
  for (const p of pieces) { p.after = []; p.dist = new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).distanceTo(eye); }
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i].mask, b = pieces[j].mask;
    let n = 0;
    for (let k = 0; k < a.length; k++) n += a[k] & b[k];
    if (n < 150) continue;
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
      const c = new THREE.Vector3(b.x0 + (b.x1 - b.x0) * (0.1 + R() * 0.8), p.home.pos.y, b.z0 * (0.15 + R() * 0.75) + b.z1 * 0.1);
      if (c.distanceTo(p.home.pos) < p.snapR * 3 + 0.6) continue;
      if (placed.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < Math.max(0.6, p.width))) continue;
      v = c;
    }
    v ??= p.home.pos.clone().add(new THREE.Vector3(b.x1 * 0.5, 0, 0));
    placed.push(v);
    p.group.position.copy(v);
    const k = (2 + ((R() * 9) | 0)) * (R() < 0.5 ? -1 : 1);
    p.group.rotation.set(0, p.home.rot + (k * Math.PI) / 12, 0);
  }
}
