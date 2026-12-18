import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const LAST_UPDATED = "19 Desember 2026";
const CONTACT_EMAIL = "riosudrajat139@gmail.com";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Ketentuan Penggunaan | AnzaBook" },
      {
        name: "description",
        content:
          "Ketentuan penggunaan platform membaca, penerbitan, dan komunitas AnzaBook.",
      },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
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
            Ketentuan Penggunaan
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Dengan mengakses atau menggunakan AnzaBook di avens.my.id, Anda
            menyetujui ketentuan di bawah ini. Jika Anda tidak menyetujui salah
            satu bagian, mohon jangan menggunakan layanan ini.
          </p>
        </header>

        <article className="mt-10 space-y-10 text-sm sm:text-base leading-relaxed text-[var(--color-ink-2)]">
          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              1. Akun & Keamanan
            </h2>
            <p>
              Anda dapat membuat akun menggunakan Google OAuth atau verifikasi
              email OTP. Anda bertanggung jawab menjaga keamanan akses ke akun
              email maupun perangkat yang digunakan untuk masuk ke AnzaBook,
              serta memastikan informasi akun yang diberikan akurat.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              2. Lisensi Bacaan Digital & Hak Cipta
            </h2>
            <p>
              Buku, bab, dan materi editorial di AnzaBook disediakan untuk
              penggunaan baca pribadi dan nonkomersial. Hak cipta tetap berada
              pada penulis dan/atau penerbit masing-masing.
            </p>
            <p>
              Anda dilarang menyalin, mendistribusikan ulang, menjual kembali,
              mengakali mekanisme perlindungan naskah, atau melakukan scraping
              otomatis terhadap konten di AnzaBook tanpa izin tertulis dari
              pemegang hak.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              3. Konten Pengguna, Ulasan, & Komunitas
            </h2>
            <p>
              Anda mempertahankan kepemilikan atas catatan, ulasan, diskusi,
              pengajuan sudut baca, atau naskah yang Anda unggah. Dengan
              menerbitkan konten secara publik di AnzaBook, Anda memberi izin
              kepada AnzaBook untuk menampilkan dan menyimpan konten tersebut
              dalam rangka penyediaan layanan.
            </p>
            <p>
              Pengguna wajib menjaga diskusi tetap relevan dan menghargai sesama
              pembaca. Kami berhak meninjau, menyembunyikan, atau menghapus
              konten yang mengandung plagiarisme, spam, ujaran kebencian,
              pelecehan, atau pelanggaran hukum.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              4. Pembelian Digital & Keanggotaan
            </h2>
            <p>
              Harga buku digital maupun paket keanggotaan tercantum jelas pada
              halaman katalog dan checkout sebelum pembayaran dikonfirmasi.
              Akses digital diberikan setelah pembayaran terverifikasi oleh
              penyedia pembayaran.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              5. Acara Komunitas
            </h2>
            <p>
              AnzaBook menyediakan ruang publikasi dan pendaftaran acara
              literasi yang dikelola komunitas atau penerbit. Penyelenggara
              acara bertanggung jawab atas keakuratan jadwal, lokasi, dan
              pelaksanaan kegiatan masing-masing.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              6. Pembatasan Layanan & Penutupan Akun
            </h2>
            <p>
              Kami berupaya menjaga layanan tetap tersedia, namun tidak dapat
              menjamin layanan selalu bebas gangguan teknis. Kami berhak
              membatasi atau menangguhkan akun yang terbukti melanggar ketentuan
              ini atau mengancam keamanan platform.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
              7. Kontak & Pembaruan Ketentuan
            </h2>
            <p>
              Ketentuan ini dapat diperbarui sewaktu-waktu seiring perkembangan
              layanan. Untuk pertanyaan atau laporan pelanggaran, hubungi{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)]"
              >
                {CONTACT_EMAIL}
              </a>
              . Lihat juga{" "}
              <Link
                to="/privacy"
                className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)]"
              >
                Kebijakan Privasi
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
