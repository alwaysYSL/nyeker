// Tes hitungan ketukan lagu & jadwal hitung mundur (tanpa Web Audio).
import test from "node:test";
import assert from "node:assert/strict";
import { TRACKS, beatLen, loopPoints, bufferTimeOfBeat, countdownBeats } from "../game/music.js";
import { BPM } from "../game/race.js";

test("lagu balapan memakai tempo yang sama dengan ketukan langkah di simulasi", () => {
  assert.equal(TRACKS.balapan.bpm, BPM);
});

test("titik loop pas di batas birama dan ketukan berulang mengikuti loop", () => {
  for (const t of Object.values(TRACKS)) {
    const { start, end } = loopPoints(t);
    assert.equal(t.loopBeats % 4, 0);
    assert.ok(Math.abs(end - start - t.loopBeats * beatLen(t)) < 1e-9);
    assert.ok(Math.abs(bufferTimeOfBeat(t, 0) - start) < 1e-9);
    assert.ok(Math.abs(bufferTimeOfBeat(t, t.loopBeats + 3) - bufferTimeOfBeat(t, 3)) < 1e-9);
    assert.ok(bufferTimeOfBeat(t, -1) > start);
  }
});

test("hitung mundur jatuh di ketukan: SATU di awal birama, TIGA 4-7 ketukan setelahnya", () => {
  let fakes = 0;
  for (let i = 0; i < 400; i++) {
    let s = i * 7919;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const now = (i % 37) + 0.3;
    const c = countdownBeats(now, rnd);
    assert.equal(c.satu % 4, 0);
    assert.ok(c.satu >= now + 1.5, "SATU terlalu mepet");
    assert.equal(c.dua, c.satu + 2);
    assert.ok(c.go - c.satu >= 4 && c.go - c.satu <= 7);
    if (c.fake !== null) {
      fakes++;
      assert.equal(c.fake, c.go - 1);
      assert.ok(c.fake > c.dua);
    }
  }
  assert.ok(fakes > 40 && fakes < 250, `tiga palsu ${fakes}`);
});
