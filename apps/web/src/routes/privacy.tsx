import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const LAST_UPDATED = "31 Desember 2026";
const CONTACT_EMAIL = "riosudrajat139@gmail.com";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Kebijakan Privasi | AnzaBook" },
      {
        name: "description",
        content:
          "Penjelasan mengenai data yang dikumpulkan AnzaBook, cara penggunaannya untuk layanan membaca dan penerbitan, serta hak pengguna atas data pribadi.",
      },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  const { session } = Route.useRouteContext();

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex flex-col justify-between">
      <SiteHeader session={session} />

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16"
      >
        <header className="border-b border-border pb-8">
          <p className="font-mono text-xs text-muted-foreground">
            Diperbarui terakhir: {LAST_UPDATED}
          </p>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-bold tracking-tight">
            Kebijakan Privasi
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Dokumen ini menjelaskan data apa saja yang dikumpulkan AnzaBook
            (diakses melalui avens.my.id), bagaimana data tersebut digunakan,
            serta pilihan yang Anda miliki untuk mengelola akun dan data pribadi
            Anda.
          </p>
        </header>

        <article className="mt-10 space-y-10 text-sm sm:text-base leading-relaxed text-[var(--color-ink-2)]">
          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              1. Data yang Kami Kumpulkan
            </h2>
            <p>
              Kami hanya memproses data yang diperlukan untuk menjalankan
              layanan:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Data akun & autentikasi:</strong> nama, alamat email,
                nama pengguna, dan foto profil (jika Anda masuk dengan Google
                OAuth atau mengunggah avatar). Jika Anda masuk lewat kode OTP
                email, kami memproses alamat email Anda untuk verifikasi sesi.
              </li>
              <li>
                <strong>Aktivitas membaca & konten pengguna:</strong> progres
                halaman baca, daftar rak buku, sorotan teks, catatan pinggir
                (marginalia), sesi baca, ulasan, diskusi, dan pengajuan sudut
                baca yang Anda kirimkan.
              </li>
              <li>
                <strong>Profil penerbit, penulis, & komunitas:</strong> data
                naskah, katalog, profil penerbit/komunitas, serta pendaftaran
                kehadiran acara yang Anda kelola atau ikuti.
              </li>
              <li>
                <strong>Transaksi:</strong> status pesanan, nominal, dan riwayat
                pembelian buku digital atau langganan. Informasi kartu atau
                metode pembayaran diproses langsung oleh penyedia pembayaran
                (Midtrans); AnzaBook tidak menyimpan nomor kartu Anda.
              </li>
              <li>
                <strong>Data teknis dasar &amp; kehadiran aplikasi:</strong>{" "}
                cookie sesi untuk menjaga status login, identitas perangkat
                anonim pihak pertama (<code>anzabook_vid</code>, disimpan dalam
                bentuk hash satu arah) untuk mengukur kunjungan harian serta
                retensi di dalam area aplikasi tanpa mencatat riwayat klik per
                halaman, alamat IP untuk pembatasan laju permintaan (rate
                limiting) dan keamanan, serta log error sistem.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              2. Penggunaan Data Google OAuth
            </h2>
            <p>
              Ketika Anda memilih masuk dengan Google, AnzaBook hanya meminta
              informasi profil dasar (nama, email, status verifikasi email, dan
              foto profil jika tersedia). Data tersebut digunakan semata untuk
              membuat, menautkan, dan mengautentikasi akun AnzaBook Anda.
            </p>
            <p>
              AnzaBook tidak menggunakan data akun Google Anda untuk iklan,
              tidak menjual data pribadi kepada pihak ketiga, dan tidak melatih
              model AI pihak ketiga menggunakan data pribadi Anda.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              3. Privasi Catatan & Visibilitas Konten
            </h2>
            <p>
              Progres baca, catatan pribadi, dan sorotan naskah disimpan pada
              akun Anda dan hanya tampil ke publik apabila Anda secara sadar
              membagikannya melalui fitur posting, ulasan, diskusi, atau tautan
              bagikan.
            </p>
            <p>
              Untuk menjaga hak cipta penulis dan penerbit, halaman pembaca
              dilengkapi mekanisme perlindungan naskah di sisi aplikasi untuk
              mencegah penggandaan dan scraping otomatis.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              4. Penyimpanan & Penyedia Infrastruktur
            </h2>
            <p>
              Data aplikasi disimpan pada layanan infrastruktur berikut untuk
              menjalankan operasional AnzaBook:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>PostgreSQL terkelola (Neon) untuk data akun dan katalog.</li>
              <li>
                Cloudflare Workers dan Hyperdrive untuk menjalankan aplikasi web
                dan API.
              </li>
              <li>
                Cloudflare R2 untuk menyimpan aset gambar seperti sampul buku,
                poster acara, avatar, dan gambar pratinjau tautan.
              </li>
              <li>
                Penyedia email transaksional untuk mengirim kode OTP masuk dan
                notifikasi terkait akun.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              5. Cookie
            </h2>
            <p>
              AnzaBook menggunakan dua jenis cookie pihak pertama yang aman:
              cookie sesi untuk menjaga Anda tetap masuk saat berpindah halaman,
              serta cookie analitik produk anonim (<code>anzabook_vid</code>,
              berlaku di area aplikasi dengan atribut <code>HttpOnly</code>)
              untuk menghitung jumlah pengunjung harian dan retensi secara
              agregat. Cookie ini tidak digunakan untuk iklan, tidak melacak
              aktivitas Anda di situs lain, dan tidak dibagikan kepada pihak
              ketiga.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              6. Hak Pengguna & Penghapusan Data
            </h2>
            <p>
              Anda berhak meminta akses, perbaikan, atau penghapusan data akun
              pribadi Anda kapan saja. Sebagian data profil dan postingan dapat
              diubah langsung melalui pengaturan akun. Untuk permintaan
              penghapusan akun atau pertanyaan seputar privasi, kirim email ke{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)]"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              7. Perubahan Kebijakan
            </h2>
            <p>
              Kami dapat memperbarui Kebijakan Privasi ini bila terdapat
              perubahan pada fitur atau praktik pengelolaan data. Tanggal
              pembaruan di bagian atas halaman selalu mencerminkan revisi
              terbaru. Baca juga{" "}
              <Link
                to="/terms"
                className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)]"
              >
                Ketentuan Penggunaan
              </Link>{" "}
              kami.
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
