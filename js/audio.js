// サウンド：すべて Web Audio で合成（音声ファイルなし）。
// 昼＝プロヴァンスのミュゼット・ワルツ（アコーディオン＋ガルーベ風の笛＋タンブーラン）
// 夜＝同じ旋律のゆるやかな変奏（笛＋ハープ）と鈴虫・夜風

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// 16小節のワルツ（D長調・オリジナル）。[midi, 拍数]、null は休符
const MELODY = [
  [[66, 1], [64, 0.5], [66, 0.5], [69, 1]],
  [[74, 2], [73, 0.5], [71, 0.5]],
  [[69, 1], [67, 0.5], [69, 0.5], [73, 1]],
  [[76, 2], [null, 1]],
  [[76, 1], [78, 0.5], [76, 0.5], [73, 1]],
  [[71, 1], [69, 1], [67, 1]],
  [[66, 1], [69, 1], [74, 1]],
  [[74, 2], [null, 1]],
  [[78, 1], [76, 0.5], [78, 0.5], [81, 1]],
  [[78, 1], [74, 1], [72, 1]],
  [[71, 1], [74, 0.5], [71, 0.5], [67, 1]],
  [[71, 2], [69, 1]],
  [[66, 1], [69, 0.5], [74, 0.5], [78, 1]],
  [[76, 1], [73, 1], [69, 1]],
  [[71, 1], [73, 1], [76, 1]],
  [[74, 2], [null, 1]],
];
const CH = {
  D: { root: 50, alt: 45, notes: [62, 66, 69] },
  A7: { root: 45, alt: 40, notes: [61, 64, 67] },
  D7: { root: 50, alt: 45, notes: [60, 66, 69] },
  G: { root: 43, alt: 50, notes: [62, 67, 71] },
};
const CHORDS = ['D', 'D', 'A7', 'A7', 'A7', 'A7', 'D', 'D', 'D', 'D7', 'G', 'G', 'D', 'A7', 'A7', 'D'];

class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('gogh-muted') === '1'; } catch { /* 保存できない環境 */ }
    this.want = 'day';
    this.track = null;
    this.prox = null;
  }

  /** ユーザー操作の中で呼ぶ（ブラウザの自動再生制限） */
  /** ページを開いた時点で、音の部品（残響・ノイズ）を作っておく（まだ鳴らさない） */
  prepare() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // 再生用のバッファを大きめにとる（スマホで 3D の読み込みなどが重いときも、音が途切れにくい）
    let c;
    try { c = new AC({ latencyHint: 'playback' }); } catch { c = new AC(); }
    this.ctx = c;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp).connect(c.destination);
    // 残響（生成したインパルス応答）
    this.verb = c.createConvolver();
    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    this.verb.buffer = ir;
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.32;
    this.verbIn.connect(this.verb).connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.75;
    this.sfxBus.connect(this.master); this.sfxBus.connect(this.verbIn);
    // ノイズ素材
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.buffers = {};
    // BGM は 1 曲ずつ録音する。いま必要な曲（need で指定）から先に作り、遊ぶのは待たせない
    this.trackReady = {};
    this.queue = ['menu', 'day', 'night'];
    for (const name of this.queue) this.trackReady[name] = new Promise((res) => { (this.resolvers ??= {})[name] = res; });
    this.ready = (async () => {
      while (this.queue.length) {
        const name = this.queue.shift();
        await new Promise((r) => setTimeout(r, 0)); // 描画や操作に順番を譲る
        try { this.buffers[name] = await this.renderTrack(name); } catch (e) { console.warn('BGM render failed', name, e); }
        this.resolvers[name]();
      }
      this.loaded = true;
    })();
  }

  /** この曲を先に録音する（まだなら順番を前に出す） */
  need(name) {
    const i = this.queue?.indexOf(name) ?? -1;
    if (i > 0) { this.queue.splice(i, 1); this.queue.unshift(name); }
    return this.trackReady?.[name] ?? Promise.resolve();
  }

  /** BGMを1周分（16小節×2回）あらかじめ録音してバッファにする。終わりの余韻は頭に重ねて継ぎ目なくループ */
  async renderTrack(name) {
    const bpm = name === 'night' ? 76 : 138, sb = 60 / bpm, beats = 96, loop = beats * sb, tail = 3.5;
    // 録音は 22.05kHz で行う（スマホでも数秒で終わるように。再生時に自動で変換される）
    const sr = 22050, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OAC(1, Math.ceil((loop + tail) * sr), sr);
    const r = Object.create(this); r.ctx = oc;
    const music = oc.createGain(); music.connect(oc.destination);
    const tr = { name, music, bus: music, pass: 0 };
    const make = (b0) => {
      for (let b = b0; b < Math.min(beats, b0 + 3); b++) {
        const bar = Math.floor(b / 3) % 16, inBar = b % 3; tr.pass = Math.floor(b / 48);
        if (name === 'night') r.nightBeat(tr, b * sb, bar, inBar, sb); else r.dayBeat(tr, b * sb, bar, inBar, sb);
      }
    };
    // 音符は鳴る直前に作る（最初に全部作ると、まだ鳴らない音のフィルターまで曲の最初から計算されて、とても遅くなる）
    make(0);
    for (let b0 = 3; b0 < beats; b0 += 3) {
      const at = Math.floor(Math.max(0, b0 * sb - 0.1) * sr / 128) * 128 / sr;
      oc.suspend(at).then(() => { make(b0); oc.resume(); });
    }
    const buf = await oc.startRendering();
    const d = buf.getChannelData(0), L = Math.floor(loop * sr);
    for (let i = 0; i < d.length - L; i++) d[i] += d[L + i];
    const out = this.ctx.createBuffer(1, L, sr); out.getChannelData(0).set(d.subarray(0, L));
    return out;
  }

  /** 最初のタップで鳴らし始める（ブラウザの自動再生の決まり） */
  unlock() {
    this.prepare();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended' && !this.held) this.ctx.resume();
    if (this.started) return;
    this.started = true;
    this.watchVisibility();
    this.play(this.want, true);
    if (this.clockOn) { this.clockOn = false; this.clock(true); }
  }

  watchVisibility() {
    if (this.visWatch) return; this.visWatch = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else if (this.started && !this.held) this.ctx.resume();
    });
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('gogh-muted', m ? '1' : '0'); } catch { /* 保存できない環境 */ }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.1);
  }

  /* ---------- 楽器 ---------- */
  env(g, t, a, peak, dur, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  osc(type, f, t, dur, out) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f;
    o.connect(out); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  noiseSrc(t, dur, out) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return s;
  }
  filter(type, f, q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

  /** ミュゼット調律のアコーディオン（3枚のリードをわずかにずらす） */
  accordion(out, t, m, dur, vol, bright = 2400) {
    const g = this.ctx.createGain(), lp = this.filter('lowpass', bright, 0.8);
    lp.connect(g).connect(out);
    this.env(g, t, 0.035, vol, dur, 0.08);
    for (const c of [-11, 0, 12]) this.osc('sawtooth', mtof(m) * 2 ** (c / 1200), t, dur, lp);
  }
  /** ガルーベ（プロヴァンスの縦笛）風：息の音＋ビブラート */
  fife(out, t, m, dur, vol) {
    const c = this.ctx, g = c.createGain();
    g.connect(out);
    this.env(g, t, 0.04, vol, dur, 0.1);
    const o = this.osc('triangle', mtof(m), t, dur, g);
    const o2 = this.osc('sine', mtof(m) * 2, t, dur, (() => { const h = c.createGain(); h.gain.value = 0.25; h.connect(g); return h; })());
    const lfo = c.createOscillator(), ld = c.createGain();
    lfo.frequency.value = 5.6; ld.gain.setValueAtTime(0, t); ld.gain.linearRampToValueAtTime(mtof(m) * 0.006, t + Math.min(0.25, dur));
    lfo.connect(ld); ld.connect(o.frequency); ld.connect(o2.frequency);
    lfo.start(t); lfo.stop(t + dur + 0.05);
    const bg = c.createGain(), bp = this.filter('bandpass', mtof(m) * 2, 2);
    bp.connect(bg).connect(out);
    bg.gain.setValueAtTime(vol * 0.5, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    this.noiseSrc(t, 0.1, bp);
  }
  /** ハープの撥弦 */
  pluck(out, t, m, vol, decay = 1.4) {
    const g = this.ctx.createGain(); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    this.osc('triangle', mtof(m), t, decay, g);
    const h = this.ctx.createGain(); h.gain.value = 0.3; h.connect(g);
    this.osc('sine', mtof(m) * 2, t, decay * 0.5, h);
  }
  /** タンブーラン（長い胴の太鼓、響き線つき） */
  tabor(out, t, vol) {
    const c = this.ctx, g = c.createGain(); g.connect(out);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    const o = this.osc('sine', 120, t, 0.35, g);
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.2);
    const ng = c.createGain(), hp = this.filter('bandpass', 1800, 0.8);
    hp.connect(ng).connect(out);
    ng.gain.setValueAtTime(vol * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    this.noiseSrc(t, 0.18, hp);
  }

  /* ---------- 曲と環境音 ---------- */
  play(name, immediate = false) {
    this.want = name;
    if (!this.ctx || !this.started || (this.track && this.track.name === name)) return;
    const c = this.ctx, now = c.currentTime;
    if (this.track) {
      const old = this.track;
      old.dead = true;
      // 予定済みの音量変化（フェードイン）を取り消してからフェードアウト。止める時刻も音の時計で予約する
      //（重い処理でタイマーが遅れても、前の曲が鳴り残らない）
      old.bus.gain.cancelScheduledValues(now);
      old.bus.gain.setValueAtTime(old.bus.gain.value, now);
      old.bus.gain.linearRampToValueAtTime(0.0001, now + 1.2);
      old.nodes.forEach((n) => { try { n.stop(now + 1.3); } catch { /* 停止済み */ } });
      setTimeout(() => { try { old.bus.disconnect(); } catch { /* 切断済み */ } }, 3000);
    }
    const bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.setTargetAtTime(1, now + (immediate ? 0 : 0.6), 0.6);
    bus.connect(this.master);
    const send = c.createGain(); send.gain.value = name === 'night' ? 0.9 : 0.45; bus.connect(send).connect(this.verbIn);
    const tr = { name, bus, nodes: [], beat: 0, next: now + 0.3, pass: 0 };
    tr.bpm = name === 'night' ? 76 : 138;
    tr.music = c.createGain(); tr.music.gain.value = name === 'menu' ? 0.32 : 0.42; tr.music.connect(bus);
    this.prox = null;
    if (name === 'night') this.nightAmbience(tr); // 昼は音楽だけ
    const startBuf = () => {
      const buf = this.buffers?.[name];
      if (this.track !== tr || tr.dead || tr.src || !buf) return; // 同じ曲を二重に鳴らさない
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(tr.music);
      src.start(c.currentTime + 0.05); tr.nodes.push(src); tr.src = src;
    };
    this.track = tr;
    if (this.buffers?.[name]) startBuf(); else this.need(name).then(startBuf);
  }

  schedule(tr) {
    const c = this.ctx, sb = 60 / tr.bpm;
    while (tr.next < c.currentTime + 0.8) {
      const bar = Math.floor(tr.beat / 3) % 16, inBar = tr.beat % 3;
      if (tr.beat > 0 && tr.beat % 48 === 0) tr.pass++;
      if (tr.name === 'night') this.nightBeat(tr, tr.next, bar, inBar, sb);
      else this.dayBeat(tr, tr.next, bar, inBar, sb);
      tr.beat++; tr.next += sb;
    }
  }

  melodyAt(bar, inBar) {
    // この拍で始まる音を返す
    let pos = 0; const out = [];
    for (const [m, d] of MELODY[bar]) { if (pos >= inBar && pos < inBar + 1 && m) out.push([m, pos - inBar, d]); pos += d; }
    return out;
  }

  dayBeat(tr, t, bar, inBar, sb) {
    const ch = CH[CHORDS[bar]], out = tr.music;
    const swing = (o) => o * sb; // 3/4 なので素直に
    if (inBar === 0) {
      this.accordion(out, t, (bar % 2 ? ch.alt : ch.root), sb * 0.85, 0.11, 700);
      if (tr.name !== 'menu' && (bar % 4 === 0 || bar % 4 === 2)) this.tabor(out, t, 0.12);
    } else {
      this.accordion(out, t, ch.notes[0], sb * 0.5, 0.045, 1500);
      this.accordion(out, t, ch.notes[1], sb * 0.5, 0.045, 1500);
      this.accordion(out, t, ch.notes[2], sb * 0.5, 0.045, 1500);
      if (tr.name !== 'menu' && inBar === 2 && bar % 4 === 3) this.tabor(out, t + sb * 0.5, 0.06);
    }
    // 1回目：アコーディオン、2回目：笛が1オクターブ上で歌い、アコーディオンは休む
    const lead = tr.pass % 2 === 0;
    for (const [m, off, d] of this.melodyAt(bar, inBar)) {
      if (lead) this.accordion(out, t + swing(off), m, d * sb * 0.95, 0.075, 2600);
      else this.fife(out, t + swing(off), m + 12, d * sb * 0.92, 0.07);
    }
  }

  nightBeat(tr, t, bar, inBar, sb) {
    const ch = CH[CHORDS[bar]], out = tr.music;
    // ハープのアルペジオ（1拍を2つに割る）
    const arp = [ch.root + 12, ch.notes[0], ch.notes[1], ch.notes[2], ch.notes[1] + 12, ch.notes[0] + 12];
    for (let k = 0; k < 2; k++) this.pluck(out, t + k * sb / 2, arp[inBar * 2 + k] - 12, 0.05, 2.2);
    if (inBar === 0) this.pluck(out, t, ch.root - 12, 0.07, 3);
    // 旋律は2回目から、笛でそっと
    if (tr.pass % 2 === 1) for (const [m, off, d] of this.melodyAt(bar, inBar)) this.fife(out, t + off * sb, m, d * sb * 0.95, 0.05);
    // 鈴虫
    if (Math.random() < 0.55) this.cricket(tr.bus, t + Math.random() * sb);
  }

  cricket(out, t) {
    const c = this.ctx, f = 4200 + Math.random() * 700, n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const g = c.createGain(); g.connect(out);
      const tt = t + i * 0.07;
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.012, tt + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.045);
      this.osc('sine', f, tt, 0.05, g);
    }
  }

  nightAmbience(tr) {
    // 夜風
    const c = this.ctx, now = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const lp = this.filter('lowpass', 380, 0.5), g = c.createGain(); g.gain.value = 0.05;
    const l = c.createOscillator(); l.frequency.value = 0.07; const ld = c.createGain(); ld.gain.value = 0.035;
    l.connect(ld).connect(g.gain);
    src.connect(lp).connect(g).connect(tr.bus);
    // 絵に近づくと強まる響き（Dの和音のパッド）
    const pad = c.createGain(); pad.gain.value = 0; pad.connect(tr.bus); pad.connect(this.verbIn);
    const pf = this.filter('lowpass', 500, 1); pf.connect(pad);
    for (const m of [62, 69, 74, 78, 81]) for (const d of [-4, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m) * 2 ** (d / 1200); o.connect(pf); o.start(now); tr.nodes.push(o); }
    this.prox = { pad, pf };
    for (const n of [src, l]) { n.start(now); tr.nodes.push(n); }
  }

  /** 古時計の振り子：1秒ごとに「チッ」「タッ」 */
  clock(on) {
    this.clockOn = on;
    if (!on) { clearInterval(this.clockTimer); this.clockTimer = null; return; }
    if (!this.ctx || !this.started || this.clockTimer) return;
    let next = this.ctx.currentTime + 0.1, k = 0;
    this.clockTimer = setInterval(() => {
      if (next < this.ctx.currentTime) next = this.ctx.currentTime + 0.05;
      while (next < this.ctx.currentTime + 1.2) { if (!this.muted) this.ambient(next, k++); next += 1.1; }
    }, 100);
  }
  /** 解いている間の環境音：昼は野の小鳥のさえずり、夜はふくろうと遠くの鈴の音（ときどき、まばらに） */
  ambient(t, k) {
    const c = this.ctx, out = this.sfxBus, night = this.track?.name === 'night';
    const tone = (t0, f0, f1, d, v, type = 'sine') => {
      const g = c.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(v, t0 + Math.min(0.02, d * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      const o = this.osc(type, f0, t0, d, g); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + d);
    };
    if (!night) {
      if (Math.random() < 0.45) { // 小鳥：短いさえずりを2〜6回
        const base = 2600 + Math.random() * 1800, n = 2 + ((Math.random() * 5) | 0), t0 = t + Math.random() * 0.8;
        for (let i = 0; i < n; i++) { const f = base * (1 + (Math.random() - 0.5) * 0.25); tone(t0 + i * (0.09 + Math.random() * 0.05), f, f * (Math.random() < 0.5 ? 1.35 : 0.75), 0.07, 0.035); }
      }
      if (k % 9 === 4) { // 遠くのもう一羽（長めのさえずり）
        const t0 = t + 0.3; for (let i = 0; i < 3; i++) tone(t0 + i * 0.22, 1900 + i * 120, 2900, 0.18, 0.02);
      }
    } else {
      if (k % 11 === 3) { const t0 = t + 0.2; tone(t0, 420, 380, 0.45, 0.06); tone(t0 + 0.6, 400, 360, 0.7, 0.05); } // ふくろう「ホー、ホー」
      if (Math.random() < 0.18) { const m = [74, 78, 81, 86][(Math.random() * 4) | 0]; this.pluck(this.verbIn, t + Math.random() * 0.8, m + 12, 0.025, 2.5); } // 風に揺れる小さな鈴
    }
  }

  tick(t, tock) {
    // 古時計（ホールクロック）：脱進機の金属の「カチッ」＋長い木の箱の「コトン」という胴鳴り＋箱の中の残響
    const c = this.ctx, out = this.sfxBus;
    const bus = c.createGain(); bus.gain.value = 1.6; bus.connect(out);
    const wet = c.createGain(); wet.gain.value = 0.55; bus.connect(wet).connect(this.verbIn);
    // 1) 脱進機の爪が当たる金属音（チク／タク で高さを変える）
    const hp = this.filter('bandpass', tock ? 2300 : 3100, 4), ng = c.createGain();
    hp.connect(ng).connect(bus);
    ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.9, t + 0.002); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    this.noiseSrc(t, 0.04, hp);
    for (const [f, v, d] of [[tock ? 2450 : 3250, 0.09, 0.06], [tock ? 3900 : 4700, 0.04, 0.035], [tock ? 1050 : 1250, 0.12, 0.07]]) {
      const og = c.createGain(); og.connect(bus);
      og.gain.setValueAtTime(v, t); og.gain.exponentialRampToValueAtTime(0.0001, t + d);
      this.osc('triangle', f, t, d, og);
    }
    // 2) 木の箱の胴鳴り（低く、少し長く）
    const lp = this.filter('lowpass', 700, 1.5), wg = c.createGain();
    lp.connect(wg).connect(bus);
    wg.gain.setValueAtTime(0.0001, t); wg.gain.linearRampToValueAtTime(0.35, t + 0.004); wg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    this.noiseSrc(t, 0.1, lp);
    for (const [f, v, d] of [[tock ? 150 : 185, 0.22, 0.22], [tock ? 310 : 370, 0.1, 0.14], [tock ? 620 : 740, 0.04, 0.08]]) {
      const og = c.createGain(); og.connect(bus);
      og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(v, t + 0.006); og.gain.exponentialRampToValueAtTime(0.0001, t + d);
      const o = this.osc('sine', f * 1.04, t, d, og); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    }
  }

  /** 星月夜：画家の目への近さ（0〜1） */
  proximity(s) {
    if (!this.prox || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.prox.pad.gain.setTargetAtTime(0.05 * s ** 2.2, t, 0.15);
    this.prox.pf.frequency.setTargetAtTime(400 + 3200 * s ** 2, t, 0.15);
  }

  /* ---------- 効果音 ---------- */
  sfx(name) {
    if (!this.ctx || !this.started || this.muted) return;
    const c = this.ctx, t = c.currentTime + 0.01, out = this.sfxBus;
    const wood = (t0, f, vol, len = 0.09) => {
      const g = c.createGain(); g.connect(out);
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      const o = this.osc('sine', f, t0, len, g); o.frequency.exponentialRampToValueAtTime(f * 0.6, t0 + len);
      const ng = c.createGain(), bp = this.filter('bandpass', f * 2.5, 3);
      bp.connect(ng).connect(out); ng.gain.setValueAtTime(vol * 0.6, t0); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
      this.noiseSrc(t0, 0.04, bp);
    };
    const swish = (t0, dur, f0, f1, vol) => {
      const g = c.createGain(), bp = this.filter('bandpass', f0, 1.2); bp.connect(g).connect(out);
      bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      this.noiseSrc(t0, dur, bp);
    };
    switch (name) {
      case 'pick': wood(t, 820, 0.35); break; // 木の家具を持ち上げる「コトッ」
      case 'drop': wood(t, 260, 0.45, 0.16); wood(t + 0.05, 340, 0.15); break; // 床に置く「ゴトン」
      case 'hang': wood(t, 1200, 0.2, 0.05); wood(t + 0.06, 900, 0.18, 0.06); break; // 額を掛ける
      case 'rot': for (let i = 0; i < 3; i++) wood(t + i * 0.035, 1400 - i * 120, 0.12, 0.03); break; // 床をこする
      case 'snap': // ぴたり：ハープのグリッサンド＋アコーディオンの和音
        [62, 66, 69, 74, 78].forEach((m, i) => this.pluck(out, t + i * 0.045, m + 12, 0.12, 1.6));
        for (const m of [62, 66, 69]) this.accordion(out, t + 0.22, m + 12, 0.6, 0.035, 2000);
        break;
      case 'near': this.pluck(out, t, 76, 0.1, 0.8); this.pluck(out, t + 0.16, 75, 0.1, 1); break; // 惜しい（向き違い）
      case 'hint': [86, 90, 93, 98].forEach((m, i) => this.pluck(out, t + i * 0.07, m, 0.06, 1.2)); swish(t, 0.6, 3000, 8000, 0.05); break;
      case 'eye': swish(t, 0.9, 400, 2400, 0.12); this.pluck(out, t + 0.5, 81, 0.07, 1.5); break; // 視点が飛ぶ
      case 'back': swish(t, 0.7, 2400, 400, 0.1); break;
      case 'click': wood(t, 1500, 0.12, 0.04); break;
      case 'brush': swish(t, 0.18 + Math.random() * 0.15, 900 + Math.random() * 800, 2500 + Math.random() * 2000, 0.05); break; // 絵筆
      case 'win': {
        // アコーディオンの駆け上がり → 笛の終止 → タンブーラン
        [62, 66, 69, 74, 78, 81, 86].forEach((m, i) => this.accordion(out, t + i * 0.07, m, 0.18, 0.06, 3000));
        [[81, 0.6, 0.45], [79, 1.05, 0.2], [78, 1.25, 0.2], [76, 1.45, 0.25], [74, 1.7, 1.4]].forEach(([m, o, d]) => this.fife(out, t + o, m + 12, d, 0.08));
        for (const m of [50, 62, 66, 69, 74]) this.accordion(out, t + 1.7, m, 1.6, 0.04, 1800);
        [0.6, 1.05, 1.45, 1.7].forEach((o) => this.tabor(out, t + o, 0.18));
        break;
      }
      case 'bong': { // 古時計の鐘（倍音がずれた金属の響き）
        for (const [f, v, d] of [[196, 0.16, 4.5], [392, 0.1, 3.5], [466, 0.06, 3], [587, 0.06, 2.5], [784, 0.04, 2], [1046, 0.025, 1.5]]) {
          const g = c.createGain(); g.connect(out);
          g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          this.osc('sine', f, t, d, g);
        }
        break;
      }
      case 'scatter': { // ばらける：大きく吹き抜ける音＋いくつもの物が転がって落ちる音
        swish(t, 1.1, 250, 3800, 0.32); swish(t + 0.15, 0.9, 3000, 400, 0.22);
        const g0 = c.createGain(); g0.connect(out); g0.gain.setValueAtTime(0.0001, t); g0.gain.linearRampToValueAtTime(0.25, t + 0.05); g0.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        const o0 = this.osc('sine', 120, t, 0.6, g0); o0.frequency.exponentialRampToValueAtTime(55, t + 0.5);
        for (let k = 0; k < 9; k++) wood(t + 0.35 + k * 0.09 + Math.random() * 0.05, 300 + Math.random() * 700, 0.28, 0.08 + Math.random() * 0.06);
        break;
      }
      case 'winNight':
        [50, 57, 62, 66, 69, 74, 78, 81, 86, 90].forEach((m, i) => this.pluck(out, t + i * 0.06, m, 0.1, 3));
        [[78, 0.8, 0.5], [76, 1.3, 0.3], [74, 1.6, 2]].forEach(([m, o, d]) => this.fife(out, t + o, m, d, 0.07));
        break;
    }
  }
}

export const sound = new Sound();
