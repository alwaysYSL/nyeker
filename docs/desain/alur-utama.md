# Rencana alur utama: lari + RPG

Dokumen pegangan sebelum menulis kode. Inti game tetap **balapan lari 150 m**. Semua
elemen RPG di sini ada untuk memberi alasan, pilihan, dan variasi pada balapan itu. Elemen
yang tidak memenuhi syarat ini dihapus atau ditunda (lihat bagian 9).

Aturan stats dan keseimbangan ada di [fondasi-stats.md](fondasi-stats.md).

## 1. Syarat setiap elemen RPG

Sebuah sistem hanya masuk kalau memenuhi ketiganya:

1. **Terasa di balapan.** Pemain bisa merasakan bedanya saat lari, bukan cuma angka naik.
2. **Memaksa memilih.** Waktu, tenaga, dan duit terbatas; memilih satu berarti melepas yang lain.
3. **Murah dibuat lewat kode.** Memakai ulang arena, karakter, animasi, dan input yang sudah ada.

## 2. Putaran inti

```
SIANG  pilih 2 aktivitas  ->  stats naik, duit, info rival, kondisi badan berubah
MALAM  balapan (kalau ada tantangan) atau 1 aktivitas malam / istirahat
HASIL  duit, reputasi, cerita berlanjut, rival baru terbuka
```

- Satu hari selesai dalam 3–5 menit (cocok untuk sesi singkat di HP).
- Satu **musim** = 14 hari. Hari ke-14 = balapan bos. Musim pertama sekaligus tutorial.
- Tidak semua malam ada balapan. Tantangan datang dari Bang Jaro (taruhan) atau dari rival
  yang menantang langsung. Malam tanpa balapan dipakai untuk aktivitas malam atau istirahat.
- Kalah tidak berarti tamat: duit berkurang (boleh utang, sudah ada), reputasi turun, cerita
  bercabang. Tamat musim hanya kalau kalah di balapan bos, dan musim bisa diulang dengan
  stats yang sudah didapat (sebagian).

## 3. Stats dan kondisi badan

**Stats (6, tetap seperti sekarang):** Ledakan, Kecepatan, Stamina, Reaksi, Teknik, Mental.
Skala 0–100. Tiap stat punya fase balapan sendiri (lihat fondasi-stats.md, bagian 2).

**Kondisi badan (3):**

| Kondisi | Turun karena | Naik / pulih karena | Pengaruh di balapan |
|---|---|---|---|
| **Tenaga** 0–100 | aktivitas, balapan | tidur siang, istirahat malam, makan (bayar duit) | stamina awal balapan 70–100% |
| **Cedera** 0–100 | latihan atau balapan saat Tenaga < 30 (peluang), kesandung berat | tukang pijat (bayar), istirahat | Ledakan dan Kecepatan efektif turun sampai −15 |
| **Semangat** 0–100 | kalah, diejek, utang | menang, futsal, kejadian cerita | Mental efektif ±10; latihan dapat bonus atau minus 20% |

Kondisi masuk ke balapan lewat lapisan modifier yang sama (stats dasar + kondisi = stats
efektif). Tidak ada aturan khusus di simulasi balapan.

## 4. Aktivitas

Dua jenis:

- **Minigame**: memakai input yang sama dengan lari (jempol kiri-kanan, irama). Hasil
  latihan tergantung seberapa baik dimainkan, jadi pemain sekaligus makin jago lari.
- **Langsung**: tanpa minigame, hasil tetap, plus kadang kejadian cerita. Murah dibuat.

| Aktivitas | Waktu | Jenis | Hasil | Ujian skill (minigame) |
|---|---|---|---|---|
| Kejar layangan putus | siang | minigame | +Ledakan, +Reaksi | lari pendek berulang: lepas jempol saat "PUTUS!", akselerasi cepat, layangan berbelok |
| Kuli panggul di pasar | siang | minigame | +Stamina, +duit | irama rata lama dengan beban yang makin berat; terlalu cepat = karung jatuh |
| Ngejar angkot | siang | minigame | +Kecepatan | jaga irama di zona PAS sampai menyusul angkot yang menjauh |
| Futsal sama anak RT | siang | langsung | +Teknik, +Semangat | – |
| Nongkrong di warkop | siang / malam | langsung | info rival (kebiasaan, stats), tantangan baru | – |
| Ronda malam | malam | langsung | +Mental, −Tenaga besok | – |
| Tidur siang / istirahat | siang / malam | langsung | Tenaga pulih, Cedera turun sedikit | – |
| Makan, tukang pijat | kapan saja (tanpa slot) | langsung | Tenaga / Cedera pulih, bayar duit | – |

Potongan pertama hanya butuh **dua minigame**: kejar layangan dan kuli panggul.
Ngejar angkot menyusul kalau dua minigame pertama terbukti menyenangkan.

Kenaikan stats per aktivitas kecil dan menurun (latihan ke-5 di stat yang sama lebih kecil
dari yang pertama), supaya pemain menyebar pilihan, bukan menggiling satu stat.

## 5. Rival

Tiap rival adalah teka-teki dengan kebiasaan yang bisa dibaca, memakai stats dan profil
skill AI dari fondasi stats. Info dari warkop membocorkan kebiasaannya.

| Rival | Gaya | Kekuatan / kelemahan | Pelajaran untuk pemain |
|---|---|---|---|
| **Bongkeng** (ada) | tetangga satu gang, suka mengejek | kecepatan dan stamina tinggi, start biasa | jaga irama saat diejek; jangan kalah di akhir |
| **Ucok Sendal** | jago start, suka "TIGA" palsu dari penonton temannya | reaksi dan ledakan tinggi, stamina rendah: melambat di 50 m terakhir | jangan panik tertinggal di awal; atur ngebut |
| **Si Jangkung** (bos musim 1) | jagoan bawaan Bang Jaro | langkah panjang, kecepatan dan mental tinggi | butuh stats yang cukup dan main nyaris sempurna |

Balapan bos memakai satu variasi lintasan: **jalan basah sehabis hujan** (zona PAS sedikit
menyempit, salah kaki bisa terpeleset). Arena yang sama, hanya tampilan dan satu modifier.

## 6. Cerita: Bang Jaro dan tawaran ngalah

Benang cerita musim 1, dan pilihan moral utama:

- Sekitar hari ke-6, Bang Jaro menawarkan duit besar supaya Kilat **sengaja kalah** dari Ucok.
- **Terima dan kalah:** duit banyak, reputasi turun, Bongkeng menjauh. Bang Jaro memberi
  tawaran berikutnya.
- **Terima tapi menang:** duit tidak dibayar, Bang Jaro marah (utang ditagih, tantangan bos
  lebih berat).
- **Tolak:** tidak dapat duit, reputasi naik, Bongkeng mulai respek.
- Akhir musim berbeda sedikit tergantung pilihan (pesan dan adegan akhir, bukan cabang besar).

## 7. Duit dan reputasi

- **Duit jalanan** (sudah ada): taruhan, kuli panggul, hadiah. Dipakai untuk makan, tukang
  pijat, dan taruhan. Tidak bisa dibeli dengan uang asli.
- **Reputasi**: naik dari menang dan menolak suap. Membuka rival dan tantangan berikutnya.
- Hanya dua mata uang ini. Tidak ada item atau toko di potongan pertama.

## 8. Potongan pertama (yang dibuat lebih dulu)

Tujuan: menguji apakah putaran siang–malam membuat orang ingin main "satu hari lagi".

- Fondasi stats selesai dulu (fondasi-stats.md, langkah 1–4).
- 14 hari, layar siang (mockup `day` sudah ada) dan layar hasil hari.
- 2 minigame + 5 aktivitas langsung + makan / pijat.
- 3 kondisi badan, 3 rival, 1 variasi lintasan (jalan basah) untuk bos.
- Cerita Bang Jaro dengan tiga cabang pilihan.
- Simpanan berversi di `localStorage`.

**Tanda berhasil saat diuji ke beberapa pemain:**
- Pemain memilih aktivitas yang berbeda-beda (tidak ada satu pilihan yang selalu benar).
- Pemain bisa menjelaskan kenapa mereka kalah atau menang.
- Kalah dari bos tidak membuat berhenti main; mereka ingin coba lagi.
- Satu hari rata-rata 3–5 menit.

## 9. Dihapus atau ditunda dari rencana awal

| Elemen | Keputusan | Alasan |
|---|---|---|
| Kondisi **Perut** (lapar) | **dihapus** | tumpang tindih dengan Tenaga; makan cukup jadi cara memulihkan Tenaga |
| **Julukan** di layar hasil | ditunda | hanya kosmetik, tidak terasa di balapan |
| Hubungan dengan teman ala Persona | ditunda | biaya cerita besar; potongan pertama cukup warkop sebagai sumber info |
| Item, sepatu, toko | **dihapus** | game ini *nyeker*: tanpa alas kaki adalah identitasnya; stats dari latihan saja |
| Banyak lintasan baru (pasar, kerikil, pantai) | ditunda | satu variasi (jalan basah) cukup untuk menguji ide permukaan jalan |
| Balapan 4 pelari, estafet, dikejar anjing | ditunda | mekanik baru; setelah putaran inti terbukti |
| Tantangan harian, ghost pemain lain, papan skor | ditunda sampai menjelang rilis | butuh server; tidak perlu untuk menguji putaran inti |
| Stats yang bisa dibeli, gacha | **dihapus** | merusak prinsip skill; sesuai keputusan duit jalanan |

## 10. Urutan kerja

1. Fondasi stats (lihat fondasi-stats.md): pemisahan stats, alat ukur setia, tala ulang,
   rival sebagai data.
2. Kondisi badan sebagai modifier + simpanan berversi.
3. Layar siang dan hari berjalan (tanpa minigame dulu: semua aktivitas "langsung").
4. Rival Ucok dan Si Jangkung + jalan basah.
5. Minigame kejar layangan, lalu kuli panggul.
6. Cerita Bang Jaro.
7. Uji ke pemain, lalu putuskan apa yang dibesarkan.
