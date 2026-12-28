# Audio

Semua file di folder ini boleh dipakai, diubah, dan disebarkan (termasuk untuk komersial)
sesuai lisensinya di bawah.

| File | Asal | Pembuat | Lisensi | Perubahan |
|---|---|---|---|---|
| `balapan-129.mp3` | "New Factory" (129 BPM), [T&T Free Cyberpunk Pack 2](https://opengameart.org/content/t-t-free-cyberpunk-pack-2) | Alexander Ehlers (tricksntraps) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | dipotong 8 birama mulai 74,417 dtk, volume dinormalisasi |
| `menu-100.mp3` | "Night Club Chill" (100 BPM), pack yang sama | Alexander Ehlers (tricksntraps) | CC0 | dipotong 16 birama mulai 58,060 dtk, volume dinormalisasi |
| `riuh.mp3` | "Crowd Cheering Sounds - 10 - Ambience", [Free Crowd Cheering Sounds](https://opengameart.org/content/free-crowd-cheering-sounds) | Gregor Quendel | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | dipotong 22 dtk, dibuat loop (crossfade 2 dtk), mono |
| `sorak-pendek.mp3` | "... - 04 - Strong cheering - II - Short", pack yang sama | Gregor Quendel | CC BY 4.0 | dipotong 4,5 dtk + fade, mono |
| `sorak-menang.mp3` | "... - 03 - Strong cheering - I", pack yang sama | Gregor Quendel | CC BY 4.0 | dipotong 7 dtk + fade, mono |
| `oke.wav`, `pas.wav`, `meleset.wav`, `kesandung.wav`, `klik.wav`, `hitung.wav`, `mulai.wav`, `kalah.wav` | [Interface Sounds](https://opengameart.org/content/interface-sounds) | Kenney (www.kenney.nl) | CC0 | hening di awal dibuang, volume dinormalisasi |
| `tik.wav`, `langkah.wav` | dibuat dengan kode (`scripts/audio/buat_efek.py`) | proyek ini | sama dengan proyek | - |

Atribusi yang wajib (CC BY 4.0) juga tampil di layar Pengaturan game:
"Crowd Cheering Sounds" oleh Gregor Quendel, CC BY 4.0, diubah (dipotong, dibuat loop).

## Cara membuat ulang

Butuh `ffmpeg` dan Python + numpy. File sumber diunduh dari tautan di atas ke folder `dl/`
dan `crowd/`, lalu:

```bash
python scripts/audio/cari_ketukan.py   # cek BPM persis & posisi ketukan (lipat onset per ketukan)
python scripts/audio/potong_lagu.py    # potong loop di batas birama + normalisasi loudness
python scripts/audio/buat_efek.py      # tik, langkah, efek antarmuka, loop riuh penonton
```

Posisi ketukan 0 di tiap file loop (`beat0` di `game/music.js`) sudah dicek di Chrome:
hasil dekode MP3 tidak bergeser satu sampel pun dari aslinya.
