# DESIGN.md: AnzaBook Visual & Interaction Direction

## Identity & Character

- **Product:** AnzaBook (Platform Penerbitan Digital & Literasi Sosial: Cerita singkat, Artikel & Esai panjang, Buku Digital ber-DRM, dan Komunitas / Sudut Baca).
- **Theme Foundation:** Furrow Editorial Contrast (Manila Paper, Warm Ink, Ruled Index Hairlines, Tangerine Bookmark Ribbon, dan bab kontras gelap Obsidian pada permukaan pemasaran).
- **Brand Icon:** `/icon.svg` (Ikon _Open-Page Arch_ dengan lipatan halaman terbuka Tangerine `#F06A24` dan tinta `#13110F` di atas ubin kertas Manila `#F6F2E9`).
- **Dials (Exploration & Marketing Pages):** `Dial: ENERGY 2 / RHYTHM 3 / MOTION 2`
- **Dials (Protected Reading Canvas):** `Dial: ENERGY 1 / RHYTHM 1 / MOTION 1`

## Palette (OKLCH)

- **Paper (Primary Surface):** `oklch(96% 0.011 85)` (`#F6F2E9`)
- **Paper-2 (Elevated Sheet / Card):** `oklch(99.5% 0.005 85)` (`#FEFDFB`)
- **Paper-3 (Recessed Well):** `oklch(92% 0.016 85)` (`#EAE3D5`)
- **Ink (Primary Text on Light & Structural Rules):** `oklch(18% 0.006 60)` (`#13110F`)
- **Ink-2 (Secondary Text):** `oklch(28% 0.008 60)` (`#2B2825`)
- **Muted Ink (Metadata & Captions):** `oklch(44% 0.012 60)` (`#56514B`)
- **Rule (Hairline Dividers):** `oklch(88% 0.013 85)` (`#DDD6C7`)
- **Obsidian Band (Theme-Invariant Dark Contrast Surface):** `--surface-obsidian: oklch(13.5% 0.006 60)` (`#13110F`), `--surface-obsidian-ink: #F6F2E9`, `--surface-obsidian-muted: #B8B0A3`, dipasangkan dengan `data-theme="night"` agar tidak ikut terbalik saat `html.dark` aktif.
- **Accent (Furrow Tangerine Ribbon):** `oklch(70% 0.19 40)` (`#F06A24`) dengan teks gelap `oklch(18% 0.006 60)` (`#13110F`); versi teks di atas kertas terang menggunakan `--color-accent-text` (`#B34009`).
- **Reading Modes:** `Manila` (default), `Sepia` (`[data-theme="sepia"]`), dan `Warm Night` (`.dark` / `[data-theme="night"]`).

## Typography (Dual-Zone Literary System)

- **Display & Reading Canvas (`--font-display` / `--font-reader`):** `Literata` (Weights: `400`, `600`).
- **UI Chrome & Controls (`--font-body`):** `Plus Jakarta Sans` (Weights: `400`, `500`, `600`).
- **Tabular Metrics, Indexes & Timestamps (`--font-outlier`):** `Red Hat Mono` (`tabular-nums`, Weights: `400`, `500`).

## Motion & Choreography (GSAP + Lenis + Motion)

- **Global Reduced Motion:** `<MotionConfig reducedMotion="user">` aktif secara global di `Providers`. Tidak ada preloader penghalang LCP pada route `/`.
- **Smooth Scroll (Desktop Only):** `Lenis` (`autoRaf: false`) disinkronkan dengan `gsap.ticker` dan `ScrollTrigger` hanya pada viewport desktop pointer halus (`min-width: 1024px` dan bukan `pointer: coarse`), dimatikan otomatis pada `/read/*`, perangkat sentuh, dan `prefers-reduced-motion: reduce` melalui listener `MediaQueryList`.
- **Hero Showcase Shelf (Infinite Mixed Gallery Rail):** Centered editorial headline (`Turn Ideas Into Public Goods.`) resting above a continuous horizontal shelf on a beveled ledge (`.anza-shelf-ledge`) that interleaves real `<BookCover />` titles, short Story cards, and Article cards with continuous autoplay and scroll-scrubbed depth lift on desktop (`>= 1024px`).
- **Scroll-Driven Hardcover Book Journey (Single Signature Moment):** On desktop (`>= 1024px`), `BookStoryJourney` (`id="story"`) pins a 5-sheet CSS 3D hardcover book (`ScrollTrigger` `end: "+=420%"`, `scrub: 0.55`) that slides smoothly from a centered closed front cover, hinges open into spreads I–IV (`Stories`, `Articles & Highlight`, `Digital Books`, `Flex Ur Literacy`), and closes cleanly into its back cover, complete with clickable chapter jump buttons and a skip-to-catalog link. Below `1024px`, it renders as a tactile `AnimatePresence` slide page-turn reader (`Prev`/`Next`).

## Written Purpose Reasons

- **Why Manila Paper + Obsidian Contrast:** Kehangatan kertas Manila menjaga kenyamanan baca jangka panjang, sementara bab gelap Obsidian memisahkan momen penjelasan arsitektur dan penutup tanpa memutus identitas produk.
- **Why Tangerine Accent with Dark Ink:** Penanda fokus sejelas pita buku fisik sekaligus menjaga rasio kontras tinggi pada tombol utama.
- **Why Dual-Zone Typography:** Membedakan zona bacaan sastra (`Literata`) dari kontrol antarmuka (`Plus Jakarta Sans`) dan angka/indeks terukur (`Red Hat Mono`).
- **Why GPU CSS 3D & Live Prototypes Over Heavy WebGL:** Menjaga LCP cepat dan interaksi responsif pada jaringan seluler Indonesia maupun batas runtime Cloudflare Workers.
