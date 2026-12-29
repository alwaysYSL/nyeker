# Nyeker: Balap Lari 150 Meter (nama sementara)

Mockup visual untuk game tentang balap lari jalanan tengah malam di gang-gang
Indonesia: dari balapan liar dengan taruhan sampai menjadi turnamen resmi.
Gameplay utama adalah balapan lari 150 meter yang mengandalkan skill, ditambah
sistem RPG (stats, kondisi harian) dan aktivitas sampingan.

Rencana game ke depan: [alur utama lari + RPG](docs/desain/alur-utama.md) dan
[fondasi stats dan skill](docs/desain/fondasi-stats.md).

Repo ini berisi **prototipe balapan yang bisa dimainkan** (`index.html`) dan
**mockup visual** tiga alternatif gaya (`mockup.html`, `comic.html`). Semua model,
dunia, animasi, efek, dan suara dibuat lewat kode, tanpa file aset 3D atau audio.

## Prototipe balapan (`index.html`)

Satu balapan 150 meter: Si Kilat (pemain) melawan Bongkeng, taruhan 150rb duit
jalanan. Gaya visual alt3: karakter dan dunia arsiran komik, UI ala Persona.

Alur: menu → perkenalan lawan (VS + perbandingan stats) → garis start → hitungan
(SATU, DUA, TIGA) → lari → slow-mo di 7 meter terakhir → hasil + pesan bandar.
Begitu pelari pertama menyentuh garis finis ada "foto finis" 0,9 detik (kamera dari depan
garis, pita putus, kilatan), lalu layar hasil muncul tanpa menunggu pelari kedua. Kalau Kilat menang,
sisa lari Bongkeng disimulasikan instan untuk mendapat waktunya; kalau Kilat kalah,
waktunya tertulis "BELUM FINIS" dan selisihnya ditampilkan sebagai sisa jarak (meter).

Cuplikan layar ada di `docs/prototipe/` (`game-1-menu.png` sampai `game-7-result.png`).

### Kontrol

| Aksi | Layar sentuh | Keyboard |
|---|---|---|
| Start | Tahan jempol di layar, lepas saat "TIGA!" (awas "tiga" palsu dari penonton; curi start 2x = diskualifikasi) | Tahan lalu lepas SPASI (atau F / J) |
| Lari | Ketuk layar kiri dan kanan bergantian: jempol kiri = kaki kiri, jempol kanan = kaki kanan. Jaga irama rata di zona PAS | F dan J (atau A/L, ← →) |
| Ngebut | Ketuk lebih cepat dari zona PAS: sampai +10% lebih kencang, stamina terkuras | sama, lebih cepat |
| Dorong dada | Usap ke atas 0,3–2,4 m sebelum garis finis | W / ↑ |
| Lanjut / kembali | Tombol di layar | Enter / Esc |

Stats (Ledakan, Kecepatan, Stamina, Reaksi, Teknik, Mental) menentukan batas
kemampuan; skill pemain menentukan seberapa dekat ke batas itu. Di 42 m Bongkeng
mengejek, dan zona PAS menyempit sementara tergantung Mental.

### Mekanik lari: kiri-kanan

Tidak ada ketukan yang harus pas milidetik dan tidak ada lingkaran yang harus ditatap. Yang
dinilai hanya dua hal: **bergantian** dan **rata**.

- **Irama** = langkah per detik, dihitung dari jarak antar ketukan. Tiap pelari punya zona
  nyaman dari stat Teknik (Kilat: tengah 5 langkah/detik, zona ±19%).
  - di bawah zona: **PELAN**, kecepatan turun dengan kuadrat irama (0,7x zona ≈ 15 dtk);
    di zona **PAS**: kecepatan penuh;
  - di atas zona: **NGEBUT**, sampai +10% lebih kencang, tapi stamina terkuras
    (pengganti tombol GAS, pakai di akhir);
  - lebih dari 2x zona nyaman: kaki tidak sempat menapak, **kesandung**.
- **Rata**: jarak antar ketukan yang naik-turun menurunkan bentuk lari (sampai −35%).
- **Salah kaki** (jempol yang sama dua kali): kesandung kecil.

Semua umpan balik ada di tubuh pelari: kakinya bergerak tepat saat jempol menyentuh layar,
cahaya di aspal bawah pelari menyala biru (PAS) atau oranye (NGEBUT), letupan kecil di bawah
kaki yang diketuk, badan goyang dan lengan berantakan kalau irama tidak rata, membungkuk
ngos-ngosan kalau stamina habis. Meter irama kecil
(PELAN | PAS | NGEBUT) ada tepat di bawah kaki, dan teks hanya muncul saat zona berganti
atau salah kaki. Slow-mo 7 m terakhir: irama terakhir dipertahankan, fokus ke dorong dada.

Gaya lari berubah halus mengikuti irama (`game/gait.js`, `game/anim.js`):

- **Pelan:** badan hampir tegak (±10°), lutut rendah, tumit tidak sampai pantat, lengan pendek dan rileks.
- **Pas:** postur sprinter (±12°), lengan mengayun sampai lewat pinggul.
- **Ngebut:** gaya anime: menukik (±37°) sebagai satu garis dari telapak yang mendorong
  sampai kepala; kaki dorong lurus sampai ujung jari lalu tumit dilipat ke pantat; lutut
  setinggi pinggul dengan betis tegak; kaki mendarat di bawah badan (tidak dijulurkan jauh);
  kepalan depan naik ke depan wajah, siku belakang terlempar ke belakang-atas; mulut berteriak. Di 30 m terakhir semua pelari sedikit lebih habis-habisan, tapi gaya
  anime penuh hanya untuk yang benar-benar ngebut.
- Kaki tumpu dikunci ke aspal: sapuannya saat menapak sama dengan jarak yang ditempuh badan
  (kecepatan / irama), jadi kaki tidak meluncur di irama mana pun.
- Condong badan datang dari pinggul dan lurus sampai kepala, seperti sprinter sungguhan,
  bukan membungkuk di pinggang. Separuh condongnya dari pinggul (ngebut: pinggul 18°,
  punggung dan dada 18°); dulu ngebut membungkuk 50° hanya dari pinggang. Tiap langkah badan
  sedikit menunduk saat menahan beban dan tegak lagi saat melayang; dada dan kepala tertinggal
  satu-dua frame supaya tidak kaku.
- Dorong dada dan kesandung masuk-keluar dengan halus (dorong dada memakai pegas teredam,
  jadi tidak tersentak di frame pertama slow-mo); ekor ikat kepala tertiup ke belakang.

Pose sebelum lomba disusun dari posisi telapak di aspal (IK dua tulang, `game/pose.js`),
jadi kedua kaki selalu menapak, dan antarpose dicampur ±0,3 detik:

- **Perkenalan (VS):** Kilat mantul di ujung kaki dengan kepalan di depan dada; Bongkeng
  bersilang tangan, dagu terangkat, berat badan bergoyang santai.
- **Pemanasan di garis start:** mantul bergantian di ujung kaki, lengan lemas dikibas.
- **Siap (SATU, DUA):** kaki depan di garis, kaki belakang jinjit, lutut menekuk, badan
  condong lurus dan makin dalam tiap hitungan; napas dan getar tegang kecil. Saat TIGA,
  lari dimulai dari pose siap terakhir.

Kamera saat ngebut tetap dari belakang: sudut melebar dulu (pelari seperti melesat), lalu
kamera menyusul merunduk dekat aspal, mendekat, mendongak ke pelari, dan miring pelan
bolak-balik (2–5°). Saat slow-mo kamera memutar halus dari belakang ke samping selama
±3,4 m, selesai sebelum jendela dorong dada. Kalau sistem meminta gerak dikurangi, kamera
tidak miring dan slow-mo langsung ke kamera samping.

Waktu ketukan diambil dari `event.timeStamp` sentuhan dan simulasi dikunci ke jam, jadi irama
tetap terukur rata walau HP sempat tersendat. Jeda speaker/Bluetooth tidak berpengaruh lagi,
jadi kalibrasi dihapus.

Lagu balapan berputar sejak Kilat di garis start dan SATU, DUA, TIGA jatuh di ketukan lagu
(TIGA di ketukan acak ke-4 sampai ke-7 setelah SATU). Penonton melompat mengikuti ketukan.

### Audio

Lagu dan sorakan adalah rekaman berlisensi bebas (CC0 / CC BY 4.0), efek pendek dari Kenney
(CC0) dan dua efek buatan sendiri. Daftar lengkap, lisensi, dan cara membuat ulang ada di
[`audio/README.md`](audio/README.md). Total ±1,2 MB.

Setiap bunyi = satu `AudioBufferSourceNode` yang memutar data jadi. Versi sebelumnya
menyintesis musik secara real-time (puluhan oscillator, filter, panner, dan reverb konvolusi
per detik); di HP thread audio kehabisan waktu saat GPU sibuk, terdengar kresek. Konteks
audio sekarang memakai `latencyHint: "playback"` (buffer lebih besar, tahan HP sibuk).

### Pengaturan

- Menu **Pengaturan**: kualitas, suara (efek), musik, getar (saat salah kaki / kesandung).
- **Kualitas** (tinggi/sedang/rendah) turun otomatis kalau FPS di bawah 24.
- Duit jalanan (awal 500rb) dan rekor waktu tersimpan di `localStorage` (`nyeker.*`).
  Duit bisa minus (utang); tidak bisa dibeli dengan uang asli.

Parameter URL untuk pengujian: `?res=1` (skala resolusi dunia 3D, 0.5–1; bawaan: sedang 0.85, lainnya 1), `?bench=res` (tiga skala resolusi x tiga kualitas, ±2 menit), `?bench=1` (uji performa di HP: ±1 menit, mengukur FPS dengan fitur grafis dimatikan satu per satu), `?fps=1` (penghitung FPS di bawah layar), `?q=rendah|sedang|tinggi`, `?shell=1|2|3` (tingkat detail penonton yang masih memakai cangkang outline), `?mode=race` (langsung ke
perkenalan lawan), `?model=3d` (pelari memakai model 3D glTF dari `assets/model/`, lihat bagian Model 3D pelari), `?debug=1` (membuka `window.__nyeker`), `?manual=1` (loop
render berhenti, langkah waktu dijalankan manual lewat `__nyeker.step()`).

### Performa

Target 60 fps di HP. Teknik yang dipakai (semuanya tanpa mengubah tampilan):

- **Cahaya lampu jalan dipanggang** (`src2/bakelight.js`): 5 lampu jalan + 2 sorot motor tidak
  bergerak, jadi cahayanya ke dunia dihitung sekali saat dimuat ke tekstur 3D. Per piksel
  tinggal membaca tekstur + satu lampu pelari. Di Realme RMX2193 (Mali-G52) lampu adalah
  beban terbesar: mematikannya menaikkan 42 -> 58 fps di kualitas sedang.
- **Sedang menggambar dunia 3D di 85% resolusinya** (teks dan tombol tetap tajam). Hasil
  `?bench=res` di Realme RMX2193: 44,7 -> 57,3 fps, frame lambat 33% -> 4%; 75% tidak
  menambah lagi (57,4).
- **Satu pass adegan (MRT).** Warna dan normal untuk garis tinta ditulis sekaligus ke dua
  target. Dulu adegan digambar dua kali (pass normal + pass warna).
- **Target 8 bit.** Warna disimpan sRGB 8 bit, normal 8 bit (dulu half-float), jadi
  bandwidth memori pass tinta turun separuh.
- **Karakter dipanggang** (`src2/bake.js`): ±64 bagian tubuh + cangkang outline per
  karakter jadi 4-6 SkinnedMesh dengan skinning kaku (satu tulang per vertex). Rig dan
  animasi tidak berubah.
- **Penonton per potongan 12 m** dengan frustum culling dan 3 tingkat detail menurut
  jarak (dikoreksi FOV kamera). Baris terdepan digambar duluan supaya baris belakang
  ditolak uji depth.
- **Benda statis digabung** (tiang spanduk, lengan lampu, motor, kabel) dan matriks dunia
  statis tidak dihitung ulang tiap frame.
- **Shader:** lampu titik/sorot dilewati kalau pikselnya di luar jangkauan; arsiran
  dilewati di area terang (turunan layar diambil sekali di awal).
- **HUD:** DOM hanya ditulis kalau nilainya berubah; bilah dan penanda bergerak dengan
  `transform`; lingkaran ritme jadi lapisan composited.
- **Audio:** rekaman diputar langsung dari buffer (tanpa sintesis real-time).
- **Layar 120 Hz:** frame yang datang < 10,5 ms setelah frame terakhir dilewati, jadi
  GPU menggambar 60 fps rata (dulu 120x/detik dan tersendat). Layar 60/90 Hz tidak berubah.
- **Penonton jauh lebih ringan:** di tingkat detail terjauh leher dan masker dilewati
  (tertutup kepala), tabung dan bola memakai sisi paling sedikit. Kalau pass tinta menyala,
  cangkang outline penonton hanya digambar untuk tingkat detail terdekat, karena siluet
  penonton yang lebih jauh sudah tergambar oleh garis tinta (`?shell=1`, bawaan;
  `?shell=3` = cangkang di semua tingkat seperti dulu).
- **Tanpa layout paksa:** animasi teks (PAS!, TIGA!) diulang lewat Web Animations API,
  tidak lagi membaca `offsetWidth` setiap ketukan.

Di adegan lari (pengukuran di renderer perangkat lunak, jadi angka mutlaknya tidak
mewakili HP): draw call 664 → 67, segitiga 1,10 juta → 0,38 juta, waktu frame turun
±43%, waktu JavaScript render ±50%. Penghematan penonton (kualitas sedang): segitiga di
garis start 372 rb → 280 rb, saat lari 307 rb → 260 rb (ngebut 236 rb → 201 rb), draw call
di garis start 87 → 73.

### Tes dan balance

```bash
npm test           # 22 tes: simulasi balapan, siklus langkah, pose diam, hitungan ketukan lagu (node --test)
npm run balance    # peluang menang vs Bongkeng untuk berbagai gaya mengetuk
```

Simulasi balapan (`game/race.js`) murni tanpa grafik, jadi angka di tes sama
dengan yang dipakai game. Hasil balance saat ini (skill lawan 0,66, Bongkeng ±11,79 dtk;
"±ms" = simpangan jarak antar ketukan):

| Gaya mengetuk | Menang | Waktu pemain |
|---|---|---|
| rata ±10 ms, ngebut dari 70 m | 82% | 11,67 dtk |
| rata ±20 ms, ngebut dari 70 m | 78% | 11,68 dtk |
| agak rata ±35 ms | 44% | 11,79 dtk |
| kurang rata ±50 ms | 6% | 12,07 dtk |
| rata, tanpa ngebut | 52% | 11,76 dtk |
| terlalu pelan (0,8x zona) | 16% | 11,93 dtk |
| salah kaki 5% ketukan | 9% | 12,15 dtk |
| asal cepat (2,1x zona) | 0% | 19,28 dtk |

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
  samping-belakang dengan sudut lebar (ngebut: merunduk dan miring, tetap dari belakang),
  lalu memutar halus ke samping saat slow-mo untuk momen "dorong dada". Tidak ada potongan
  kamera selama lari.
- **Taruhan** tetap ada sebagai bagian cerita, memakai mata uang dalam game
  ("duit jalanan") yang tidak bisa dibeli dengan uang asli, dan hilang ketika
  cerita masuk ke turnamen resmi.
- **Semua dibuat lewat kode**, tanpa artis atau aset berbayar. Model 3D pelari juga
  dihasilkan dari skrip Blender (`tools/model/pelari.py`), jadi bisa dibuat ulang kapan saja.

## Model 3D pelari (opsional, `?model=3d`)

Kilat dan Bongkeng punya model 3D (`assets/model/kilat.glb`, `assets/model/bongkeng.glb`,
±14 ribu segitiga per pelari). Model ini masih opsional: tanpa `?model=3d` game memakai
model kode (`src2/character2.js`). Kalau file model gagal dimuat, game otomatis kembali
ke model kode.

- **Pembuatan:** `tools/model/pelari.py` menyusun tubuh dari signed distance field
  (badan satu permukaan loft dari pinggul ke leher, lengan dan kaki dari kerucut dan elips per
  tulang, digabung halus), mengubahnya jadi mesh dengan marching cubes, lalu
  menyederhanakannya di Blender. Pakaian, rambut, dan aksesori adalah lapisan SDF sedikit di
  atas kulit.
- **Rig:** posisi dan panjang tulang sama persis dengan `src2/character2.js`, jadi gait, IK
  kaki, dan pose yang sudah ada langsung berlaku. Bobot kulit dicampur halus di sekitar sendi
  dan diratakan di bahu.
- **Di game:** `src2/model3d.js` memuat `.glb`, memasang mesh ke rig v2, menempel wajah
  (mata, alis, mulut, kumis) sebagai decal canvas, dan memakai tekstur jersey/celana yang sama
  dengan model kode. Biaya tambahan untuk dua pelari ±36 ribu segitiga dan ±12 draw call.
- **Membuat ulang** (butuh Python dengan `bpy` 5.x, `numpy`, `scipy`, `scikit-image`):

  ```bash
  pip install bpy numpy scipy scikit-image
  python tools/model/pelari.py kilat assets/model/kilat.glb [--blend kilat.blend]
  python tools/model/pelari.py bongkeng assets/model/bongkeng.glb
  ```

  Opsi `--voxel` (bawaan 0.004 m) dan `--tris` (bawaan 14000) mengatur kehalusan dan jumlah
  segitiga. File `.blend` bisa dibuka di Blender untuk diperhalus manual.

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
game/race.js        simulasi balapan murni (stats, irama kiri-kanan, ngebut, dorong dada, AI lawan)
game/anim.js        animasi lari prosedural (gaya pelan/pas/ngebut, condong, wajah, ikat kepala)
game/pose.js        pose diam sebelum lomba (perkenalan, pemanasan, siap) dengan IK telapak
game/gait.js        siklus langkah (tiga gaya, kaki tumpu terkunci ke aspal, melayang) dan fase tampilan
game/anime.js       garis kecepatan ala manga
game/audio.js       pemutar audio: lagu loop, efek, riuh penonton, jam ketukan lagu
game/music.js       data lagu (BPM, titik loop) dan jadwal hitung mundur di ketukan lagu
audio/              file audio + lisensinya (audio/README.md)
scripts/audio/      skrip pemotong lagu, pencari ketukan, pembuat efek
game/style.css      UI game
tests/              tes simulasi balapan, siklus langkah, pose diam, dan hitungan ketukan lagu
scripts/balance.mjs cek peluang menang per tingkat skill
src/main.js         adegan & UI alternatif 1 (+ mode ?style=comic)
src/scene.js        arena gang malam/siang: jalan, rumah, tiang listrik, penonton, lampu
src/character.js    karakter versi 1 (rig sendi + pose)
src2/comic.js       material arsiran + pass garis tinta (MRT warna+normal, deteksi tepi depth/normal)
src2/bake.js        panggang karakter jadi beberapa SkinnedMesh (hemat draw call)
src2/character2.js  karakter versi 2: bentuk anatomis, wajah ekspresif, jersey bertekstur
src2/main2.js       adegan & UI alternatif 2
src2/model3d.js     model 3D pelari (?model=3d): muat .glb, pasang ke rig v2, wajah decal
tools/model/        generator model 3D pelari (skrip Blender)
assets/model/       model 3D pelari (.glb)
vendor/three/       three.js 0.188 (MIT), termasuk GLTFLoader dan SkeletonUtils
fonts/              Anton, Permanent Marker (SIL Open Font License)
```

## Keterbatasan yang diketahui

- Baru satu balapan dan satu lawan. Belum ada cerita, jadwal harian, latihan
  stats, atau aktivitas sampingan (rencananya di `docs/desain/`).
- Pengaruh stats belum seimbang: Kecepatan sangat dominan, empat stat lain hampir tidak
  terasa, dan reaksi start terlalu menentukan (lihat `docs/desain/fondasi-stats.md`).
- Model kode karakter masih tersusun dari bentuk dasar; model 3D (`?model=3d`) belum
  jadi bawaan. Wajah model 3D masih decal 2D dan rambutnya tidak berayun. Penonton masih
  model sederhana.
- Performa di HP kelas bawah belum diuji di perangkat sungguhan.
- Arsiran sudah dipindah ke ruang objek (triplanar), jadi garis menempel di
  permukaan saat kamera bergerak. Ini juga berlaku untuk halaman mockup alt2/alt3,
  sehingga tampilannya sedikit berbeda dari gambar PNG lama.
