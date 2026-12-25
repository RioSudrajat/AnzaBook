export type EcosystemTabId = "stories" | "articles" | "books";

export type SampleStory = {
  id: string;
  name: string;
  handle: string;
  timeAgo: string;
  body: string;
  topic: string;
  likes: number;
  replies: number;
  views: string;
  verified: boolean;
  entityType: "author" | "publisher" | "community";
};

export type HighlightQuoteOption = {
  id: string;
  excerpt: string;
  contextBefore: string;
  contextAfter: string;
  sourceTitle: string;
  sourceAuthor: string;
  readingTime: string;
};

export type AnatomyLayer = {
  id: string;
  step: string;
  shortLabel: string;
  title: string;
  description: string;
  detail: string;
};

export type WorkflowStep = {
  step: string;
  title: string;
  description: string;
};

export type RolePathway = {
  id: "reader" | "creator" | "community";
  label: string;
  title: string;
  description: string;
  points: string[];
  ctaLabel: string;
  ctaKind: "app" | "partner" | "events";
  previewHeading: string;
  previewMeta: string;
  previewItems: { title: string; meta: string; status: string }[];
};

export type LandingFaqItem = {
  id: string;
  question: string;
  answer: string;
};

export const SAMPLE_STORIES: SampleStory[] = [
  {
    id: "story-1",
    name: "Nadia Prasetya",
    handle: "@nadiaprasetya",
    timeAgo: "2 jam lalu",
    body: "Baru selesai satu bab tentang sejarah literasi kota. Ternyata ruang diskusi sederhana sering membuat ide di buku bertahan jauh lebih lama daripada sekadar menamatkan halaman terakhir.",
    topic: "Catatan Baca",
    likes: 42,
    replies: 9,
    views: "318 tayangan",
    verified: true,
    entityType: "author",
  },
  {
    id: "story-2",
    name: "Kolektif Baca Senja",
    handle: "@bacasenja",
    timeAgo: "5 jam lalu",
    body: "Akhir pekan ini kami membedah dua esai pendek soal kebiasaan membaca di layar ponsel. Siapa yang sudah menandai kalimat favoritnya minggu ini?",
    topic: "Bedah Esai",
    likes: 27,
    replies: 14,
    views: "204 tayangan",
    verified: true,
    entityType: "community",
  },
];

export const HIGHLIGHT_QUOTES: HighlightQuoteOption[] = [
  {
    id: "quote-1",
    contextBefore:
      "Kebiasaan membaca jarang lahir dari tekad besar di awal tahun. ",
    excerpt:
      "Membaca bertahan ketika satu kalimat bagus menemukan pembaca lain untuk diajak bercakap.",
    contextAfter:
      " Dari catatan pinggir yang kecil, lahir rasa ingin tahu yang membawa kita ke bab berikutnya.",
    sourceTitle: "Merawat Konsistensi Membaca di Era Layar Cepat",
    sourceAuthor: "Redaksi AnzaBook",
    readingTime: "4 mnt baca",
  },
  {
    id: "quote-2",
    contextBefore:
      "Di ruang digital yang penuh potongan informasi pendek, buku tetap punya tempat penting. ",
    excerpt:
      "Esai memantik pertanyaan hari ini, sedangkan buku memberi ruang tenang untuk menuntaskan jawabannya.",
    contextAfter:
      " Keduanya saling melengkapi dalam satu perjalanan belajar yang utuh.",
    sourceTitle: "Merawat Konsistensi Membaca di Era Layar Cepat",
    sourceAuthor: "Redaksi AnzaBook",
    readingTime: "4 mnt baca",
  },
];

export const ANATOMY_LAYERS: AnatomyLayer[] = [
  {
    id: "social-feed",
    step: "01",
    shortLabel: "Linimasa Sosial",
    title: "Cerita Singkat & Diskusi",
    description:
      "Bagikan refleksi harian, tanggapi gagasan penulis, dan temukan bacaan baru lewat percakapan organik.",
    detail: "Interaksi sosial · Pengikut · Tayangan cerita",
  },
  {
    id: "studio",
    step: "02",
    shortLabel: "Studio Penerbitan",
    title: "Satu Studio untuk Artikel & Buku",
    description:
      "Tulis esai panjang ramah SEO, atur akses gratis atau berbayar, hingga susun naskah buku berbab dari satu tempat.",
    detail: "Editor artikel · Manajemen bab · Analitik",
  },
  {
    id: "reader-drm",
    step: "03",
    shortLabel: "Reader & Proteksi",
    title: "Furrow Reader & DRM 5-Lapis",
    description:
      "Tiga tema baca nyaman (Manila, Sepia, Malam) yang melindungi karya berbayar lewat kontrol akses server fail-closed.",
    detail: "Stabilo & kartu kutipan · Watermark sesi",
  },
  {
    id: "nakama-royalty",
    step: "04",
    shortLabel: "Nakama & Royalti",
    title: "Dukungan Pembaca ke Kreator",
    description:
      "Pembelian tunggal dan keanggotaan Nakama mengalirkan pendapatan transparan langsung bagi penulis dan penerbit resmi.",
    detail: "Paket 3, 6, 12 bulan · Hadiah keanggotaan",
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    step: "01",
    title: "Tulis & Terbitkan",
    description:
      "Mulai dari cerita singkat, kembangkan jadi esai, atau terbitkan buku berbab.",
  },
  {
    step: "02",
    title: "Baca & Stabilo",
    description:
      "Nikmati tampilan baca nyaman dan tandai kalimat yang paling membekas.",
  },
  {
    step: "03",
    title: "Diskusi & Bagikan",
    description:
      "Ekspor kutipan jadi kartu rapi tanpa data pribadi dan lanjutkan obrolan.",
  },
  {
    step: "04",
    title: "Temu Komunitas",
    description:
      "Ubah bacaan daring jadi bedah buku lokal di Sudut Baca terdekat.",
  },
];

export const ROLE_PATHWAYS: RolePathway[] = [
  {
    id: "reader",
    label: "Pembaca",
    title: "Bangun kebiasaan baca yang hidup",
    description:
      "Simpan posisi baca lintas perangkat, kumpulkan stabilo penting, dan ikuti penulis yang sejalan dengan rasa ingin tahumu.",
    points: [
      "Lanjutkan bab terakhir kapan saja lewat browser atau aplikasi terpasang",
      "Ubah sorotan kalimat menjadi kartu kutipan siap bagikan tanpa data pribadi",
      "Ikuti penulis, penerbit mitra, dan komunitas baca di satu linimasa",
    ],
    ctaLabel: "Mulai Membaca di Aplikasi",
    ctaKind: "app",
    previewHeading: "Ringkasan Ruang Baca",
    previewMeta: "Contoh tampilan di aplikasi",
    previewItems: [
      {
        title: "Progres Bab & Posisi Baca",
        meta: "Tersimpan otomatis per akun",
        status: "Sinkron",
      },
      {
        title: "Koleksi Stabilo Pribadi",
        meta: "Siap dibagikan ke linimasa atau gambar",
        status: "Tersimpan",
      },
      {
        title: "Artikel & Penulis Diikuti",
        meta: "Pembaruan langsung di Beranda",
        status: "Terhubung",
      },
    ],
  },
  {
    id: "creator",
    label: "Penulis & Penerbit",
    title: "Terbitkan tulisan dengan kendali penuh",
    description:
      "Satukan audiens esai panjang dan pembaca buku resmi dalam satu studio tanpa membagi perhatian di banyak platform.",
    points: [
      "Pilih akses per karya: gratis, pembelian tunggal, atau khusus anggota Nakama",
      "Perlindungan konten buku berbayar lewat validasi hak akses di server",
      "Pantau pembacaan artikel, tayangan cerita, dan laporan royalti secara jelas",
    ],
    ctaLabel: "Pelajari Program Mitra",
    ctaKind: "partner",
    previewHeading: "Studio Penulis & Penerbit",
    previewMeta: "Alur kerja terpadu",
    previewItems: [
      {
        title: "Cerita & Artikel Publik",
        meta: "Tersedia untuk membangun audiens awal",
        status: "Gratis",
      },
      {
        title: "Artikel & Buku Premium",
        meta: "Terkunci otomatis untuk akses resmi",
        status: "Terlindungi",
      },
      {
        title: "Ringkasan Performa & Royalti",
        meta: "Berbasis menit baca anggota aktif",
        status: "Transparan",
      },
    ],
  },
  {
    id: "community",
    label: "Komunitas Literasi",
    title: "Kelola bedah buku tanpa formulir terpisah",
    description:
      "Jadikan diskusi online berlanjut ke pertemuan tatap muka di kafe buku, perpustakaan, atau Taman Bacaan Masyarakat.",
    points: [
      "Buat agenda temu baca lengkap dengan kuota RSVP dan daftar hadir",
      "Tampilkan profil komunitas terverifikasi di direktori Jelajahi",
      "Terhubung dengan peta Sudut Baca di berbagai kota Indonesia",
    ],
    ctaLabel: "Lihat Agenda Komunitas",
    ctaKind: "events",
    previewHeading: "Operasi Komunitas",
    previewMeta: "Siap pakai untuk klub buku",
    previewItems: [
      {
        title: "Pendaftaran RSVP Berkuota",
        meta: "Terhubung langsung dengan akun peserta",
        status: "Terjadwal",
      },
      {
        title: "Pencatatan Kehadiran Acara",
        meta: "Check-in ringkas saat hari pelaksanaan",
        status: "Aktif",
      },
      {
        title: "Direktori Sudut Baca",
        meta: "Kafe buku, TBM, dan perpustakaan lokal",
        status: "Terkurasi",
      },
    ],
  },
];

export const LANDING_FAQS: LandingFaqItem[] = [
  {
    id: "faq-difference",
    question:
      "Apa bedanya AnzaBook dengan platform artikel sosial atau toko e-book biasa?",
    answer:
      "Platform linimasa dan blog umumnya berhenti pada tulisan pendek atau esai tanpa produk buku utuh, sedangkan toko e-book hanya menawarkan berkas bacaan statis. AnzaBook menyatukan cerita singkat, artikel panjang dengan stabilo sosial, buku digital resmi berbab, serta agenda komunitas dalam satu ekosistem.",
  },
  {
    id: "faq-drm",
    question:
      "Bagaimana perlindungan hak cipta untuk buku dan artikel penulis?",
    answer:
      "Hak akses buku dan artikel berbayar diverifikasi langsung di server sebelum isi naskah dikirimkan. Di sisi pembaca, buku ber-DRM dilindungi lapis watermark sesi dan pencegahan penyalinan massal, sementara esai publik tetap ringan dan mudah dibagikan.",
  },
  {
    id: "faq-write",
    question: "Apakah saya bisa langsung menulis cerita atau artikel gratis?",
    answer:
      "Ya. Setiap pengguna yang masuk dapat langsung membagikan cerita singkat dan menerbitkan artikel gratis melalui Studio Penulis. Untuk menerbitkan buku berbab atau artikel berbayar, akun dapat mengajukan verifikasi Penulis Resmi atau Penerbit Mitra.",
  },
  {
    id: "faq-nakama",
    question: "Apa saja yang didapat dari keanggotaan Nakama?",
    answer:
      "Keanggotaan Nakama tersedia dalam pilihan 3, 6, atau 12 bulan untuk membuka akses penuh ke buku dan artikel Premium. Paket juga dapat dibeli sebagai hadiah untuk pembaca lain, dengan rincian harga resmi ditampilkan di halaman Keanggotaan.",
  },
  {
    id: "faq-community",
    question:
      "Bagaimana cara memasang aplikasi dan menemukan Sudut Baca terdekat?",
    answer:
      "AnzaBook berjalan sebagai aplikasi web modern yang dapat dipasang langsung ke layar utama ponsel (PWA) dari menu browser tanpa perlu toko aplikasi. Anda juga dapat menelusuri agenda bedah buku dan direktori Sudut Baca langsung melalui menu Agenda serta Peta Sudut Baca.",
  },
];
