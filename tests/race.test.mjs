import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../game/race.js";

const RIVAL_SKILL = 0.88;

function race(acc, seed, stats = R.STATS.kilat, extra = {}) {
  const pl = R.simulatePlayer(R.createRunner(stats), R.rng(seed * 7), { accuracy: acc, reaction: 0.2, ...extra });
  const ai = R.createAI(R.STATS.bongkeng, { seed: seed * 13, skill: RIVAL_SKILL });
  return R.runRace({ player: pl, ai });
}

function winRate(acc, opts) {
  let w = 0;
  for (let s = 1; s <= 150; s++) {
    const r = race(acc, s, undefined, opts);
    if (r.player < r.ai) w++;
  }
  return w / 150;
}

test("waktu balapan masuk akal untuk lari jalanan nyeker (10,5–13 detik)", () => {
  for (const acc of [0.03, 0.08]) {
    const r = race(acc, 3);
    assert.ok(r.player > 10.5 && r.player < 13, `pemain ${r.player}`);
    assert.ok(r.ai > 10.5 && r.ai < 13, `AI ${r.ai}`);
  }
});

test("skill menentukan: ritme rapi menang jauh lebih sering dari ritme asal", () => {
  const good = winRate(0.04);
  const casual = winRate(0.1);
  const bad = winRate(0.2);
  assert.ok(good > 0.7, `rapi ${good}`);
  assert.ok(casual > 0.15 && casual < 0.6, `sedang ${casual}`);
  assert.ok(bad < 0.1, `asal ${bad}`);
});

test("stats berpengaruh: stats lebih tinggi = lebih cepat dengan skill yang sama", () => {
  const strong = { ledakan: 90, kecepatan: 85, stamina: 80, reaksi: 80, teknik: 70, mental: 70 };
  let a = 0, b = 0;
  for (let s = 1; s <= 30; s++) {
    a += race(0.06, s).player;
    b += race(0.06, s, strong).player;
  }
  assert.ok(b < a - 0.3 * 30, `kuat ${b / 30} vs biasa ${a / 30}`);
});

test("mengetuk berlebihan (mashing) membuat kesandung dan lebih lambat", () => {
  const r = R.createRunner(R.STATS.kilat);
  R.launch(r, 0.2);
  let t = 0;
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    R.step(r, 1 / 60, t);
    if (i % 3 === 0) R.tap(r); // 20 ketukan per detik
  }
  assert.ok(r.counts.stumble > 3, `kesandung ${r.counts.stumble}`);
  const clean = R.createRunner(R.STATS.kilat);
  R.launch(clean, 0.2);
  t = 0;
  let next = 1;
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    R.step(clean, 1 / 60, t);
    if (clean.phase >= next) { R.tap(clean); next++; }
  }
  assert.ok(clean.pos > r.pos + 2, `rapi ${clean.pos} vs mashing ${r.pos}`);
});

test("dorong dada tepat waktu lebih cepat dari terlalu awal", () => {
  let perfect = 0, early = 0;
  for (let s = 1; s <= 20; s++) {
    perfect += race(0.04, s, undefined, { leanDist: 1.0 }).player;
    early += race(0.04, s, undefined, { leanDist: 5.0 }).player;
  }
  assert.ok(perfect < early, `tepat ${perfect / 20} vs awal ${early / 20}`);
});

test("GAS di akhir membantu, tapi GAS sepanjang balapan menguras stamina", () => {
  let smart = 0, never = 0, always = 0;
  for (let s = 1; s <= 20; s++) {
    smart += race(0.04, s, undefined, { gasFrom: 62, gasLen: 16 }).player;
    never += race(0.04, s, undefined, { gasFrom: 999, gasLen: 0 }).player;
    always += race(0.04, s, undefined, { gasFrom: 0, gasLen: 100 }).player;
  }
  assert.ok(smart < never, `GAS akhir ${smart / 20} vs tanpa GAS ${never / 20}`);
  assert.ok(smart < always, `GAS akhir ${smart / 20} vs GAS terus ${always / 20}`);
});

test("sorakan lawan mengecilkan jendela ritme, mental tinggi lebih tahan", () => {
  const weak = R.createRunner({ ...R.STATS.kilat, mental: 20 });
  const tough = R.createRunner({ ...R.STATS.kilat, mental: 90 });
  weak.taunt = tough.taunt = 1;
  assert.ok(R.windowScale(weak) < R.windowScale(tough));
  assert.ok(R.windowScale(tough) < 1);
});
