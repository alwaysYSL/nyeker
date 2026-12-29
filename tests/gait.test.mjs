// Siklus langkah: halus, menyambung, dan kaki menapak dengan benar.
import test from "node:test";
import assert from "node:assert/strict";
import { legAngles, footHeight, pelvisHeight, STANCE, displayPhase, armSwing } from "../game/gait.js";

const N = 400;

test("siklus kaki menyambung tanpa lompatan", () => {
  for (let i = 0; i < N; i++) {
    const a = legAngles(i / N);
    const b = legAngles((i + 1) / N);
    for (const k of ["hip", "knee", "ankle"]) assert.ok(Math.abs(a[k] - b[k]) < 0.08, `${k} melompat di ${i / N}`);
    assert.ok(a.knee < 0, "lutut tidak boleh menekuk terbalik");
  }
});

test("kaki tumpu menapak, ada fase melayang, dan pinggul tidak anjlok", () => {
  const foot = (u) => { const a = legAngles(u); return footHeight(a.hip, a.knee, a.ankle); };
  const ys = [];
  for (let i = 0; i < N; i++) {
    const p = i / N;
    const y = pelvisHeight(p);
    const low = y + Math.min(foot(p), foot(p + 0.5));
    assert.ok(low > -1e-9, "kaki menembus aspal di " + p);
    if (Math.min(p % 0.5, 0.5 - (p % 0.5)) <= STANCE) assert.ok(low < 1e-9, "kaki tumpu melayang di " + p);
    ys.push(y);
  }
  assert.ok(Math.max(...ys) - Math.min(...ys) < 0.14, "pinggul naik-turun " + (Math.max(...ys) - Math.min(...ys)));
  for (const power of [0.5, 1]) {
    for (let i = 0; i < N; i++) {
      const p = i / N;
      const h = (u) => { const a = legAngles(u, 1, power); return footHeight(a.hip, a.knee, a.ankle); };
      assert.ok(pelvisHeight(p, 1, power) + Math.min(h(p), h(p + 0.5)) > -1e-9, "gaya anime: kaki menembus aspal di " + p);
    }
  }
  assert.ok(pelvisHeight(0.25) + Math.min(foot(0.25), foot(0.75)) > 0.05, "tidak ada fase melayang");
});

test("ketukan rata: kaki berayun rata, tidak pernah mundur, menapak saat diketuk", () => {
  const dt = 1 / 60;
  let phase = 0, last = 0, anim = 0;
  const speeds = [];
  for (let f = 0; f < 240; f++) {
    const t = f * dt;
    if (f % 12 === 0 && f > 0) {
      assert.ok(f < 48 || Math.abs(anim - (phase + 0.5)) < 0.08, "jauh dari tapakan saat diketuk: " + (anim - phase));
      phase += 0.5;
      last = t;
    }
    const next = displayPhase(anim, { phase, rate: 5, since: t - last }, dt);
    assert.ok(next >= anim - 1e-12);
    if (f > 60) speeds.push((next - anim) / dt);
    anim = next;
  }
  const mean = speeds.reduce((a, b) => a + b) / speeds.length;
  assert.ok(Math.abs(mean - 2.5) < 0.1, "rata-rata " + mean);
  assert.ok(Math.min(...speeds) > 0.8 && Math.max(...speeds) < 4.5, `tersendat: ${Math.min(...speeds).toFixed(2)}..${Math.max(...speeds).toFixed(2)}`);
});

test("ayunan lengan: tangan tidak pernah lewat ke belakang kepala dan tidak menyilang badan", () => {
  for (const power of [0, 0.5, 1]) {
    for (let v = -1; v <= 1.001; v += 0.1) {
      for (const lean of [0.25, 0.9]) {
        const a = armSwing(v, { power, lean });
        const upper = a.shoulder - lean; // terhadap arah tegak
        assert.ok(upper < 1.0 && upper > -1.6, "lengan atas " + upper);
        assert.ok(upper + a.elbow < 2.65, "lengan bawah menekuk ke belakang: " + (upper + a.elbow));
        assert.ok(a.out > 0.1, "lengan menempel/masuk ke badan");
      }
    }
  }
});
