import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../game/race.js";

function race(opts, seed, stats = R.STATS.kilat) {
  const pl = R.simulatePlayer(R.createRunner(stats), R.rng(seed * 7), { reaction: 0.2, ...opts });
  const ai = R.createAI(R.STATS.bongkeng, { seed: seed * 13, skill: R.RIVAL_SKILL });
  return R.runRace({ player: pl, ai });
}

function winRate(opts, n = 150) {
  let w = 0;
  for (let s = 1; s <= n; s++) if (race(opts, s).player < race(opts, s).ai) w++;
  return w / n;
}

function avg(opts, n = 30, stats) {
  let t = 0;
  for (let s = 1; s <= n; s++) t += race(opts, s, stats).player;
  return t / n;
}

test("waktu balapan masuk akal untuk lari jalanan nyeker 150 m (16–19,5 detik)", () => {
  for (const jitter of [0.01, 0.035]) {
    const r = race({ jitter }, 3);
    assert.ok(r.player > 16 && r.player < 19.5, `pemain ${r.player}`);
    assert.ok(r.ai > 16 && r.ai < 19.5, `AI ${r.ai}`);
  }
});

test("irama rata menang jauh lebih sering dari irama berantakan", () => {
  const steady = winRate({ jitter: 0.015 });
  const casual = winRate({ jitter: 0.035 });
  const messy = winRate({ jitter: 0.08 });
  assert.ok(steady > 0.65, `rata ${steady}`);
  assert.ok(casual > 0.2 && casual < 0.65, `sedang ${casual}`);
  assert.ok(messy < 0.05, `berantakan ${messy}`);
});

test("stats berpengaruh: stats lebih tinggi = lebih cepat dengan irama yang sama", () => {
  const strong = { ledakan: 90, kecepatan: 85, stamina: 80, reaksi: 80, teknik: 70, mental: 70 };
  assert.ok(avg({ jitter: 0.02 }, 30, strong) < avg({ jitter: 0.02 }) - 0.3);
});

test("bergantian kiri-kanan menggerakkan fase langkah setengah siklus; kaki yang sama = salah kaki", () => {
  const r = R.createRunner(R.STATS.kilat);
  R.launch(r, 0.2);
  assert.equal(R.footTap(r, "R", 0.3).judge !== "wrong", true);
  assert.equal(r.phase, 1);
  R.footTap(r, "L", 0.5);
  assert.equal(r.phase, 1.5);
  assert.equal(R.footTap(r, "L", 0.7).judge, "wrong");
  assert.equal(r.phase, 1.5);
  assert.ok(r.stumble > 0);
});

test("mengetuk asal cepat (mashing) dan salah kaki lebih lambat dari irama rata", () => {
  const clean = avg({ jitter: 0.015 });
  assert.ok(avg({ jitter: 0.02, cadence: 2.1, ngebutRate: 2.1 }) > clean + 2, "mashing");
  assert.ok(avg({ jitter: 0.015, wrongProb: 0.05 }) > clean + 0.2, "salah kaki");
  assert.ok(avg({ jitter: 0.015, cadence: 0.75 }) > clean + 0.1, "terlalu pelan");
});

test("ngebut di akhir membantu, ngebut sepanjang balapan kehabisan stamina", () => {
  const none = avg({ jitter: 0.015, ngebutFrom: 999 });
  const late = avg({ jitter: 0.015, ngebutFrom: 0.7 * R.DISTANCE });
  assert.ok(late < none, `akhir ${late} vs tanpa ${none}`);
  // ngebut terus tanpa berhenti saat stamina tipis
  const r = R.createRunner(R.STATS.kilat);
  R.launch(r, 0.2);
  let t = 0, foot = "L", next = 0.3;
  for (let i = 0; i < 120 * 18 && r.time === null; i++) {
    t += 1 / 120;
    while (next <= t) { foot = foot === "L" ? "R" : "L"; R.footTap(r, foot, next); next += 1 / (r.p.comfort * 1.45); }
    R.step(r, 1 / 120, t);
  }
  assert.ok(r.stamina < 0.05, `stamina ${r.stamina}`);
});

test("dorong dada tepat waktu lebih cepat dari terlalu awal", () => {
  assert.ok(avg({ jitter: 0.015, leanDist: 1.0 }, 20) < avg({ jitter: 0.015, leanDist: 5.0 }, 20));
});

test("ejekan lawan mempersempit zona nyaman, mental tinggi lebih tahan", () => {
  const weak = R.createRunner({ ...R.STATS.kilat, mental: 20 });
  const strong = R.createRunner({ ...R.STATS.kilat, mental: 90 });
  const base = R.zoneWidth(weak);
  weak.taunt = strong.taunt = 2;
  assert.ok(R.zoneWidth(weak) < R.zoneWidth(strong));
  assert.ok(R.zoneWidth(weak) < base);
});

test("tidak mengetuk sama sekali: dorongan start habis, pelari nyaris berhenti", () => {
  for (const reaction of [0.01, 0.2, 0.5]) {
    const r = R.createRunner(R.STATS.kilat);
    R.launch(r, reaction);
    let t = reaction;
    for (let i = 0; i < 120 * 13; i++) R.step(r, 1 / 120, (t += 1 / 120));
    assert.equal(r.time, null, `finis tanpa mengetuk (reaksi ${reaction})`);
    assert.ok(r.pos < 25 && r.v < 0.5, `pos ${r.pos} v ${r.v}`);
  }
});
