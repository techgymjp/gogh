// 《夜のカフェ》（1888年、イェール大学美術館）を現実に再現した店として3Dで作る
// 動かない：赤い壁・緑の天井・黄色い床・腰板・奥の部屋への戸口
// 動かせる（ピース）：ビリヤード台、カウンター、主人、手前の2つのランプ、3つの卓
import * as THREE from 'three';
import { cnv, tex, brushed, planks, M, box, cyl, soft, makePieces, finishWorld, scatterFloor } from './world_common.js';

export const ROOM = { x0: -3.0, x1: 3.0, z0: -5.0, z1: 1.6, h: 3.6 };

function materials() {
  const wall = tex(brushed(512, 512, '#b2302a', ['#c83a2e', '#8e1e1a', '#d24a36', '#a42820'], Math.PI / 2, 2600, 30, 9, 21), 3, 1.4);
  const ceil = tex(brushed(512, 512, '#2f7a42', ['#3c8a4c', '#1f5a30', '#5aa060'], 0.1, 2200, 34, 9, 22), 3, 3);
  const floor = tex(planks(512, 512, ['#e0b050', '#d8a648', '#e8bc5c', '#cc9a40', '#ecc468'], '#9a6a2a', 10, ['#f0d080', '#b88a3a', '#c8a050'], 23), 3, 3);
  const wains = tex(brushed(512, 128, '#d8a850', ['#e8bc60', '#c0903a', '#a8b050'], 0, 900, 30, 7, 24), 3, 1);
  const felt = tex(brushed(256, 256, '#3c7a3c', ['#4a8a44', '#2a5a2a', '#6a9a48'], 0.3, 1100, 24, 7, 25));
  const counter = tex(brushed(256, 128, '#cfe4cc', ['#e8f0e0', '#a8c8a8', '#f0f4e8'], Math.PI / 2, 600, 20, 6, 26));
  const coat = tex(brushed(128, 128, '#f2eee2', ['#ffffff', '#d8d8c8', '#e8e4d0'], Math.PI / 2, 400, 18, 5, 27));
  return {
    wall: M({ map: wall }), ceil: M({ map: ceil }), floor: M({ map: floor, roughness: 0.6 }), wains: M({ map: wains }),
    felt: M({ map: felt, roughness: 1 }), wood: M({ color: 0x3a2a1a, roughness: 0.5 }), counter: M({ map: counter, roughness: 0.6 }),
    coat: M({ map: coat }), skin: M({ color: 0xd8a080 }), dark: M({ color: 0x2a2a3a }), blue: M({ color: 0x3a4a7a }), brown: M({ color: 0x6a4a3a }),
    tableTop: M({ color: 0xe8e4c8, roughness: 0.5 }), iron: M({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.4 }),
    glass: M({ color: 0xd8e8d0, roughness: 0.1, transparent: true, opacity: 0.7 }), bottle: M({ color: 0x3a6a3a, roughness: 0.2 }),
    brass: M({ color: 0xb08a3a, roughness: 0.35, metalness: 0.6 }),
    globe: M({ color: 0xfff2a0, emissive: 0xffe070, emissiveIntensity: 2.2, roughness: 0.3 }),
    clock: M({ color: 0xf0e8c8, emissive: 0x3a3420, emissiveIntensity: 0.4 }),
    flowers: M({ color: 0xf0c8c8 }), chair: M({ color: 0xa8763a, roughness: 0.6 }), backroom: M({ color: 0xe8c860, emissive: 0x806020, emissiveIntensity: 0.6 }),
  };
}

/** ランプの光の輪（絵のようにぼわっと広がる） */
function haloSprite() {
  const [c, x] = cnv(256, 256);
  const g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,246,180,0.95)'); g.addColorStop(0.25, 'rgba(240,220,120,0.55)'); g.addColorStop(0.55, 'rgba(170,200,90,0.25)'); g.addColorStop(1, 'rgba(200,120,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(255,230,120,0.35)'; x.lineWidth = 3;
  for (let k = 0; k < 90; k++) { const a = Math.random() * 6.28, r0 = 40 + Math.random() * 30, r1 = r0 + 20 + Math.random() * 50; x.beginPath(); x.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); x.lineTo(128 + Math.cos(a + 0.2) * r1, 128 + Math.sin(a + 0.2) * r1); x.stroke(); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}

function makeLamp(m, halo, withLight) {
  const g = new THREE.Group();
  g.add(cyl(0.008, 0.008, 0.6, m.iron, 0, 0.3, 0, 6)); // 吊り鎖
  g.add(cyl(0.12, 0.05, 0.12, m.brass, 0, -0.02, 0, 16));
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), m.globe); globe.position.y = -0.16; g.add(globe);
  g.add(cyl(0.16, 0.16, 0.02, m.brass, 0, -0.08, 0, 20));
  const s = new THREE.Sprite(halo); s.scale.set(1.15, 1.15, 1); s.position.y = -0.16; g.add(s);
  if (withLight) { const l = new THREE.PointLight(0xffd890, 4.5, 0, 2); l.position.y = -0.2; g.add(l); }
  return g;
}

function makeBilliard(m) {
  const g = new THREE.Group(); const L = 2.2, W = 1.15;
  g.add(box(W, 0.08, L, m.felt, 0, 0.82, 0));
  g.add(box(W + 0.14, 0.12, 0.08, m.wood, 0, 0.84, L / 2 + 0.03));
  g.add(box(W + 0.14, 0.12, 0.08, m.wood, 0, 0.84, -L / 2 - 0.03));
  g.add(box(0.08, 0.12, L, m.wood, W / 2 + 0.03, 0.84, 0));
  g.add(box(0.08, 0.12, L, m.wood, -W / 2 - 0.03, 0.84, 0));
  g.add(box(W, 0.16, L, m.wood, 0, 0.7, 0));
  const prof = [[0, 0], [0.07, 0], [0.05, 0.08], [0.08, 0.2], [0.05, 0.35], [0.07, 0.5], [0.06, 0.62], [0, 0.62]].map(([a, b]) => new THREE.Vector2(a, b));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), m.wood); leg.position.set(sx * (W / 2 - 0.08), 0, sz * (L / 2 - 0.12)); leg.castShadow = true; g.add(leg);
  }
  const ball = (col, x, z) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), M({ color: col, roughness: 0.2 })); b.position.set(x, 0.89, z); b.castShadow = true; g.add(b); };
  ball(0xf8f8f0, 0.2, 0.55); ball(0xd83a2a, -0.15, 0.3); ball(0xf0e060, 0.05, -0.4);
  const cue = cyl(0.012, 0.018, 1.4, m.brown, 0.3, 0.95, 0.2, 8); cue.rotation.z = Math.PI / 2 - 0.05; cue.rotation.y = 0.4; g.add(cue);
  return g;
}

function makeCounter(m) {
  const g = new THREE.Group();
  g.add(box(1.4, 1.0, 0.6, m.counter, 0, 0.5, 0));
  g.add(box(1.5, 0.05, 0.66, m.wood, 0, 1.02, 0));
  for (let k = 0; k < 9; k++) g.add(cyl(0.03, 0.035, 0.28, m.bottle, -0.6 + k * 0.15, 1.19, -0.12 + (k % 2) * 0.1, 10));
  g.add(cyl(0.06, 0.05, 0.18, m.glass, 0.1, 1.13, 0.15, 12));
  for (let k = 0; k < 9; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), m.flowers); f.position.set(0.1 + Math.cos(k) * 0.12, 1.33 + Math.sin(k * 2) * 0.05, 0.15 + Math.sin(k) * 0.1); f.castShadow = true; g.add(f); }
  return g;
}

/** 人：立っている／座っている */
function makePerson(m, body, { seated = false, cap = null, slump = false } = {}) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.2, 0], [0.22, 0.4], [0.2, 0.75], [0.15, 0.85], [0, 0.88]].map(([a, b]) => new THREE.Vector2(a, b));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), body); torso.castShadow = true;
  if (seated) {
    torso.scale.set(1, 0.75, 1); torso.position.y = 0.48;
    if (slump) { torso.rotation.x = 0.6; torso.position.z = 0.15; }
    g.add(torso);
    for (const sx of [-1, 1]) { const th = box(0.11, 0.11, 0.42, m.dark, sx * 0.1, 0.5, 0.2); g.add(th); g.add(box(0.1, 0.45, 0.1, m.dark, sx * 0.1, 0.24, 0.4)); }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m.skin); head.position.set(0, slump ? 1.02 : 1.22, slump ? 0.4 : 0); head.castShadow = true; g.add(head);
    if (cap) { const c = cyl(0.12, 0.13, 0.08, cap, 0, (slump ? 1.02 : 1.22) + 0.09, slump ? 0.4 : 0, 14); g.add(c); }
  } else {
    torso.position.y = 0.75; g.add(torso);
    for (const sx of [-1, 1]) g.add(box(0.12, 0.76, 0.14, m.dark, sx * 0.1, 0.38, 0));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), m.skin); head.position.y = 1.76; head.castShadow = true; g.add(head);
    if (cap) g.add(cyl(0.13, 0.14, 0.1, cap, 0, 1.87, 0, 14));
    for (const sx of [-1, 1]) { const arm = box(0.09, 0.55, 0.1, body, sx * 0.24, 1.3, 0.02); arm.rotation.z = sx * 0.12; g.add(arm); }
  }
  return g;
}

function makeChair(m) {
  const g = new THREE.Group();
  g.add(box(0.42, 0.04, 0.4, m.chair, 0, 0.46, 0));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(cyl(0.02, 0.02, 0.46, m.chair, sx * 0.18, 0.23, sz * 0.17, 8));
  for (const sx of [-1, 1]) g.add(cyl(0.02, 0.02, 0.5, m.chair, sx * 0.18, 0.72, -0.17, 8));
  g.add(box(0.4, 0.05, 0.03, m.chair, 0, 0.9, -0.17));
  return g;
}

function makeTable(m, items = 'glasses') {
  const g = new THREE.Group();
  g.add(cyl(0.38, 0.38, 0.03, m.tableTop, 0, 0.74, 0, 24));
  g.add(cyl(0.04, 0.06, 0.72, m.iron, 0, 0.36, 0, 10));
  g.add(cyl(0.22, 0.26, 0.04, m.iron, 0, 0.02, 0, 16));
  if (items === 'glasses') for (const [x, z] of [[-0.12, 0.05], [0.1, -0.1], [0.15, 0.12]]) g.add(cyl(0.035, 0.03, 0.12, m.glass, x, 0.82, z, 10));
  if (items === 'bottle') { g.add(cyl(0.04, 0.045, 0.3, m.bottle, 0.05, 0.9, 0, 10)); g.add(cyl(0.035, 0.03, 0.1, m.glass, -0.15, 0.8, 0.1, 10)); }
  return g;
}

function wallClock(m) {
  const g = new THREE.Group();
  const clock = cyl(0.26, 0.26, 0.05, m.clock, 0, 0, 0.04, 28); clock.rotation.x = Math.PI / 2; g.add(clock);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 8, 32), m.dark); rim.position.z = 0.06; g.add(rim);
  const hand = box(0.02, 0.18, 0.01, m.dark, 0, 0.05, 0.075); hand.rotation.z = 0.8; g.add(hand);
  g.add(box(0.02, 0.13, 0.01, m.dark, 0, 0.04, 0.075));
  return g;
}

function makeRoom(m) {
  const g = new THREE.Group();
  const { x0, x1, z0, z1, h } = ROOM, W = x1 - x0, D = z1 - z0;
  const plane = (w, hh, mat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), mat); p.receiveShadow = true; return p; };
  const floor = plane(W, D, m.floor); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (z0 + z1) / 2); g.add(floor);
  const ceil = plane(W, D, m.ceil); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, (z0 + z1) / 2); g.add(ceil);
  // 奥の壁：戸口の穴をあける
  const dx = -1.2, dw = 1.0, dh = 2.3;
  const wallAt = (w, hh, x, y, z, ry) => { const p = plane(w, hh, m.wall); p.position.set(x, y, z); p.rotation.y = ry; g.add(p); };
  wallAt(dx - dw / 2 - x0, h, (x0 + dx - dw / 2) / 2, h / 2, z0, 0);
  wallAt(x1 - (dx + dw / 2), h, (dx + dw / 2 + x1) / 2, h / 2, z0, 0);
  wallAt(dw, h - dh, dx, (dh + h) / 2, z0, 0);
  wallAt(D, h, x0, h / 2, (z0 + z1) / 2, Math.PI / 2);
  wallAt(D, h, x1, h / 2, (z0 + z1) / 2, -Math.PI / 2);
  wallAt(W, h, 0, h / 2, z1, Math.PI);
  // 腰板（黄色い帯）
  for (const [w, x, z, ry] of [[dx - dw / 2 - x0, (x0 + dx - dw / 2) / 2, z0 + 0.01, 0], [x1 - (dx + dw / 2), (dx + dw / 2 + x1) / 2, z0 + 0.01, 0], [D, x0 + 0.01, (z0 + z1) / 2, Math.PI / 2], [D, x1 - 0.01, (z0 + z1) / 2, -Math.PI / 2]]) {
    const p = plane(w, 1.0, m.wains); p.position.set(x, 0.5, z); p.rotation.y = ry; g.add(p);
  }
  // 奥の部屋（明るい）とカーテン
  const back = new THREE.Group(); back.position.set(dx, 0, z0 - 0.8);
  back.add(box(dw + 0.6, dh + 0.4, 0.05, m.backroom, 0, (dh + 0.4) / 2, -0.8));
  back.add(box(0.05, dh + 0.4, 1.6, m.backroom, -dw / 2 - 0.3, (dh + 0.4) / 2, 0));
  back.add(box(0.05, dh + 0.4, 1.6, m.backroom, dw / 2 + 0.3, (dh + 0.4) / 2, 0));
  back.add(box(dw + 0.6, 0.05, 1.6, m.backroom, 0, 0.0, 0));
  g.add(back);
  g.add(box(0.28, dh, 0.04, M({ color: 0x3a6a5a }), dx - dw / 2 + 0.14, dh / 2, z0 + 0.03));
  // 時計
  return g;
}

export async function buildWorldNightCafe(renderer) {
  const cm = THREE.ColorManagement.enabled;
  THREE.ColorManagement.enabled = true;
  const m = materials();
  const halo = haloSprite();
  const root = new THREE.Group();
  root.add(makeRoom(m));
  root.add(new THREE.HemisphereLight(0xfff0c8, 0x6a3a20, 0.9));
  const key = new THREE.DirectionalLight(0xfff0c0, 1.0); key.position.set(1, 6, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 15 });
  root.add(key);
  // 奥の2つのランプは動かない

  const seated = (body, opt, x, z, ry) => () => { const g = new THREE.Group(); const p = makePerson(m, body, { seated: true, ...opt }); p.position.set(x, 0, z); p.rotation.y = ry; g.add(p); return g; };
  const chairAt = (list) => () => { const g = new THREE.Group(); for (const [x, z, ry] of list) { const c = makeChair(m); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c); } return g; };
  const defs = [
    { name: 'ビリヤード台', make: () => makeBilliard(m), type: 'floor', pos: [0.2, 0, -1.9], rot: 0.45, r: 1.0 },
    { name: 'カウンター', make: () => makeCounter(m), type: 'floor', pos: [-0.2, 0, -4.4], rot: 0, r: 0.6 },
    { name: '白い服の主人', make: () => makePerson(m, m.coat, { cap: m.dark }), type: 'floor', pos: [1.4, 0, -2.7], rot: -0.3, r: 0.3 },
    { name: '時計', make: () => wallClock(m), type: 'air', scatterY: 1.0, pos: [-0.2, 3.0, ROOM.z0], rot: 0, r: 0.3, snapR: 0.4 },
    { name: '奥の左のランプ', make: () => makeLamp(m, halo, true), type: 'air', scatterY: 1.25, pos: [-1.9, 2.75, -4.0], rot: 0, r: 0.3 },
    { name: '奥の右のランプ', make: () => makeLamp(m, halo, true), type: 'air', scatterY: 1.25, pos: [1.7, 2.75, -4.2], rot: 0, r: 0.3 },
    { name: '左のランプ', make: () => makeLamp(m, halo, true), type: 'air', scatterY: 1.25, pos: [-1.6, 2.75, -2.2], rot: 0, r: 0.3 },
    { name: '右のランプ', make: () => makeLamp(m, halo, true), type: 'air', scatterY: 1.25, pos: [1.3, 2.75, -1.4], rot: 0, r: 0.3 },
    { name: '左の卓', make: () => makeTable(m, 'glasses'), type: 'floor', pos: [-2.3, 0, -3.0], rot: 0, r: 0.4 },
    { name: '左の椅子', make: chairAt([[-0.45, 0.1, 1.4]]), type: 'floor', pos: [-2.3, 0, -3.0], rot: 0, r: 0.3, recenter: true },
    { name: '青い服の客', make: seated(m.blue, { cap: m.dark }, -0.45, 0.1, 1.4), type: 'floor', pos: [-2.3, 0, -3.0], rot: 0, r: 0.3, recenter: true, needs: ['左の椅子'] },
    { name: '右の卓', make: () => makeTable(m, 'bottle'), type: 'floor', pos: [2.3, 0, -2.0], rot: 0, r: 0.4 },
    { name: '右の椅子', make: chairAt([[0.5, 0.05, -1.6]]), type: 'floor', pos: [2.3, 0, -2.0], rot: 0, r: 0.3, recenter: true },
    { name: 'うつぶせの客', make: seated(m.brown, { slump: true }, 0.5, 0.05, -1.6), type: 'floor', pos: [2.3, 0, -2.0], rot: 0, r: 0.3, recenter: true, needs: ['右の椅子'] },
    { name: '手前の卓', make: () => makeTable(m, 'glasses'), type: 'floor', pos: [-2.1, 0, -0.2], rot: 0, r: 0.4 },
    { name: '手前の椅子', make: chairAt([[0.45, 0.2, -1.2], [-0.2, 0.5, 2.8]]), type: 'floor', pos: [-2.1, 0, -0.2], rot: 0, r: 0.4, recenter: true },
  ];
  const pieces = makePieces(root, defs, () => {});
  THREE.ColorManagement.enabled = cm;

  // 画家の視点：店の手前の高い所から、奥と右の方を見下ろす
  const cam = new THREE.PerspectiveCamera(62, 92.1 / 72.4, 0.05, 60);
  cam.position.set(-1.1, 2.45, 1.25); cam.lookAt(0.5, 0.6, -3.4); cam.updateMatrixWorld();
  const preview = finishWorld(renderer, root, pieces, cam, 0x1a0e0c);

  return {
    kind: 'place', free: true, root, cam, pieces, preview, ROOM,
    bounds: { x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 - 0.3 },
    walls: [], wallItems: [],
    scatter: (ps, seed) => scatterFloor(ps, seed, { x0: ROOM.x0 + 0.3, x1: ROOM.x1 - 0.3, z0: ROOM.z0 + 0.4, zMax: 0.3 }),
    aspect: 92.1 / 72.4, bg: 0x1a0e0c, lift: 0.5, pivotDist: 3,
    camBox: { x0: ROOM.x0 + 0.2, x1: ROOM.x1 - 0.2, y0: 0.4, y1: ROOM.h - 0.25, z0: ROOM.z0 + 0.2, z1: ROOM.z1 - 0.2 },
    freeTarget: new THREE.Vector3(0, 0.6, -2.0), playOffset: new THREE.Vector3(0.4, 1.5, 3.4),
  };
}
