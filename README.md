# Derbi Senja — 5v5 Arcade Soccer, 3-Minute Matches, Stamina & Diving Keepers

[![Bounty](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/Grandeval/derbi-senja/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/Grandeval/derbi-senja/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

Game sepak bola arcade 5v5 yang lengkap: **Elang Jawa FC** (kuning senja) lawan
**Komodo FC** (teal laut) dalam satu pertandingan 3 menit di arena tertutup
saat matahari terbenam. Rebut bola, bangun serangan lewat operan segitiga,
atur stamina sprint-mu, dan bobol gawang yang dijaga kiper penukik — sebelum
peluit panjang berbunyi.

## Cara main

- **WASD / panah** — gerak
- **X / Spasi** — oper ke rekan searah input (tahan = umpan terobosan: lebih keras + lead lebih jauh ke depan rekan); garis aim operan selalu terlihat ke rekan yang akan menerima
- **Tahan C / K** — tembak (tahan = power; arah gerak saat melepas = tiang yang dibidik; bola yang melambung bisa dibelokkan sedikit — aftertouch)
- **Shift** — sprint (menguras stamina)
- **V / L** — tekel geser (rebut bola + stun lawan 0,6 dtk; gagal = jatuh 0,8 dtk)
- **Tab / Q** — ganti pemain yang dikontrol (otomatis saat bola direbut lawan)
- **P / Esc** — jeda (juga saat kickoff/selebrasi) · **M** — suara · tombol di HUD + menu — jeda/suara/goyang/flash

## Isi game (angka yang bisa dicek)

- **10 pemain** (1 kiper + 2 bek + 1 gelandang + 1 striker per tim), semua nama fiktif Indonesia
- **3 menit** per laga, jam mundur tampil di scoreboard, layar full-time dengan statistik
- **Stamina** tiap pemain 100: sprint −18/dtk, tekel −12, pulih +10/dtk; di bawah 25 = lari 60%
- **2 kiper penukik** dengan reaksi 0,25 dtk (Derbi) / 0,45 dtk (Santai); kiper yang menepis tidak memantulkan bola ke gawangnya sendiri; kiper yang menguasai bola langsung mendistribusikannya
- **2 tingkat kesulitan** di menu: Santai dan Derbi
- **AI yang tidak macet**: bek men-tackle saat menempel pembawa bola, pembawa bola yang ditekan mengoper, penerima operan mengejar bola — tidak ada stalemate badan-ke-badan
- **Fisika bola**: gesekan rumput, pantul tiang (restitusi 0,55), bola melambung dengan bayangan + trail
- **Feel**: banner GOOOL! raksasa, hit-stop, screen shake (trauma), konfeti 30 partikel, gelombang penonton, papan LED berganti tiap gol
- **Audio**: semua suara disintesis WebAudio di kode — peluit, tendangan, sorak crowd, jingle gol, bunyi tiang — tanpa file audio
- **Statistik akhir**: tembakan, operan sukses + akurasi, tekel sukses, penguasaan bola, pencetak gol + menit

## Aturan rumah

Derbi Senja dimainkan di arena tertutup: bola memantul lembut di garis samping,
tanpa throw-in, tanpa corner, tanpa offside — supaya alur arcade tetap mengalir
dan satu laga selesai dalam 3 menit.

## Menjalankan

```sh
node serve.ts
# buka http://localhost:8080
```

Tanpa build step, tanpa dependensi, tanpa network: game ini file statis
(`game/index.html` + modul ES vanilla JS). Modul ES butuh disajikan lewat
HTTP — `node serve.ts` di atas; membuka `file://` langsung diblokir CORS
oleh Chrome biasa (atau jalankan Chromium dengan
`--allow-file-access-from-files`).

## Hasil uji lokal (terverifikasi, 8 Des 2026)

- **Check lokal: 26/26 PASS** (`soccer-tools/check-local.mjs`) — boot, kickoff,
  gol + kickoff ulang, operan/sprint/tekel, full-time + Main Lagi, dossier
  2x byte-identik, 0 console error/warning, 0 URL `http(s)` di `game/`.
- **Playthrough E2E** (autopilot keyboard, laga penuh 3:00, 0 console
  error/warning, ~59,6 FPS): **1–2** (3 gol asli), **0–1**, **1–0**,
  **1–2** (3 gol asli) — semua kompetitif satu gol, tanpa gol bunuh diri
  di tiga laga terakhir; akurasi operan ~48–51%.
- **Ukuran**: `game/` 92.950 byte (≤250 KiB), dossier 639.432 byte
  (≤1,5 MiB, byte-identik 2x), 4 screenshot 1280×720 JPEG q85,
  masing-masing ≤256 KiB.

## Struktur source

Satu file satu tugas: `config` (konstanta + tim + tuning), `random` (RNG seeded),
`physics` (bola, tiang, gol, tabrakan), `ai` (formasi, pressing, kiper),
`input` (keyboard/mouse jadi aksi), `match` (state machine + statistik),
`feel` (shake, hit-stop, partikel, banner), `audio` (synth WebAudio),
`render` (lapangan, pemain, HUD, layar), `shots` (staging screenshot),
`main` (boot + fixed-timestep loop 1/60).
