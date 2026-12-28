// Suara sintetis: riuh penonton, langkah kaki nyeker, bunyi penilaian ritme,
// aba-aba "satu, dua, tiga" (pakai suara bawaan HP kalau tersedia).
let ctx = null;
let master = null;
let crowd = null;
let enabled = true;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

// Satu buffer noise bersama (2 dtk); tiap bunyi memutar potongan acak darinya,
// jadi tidak ada alokasi & pengisian buffer baru setiap langkah kaki.
let sharedNoise = null;
function noise(a) {
  if (!sharedNoise) sharedNoise = noiseBuffer(a, 2);
  return sharedNoise;
}

function noiseBuffer(a, seconds) {
  const b = a.createBuffer(1, a.sampleRate * seconds, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function tone({ freq, type = "triangle", start = 0, dur = 0.1, vol = 0.1, slide = 0 }) {
  const a = ac();
  if (!a || !enabled) return;
  const t0 = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function burst({ dur = 0.08, vol = 0.2, freq = 900, q = 1, start = 0 }) {
  const a = ac();
  if (!a || !enabled) return;
  const t0 = a.currentTime + start;
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * (2 - dur - 0.05), dur + 0.05);
}

let voice = null;
function pickVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => v.lang && v.lang.toLowerCase().startsWith("id")) || null;
}
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => (voice = pickVoice());

export const sfx = {
  unlock() {
    ac();
    voice = voice || pickVoice();
  },
  setEnabled(v) {
    enabled = v;
    if (!v) this.crowdLevel(0);
  },
  get enabled() {
    return enabled;
  },
  // riuh penonton terus-menerus; level 0..1
  crowdLevel(level) {
    // dipanggil tiap frame: jangan bangunkan AudioContext sebelum ada sentuhan pertama,
    // dan hanya jadwalkan perubahan kalau levelnya memang berubah
    if (!ctx || ctx.state !== "running") return;
    const a = ctx;
    if (!crowd) {
      const src = a.createBufferSource();
      src.buffer = noiseBuffer(a, 3);
      src.loop = true;
      const f = a.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 700;
      f.Q.value = 0.6;
      const g = a.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(master);
      src.start();
      crowd = { g, f };
    }
    const v = enabled ? 0.02 + level * 0.2 : 0;
    if (crowd.v !== undefined && Math.abs(crowd.v - v) < 0.002 && Math.abs(crowd.level - level) < 0.01) return;
    crowd.v = v;
    crowd.level = level;
    crowd.g.gain.setTargetAtTime(v, a.currentTime, 0.25);
    crowd.f.frequency.setTargetAtTime(600 + level * 900, a.currentTime, 0.3);
  },
  step(loud = 1) {
    burst({ dur: 0.05, vol: 0.12 * loud, freq: 260, q: 1.4 });
  },
  judge(kind) {
    if (kind === "perfect") {
      tone({ freq: 1046, dur: 0.08, vol: 0.09 });
      tone({ freq: 1568, start: 0.04, dur: 0.1, vol: 0.07 });
    } else if (kind === "good") tone({ freq: 784, dur: 0.07, vol: 0.07 });
    else if (kind === "miss") tone({ freq: 220, type: "square", dur: 0.08, vol: 0.04 });
    else if (kind === "stumble") {
      burst({ dur: 0.15, vol: 0.25, freq: 180, q: 0.8 });
      tone({ freq: 160, type: "sawtooth", dur: 0.2, vol: 0.05, slide: -60 });
    }
  },
  gas() {
    tone({ freq: 110, type: "sawtooth", dur: 0.35, vol: 0.05, slide: 180 });
  },
  // aba-aba; kata = "satu" | "dua" | "tiga"
  call(word) {
    if (!enabled) return;
    const freqs = { satu: 440, dua: 494, tiga: 880 };
    tone({ freq: freqs[word] || 440, type: "square", dur: word === "tiga" ? 0.35 : 0.16, vol: 0.05 });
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
    tone({ freq: 300, type: "square", dur: 0.12, vol: 0.06 });
    tone({ freq: 220, type: "square", start: 0.14, dur: 0.25, vol: 0.06 });
  },
  roar() {
    burst({ dur: 1.4, vol: 0.35, freq: 900, q: 0.4 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, start: i * 0.1, dur: 0.2, vol: 0.08 }));
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone({ freq: f, start: i * 0.15, dur: 0.25, vol: 0.07 }));
  },
  click() {
    tone({ freq: 660, dur: 0.05, vol: 0.06 });
  },
};
