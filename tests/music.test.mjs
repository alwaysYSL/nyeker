// Tes rumus musik (tanpa Web Audio): tangga nada, melodi, pola ritme, lapisan.
import test from "node:test";
import assert from "node:assert/strict";
import { noteHz, melody, melodyHit, raceLevel, PELOG, ROOTS } from "../game/music.js";

test("nada pelog: n=0 = A, naik satu oktaf tiap 5 nada, semua nada di tangga pelog", () => {
  assert.equal(noteHz(0, 220), 220);
  assert.ok(Math.abs(noteHz(5, 220) - 440) < 1e-9);
  assert.ok(Math.abs(noteHz(-5, 220) - 110) < 1e-9);
  for (let n = -10; n <= 15; n++) {
    const semis = Math.round(12 * Math.log2(noteHz(n, 220) / 220));
    assert.ok(PELOG.includes(((semis % 12) + 12) % 12), `n=${n} keluar tangga nada`);
  }
});

test("melodi dari persamaan tetap di rentang wajar dan tidak monoton", () => {
  const ns = [];
  for (let k = 0; k < 192; k++) ns.push(melody(k));
  assert.ok(Math.min(...ns) >= -3 && Math.max(...ns) <= 7, `rentang ${Math.min(...ns)}..${Math.max(...ns)}`);
  assert.ok(new Set(ns).size >= 6, "melodi terlalu sedikit variasi");
});

test("pola melodi 3-3-2: tiga not per 8 langkah, di langkah 0, 3, 6", () => {
  const hits = [];
  for (let k = 0; k < 8; k++) if (melodyHit(k)) hits.push(k);
  assert.deepEqual(hits, [0, 3, 6]);
});

test("lapisan musik balapan bertambah sesuai jarak", () => {
  assert.deepEqual([0, 14, 15, 34, 35, 69, 70, 99].map(raceLevel), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(ROOTS.length, 4);
});
