// Data lagu dan hitungan ketukan (murni, tanpa Web Audio, supaya bisa diuji di Node).
//
// Lagu: "New Factory" (129 BPM) dan "Night Club Chill" (100 BPM) dari T&T Free Cyberpunk
// Pack 2, karya Alexander Ehlers (tricksntraps), lisensi CC0. Masing-masing dipotong jadi
// satu loop yang pas di batas birama (lihat audio/README.md untuk cara memotongnya).
//
// beat0 = detik di dalam file tempat ketukan 0 (awal loop) berbunyi.
// loopBeats = panjang loop dalam ketukan (8 birama = 32, 16 birama = 64).

export const TRACKS = {
  balapan: { url: "audio/balapan-129.mp3", bpm: 129, beat0: 0.0496, loopBeats: 32, gain: 1 },
  menu: { url: "audio/menu-100.mp3", bpm: 100, beat0: 0.05, loopBeats: 64, gain: 0.85 },
};

export const beatLen = (t) => 60 / t.bpm;

export function loopPoints(t) {
  return { start: t.beat0, end: t.beat0 + t.loopBeats * beatLen(t) };
}

// Posisi di dalam file untuk ketukan b (b boleh melewati panjang loop: loop diulang).
export function bufferTimeOfBeat(t, b) {
  const n = ((b % t.loopBeats) + t.loopBeats) % t.loopBeats;
  return t.beat0 + n * beatLen(t);
}

// Jadwal hitung mundur pada ketukan: mulai di birama berikutnya.
// SATU di ketukan 0, DUA di ketukan 2, TIGA di ketukan 4 + acak(0..3) supaya tidak bisa ditebak.
// Teriakan "tiga" palsu (kadang) satu ketukan sebelum TIGA.
export function countdownBeats(nowBeat, rnd = Math.random) {
  const b0 = Math.ceil((nowBeat + 1.5) / 4) * 4;
  const go = b0 + 4 + Math.floor(rnd() * 4);
  const fake = go - b0 >= 5 && rnd() < 0.45 ? go - 1 : null;
  return { satu: b0, dua: b0 + 2, fake, go };
}
