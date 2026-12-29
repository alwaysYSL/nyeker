// Sutradara kamera balapan: fungsi murni supaya bisa diuji.

export const SHOTS = ["samping", "depan", "rendah"];
const HOLD = 1.35; // lama satu potongan (detik)
const LAST = 72; // dari meter ini kamera selalu sinematik

// prev: {name, i, at, on} atau null (kamera kejar biasa). Mulai saat ngebut atau di meter
// terakhir; ganti potongan tiap HOLD detik; histeresis supaya tidak kedip di batas ngebut.
export function pickShot(prev, { time, pos, ngebut }) {
  const last = pos >= LAST;
  if (!prev) return (ngebut > 0.35 && pos > 8) || last ? { name: SHOTS[0], i: 0, at: time } : null;
  if (time - prev.at < HOLD) return prev;
  if (ngebut < 0.15 && !last) return null;
  const i = prev.i + 1;
  return { name: SHOTS[i % SHOTS.length], i, at: time };
}

// Sapuan slow-mo: lead = posisi pelari terdepan (93 m mulai, 97 m sudah tepat di samping).
export function finishArc(lead) {
  const p = Math.max(0, Math.min(1, (lead - 93) / 4));
  const e = p * p * (3 - 2 * p);
  return { angle: (1 - e) * 1.25, radius: 4.2 + 2.4 * e, height: 0.4 + 0.45 * e, fov: 46 - 16 * e };
}
