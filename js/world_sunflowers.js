// 《ひまわり》（1889年、ファン・ゴッホ美術館）を現実の静物として3Dで作る
// 動かない：黄色い壁・黄土色のテーブル（奥に赤い線）/ 動かせる（ピース）：花瓶と、4つのひまわりの束
// 花は4種類：咲いた花・花びらの落ちた種だけの花・しおれた花・後ろ向きの花
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './painter.js';
import { cnv, tex, M, box, makePieces, finishWorld, scatterFloor, noiseCanvas, colorize, normalMap, plasterMaterial, woodMaterial } from './world_common.js';

const TABLE_Y = 0.78;                 // テーブルの天板の高さ
const VASE = new THREE.Vector3(0, TABLE_Y, -0.08);
const MOUTH = 0.32;                   // 花瓶の口の高さ（天板から）

/* ---------- 質感 ---------- */
/** 種の渦（ヒマワリの葉序：黄金角でならぶ粒）。center は中心の色（緑の花もある） */
function seedTex(base, dots, center, seed) {
  const [c, x] = cnv(256, 256); const R = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  const N = 900, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(i / N) * 126, a = i * ga;
    x.fillStyle = dots[(R() * dots.length) | 0];
    x.beginPath(); x.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.2 + R() * 2.4, 0, 7); x.fill();
  }
  if (center) { const g = x.createRadialGradient(128, 128, 0, 128, 128, 60); g.addColorStop(0, center); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/** 花びら：根元が濃く先が明るいグラデーションと、細い縦の葉脈 */
function petalTex(cols, seed) {
  const [c, x] = cnv(64, 256); const R = rng(seed);
  const g = x.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, cols[0]); g.addColorStop(0.35, cols[1]); g.addColorStop(1, cols[2]);
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  // 葉脈（細く、ほぼ平行）
  for (let k = 0; k < 11; k++) { const px = 6 + k * 5.2 + (R() - 0.5) * 2; x.strokeStyle = 'rgba(150,90,10,0.22)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(32 + (px - 32) * 0.3, 256); x.quadraticCurveTo(px, 140, px + (R() - 0.5) * 3, 10); x.stroke(); }
  // ふちを少し濃く、所々に傷み
  const e = x.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, 'rgba(120,70,0,0.25)'); e.addColorStop(0.2, 'rgba(0,0,0,0)'); e.addColorStop(0.8, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(120,70,0,0.25)');
  x.fillStyle = e; x.fillRect(0, 0, 64, 256);
  for (let k = 0; k < 6; k++) { x.fillStyle = 'rgba(140,80,20,0.18)'; x.beginPath(); x.ellipse(R() * 64, R() * 160, 2 + R() * 4, 4 + R() * 8, 0, 0, 7); x.fill(); }
  return tex(c);
}
function leafTex() {
  const [c, x] = cnv(128, 256);
  const g = x.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, '#4e7a26'); g.addColorStop(1, '#6e9a36');
  x.fillStyle = g; x.fillRect(0, 0, 128, 256);
  const n = colorize(noiseCanvas(128, 145, [[8, 0.5], [32, 0.3], [64, 0.2]]), [[0, '#3e6a1e'], [0.5, '#5e8a2e'], [1, '#7aa83e']]);
  x.globalAlpha = 0.45; x.drawImage(n, 0, 0, 128, 256); x.globalAlpha = 1;
  x.strokeStyle = 'rgba(210,220,150,0.8)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(64, 256); x.lineTo(64, 0); x.stroke();
  x.lineWidth = 1.2; x.strokeStyle = 'rgba(200,215,140,0.6)';
  for (let k = 0; k < 8; k++) { const y = 240 - k * 28; x.beginPath(); x.moveTo(64, y); x.quadraticCurveTo(40, y - 20, 14, y - 50); x.moveTo(64, y); x.quadraticCurveTo(88, y - 20, 114, y - 50); x.stroke(); }
  return tex(c);
}
function glaze(stops, seed) { // 釉薬のムラ（なめらか）
  return tex(colorize(noiseCanvas(256, seed, [[3, 0.5], [6, 0.3], [12, 0.2]]), stops));
}

function materials() {
  const std = (o) => M({ roughness: 0.65, ...o });
  const seedC = (base, dots, center, sd) => { const t = seedTex(base, dots, center, sd); return t; };
  const discMat = (t) => std({ map: t, normalMap: normalMap(t.image, 3), roughness: 0.95 });
  return {
    // 黄色い漆喰の壁と、使い込まれた黄土色の木のテーブル
    wall: plasterMaterial([[0, '#cfb04a'], [0.4, '#e4ca5a'], [0.62, '#eed86c'], [0.85, '#f4e482'], [1, '#faeea4']], 131, 3, 3),
    table: woodMaterial('#e2c060', '#b89038', 132, 2, 1, 4),
    floor: woodMaterial('#7a5430', '#4a3018', 133, 3, 4, 8, { roughness: 0.7, clearcoat: 0 }),
    redLine: std({ color: 0x9a3a24, roughness: 0.6 }),
    // 釉薬のかかった陶器の花瓶
    vaseTop: new THREE.MeshPhysicalMaterial({ map: glaze([[0, '#d49e2e'], [0.5, '#e2b23e'], [1, '#ecc256']], 134), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }),
    vaseLow: new THREE.MeshPhysicalMaterial({ map: glaze([[0, '#ddd0b0'], [0.5, '#e8dcbe'], [1, '#f2e8d0']], 135), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2 }),
    blue: std({ color: 0x4a6ab0, roughness: 0.3 }),
    petal: [
      std({ map: petalTex(['#c8860e', '#f0b822', '#f8d65a'], 135), side: THREE.DoubleSide, roughness: 0.55 }),
      std({ map: petalTex(['#b87a0c', '#e8aa20', '#f4c840'], 136), side: THREE.DoubleSide, roughness: 0.55 }),
      std({ map: petalTex(['#a86a10', '#d89a24', '#e8b844'], 137), side: THREE.DoubleSide, roughness: 0.6 }),
    ],
    petalDry: std({ map: petalTex(['#7a4a12', '#b07a28', '#c89a48'], 138), side: THREE.DoubleSide, roughness: 0.85 }),
    discDark: discMat(seedC('#4a2a10', ['#22140a', '#6a3e16', '#2e1c0c'], null, 141)),
    discOrange: discMat(seedC('#9a5a1a', ['#6a3a10', '#b8742a', '#4a2a0c'], '#c87a2a', 142)),
    discGreen: discMat(seedC('#8a5a1c', ['#5a3a12', '#a8742a', '#3a2610'], '#8aa840', 143)),
    fuzz: [0x7a4a18, 0x9a6224, 0x5a3612, 0x8a5a20].map((c) => std({ color: c, roughness: 1 })),
    bract: std({ color: 0x4e7a2c, roughness: 0.7, side: THREE.DoubleSide }),
    stem: std({ map: glaze([[0, '#4a7426'], [0.5, '#5e8a30'], [1, '#76a03c']], 146), roughness: 0.7 }),
    leaf: std({ map: leafTex(), side: THREE.DoubleSide, roughness: 0.6 }),
  };
}

/* ---------- 形の部品 ---------- */
/** 花びら：根元が原点で +y にのびる。幅が先へ細り、先が後ろへ反る */
function petalGeo(len, w, curl, twist = 0) {
  const g = new THREE.PlaneGeometry(w, len, 2, 8); g.translate(0, len / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len;
    const taper = t < 0.15 ? 0.55 + t * 3 : 1 - Math.pow((t - 0.15) / 0.85, 1.6) * 0.92;
    let x = p.getX(i) * taper;
    const z = -curl * t * t * len + Math.abs(x) * 0.3; // 縦に反り、横は少し丸まる
    x += twist * t * t * len;
    p.setXYZ(i, x, p.getY(i), z);
  }
  g.computeVertexNormals();
  return g;
}
/** 葉：ハート形に近い楕円、ふちに細かいぎざぎざ、縦に反る */
function leafGeo(len, w, curl) {
  const s = new THREE.Shape(); const N = 24;
  const pt = (t, side) => { const y = t * len; const ww = Math.sin(Math.PI * Math.pow(t, 0.8)) * w * 0.5 * (1 + 0.06 * Math.sin(t * 60)); return [side * ww, y]; };
  s.moveTo(0, 0);
  for (let k = 1; k <= N; k++) s.lineTo(...pt(k / N, 1));
  for (let k = N - 1; k >= 1; k--) s.lineTo(...pt(k / N, -1));
  s.closePath();
  const g = new THREE.ShapeGeometry(s, 4);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), t = y / len;
    uv.setXY(i, x / w + 0.5, t);
    p.setZ(i, -curl * t * t * len + x * x * 2.5);
  }
  g.computeVertexNormals();
  return g;
}

/** 同じ材質の形をひとつにまとめる（描画を軽くする） */
function merged(parts) {
  const byMat = new Map();
  for (const [geo, mat, matrix] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv2'); g.applyMatrix4(matrix);
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(g);
  }
  const out = new THREE.Group();
  for (const [mat, gs] of byMat) { const m = new THREE.Mesh(mergeGeometries(gs), mat); m.castShadow = true; m.receiveShadow = true; out.add(m); }
  return out;
}
const mtx = (pos, quat, scl = 1) => new THREE.Matrix4().compose(pos, quat, typeof scl === 'number' ? new THREE.Vector3(scl, scl, scl) : scl);
const qEuler = (x, y, z, order = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));

/**
 * 花の頭（顔は +z を向く）。kind:
 *   'open' 咲いた花 / 'seed' 花びらの落ちた種だけの花 / 'wilt' しおれた花 / 'back' 後ろ向き（がくが見える）
 */
function flowerHead(m, r, kind, R, disc = 'orange') {
  const parts = [];
  const discMat = disc === 'dark' ? m.discDark : disc === 'green' ? m.discGreen : m.discOrange;
  const discGeo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  discGeo.rotateX(Math.PI / 2); // 半球の丸みを +z へ
  const uv = discGeo.attributes.uv, pos = discGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.5 + 0.5, pos.getY(i) * 0.5 + 0.5);
  const fuzzGeo = new THREE.ConeGeometry(1, 1, 5); fuzzGeo.translate(0, 0.5, 0);

  if (kind === 'seed') {
    // 花びらの落ちた花托：毛羽立った茶色のドーム、中心は緑
    parts.push([discGeo, m.discGreen, mtx(new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(r * 0.95, r * 0.95, r * 0.55))]);
    for (let i = 0; i < 520; i++) {
      const u = Math.sqrt(R()) * 0.97, a = R() * 6.28;
      if (u < 0.32) continue; // 中心の緑は残す
      const n = new THREE.Vector3(Math.cos(a) * u, Math.sin(a) * u, Math.sqrt(1 - u * u) * 0.6).normalize();
      const p = new THREE.Vector3(Math.cos(a) * u * r * 0.95, Math.sin(a) * u * r * 0.95, Math.sqrt(1 - u * u) * r * 0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.add(new THREE.Vector3((R() - 0.5) * 0.3, (R() - 0.5) * 0.3, 0)).normalize());
      parts.push([fuzzGeo, m.fuzz[(R() * 4) | 0], mtx(p, q, new THREE.Vector3(r * 0.035, r * (0.07 + R() * 0.09), r * 0.035))]);
    }
    // ふちに縮れた短い花びらの名残り
    for (let k = 0; k < 10; k++) {
      const a = R() * 6.28, len = r * (0.35 + R() * 0.3);
      const q = qEuler(0, 0, a - Math.PI / 2).multiply(qEuler(-0.9 - R() * 0.6, 0, 0));
      parts.push([petalGeo(len, len * 0.3, 0.6), m.petalDry, mtx(new THREE.Vector3(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, 0), q)]);
    }
  } else if (kind === 'back') {
    // 後ろ向き：緑のがく（総苞片）がとがって並ぶ
    parts.push([discGeo, m.bract, mtx(new THREE.Vector3(), qEuler(Math.PI, 0, 0), new THREE.Vector3(r * 0.7, r * 0.7, r * 0.35))]);
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * 6.28 + R() * 0.2, len = r * (0.5 + R() * 0.4);
      const q = qEuler(0, 0, a - Math.PI / 2).multiply(qEuler(0.5 + R() * 0.5, 0, 0));
      parts.push([petalGeo(len, len * 0.28, -0.5), m.bract, mtx(new THREE.Vector3(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, -r * 0.2), q)]);
    }
    for (let k = 0; k < 14; k++) {
      const a = R() * 6.28, len = r * (0.8 + R() * 0.5);
      const q = qEuler(0, 0, a - Math.PI / 2).multiply(qEuler(0.2 + R() * 0.4, 0, 0));
      parts.push([petalGeo(len, len * 0.22, -0.8, (R() - 0.5) * 0.4), m.petal[(R() * 3) | 0], mtx(new THREE.Vector3(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, 0.01), q)]);
    }
  } else {
    // 咲いた花・しおれた花：中心の種の円盤と、そのまわりの小花、2〜3重の花びら
    const wilt = kind === 'wilt';
    const dr = r * (wilt ? 0.42 : 0.38);
    parts.push([discGeo, discMat, mtx(new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(dr, dr, dr * 0.35))]);
    for (let k = 0; k < 46; k++) {
      const a = (k / 46) * 6.28, n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.8).normalize();
      parts.push([fuzzGeo, m.fuzz[k % 4], mtx(new THREE.Vector3(Math.cos(a) * dr, Math.sin(a) * dr, dr * 0.05), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(r * 0.02, r * 0.06, r * 0.02))]);
    }
    const rings = wilt ? [[9, 0.7, 1.2]] : [[16, 1.0, 0.25], [14, 0.85, 0.05], [10, 0.7, -0.15]];
    rings.forEach(([n, lenK, droop], ri) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.28 + ri * 0.2 + (R() - 0.5) * 0.25;
        const len = r * lenK * (0.75 + R() * 0.45);
        // しおれた花は花びらが下（-y）へ垂れる
        const hang = wilt ? Math.max(0, -Math.sin(a)) * 0.9 + 0.6 : 0;
        const q = qEuler(0, 0, a - Math.PI / 2).multiply(qEuler(-(droop + hang + (R() - 0.5) * 0.35), 0, 0));
        const g = petalGeo(len, len * (wilt ? 0.22 : 0.3), wilt ? 0.9 : 0.35 + R() * 0.3, (R() - 0.5) * 0.3);
        parts.push([g, wilt ? (R() < 0.6 ? m.petalDry : m.petal[2]) : m.petal[(R() * 3) | 0], mtx(new THREE.Vector3(Math.cos(a) * dr * 0.92, Math.sin(a) * dr * 0.92, -ri * 0.004), q)]);
      }
    });
    // 裏のがく
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.28; parts.push([petalGeo(r * 0.3, r * 0.1, -0.3), m.bract, mtx(new THREE.Vector3(Math.cos(a) * dr * 0.8, Math.sin(a) * dr * 0.8, -r * 0.08), qEuler(0, 0, a - Math.PI / 2).multiply(qEuler(0.9, 0, 0)))]); }
  }
  return merged(parts);
}

/**
 * 束：heads = [{ at:[x,y,z], r, kind, disc, yaw, pitch }]（花瓶の口が原点）
 * leaves = [{ t, side, len, rot }]
 */
function bunch(m, heads, leaves, seed) {
  const g = new THREE.Group(); const R = rng(seed);
  const stems = [];
  heads.forEach((h, i) => {
    const end = new THREE.Vector3(...h.at);
    const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(-(h.pitch ?? 0), h.yaw ?? 0, 0));
    // 茎：花瓶の中から立ち上がり、頭の真後ろ（顔の反対側）へつながる
    const neck = end.clone().addScaledVector(new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(-(h.pitch ?? 0), h.yaw ?? 0, 0)), h.r * 0.25);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3((R() - 0.5) * 0.04, -0.2, (R() - 0.5) * 0.04),
      new THREE.Vector3(end.x * 0.2, Math.max(0.05, end.y * 0.35), end.z * 0.2),
      new THREE.Vector3(end.x * 0.7, end.y * 0.75 + 0.06 - Math.max(0, -end.y) * 0.5, end.z * 0.6),
      neck.clone().addScaledVector(up, -h.r * 0.6),
      neck,
    ]);
    stems.push(curve);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.007 + h.r * 0.05, 7), m.stem); stem.castShadow = true; g.add(stem);
    const head = flowerHead(m, h.r, h.kind, R, h.disc);
    head.position.copy(end); head.rotation.set(-(h.pitch ?? 0), h.yaw ?? 0, h.roll ?? 0, 'YXZ'); g.add(head);
  });
  for (const L of leaves) {
    const c = stems[L.stem ?? 0], p = c.getPoint(L.t), tan = c.getTangent(L.t);
    const leaf = new THREE.Mesh(leafGeo(L.len, L.len * 0.55, L.curl ?? 0.6), m.leaf);
    leaf.position.copy(p);
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(L.side * 0.8, 0.35, 0.2).add(tan.multiplyScalar(0.2)).normalize());
    leaf.rotateY(L.rot ?? 0);
    leaf.castShadow = true; g.add(leaf);
  }
  return g;
}

function makeVase(m) {
  const g = new THREE.Group();
  // 下はクリーム色の丸い胴、上は黄色の肩。境目に青い線
  const low = [[0, 0], [0.08, 0], [0.12, 0.03], [0.145, 0.09], [0.15, 0.15], [0.145, 0.19]];
  const top = [[0.145, 0.19], [0.15, 0.23], [0.145, 0.28], [0.12, 0.31], [0.1, 0.32], [0.09, 0.315]];
  const lathe = (pts, mat) => { const x = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40), mat); x.castShadow = true; x.receiveShadow = true; return x; };
  g.add(lathe(low, m.vaseLow), lathe(top, m.vaseTop));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.1455, 0.004, 6, 48), m.blue); band.rotation.x = Math.PI / 2; band.position.y = 0.19; g.add(band);
  // 署名「Vincent」（胴の上の方、青で）
  const [c, x] = cnv(512, 96); x.clearRect(0, 0, 512, 96);
  x.font = 'italic 64px Georgia, serif'; x.fillStyle = '#4a6ab8'; x.fillText('Vincent', 120, 70);
  const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.1505, 0.1505, 0.05, 40, 1, true, -1.1, 2.2), new THREE.MeshStandardMaterial({ map: tex(c), transparent: true, roughness: 0.4 }));
  sign.position.y = 0.16; g.add(sign);
  return g;
}

function makeRoom(m) {
  // 黄色い壁の部屋。絵に見えるのは壁際の台の一角だけだが、少し引いても見渡せるよう、部屋全体を作る
  const W = 7.2, D0 = -0.55, D1 = 6.5, H = 3.4, D = D1 - D0, CZ = (D0 + D1) / 2;
  const g = new THREE.Group();
  const plane = (w, h, mat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); p.receiveShadow = true; return p; };
  const back = plane(W, H, m.wall); back.position.set(0, H / 2, D0); g.add(back);
  for (const s of [-1, 1]) { const w = plane(D, H, m.wall); w.position.set(s * W / 2, H / 2, CZ); w.rotation.y = -s * Math.PI / 2; g.add(w); }
  const front = plane(W, H, m.wall); front.position.set(0, H / 2, D1); front.rotation.y = Math.PI; g.add(front);
  const fl = plane(W, D, m.floor); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, CZ); g.add(fl);
  const ceil = plane(W, D, m.wall); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, CZ); g.add(ceil);
  // 壁際の台（天板・前板・側板で囲んだ低い戸棚）
  g.add(box(2.8, 0.05, 0.95, m.table, 0, TABLE_Y - 0.025, -0.08));   // 天板
  g.add(box(2.8, TABLE_Y - 0.05, 0.03, m.table, 0, (TABLE_Y - 0.05) / 2, 0.38)); // 前板
  for (const s of [-1, 1]) g.add(box(0.03, TABLE_Y - 0.05, 0.93, m.table, s * 1.385, (TABLE_Y - 0.05) / 2, -0.08)); // 側板
  g.add(box(2.8, 0.006, 0.01, m.redLine, 0, TABLE_Y + 0.003, -0.545)); // 壁と天板の境の赤い線
  // 幅木（壁の足もと）
  for (const x of [-(W / 2 + 1.4) / 2, (W / 2 + 1.4) / 2]) g.add(box(W / 2 - 1.4, 0.12, 0.02, m.table, x, 0.06, D0 + 0.01));
  for (const s of [-1, 1]) g.add(box(0.02, 0.12, D, m.table, s * (W / 2 - 0.01), 0.06, CZ));
  g.add(box(W, 0.12, 0.02, m.table, 0, 0.06, D1 - 0.01));
  // 右の壁の木の扉
  const dz = 3.6;
  g.add(box(0.06, 2.1, 0.06, m.table, W / 2 - 0.03, 1.05, dz - 0.5));
  g.add(box(0.06, 2.1, 0.06, m.table, W / 2 - 0.03, 1.05, dz + 0.5));
  g.add(box(0.06, 0.08, 1.06, m.table, W / 2 - 0.03, 2.12, dz));
  g.add(box(0.04, 2.06, 0.94, m.table, W / 2 - 0.02, 1.03, dz));
  for (const y of [0.55, 1.45]) g.add(box(0.06, 0.62, 0.7, m.table, W / 2 - 0.04, y, dz));
  g.add(box(0.06, 0.04, 0.04, m.redLine, W / 2 - 0.08, 1.0, dz - 0.36)); // 取っ手
  return g;
}

export async function buildWorldSunflowers(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const root = new THREE.Group();
  root.add(makeRoom(m));
  root.add(new THREE.HemisphereLight(0xfff4dc, 0x8a6a34, 0.9));
  const key = new THREE.DirectionalLight(0xffeccc, 2.4); key.position.set(-1.0, 2.4, 2.2); key.target.position.copy(VASE);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.4, bottom: -0.6, near: 0.5, far: 6 });
  const fill = new THREE.DirectionalLight(0xffe8b0, 0.5); fill.position.set(1.5, 1.2, 1.5);
  root.add(key, key.target, fill);

  const mouth = VASE.clone().add(new THREE.Vector3(0, MOUTH, 0));
  const B = (name, heads, leaves, seed) => ({ name, make: () => bunch(m, heads, leaves, seed), type: 'air', pos: mouth.toArray(), rot: 0, r: 0.1, snapR: 0.16,
    // 重力：花瓶がないと立たない。ばらけると天板に倒れ、摘むと起こして持つ
    needs: ['花瓶'], lie: Math.PI / 2, lieY: TABLE_Y, holdY: TABLE_Y + 0.25 });
  // 位置は花瓶の口から（1889年版の構図をもとに）
  const bunches = [
    ['上のひまわり', [
      { at: [0.11, 0.66, -0.06], r: 0.115, kind: 'seed', yaw: -0.1, pitch: 0.15 },
      { at: [-0.15, 0.55, -0.08], r: 0.105, kind: 'seed', yaw: 0.2, pitch: 0.2 },
      { at: [0.22, 0.47, -0.02], r: 0.1, kind: 'wilt', yaw: -0.5, pitch: -0.4, disc: 'dark' },
    ], [{ stem: 0, t: 0.55, side: 1, len: 0.12 }], 41],
    ['左のひまわり', [
      { at: [-0.4, 0.4, 0.0], r: 0.1, kind: 'open', yaw: 0.6, pitch: 0.15, disc: 'dark' },
      { at: [-0.21, 0.25, 0.06], r: 0.07, kind: 'open', yaw: 0.3, pitch: -0.1, disc: 'orange' },
      { at: [-0.42, 0.2, 0.02], r: 0.085, kind: 'wilt', yaw: 0.9, pitch: -0.2, disc: 'orange' },
      { at: [-0.34, -0.03, 0.06], r: 0.08, kind: 'back', yaw: 0.6, pitch: -0.3 },
    ], [{ stem: 1, t: 0.5, side: -1, len: 0.14 }, { stem: 3, t: 0.6, side: -1, len: 0.12, rot: 0.6 }], 42],
    ['右のひまわり', [
      { at: [0.44, 0.4, -0.04], r: 0.1, kind: 'seed', yaw: -0.5, pitch: 0.1 },
      { at: [0.28, 0.22, 0.04], r: 0.09, kind: 'back', yaw: -2.2, pitch: 0.2 },
      { at: [0.3, 0.0, 0.08], r: 0.095, kind: 'wilt', yaw: -0.6, pitch: -0.6, disc: 'orange' },
    ], [{ stem: 2, t: 0.6, side: 1, len: 0.15, rot: -0.4 }, { stem: 0, t: 0.45, side: 1, len: 0.1 }], 43],
    ['中央のひまわり', [
      { at: [-0.02, 0.1, 0.12], r: 0.13, kind: 'seed', yaw: 0, pitch: -0.05 },
      { at: [0.12, 0.15, 0.08], r: 0.11, kind: 'seed', yaw: -0.2, pitch: 0 },
      { at: [-0.02, 0.41, 0.02], r: 0.1, kind: 'seed', yaw: 0.05, pitch: 0.1 },
      { at: [0.04, 0.33, 0.06], r: 0.09, kind: 'open', yaw: -0.05, pitch: 0, disc: 'orange' },
    ], [{ stem: 2, t: 0.3, side: -1, len: 0.11 }], 44],
  ];
  // 1本ずつのひまわりをピースに（葉はその茎のものだけ）
  const defs = [{ name: '花瓶', make: () => makeVase(m), type: 'floor', pos: VASE.toArray(), rot: 0, r: 0.15, snapR: 0.14 }];
  let n = 0;
  for (const [, heads, leaves, seed] of bunches) heads.forEach((h, k) => {
    n++;
    defs.push(B(`ひまわり（${n}）`, [h], leaves.filter((L) => (L.stem ?? 0) === k).map((L) => ({ ...L, stem: 0 })), seed * 10 + k));
  });
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：テーブルの手前、花束の中ほどの高さから（縦長の画面）
  const cam = new THREE.PerspectiveCamera(36, 73 / 95, 0.05, 30);
  cam.position.set(0, 1.28, 2.15); cam.lookAt(0, 1.27, -0.1); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x2a200e);

  return {
    kind: 'place', free: true, realistic: true, root, cam, pieces, preview,
    bounds: { x0: -1.25, x1: 1.25, z0: -0.5, z1: 0.32 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: -0.8, x1: 0.8, z0: -0.1, zMax: 0.3, gap: 0.28, minHome: 0.3, avoidX: 0.26, lieZ: [-0.42, -0.3] }),
    aspect: 73 / 95, bg: 0x2a200e, lift: 0.25, pivotDist: 1.5,
    camBox: { x0: -3.2, x1: 3.2, y0: 0.9, y1: 3.0, z0: 0.45, z1: 6.1 }, camBoxWide: true, freeMaxDist: 5.5, // 部屋の中なら少し引いて見渡せる
    freeTarget: new THREE.Vector3(0, TABLE_Y + 0.2, -0.05), playOffset: new THREE.Vector3(0.15, 0.75, 1.75),
  };
}
