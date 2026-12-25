import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBedroom, scatter, setWallPose as setWallPoseOld, PW, PH } from './bedroom.js';
import { paintStarry, buildStarry, SW, SH } from './starry.js';
import { sound } from './audio.js';
import { buildDiorama } from './diorama.js';
import { PAINTINGS } from './paintings.js';
import { LEVELS, tierOf } from './levels.js';
import { LANGS, getLang, setLang, t, tn, tnames, ttitle, tq, tmuseum, ttier } from './i18n.js';
import { buildWorldBedroom } from './world_bedroom.js';
import { buildWorldNightCafe } from './world_nightcafe.js';
import { buildWorldSunflowers } from './world_sunflowers.js';
import { buildWorldLanglois } from './world_langlois.js';
import { buildWorldYellowHouse } from './world_yellowhouse.js';
import { buildWorldAuvers } from './world_auvers.js';
import { buildWorldCypresses } from './world_cypresses.js';
import { buildWorldRhone } from './world_rhone.js';
import { buildWorldCafeTerrace } from './world_cafeterrace.js';
import { buildWorldStarry } from './world_starry.js';
const WORLDS = { starry: buildWorldStarry, cafeterrace: buildWorldCafeTerrace, rhone: buildWorldRhone, cypresses: buildWorldCypresses, auvers: buildWorldAuvers, sunflowers: buildWorldSunflowers, langlois: buildWorldLanglois, yellowhouse: buildWorldYellowHouse, bedroom: buildWorldBedroom, nightcafe: buildWorldNightCafe };

THREE.ColorManagement.enabled = false;

const $ = (id) => document.getElementById(id);

/* ---------- Android / iOS アプリ（Capacitor）。Web 版では Capacitor がないので何もしない ---------- */
const NATIVE = !!(window.Capacitor?.isNativePlatform?.());
const plugin = (name) => (NATIVE ? window.Capacitor.Plugins?.[name] ?? null : null);
const Ads = window.Ads;
const TOUCH = NATIVE || matchMedia('(pointer: coarse)').matches;
const CHEAT_MAX = 5;            // アプリで、広告を見て「ずっと見る」ができるのは 1 枚につき 5 回まで
const cheatByAd = () => NATIVE && Ads.canReward;
if (NATIVE) document.body.classList.add('app');

// 画面の向き（アプリだけ）：ふだんは縦。ボタンで横にもできる（選んだ向きは覚えておく）
const Orient = plugin('ScreenOrientation');
let landscape = false;
try { landscape = localStorage.getItem('gogh-landscape') === '1'; } catch { /* 保存できない環境 */ }
function applyOrient() { Orient?.lock({ orientation: landscape ? 'landscape' : 'portrait' }).catch(() => {}); }
function toggleOrient() {
  landscape = !landscape;
  try { localStorage.setItem('gogh-landscape', landscape ? '1' : '0'); } catch { /* 保存できない環境 */ }
  applyOrient();
  renderOrientButtons();
}
function renderOrientButtons() {
  if (!Orient) return;
  const m = document.getElementById('btn-rotate');
  if (m) m.textContent = t(landscape ? 'toPortrait' : 'toLandscape');
  const h = document.getElementById('btn-rotate-hud');
  if (h) h.setAttribute('aria-label', t(landscape ? 'toPortrait' : 'toLandscape'));
}
if (Orient) {
  applyOrient();
  const h = document.createElement('button');
  h.id = 'btn-rotate-hud'; h.className = 'btn icon'; h.textContent = '⟳';
  h.onclick = toggleOrient;
  document.getElementById('btn-mute-hud').before(h);
}
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight, false);

const view = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.03, 300);
const controls = new OrbitControls(view, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

let scene = new THREE.Scene();
let level = null;
let frameAspect = PW / PH;

/* ---------- 音 ---------- */
const sfx = new Proxy({}, { get: (_, k) => () => sound.sfx(k) });
const unlockAudio = () => { if (!Ads.showing) sound.unlock(); };
// 広告を出している間は音を止める（ads.js から呼ばれる）
window.Sound = {
  suspend() { sound.held = true; sound.ctx?.suspend(); },
  resume() { sound.held = false; if (sound.started && !document.hidden) sound.ctx?.resume(); },
};
addEventListener('pointerdown', unlockAudio, { capture: true });
addEventListener('keydown', unlockAudio, { capture: true });
function renderMute() {
  const b = $('btn-mute'); b.textContent = sound.muted ? t('soundOff') : t('soundOn'); b.classList.toggle('off', sound.muted);
  const h = $('btn-mute-hud'); h.classList.toggle('off', sound.muted); h.title = sound.muted ? t('soundOff') : t('soundOn');
}
$('btn-mute').onclick = $('btn-mute-hud').onclick = () => { sound.unlock(); sound.setMuted(!sound.muted); renderMute(); };
renderMute();
// 音はページを開いた時点で準備しておく（最初のタップですぐ鳴る）
sound.prepare();

/* ---------- カンニング：本物の絵を3秒だけ ---------- */
// 本物の絵はゲームに同梱した画像だけを使う（外部のサイトには通信しない。オフラインでも見られる）
async function realUrls(meta) {
  return [`assets/real/${meta.key}.jpg`, `assets/real/${meta.key}.png`];
}
const capOf = (m) => t('caption', { t: ttitle(m), y: m.year, h: m.size[0], w: m.size[1], m: tmuseum(m.museum) });
const realCache = {};
function loadReal(name) {
  const meta = LEVELS.find((l) => l.key === name);
  realCache[name] ??= (async () => {
    for (const url of await realUrls(meta)) {
      // 返事のない候補で止まらないよう、10 秒で次の候補へ
      const ok = await new Promise((res) => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = () => res(true); im.onerror = () => res(false); setTimeout(() => res(false), 10000); im.src = url; });
      if (ok) return url;
    }
    delete realCache[name];
    return null;
  })();
  return realCache[name];
}
let cheats = 0, cheatTimer = null, cheatLong = 0;
// カンニング：本物の絵を 3 秒だけ見られる（広告なし）。アプリでは、広告を見ると閉じるまでずっと見られる（1 枚につき CHEAT_MAX 回まで）
async function cheat() {
  if (!level || cheatTimer || !$('cheat').classList.contains('hidden')) return;
  const name = level.name;
  toast(t('fetchingReal'), 1200);
  const url = await loadReal(name);
  if (!url) { toast(t('realFail'), 3200); return; }
  if (!level || level.name !== name) return;
  cheats++;
  level.saveProgress?.();
  $('cheat-img').src = url;
  $('cheat-cap').textContent = capOf(level.meta);
  $('cheat').classList.remove('long');
  $('cheat-more').classList.toggle('hidden', !cheatByAd() || cheatLong >= CHEAT_MAX);
  const bar = $('cheat-bar'); bar.style.transition = 'none'; bar.style.width = '100%';
  $('cheat').classList.remove('hidden');
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 3s linear'; bar.style.width = '0%'; }));
  sfx.eye();
  cheatTimer = setTimeout(closeCheat, 3000);
}
function closeCheat() {
  clearTimeout(cheatTimer); cheatTimer = null;
  if ($('cheat').classList.contains('hidden')) return;
  $('cheat').classList.add('hidden'); $('cheat').classList.remove('long');
  sfx.back();
}
// 広告を最後まで見たら、閉じるまでずっと見られる
async function cheatMore() {
  clearTimeout(cheatTimer); cheatTimer = null;
  const bar = $('cheat-bar'); bar.style.transition = 'none';
  const r = await Ads.showRewarded();
  if (r !== 'rewarded') { if (r === 'unavailable') toast(t('adFail'), 2600); closeCheat(); return; }
  cheatLong++;
  $('cheat').classList.add('long');
  $('cheat-more').classList.add('hidden');
}
$('cheat-more').onclick = (e) => { e.stopPropagation(); cheatMore(); };
$('cheat-close').onclick = (e) => { e.stopPropagation(); closeCheat(); };

/* ---------- 共通UI ---------- */
let toastTimer;
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function showLoading(on, text = '') { $('loading').classList.toggle('hidden', !on); $('load-text').textContent = text; }
let lastBrush = 0;
function setLoad(f, sub = '') {
  if (performance.now() - lastBrush > 140) { lastBrush = performance.now(); sound.sfx('brush'); }
  $('load-bar').style.width = `${Math.round(f * 100)}%`; $('load-sub').textContent = sub; }

/** 額縁の大きさと、その額縁に絵がぴったり収まる視野角 */
function frameFov(painterFov) {
  const vw = innerWidth, vh = innerHeight;
  let fh = Math.min(vh * 0.74, (vw - 60) / frameAspect);
  const fw = fh * frameAspect;
  document.documentElement.style.setProperty('--fw', `${fw}px`);
  document.documentElement.style.setProperty('--fh', `${fh}px`);
  const t = Math.tan(THREE.MathUtils.degToRad(painterFov / 2)) * vh / fh;
  return THREE.MathUtils.radToDeg(2 * Math.atan(t));
}
const showFrame = (on) => $('frame').classList.toggle('hidden', !on);

/* ---------- 写実的な見え方：部屋の照り返し・フィルムのような階調・柔らかい影 ---------- */
let envTex = null;
function setRealistic(on, night = false) {
  if (on && !envTex) { const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = on ? 1.05 : 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = on ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  scene.environment = on ? envTex : null;
  scene.environmentIntensity = night ? 0.12 : 0.45;
}

/* ---------- カメラ移動のアニメーション ---------- */
let tween = null;
/** 視点を回したあとの惰性を消す（カメラを動かしたあとに勝手に流れないように） */
function stopInertia() {
  controls._sphericalDelta?.set(0, 0, 0);
  controls._panOffset?.set(0, 0, 0);
  controls._scale = 1;
}
function flyTo(pos, quat, fov, dur = 1.4, done) {
  stopInertia();
  tween = { p0: view.position.clone(), q0: view.quaternion.clone(), f0: view.fov, pos: pos.clone(), quat: quat.clone(), fov, t: 0, dur, done };
  controls.enabled = false;
}
function stepTween(dt) {
  if (!tween) return;
  tween.t = Math.min(1, tween.t + dt / tween.dur);
  const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2;
  view.position.lerpVectors(tween.p0, tween.pos, e);
  view.quaternion.slerpQuaternions(tween.q0, tween.quat, e);
  view.fov = THREE.MathUtils.lerp(tween.f0, tween.fov, e);
  view.updateProjectionMatrix();
  if (tween.t >= 1) { const d = tween.done; tween = null; stopInertia(); d?.(); }
}

/* ---------- 入力 ---------- */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pointerRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, view);
  return ray;
}
canvas.addEventListener('pointerdown', (e) => level?.down?.(e), { capture: true });
// ドラッグ中はカーソルが見出しやボタンの上に出ても追いかけ続ける
addEventListener('pointermove', (e) => level?.move?.(e));
addEventListener('pointerup', (e) => level?.up?.(e));
addEventListener('pointercancel', (e) => level?.up?.(e));
addEventListener('keydown', (e) => level?.key?.(e));

/* =========================================================
 * 置くパズル（ジオラマ各作品・アルルの寝室）
 * ========================================================= */
const cache = {};
function setThumb(key, cv) {
  try { thumbs[key] = cv.toDataURL('image/jpeg', 0.75); } catch { /* 描けない環境 */ }
}
const thumbs = {};
async function loadPlace(meta) {
  if (cache[meta.key]) { showLoading(false); return cache[meta.key]; }
  showLoading(true, t('loadingPaint', { t: ttitle(meta) }));
  // 読み込み画面を先に描いてから、重い組み立てに入る
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  let data;
  if (meta.type === 'world') {
    data = await WORLDS[meta.key](renderer);
  } else if (meta.type === 'bedroom') {
    const d = await buildBedroom(renderer, (f, name) => setLoad(f, t('loadingPart', { name: tn(name) })));
    const R = d.ROOM;
    data = { ...d, kind: 'place', bounds: { x0: R.x0, x1: R.x1, z0: R.z0, z1: 0.2 },
      walls: d.shell.children.filter((m) => m.userData.wall), wallItems: d.shell.children.filter((o) => o.userData.onWall),
      freePose: { pos: new THREE.Vector3(0.6, 4.4, 4.3), target: new THREE.Vector3(0, 0.7, -1.7) },
      pivotDist: 2.6, scatter, aspect: PW / PH, orbit: { min: 0.8, max: 12, maxPolar: Math.PI * 0.49 }, bg: 0x15110e, lift: 0.9 };
  } else {
    data = await buildDiorama(renderer, PAINTINGS[meta.key], (f, name) => setLoad(f, t('loadingPart', { name: tn(name) })));
  }
  setThumb(meta.key, data.preview);
  cache[meta.key] = data;
  showLoading(false);
  return data;
}

/* ---------- 途中の保存（絵ごと） ---------- */
function loadSave(key) { try { return JSON.parse(localStorage.getItem('gogh-save-' + key) || 'null'); } catch { return null; } }
function writeSave(key, v) { try { if (v) localStorage.setItem('gogh-save-' + key, JSON.stringify(v)); else localStorage.removeItem('gogh-save-' + key); } catch { /* 保存できない環境 */ } }

function placeLevel(data, meta) {
  const { root, cam, pieces } = data;
  const setWallPose = data.setWallPose ?? setWallPoseOld;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(data.bg);
  scene.add(root);
  // 散らばった先を先に決めておき、最初は正解の配置（＝絵）を見せる
  data.scatter(pieces, (Math.random() * 1e9) | 0);
  // 途中で終えていたら、その続きから（はまっていたピースは正しい場所に、ほかは置いてあった場所に）
  const saved = loadSave(meta.key);
  if (saved) {
    for (const p of pieces) {
      if (p.type === 'wall') continue;
      if (saved.locked?.includes(p.name)) { p.group.position.copy(p.home.pos); p.group.rotation.set(0, p.home.rot, 0); p.restoreLock = true; }
      else if (saved.pos?.[p.name]) { const [x, y, z, ry] = saved.pos[p.name]; p.group.position.set(x, y, z); p.group.rotation.set(0, ry, 0); }
    }
  }
  const outro = pieces.map((p) => ({ p, pos: p.group.position.clone(), quat: p.group.quaternion.clone(), wall: p.wall, rot: p.group.rotation.y, landed: false }));
  pieces.forEach((p) => {
    if (p.type === 'wall') setWallPose(p, p.home.wall, [p.home.pos.x, p.home.pos.y, p.home.pos.z]);
    else { p.group.position.copy(p.home.pos); p.group.rotation.set(0, p.home.rot, 0); }
    p.group.updateMatrixWorld(true);
    p.targetRot = p.home.rot; p.homeQuat = p.group.quaternion.clone();
    // 正しい場所での「見た目の中心」（はまる判定に使う）
    p.homeCenter = new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3());
    p.cOff = p.homeCenter.clone().sub(p.home.pos);
    p.group.userData.hl.value = 0; p.group.userData.glow.value = 0;
  });
  frameAspect = data.aspect;

  // 額縁の中で遊ぶ：カメラは画家の目のまわりで、のぞき込むように少し首を振れるだけ
  // 回転の中心は画家の視線の上に置く（画家の目に戻ったとき、絵と額縁がぴったり重なる）
  const lookQuat = (pos, target) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, target, new THREE.Vector3(0, 1, 0)));
  const pivot = cam.position.clone().addScaledVector(cam.getWorldDirection(new THREE.Vector3()), data.pivotDist);
  const sph0 = new THREE.Spherical().setFromVector3(cam.position.clone().sub(pivot));
  const playPos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(sph0.radius * 0.96, sph0.phi - 0.05, sph0.theta + 0.26)).add(pivot);
  controls.target.copy(pivot);
  controls.enablePan = false; controls.minDistance = sph0.radius * 0.45; controls.maxDistance = sph0.radius * 1.02;
  controls.minAzimuthAngle = sph0.theta - 0.55; controls.maxAzimuthAngle = sph0.theta + 0.55;
  controls.minPolarAngle = Math.max(0.05, sph0.phi - 0.35); controls.maxPolarAngle = Math.min(Math.PI - 0.05, sph0.phi + 0.3);
  controls.enabled = false;
  let fovIn = () => frameFov(cam.fov);
  // 現実に再現した世界（free）：額縁なし。部屋の中を自由に見回す。「画家の目」で絵と同じ構図に
  const free = !!data.free;
  renderer.outputColorSpace = free ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
  setRealistic(!!data.realistic, !!data.night);
  // その世界だけの空の照り返し（水面などに本物の空が映る）と、遠くのかすみ
  if (data.envScene) { data.envTex ??= (() => { const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(data.envScene, 0.02, 0.1, 1000).texture; pm.dispose(); return t; })(); scene.environment = data.envTex; scene.environmentIntensity = data.envIntensity ?? 0.8; }
  scene.fog = data.fog ?? null;
  if (free) {
    pivot.copy(data.freeTarget);
    playPos.copy(pivot).add(data.playOffset ?? new THREE.Vector3(0.9, 0.85, 1.9));
    controls.target.copy(pivot);
    // 少し引いて全体を見渡せるよう、離れられる距離を長めにとる（動ける範囲は各世界の camBox まで）
    controls.minDistance = 0.3; controls.maxDistance = (data.freeMaxDist ?? 4.2) * 1.8;
    // 見回すだけでなく、2 本指（マウスは右ドラッグ）で地面に沿って移動もできる
    controls.enablePan = true; controls.screenSpacePanning = false; controls.panSpeed = 1.2;
    controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.25; controls.maxPolarAngle = Math.PI * 0.62;
    // 縦長の画面（スマホ）では視野を広げ、横方向にも十分見えるように
    fovIn = () => { const a = innerWidth / innerHeight; return a >= 1.2 ? 62 : Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(31)) * 1.2 / a))); };
  }
  view.position.copy(cam.position); view.quaternion.copy(cam.quaternion);
  view.fov = free ? cam.fov : frameFov(cam.fov); view.updateProjectionMatrix();
  showFrame(!free);
  let intro = { phase: 'show', t: 0 };
  toast(t('introShow', { t: ttitle(meta) }), 2600);

  /** 散らばったピースが全部画面に入るよう、プレイ開始のカメラを決める（部屋の外へは出ない） */
  function fitPlay() {
    const box = new THREE.Box3();
    for (const o of outro) {
      const sz = new THREE.Box3().setFromObject(o.p.group).getSize(new THREE.Vector3());
      const r = Math.max(sz.x, sz.z) / 2;
      box.expandByPoint(o.pos.clone().add(new THREE.Vector3(-r, 0, -r)));
      box.expandByPoint(o.pos.clone().add(new THREE.Vector3(r, sz.y, r)));
      // 運び先（正解の場所）も画面に入れる（ただし遠すぎる運び先は除く）
      if (o.p.home.pos.distanceTo(data.freeTarget ?? o.p.home.pos) > (data.freeMaxDist ?? 99) * 0.8) continue;
      box.expandByPoint(o.p.home.pos.clone().add(new THREE.Vector3(-r, 0, -r)));
      box.expandByPoint(o.p.home.pos.clone().add(new THREE.Vector3(r, sz.y, r)));
    }
    const sph = box.getBoundingSphere(new THREE.Sphere());
    const dir = (data.playOffset ?? new THREE.Vector3(0.9, 0.85, 1.9)).clone().normalize();
    const vf = THREE.MathUtils.degToRad(fovIn()) / 2, hf = Math.atan(Math.tan(vf) * (innerWidth / innerHeight));
    const d = Math.max(sph.radius / Math.sin(Math.min(vf, hf)) * 1.05, (data.playOffset?.length() ?? 2) * 0.6);
    pivot.copy(sph.center);
    playPos.copy(sph.center).addScaledVector(dir, d);
    const B = data.camBox;
    if (B) { playPos.x = THREE.MathUtils.clamp(playPos.x, B.x0, B.x1); playPos.y = THREE.MathUtils.clamp(playPos.y, B.y0, B.y1); playPos.z = THREE.MathUtils.clamp(playPos.z, B.z0, B.z1); }
    controls.maxDistance = Math.max(controls.maxDistance, playPos.distanceTo(pivot) * 1.2);
  }
  function startScatter() {
    if (!intro || intro.phase !== 'show') return;
    intro = { phase: 'scatter', t: 0 };
    if (free) fitPlay();
    sfx.scatter();
    flyTo(playPos, lookQuat(playPos, pivot), fovIn(), 1.9, () => { controls.target.copy(pivot); controls.enabled = true; controls.update(); });
  }
  function stepIntro(dt) {
    intro.t += dt;
    if (intro.phase === 'show') { if (intro.t > 2.8) startScatter(); return; }
    let all = true;
    outro.forEach((o, i) => {
      const k = THREE.MathUtils.clamp((intro.t - 0.15 - i * 0.09) / 1.1, 0, 1);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const g = o.p.group;
      g.position.lerpVectors(o.p.home.pos, o.pos, e);
      g.position.y += Math.sin(Math.PI * k) * (o.p.type === 'wall' ? 0.35 : data.lift);
      g.quaternion.slerpQuaternions(o.p.homeQuat, o.quat, e);
      o.p.targetRot = g.rotation.y;
      if (k >= 1 && !o.landed) { o.landed = true; sfx[o.p.type === 'wall' ? 'hang' : 'drop'](); }
      if (k < 1) all = false;
    });
    if (all && !tween) {
      outro.forEach((o) => {
        if (o.p.type === 'wall') setWallPose(o.p, o.wall, [o.pos.x, o.pos.y, o.pos.z]);
        else { o.p.group.position.copy(o.pos); o.p.group.quaternion.copy(o.quat); }
        o.p.targetRot = o.rot;
      });
      intro = null;
      startTime = performance.now();
      sound.clock(true);
      if (saved) {
        for (const p of pieces) if (p.restoreLock) { p.restoreLock = false; p.locked = true; p.targetRot = p.home.rot; p.group.userData.glow.value = 1; }
        moves = saved.moves ?? 0; hints = saved.hints ?? 0; cheats = saved.cheats ?? 0;
        startTime -= (saved.elapsed ?? 0) * 1000;
        renderChips();
        toast(t('resumed', { n: pieces.filter((p) => p.locked).length, total: pieces.length }), 2600);
      } else toast(t('introGo'));
    }
  }

  const walls = data.walls ?? [];
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let startTime = performance.now();
  let moves = 0, hints = 0, sel = null, drag = null, hover = null, eyeMode = false, won = false;
  let ghost = null, paused = false, pausedAt = 0;
  // 運べる範囲：カメラの動ける範囲・置ける範囲に加えて、すべてのピースの正しい場所（遠くの塔なども）を含める
  const dragBox = (() => {
    const B = { ...(data.camBox ?? data.bounds) };
    for (const q of [data.bounds, ...pieces.map((p) => ({ x0: p.home.pos.x - 5, x1: p.home.pos.x + 5, z0: p.home.pos.z - 5, z1: p.home.pos.z + 5 }))]) {
      if (!q) continue;
      B.x0 = Math.min(B.x0, q.x0); B.x1 = Math.max(B.x1, q.x1); B.z0 = Math.min(B.z0, q.z0); B.z1 = Math.max(B.z1, q.z1);
    }
    return B;
  })();
  /** 進み具合を保存する（アプリを閉じても、次に開いたとき続きから遊べる） */
  function saveProgress() {
    if (intro || won) return;
    const pos = {};
    for (const p of pieces) if (!p.locked && p.type !== 'wall') { const g = p.group.position; pos[p.name] = [+g.x.toFixed(3), +g.y.toFixed(3), +g.z.toFixed(3), +(p.targetRot ?? p.group.rotation.y).toFixed(3)]; }
    const now = paused ? pausedAt : performance.now();
    writeSave(meta.key, { locked: pieces.filter((p) => p.locked).map((p) => p.name), pos, moves, hints, cheats, elapsed: Math.round((now - startTime) / 1000) });
  }

  $('hud-help').textContent = TOUCH ? (free ? t('helpFreeTouch') : t('helpFrameTouch')) : (free ? t('helpFree') : t('helpFrame'));
  $('btn-eye').textContent = t('eye');
  $('meter').classList.add('hidden');

  const chips = $('chips');
  function renderChips() {
    chips.innerHTML = '';
    for (const p of pieces) {
      const c = document.createElement('span');
      const wait = !p.locked && blockers(p).length > 0;
      c.className = 'chip' + (p.locked ? ' done' : '') + (p === sel ? ' sel' : '') + (wait ? ' wait' : '');
      c.textContent = tn(p.name);
      if (wait) c.title = t('waitFirst', { names: tnames(blockers(p).map((q) => q.name)) });
      if (!p.locked) c.addEventListener('click', () => recall(p));
      chips.appendChild(c);
    }
    const done = pieces.filter((p) => p.locked).length;
    $('hud-name').textContent = `${meta.no}. ${ttitle(meta)}　\u2066${done} / ${pieces.length}\u2069`; // 数字は右から左の言語でも左から右に並べる
  }
  /** 名札をタップ：隠れて見えないピースでも、目の前（置ける面の上）に呼び出す */
  function recall(p) {
    if (p.locked || intro || won || tween || drag) return;
    const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(0, -0.3), view);
    const y = p.group.position.y;
    const pt = r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3())
      ?? view.position.clone().add(view.getWorldDirection(new THREE.Vector3()).multiplyScalar(2));
    const B = data.bounds;
    pt.x = THREE.MathUtils.clamp(pt.x, B.x0 + 0.1, B.x1 - 0.1); pt.z = THREE.MathUtils.clamp(pt.z, B.z0 + 0.1, B.z1); pt.y = y;
    p.recall = { from: p.group.position.clone(), to: pt, t: 0 };
    select(p); sfx.pick();
    toast(t('recalled', { name: tn(p.name) }), 1500);
  }
  function select(p) {
    if (sel) sel.group.userData.hl.value = 0;
    sel = p;
    if (sel) sel.group.userData.hl.value = 1;
    renderChips();
  }
  renderChips();

  // 壁の裏側から覗いているときは、その壁に付いた物を隠す（ドールハウス表示）
  const wallItems = data.wallItems ?? [];
  function wallVisible(w) {
    if (!data.ROOM) return true;
    const v = view.position, R = data.ROOM;
    return w === 'back' ? v.z > R.z0 : w === 'left' ? v.x > R.x0 : w === 'right' ? v.x < R.x1 : true;
  }
  const pickables = () => pieces.filter((p) => !p.locked && p.group.visible).flatMap((p) => { const a = []; p.group.traverse((m) => (m.isMesh || m.isSprite) && a.push(m)); return a; });

  // 置く順番（奥から・支えから）の決まりはなくした。どのピースも、正しい場所の近くに来ればはまる
  function blockers() { return []; }
  const SNAP = 1.6; // はまりやすさ（各ピースの snapR に掛ける）
  const snapOf = (p) => (p.snapR ?? 0.3) * SNAP;
  let orderToastAt = 0;
  function check(p) {
    if (p.locked) return true;
    const g = p.group;
    let ok = false, near = false;
    if (p.type !== 'wall') {
      const d = Math.hypot(g.position.x - p.home.pos.x, g.position.z - p.home.pos.z);
      ok = near = d < snapOf(p);
    } else {
      ok = near = p.wall === p.home.wall && g.position.distanceTo(p.home.pos) < 0.28 * SNAP;
    }
    if (near && blockers(p).length) {
      // 奥にあるものが先。手前のものはまだはまらない
      if (performance.now() - orderToastAt > 2500) {
        orderToastAt = performance.now();
        sfx.near(); // 文字の案内は出さない（橙色の光と音だけで知らせる）
      }
      return false;
    }
    if (ok) {
      p.locked = true;
      p.snapFrom = g.position.clone();
      p.snapT = 0;
      p.targetRot = p.home.rot;
      g.userData.glow.value = 1;
      if (sel === p) select(null);
      sfx.snap();
      const left = pieces.filter((q) => !q.locked).length;
      toast(left ? t('snapped', { name: tn(p.name), left }) : t('allBack'));
      renderChips();
      if (!left) setTimeout(win, 900);
      else setTimeout(saveProgress, 50);
    }
    return ok;
  }


  function eyePose() {
    return { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: free ? cam.fov : frameFov(cam.fov) };
  }
  function toEye() {
    const e = eyePose();
    sfx.eye();
    flyTo(e.pos, e.quat, e.fov, 1.0, () => { if (!won) { controls.target.copy(free ? cam.position.clone().addScaledVector(cam.getWorldDirection(new THREE.Vector3()), 2.6) : pivot); controls.enabled = true; controls.update(); } });
    toast(free ? t('eyeFree') : t('eyeFrame'), 2200);
  }

  /** そのピースの本来の場所に、半透明の影（ゴースト）を作る */
  function ghostOf(p, color, opacity) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    const homeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.home.rot, 0));
    const home = new THREE.Matrix4().compose(p.home.pos, homeQ, new THREE.Vector3(1, 1, 1));
    if (p.type === 'wall') { const tmp = { type: 'wall', group: new THREE.Group() }; setWallPose(tmp, p.home.wall, [p.home.pos.x, p.home.pos.y, p.home.pos.z]); tmp.group.updateMatrix(); home.copy(tmp.group.matrix); }
    p.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(p.group.matrixWorld).invert();
    p.group.traverse((m) => {
      if (!m.isMesh) return;
      const gm = new THREE.Mesh(m.geometry, mat);
      gm.matrixAutoUpdate = false;
      // ピースの中での相対姿勢を保ったまま、元の姿勢へ（倒れていても、起きた姿で）
      const rel = new THREE.Matrix4().copy(inv).multiply(m.matrixWorld);
      gm.matrix.multiplyMatrices(home, rel);
      g.add(gm);
    });
    g.userData.t = 0; g.userData.mat = mat;
    scene.add(g);
    return g;
  }
  // 摘んでいる間、正解の場所を青く光らせる
  let target = null;
  function showTarget(p) { hideTarget(); target = new THREE.Group(); target.add(ghostOf(p, 0x3a9cff, 0.4)); scene.add(target); target.userData.mats = target.children.map((c) => c.userData.mat); }
  // 先に置く物が残っているときは、その物の場所を橙色で光らせる
  function showBlockers(p) { hideTarget(); target = new THREE.Group(); for (const q of blockers(p)) target.add(ghostOf(q, 0xff9a3a, 0.35)); scene.add(target); target.userData.mats = target.children.map((c) => c.userData.mat); }
  function setTargetColor(c) { target?.userData.mats.forEach((mm) => mm.color.setHex(c)); }
  function hideTarget() { if (target) { target.children.forEach((c) => scene.remove(c)); scene.remove(target); target = null; } }

  function hint() {
    const all = pieces.filter((p) => !p.locked);
    const rest = all.filter((p) => !blockers(p).length);
    if (!rest.length || ghost) return;
    const p = rest[(Math.random() * rest.length) | 0];
    hints++;
    setTimeout(saveProgress, 700);
    ghost = ghostOf(p, 0xffd36a, 0.4);
    if (free) overview(p); // ピースと正しい場所の両方が見える俯瞰へ。そのまま運べる
    else if (!p.recall) recall(p); // 隠れていても見つけられるよう、そのピースを目の前に呼び出す
    select(p);
    sfx.hint();
    toast(t(free ? 'hintView' : 'hintGlow', { name: tn(p.name) }), 3200);
  }

  /** ピースと正しい場所の両方が画面に入る、斜め上からの俯瞰にカメラを動かす */
  function overview(p) {
    const a = p.group.position.clone().add(p.cOff), b = p.homeCenter;
    const center = a.clone().add(b).multiplyScalar(0.5);
    const radius = a.distanceTo(b) / 2 + (p.r ?? 0.5) * 2 + 0.5;
    const look = view.getWorldDirection(new THREE.Vector3()); look.y = 0;
    if (look.lengthSq() < 1e-4) look.set(0, 0, -1);
    look.normalize();
    const el = THREE.MathUtils.degToRad(50);
    const dir = look.negate().multiplyScalar(Math.cos(el)).add(new THREE.Vector3(0, Math.sin(el), 0));
    const vf = THREE.MathUtils.degToRad(fovIn()) / 2, hf = Math.atan(Math.tan(vf) * (innerWidth / innerHeight));
    const d = Math.max(radius / Math.sin(Math.min(vf, hf)) * 1.1, 1.5);
    const pos = center.clone().addScaledVector(dir, d);
    const B = data.camBox;
    if (B) { pos.x = THREE.MathUtils.clamp(pos.x, B.x0, B.x1); pos.y = THREE.MathUtils.clamp(pos.y, B.y0, B.y1); pos.z = THREE.MathUtils.clamp(pos.z, B.z0, B.z1); }
    controls.maxDistance = Math.max(controls.maxDistance, pos.distanceTo(center) * 1.2);
    flyTo(pos, lookQuat(pos, center), fovIn(), 1.2, () => { controls.target.copy(center); controls.enabled = true; controls.update(); });
  }

  function win() {
    won = true;
    writeSave(meta.key, null);
    select(null);
    sound.clock(false);
    sfx.bong();
    setTimeout(() => sfx.win(), 900);
    const e = eyePose();
    flyTo(e.pos, e.quat, e.fov, 2.2, () => {
      showFrame(!free);
      const sec = Math.round((performance.now() - startTime) / 1000);
      showWin(meta, t('winStats', { m: Math.floor(sec / 60), s: sec % 60, moves, hints, cheats }));
    });
  }

  return {
    data,
    get dragState() { return drag ? { magnet: drag.magnet } : null; },
    debugPick(x, y) { const h = pointerRay({ clientX: x, clientY: y }).intersectObjects(pickables(), false); return h.slice(0, 3).map((q) => [q.object.userData.piece?.name, q.object.type, +q.distance.toFixed(2)]); },
    eye: () => { if (intro) return startScatter(); if (!won) toEye(); },
    hint: () => { if (!intro) hint(); },
    look() {
      $('win').classList.add('hidden');
      controls.target.copy(pivot); controls.enabled = true; controls.update();
      toast(t('lookAround'));
    },
    resize() { if (!tween) { view.fov = fovIn(); view.updateProjectionMatrix(); } },
    down(e) {
      if (intro) { e.stopImmediatePropagation(); startScatter(); return; }
      if (won || tween) return;
      // 「復元せよ」と同じく、指でも掴みやすいよう少し外れた所も探す
      const tol = e.pointerType === 'mouse' ? 8 : 18, cand = pickables();
      let hit = null;
      for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        hit = pointerRay({ clientX: e.clientX + ox * tol, clientY: e.clientY + oy * tol }).intersectObjects(cand, false)[0];
        if (hit) break;
      }
      if (!hit) return;
      e.stopImmediatePropagation();
      const p = hit.object.userData.piece;
      select(p); sfx.pick();
      canvas.setPointerCapture(e.pointerId);
      if (p.type === 'wall') {
        drag = { p, id: e.pointerId, wall: p.wall, woff: p.group.position.clone().sub(hit.point), moved: false };
      } else {
        // 「復元せよ」と同じ：摘んだ瞬間に正しい向きへ。カメラに正対した面の上を動かすので、
        // どの視点からでもピースがカーソルに付いてくる。はまるかどうかは、画面上で重なっているかで決める
        p.targetRot = p.home.rot;
        p.rest = { pos: p.group.position.clone(), rotX: p.group.rotation.x };
        if (p.lie) { p.group.rotation.order = 'YXZ'; p.group.rotation.set(0, p.home.rot, 0); } // 倒れていた物を起こして、正しい向きで持つ
        let plane, offset;
        if (free) {
          // 現実の世界では、持った物は地面に沿って運ぶ（指した所へ動き、遠くへ運べば遠近で小さく見えるだけ）。
          // 運ぶ高さは正しい場所の高さ。つかんだ所とピースの中心のずれは、その高さの面の上で保つ
          // つかんだ点の高さの水平な面の上を動かす（つかんだ所がいつも指の下にある）。ピースは正しい場所の高さで運ぶ
          const lift = p.home.pos.y - p.group.position.y;
          plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(hit.point.y + lift));
          offset = new THREE.Vector3(p.group.position.x - hit.point.x, p.group.position.y - hit.point.y, p.group.position.z - hit.point.z);
        } else {
          const normal = view.getWorldDirection(new THREE.Vector3()).negate();
          plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
          offset = p.group.position.clone().sub(hit.point).multiplyScalar(0.4);
        }
        drag = { p, id: e.pointerId, plane, offset, goal: p.group.position.clone(), magnet: false, moved: false };
      }
      if (!blockers(p).length) showTarget(p);
      else showBlockers(p); // 先に置く物を橙色に光らせるだけ（文字の案内は出さない）
      controls.enabled = false;
    },
    move(e) {
      if (!drag) {
        if (e.pointerType !== 'mouse' || e.target !== canvas) return;
        const h = pointerRay(e).intersectObjects(pickables(), false)[0]?.object.userData.piece ?? null;
        if (h !== hover) { if (hover && hover !== sel) hover.group.userData.hl.value = 0; hover = h; if (hover && hover !== sel) hover.group.userData.hl.value = 0.5; canvas.style.cursor = hover ? 'grab' : ''; }
        return;
      }
      if (e.pointerId !== drag.id) return;
      const p = drag.p, g = p.group;
      pointerRay(e);
      drag.moved = true;
      if (p.type !== 'wall') {
        let fp = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
        if (free) {
          // 地平線より上を指したときや遠すぎるときは、動ける範囲の端で止める
          const B = dragBox;
          if (!fp || fp.distanceTo(view.position) > 400) return;
          fp.x = THREE.MathUtils.clamp(fp.x, B.x0, B.x1); fp.z = THREE.MathUtils.clamp(fp.z, B.z0, B.z1);
        }
        if (!fp) return;
        const pos = fp.add(drag.offset);
        // カメラからピース（の中心）への視線が、正しい場所の中心の近くを通っているか
        const C = view.position;
        const dir = pos.clone().add(p.cOff).sub(C).normalize();
        const v = p.homeCenter.clone().sub(C);
        const along = v.dot(dir);
        const lineDist = v.clone().addScaledVector(dir, -along).length();
        const was = drag.magnet;
        // 画面の上で、ピースが正しい場所に重なっていれば吸い付く（遠くの場所でも、手前で重ねればはまる）。
        // 重なりの許容は、正しい場所でのピースの見かけの大きさに合わせる。ピースそのものが近くにある場合も吸い付く
        const sa = pos.clone().add(p.cOff).project(view), sb = p.homeCenter.clone().project(view);
        const px = Math.hypot((sa.x - sb.x) * innerWidth / 2, (sa.y - sb.y) * innerHeight / 2);
        const rPx = (p.r ?? 0.3) / (Math.max(0.1, along) * Math.tan(THREE.MathUtils.degToRad(view.fov) / 2)) * innerHeight / 2;
        const tolPx = Math.max(TOUCH ? 64 : 48, rPx * 0.7) * (was ? 1.3 : 1.0);
        if (free) {
          // 運んで、正しい場所の近く（地面の上の距離）まで来たら吸い付く
          drag.magnet = Math.hypot(pos.x - p.home.pos.x, pos.z - p.home.pos.z) < snapOf(p) * (was ? 1.3 : 1.0);
        } else {
          drag.magnet = (along > 0 && sb.z < 1 && (px < tolPx || lineDist < snapOf(p) * (was ? 1.3 : 1.0))) || pos.distanceTo(p.home.pos) < snapOf(p) * 1.5;
        }
        if (drag.magnet) {
          drag.goal.copy(p.home.pos); // 正しい場所へ吸い付く
          if (!was) { setTargetColor(blockers(p).length ? 0xff4a3a : 0x46e07a); sfx.rot(); }
        } else {
          drag.goal.copy(pos);
          if (was) setTargetColor(0x3a9cff);
        }
        canvas.style.cursor = 'grabbing';
        return;
      } else {
        const h = ray.intersectObjects(walls, false)[0];
        if (!h) return;
        const w = h.object.userData.wall;
        const pt = h.point.clone();
        if (w === drag.wall) pt.add(drag.woff);
        const R = data.ROOM;
        pt.y = THREE.MathUtils.clamp(pt.y, 0.5, R.h - 0.3);
        pt.x = THREE.MathUtils.clamp(pt.x, R.x0 + 0.3, R.x1 - 0.3);
        pt.z = THREE.MathUtils.clamp(pt.z, R.z0 + 0.3, 0.6);
        setWallPose(p, w, [pt.x, pt.y, pt.z]);
      }
      canvas.style.cursor = 'grabbing';
      // 正しい場所に近づいたら、その場でピタッとはまる
      if (check(p)) { moves++; drag = null; hideTarget(); canvas.style.cursor = ''; if (!intro && !won) controls.enabled = true; }
    },
    up(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const p = drag.p, moved = drag.moved, d0 = drag;
      drag = null;
      hideTarget();
      canvas.style.cursor = '';
      if (!intro && !won) controls.enabled = true;
      if (p.type === 'wall') { if (moved) { moves++; if (!check(p)) sfx.hang(); } return; }
      if (!moved) { if (p.lie) p.group.rotation.x = p.rest.rotX; return; }
      moves++;
      setTimeout(saveProgress, 700); // 置き終わってから保存
      const mag = d0.magnet;
      if (mag && !blockers(p).length) { // 吸い付いた状態で離した：はめる
        const from = p.group.position.clone();
        p.group.position.copy(p.home.pos);
        check(p);
        p.snapFrom = from;
        return;
      }
      // 吸い付いていなくても、正しい場所のすぐ近くで離したらはめる
      const gp = p.group.position;
      if ((free ? Math.hypot(gp.x - p.home.pos.x, gp.z - p.home.pos.z) : gp.distanceTo(p.home.pos)) < snapOf(p) * 1.5) {
        const from = p.group.position.clone();
        p.group.position.copy(p.home.pos);
        check(p);
        p.snapFrom = from;
        return;
      }
      // 置ける面（地面・天板）のカーソルの下に置く。範囲の外なら元の場所へ戻す
      const r2 = pointerRay(e).ray;
      // 現実の世界では、運んできた所に置く。額縁の中ではカーソルの下に置く
      const tp = free ? gp.clone() : r2.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.rest.pos.y), new THREE.Vector3());
      const B = data.bounds;
      let to = p.rest.pos.clone();
      if (tp) {
        const hw = B.hwAt ? B.hwAt(-tp.z) * 0.95 : Infinity;
        if (tp.x > Math.max(B.x0, -hw) && tp.x < Math.min(B.x1, hw) && tp.z > B.z0 && tp.z < B.z1 && Math.hypot(tp.x - p.home.pos.x, tp.z - p.home.pos.z) > snapOf(p) * 1.5) {
          // 置く高さ：正しい場所のそばなら、その高さ（対岸の遊歩道など）。ほかは散らばっていた地面の高さ
          const nearHome = Math.hypot(tp.x - p.home.pos.x, tp.z - p.home.pos.z) < Math.max(12, (p.r ?? 0.5) * 4);
          to = new THREE.Vector3(tp.x, free && nearHome ? p.home.pos.y : p.rest.pos.y, tp.z);
        }
      }
      if (p.lie) { // 倒れずに、立てたまま置く（底を天板の高さに合わせる）
        p.group.rotation.x = 0; p.rest.rotX = 0; p.group.position.copy(to); p.group.updateMatrixWorld(true);
        to.y += p.lieY - new THREE.Box3().setFromObject(p.group).min.y;
      }
      p.recall = { from: p.group.position.clone(), to, t: 0 };
      sfx[p.type === 'air' && !p.lie ? 'hang' : 'drop']();
    },
    key(e) {
      if (e.key === ' ') { e.preventDefault(); this.eye(); }
    },
    update(dt, t) {
      if (intro) stepIntro(dt);
      data.update?.(dt, t);
      if (view.position.y < 0.15 && !tween) view.position.y = 0.15;
      const B = data.camBox;
      if (B && !tween) { // 見回しの中心も、カメラも、世界の外へは出ない
        controls.target.x = THREE.MathUtils.clamp(controls.target.x, B.x0, B.x1);
        controls.target.z = THREE.MathUtils.clamp(controls.target.z, B.z0, B.z1);
        view.position.x = THREE.MathUtils.clamp(view.position.x, B.x0, B.x1);
        view.position.y = THREE.MathUtils.clamp(view.position.y, B.y0, B.y1);
        view.position.z = THREE.MathUtils.clamp(view.position.z, B.z0, B.z1);
      }
      for (const o of wallItems) o.visible = wallVisible(o.userData.onWall);
      for (const p of pieces) if (p.type === 'wall') p.group.visible = wallVisible(p.wall);
      if (drag && drag.goal) {
        const g = drag.p.group;
        g.position.lerp(drag.goal, 1 - Math.exp(-dt * 22));
        // 持っている間は必ずまっすぐ立てて、正しい向き（倒れや傾きを残さない）
        g.rotation.order = 'YXZ'; g.rotation.x = 0; g.rotation.z = 0;
        if (drag.magnet) g.rotation.y = drag.p.home.rot;
      }
      for (const p of pieces) {
        const g = p.group;
        if (p.recall) { p.recall.t = Math.min(1, p.recall.t + dt * 3); g.position.lerpVectors(p.recall.from, p.recall.to, 1 - (1 - p.recall.t) ** 3); if (p.recall.t >= 1 || p.locked) p.recall = null; }
        if (p.type !== 'wall' && !intro) g.rotation.y += (p.targetRot - g.rotation.y) * Math.min(1, dt * 14);
        if (p.locked && p.snapT < 1) {
          p.snapT = Math.min(1, p.snapT + dt * 3);
          g.position.lerpVectors(p.snapFrom, p.home.pos, 1 - (1 - p.snapT) ** 3);
          if (p.snapT >= 1 && p.type === 'wall') setWallPose(p, p.home.wall, [p.home.pos.x, p.home.pos.y, p.home.pos.z]);
        }
        const gl = g.userData.glow;
        if (gl.value > 0) gl.value = Math.max(0, gl.value - dt * 1.2);
      }
      if (sel) sel.group.userData.hl.value = 0.7 + 0.3 * Math.sin(t * 6);
      if (target) target.userData.mats.forEach((mm) => { mm.opacity = 0.28 + 0.18 * Math.sin(t * 6); });
      if (ghost) {
        ghost.userData.t += dt;
        ghost.userData.mat.opacity = 0.45 * (0.6 + 0.4 * Math.sin(ghost.userData.t * 8)) * Math.max(0, 1 - ghost.userData.t / 3);
        if (ghost.userData.t > 3) { scene.remove(ghost); ghost = null; }
      }
    },
    saveProgress,
    get paused() { return paused; },
    /** 一時停止：見回しも操作も止め、時間も数えない */
    pause() {
      if (paused || won) return;
      paused = true; pausedAt = performance.now();
      drag = null; hideTarget(); controls.enabled = false;
      saveProgress();
    },
    resume() {
      if (!paused) return;
      paused = false; startTime += performance.now() - pausedAt;
      if (!intro && !won && !tween) controls.enabled = true;
    },
    exit() { saveProgress(); sound.clock(false); hideTarget(); select(null); showFrame(false); if (ghost) scene.remove(ghost); ghost = null; scene.remove(root); },
  };
}

/* =========================================================
 * レベル2：星月夜
 * ========================================================= */
let starryPaint = null;
async function loadStarry() {
  if (starryPaint) return starryPaint;
  showLoading(true, '星月夜を描いています…');
  starryPaint = await paintStarry((f) => setLoad(f, ['空のうねり', '星と月', '丘', '村と教会', '糸杉'][Math.min(4, (f * 5) | 0)] + ' を描いています'));
  setThumb('starry', starryPaint.preview);
  showLoading(false);
  return starryPaint;
}

function starryLevel(painted, meta) {
  setRealistic(false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const S = buildStarry(painted, (Math.random() * 1e9) | 0);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a16);
  scene.add(S.root);
  // 遠景のちり（手がかりにならない程度の雰囲気）
  const dust = new THREE.BufferGeometry();
  const dp = [];
  for (let i = 0; i < 600; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(90 + Math.random() * 60); dp.push(v.x, v.y, v.z); }
  dust.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
  scene.add(new THREE.Points(dust, new THREE.PointsMaterial({ color: 0x8090c0, size: 0.6, sizeAttenuation: true })));
  frameAspect = SW / SH;

  const start = new THREE.Vector3().setFromSphericalCoords(S.D * 1.6, THREE.MathUtils.degToRad(55), S.az + Math.PI * (0.75 + Math.random() * 0.5));
  controls.target.set(0, 0, 0);
  controls.enablePan = false; controls.minDistance = 6; controls.maxDistance = 75;
  controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity;
  controls.minPolarAngle = 0.05; controls.maxPolarAngle = Math.PI - 0.05;
  controls.enabled = false;
  // 最初は画家の目から完成した絵を見せ、そこから離れて夜空を破片に崩す
  const lookAtO = (pos) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
  view.position.copy(S.eye); view.quaternion.copy(lookAtO(S.eye));
  view.fov = frameFov(S.cam.fov); view.updateProjectionMatrix();
  showFrame(true);
  let intro = { t: 0, leaving: false };
  toast('これが《星月夜》。この景色が見える一点を覚えて…', 2600);
  function leaveEye() {
    if (!intro || intro.leaving) return;
    intro.leaving = true;
    sfx.scatter();
    flyTo(start, lookAtO(start), frameFov(S.cam.fov), 2.4, () => {
      controls.enabled = true; controls.update();
      intro = null; t0 = performance.now();
      sound.clock(true);
      toast('夜空は砕け散った。画家の目を探そう');
    });
  }

  let won = false, hints = 0, orb = null, best = 0;
  let t0 = performance.now();
  $('hud-name').textContent = `${meta.no}. ${meta.title}`;
  $('hud-help').textContent = 'ドラッグで回り込み、ホイール / ピンチで前後に動いて、破片が一枚の絵に揃う一点を探そう。手前の糸杉と奥の空の「ずれ」が手がかり。';
  $('btn-eye').textContent = '手がかり';
  $('chips').innerHTML = '';
  $('meter').classList.remove('hidden');

  function win() {
    won = true;
    sound.clock(false);
    sfx.bong();
    setTimeout(() => sfx.winNight(), 900);
    const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(S.eye, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
    flyTo(S.eye, quat, frameFov(S.cam.fov), 1.6, () => {
      showFrame(true);
      S.glow.value = 1;
      const sec = Math.round((performance.now() - t0) / 1000);
      showWin(meta, `${Math.floor(sec / 60)}分${sec % 60}秒・ヒント ${hints} 回・カンニング ${cheats} 回。奥行き 13〜50 の間に散らばった破片が、この一点でだけ一枚の夜空になります。`);
    });
  }

  return {
    S,
    down(e) { if (intro) { e.stopImmediatePropagation(); leaveEye(); } },
    eye() {
      if (intro) return leaveEye();
      // 手がかり：画家の目の方角に一瞬光る道しるべ
      if (won || orb) return;
      hints++;
      orb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true }));
      orb.position.copy(S.eye).multiplyScalar(hints > 1 ? 1 : 1.9);
      orb.userData.t = 0;
      scene.add(orb);
      sfx.hint();
      toast(hints > 1 ? '光の点に立てば、絵が揃う' : '光の方向のどこかに、画家は立っていた');
    },
    hint() {
      toast(['糸杉は一番手前、空は一番奥。手前と奥がずれる方向は「回り込みが足りない」合図', '月は右上、糸杉は左下。その配置に見える方角へ', '方向が合ったら、ホイールで前後に。手前の層ほど大きく動きます'][(hints++) % 3], 4200);
    },
    look() { $('win').classList.add('hidden'); },
    resize() { if (!tween) { view.fov = frameFov(S.cam.fov); view.updateProjectionMatrix(); } },
    update(dt, t) {
      if (orb) {
        orb.userData.t += dt;
        orb.material.opacity = Math.max(0, 1 - orb.userData.t / 3) * (0.6 + 0.4 * Math.sin(t * 10));
        if (orb.userData.t > 3) { scene.remove(orb); orb = null; }
      }
      if (S.glow.value > 0) S.glow.value = Math.max(0, S.glow.value - dt * 0.8);
      if (intro) { intro.t += dt; if (intro.t > 2.8) leaveEye(); return; }
      if (won) return;
      const d = view.position.distanceTo(S.eye);
      const score = 0.65 * Math.exp(-d / 6) + 0.35 * Math.max(0, 1 - d / 80);
      best = Math.max(best, score);
      $('meter-bar').style.width = `${(score * 100).toFixed(1)}%`;
      $('meter-val').textContent = `${Math.round(score * 100)}%`;
      sound.proximity(score);
      if (d < 1.3 && !tween) win();
    },
    exit() { sound.clock(false); showFrame(false); scene.remove(S.root); S.root.traverse((m) => m.geometry?.dispose()); $('meter').classList.add('hidden'); },
  };
}

/* ---------- 進みぐあい（一枚ずつ解いていく） ---------- */
LEVELS.forEach((m, i) => { m.no = i + 1; m.index = i; });
let unlockAll = false;
// web-only:start
unlockAll = new URLSearchParams(location.search).has('unlock'); // デバッグ用：?unlock で全部の絵を解放
// web-only:end
let cleared = new Set();
try { cleared = new Set(JSON.parse(localStorage.getItem('gogh-cleared') || '[]')); } catch { /* 保存できない環境 */ }
const saveCleared = () => { try { localStorage.setItem('gogh-cleared', JSON.stringify([...cleared])); } catch { /* 保存できない環境 */ } };
const isOpen = (i) => unlockAll || i === 0 || cleared.has(LEVELS[i - 1].key);
const nextLevel = () => LEVELS.find((m, i) => isOpen(i) && !cleared.has(m.key)) ?? null;

function showWin(meta, text) {
  const first = !cleared.has(meta.key);
  cleared.add(meta.key); saveCleared();
  const nx = LEVELS[meta.index + 1];
  $('win-title').textContent = t('winTitle', { t: ttitle(meta) });
  $('win-text').textContent = text + (first && nx ? t('unlockedNext', { t: ttitle(nx) }) : '') + (!nx ? t('allDone') : '');
  $('win-next').classList.toggle('hidden', !nx);
  setupShare(meta);
  $('win').classList.remove('hidden');
  syncBanner();
}

/* ---------- 広告の出しどころ ---------- */
// バナーはギャラリー（トップ）と結果画面だけ。プレイ中は出さない
function syncBanner() {
  Ads.setBanner(['menu', 'win', 'pause'].some((id) => !$(id).classList.contains('hidden')));
}
/* ---------- 一時停止 ---------- */
const isPaused = () => !$('pause').classList.contains('hidden');
function pauseGame() {
  if (!level || isPaused() || $('hud').classList.contains('hidden') || !$('win').classList.contains('hidden')) return;
  closeCheat();
  level.pause?.();
  $('pause').classList.remove('hidden');
  syncBanner();
}
// 再開するときも全画面広告（広告の基本ルール）
function resumeGame() {
  if (!isPaused()) return;
  withAd(() => { $('pause').classList.add('hidden'); level?.resume?.(); syncBanner(); });
}
// 別のアプリに切り替えたら、自動で一時停止して保存する
document.addEventListener('visibilitychange', () => { if (document.hidden && !Ads.showing && !adBusy) pauseGame(); });
// 全画面広告：絵を始めるとき・ギャラリーへ戻るとき・もう一度／次の絵へ進むとき、毎回出す
let adBusy = false;
async function withAd(fn) {
  if (adBusy) return;
  adBusy = true;
  try { await Ads.showInterstitial(3000); } finally { adBusy = false; }
  fn();
}
const play = (key) => withAd(() => start(key));
const backToMenu = () => withAd(toMenu);
$('btn-pause').onclick = pauseGame;
$('pause-resume').onclick = resumeGame;
$('pause-menu').onclick = backToMenu;

// 共有するのは Web 版のゲーム（GitHub Pages）。共有文にはどの言語でも #techgym を付ける
const SHARE_URL = 'https://techgymjp.github.io/gogh/';
const SHARE_TAG = 'techgym';
let shareText = '';
function setupShare(meta) {
  const base = t('shareText', { t: ttitle(meta) }) + (cheats ? t('shareCheats', { n: cheats }) : '');
  shareText = `${base} #${SHARE_TAG}`;
  // web-only:start
  // X はハッシュタグを hashtags に渡す（本文には付けないので二重にならない）
  const u = encodeURIComponent(SHARE_URL), tx = encodeURIComponent(shareText);
  $('share-x').href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(base)}&url=${u}&hashtags=${encodeURIComponent(`ゴッホ,ClaudeCode,${SHARE_TAG}`)}`;
  $('share-fb').href = `https://www.facebook.com/sharer/sharer.php?u=${u}`;
  $('share-line').href = `https://social-plugins.line.me/lineit/share?url=${u}&text=${tx}`;
  // web-only:end
  $('share-native').classList.toggle('hidden', !navigator.share && !plugin('Share'));
}
$('share-native').onclick = () => {
  const data = { title: document.title, text: shareText, url: SHARE_URL };
  // アプリでは Android / iOS の共有メニューを出す
  const p = plugin('Share');
  (p ? p.share({ ...data, dialogTitle: t('share') }) : navigator.share?.(data))?.catch?.(() => {});
};
$('share-copy').onclick = async () => {
  try { await navigator.clipboard.writeText(`${shareText} ${SHARE_URL}`); toast(t('copied')); }
  catch { prompt('URL', SHARE_URL); }
};

const realThumbs = {};
const realThumbAsked = new Set();
/** 解放された絵のカードには、本物の絵を差し込む */
function fetchRealThumb(key) {
  if (realThumbAsked.has(key)) return;
  realThumbAsked.add(key);
  loadReal(key).then((url) => {
    if (url) { realThumbs[key] = url; if (!$('menu').classList.contains('hidden')) renderGallery(); }
    else setTimeout(() => realThumbAsked.delete(key), 20000); // 読み込めなかったら、少し後でまた試す
  });
}
function renderGallery() {
  const list = $('gallery'); list.innerHTML = '';
  const nx = nextLevel();
  $('btn-continue').textContent = nx ? `${cleared.size ? t('continue') : t('start')}: ${nx.no}. ${tq(nx)}` : t('allClear');
  $('btn-continue').disabled = !nx;
  $('progress-text').textContent = t('progress', { n: cleared.size, total: LEVELS.length });
  LEVELS.forEach((m, i) => {
    const open = isOpen(i), done = cleared.has(m.key);
    const el = document.createElement('button');
    el.className = 'lv' + (done ? ' done' : '') + (open ? '' : ' locked') + (m === nx ? ' next' : '');
    el.disabled = !open;
    const th = realThumbs[m.key] ?? thumbs[m.key];
    if (open && !realThumbs[m.key]) fetchRealThumb(m.key);
    el.innerHTML = `<div class="lv-thumb" style="aspect-ratio:${m.size[1]}/${m.size[0]};${th && open ? `background-image:url(${th})` : ''}">${open ? (th ? '' : `<span>${m.no}</span>`) : '<span>🔒</span>'}</div>
      <div class="lv-body"><small>${m.no} ・ ${ttier(tierOf(i))} ・ ${t('pieces', { n: m.pieces })}</small><b>${open ? ttitle(m) : '？？？'}</b><small>${open ? t('year', { y: m.year }) : t('locked')}${done ? ' ・ ' + t('restored') : ''}</small></div>`;
    if (open) el.addEventListener('click', () => { sound.unlock(); sound.sfx('click'); play(m.key); });
    list.appendChild(el);
  });
}

async function start(key) {
  sound.unlock(); // 音はページを開いたときに準備済み。ここで鳴らせる状態にする
  // すぐに読み込み画面へ切り替える（前の結果画面やギャラリーを出したまま待たせない）
  $('win').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('pause').classList.add('hidden');
  syncBanner();
  const meta0 = LEVELS.find((m) => m.key === key);
  showLoading(true, t('loadingPaint', { t: ttitle(meta0) }));
  // この絵の曲がまだ録音中なら少しだけ待つ（長くかかるときは先に始め、曲はできしだいフェードインする）
  if (sound.trackReady && !sound.buffers?.[meta0.music]) {
    showLoading(true, t('loadingSound'));
    await Promise.race([sound.need(meta0.music), new Promise((r) => setTimeout(r, 1500))]);
  }
  level?.exit?.();
  level = null;
  const meta = LEVELS.find((m) => m.key === key);
  $('win').classList.add('hidden');
  $('menu').classList.add('hidden');
  syncBanner();
  cheats = 0; cheatLong = 0;
  loadReal(key);
  sound.play(meta.music);
  try {
    if (meta.type === 'starry') level = starryLevel(await loadStarry(), meta);
    else level = placeLevel(await loadPlace(meta), meta);
    level.name = key; level.meta = meta;
    $('hud').classList.remove('hidden');
  } catch (err) {
    console.error(err);
    showLoading(true, t('loadFail') + err.message);
  }
}
function toMenu() {
  level?.exit?.(); level = null;
  scene = new THREE.Scene();
  $('hud').classList.add('hidden'); $('win').classList.add('hidden'); $('pause').classList.add('hidden');
  renderGallery();
  $('menu').classList.remove('hidden');
  syncBanner();
  sound.play('menu');
}

/* ---------- ことば ---------- */
function applyLang() {
  document.title = t('pageTitle');
  document.documentElement.lang = getLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  // 言語は多いので、選択リストで切り替える
  const box = $('langs'); box.innerHTML = '';
  const sel = document.createElement('select'); sel.className = 'lang-select'; sel.setAttribute('aria-label', 'Language');
  for (const [code, label] of LANGS) { const o = document.createElement('option'); o.value = code; o.textContent = label; o.selected = code === getLang(); sel.appendChild(o); }
  sel.onchange = () => { setLang(sel.value); applyLang(); sound.sfx('click'); };
  box.appendChild(sel);
  if (Orient) {
    const r = document.createElement('button'); r.id = 'btn-rotate'; r.className = 'btn';
    r.onclick = () => { toggleOrient(); sound.sfx('click'); };
    box.appendChild(r);
    renderOrientButtons();
  }
  $('privacy-link').href = getLang() === 'ja' ? 'https://techgym.jp/privacy-policy/' : 'https://techgym.jp/privacy-policy-en/';
  renderMute();
  renderGallery();
}
applyLang();
$('btn-continue').addEventListener('click', () => { const nx = nextLevel(); if (nx) { sound.unlock(); play(nx.key); } });
document.querySelectorAll('.btn').forEach((b) => b.addEventListener('click', () => sound.sfx('click')));
sound.want = 'menu';
$('btn-cheat').onclick = cheat;
$('btn-menu').onclick = backToMenu;
$('btn-eye').onclick = () => level?.eye?.();
$('btn-hint').onclick = () => level?.hint?.();
$('win-menu').onclick = backToMenu;
$('win-again').onclick = () => play(level?.name ?? LEVELS[0].key);
$('win-next').onclick = () => { const nx = LEVELS[(level?.meta?.index ?? -1) + 1]; if (nx) play(nx.key); };
$('win-look').onclick = () => { level?.look?.(); syncBanner(); };

// タイトル画面：ビルド番号・広告の設定（EU など同意が必要な地域だけ）
if (window.APP_VERSION && window.APP_VERSION !== 'dev') $('build-info').textContent = window.APP_VERSION;
Ads.initDone.then(() => { if (Ads.privacyOptionsRequired) $('ad-privacy').hidden = false; });
$('ad-privacy-link').addEventListener('click', (e) => { e.preventDefault(); Ads.showPrivacyOptions(); });
syncBanner();

// 戻るボタン（Android）：ギャラリーではアプリを終了、結果画面ではギャラリーへ、プレイ中は一時停止（もう一度で再開）
plugin('App')?.addListener('backButton', () => {
  if (Ads.showing || adBusy) return;
  if (!$('cheat').classList.contains('hidden')) { closeCheat(); return; }
  if (!$('menu').classList.contains('hidden')) { plugin('App').exitApp(); return; }
  if (!$('win').classList.contains('hidden')) { backToMenu(); return; }
  if (isPaused()) { resumeGame(); return; }
  pauseGame(); // プレイ中は一時停止
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  view.aspect = innerWidth / innerHeight; view.updateProjectionMatrix();
  level?.resize?.();
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  stepTween(dt);
  if (controls.enabled && !tween) controls.update();
  let hold = false;
  // web-only:start
  hold = !!window.__goghHold; // 撮影用：場面を止めたまま描く
  // web-only:end
  if (!hold) level?.update?.(dt, t);
  renderer.render(scene, view);
});

// web-only:start
// デバッグ・テスト用
window.__gogh = { start, get level() { return level; }, get moving() { return !!tween; }, view, controls, THREE, setLang: (l) => { setLang(l); applyLang(); }, t, ttitle, tq, setupShare };
// web-only:end
