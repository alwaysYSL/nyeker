// Penempatan penonton: tidak boleh ada kotak badan yang saling tumpang tindih.
import test from "node:test";
import assert from "node:assert/strict";
import { placeCrowd } from "../src/crowd-place.js";

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const boxes = [
  { minX: -0.3, maxX: 0.3, minZ: -0.16, maxZ: 0.16 },
  { minX: -0.31, maxX: 0.31, minZ: -0.22, maxZ: 0.16 }, // pegang HP
];
const world = (p) => ({ x0: p.x + p.fp.minX, x1: p.x + p.fp.maxX, z0: p.z + p.fp.minZ, z1: p.z + p.fp.maxZ });
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

test("penonton tidak saling tembus, tidak menabrak tiang, dan celah kamera kosong", () => {
  const gapAt = [-89, -104, 1];
  const obstacles = [{ x: 2.9, z: 1.2, r: 0.08 }, { x: -2.9, z: -100, r: 0.08 }];
  for (const seed of [5, 11, 99]) {
    const people = placeCrowd({ r: rng(seed), boxes, zFrom: 9, zTo: -108, rows: 3, rowX: 2.46, gapAt, obstacles });
    assert.ok(people.length > 700, "masih ramai: " + people.length);
    const all = people.map(world);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]), `tumpang tindih ${i} & ${j}`);
      for (const o of obstacles) assert.ok(!overlap(all[i], { x0: o.x - o.r, x1: o.x + o.r, z0: o.z - o.r, z1: o.z + o.r }), "menabrak tiang");
      if (people[i].side === gapAt[2]) assert.ok(all[i].z1 <= gapAt[1] + 1e-9 || all[i].z0 >= gapAt[0], "mengisi celah kamera");
    }
  }
});
