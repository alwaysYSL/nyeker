# Nyeker: Balap Lari 100 Meter (nama sementara)

Mockup visual untuk game tentang balap lari jalanan tengah malam di gang-gang
Indonesia: dari balapan liar dengan taruhan sampai menjadi turnamen resmi.
Gameplay utama adalah balapan lari 100 meter yang mengandalkan skill, ditambah
sistem RPG (stats, kondisi harian) dan aktivitas sampingan.

Repo ini baru berisi **mockup visual** (gambar statis yang dirender dari adegan 3D),
belum game yang bisa dimainkan. Semua model, dunia, dan efek dibuat lewat kode,
tanpa file aset 3D.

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

## Membuka mockup

Harus lewat server HTTP (bukan `file://`) karena memakai ES module:

```bash
npx serve .        # atau: python3 -m http.server 8080
```

Ukuran layar acuan 844 x 390 (HP landscape).

| Halaman | Isi |
|---|---|
| `index.html?s=<layar>` | Alternatif 1. Layar: `title`, `start`, `race`, `finish`, `result`, `day`, `styles` |
| `index.html?style=comic&s=<layar>` | Alternatif gabungan (alt3), layar yang sama kecuali `styles` |
| `comic.html?s=<layar>` | Alternatif 2. Layar: `sheet`, `face`, `race`, `finish`, `day` |
| `board.html`, `board2.html`, `board3.html` | Papan ringkasan alt1, alt2, alt3 |

## Struktur kode

```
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

- Arsiran dihitung di ruang layar, jadi akan terlihat "diam" saat kamera bergerak.
  Untuk game sungguhan perlu dipindah ke ruang objek.
- Karakter masih tersusun dari bentuk dasar dan belum dianimasikan.
- Penonton masih model sederhana.
