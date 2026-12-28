// Mengukur keseimbangan balapan: peluang menang pemain simulasi melawan Bongkeng
// pada berbagai tingkat akurasi ketukan. Jalankan: node scripts/balance.mjs
import { STATS, createRunner, createAI, rng, simulatePlayer, runRace } from "../game/race.js";

const N = 300;
const skill = Number(process.argv[2] || 0.84);
for (const acc of [0.02, 0.04, 0.06, 0.08, 0.1, 0.14, 0.25]) {
  let wins = 0, tp = 0, ta = 0;
  for (let s = 1; s <= N; s++) {
    const pl = simulatePlayer(createRunner(STATS.kilat), rng(s * 7), { accuracy: acc, reaction: 0.18 + (s % 5) * 0.03 });
    const ai = createAI(STATS.bongkeng, { seed: s * 13, skill });
    const res = runRace({ player: pl, ai });
    if (res.player < res.ai) wins++;
    tp += res.player;
    ta += res.ai;
  }
  console.log(`akurasi ±${Math.round(acc * 1000)}ms: menang ${Math.round((wins / N) * 100)}%  waktu pemain ${(tp / N).toFixed(2)} dtk  Bongkeng ${(ta / N).toFixed(2)} dtk`);
}
