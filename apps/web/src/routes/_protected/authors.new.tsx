import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Camera, CheckCircle } from "lucide-react";
import { InstagramIcon, XTwitterIcon } from "@/components/profile/social-icons";
import { SmartBackButton } from "@/components/smart-back-button";
import { AppShell } from "@/features/dashboard/components/app-shell";
import { useCatalogBooks } from "@/features/books/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useApplyAuthor,
  useMySocialProfile,
  useUploadMediaImage,
} from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";

export const Route = createFileRoute("/_protected/authors/new")({
  head: () => ({
    meta: [{ title: "Daftar Jadi Penulis Resmi | AnzaBook" }],
  }),
  component: NewAuthorPage,
});

const AUTHOR_TOPICS = [
  "Sastra & Fiksi",
  "Esai Kritis & Reflektif",
  "Filsafat & Pemikiran",
  "Puisi & Sajak",
  "Sejarah & Arsip",
  "Sains Populer",
  "Sosial Politik",
  "Kajian Budaya",
];

function NewAuthorPage() {
  const sessionUser = Route.useRouteContext().session.user;
  const { data: myProfile } = useMySocialProfile();
  const catalogQuery = useCatalogBooks({ limit: 50 });
  const applyAuthorMutation = useApplyAuthor();
  const uploadImageMutation = useUploadMediaImage();
  const hydratedProfileRef = useRef(false);

  // Form State
  const [name, setName] = useState(myProfile?.name || sessionUser.name || "");
  const [bio, setBio] = useState(myProfile?.bio || "");
  const [avatarImage, setAvatarImage] = useState(myProfile?.image || "");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [claimedBookId, setClaimedBookId] = useState("");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([
    "Sastra & Fiksi",
    "Esai Kritis & Reflektif",
  ]);

  // Social & Contact
  const [city, setCity] = useState(myProfile?.locationCity || "");
  const [twitter, setTwitter] = useState(myProfile?.socialLinks?.twitter || "");
  const [instagram, setInstagram] = useState(
    myProfile?.socialLinks?.instagram || "",
  );

  // UI state
  const [isDragOver, setIsDragOver] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!myProfile || hydratedProfileRef.current) return;
    hydratedProfileRef.current = true;
    setName((prev) => prev || myProfile.name || "");
    setBio((prev) => prev || myProfile.bio || "");
    setAvatarImage((prev) => prev || myProfile.image || "");
    setCity((prev) => prev || myProfile.locationCity || "");
    setTwitter((prev) => prev || myProfile.socialLinks?.twitter || "");
    setInstagram((prev) => prev || myProfile.socialLinks?.instagram || "");
  }, [myProfile]);

  useEffect(() => {
    const isDirty = Boolean(
      !isSubmitted && (bio.trim() || portfolioUrl.trim() || claimedBookId),
    );
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [bio, portfolioUrl, claimedBookId, isSubmitted]);

  const handleToggleTopic = (topic: string) => {
    if (selectedTopics.includes(topic)) {
      setSelectedTopics(selectedTopics.filter((t) => t !== topic));
    } else {
      setSelectedTopics([...selectedTopics, topic]);
    }
  };

  // Upload avatar via media upload endpoint instead of storing base64 payloads
  const processImageFile = async (file: File) => {
    if (!file.type.startsWith("image/") || file.type === "image/gif") {
      setFormError("Berkas harus berupa gambar JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Ukuran gambar melebihi batas 5MB.");
      return;
    }
    setFormError(null);
    try {
      const uploaded = await uploadImageMutation.mutateAsync(file);
      setAvatarImage(uploaded.url);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Gagal mengunggah foto profil ke server media.",
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processImageFile(file);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processImageFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedPenName = name.trim();
    const trimmedBio = bio.trim();

    if (trimmedPenName.length < 2) {
      setFormError("Nama penulis minimal 2 karakter.");
      return;
    }
    if (trimmedBio.length < 10) {
      setFormError("Bio kepenulisan minimal 10 karakter.");
      return;
    }

    try {
      const cleanedSocialLinks =
        twitter.trim() || instagram.trim()
          ? {
              ...(twitter.trim() ? { twitter: twitter.trim() } : {}),
              ...(instagram.trim() ? { instagram: instagram.trim() } : {}),
            }
          : undefined;

      await applyAuthorMutation.mutateAsync({
        displayName: trimmedPenName,
        penName: trimmedPenName,
        bio: `${trimmedBio}${selectedTopics.length > 0 ? `\n\nTopik Utama: ${selectedTopics.join(", ")}` : ""}`,
        portfolioUrl: portfolioUrl.trim() || undefined,
        claimedBookId: claimedBookId || undefined,
        avatarImage: avatarImage.trim() || undefined,
        locationCity: city.trim() || undefined,
        socialLinks: cleanedSocialLinks,
      });
      setIsSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else if (err instanceof Error) {
        setFormError(err.message);
      } else {
        setFormError("Gagal mengajukan permohonan penulis. Silakan coba lagi.");
      }
    }
  };

  if (isSubmitted) {
    return (
      <AppShell
        user={sessionUser}
        activeTab="profile"
        title="Pendaftaran Penulis"
      >
        <div className="max-w-2xl mx-auto py-14 text-center space-y-6">
          <div className="size-16 rounded-full bg-muted border border-border text-foreground flex items-center justify-center mx-auto">
            <CheckCircle className="size-8" />
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-3xl font-bold">
              Permohonan Penulis Resmi Diterima
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-md mx-auto">
              Terima kasih, <strong>{name}</strong>. Tim kurasi redaksi AnzaBook
              sedang meninjau rekam jejak kepenulisan Anda. Status verifikasi
              akan diperbarui langsung di profil Anda.
            </p>
          </div>

          <div className="pt-4 flex items-center justify-center gap-3">
            <Link
              to="/app"
              search={{ tab: "profile" }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-foreground text-background text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <span>Buka Profil Saya</span>
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      user={sessionUser}
      activeTab="profile"
      title="Pendaftaran Penulis"
    >
      <SmartBackButton fallbackTo="/partner-program" className="-ml-2" />

      {/* Main 2-Column Editorial Form Layout */}
      <div className="max-w-4xl w-full mx-auto py-4 space-y-12">
        <div className="space-y-2 border-b border-border pb-6">
          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
            Formulir Pendaftaran Penulis Resmi
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Bergabunglah dengan ekosistem penulis independen dan berdaulat
            AnzaBook. Terbitkan esai reflektif atau naskah buku multi-bab,
            pertahankan hak cipta 100%, dan peroleh royalti menit baca dari
            Nakama Royalty Pool.
          </p>
        </div>

        {formError && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs space-y-1">
            <p className="font-bold">Gagal Mengirim Formulir</p>
            <p>{formError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-12">
          {/* ================= SECTION 1: GENERAL ================= */}
          <section className="space-y-8">
            <h2 className="font-serif text-xl font-bold text-foreground">
              1. Identitas Kepenulisan
            </h2>

            {/* Nama Penulis */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label
                  htmlFor="author-name"
                  className="text-sm font-semibold text-foreground"
                >
                  Nama Penulis<span className="text-red-500">*</span>
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Nama ini tampil di profil, sampul buku, dan katalog. Pakai
                  nama pena kalau Anda menulis dengan nama pena.
                </p>
              </div>

              <div className="flex-1 max-w-xl space-y-1">
                <Input
                  id="author-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Raden Kartono, Puan Lestari"
                  className="text-sm rounded-lg"
                  required
                />
              </div>
            </div>

            {/* Bio Kepenulisan */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label
                  htmlFor="author-bio"
                  className="text-sm font-semibold text-foreground"
                >
                  Bio &amp; Rekam Jejak<span className="text-red-500">*</span>
                </Label>
              </div>

              <div className="flex-1 max-w-xl space-y-2">
                <Textarea
                  id="author-bio"
                  rows={4}
                  value={bio}
                  onChange={(e) => setBio(e.target.value.slice(0, 500))}
                  placeholder="Ceritakan latar belakang kepenulisan Anda, tema pemikiran yang digeluti, atau publikasi karya sebelumnya..."
                  className="text-sm rounded-lg leading-relaxed resize-none"
                  required
                />
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Maksimal 500 karakter.</span>
                  <span className="font-mono">{bio.length}/500</span>
                </div>
              </div>
            </div>

            {/* Foto Avatar Penulis (Drag & Drop + Local Device) */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label className="text-sm font-semibold text-foreground">
                  Foto Profil Penulis
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Tampil pada halaman direktori penulis dan pembaca naskah.
                </p>
              </div>

              <div className="flex-1 max-w-xl flex flex-col sm:flex-row items-start gap-6">
                <div className="space-y-1.5 flex-1">
                  <h4 className="font-semibold text-xs text-foreground">
                    Unggah Foto
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Tarik dan letakkan berkas gambar atau klik kotak di samping
                    untuk memilih dari perangkat lokal.
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Format: JPG, PNG, WebP • Maks. 5MB
                  </p>
                </div>

                {/* Dropzone Box */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDrop}
                  disabled={uploadImageMutation.isPending}
                  className={`size-28 sm:size-32 rounded-xl border border-dashed flex flex-col items-center justify-center shrink-0 overflow-hidden relative group cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    isDragOver
                      ? "border-foreground bg-muted/60"
                      : "border-border bg-muted/20 hover:border-foreground/60"
                  }`}
                  aria-label="Pilih atau seret foto profil penulis"
                >
                  {avatarImage ? (
                    <>
                      <img
                        src={avatarImage}
                        alt="Pratinjau foto penulis"
                        className="size-full object-cover"
                      />
                      <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[11px] transition-opacity">
                        <Camera className="size-5 mb-0.5" aria-hidden="true" />
                        <span>
                          {uploadImageMutation.isPending
                            ? "Mengunggah..."
                            : "Ganti"}
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="flex flex-col items-center justify-center p-2 text-center text-muted-foreground pointer-events-none">
                      <Camera
                        className="size-6 text-muted-foreground/60 mb-1"
                        aria-hidden="true"
                      />
                      <span className="text-[10px]">
                        {uploadImageMutation.isPending
                          ? "Mengunggah..."
                          : "Pilih foto"}
                      </span>
                    </span>
                  )}
                </button>

                <input
                  id="author-avatar-upload"
                  name="authorAvatarFile"
                  aria-label="Unggah foto profil penulis"
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
            </div>
          </section>

          {/* ================= SECTION 2: TOPIK & KARYA ================= */}
          <section className="space-y-8 border-t border-border pt-8">
            <h2 className="font-serif text-xl font-bold text-foreground">
              2. Topik &amp; Karya Penulis
            </h2>

            {/* Topik Utama */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label className="text-sm font-semibold text-foreground">
                  Fokus Topik Bacaan
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Pilih kategori tulisan utama Anda.
                </p>
              </div>

              <div className="flex-1 max-w-xl space-y-3">
                <div className="flex flex-wrap gap-2">
                  {AUTHOR_TOPICS.map((topic) => {
                    const isSelected = selectedTopics.includes(topic);
                    return (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => handleToggleTopic(topic)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors border cursor-pointer ${
                          isSelected
                            ? "bg-foreground text-background border-foreground font-semibold"
                            : "bg-muted/30 hover:bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {isSelected ? "✓ " : "+ "}
                        {topic}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Klaim Buku di Katalog (Opsional) */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label
                  htmlFor="author-claimed-book"
                  className="text-sm font-semibold text-foreground"
                >
                  Klaim Karya di Katalog
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Opsional jika buku Anda sudah terbit di katalog AnzaBook dan
                  ingin ditautkan ke profil penulis Anda.
                </p>
              </div>

              <div className="flex-1 max-w-xl space-y-1">
                <select
                  id="author-claimed-book"
                  value={claimedBookId}
                  onChange={(e) => setClaimedBookId(e.target.value)}
                  className="min-h-10 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="">Tidak ada buku yang diklaim</option>
                  {(catalogQuery.data?.data ?? []).map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title} ({book.author})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Portofolio URL */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label
                  htmlFor="author-portfolio"
                  className="text-sm font-semibold text-foreground"
                >
                  URL Portofolio / Blog
                </Label>
              </div>

              <div className="flex-1 max-w-xl space-y-1">
                <Input
                  id="author-portfolio"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://tulisan-anda.id atau tautan naskah sampel"
                  className="text-xs font-mono rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* ================= SECTION 3: KONTAK & MEDIA SOSIAL ================= */}
          <section className="space-y-8 border-t border-border pt-8">
            <h2 className="font-serif text-xl font-bold text-foreground">
              3. Kontak &amp; Jejaring
            </h2>

            {/* Kota Domisili */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label
                  htmlFor="author-city"
                  className="text-sm font-semibold text-foreground"
                >
                  Kota Domisili
                </Label>
              </div>

              <div className="flex-1 max-w-xl space-y-1">
                <Input
                  id="author-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Contoh: Yogyakarta, Bandung, Jakarta"
                  className="text-xs rounded-lg"
                />
              </div>
            </div>

            {/* Media Sosial */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8 pt-2">
              <div className="w-full sm:w-56 shrink-0 space-y-1">
                <Label className="text-sm font-semibold text-foreground">
                  Tautan Sosial
                </Label>
              </div>

              <div className="flex-1 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label
                    htmlFor="author-x"
                    className="text-xs font-mono text-muted-foreground flex items-center gap-1"
                  >
                    <XTwitterIcon className="size-3.5" />
                    <span>X / Twitter</span>
                  </Label>
                  <Input
                    id="author-x"
                    value={twitter}
                    onChange={(e) => setTwitter(e.target.value)}
                    placeholder="@username"
                    className="text-xs font-mono rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <Label
                    htmlFor="author-ig"
                    className="text-xs font-mono text-muted-foreground flex items-center gap-1"
                  >
                    <InstagramIcon className="size-3.5" />
                    <span>Instagram</span>
                  </Label>
                  <Input
                    id="author-ig"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    placeholder="@username"
                    className="text-xs font-mono rounded-lg"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Submit Actions */}
          <div className="pt-8 border-t border-border flex items-center justify-between">
            <Link
              to="/partner-program"
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Batal
            </Link>

            <Button
              type="submit"
              disabled={applyAuthorMutation.isPending}
              className="bg-foreground text-background hover:opacity-90 min-h-11 px-8 text-xs font-semibold rounded-xl cursor-pointer"
            >
              {applyAuthorMutation.isPending
                ? "Mengirim Permohonan..."
                : "Kirim Permohonan Penulis Resmi"}
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
