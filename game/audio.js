// Audio game: musik rekaman (CC0) dan efek pendek yang sudah dirender ke file.
//
// Kenapa bukan sintesis real-time lagi: versi sebelumnya membuat puluhan oscillator,
// filter, panner, dan reverb konvolusi tiap detik. Di HP, thread audio kehabisan waktu
// (buffer underrun) saat GPU dan JavaScript sibuk, hasilnya bunyi kresek. Sekarang setiap
// bunyi = satu AudioBufferSourceNode yang memutar data jadi; beban thread audio hampir nol.
//
// Jam ketukan: posisi ketukan musik dipetakan ke performance.now() lewat
// AudioContext.getOutputTimestamp(), jadi game, gambar, dan suara memakai jam yang sama.
import { TRACKS, beatLen, bufferTimeOfBeat, loopPoints } from "./music.js";

const SOUNDS = {
  tik: "audio/tik.wav", // ketukan pemandu
  langkah: "audio/langkah.wav",
  oke: "audio/oke.wav",
  pas: "audio/pas.wav",
  meleset: "audio/meleset.wav",
  kesandung: "audio/kesandung.wav",
  klik: "audio/klik.wav",
  hitung: "audio/hitung.wav",
  mulai: "audio/mulai.wav",
  kalah: "audio/kalah.wav",
  riuh: "audio/riuh.mp3",
  sorak: "audio/sorak-pendek.mp3",
  sorakMenang: "audio/sorak-menang.mp3",
};

let ctx = null;
let bus = null;
const buffers = {};
let loading = null;
let enabled = true;
let musicOn = true;
let musicForced = false;
let crowd = null;

function createContext() {
  if (ctx) return ctx;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  // "playback" = buffer keluaran lebih besar: tahan terhadap HP yang sedang sibuk (tidak kresek).
  // Jeda tambahannya dihitung lewat getOutputTimestamp + kalibrasi.
  ctx = new C({ latencyHint: "playback" });
  const limiter = ctx.createDynamicsCompressor(); // pengaman saja: aset sudah dinormalisasi
  limiter.threshold.value = -3;
  limiter.knee.value = 6;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.25;
  limiter.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(limiter);
  const sfxBus = ctx.createGain();
  sfxBus.gain.value = enabled ? 0.8 : 0;
  sfxBus.connect(master);
  const musicBus = ctx.createGain();
  musicBus.gain.value = musicOn ? 0.75 : 0;
  const musicLP = ctx.createBiquadFilter();
  musicLP.type = "lowpass";
  musicLP.frequency.value = 20000;
  musicLP.Q.value = 0.7;
  musicBus.connect(musicLP).connect(master);
  bus = { master, sfxBus, musicBus, musicLP };
  loadAll();
  return ctx;
}

function loadAll() {
  if (loading) return loading;
  const all = { ...SOUNDS };
  for (const [k, t] of Object.entries(TRACKS)) all["track:" + k] = t.url;
  loading = Promise.all(
    Object.entries(all).map(async ([k, url]) => {
      try {
        const ab = await (await fetch(url)).arrayBuffer();
        buffers[k] = await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
      } catch {
        // satu file gagal: bunyi itu saja yang hilang
      }
    }),
  );
  return loading;
}

const running = () => ctx && ctx.state === "running";

// Waktu AudioContext yang terdengar di speaker pada performance.now() = perfMs, dan sebaliknya.
function ctxAtPerf(perfMs) {
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  return ctx.currentTime + (perfMs - performance.now()) / 1000 - (ctx.outputLatency || ctx.baseLatency || 0);
}
function perfAtCtx(t) {
  return performance.now() + (t - ctxAtPerf(performance.now())) * 1000;
}

function play(name, { when = 0, gain = 1, rate = 1, dest = null } = {}) {
  if (!running() || !buffers[name]) return null;
  const src = ctx.createBufferSource();
  src.buffer = buffers[name];
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(dest || bus.sfxBus);
  src.start(Math.max(ctx.currentTime, when));
  return src;
}

// ---------- musik ----------
const music = {
  cur: null, // { name, track, src, g, t0 } t0 = waktu context ketukan 0
  get current() {
    return this.cur ? this.cur.name : null;
  },
  get ready() {
    return running();
  },
  // Mulai lagu dari ketukan `beat` (0 = awal loop) pada waktu context `at`.
  play(name, { delay = 0.08, beat = 0, fadeIn = 0.04 } = {}) {
    if (!running()) return false;
    const key = "track:" + name;
    if (!buffers[key]) return false;
    this.stop(0.35);
    const track = TRACKS[name];
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffers[key];
    src.loop = true;
    const lp = loopPoints(track);
    src.loopStart = lp.start;
    src.loopEnd = lp.end;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(track.gain, at + fadeIn);
    src.connect(g).connect(bus.musicBus);
    src.start(at, bufferTimeOfBeat(track, beat));
    bus.musicLP.frequency.cancelScheduledValues(ctx.currentTime);
    bus.musicLP.frequency.setValueAtTime(20000, ctx.currentTime);
    this.cur = { name, track, src, g, t0: at - beat * beatLen(track), slow: false };
    return true;
  },
  stop(fade = 0.5) {
    const c = this.cur;
    if (!c) return;
    const t = ctx.currentTime;
    c.g.gain.cancelScheduledValues(t);
    c.g.gain.setValueAtTime(c.g.gain.value, t);
    c.g.gain.linearRampToValueAtTime(0, t + fade);
    c.src.stop(t + fade + 0.05);
    this.cur = null;
  },
  // Jam ketukan lagu yang sedang diputar, dalam performance.now() (ms) saat terdengar.
  perfAtBeat(b) {
    const c = this.cur;
    return c ? perfAtCtx(c.t0 + b * beatLen(c.track)) : null;
  },
  ctxAtBeat(b) {
    const c = this.cur;
    return c ? c.t0 + b * beatLen(c.track) : null;
  },
  // Slow-mo menjelang finis: lagu melambat seperti pita kaset + teredam.
  slowmo() {
    const c = this.cur;
    if (!c || c.slow) return;
    c.slow = true;
    const t = ctx.currentTime;
    c.src.playbackRate.setValueAtTime(1, t);
    c.src.playbackRate.linearRampToValueAtTime(0.72, t + 0.45);
    bus.musicLP.frequency.setValueAtTime(20000, t);
    bus.musicLP.frequency.exponentialRampToValueAtTime(900, t + 0.35);
  },
};

function applyMusicGain() {
  if (bus) bus.musicBus.gain.setTargetAtTime(musicOn || musicForced ? 0.75 : 0, ctx.currentTime, 0.05);
}

export { music };

export const sfx = {
  // Sentuhan pertama: buat/aktifkan AudioContext (aturan autoplay browser).
  unlock() {
    if (!createContext()) return;
    if (ctx.state === "suspended") ctx.resume();
  },
  // Muat file sejak awal (konteks boleh dibuat sebelum sentuhan; statusnya "suspended").
  preload() {
    createContext();
  },
  setEnabled(v) {
    enabled = v;
    if (bus) bus.sfxBus.gain.setTargetAtTime(v ? 0.8 : 0, ctx.currentTime, 0.05);
  },
  setMusic(v) {
    musicOn = v;
    applyMusicGain();
  },
  forceMusic(v) {
    musicForced = v;
    applyMusicGain();
  },
  get enabled() {
    return enabled;
  },
  get music() {
    return running() ? music : null;
  },
  // Jadwalkan bunyi pada waktu context tertentu (null = sekarang). Mengembalikan node (bisa di-stop).
  at(name, when, opts = {}) {
    return play(name, { ...opts, when: when ?? 0 });
  },
  tick(when, gain) {
    return play("tik", { when, gain });
  },
  // riuh penonton: satu loop rekaman, volume mengikuti semangat penonton (0..1)
  crowdLevel(level) {
    if (!running() || !buffers.riuh) return;
    if (!crowd) {
      const src = ctx.createBufferSource();
      src.buffer = buffers.riuh;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(bus.sfxBus);
      src.start();
      crowd = { g, v: -1 };
    }
    const v = 0.12 + level * 0.4;
    if (Math.abs(crowd.v - v) < 0.01) return;
    crowd.v = v;
    crowd.g.gain.setTargetAtTime(v, ctx.currentTime, 0.4);
  },
  step(loud = 1) {
    play("langkah", { gain: 0.35 * loud, rate: 0.92 + Math.random() * 0.16 });
  },
  judge(kind) {
    if (kind === "perfect") play("oke", { gain: 0.5, rate: 1.25 });
    else if (kind === "good") play("oke", { gain: 0.32, rate: 0.95 });
    else if (kind === "miss") play("meleset", { gain: 0.35 });
    else if (kind === "stumble") play("kesandung", { gain: 0.6 });
  },
  gas() {
    play("mulai", { gain: 0.3, rate: 0.7 });
  },
  falseStart() {
    play("meleset", { gain: 0.6, rate: 0.8 });
    play("sorak", { gain: 0.5, rate: 0.85 });
  },
  roar() {
    play("sorak", { gain: 0.8 });
  },
  win() {
    play("pas", { gain: 0.6 });
    play("sorakMenang", { gain: 0.9 });
  },
  lose() {
    play("kalah", { gain: 0.6 });
    play("sorak", { gain: 0.35, rate: 0.8 });
  },
  click() {
    play("klik", { gain: 0.6 });
  },
};
