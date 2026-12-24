# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Pembaca (mahasiswa & dewasa muda Indonesia):** ingin membangun kebiasaan membaca yang rutin, melanjutkan bacaan tanpa kehilangan posisi, menyimpan dan membagikan progres atau kutipan bacaan ke lingkaran teman, serta membaca esai dan resensi dari penulis yang diikuti.
- **Penulis independen & penerbit mitra:** membutuhkan kontrol hak akses digital yang jelas (sampel gratis, klaim buku fisik, pembelian tunggal, atau keanggotaan Nakama), penerbitan esai/artikel panjang dan buku berbab dari satu studio, serta transparansi performa dan royalti.
- **Penggerak komunitas literasi (klub buku, TBM, perpustakaan):** menyelenggarakan agenda bedah buku atau temu baca dengan pendaftaran RSVP berkuota aman, pencatatan kehadiran, dan direktori sudut baca di berbagai kota Indonesia.

## Product Purpose

AnzaBook memperluas akses legal terhadap buku dan tulisan panjang berbahasa Indonesia, melindungi hak karya penulis dan penerbit lewat kontrol distribusi yang jelas, serta mengubah membaca dari aktivitas soliter menjadi kebiasaan sosial dan komunitas yang berkelanjutan. Keberhasilan berarti pembaca kembali membaca secara konsisten, penulis berani menerbitkan karya digital secara resmi, dan komunitas literasi dapat menjalankan kegiatan rutin tanpa friksi formulir terpisah.

## Positioning

Satu ekosistem literasi Indonesia terpadu yang menghubungkan **penerbitan terkontrol (buku berbab dengan DRM 5-lapis + artikel/esai panjang & catatan)**, **kebiasaan baca sosial ("Flex Your Reading" 1080p tanpa PII)**, serta **operasi komunitas & Peta Sudut Baca Indonesia (167 lokasi terkurasi)**. Berbeda dari platform blog umum maupun toko e-book tertutup, AnzaBook memisahkan secara tegas antara buku berhak cipta ketat (Furrow Reader ber-DRM) dan esai/artikel publik yang ringan serta ramah SEO, sambil menyambungkan keduanya ke keanggotaan Nakama dan komunitas pembaca lokal.

## Operating Context

- Pengguna mengakses lewat browser desktop maupun ponsel (sering pada jaringan seluler/ISP Indonesia); halaman baca dan linimasa harus ringan, responsif, dan mendukung mode baca nyaman untuk sesi 20 hingga 60 menit.
- Penulis mengelola catatan singkat, artikel panjang, naskah buku, analitik, dan keuangan royalti melalui Studio Penulis.
- Produksi berjalan di Cloudflare Workers (`anzabook-web` di `avens.my.id`, `anzabook-api` di `api.avens.my.id`), Neon PostgreSQL melalui Hyperdrive (`HYPERDRIVE_FRESH` dan `HYPERDRIVE_CACHED`), dan Cloudflare R2 (`anzabook-media`).

## Capabilities and Constraints

- **Konten Kreator & Akses:** Catatan (`<= 500` karakter) dan Artikel gratis terbuka untuk seluruh pengguna masuk; Artikel berbayar (`paid`) terhubung ke keanggotaan Nakama dan dibatasi untuk Penulis Resmi terverifikasi serta Penerbit Mitra; penerbitan Buku berbab khusus Penulis Resmi dan Penerbit Mitra; pembuatan Acara khusus Komunitas Terverifikasi.
- **Batas Teknis Produksi:** Isolate Cloudflare Workers memiliki batas memori (128 MB) dan batas CPU ketat (login password dimatikan di Workers Free demi batas CPU scrypt; endpoint daftar dilarang menarik payload `body_json` besar; media gambar diunggah ke R2 maksimal 5 MB dalam format JPEG/PNG/WebP).
- **Kebijakan Privasi & Konten:** Tidak pernah mengekspor email atau data pribadi pada kartu berbagi publik; proteksi paywall wajib ditegakkan secara fail-closed di server; fitur yang belum aktif tidak boleh dipalsukan dengan angka atau kontrol tiruan.
- **Terminologi Produk:** Gunakan Bahasa Indonesia yang alami dan sesuai pembaca umum (`Beranda`, `Jelajahi`, `Agenda`, `Pustaka`, `Studio Penulis`, `Catatan`, `Artikel`, `Nakama`, `Sudut Baca`). Hindari istilah teknis backend atau nama kompetitor di seluruh UI dan kode.

## Brand Commitments

- **Nama & Tagline:** AnzaBook — _Aksara Tanpa Penjara Pikiran: Pustaka Digital & Edisi Cetak Rakyat_.
- **Akar Cerita:** Terinspirasi menghidupkan kembali penerbit independen Indonesia **Penerbit Anza** oleh tim mahasiswa Teknik Informatika UIN Sunan Gunung Djati Bandung.
- **Suara Produk:** Langsung, jujur, literer tanpa bertele-tele, membumi, menghargai penulis sekaligus ramah bagi pembaca baru.
- **Arah Visual:** Terdokumentasi terpisah di `DESIGN.md` (fondasi _Furrow_).

## Evidence on Hand

- Basis kode produksi aktif: Express 5 API + TanStack Start SSR + Drizzle/PostgreSQL 17 + Cloudflare Workers & R2 (`README.md`, `PRD_AnzaBook.md`, `DESIGN.md`).
- Data riset terverifikasi di `PRD_AnzaBook.md`: survei pembajakan IKAPI (2020/2021), data PISA 2025 Indonesia vs OECD, indeks BPS/Perpusnas 2025, dan data komunitas literasi Badan Bahasa 2024.
- Aset lokal: logo `/icon.svg`, `/logo.svg`, `/logo-email.png`, 167 titik Sudut Baca terkurasi, dan katalog buku benih pengembangan.
- **Jangan dipalsukan:** testimoni pengguna fiktif, jumlah pelanggan/pembaca rekayasa, atau logo mitra yang belum terverifikasi.

## Product Principles

1. **Hormati Hak & Fokus Membaca:** Buku berbayar dilindungi kontrol akses server yang tegas; esai dan artikel diutamakan bersih, cepat, dan mudah dibaca tanpa gangguan visual.
2. **Satu Ekosistem, Bukan Fitur Terpisah:** Catatan singkat, artikel panjang, buku resmi, sudut baca, dan agenda komunitas saling menautkan agar rasa ingin tahu pembaca berubah menjadi kebiasaan baca.
3. **Kejujuran Fungsional:** Setiap kontrol yang tampil di antarmuka harus benar-benar bekerja hingga basis data; tolak widget palsu, metrik kosong yang direkayasa, dan klik buntu.
4. **Efisiensi Edge & Jaringan Lokal:** Jaga ukuran respons, gambar, dan bundle klien tetap ramping agar tetap cepat di perangkat seluler dan aman di batas runtime Cloudflare Workers.
5. **Bahasa Manusia untuk Pembaca Indonesia:** Seluruh label, aksi, dan pesan galat menjelaskan maksud dan langkah pemulihan dalam Bahasa Indonesia yang jelas.

## Accessibility & Inclusion

- Memenuhi WCAG 2.1 AA (kontras teks normal >= 4.5:1, teks besar >= 3:1) di seluruh tema baca (Manila, Sepia, Malam Hangat).
- Navigasi keyboard penuh (`Tab`, tombol panah pada toolbar, `Escape`, `:focus-visible` jelas) dan target sentuh minimal `44x44px` di layar seluler tanpa overflow horizontal.
- Menghormati `prefers-reduced-motion: reduce` pada seluruh animasi dan indikator progres.
