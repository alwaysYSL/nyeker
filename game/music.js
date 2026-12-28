// Musik latar dari persamaan matematika. Tidak ada sampel: setiap bunyi dihitung dari rumus.
//
// Tangga nada pelog (gamelan Jawa) didekati dengan semitone P = [0, 1, 3, 7, 8] dari nada A:
//   nada(n) = f0 · 2^((P[n mod 5] + 12·⌊n/5⌋) / 12)
// Akor per birama (4 birama berulang): akar = [0, −1, 2, 3]  →  A, F, C, E
//
// Instrumen (t = detik sejak not dimulai):
//   kick         f(t) = 45 + 120·e^(−t/0.035) Hz          a(t) = e^(−t/0.09)
//   kendang dut  f(t) = 150 − 58·e^(−t/0.05)  (nada naik: ciri khas dangdut)
//   kendang tak  f(t) = 380 + 180·e^(−t/0.02)              a(t) = e^(−t/0.035)
//   bonang (FM)  y(t) = sin(2πft + I·e^(−t/0.12)·sin(2π·3.5f·t)) · e^(−t/0.35)
//   bass         gergaji f, filter fc(t) = 140 + 500b + 2200b·e^(−t/0.08)  (b = terang)
//   hi-hat       noise > 7 kHz, a(t) = e^(−t/0.015)
// Melodi bonang:  n(k) = round(2 + 2.6·sin(2πk/64) + 1.8·sin(2πk/24 + 0.7)) + akar
// Ritme melodi:   langkah k berbunyi kalau (3k mod 8) < 3   → pola 3-3-2
//
// Saat balapan, tempo = irama langkah Kilat: kick jatuh tepat di setiap ketukan
// (kaki kanan menapak), hi-hat di setengah ketukan (kaki kiri). Musik melambat sendiri
// saat slow-mo karena ikut fase simulasi.

export const PELOG = [0, 1, 3, 7, 8];
export const ROOTS = [0, -1, 2, 3];
export const AV_DELAY = 20; // ms: bunyi ditunda kira-kira sejauh jeda layar, supaya pas dengan gambar

export function noteHz(n, f0 = 220) {
  const o = Math.floor(n / 5);
  const i = n - o * 5;
  return f0 * 2 ** ((PELOG[i] + 12 * o) / 12);
}

export function melody(k) {
  return Math.round(2 + 2.6 * Math.sin((2 * Math.PI * k) / 64) + 1.8 * Math.sin((2 * Math.PI * k) / 24 + 0.7));
}

export const melodyHit = (k) => (3 * k) % 8 < 3;

// lapisan musik balapan menurut jarak (meter)
export function raceLevel(dist) {
  return dist < 15 ? 0 : dist < 35 ? 1 : dist < 70 ? 2 : 3;
}

const LOOKAHEAD = 160; // ms

export function createMusic(core, audioTimeAt) {
  const { ctx } = core;
  let scene = "off";
  let lastStep = null;
  let startAt = 0;
  let freeT0 = 0;
  let bpm = 100;
  let drone = null;
  let info = { level: 0, gas: false, slowmo: false };

  const env = (g, t, peak, tau, attack = 0.002) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, tau);
  };
  const gain = (v = 1) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const send = (node, amount) => {
    if (amount > 0) node.connect(gain(amount)).connect(core.reverb);
  };
  const noise = (t, dur) => {
    const s = ctx.createBufferSource();
    s.buffer = core.noise;
    s.start(t, Math.random() * Math.max(0, 1.9 - dur), dur);
    return s;
  };

  function kick(t, vel, low = false) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(low ? 120 : 165, t);
    o.frequency.setTargetAtTime(low ? 40 : 45, t, 0.035);
    const g = gain(0);
    env(g, t, vel, low ? 0.12 : 0.09, 0.001);
    o.connect(g).connect(core.drums);
    o.start(t);
    o.stop(t + 0.8);
    // duck bass/melodi sesaat supaya kick terdengar jelas (sidechain)
    const d = core.duck.gain;
    d.setValueAtTime(0.5, t);
    d.setTargetAtTime(1, t + 0.004, 0.09);
  }

  function hat(t, vel, open = false) {
    const s = noise(t, 0.3);
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = gain(0);
    env(g, t, vel, open ? 0.05 : 0.015, 0.001);
    s.connect(f).connect(g).connect(core.drums);
  }

  function clap(t, vel) {
    const s = noise(t, 0.4);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1500;
    f.Q.value = 0.8;
    const g = gain(0);
    // tiga tepukan rapat lalu ekor: Σ e^(−(t − 0.011i)/0.004) + 0.8·e^(−(t − 0.033)/0.06)
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 3; i++) {
      g.gain.setValueAtTime(vel, t + i * 0.011);
      g.gain.setTargetAtTime(0, t + i * 0.011 + 0.0005, 0.004);
    }
    g.gain.setValueAtTime(vel * 0.8, t + 0.033);
    g.gain.setTargetAtTime(0, t + 0.034, 0.06);
    s.connect(f).connect(g);
    g.connect(core.drums);
    send(g, 0.5);
  }

  function dhut(t, vel) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(92, t);
    o.frequency.setTargetAtTime(150, t, 0.05);
    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(184, t);
    o2.frequency.setTargetAtTime(300, t, 0.05);
    const g = gain(0);
    env(g, t, vel, 0.11, 0.003);
    const g2 = gain(0.25);
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(core.drums);
    for (const x of [o, o2]) {
      x.start(t);
      x.stop(t + 0.7);
    }
  }

  function tak(t, vel) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(560, t);
    o.frequency.setTargetAtTime(380, t, 0.02);
    const g = gain(0);
    env(g, t, vel, 0.035, 0.001);
    o.connect(g).connect(core.drums);
    o.start(t);
    o.stop(t + 0.3);
    const s = noise(t, 0.1);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 3000;
    const gn = gain(0);
    env(gn, t, vel * 0.6, 0.006, 0.001);
    s.connect(f).connect(gn).connect(core.drums);
    send(g, 0.3);
  }

  function bass(t, f, vel, bright, dur) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    const sub = ctx.createOscillator();
    sub.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 5;
    lp.frequency.setValueAtTime(140 + 500 * bright + 2200 * bright, t);
    lp.frequency.setTargetAtTime(140 + 500 * bright, t, 0.08);
    const g = gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.004);
    g.gain.setTargetAtTime(0, t + dur * 0.7, 0.04);
    const gs = gain(0.6);
    o.connect(lp);
    sub.connect(gs).connect(lp);
    lp.connect(g).connect(core.duck);
    for (const x of [o, sub]) {
      x.start(t);
      x.stop(t + dur + 0.4);
    }
  }

  function bell(t, f, vel, index, pan = 0, dest = core.duck, rv = 0.35, tau = 0.35) {
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f * 3.5;
    const mg = gain(0);
    // indeks modulasi I(t) = I·e^(−t/0.12), dalam Hz: I·fm
    mg.gain.setValueAtTime(index * f * 3.5, t);
    mg.gain.setTargetAtTime(0, t, 0.12);
    mod.connect(mg).connect(car.frequency);
    const g = gain(0);
    env(g, t, vel, tau, 0.002);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    car.connect(g).connect(p).connect(dest);
    send(p, rv);
    for (const x of [car, mod]) {
      x.start(t);
      x.stop(t + tau * 6 + 0.1);
    }
  }

  function pad(t, freqs, dur, vel) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 800;
    lp.Q.value = 0.6;
    const g = gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.4);
    g.gain.setValueAtTime(vel, t + Math.max(0.45, dur - 0.1));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.4);
    lp.connect(g).connect(core.duck);
    send(g, 0.4);
    for (const f of freqs) {
      for (const c of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        o.detune.value = c;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.5);
      }
    }
  }

  const chord = (root) => [noteHz(root, 110), noteHz(root + 2, 110), noteHz(root + 3, 110)];

  // dengung tegang menjelang start: A + E, filter terbuka pelan-pelan
  // waktu AudioContext untuk "sekarang" (ms performance.now), tidak pernah di masa lalu
  const ctxNow = (now) => Math.max(ctx.currentTime, audioTimeAt(now));

  function startDrone(t) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.setTargetAtTime(2400, t, 2.5);
    lp.Q.value = 2;
    const g = gain(0);
    g.gain.setTargetAtTime(0.07, t, 0.6);
    lp.connect(g).connect(core.duck);
    send(g, 0.3);
    const oscs = [];
    for (const f of [55, 110, 164.81]) {
      for (const c of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        o.detune.value = c;
        o.connect(lp);
        o.start(t);
        oscs.push(o);
      }
    }
    drone = { g, oscs };
  }
  function stopDrone(t) {
    if (!drone) return;
    drone.g.gain.cancelScheduledValues(t);
    drone.g.gain.setTargetAtTime(0, t, 0.08);
    for (const o of drone.oscs) o.stop(t + 0.6);
    drone = null;
  }

  function play(s, t, sd) {
    const k = ((s % 16) + 16) % 16;
    const bar = Math.floor(s / 16);
    const root = ROOTS[((bar % 4) + 4) % 4];
    const pan = k % 2 ? 0.35 : -0.35;
    if (scene === "race") {
      const L = info.level;
      const bright = info.gas ? 1 : 0.3 + 0.12 * L;
      if (k % 4 === 0) kick(t, 0.95);
      if (k % 4 === 2) hat(t, 0.1);
      if (L >= 3 && k % 2 === 1) hat(t, 0.04);
      if (k % 2 === 0) bass(t, noteHz(root, 55) * (k % 4 === 2 ? 2 : 1), 0.2, bright, sd * 1.8);
      if (L >= 3 && k % 4 === 3) bass(t, noteHz(root, 55) * 2, 0.07, bright, sd);
      if (L >= 1) {
        if (k === 3 || k === 11) dhut(t, 0.32);
        if (k === 6 || k === 14) tak(t, 0.2);
        if (L >= 2 && k === 10) tak(t, 0.1);
      }
      if (L >= 3 && (k === 4 || k === 12)) clap(t, 0.22);
      if (L >= 2 && !info.slowmo && melodyHit(k)) {
        const n = melody(s) + root;
        bell(t, noteHz(n, 440), 0.09, info.gas ? 5 : 3, pan);
        if (L >= 3) bell(t + sd, noteHz(n + 5, 440), 0.035, 2, -pan);
      }
    } else if (scene === "menu" || scene === "result") {
      const q = scene === "result" ? 0.7 : 1;
      if (k % 8 === 0) kick(t, 0.5 * q);
      if (k % 4 === 2) hat(t, 0.05 * q);
      if (k % 4 === 0 || k === 7 || k === 15) bass(t, noteHz(root, 55), 0.13 * q, 0.2, sd * 2.5);
      if (k === 3 || k === 11) dhut(t, 0.26 * q);
      if (k === 6 || k === 14) tak(t, 0.14 * q);
      if (k === 13) tak(t, 0.06 * q);
      if (k === 12) clap(t, 0.1 * q);
      if (k === 0) pad(t, chord(root), sd * 16, 0.03 * q);
      if (melodyHit(k) && bar % 4 !== 3) {
        const n = melody(s) + root;
        bell(t, noteHz(n, 440), 0.07 * q, 2.5, pan, core.duck, 0.45, 0.45);
        bell(t + sd * 2, noteHz(n + 5, 440), 0.025 * q, 1.5, -pan, core.duck, 0.5, 0.45);
      }
    } else if (scene === "tension") {
      // detak jantung: lub-dub
      if (k % 4 === 0) kick(t, 0.45, true);
      if (k % 4 === 1) kick(t, 0.25, true);
    } else if (scene === "calib") {
      if (k % 4 === 0) kick(t, 0.95);
      if (k % 4 === 2) hat(t, 0.05);
    }
  }

  return {
    get scene() {
      return scene;
    },
    // name: off | menu | tension | race | calib | result. opt.bpm untuk tempo bebas.
    setScene(name, opt = {}) {
      if (name === scene && !opt.restart) return;
      const now = opt.now ?? performance.now();
      const tc = ctxNow(now);
      if (scene === "tension") stopDrone(tc);
      scene = name;
      lastStep = null;
      bpm = opt.bpm || (name === "calib" ? 120 : name === "tension" ? 76 : 100);
      startAt = now + (opt.delay || 0);
      freeT0 = startAt;
      if (name === "tension") startDrone(tc + 0.02);
      if (name !== "race") core.musicLP.frequency.setTargetAtTime(18000, tc, 0.2);
    },
    // Tempo bebas: waktu (ms, performance.now) ketukan ke-b dalam adegan ini.
    beatTime(b) {
      return freeT0 + (b * 60000) / bpm;
    },
    get bpm() {
      return bpm;
    },
    // beat: { phase, rate, wall } untuk balapan (fase ketukan Kilat, ketukan/detik nyata, waktu fase)
    update(now, beat = null, raceInfo = null) {
      if (scene === "off" || now < startAt) return;
      if (raceInfo) {
        if (raceInfo.slowmo !== info.slowmo) core.musicLP.frequency.setTargetAtTime(raceInfo.slowmo ? 1100 : 18000, ctxNow(now), 0.25);
        info = raceInfo;
      }
      let ph;
      let rate;
      let wall;
      if (scene === "race") {
        if (!beat || beat.rate <= 0) return;
        ({ phase: ph, rate, wall } = beat);
      } else {
        rate = bpm / 60;
        ph = ((now - freeT0) / 1000) * rate;
        wall = now;
      }
      const cur = Math.floor(ph * 4);
      if (lastStep === null || lastStep > cur + 64 || lastStep < cur - 64) lastStep = cur;
      for (let s = lastStep + 1; ; s++) {
        const tPerf = wall + ((s / 4 - ph) / rate) * 1000;
        if (tPerf > now + LOOKAHEAD) break;
        lastStep = s;
        if (tPerf < now - 30) continue; // sudah lewat (tab sempat tidak aktif): lewati
        const t = Math.max(ctx.currentTime + 0.005, audioTimeAt(tPerf + AV_DELAY));
        play(s, t, 1 / (4 * rate));
      }
    },
    sting(kind, now = performance.now()) {
      const t = ctxNow(now) + 0.03;
      if (kind === "win") {
        kick(t, 0.9);
        clap(t, 0.25);
        for (let i = 0; i < 8; i++) bell(t + i * 0.07, noteHz(i, 440), 0.08, 3, (i % 2) - 0.5, core.sfxBus, 0.4);
        for (const n of [5, 7, 9]) bell(t + 0.6, noteHz(n, 440), 0.06, 2, 0, core.sfxBus, 0.5, 0.8);
        const s = noise(t + 0.6, 1.4);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 5000;
        const g = gain(0);
        env(g, t + 0.6, 0.06, 0.35, 0.002);
        s.connect(f).connect(g).connect(core.sfxBus);
      } else {
        [7, 5, 3, 1].forEach((n, i) => bell(t + i * 0.2, noteHz(n, 440), 0.07, 1.5, 0, core.sfxBus, 0.5, 0.5));
        bass(t + 0.8, 55, 0.18, 0.1, 1.2);
      }
    },
  };
}
