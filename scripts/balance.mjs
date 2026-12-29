// Mengukur keseimbangan balapan: peluang menang pemain simulasi melawan Bongkeng.
// Jalankan: node scripts/balance.mjs [skill lawan]
import { DISTANCE, STATS, RIVAL_SKILL, createRunner, createAI, rng, simulatePlayer, runRace } from "../game/race.js";

const N = 300;
const skill = Number(process.argv[2] || RIVAL_SKILL);
const cases = [
  ["rata ±10ms, ngebut 70%", { jitter: 0.01 }],
  ["rata ±20ms, ngebut 70%", { jitter: 0.02 }],
  ["agak rata ±35ms", { jitter: 0.035 }],
  ["kurang rata ±50ms", { jitter: 0.05 }],
  ["berantakan ±80ms", { jitter: 0.08 }],
  ["rata, tanpa ngebut", { jitter: 0.015, ngebutFrom: 999 }],
  ["rata, ngebut dari 30%", { jitter: 0.015, ngebutFrom: 0.3 * DISTANCE, ngebutLen: 0.7 * DISTANCE }],
  ["terlalu pelan (0.8x)", { jitter: 0.015, cadence: 0.8 }],
  ["mashing (2.1x)", { jitter: 0.02, cadence: 2.1, ngebutRate: 2.1 }],
  ["salah kaki 5%", { jitter: 0.015, wrongProb: 0.05 }],
];
for (const [name, o] of cases) {
  let wins = 0, tp = 0, ta = 0;
  for (let s = 1; s <= N; s++) {
    const pl = simulatePlayer(createRunner(STATS.kilat), rng(s * 7), { reaction: 0.18 + (s % 5) * 0.03, ...o });
    const ai = createAI(STATS.bongkeng, { seed: s * 13, skill });
    const res = runRace({ player: pl, ai });
    if (res.player < res.ai) wins++;
    tp += res.player;
    ta += res.ai;
  }
  console.log(`${name.padEnd(26)} menang ${String(Math.round((wins / N) * 100)).padStart(3)}%  pemain ${(tp / N).toFixed(2)} dtk  Bongkeng ${(ta / N).toFixed(2)} dtk`);
}
