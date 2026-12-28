# Nyeker: Balap Lari 100 Meter (nama sementara)

Mockup visual untuk game tentang balap lari jalanan tengah malam di gang-gang
Indonesia: dari balapan liar dengan taruhan sampai menjadi turnamen resmi.
Gameplay utama adalah balapan lari 100 meter yang mengandalkan skill, ditambah
sistem RPG (stats, kondisi harian) dan aktivitas sampingan.

Repo ini berisi **prototipe balapan yang bisa dimainkan** (`index.html`) dan
**mockup visual** tiga alternatif gaya (`mockup.html`, `comic.html`). Semua model,
dunia, animasi, efek, dan suara dibuat lewat kode, tanpa file aset 3D atau audio.

## Prototipe balapan (`index.html`)

Satu balapan 100 meter: Si Kilat (pemain) melawan Bongkeng, taruhan 150rb duit
jalanan. Gaya visual alt3: karakter dan dunia arsiran komik, UI ala Persona.

Alur: menu → perkenalan lawan (VS + perbandingan stats) → garis start → hitungan
(SATU, DUA, TIGA) → lari → slow-mo di 7 meter terakhir → hasil + pesan bandar.

Cuplikan layar ada di `docs/prototipe/` (`game-1-menu.png` sampai `game-7-result.png`).

### Kontrol

| Aksi | Layar sentuh | Keyboard |
|---|---|---|
| Start | Tahan layar kanan, lepas saat "TIGA!" (awas "tiga" palsu dari penonton; curi start 2x = diskualifikasi) | Tahan lalu lepas SPASI |
| Ritme | Ketuk layar kanan saat lingkaran luar pas di cincin biru. Mengetuk asal bikin kesandung | SPASI (atau J/K) |
| GAS | Tahan layar kiri. Lebih cepat 10%, tapi stamina terkuras | Tahan SHIFT (atau F) |
| Dorong dada | Usap ke atas 0,3–2,4 m sebelum garis finis | W / ↑ |
| Lanjut / kembali | Tombol di layar | Enter / Esc |

Stats (Ledakan, Kecepatan, Stamina, Reaksi, Teknik, Mental) menentukan batas
kemampuan; skill pemain menentukan seberapa dekat ke batas itu. Di 42 m Bongkeng
mengejek, dan jendela ritme mengecil tergantung Mental.

### Pengaturan

- **Kualitas** (tinggi/sedang/rendah) di menu. Turun otomatis kalau FPS di bawah 24.
- **Suara** di menu. Semua suara disintesis (Web Audio), teriakan memakai TTS
  bahasa Indonesia kalau tersedia di perangkat.
- Duit jalanan (awal 500rb) dan rekor waktu tersimpan di `localStorage` (`nyeker.*`).
  Duit bisa minus (utang); tidak bisa dibeli dengan uang asli.

Parameter URL untuk pengujian: `?q=rendah|sedang|tinggi`, `?mode=race` (langsung ke
perkenalan lawan), `?debug=1` (membuka `window.__nyeker`), `?manual=1` (loop
render berhenti, langkah waktu dijalankan manual lewat `__nyeker.step()`).

### Tes dan balance

```bash
npm test           # 7 tes simulasi balapan (node --test)
npm run balance    # peluang menang vs Bongkeng per tingkat akurasi ritme
```

Simulasi balapan (`game/race.js`) murni tanpa grafik, jadi angka di tes sama
dengan yang dipakai game. Hasil balance saat ini (waktu Bongkeng 11,58 dtk):

| Akurasi ketukan | Menang | Waktu pemain |
|---|---|---|
| ±20 ms | 90% | 11,36 dtk |
| ±60 ms | 79% | 11,43 dtk |
| ±80 ms | 56% | 11,53 dtk |
| ±100 ms | 30% | 11,71 dtk |
| ±140 ms | 6% | 12,29 dtk |

## Tiga alternatif gaya

| Folder | Gaya | Ringkasan |
|---|---|---|
| `alt1/` | Cel-shading + UI ala Persona | UI tegas merah-kuning-hitam, panel miring, halftone, aksen arcade. Karakter versi 1 (sederhana). |
| `alt2/` | Arsiran komik | Terinspirasi Dustborn: bayangan berupa arsiran garis, garis tinta di semua tepi, efek bunyi dan balon kata. Karakter versi 2 (lebih detail). |
| `alt3/` | **Gabungan (pilihan saat ini)** | Karakter dan dunia gaya komik dari alternatif 2, UI ala Persona dari alternatif 1. |

Papan ringkasan tiap alternatif: `alt1/screenshots/nyeker-0-papan-semua.png`,
`alt2/nyeker-komik-0-papan-semua.png`, `alt3/nyeker-gabungan-0-papan-semua.png`.

## Keputusan desain sejauh ini

- **Layar landscape.** Lorong penonton lebih lebar dan cocok untuk streamer.
- **Kamera balapan:** start dari belakang pelari (rendah), tengah lari dikejar dari
  samping-belakang dengan sudut lebar, finis pindah ke samping dengan slow-mo
  untuk momen "dorong dada".
- **Taruhan** tetap ada sebagai bagian cerita, memakai mata uang dalam game
  ("duit jalanan") yang tidak bisa dibeli dengan uang asli, dan hilang ketika
  cerita masuk ke turnamen resmi.
- **Semua dibuat lewat kode**, tanpa artis atau aset berbayar.

## Membuka di browser

Harus lewat server HTTP (bukan `file://`) karena memakai ES module:

```bash
npx serve .        # atau: python3 -m http.server 8080
```

Lalu buka `index.html` (game) atau halaman mockup di bawah. Bisa juga lewat
GitHub Pages: Settings → Pages → Deploy from branch → `main` / `(root)`.
Ukuran layar acuan 844 x 390 (HP landscape).

| Halaman | Isi |
|---|---|
| `index.html` | Prototipe balapan (bisa dimainkan) |
| `mockup.html?s=<layar>` | Alternatif 1. Layar: `title`, `start`, `race`, `finish`, `result`, `day`, `styles` |
| `mockup.html?style=comic&s=<layar>` | Alternatif gabungan (alt3), layar yang sama kecuali `styles` |
| `comic.html?s=<layar>` | Alternatif 2. Layar: `sheet`, `face`, `race`, `finish`, `day` |
| `board.html`, `board2.html`, `board3.html` | Papan ringkasan alt1, alt2, alt3 |

## Struktur kode

```
game/main.js        prototipe: alur layar, input, kamera, HUD, simpan data
game/race.js        simulasi balapan murni (stats, ritme, GAS, dorong dada, AI lawan)
game/anim.js        animasi lari prosedural (siklus langkah, condong, kibaran ikat kepala)
game/audio.js       efek suara sintetis dan teriakan
game/style.css      UI game
tests/              tes simulasi balapan
scripts/balance.mjs cek peluang menang per tingkat skill
src/main.js         adegan & UI alternatif 1 (+ mode ?style=comic)
src/scene.js        arena gang malam/siang: jalan, rumah, tiang listrik, penonton, lampu
src/character.js    karakter versi 1 (rig sendi + pose)
src2/comic.js       material arsiran + pass garis tinta (deteksi tepi depth/normal)
src2/character2.js  karakter versi 2: bentuk anatomis, wajah ekspresif, jersey bertekstur
src2/main2.js       adegan & UI alternatif 2
vendor/three/       three.js 0.188 (MIT)
fonts/              Anton, Permanent Marker (SIL Open Font License)
```

## Keterbatasan yang diketahui

- Baru satu balapan dan satu lawan. Belum ada cerita, jadwal harian, latihan
  stats, atau aktivitas sampingan.
- Karakter masih tersusun dari bentuk dasar; penonton masih model sederhana.
- Performa di HP kelas bawah belum diuji di perangkat sungguhan.
- Arsiran sudah dipindah ke ruang objek (triplanar), jadi garis menempel di
  permukaan saat kamera bergerak. Ini juga berlaku untuk halaman mockup alt2/alt3,
  sehingga tampilannya sedikit berbeda dari gambar PNG lama.
