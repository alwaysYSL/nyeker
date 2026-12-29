// Penempatan penonton tanpa tumpang tindih: tiap baris diisi berurutan sepanjang jalan,
// dan tiap orang memesan kotak (dilihat dari atas) seukuran badannya sendiri.
// Goyangan penonton hanya naik-turun, jadi kotak yang terpisah tetap terpisah saat animasi.

// Kotak dunia (relatif ke posisi orang) dari kotak lokal badan yang diskalakan lalu diputar.
export function footprint(box, yaw, sx, sz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const out = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const x of [box.minX * sx, box.maxX * sx]) {
    for (const z of [box.minZ * sz, box.maxZ * sz]) {
      const wx = x * c + z * s;
      const wz = -x * s + z * c;
      out.minX = Math.min(out.minX, wx);
      out.maxX = Math.max(out.maxX, wx);
      out.minZ = Math.min(out.minZ, wz);
      out.maxZ = Math.max(out.maxZ, wz);
    }
  }
  return out;
}

export const ROW_PITCH = 0.52; // jarak antar baris (m)
const MIN_GAP = 0.01; // celah minimum antar kotak (kotaknya sudah termasuk garis tepi)

// boxes: kotak lokal tiap varian. rowX: jarak baris terdepan dari tengah jalan.
// gapAt: [zMax, zMin, side] celah kamera. obstacles: tiang {x, z, r}.
export function placeCrowd({ r, boxes, zFrom, zTo, rows, rowX, spread = 0.1, gapAt = null, obstacles = [] }) {
  const people = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < rows; row++) {
      let top = zFrom - r() * 0.4; // batas z yang masih kosong
      for (;;) {
        const variant = Math.floor(r() * boxes.length);
        const s = 0.9 + r() * 0.13;
        const sx = s * (0.96 + r() * 0.08);
        let turn = (r() - 0.5) * 0.8;
        // maju-mundur supaya barisan tidak lurus: hanya baris terdepan (ke arah jalan) dan
        // paling belakang (menjauhi jalan) yang punya ruang tanpa menabrak baris lain
        const shift = row === 0 ? -r() * 0.1 : row === rows - 1 ? r() * 0.1 : 0;
        const x = side * (rowX + row * ROW_PITCH + shift);
        const gap = MIN_GAP + r() * spread;
        let fp = footprint(boxes[variant], side * Math.PI / 2 + turn, sx, s);
        // badan terlalu serong untuk jarak antar baris: luruskan
        while (Math.max(-fp.minX, fp.maxX) > ROW_PITCH / 2 - 0.005 && Math.abs(turn) > 0.01) {
          turn /= 2;
          fp = footprint(boxes[variant], side * Math.PI / 2 + turn, sx, s);
        }
        const z = top - gap - fp.maxZ;
        const low = z + fp.minZ;
        if (low < zTo) break;
        if (gapAt && side === gapAt[2] && low < gapAt[0] && z + fp.maxZ > gapAt[1]) {
          top = gapAt[1];
          continue;
        }
        const hit = obstacles.find((o) => Math.abs(o.x - x - (fp.minX + fp.maxX) / 2) < o.r + (fp.maxX - fp.minX) / 2 && low < o.z + o.r && z + fp.maxZ > o.z - o.r);
        if (hit) {
          top = hit.z - hit.r;
          continue;
        }
        people.push({ side, row, variant, x, z, yaw: side * Math.PI / 2 + turn, sx, s, fp });
        top = low;
      }
    }
  }
  return people;
}
