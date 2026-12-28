// Simulasi balapan lari 100 meter. Tanpa grafik, supaya bisa diuji di Node.
//
// Model singkat:
// - Setiap pelari punya "drive" (0..1.08): seberapa bagus ritme langkahnya.
//   Ketukan PAS menaikkan drive, ketukan meleset / terlewat menurunkannya.
// - Kecepatan mengejar  vmax * drive * faktor stamina * (GAS ? bonus : 1).
// - Stats menentukan batas (vmax, akselerasi, stamina, lebar jendela ritme),
//   skill pemain menentukan seberapa dekat ke batas itu.

export const DISTANCE = 100;

export const RIVAL_SKILL = 0.84;

// Tempo tetap: 1 ketukan = 1 siklus langkah (kaki kanan + kiri) = 1 ketukan musik balapan.
// Tempo yang tidak berubah jauh lebih mudah "dikunci" pemain daripada tempo yang ikut kecepatan.
export const BPM = 129;
export const MISS_GRACE = 0.15; // detik

export const STATS = {
  kilat: { ledakan: 72, kecepatan: 58, stamina: 46, reaksi: 64, teknik: 50, mental: 38 },
  bongkeng: { ledakan: 70, kecepatan: 63, stamina: 58, reaksi: 55, teknik: 55, mental: 62 },
};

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
    drain: 0.046 * (100 / (50 + s.stamina)), // stamina per detik pada kecepatan penuh
    perfect: 0.034 + s.teknik * 0.0005, // detik, setengah lebar jendela
    good: (0.034 + s.teknik * 0.0005) * 2.4,
    mentalShrink: 0.45 * (1 - s.mental / 100), // berapa banyak jendela mengecil saat disoraki
    reactionBonus: s.reaksi / 100,
  };
}

export const JUDGE = { PERFECT: "perfect", GOOD: "good", MISS: "miss", STUMBLE: "stumble" };

export function createRunner(stats) {
  return {
    stats,
    p: deriveParams(stats),
    pos: 0,
    v: 0,
    drive: 0,
    stamina: 1,
    phase: 0, // dalam satuan ketukan; 1 ketukan = 1 siklus langkah kiri+kanan
    judged: -1, // indeks ketukan terakhir yang sudah dinilai
    gas: false,
    stumble: 0,
    started: false,
    time: null, // waktu finis
    leanState: null, // null | "perfect" | "early" | "late"
    leanAt: null,
    combo: 0,
    bestCombo: 0,
    counts: { perfect: 0, good: 0, miss: 0, stumble: 0 },
    reaction: null,
    taunt: 0, // detik tersisa efek sorakan lawan
  };
}

export function cadence() {
  return BPM / 60; // ketukan per detik
}

export function windowScale(r) {
  return r.taunt > 0 ? 1 - r.p.mentalShrink : 1;
}

// Dipanggil saat "TIGA!" dan pelari bereaksi (rt = waktu reaksi, detik).
// simTime = waktu simulasi (detik sejak TIGA) saat ini; bisa lebih kecil dari rt kalau
// lepas jari terbaca di antara dua frame.
export function launch(r, rt, simTime = rt) {
  r.started = true;
  r.reaction = rt;
  const q = Math.max(0, Math.min(1, (0.45 - rt) / 0.33)); // 1 = reaksi kilat
  r.v = 0.8 + q * (1.2 + r.p.reactionBonus * 1.2);
  r.drive = 0.8 + q * 0.12;
  // "TIGA!" jatuh tepat di ketukan 0, jadi fase = ketukan sejak TIGA (sama dengan jam musik).
  // Kalau bereaksi lambat (lewat setengah ketukan), ketukan 1 tidak dinilai.
  r.phase = simTime * cadence(r);
  r.judged = r.phase > 0.5 ? 1 : 0;
}

function applyJudge(r, j) {
  r.counts[j]++;
  if (j === JUDGE.PERFECT) {
    r.drive += (1.08 - r.drive) * 0.5;
    r.combo++;
  } else if (j === JUDGE.GOOD) {
    if (r.drive < 0.96) r.drive += (0.96 - r.drive) * 0.4;
    r.combo++;
  } else if (j === JUDGE.MISS) {
    r.drive = Math.max(0.35, r.drive - 0.09);
    r.combo = 0;
  } else if (j === JUDGE.STUMBLE) {
    r.drive = Math.max(0.3, r.drive - 0.14);
    r.stumble = 0.35;
    r.combo = 0;
  }
  r.bestCombo = Math.max(r.bestCombo, r.combo);
}

// Pemain mengetuk. Mengembalikan hasil penilaian, atau null kalau diabaikan.
export function tap(r) {
  if (!r.started || r.time !== null || r.rhythmPaused) return null;
  const n = Math.round(r.phase);
  const errBeats = Math.abs(r.phase - n);
  const err = errBeats / cadence(r);
  const ws = windowScale(r);
  if (n <= r.judged) {
    // ketukan ini sudah dinilai: mengetuk berlebihan = kesandung
    if (err > r.p.perfect * ws) {
      applyJudge(r, JUDGE.STUMBLE);
      return { judge: JUDGE.STUMBLE, err };
    }
    return null;
  }
  r.judged = n;
  let j = JUDGE.MISS;
  if (err <= r.p.perfect * ws) j = JUDGE.PERFECT;
  else if (err <= r.p.good * ws) j = JUDGE.GOOD;
  applyJudge(r, j);
  return { judge: j, err, early: r.phase < n };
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

// Satu langkah simulasi. Mengembalikan daftar kejadian (misalnya ketukan terlewat).
export function step(r, dt, raceTime) {
  const events = [];
  if (!r.started) return events;
  const P = r.p;
  if (r.time === null) {
    r.phase += cadence(r) * dt;
    if (r.rhythmPaused) {
      // slow-mo menjelang finis: ritme berhenti dinilai, irama terakhir dipertahankan
      r.judged = Math.max(r.judged, Math.round(r.phase));
    } else {
      // ketukan yang lewat tanpa diketuk = meleset. Ditunggu MISS_GRACE dulu: ketukan yang
      // terlambat diproses (HP tersendat) tetap dinilai menurut waktu sentuhannya.
      const n = Math.floor(r.phase - (P.good * windowScale(r) + MISS_GRACE) * cadence(r));
      while (r.judged < n) {
        r.judged++;
        applyJudge(r, JUDGE.MISS);
        events.push({ type: "auto-miss" });
      }
      r.drive += (0.5 - r.drive) * 0.12 * dt;
    }
    const effort = 0.55 + 0.45 * (r.v / P.vmax);
    const gasOn = r.gas && r.stamina > 0.02;
    r.stamina = Math.max(0, r.stamina - dt * (P.drain * effort + (gasOn ? 0.13 : 0)));
    const stamF = r.stamina > 0.2 ? 1 : 0.8 + (0.2 * r.stamina) / 0.2;
    let target = P.vmax * Math.min(1.08, r.drive) * stamF * (gasOn ? 1.1 : 1);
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
    r.phase += cadence(r) * dt * 0.8;
  }
  return events;
}

// ---- lawan (AI) ----
export function createAI(stats, { seed = 1, skill = 0.6 } = {}) {
  const r = createRunner(stats);
  r.ai = { rnd: rng(seed), skill, lastBeat: 0, gasFrom: 55 + skill * 10, gasUntil: 0 };
  return r;
}

export function aiReaction(r) {
  return 0.16 + (1 - r.ai.skill) * 0.12 + r.ai.rnd() * 0.08;
}

export function stepAI(r, dt, raceTime) {
  const A = r.ai;
  if (r.started && r.time === null) {
    const n = Math.floor(r.phase + 0.0001);
    if (n > A.lastBeat && !r.rhythmPaused) {
      A.lastBeat = n;
      // AI "mengetuk" tepat pada ketukan dengan kualitas acak berdasarkan skill
      const x = A.rnd();
      const pP = 0.35 + A.skill * 0.4;
      const pG = 0.85 + A.skill * 0.1;
      const j = x < pP ? JUDGE.PERFECT : x < pG ? JUDGE.GOOD : JUDGE.MISS;
      r.judged = Math.max(r.judged, n);
      applyJudge(r, j);
    }
    r.gas = r.pos > A.gasFrom && r.pos < A.gasFrom + 14 && r.stamina > 0.25;
    if (!r.leanState && DISTANCE - r.pos < 1.6 + A.rnd() * 0.4) {
      r.leanState = A.rnd() < 0.55 + A.skill * 0.3 ? "perfect" : "late";
      r.leanAt = r.pos;
    }
  }
  return step(r, dt, raceTime);
}

// ---- pemain simulasi untuk pengujian ----
// accuracy: simpangan baku waktu ketukan (detik). gasFrom: meter mulai GAS.
export function simulatePlayer(r, rnd, { accuracy = 0.05, reaction = 0.2, gasFrom = 60, gasLen = 14, leanDist = 1.2 }) {
  return { r, rnd, accuracy, reaction, gasFrom, gasLen, leanDist, nextTap: null };
}

export function runRace({ player, ai, dt = 1 / 60 }) {
  const t0 = 0;
  let t = t0;
  launch(player.r, player.reaction);
  launch(ai, aiReaction(ai));
  const gauss = () => {
    let u = 0;
    for (let i = 0; i < 6; i++) u += player.rnd();
    return (u - 3) / 1.22;
  };
  // ketukan berikutnya: indeks ketukan + galat waktu (dalam satuan ketukan)
  let pending = { beat: 1, off: gauss() * player.accuracy * cadence(player.r) };
  for (let i = 0; i < 60 * 30; i++) {
    t += dt;
    const r = player.r;
    if (r.time === null) {
      if (r.phase >= pending.beat + pending.off) {
        tap(r);
        pending = { beat: pending.beat + 1, off: gauss() * player.accuracy * cadence(r) };
      }
      r.gas = r.pos > player.gasFrom && r.pos < player.gasFrom + player.gasLen;
      if (DISTANCE - r.pos <= player.leanDist) lean(r);
    }
    step(r, dt, t);
    stepAI(ai, dt, t);
    if (r.time !== null && ai.time !== null) break;
  }
  return { player: player.r.time, ai: ai.time };
}
