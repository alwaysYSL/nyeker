// Pose sebelum lomba: kedua telapak menapak, lutut benar, gerak halus, badan condong lurus.
import test from "node:test";
import assert from "node:assert/strict";
import { footHeight, HIP_DROP } from "../game/gait.js";
import { newPose, introPose, idlePose, readyPose } from "../game/pose.js";

// tinggi titik terendah tiap kaki dari aspal (bidang samping)
function feet(P) {
  const p = P.pelvis[0];
  const sock = P.rootY - HIP_DROP * Math.cos(p);
  const h = (s) => sock + footHeight(P["hip" + s][0] + p, P["knee" + s][0], P["ankle" + s][0]) + HIP_DROP;
  return [h("L"), h("R")];
}

const CASES = [
  ["perkenalan Kilat", (o, t) => introPose(o, t, "kilat", false)],
  ["perkenalan Bongkeng", (o, t) => introPose(o, t, "bongkeng", true)],
  ["pemanasan", (o, t) => idlePose(o, t, false)],
  ["pemanasan (cermin)", (o, t) => idlePose(o, t, true)],
  ...[0, 0.45, 1].map((d) => [`siap depth ${d}`, (o, t) => readyPose(o, t, d, false)]),
  ["siap (cermin)", (o, t) => readyPose(o, t, 1, true)],
];

test("pose diam: kedua telapak menapak aspal, tidak melayang atau tenggelam", () => {
  for (const [name, f] of CASES) {
    for (let t = 0; t < 6; t += 0.05) {
      const [l, r] = feet(f(newPose(), t));
      assert.ok(Math.abs(l) < 0.004 && Math.abs(r) < 0.004, `${name}: telapak ${l.toFixed(3)} / ${r.toFixed(3)} di t=${t.toFixed(2)}`);
    }
  }
});

test("pose diam: lutut tidak terbalik dan gerak antarframe halus", () => {
  for (const [name, f] of CASES) {
    let prev = null;
    for (let t = 0; t < 6; t += 1 / 60) {
      const P = f(newPose(), t);
      assert.ok(P.kneeL[0] <= 1e-9 && P.kneeR[0] <= 1e-9, `${name}: lutut menekuk terbalik di t=${t.toFixed(2)}`);
      if (prev) {
        for (const k of Object.keys(P)) {
          const a = [].concat(P[k]), b = [].concat(prev[k]);
          for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.1, `${name}: ${k} melompat di t=${t.toFixed(2)}`);
        }
      }
      prev = P;
    }
  }
});

test("posisi siap: condong lurus ke depan, makin dalam saat hitungan berlanjut", () => {
  const lean = (d) => { const P = readyPose(newPose(), 0, d, false); return -(P.pelvis[0] + P.spine[0] + P.chest[0]); };
  const head = (d) => { const P = readyPose(newPose(), 0, d, false); return P.pelvis[0] + P.spine[0] + P.chest[0] + P.neck[0]; };
  assert.ok(lean(0) > 0.45 && lean(1) > lean(0) + 0.1, `condong ${lean(0).toFixed(2)} -> ${lean(1).toFixed(2)}`);
  // kepala tidak menunduk melebihi badan dan tidak mendongak ke langit
  for (const d of [0, 1]) assert.ok(head(d) < 0 && head(d) > -0.4, "kepala " + head(d).toFixed(2));
  // badan lurus: tiap sendi badan condong searah, tidak ada yang melengkung balik
  const P = readyPose(newPose(), 0, 1, false);
  assert.ok(P.pelvis[0] < 0 && P.spine[0] < 0 && P.chest[0] < 0, "punggung melengkung balik");
  // kaki belakang di ujung jari, kaki depan rata
  assert.ok(P.ankleR[0] + P.kneeR[0] + P.hipR[0] + P.pelvis[0] < -0.5, "kaki belakang tidak jinjit");
});
