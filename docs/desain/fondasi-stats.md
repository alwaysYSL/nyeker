# Fondasi stats dan skill

Aturan bagaimana stats karakter memengaruhi balapan tanpa mengalahkan skill pemain.
Alur game dan elemen RPG ada di [alur-utama.md](alur-utama.md).

## 1. Kondisi sekarang (diukur dengan simulasi, 150 m)

Pemain jago (simpangan ketukan ±12 ms, reaksi 0,3 dtk), satu stat Kilat dinaikkan +20 poin:

| Stat +20 | Waktu finis berubah |
|---|---|
| Kecepatan | **−0,84 dtk** |
| Ledakan | −0,06 dtk |
| Reaksi | −0,01 dtk |
| Teknik | +0,01 dtk |
| Stamina | 0 (stamina tidak pernah habis kalau main benar) |
| Mental | 0 di simulasi (ejekan hanya ada di `main.js`) |

Skill dengan stats yang sama: jago 17,56 · biasa (±35 ms) 17,77 · pemula 19,19 dtk.
Reaksi 0,1 dtk lebih lambat: +0,20 dtk di finis.

Peluang menang pemain jago melawan Bongkeng, menurut reaksi start:
0,20 dtk → 93% · 0,30 → 64% · 0,40 → 23% · 0,50 → 8%.

Masalah:
1. Satu stat (Kecepatan) bernilai 4x selisih pemain jago dan biasa: stats mengalahkan skill.
2. Empat stat praktis tidak berpengaruh untuk pemain yang main benar.
3. Reaksi lambat dihukum dua kali (terlambat berangkat + dorongan start lebih lemah), tapi
   stat Reaksi sendiri hampir tidak berpengaruh.
4. Bagian tengah lintasan mati: selisih di 10 m sama dengan di 75 m. Satu-satunya cara
   mengejar adalah ngebut di akhir (paling banyak ±0,3 dtk).
5. Rumus stats berupa angka lepas di `deriveParams`. Tidak ada tempat untuk kondisi badan
   dan tidak ada batas pengaruh satu stat.
6. `scripts/balance.mjs` tidak setia ke game: kedua pelari berangkat di detik 0 (jeda reaksi
   tidak dihitung), tidak ada ejekan, reaksi pemain diasumsikan 0,18–0,30 dtk. Hasilnya
   terlalu optimis (85% menang).
7. Bongkeng bereaksi rata-rata 0,24 dtk; manusia di layar sentuh biasanya 0,3–0,45 dtk.

## 2. Prinsip

1. **Stats menaikkan batas dan kelonggaran, skill menentukan seberapa dekat ke batas.**
2. **Tiap stat punya fase balapan dan ujian skill sendiri.** Tidak ada fase yang mati.

   | Fase | Stat | Yang diuji dari pemain | Yang diberi stat |
   |---|---|---|---|
   | Start | Reaksi | melepas jempol tepat "TIGA" | dorongan start; reaksi lambat dihukum lebih ringan |
   | 0–30 m | Ledakan | membangun irama cepat dari posisi start | akselerasi |
   | 30–100 m | Kecepatan | irama rata di zona PAS | kecepatan puncak |
   | 100–150 m | Stamina | kapan dan berapa lama ngebut | tangki stamina, lama ngebut |
   | sepanjang | Teknik | kerataan irama | lebar zona PAS, toleransi irama tidak rata |
   | tekanan | Mental | tetap rata saat diejek atau tertinggal | zona tidak menyempit, *terpacu* saat tertinggal |

3. **Satu aturan untuk semua pelari.** Lawan AI memakai simulasi dan stats yang sama.
   Kesulitan = stats + profil skill AI (reaksi, kerataan, strategi ngebut, dorong dada).
   Tidak ada curang atau rubber band tersembunyi.
4. **Reaksi pemain = skill, stat Reaksi = kelonggaran.** Terlambat 0,1 dtk berarti kalah ±0,1
   dtk, tidak dua kali lipat.

## 3. Keputusan

| Hal | Keputusan |
|---|---|
| Skala stat | Dasar 0–100. Stats efektif (dasar + kondisi) dibatasi 0–120. Tiap stat dipetakan lewat kurva bernama yang melandai di atas 80, jadi 90 → 100 terasa lebih kecil dari 40 → 50. |
| Kondisi badan | Tenaga, Cedera, Semangat (lihat alur-utama.md, bagian 3). Masuk sebagai modifier. |
| Cara mengejar di tengah | **Terpacu**: saat tertinggal 0,5–4 m dari rival, ngebut menguras stamina lebih sedikit; besarnya dari Mental. Tertinggal di start jadi punya jalan keluar, dan Mental berguna. Divalidasi lewat alat ukur sebelum dipakai. |
| Reaksi Bongkeng | Disamakan dengan manusia: rata-rata ±0,32 dtk, dengan sebaran. Rival lain berbeda sesuai profilnya (Ucok lebih cepat). |

## 4. Anggaran pengaruh (dijadikan tes)

Diukur dengan simulasi yang setia ke game, pemain acuan "biasa" (±25 ms, reaksi 0,35 dtk):

- +10 poin di stat mana pun: **0,04–0,08 dtk** lebih cepat. Semua stat dalam rentang ini
  (Teknik dan Mental diukur dengan pemain yang tidak sempurna dan dengan ejekan aktif).
- Pemain biasa → jago: **≥ 0,4 dtk**. Pemula → jago: **≥ 1,0 dtk**.
- Reaksi 0,1 dtk lebih lambat: **0,08–0,13 dtk** di finis.
- Akibatnya: pemain jago mengalahkan lawan yang total statsnya sekitar 30 poin lebih tinggi.
- Stats sama dan skill sama: peluang menang **45–55%**.
- Pemain jago dengan reaksi 0,45 dtk melawan Bongkeng: **≥ 40%** menang.
- Tidak ada fase yang menentukan lebih dari 40% hasil: selisih waktu di 30 m, 100 m, dan
  finis harus bisa berubah urutan.

Kalau tuning nanti melanggar anggaran, tes gagal.

## 5. Struktur kode

```
game/stats.js      daftar stat (id, label, deskripsi untuk pemain, fase), kurva, batas
game/modifiers.js  kondisi badan dan sumber lain: { stat, tambah | kali, sumber }
                   stats dasar -> + modifier -> stats efektif (dibatasi) -> parameter lari
game/race.js       simulasi; hanya membaca parameter lari, tidak tahu soal stats
game/rivals.js     data rival: stats, profil skill AI, gaya, kalimat ejekan
scripts/balance    simulasi setia: jeda reaksi nyata, ejekan, slow-mo, persona pemain
                   (pemula / biasa / jago) dengan reaksi manusia realistis
tests/budget       anggaran pengaruh bagian 4
```

Simpanan `localStorage nyeker.*` diberi nomor versi, supaya stats, kondisi, dan progres
musim bisa ditambah tanpa merusak simpanan lama.

## 6. Urutan kerja (tiap langkah satu commit, tes tetap hijau)

1. **Pisahkan stats tanpa mengubah rasa main:** `stats.js` + `modifiers.js`. Hasil simulasi
   dikunci sama persis dengan sekarang lewat tes.
2. **Alat ukur yang setia:** balance memakai jeda reaksi nyata, ejekan, persona pemain.
   Tabel stat × skill × reaksi → peluang menang.
3. **Tala ulang ke anggaran:** kurva baru, reaksi tidak dihukum dua kali, Stamina mengikat,
   Teknik dan Mental terasa, terpacu, reaksi Bongkeng realistis. Tes anggaran aktif.
4. **Rival sebagai data:** Bongkeng pindah ke `rivals.js` dengan profil skill.
5. Layar perbandingan stats membaca deskripsi dari `stats.js`.
