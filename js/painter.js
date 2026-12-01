// 筆致エンジン：フラットな「下絵（ガイド）」から、ゴッホ風の厚塗りストロークで絵を描き起こす
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const idle = () => new Promise((r) => setTimeout(r, 0));

/* ---------- 3D下絵のレンダリング（画家の視点から） ---------- */

const GUIDE_VS = /* glsl */ `
varying vec3 vN; varying vec2 vUv;
void main(){
  vN = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const GUIDE_FS = /* glsl */ `
uniform vec3 color; uniform sampler2D map; uniform float useMap;
uniform float idMode; uniform vec3 idColor; uniform vec3 lightDir;
varying vec3 vN; varying vec2 vUv;
void main(){
  if (idMode > 0.5) { gl_FragColor = vec4(idColor, 1.0); return; }
  vec3 c = color;
  if (useMap > 0.5) { vec4 t = texture2D(map, vUv); c = mix(c, t.rgb, t.a); }
  float d = max(dot(normalize(vN), normalize(lightDir)), 0.0);
  gl_FragColor = vec4(c * (0.9 + 0.14 * d), 1.0);
}`;

const sharedIdMode = { value: 0 };
const sharedLight = { value: new THREE.Vector3(0.6, 0.7, 0.9) };

/** 下絵用マテリアル。region は筆の流れ方・輪郭線の単位 */
export function guideMat(color, region, map = null) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      map: { value: map },
      useMap: { value: map ? 1 : 0 },
      idMode: sharedIdMode,
      idColor: { value: new THREE.Color(region / 255, 0, 0) },
      lightDir: sharedLight,
    },
    vertexShader: GUIDE_VS,
    fragmentShader: GUIDE_FS,
  });
  m.userData.base = new THREE.Color(color);
  m.userData.region = region;
  return m;
}

export function setGuideLight(v) { sharedLight.value.copy(v); }

/** object を painterCam から描いて、色と領域IDのピクセル配列を返す */
export function renderGuide(renderer, object, cam, W, H) {
  const scene = new THREE.Scene();
  const parent = object.parent;
  scene.add(object);
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 0 });
  const read = () => {
    const buf = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    // 上下反転（GLは下から）
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) out.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    return out;
  };
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt);
  sharedIdMode.value = 0;
  renderer.clear();
  renderer.render(scene, cam);
  const color = read();
  sharedIdMode.value = 1;
  renderer.clear();
  renderer.render(scene, cam);
  const idbuf = read();
  sharedIdMode.value = 0;
  renderer.setRenderTarget(null);
  renderer.setClearColor(prevClear, prevAlpha);
  rt.dispose();
  if (parent) parent.add(object); else scene.remove(object);
  const id = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) id[i] = color[i * 4 + 3] > 0 ? idbuf[i * 4] : 0;
  return { color, id, W, H };
}

/** 2Dキャンバスで描いた下絵（色キャンバス＋IDキャンバス）を同じ形式に */
export function guideFromCanvas(colorCanvas, idCanvas, used = null) {
  const W = colorCanvas.width, H = colorCanvas.height;
  const color = new Uint8Array(colorCanvas.getContext('2d').getImageData(0, 0, W, H).data.buffer);
  const idd = idCanvas.getContext('2d').getImageData(0, 0, W, H).data;
  const id = new Uint8Array(W * H);
  // 縁のアンチエイリアスで生まれる「存在しないID」を、実際に使ったIDへ寄せる
  const snap = new Uint8Array(256);
  const ids = used ? [...used] : null;
  for (let v = 0; v < 256; v++) snap[v] = ids ? ids.reduce((b, u) => (Math.abs(u - v) < Math.abs(b - v) ? u : b), ids[0] ?? v) : v;
  for (let i = 0; i < W * H; i++) id[i] = color[i * 4 + 3] > 8 && idd[i * 4 + 3] > 127 ? snap[idd[i * 4]] : 0;
  return { color, id, W, H };
}

/* ---------- 筆致で描く ---------- */

/**
 * regions: { [id]: { angle(x,y,r) => rad, accents: [[r,g,b]...], accentP, jitter, len } }
 * 戻り値: { canvas, crop: {x,y,w,h} (px) }  crop は絵全体の中での位置
 */
export async function paintLayer(guide, regions, opt = {}) {
  const { color, id, W, H } = guide;
  const R = rng(opt.seed ?? 1);
  const scale = opt.scale ?? 1;
  const pad = opt.pad ?? 24;

  // マスクとバウンディングボックス
  let x0 = W, y0 = H, x1 = -1, y1 = -1, area = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (id[y * W + x]) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (!area) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;

  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d');

  // 平均色で地塗り
  let mr = 0, mg = 0, mb = 0;
  const idx = new Int32Array(area);
  let k = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x;
    if (id[i]) { idx[k++] = i; mr += color[i * 4]; mg += color[i * 4 + 1]; mb += color[i * 4 + 2]; }
  }
  ctx.fillStyle = `rgb(${mr / area | 0},${mg / area | 0},${mb / area | 0})`;
  ctx.fillRect(0, 0, cw, ch);

  // 下塗り：下絵をにじませて広げる
  const gcv = document.createElement('canvas');
  gcv.width = cw; gcv.height = ch;
  const gctx = gcv.getContext('2d');
  const img = gctx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const s = ((y + y0) * W + (x + x0)) * 4, d = (y * cw + x) * 4;
    img.data[d] = color[s]; img.data[d + 1] = color[s + 1]; img.data[d + 2] = color[s + 2];
    img.data[d + 3] = id[(y + y0) * W + (x + x0)] ? 255 : 0;
  }
  gctx.putImageData(img, 0, 0);
  ctx.filter = 'blur(6px)';
  for (const [dx, dy] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) ctx.drawImage(gcv, dx, dy);
  ctx.filter = 'blur(2px)';
  ctx.drawImage(gcv, 0, 0);
  ctx.filter = 'none';

  ctx.lineCap = 'round';
  const passes = opt.passes ?? [
    { len: 34, w: 11, density: 0.95 },
    { len: 22, w: 7, density: 1.1 },
    { len: 12, w: 4, density: 0.5 },
  ];
  const total = passes.reduce((s, p) => s + area * p.density / (p.len * p.w * scale * scale * 0.55), 0);
  let done = 0;

  for (const p of passes) {
    const n = Math.floor(area * p.density / (p.len * p.w * scale * scale * 0.55));
    for (let s = 0; s < n; s++) {
      const i = idx[(R() * area) | 0];
      const px = i % W, py = (i / W) | 0;
      const reg = regions[id[i]] || regions.default || {};
      let r = color[i * 4], g = color[i * 4 + 1], b = color[i * 4 + 2];
      const j = reg.jitter ?? 22;
      const lj = (R() - 0.5) * j;
      r += lj + (R() - 0.5) * j * 0.6; g += lj + (R() - 0.5) * j * 0.6; b += lj + (R() - 0.5) * j * 0.6;
      if (reg.accents && R() < (reg.accentP ?? 0.08)) {
        const a = reg.accents[(R() * reg.accents.length) | 0];
        const t = 0.35 + R() * 0.45;
        r = r * (1 - t) + a[0] * t; g = g * (1 - t) + a[1] * t; b = b * (1 - t) + a[2] * t;
      }
      const ang = (reg.angle ? reg.angle(px, py, R) : 0) + (R() - 0.5) * (reg.spread ?? 0.3);
      const L = p.len * scale * (reg.len ?? 1) * (0.6 + R() * 0.8);
      const wd = p.w * scale * (0.7 + R() * 0.6);
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const cx = px - x0, cy = py - y0;
      const bend = (R() - 0.5) * L * 0.35;
      const ax = cx - dx * L / 2, ay = cy - dy * L / 2, bx = cx + dx * L / 2, by = cy + dy * L / 2;
      const qx = cx - dy * bend, qy = cy + dx * bend;
      ctx.strokeStyle = `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
      ctx.lineWidth = wd;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(qx, qy, bx, by); ctx.stroke();
      // 厚塗り：光の当たる縁（左上）と影の縁（右下）、筆の毛の筋
      if (wd > 3) {
        const sgn = (-dy - dx) > 0 ? 1 : -1; // 法線を左上側へ
        const nx = -dy * sgn, ny = dx * sgn, o = wd * 0.3;
        const line = (k, w2, st) => { ctx.strokeStyle = st; ctx.lineWidth = w2; ctx.beginPath(); ctx.moveTo(ax + nx * k, ay + ny * k); ctx.quadraticCurveTo(qx + nx * k, qy + ny * k, bx + nx * k, by + ny * k); ctx.stroke(); };
        line(-o, wd * 0.22, `rgba(${clamp(r * 0.55)},${clamp(g * 0.55)},${clamp(b * 0.6)},0.32)`);
        line(o, wd * 0.2, `rgba(${clamp(r + 60)},${clamp(g + 58)},${clamp(b + 50)},0.5)`);
        if (wd > 6) line((R() - 0.5) * o, 1, `rgba(${clamp(r * 0.75)},${clamp(g * 0.75)},${clamp(b * 0.8)},0.35)`);
      }
      if (++done % 3000 === 0) { opt.onProgress?.(done / total); await idle(); }
    }
  }

  // 輪郭線（ゴッホの寝室の太い暗色の縁取り）
  if (opt.outline !== false) {
    const ow = (opt.outlineWidth ?? 4.2) * scale;
    const oc = opt.outlineColor ?? [26, 34, 78];
    for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
      const i = y * W + x, v = id[i];
      if (!v) continue;
      const reg = regions[v] || {};
      if (reg.outline === false) continue;
      let gx = 0, gy = 0;
      if (id[i + 1] !== v) gx += 1; if (id[i - 1] !== v) gx -= 1;
      if (id[i + W] !== v) gy += 1; if (id[i - W] !== v) gy -= 1;
      if (!gx && !gy) continue;
      if (R() > 0.22) continue;
      // 少し広い近傍で境界の向きを取り、長めの線でつなぐ
      for (let k = 2; k <= 3; k++) {
        if (id[i + k] !== v) gx += 1; if (id[i - k] !== v) gx -= 1;
        if (id[i + k * W] !== v) gy += 1; if (id[i - k * W] !== v) gy -= 1;
      }
      const tx = -gy, ty = gx, tl = Math.hypot(tx, ty) || 1;
      const L = (10 + R() * 10) * scale;
      const cr = color[i * 4], cg = color[i * 4 + 1], cb = color[i * 4 + 2];
      const t = 0.82;
      ctx.strokeStyle = `rgb(${clamp(cr * (1 - t) + oc[0] * t)},${clamp(cg * (1 - t) + oc[1] * t)},${clamp(cb * (1 - t) + oc[2] * t)})`;
      ctx.lineWidth = ow * (0.7 + R() * 0.6);
      const cx = x - x0, cy = y - y0;
      ctx.beginPath();
      ctx.moveTo(cx - tx / tl * L / 2, cy - ty / tl * L / 2);
      ctx.lineTo(cx + tx / tl * L / 2, cy + ty / tl * L / 2);
      ctx.stroke();
    }
  }

  // 麻布（キャンバス）の織り目
  if (opt.weave !== false) {
    const wv = document.createElement('canvas'); wv.width = 8; wv.height = 8;
    const wx = wv.getContext('2d');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const on = ((x >> 1) + (y >> 1)) % 2;
      wx.fillStyle = on ? 'rgba(255,248,230,0.07)' : 'rgba(20,16,30,0.07)';
      wx.fillRect(x, y, 1, 1);
    }
    ctx.fillStyle = ctx.createPattern(wv, 'repeat');
    ctx.save(); ctx.translate(-x0 % 8, -y0 % 8); ctx.fillRect(0, 0, cw + 8, ch + 8); ctx.restore();
  }

  // 透明部分のある層（星月夜の断片など）はマスクで切り抜く
  if (opt.alpha) {
    const mcv = document.createElement('canvas');
    mcv.width = cw; mcv.height = ch;
    const mctx = mcv.getContext('2d');
    const mimg = mctx.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      mimg.data[(y * cw + x) * 4 + 3] = id[(y + y0) * W + (x + x0)] ? 255 : 0;
    }
    mctx.putImageData(mimg, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.filter = 'blur(1.5px)';
    ctx.drawImage(mcv, 0, 0);
    ctx.drawImage(mcv, 0, 0);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
  }
  opt.onProgress?.(1);
  return { canvas: cv, crop: { x: x0, y: y0, w: cw, h: ch } };
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/* ---------- カメラ投影マテリアル ---------- */

const PROJ_VS = /* glsl */ `
attribute vec3 pclip; attribute float seen;
varying vec3 vP; varying float vSeen; varying vec3 vLocal;
void main(){
  vP = pclip; vSeen = seen; vLocal = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const PROJ_FS = /* glsl */ `
uniform sampler2D map; uniform vec4 crop; uniform vec3 base;
uniform float highlight; uniform float useAlpha; uniform float glow; uniform float ghost; uniform float clampAll;
varying vec3 vP; varying float vSeen; varying vec3 vLocal;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
void main(){
  vec2 ndc = vP.xy / vP.z;
  vec2 uv = ndc * 0.5 + 0.5;
  vec2 luv = (uv - crop.xy) / crop.zw;
  float inside = (vP.z > 0.0 && (clampAll > 0.5 || (luv.x >= 0.0 && luv.y >= 0.0 && luv.x <= 1.0 && luv.y <= 1.0))) ? 1.0 : 0.0;
  vec4 t = texture2D(map, clamp(luv, 0.0, 1.0));
  // 画家に見えていなかった面：その物の色で短い筆跡を描く
  vec3 q = floor(vLocal * vec3(38.0, 9.0, 38.0));
  float n = hash(q) * 0.6 + hash(floor(vLocal * 90.0)) * 0.4;
  vec3 fb = base * (0.78 + 0.34 * n);
  float k = inside * smoothstep(0.05, 0.25, vSeen);
  if (useAlpha > 0.5 && t.a < 0.5) discard;
  vec3 col = mix(fb, t.rgb, k);
  col = mix(col, vec3(1.0, 0.92, 0.55), highlight * 0.28);
  col += glow * vec3(0.25, 0.2, 0.08);
  gl_FragColor = vec4(col, 1.0 - ghost);
}`;

/**
 * mesh のジオメトリに「画家のカメラから見た投影座標」を焼き込む。
 * 物体が動いても絵は物体に貼り付いたまま＝元の場所・元の視点でだけ絵が揃う。
 */
export function bakeProjection(mesh, painterCam, layerTex, crop, W, H, opt = {}) {
  mesh.updateWorldMatrix(true, false);
  let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const pos = g.attributes.position;
  const n = pos.count;
  const pclip = new Float32Array(n * 3);
  const seen = new Float32Array(n);
  const vp = new THREE.Matrix4().multiplyMatrices(painterCam.projectionMatrix, painterCam.matrixWorldInverse);
  const eye = painterCam.getWorldPosition(new THREE.Vector3());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const nrm = new THREE.Vector3(), cen = new THREE.Vector3(), v4 = new THREE.Vector4();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);
    nrm.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    cen.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const s = opt.seenAll ? 1 : Math.max(0, nrm.dot(eye.clone().sub(cen).normalize()));
    [a, b, c].forEach((p, j) => {
      v4.set(p.x, p.y, p.z, 1).applyMatrix4(vp);
      pclip[(i + j) * 3] = v4.x; pclip[(i + j) * 3 + 1] = v4.y; pclip[(i + j) * 3 + 2] = v4.w;
      seen[i + j] = s;
    });
  }
  g.setAttribute('pclip', new THREE.BufferAttribute(pclip, 3));
  g.setAttribute('seen', new THREE.BufferAttribute(seen, 1));
  const base = mesh.material.userData?.base ?? new THREE.Color(0x888888);
  const mat = makeProjMaterial(layerTex, crop, W, H, base, opt);
  mesh.geometry = g;
  mesh.material = mat;
  return mat;
}

export function makeProjMaterial(tex, crop, W, H, base, opt = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: tex },
      crop: { value: new THREE.Vector4(crop.x / W, 1 - (crop.y + crop.h) / H, crop.w / W, crop.h / H) },
      base: { value: base.clone() },
      highlight: opt.highlight ?? { value: 0 },
      glow: opt.glow ?? { value: 0 },
      ghost: { value: 0 },
      useAlpha: { value: opt.alpha ? 1 : 0 },
      clampAll: { value: opt.clampAll ? 1 : 0 },
    },
    vertexShader: PROJ_VS,
    fragmentShader: PROJ_FS,
    side: opt.side ?? THREE.FrontSide,
  });
}

export function canvasTexture(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
