import test from "node:test";
import assert from "node:assert/strict";
import { pickShot, finishArc } from "../game/shots.js";

test("kamera sinematik muncul saat ngebut, berganti potongan, lalu kembali", () => {
  assert.equal(pickShot(null, { time: 1, pos: 30, ngebut: 0 }), null);
  const a = pickShot(null, { time: 1, pos: 30, ngebut: 0.8 });
  assert.equal(pickShot(a, { time: 1.5, pos: 33, ngebut: 0 }), a, "potongan tidak boleh berkedip");
  const b = pickShot(a, { time: 2.5, pos: 40, ngebut: 0.8 });
  assert.notEqual(b.name, a.name);
  assert.equal(pickShot(b, { time: 4, pos: 45, ngebut: 0 }), null);
  assert.ok(pickShot(null, { time: 8, pos: 75, ngebut: 0 }), "meter terakhir selalu sinematik");
});

test("sapuan finis berakhir tepat di samping sebelum jendela dorong dada (97,6 m)", () => {
  assert.ok(finishArc(93).angle > 1);
  const end = finishArc(97.6);
  assert.ok(Math.abs(end.angle) < 1e-9 && Math.abs(end.radius - 6.6) < 1e-9);
});
