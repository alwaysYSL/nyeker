// Suara sintetis: efek, riuh penonton, aba-aba, dan inti audio untuk musik (music.js).
//
// Rantai: efek & musik -> master -> limiter (kompresor) -> speaker.
// Limiter mencegah bunyi pecah/kresek saat banyak suara menumpuk.
import { createMusic } from "./music.js";

let ctx = null;
let core = null;
let crowd = null;
let enabled = true;
let musicOn = true;
let musicForced = false; // kalibrasi butuh dentuman walau musik dimatikan
let music = null;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C({ latencyHint: "interactive" });
    buildCore();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function noiseBuffer(a, seconds, channels = 1) {
  const b = a.createBuffer(channels, Math.floor(a.sampleRate * seconds), a.sampleRate);
  for (let c = 0; c < channels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return b;
}

// Gema gang sempit: noise yang meluruh eksponensial, h(t) = n(t) * e^(-t/0.32) * (1 - e^(-t/0.004))
function impulse(a, seconds = 1.4) {
  const b = a.createBuffer(2, Math.floor(a.sampleRate * seconds), a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / a.sampleRate;
      lp += ((Math.random() * 2 - 1) - lp) * 0.35; // sedikit diredam supaya tidak mendesis
      d[i] = lp * Math.exp(-t / 0.32) * (1 - Math.exp(-t / 0.004));
    }
  }
  return b;
}

// Inti audio untuk konteks apa pun (juga OfflineAudioContext, untuk merekam contoh musik).
export function makeCore(ctx, { musicGain = 0.62, sfxGain = 1 } = {}) {
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -10;
  out.knee.value = 6;
  out.ratio.value = 12;
  out.attack.value = 0.002;
  out.release.value = 0.15;
  out.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(out);
  const sfxBus = ctx.createGain();
  sfxBus.gain.value = sfxGain;
  sfxBus.connect(master);
  // musik: drum tidak di-duck; bass/melodi/pad di-duck tiap dentuman kick
  const musicOut = ctx.createGain();
  musicOut.gain.value = musicGain;
  musicOut.connect(master);
  const musicLP = ctx.createBiquadFilter();
  musicLP.type = "lowpass";
  musicLP.frequency.value = 18000;
  musicLP.Q.value = 0.5;
  musicLP.connect(musicOut);
  const drums = ctx.createGain();
  drums.connect(musicLP);
  const duck = ctx.createGain();
  duck.connect(musicLP);
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx);
  const rvGain = ctx.createGain();
  rvGain.gain.value = 0.32;
  reverb.connect(rvGain).connect(musicLP);
  return { ctx, master, sfxBus, musicOut, musicLP, drums, duck, reverb, noise: noiseBuffer(ctx, 2) };
}

function buildCore() {
  core = makeCore(ctx, { musicGain: musicOn || musicForced ? 0.62 : 0, sfxGain: enabled ? 1 : 0 });
  music = createMusic(core, audioTimeAt);
}

// Waktu AudioContext yang bunyinya keluar dari speaker tepat pada waktu performance.now() = perfMs.
// getOutputTimestamp sudah memperhitungkan jeda keluaran (Chrome/Android).
export function audioTimeAt(perfMs) {
  if (!ctx) return 0;
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  return ctx.currentTime + (perfMs - performance.now()) / 1000 - (ctx.outputLatency || ctx.baseLatency || 0);
}

function ready() {
  return ctx && core && ctx.state === "running";
}

function tone({ freq, type = "triangle", start = 0, dur = 0.1, vol = 0.1, slide = 0 }) {
  const a = ac();
  if (!a || !enabled || !core) return;
  const t0 = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(core.sfxBus);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

// Potongan acak dari buffer noise bersama (tanpa alokasi buffer baru).
function burst({ dur = 0.08, vol = 0.2, freq = 900, q = 1, start = 0, attack = 0.002 }) {
  const a = ac();
  if (!a || !enabled || !core) return;
  const t0 = a.currentTime + start;
  const src = a.createBufferSource();
  src.buffer = core.noise;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + attack); // serangan halus: tidak ada klik
  g.gain.setTargetAtTime(0, t0 + attack, dur / 3);
  src.connect(f).connect(g).connect(core.sfxBus);
  src.start(t0, Math.random() * (2 - dur * 2 - 0.05), dur * 2 + 0.05);
}

// Sorakan "wuuu": beberapa suara gergaji dengan vibrato, naik nadanya, lewat filter formant vokal "u".
function cheer({ vol = 0.12, dur = 1.6, start = 0 } = {}) {
  const a = ac();
  if (!a || !enabled || !core) return;
  const t0 = a.currentTime + start;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.18);
  g.gain.setTargetAtTime(0, t0 + dur * 0.45, dur * 0.25);
  const f1 = a.createBiquadFilter();
  f1.type = "bandpass";
  f1.frequency.value = 420;
  f1.Q.value = 2.5;
  const f2 = a.createBiquadFilter();
  f2.type = "lowpass";
  f2.frequency.value = 1400;
  f1.connect(f2).connect(g).connect(core.sfxBus);
  for (let i = 0; i < 7; i++) {
    const o = a.createOscillator();
    o.type = "sawtooth";
    const base = 210 + Math.random() * 160;
    o.frequency.setValueAtTime(base, t0);
    o.frequency.setTargetAtTime(base * 1.3, t0, 0.35);
    const lfo = a.createOscillator();
    lfo.frequency.value = 4 + Math.random() * 3;
    const lg = a.createGain();
    lg.gain.value = base * 0.03;
    lfo.connect(lg).connect(o.frequency);
    const og = a.createGain();
    og.gain.value = 0.25;
    o.connect(og).connect(f1);
    o.start(t0 + Math.random() * 0.08);
    lfo.start(t0);
    o.stop(t0 + dur + 0.3);
    lfo.stop(t0 + dur + 0.3);
  }
  // tepuk & teriak di belakang: noise yang dibentuk formant, bukan desis lebar
  const src = a.createBufferSource();
  src.buffer = core.noise;
  const nf = a.createBiquadFilter();
  nf.type = "bandpass";
  nf.frequency.value = 950;
  nf.Q.value = 1.2;
  const ng = a.createGain();
  ng.gain.value = 0.35;
  src.connect(nf).connect(ng).connect(g);
  src.start(t0, Math.random() * 0.3, dur + 0.3);
}

let voice = null;
function pickVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => v.lang && v.lang.toLowerCase().startsWith("id")) || null;
}
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => (voice = pickVoice());

// Riuh penonton: empat "kelompok suara", masing-masing noise lewat filter formant
// dengan volume yang naik-turun pada laju suku kata (3-6 Hz). Hasilnya terdengar seperti
// orang bergumam/bersorak, bukan desis statis.
function buildCrowd() {
  const a = ctx;
  const bus = a.createGain();
  bus.gain.value = 0;
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1600;
  lp.connect(bus).connect(core.sfxBus);
  const src = a.createBufferSource();
  src.buffer = core.noise;
  src.loop = true;
  src.start();
  const voices = [];
  [[380, 3.1], [620, 4.3], [900, 5.2], [1250, 3.7]].forEach(([fq, rate], i) => {
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = fq;
    bp.Q.value = 3;
    const g = a.createGain();
    g.gain.value = 0.5;
    // amplitudo = 0.5 + 0.35 sin(2pi r t) + 0.15 sin(2pi 0.37 r t): naik-turun tidak teratur
    for (const [r, d] of [[rate, 0.35], [rate * 0.37, 0.15]]) {
      const lfo = a.createOscillator();
      lfo.frequency.value = r;
      const lg = a.createGain();
      lg.gain.value = d;
      lfo.connect(lg).connect(g.gain);
      lfo.start(a.currentTime + i * 0.13);
    }
    src.connect(bp).connect(g).connect(lp);
    voices.push(bp);
  });
  return { bus, lp, voices, v: -1, level: -1 };
}

export { music };

export const sfx = {
  unlock() {
    ac();
    voice = voice || pickVoice();
  },
  setEnabled(v) {
    enabled = v;
    if (core) core.sfxBus.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.05);
  },
  setMusic(v) {
    musicOn = v;
    if (core) core.musicOut.gain.setTargetAtTime(musicOn || musicForced ? 0.62 : 0, ctx.currentTime, 0.1);
  },
  forceMusic(v) {
    musicForced = v;
    this.setMusic(musicOn);
  },
  get enabled() {
    return enabled;
  },
  get music() {
    return ready() ? music : null;
  },
  // riuh penonton terus-menerus; level 0..1 (dipanggil tiap frame)
  crowdLevel(level) {
    if (!ready()) return;
    if (!crowd) crowd = buildCrowd();
    const v = enabled ? 0.03 + level * 0.11 : 0;
    if (Math.abs(crowd.v - v) < 0.002 && Math.abs(crowd.level - level) < 0.01) return;
    crowd.v = v;
    crowd.level = level;
    const t = ctx.currentTime;
    crowd.bus.gain.setTargetAtTime(v, t, 0.3);
    crowd.lp.frequency.setTargetAtTime(1100 + level * 1100, t, 0.3);
  },
  // langkah kaki telanjang: tepukan kulit (noise sempit, sangat pendek) + debam rendah
  step(loud = 1) {
    if (!ready() || !enabled) return;
    burst({ dur: 0.018, vol: 0.09 * loud, freq: 1500, q: 1.6 });
    tone({ freq: 95, type: "sine", dur: 0.07, vol: 0.06 * loud, slide: -30 });
  },
  judge(kind) {
    if (kind === "perfect") {
      tone({ freq: 1046, dur: 0.08, vol: 0.07 });
      tone({ freq: 1568, start: 0.04, dur: 0.1, vol: 0.05 });
    } else if (kind === "good") tone({ freq: 784, dur: 0.07, vol: 0.05 });
    else if (kind === "miss") tone({ freq: 220, type: "triangle", dur: 0.08, vol: 0.05 });
    else if (kind === "stumble") {
      burst({ dur: 0.12, vol: 0.18, freq: 220, q: 0.9 });
      tone({ freq: 160, type: "triangle", dur: 0.2, vol: 0.06, slide: -60 });
    }
  },
  gas() {
    tone({ freq: 110, type: "sawtooth", dur: 0.35, vol: 0.04, slide: 180 });
  },
  // aba-aba; kata = "satu" | "dua" | "tiga"
  call(word) {
    if (!enabled) return;
    const freqs = { satu: 440, dua: 494, tiga: 880 };
    tone({ freq: freqs[word] || 440, type: "triangle", dur: word === "tiga" ? 0.35 : 0.16, vol: 0.08 });
    if (voice && "speechSynthesis" in window) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(word === "tiga" ? "tiga!" : word + "...");
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 1.25;
        u.pitch = 0.8;
        speechSynthesis.speak(u);
      } catch {
        // abaikan: TTS tidak wajib
      }
    }
  },
  falseStart() {
    tone({ freq: 300, type: "square", dur: 0.12, vol: 0.04 });
    tone({ freq: 220, type: "square", start: 0.14, dur: 0.25, vol: 0.04 });
    cheer({ vol: 0.06, dur: 1.0 });
  },
  roar() {
    cheer({ vol: 0.13, dur: 1.8 });
  },
  win() {
    music?.sting("win");
  },
  lose() {
    music?.sting("lose");
  },
  click() {
    tone({ freq: 660, dur: 0.05, vol: 0.05 });
  },
};
