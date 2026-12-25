import { memo, useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  Check,
  Download,
  Mail,
  MessageSquare,
  Send,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { LaunchAnzaBookButton } from "@/components/launch-anzabook-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { cn } from "@/lib/utils";

type ModalType = "feedback" | "community" | "submit" | "talent" | "pwa" | null;

type SiteFooterProps = {
  variant?: "default" | "obsidian";
  lang?: "id" | "en";
};

const FOOTER_COPY = {
  id: {
    tagline:
      "Platform penerbitan digital dan literasi sosial. Cerita singkat, esai panjang, buku digital resmi, dan ruang temu komunitas dalam satu tempat.",
    installed: "Aplikasi Terpasang",
    installPwa: "Pasang Aplikasi (PWA)",
    ecosystemTitle: "Ekosistem",
    catalog: "Katalog Buku Digital",
    stories: "Linimasa Cerita",
    events: "Agenda Komunitas",
    membership: "Keanggotaan Nakama",
    contribTitle: "Kontribusi",
    about: "Tentang Kami",
    partner: "Program Mitra",
    feedback: "Beri Feedback",
    community: "Gabung Komunitas",
    submit: "Kirim Naskah",
    collab: "Ruang Kolaborasi",
    helpTitle: "Bantuan & Legal",
    privacy: "Kebijakan Privasi",
    terms: "Ketentuan Penggunaan",
    copyright: "© 2026 AnzaBook. Seluruh hak cipta dilindungi.",
    subTagline: "Penerbitan Digital & Literasi Sosial",
    installedNotice: "Aplikasi sudah terpasang di perangkat ini.",
    installingNotice: "AnzaBook sedang ditambahkan ke layar utama.",
  },
  en: {
    tagline:
      "A digital publishing and social literacy platform. Short stories, long-form essays, official digital books, and community reading spaces in one place.",
    installed: "App Installed",
    installPwa: "Install Web App (PWA)",
    ecosystemTitle: "Ecosystem",
    catalog: "Digital Book Catalog",
    stories: "Stories Timeline",
    events: "Community Events",
    membership: "Nakama Membership",
    contribTitle: "Contribute",
    about: "About",
    partner: "Partner Program",
    feedback: "Send Feedback",
    community: "Join Communities",
    submit: "Submit Manuscript",
    collab: "Collaborate",
    helpTitle: "Support & Legal",
    privacy: "Privacy Policy",
    terms: "Terms of Use",
    copyright: "© 2026 AnzaBook. All rights reserved.",
    subTagline: "Turn Ideas Into Public Goods",
    installedNotice: "AnzaBook is already installed on this device.",
    installingNotice: "Adding AnzaBook to your home screen.",
  },
} as const;

export const SiteFooter = memo(function SiteFooter({
  variant = "default",
  lang = "id",
}: SiteFooterProps) {
  const isObsidian = variant === "obsidian";
  const copy = FOOTER_COPY[lang];
  const { canPrompt, isInstalled, install } = usePwaInstall();

  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [pwaNotice, setPwaNotice] = useState<string | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackCopied, setFeedbackCopied] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("Katalog & Naskah");
  const [feedbackMessage, setFeedbackMessage] = useState("");

  useEffect(() => {
    if (!activeModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveModal(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeModal]);

  const handleInstallClick = async () => {
    if (isInstalled) {
      setPwaNotice(copy.installedNotice);
      return;
    }
    if (!canPrompt) {
      setActiveModal("pwa");
      return;
    }
    const outcome = await install();
    if (outcome === "accepted") {
      setPwaNotice(copy.installingNotice);
    } else if (outcome === "manual") {
      setActiveModal("pwa");
    }
  };

  const handleFeedbackSubmit = (e: FormEvent) => {
    e.preventDefault();
    const message = feedbackMessage.trim();
    if (!message) return;
    const subject = encodeURIComponent(
      `[Umpan Balik AnzaBook - ${feedbackCategory}]`,
    );
    const body = encodeURIComponent(message);
    window.location.href = `mailto:naskah@anzabook.id?subject=${subject}&body=${body}`;
    setFeedbackSent(true);
    setFeedbackCopied(false);
  };

  const handleCopyFeedback = async () => {
    const text = `Kepada: naskah@anzabook.id\nSubjek: [Umpan Balik AnzaBook - ${feedbackCategory}]\n\n${feedbackMessage.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setFeedbackCopied(true);
    } catch {
      setFeedbackCopied(false);
    }
  };

  return (
    <>
      <footer
        data-theme={isObsidian ? "night" : undefined}
        className={cn(
          "relative overflow-hidden border-t select-none",
          isObsidian
            ? "border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian)] text-[var(--surface-obsidian-ink)]"
            : "border-border/80 bg-background text-foreground",
        )}
      >
        <div
          className="relative z-10 mx-auto max-w-7xl px-4 pt-12 pb-6 sm:px-6 sm:pt-14 lg:px-8"
          data-footer-inner
        >
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-12 lg:gap-10 items-start">
            <div className="col-span-2 sm:col-span-3 lg:col-span-4 space-y-4">
              <Brand size="default" />
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground font-sans">
                {copy.tagline}
              </p>

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <LaunchAnzaBookButton
                  surface={isObsidian ? "light" : "auto"}
                  size="sm"
                  className="w-full justify-center sm:w-auto"
                />

                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  onClick={() => void handleInstallClick()}
                  className={cn(
                    "min-h-[48px] w-full rounded-full px-5 sm:w-auto",
                    isObsidian &&
                      "border-[var(--surface-obsidian-rule)] bg-transparent text-[var(--surface-obsidian-ink)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)]",
                  )}
                >
                  {isInstalled ? (
                    <>
                      <Check className="size-4" aria-hidden="true" />
                      <span>{copy.installed}</span>
                    </>
                  ) : (
                    <>
                      <Download className="size-4" aria-hidden="true" />
                      <span>{copy.installPwa}</span>
                    </>
                  )}
                </Button>
              </div>

              {pwaNotice && (
                <p className="text-xs text-muted-foreground font-sans">
                  {pwaNotice}
                </p>
              )}
            </div>

            <div className="lg:col-span-3 space-y-3.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                {copy.ecosystemTitle}
              </h3>
              <ul className="space-y-1 text-sm font-sans text-muted-foreground">
                <li>
                  <Link
                    to="/"
                    hash="katalog"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.catalog}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/app"
                    search={{ tab: "home" }}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.stories}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/app"
                    search={{ tab: "events" }}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.events}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/membership"
                    search={{}}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.membership}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                {copy.contribTitle}
              </h3>
              <ul className="space-y-1 text-sm font-sans text-muted-foreground">
                <li>
                  <Link
                    to="/about"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.about}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/partner-program"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.partner}
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal("feedback")}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs text-left"
                  >
                    {copy.feedback}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal("community")}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs text-left"
                  >
                    {copy.community}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal("submit")}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs text-left"
                  >
                    {copy.submit}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal("talent")}
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs text-left"
                  >
                    {copy.collab}
                  </button>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1 lg:col-span-2 space-y-3.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                {copy.helpTitle}
              </h3>
              <ul className="space-y-1 text-sm font-sans text-muted-foreground">
                <li>
                  <a
                    href="mailto:halo@anzabook.id"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    halo@anzabook.id
                  </a>
                </li>
                <li>
                  <Link
                    to="/privacy"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.privacy}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/terms"
                    className="inline-flex min-h-11 lg:min-h-9 items-center hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 rounded-xs"
                  >
                    {copy.terms}
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-border/60 pt-5 text-xs text-muted-foreground font-sans sm:flex-row sm:items-center">
            <span>{copy.copyright}</span>
            <span>{copy.subTagline}</span>
          </div>
        </div>

        <div
          className="pointer-events-none mx-auto max-w-7xl overflow-hidden px-4 pt-2 sm:px-6 lg:px-8"
          aria-hidden="true"
        >
          <span
            className={cn(
              "block w-full translate-y-[18%] text-center font-serif font-semibold leading-[0.86] tracking-[-0.04em]",
              isObsidian
                ? "text-[var(--surface-obsidian-ink)]/[0.08]"
                : "text-foreground/[0.05]",
            )}
            style={{ fontSize: "clamp(3.2rem, 16vw, 12.5rem)" }}
          >
            AnzaBook
          </span>
        </div>
      </footer>

      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs text-foreground"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-6 sm:p-7 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="absolute right-3 top-3 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              aria-label="Tutup dialog"
            >
              <X className="size-4" aria-hidden="true" />
            </button>

            {activeModal === "pwa" && (
              <div className="space-y-4 pr-6">
                <div className="flex items-center gap-2.5">
                  <Smartphone
                    className="size-5 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <h3 className="font-serif text-xl font-bold tracking-tight">
                    Pasang AnzaBook di Layar Utama
                  </h3>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground font-sans">
                  Buka AnzaBook langsung seperti aplikasi tanpa perlu mengunduh
                  dari toko aplikasi:
                </p>
                <div className="space-y-2.5 text-sm font-sans text-foreground/90">
                  <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-1">
                    <p className="font-semibold text-foreground">
                      Android (Chrome / Brave)
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Ketuk ikon menu titik tiga di kanan atas browser, lalu
                      pilih &ldquo;Tambahkan ke layar utama&rdquo; atau
                      &ldquo;Instal aplikasi&rdquo;.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-1">
                    <p className="font-semibold text-foreground">
                      iPhone / iPad (Safari)
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Ketuk ikon Bagikan di bagian bawah layar, gulir ke bawah,
                      lalu pilih &ldquo;Tambah ke Layar Utama&rdquo;.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-stretch gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[48px] rounded-full px-5"
                    onClick={() => setActiveModal(null)}
                  >
                    Tutup
                  </Button>
                  <LaunchAnzaBookButton
                    size="sm"
                    className="w-full justify-center sm:w-auto"
                    onClick={() => setActiveModal(null)}
                  />
                </div>
              </div>
            )}

            {activeModal === "feedback" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 pr-6">
                  <MessageSquare
                    className="size-5 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <h3 className="font-serif text-xl font-bold tracking-tight">
                    Beri Feedback untuk Redaksi
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Suara pembaca membentuk arah kurasi katalog, fitur baca
                  digital, dan percakapan komunitas AnzaBook.
                </p>

                {feedbackSent ? (
                  <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Check
                        className="size-4 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="text-xs leading-relaxed space-y-1">
                        <p className="font-semibold">
                          Aplikasi email dibuka untuk mengirim ke
                          naskah@anzabook.id.
                        </p>
                        <p className="text-muted-foreground">
                          Jika aplikasi email tidak terbuka otomatis, salin teks
                          masukan di bawah dan kirim manual ke{" "}
                          <a
                            href="mailto:naskah@anzabook.id"
                            className="underline font-medium text-foreground"
                          >
                            naskah@anzabook.id
                          </a>
                          .
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyFeedback()}
                        className="text-xs"
                      >
                        {feedbackCopied
                          ? "Pesan & email tersalin"
                          : "Salin pesan & email"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setFeedbackSent(false);
                          setFeedbackMessage("");
                          setActiveModal(null);
                        }}
                        className="text-xs"
                      >
                        Tutup
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleFeedbackSubmit} className="space-y-3">
                    <div>
                      <label
                        htmlFor="footer-feedback-category"
                        className="text-xs font-mono text-muted-foreground block mb-1"
                      >
                        Kategori Masukan
                      </label>
                      <select
                        id="footer-feedback-category"
                        value={feedbackCategory}
                        onChange={(e) => setFeedbackCategory(e.target.value)}
                        className="w-full min-h-11 text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <option value="Katalog & Naskah">
                          Katalog &amp; Naskah Digital
                        </option>
                        <option value="Cerita & Artikel">
                          Linimasa Cerita &amp; Artikel
                        </option>
                        <option value="Pengalaman E-Reader">
                          Pengalaman Baca Digital
                        </option>
                        <option value="Saran Fitur">Usulan Fitur Baru</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="footer-feedback-message"
                        className="text-xs font-mono text-muted-foreground block mb-1"
                      >
                        Pesan Anda
                      </label>
                      <Textarea
                        id="footer-feedback-message"
                        rows={4}
                        placeholder="Tuliskan pengalaman, kendala, atau usulan karya dan fitur yang Anda butuhkan..."
                        value={feedbackMessage}
                        onChange={(e) => setFeedbackMessage(e.target.value)}
                        required
                        className="text-sm leading-relaxed"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveModal(null)}
                      >
                        Batal
                      </Button>
                      <Button type="submit" size="sm">
                        <Send className="size-3.5" aria-hidden="true" />
                        <span>Kirim Feedback</span>
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {activeModal === "community" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 pr-6">
                  <Users
                    className="size-5 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <h3 className="font-serif text-xl font-bold tracking-tight">
                    Gabung Komunitas AnzaBook
                  </h3>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Membaca lebih hidup saat dipercakapkan bersama. Temukan agenda
                  bedah buku, temu baca, dan daftar komunitas literasi langsung
                  di aplikasi.
                </p>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <Button
                    asChild
                    className="w-full sm:flex-1"
                    onClick={() => setActiveModal(null)}
                  >
                    <Link to="/app" search={{ tab: "events" }}>
                      Lihat Agenda Komunitas
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="w-full sm:flex-1"
                    onClick={() => setActiveModal(null)}
                  >
                    <Link to="/partner-program">Daftarkan Komunitas</Link>
                  </Button>
                </div>
              </div>
            )}

            {activeModal === "submit" && (
              <div className="space-y-3.5">
                <div className="flex items-center gap-2 pr-6">
                  <Mail
                    className="size-5 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <h3 className="font-serif text-xl font-bold tracking-tight">
                    Penerbitan Terbuka &amp; Kirim Naskah
                  </h3>
                </div>
                <div className="text-sm text-muted-foreground leading-relaxed space-y-3 font-sans">
                  <p>
                    AnzaBook mengundang penulis, pemikir, periset independen,
                    dan penerbit mitra untuk menerbitkan esai panjang maupun
                    buku digital berbab secara resmi.
                  </p>
                  <div className="p-3.5 bg-muted/50 rounded-lg text-xs space-y-1.5 border border-border/70 font-mono">
                    <p>
                      <strong>Fokus:</strong> Esai Kritis, Sastra, Sejarah,
                      Sains Populer, Psikologi, dan Ekonomi.
                    </p>
                    <p>
                      <strong>Format:</strong> Artikel tunggal atau buku digital
                      berbab.
                    </p>
                    <p>
                      <strong>Distribusi:</strong> Gratis, pembelian tunggal,
                      atau keanggotaan Nakama.
                    </p>
                  </div>
                  <p className="text-xs">
                    Kirimkan sinopsis dan 2 bab sampel ke{" "}
                    <a
                      href="mailto:naskah@anzabook.id"
                      className="text-[var(--color-accent-text)] underline font-medium"
                    >
                      naskah@anzabook.id
                    </a>{" "}
                    dengan subjek [Kirim Naskah] - Judul Karya - Nama Penulis.
                  </p>
                </div>
              </div>
            )}

            {activeModal === "talent" && (
              <div className="space-y-3.5">
                <h3 className="font-serif text-xl font-bold tracking-tight pr-6">
                  Ruang Kolaborasi AnzaBook
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Kami terbuka untuk kolaborasi bersama pegiat literasi dan
                  kreatif di bidang penerbitan digital:
                </p>
                <div className="space-y-2 text-xs text-muted-foreground">
                  <div className="p-3 rounded-md border border-border bg-muted/30">
                    <p className="font-semibold text-foreground">
                      1. Penyunting Naskah &amp; Penulis Esai
                    </p>
                    <p className="mt-0.5">
                      Menjaga kejelasan alur, tata bahasa Indonesia, dan
                      keterbacaan artikel maupun buku digital.
                    </p>
                  </div>
                  <div className="p-3 rounded-md border border-border bg-muted/30">
                    <p className="font-semibold text-foreground">
                      2. Kurator Katalog &amp; Topik Literasi
                    </p>
                    <p className="mt-0.5">
                      Merancang daftar bacaan tematik dan mengangkat karya
                      penulis independen baru.
                    </p>
                  </div>
                  <div className="p-3 rounded-md border border-border bg-muted/30">
                    <p className="font-semibold text-foreground">
                      3. Penggerak Komunitas &amp; Sudut Baca
                    </p>
                    <p className="mt-0.5">
                      Menghubungkan agenda bedah buku dan titik baca nyaman di
                      kota Anda.
                    </p>
                  </div>
                </div>
                <p className="text-xs pt-1">
                  Kirim portofolio atau perkenalan diri ke{" "}
                  <a
                    href="mailto:karir@anzabook.id"
                    className="text-[var(--color-accent-text)] underline font-medium"
                  >
                    karir@anzabook.id
                  </a>
                  .
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
});
