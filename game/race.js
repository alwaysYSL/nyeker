// Simulasi balapan lari 150 meter. Tanpa grafik, supaya bisa diuji di Node.
//
// Mekanik: jempol kiri = kaki kiri, jempol kanan = kaki kanan. Ketuk bergantian.
// - Irama langkah (langkah/detik) dihitung dari jarak antar ketukan.
// - Tiap pelari punya ZONA NYAMAN irama dari stats (Teknik). Di bawah zona: lambat.
//   Di zona: kecepatan penuh. Di atas zona: NGEBUT, sampai +10% tapi stamina terkuras.
// - Irama yang tidak rata menurunkan "bentuk lari" (form): pelari goyang dan melambat.
// - Kaki yang sama dua kali (salah kaki) atau mengetuk terlalu cepat = kesandung.
// - Tidak ada jendela waktu milidetik: yang dinilai bergantian dan rata, bukan pas di ketukan.
// Stats menentukan batas (vmax, akselerasi, stamina, zona nyaman), skill pemain menentukan
// seberapa dekat ke batas itu.

export const DISTANCE = 150;

export const RIVAL_SKILL = 0.66;

export const STATS = {
  kilat: { ledakan: 72, kecepatan: 58, stamina: 46, reaksi: 64, teknik: 50, mental: 38 },
  bongkeng: { ledakan: 70, kecepatan: 63, stamina: 58, reaksi: 55, teknik: 55, mental: 62 },
};

export const NGEBUT_BOOST = 0.1; // kecepatan tambahan maksimum saat ngebut
export const NGEBUT_SPAN = 0.35; // seberapa jauh di atas zona (relatif) sampai boost penuh
export const NGEBUT_DRAIN = 0.13 * (100 / DISTANCE); // stamina per detik saat boost penuh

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

export function deriveParams(s) {
  return {
    vmax: 7.5 + s.kecepatan * 0.024, // m/detik
    accel: 1.5 + s.ledakan * 0.012,
    // stamina per detik pada kecepatan penuh; dibagi panjang lintasan supaya cukup sampai finis
    drain: 0.046 * (100 / (50 + s.stamina)) * (100 / DISTANCE),
    comfort: 4.6 + s.teknik * 0.008, // langkah/detik di tengah zona nyaman
    zone: 0.13 + s.teknik * 0.0012, // setengah lebar zona nyaman (relatif terhadap comfort)
    steady: 0.6 + s.teknik * 0.004, // makin besar, makin tahan irama yang kurang rata
    mentalShrink: 0.45 * (1 - s.mental / 100), // seberapa banyak zona menyempit saat diejek
    reactionBonus: s.reaksi / 100,
  };
}

export function createRunner(stats) {
  return {
    stats,
    p: deriveParams(stats),
    pos: 0,
    v: 0,
    stamina: 1,
    rate: 0, // irama, langkah/detik (rata-rata bergerak)
    irr: 0, // ketidakrataan irama (0 = rata sempurna)
    lastFoot: null,
    lastTapT: null,
    steps: 0,
    phase: 0, // posisi animasi langkah: bilangan bulat = kaki kanan menapak, .5 = kaki kiri
    stumble: 0,
    started: false,
    time: null, // waktu finis
    leanState: null, // null | "perfect" | "early" | "late"
    leanAt: null,
    counts: { steps: 0, wrong: 0, stumble: 0, pas: 0, ngebut: 0, pelan: 0 },
    reaction: null,
    taunt: 0, // detik tersisa efek ejekan lawan
    rhythmPaused: false, // slow-mo: irama terakhir dipertahankan, ketukan diabaikan
  };
}

export function zoneWidth(r) {
  return r.p.zone * (r.taunt > 0 ? 1 - r.p.mentalShrink : 1);
}

// "pelan" | "pas" | "ngebut"
export function zoneOf(r) {
  const rn = r.rate / r.p.comfort;
  const w = zoneWidth(r);
  return rn < 1 - w ? "pelan" : rn <= 1 + w ? "pas" : "ngebut";
}

// 0..1: seberapa dalam di zona ngebut
export function ngebutAmount(r) {
  const over = r.rate / r.p.comfort - (1 + zoneWidth(r));
  return Math.max(0, Math.min(1, over / NGEBUT_SPAN));
}

// Bentuk lari 0.65..1: turun kalau irama tidak rata
export function form(r) {
  return 1 - Math.min(0.35, (Math.max(0, r.irr - 0.08) * 0.8) / r.p.steady);
}

// Dipanggil saat "TIGA!" dan pelari bereaksi (rt = waktu reaksi, detik).
export function launch(r, rt) {
  r.started = true;
  r.reaction = rt;
  const q = Math.max(0, Math.min(1, (0.45 - rt) / 0.33)); // 1 = reaksi kilat
  r.v = 0.8 + q * (1.2 + r.p.reactionBonus * 1.2);
  r.rate = r.p.comfort * (0.7 + q * 0.2); // dorongan awal dari posisi start
}

// Satu ketukan jempol. foot = "L" | "R", t = waktu simulasi saat jari menyentuh layar.
// Mengembalikan { judge: "pas" | "ngebut" | "pelan" | "wrong" | "stumble" } atau null.
export function footTap(r, foot, t) {
  if (!r.started || r.time !== null || r.rhythmPaused) return null;
  const P = r.p;
  if (foot === r.lastFoot) {
    // kaki yang sama dua kali: kesandung kecil, irama jadi berantakan
    r.counts.wrong++;
    r.stumble = Math.max(r.stumble, 0.3);
    r.irr = Math.min(1, r.irr + 0.25);
    r.lastTapT = t;
    return { judge: "wrong" };
  }
  r.lastFoot = foot;
  if (r.lastTapT !== null) {
    const iv = Math.max(0.03, t - r.lastTapT);
    if (iv < 0.9) {
      const expected = r.rate > 0.5 ? 1 / r.rate : iv;
      const dev = Math.min(1, Math.abs(iv - expected) / expected);
      r.irr += (dev - r.irr) * 0.3;
      r.rate += (1 / iv - r.rate) * 0.4;
    } else r.rate = Math.max(r.rate, 1 / iv);
  }
  r.lastTapT = t;
  r.steps++;
  r.counts.steps++;
  // fase animasi maju setengah siklus, ke posisi kaki yang diketuk
  let next = Math.floor(r.phase * 2) / 2 + 0.5;
  if ((foot === "R") !== Number.isInteger(next)) next += 0.5;
  r.phase = next;
  // terlalu cepat sampai kaki tidak sempat menapak
  if (r.rate > P.comfort * 2) {
    r.counts.stumble++;
    r.stumble = Math.max(r.stumble, 0.35);
    r.rate *= 0.7;
    return { judge: "stumble" };
  }
  const z = zoneOf(r);
  r.counts[z]++;
  return { judge: z };
}

// Dorong dada. dist = jarak dada ke garis finis saat ditekan.
export function lean(r) {
  if (!r.started || r.time !== null || r.leanState) return null;
  const dist = DISTANCE - r.pos;
  if (dist > 6) return null;
  if (dist > 2.4) r.leanState = "early";
  else if (dist >= 0.25) r.leanState = "perfect";
  else r.leanState = "late";
  r.leanAt = r.pos;
  return r.leanState;
}

// Jarak dada ke depan karena condong.
export function chestOffset(r) {
  return r.leanState === "perfect" ? 0.32 : r.leanState === "late" ? 0.12 : r.leanState === "early" ? 0.2 : 0;
}

// Satu langkah simulasi. Mengembalikan daftar kejadian (misalnya finis).
export function step(r, dt, raceTime) {
  const events = [];
  if (!r.started) return events;
  const P = r.p;
  if (r.time === null) {
    // belum pernah mengetuk: dihitung sejak bereaksi, jadi dorongan start juga habis
    const since = raceTime - (r.lastTapT ?? r.reaction);
    if (r.rhythmPaused) {
      r.phase += (r.rate / 2) * dt; // kaki tetap berayun dengan irama terakhir
    } else {
      // tidak mengetuk: irama turun, pelari melambat (kaki tetap berayun pelan)
      if (r.rate > 0 && since > 1.6 / Math.max(r.rate, 0.5)) r.rate *= Math.exp(-dt * 4);
      if (since > 0.35) r.phase += (r.v / 4.4) * dt;
      r.irr *= Math.exp(-dt * 0.5);
    }
    const rn = r.rate / P.comfort;
    const w = zoneWidth(r);
    const boost = r.stamina > 0.02 ? ngebutAmount(r) : 0;
    // pelan: kecepatan turun dengan kuadrat irama, jadi lari pelan benar-benar terasa pelan
    const f = rn < 1 - w ? (rn / (1 - w)) ** 2 : 1 + NGEBUT_BOOST * boost;
    const effort = 0.55 + 0.45 * Math.min(1, r.v / P.vmax);
    r.stamina = Math.max(0, r.stamina - dt * (P.drain * effort + NGEBUT_DRAIN * boost));
    const stamF = r.stamina > 0.2 ? 1 : 0.8 + (0.2 * r.stamina) / 0.2;
    let target = P.vmax * f * form(r) * stamF;
    if (r.stumble > 0) {
      target *= 0.62;
      r.stumble -= dt;
    }
    if (r.leanState === "early") target *= 0.9;
    if (r.taunt > 0) r.taunt -= dt;
    const k = r.v < target ? P.accel * 0.6 : 1.4;
    r.v += (target - r.v) * (1 - Math.exp(-k * dt));
    r.pos += r.v * dt;
    if (r.pos + chestOffset(r) >= DISTANCE) {
      // interpolasi waktu persis saat dada menyentuh garis
      const over = r.pos + chestOffset(r) - DISTANCE;
      r.time = raceTime - over / Math.max(r.v, 0.1);
      events.push({ type: "finish", time: r.time });
    }
  } else {
    // pendinginan setelah finis
    r.v = Math.max(0, r.v - 6 * dt);
    r.pos += r.v * dt;
    r.phase += (r.v / 4.4) * dt;
  }
  return events;
}

// ---- jempol simulasi (dipakai AI lawan, tes, dan cek balance) ----
// cadence: irama sasaran relatif terhadap zona nyaman (1 = tengah zona).
// jitter: simpangan baku waktu ketukan (detik). wrongProb: peluang salah kaki per ketukan.
// ngebutFrom/ngebutLen: meter mulai & panjang ngebut (bawaan: mulai di 70% lintasan), ngebutRate: irama saat ngebut.
export function thumbs(rnd, { cadence = 1, jitter = 0.015, wrongProb = 0, ngebutFrom = 0.7 * DISTANCE, ngebutLen = 0.22 * DISTANCE, ngebutRate = 1.4, leanDist = 1.2 } = {}) {
  const gauss = () => {
    let u = 0;
    for (let i = 0; i < 6; i++) u += rnd();
    return (u - 3) / 1.22;
  };
  return { rnd, gauss, cadence, jitter, wrongProb, ngebutFrom, ngebutLen, ngebutRate, leanDist, next: null, foot: "L" };
}

// Jalankan jempol simulasi sampai waktu t (ketukan diberi cap waktu persisnya).
export function driveThumbs(r, T, t) {
  if (!r.started || r.time !== null) return;
  const ngebut = r.pos > T.ngebutFrom && r.pos < T.ngebutFrom + T.ngebutLen && r.stamina > 0.15;
  const rel = ngebut ? T.ngebutRate : T.cadence;
  const iv = 1 / (r.p.comfort * rel);
  if (T.next === null) T.next = (r.reaction || 0) + 0.12;
  while (T.next <= t) {
    const wrong = T.rnd() < T.wrongProb;
    if (!wrong) T.foot = T.foot === "L" ? "R" : "L";
    footTap(r, T.foot, T.next);
    T.next += Math.max(0.04, iv + T.gauss() * T.jitter);
  }
  if (DISTANCE - r.pos <= T.leanDist) lean(r);
}

// ---- lawan (AI) ----
export function createAI(stats, { seed = 1, skill = 0.6 } = {}) {
  const r = createRunner(stats);
  const rnd = rng(seed);
  r.ai = {
    rnd,
    skill,
    thumbs: thumbs(rnd, {
      cadence: 0.98 + rnd() * 0.04,
      jitter: 0.008 + (1 - skill) * (0.05 + rnd() * 0.06), // tiap balapan Bongkeng beda performa
      wrongProb: (1 - skill) * 0.012,
      ngebutFrom: (0.58 + skill * 0.1) * DISTANCE,
      ngebutLen: 0.16 * DISTANCE,
      ngebutRate: 1.3,
      leanDist: 1.4 + rnd() * 0.5,
    }),
  };
  return r;
}

export function aiReaction(r) {
  return 0.16 + (1 - r.ai.skill) * 0.12 + r.ai.rnd() * 0.08;
}

export function stepAI(r, dt, raceTime) {
  if (r.started && r.time === null && !r.rhythmPaused) {
    const T = r.ai.thumbs;
    // AI kadang condong terlalu telat
    if (!r.leanState && DISTANCE - r.pos < T.leanDist && r.ai.rnd() > 0.55 + r.ai.skill * 0.3) T.leanDist = 0.2;
    driveThumbs(r, T, raceTime);
  }
  return step(r, dt, raceTime);
}

// ---- pemain simulasi untuk pengujian ----
export function simulatePlayer(r, rnd, opts = {}) {
  return { r, T: thumbs(rnd, opts), reaction: opts.reaction ?? 0.2 };
}

export function runRace({ player, ai, dt = 1 / 120 }) {
  let t = 0;
  launch(player.r, player.reaction);
  launch(ai, aiReaction(ai));
  for (let i = 0; i < 45 / dt; i++) {
    t += dt;
    driveThumbs(player.r, player.T, t);
    step(player.r, dt, t);
    stepAI(ai, dt, t);
    if (player.r.time !== null && ai.time !== null) break;
  }
  return { player: player.r.time, ai: ai.time };
}
