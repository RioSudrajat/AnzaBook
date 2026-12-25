---
version: 1
slug: "src-routes-index-tsx"
primary_target: "src/routes/index.tsx"
related_targets: []
---

## Scope & Mode
- Route: `apps/web/src/routes/index.tsx`
- Visitor Mode: `Persuade`
- Target: Redesign landing page AnzaBook (desktop `1440px`, tablet `768px-1023px`, mobile `320px-639px`) sebagai platform penerbitan digital dan literasi sosial terpadu.

## Audience & Job
- Pembaca muda Indonesia, penulis independen/penerbit mitra, dan komunitas literasi yang baru mengenal AnzaBook.
- Keberhasilan: dalam 3 detik pengunjung memahami bahwa AnzaBook menyatukan Cerita singkat, Artikel panjang dengan stabilo/kartu kutipan, buku digital resmi, serta komunitas/Sudut Baca, lalu menekan `Buka Aplikasi` atau menjelajahi katalog.

## Direction contract
- THESIS: Ruang literasi digital terpadu yang menyatukan percakapan singkat, esai panjang, dan buku digital resmi dalam satu ekosistem, menolak narasi cetak fisik lama dan menolak pola daftar centang generik.
- OWN-WORLD: Sistem Furrow Editorial Contrast — kertas hangat Manila (`#F6F2E9` / `#FEFDFB`) berpadu dua bab kontras Obsidian (`#13110F` via `--surface-obsidian` + `data-theme="night"` anti-inversi `.dark`), pita aksen tunggal Tangerine (`#F06A24` / `#B34009`), tipografi `Literata`, `Plus Jakarta Sans`, dan `Red Hat Mono`. Nol eyebrow/kicker di atas heading.
- STORY: Pengunjung mengerti pembeda AnzaBook di layar pertama, mencoba langsung switcher Cerita/Artikel+Stabilo/Buku di satu bingkai aplikasi nyata, melihat anatomi 4 lapisan ekosistem di bab gelap, memindai katalog buku digital nyata, memilih jalur peran + Nakama, menemukan peta Sudut Baca lazy-loaded, lalu masuk ke aplikasi web / memasang PWA.
- FIRST VIEWPORT: Desktop split 12 kolom (7 kiri: H1 `Literata`, kalimat inti, CTA `Buka Aplikasi` & `Jelajahi Katalog`, ringkasan teks 3 format; 5 kanan: panggung CSS 3D buku nyata `<BookCover />` sebagai leaf element + kartu Cerita & potongan Stabilo; tepi bawah menampilkan 5 sampul mengintip). Mobile tumpukan vertikal bersih: H1, subheadline, 2 tombol penuh lebar, dan komposisi 2D buku kompak.
- FORM: 6 seksi terfokus dengan 1 signature moment pinned desktop (`ScrollTrigger` `160vh` non-pin di `< 1024px`) dan `seed: none (pinned)` — "Furrow Editorial Contrast: CSS 3D buku & lapisan isometrik + prototipe in-app nyata + kontras Manila/Obsidian".
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
