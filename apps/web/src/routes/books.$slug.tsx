import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  notFound,
  useNavigate,
} from "@tanstack/react-router";
import {
  Bookmark,
  BookOpen,
  Calendar,
  ChevronRight,
  Crown,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Share2,
  Star,
  Users,
} from "lucide-react";
import { z } from "zod";
import type {
  BookDetailDto,
  BookSummaryDto,
  EditionTier,
} from "@starter/shared/types";
import { AnzaLogoMark } from "@/components/brand";
import { AuthGateDialog } from "@/components/auth-gate-dialog";
import { SiteFooter } from "@/components/site-footer";
import { SmartBackButton } from "@/components/smart-back-button";
import { AppShell } from "@/features/dashboard/components/app-shell";
import { Button } from "@/components/ui/button";
import { BookDetailSkeleton } from "@/components/ui/page-skeletons";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";
import { sanitizeReturnTo } from "@/lib/navigation-return";
import { formatRupiah } from "@/features/membership/presentation";
import {
  BOOK_READ_COUNT_THRESHOLD,
  formatCompactMetric,
} from "@/features/books/book-metrics";
import {
  bookPagePath,
  bookPreviewPath,
  bookShareOrigin,
} from "@/features/books/book-share";
import { FlagIcon } from "@/components/ui/flag-icon";
import { BookAccessBadge } from "@/features/books/components/book-access-badge";
import { BookCover } from "@/features/books/components/book-cover";
import { BookCatalogCard } from "@/features/books/components/book-catalog-card";
import { BookShareDialog } from "@/features/books/components/book-share-dialog";
import { ClaimCodeDialog } from "@/features/books/components/claim-code-dialog";
import { SinglePurchaseCard } from "@/features/books/components/single-purchase-card";
import {
  useBookDetail,
  useBookReviews,
  useCatalogBooks,
  useCreateReview,
} from "@/features/books/hooks";
import { bookDetailQuery } from "@/features/books/queries";
import { useRemoveShelf, useUpsertShelf } from "@/features/community/hooks";
import { userShelvesQuery } from "@/features/community/queries";

const bookDetailSearchSchema = z.object({
  returnTo: z.string().optional(),
});

export const Route = createFileRoute("/books/$slug")({
  validateSearch: bookDetailSearchSchema,
  pendingMs: 0,
  pendingComponent: BookDetailSkeleton,
  loader: async ({ context, params }) => {
    try {
      const { slug, title, author, synopsis } =
        await context.queryClient.ensureQueryData(bookDetailQuery(params.slug));
      return {
        book: { slug, title, author, synopsis },
        origin: bookShareOrigin(),
      };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) throw notFound();
      throw error;
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { book, origin } = loaderData;
    const title = `${book.title} — ${book.author}`;
    const url = new URL(bookPagePath(book.slug), origin).href;
    const image = new URL(bookPreviewPath(book.slug), origin).href;
    return {
      meta: [
        { title: `${title} | AnzaBook` },
        { name: "description", content: book.synopsis },
        { property: "og:type", content: "book" },
        { property: "og:site_name", content: "AnzaBook" },
        { property: "og:title", content: title },
        { property: "og:description", content: book.synopsis },
        { property: "og:url", content: url },
        { property: "og:image", content: image },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        {
          property: "og:image:alt",
          content: `Sampul ${book.title}, ${book.author}`,
        },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: BookDetailPage,
});

function StageActionBar({
  book,
  isLoggedIn,
  onStartReading,
  onRequireAuth,
  returnTo,
}: {
  book: BookDetailDto;
  isLoggedIn: boolean;
  onStartReading: () => void;
  onRequireAuth: (title: string, description: string) => void;
  returnTo?: string | null;
}) {
  const policy = book.digitalPolicy;
  const isNakamaOnly = policy === "nakama_subscription";
  const isSinglePurchase = policy === "single_purchase";
  const isUnlocked = Boolean(
    book.hasClaimedDigital || book.hasPurchasedDigital,
  );

  if (isSinglePurchase) {
    return (
      <SinglePurchaseCard
        variant="stage"
        book={book}
        isLoggedIn={isLoggedIn}
        onStartReading={onStartReading}
        onRequireAuth={onRequireAuth}
        returnTo={returnTo}
      />
    );
  }

  if (isNakamaOnly && !isUnlocked) {
    return (
      <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
        <Button
          type="button"
          variant="outline"
          onClick={onStartReading}
          className="min-h-11 flex-1 rounded-full border-white/25 bg-black/35 px-4 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 hover:text-white gap-1.5 cursor-pointer sm:flex-none"
        >
          <BookOpen className="size-3.5" aria-hidden="true" />
          <span>Baca Sampel</span>
        </Button>

        {isLoggedIn ? (
          <Button
            asChild
            className="min-h-11 flex-1 rounded-full bg-[var(--color-accent)] px-5 sm:flex-none sm:px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2"
          >
            <Link to="/membership">
              <Crown className="size-4" aria-hidden="true" />
              <span>Buka dengan Nakama</span>
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() =>
              onRequireAuth(
                "Masuk untuk berlangganan Nakama",
                `Masuk atau buat akun AnzaBook untuk berlangganan Nakama Club dan membuka penuh "${book.title}".`,
              )
            }
            className="min-h-11 flex-1 rounded-full bg-[var(--color-accent)] px-5 sm:flex-none sm:px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2 cursor-pointer"
          >
            <Crown className="size-4" aria-hidden="true" />
            <span>Buka dengan Nakama</span>
          </Button>
        )}
      </div>
    );
  }

  return (
    <Button
      type="button"
      onClick={onStartReading}
      className="min-h-11 rounded-full bg-[var(--color-accent)] px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2 cursor-pointer"
    >
      <BookOpen className="size-4" aria-hidden="true" />
      <span>Mulai Membaca</span>
    </Button>
  );
}

function getStageTintColor(raw?: string | null): string {
  if (raw && /^#[0-9a-f]{3,8}$/i.test(raw.trim())) {
    return raw.trim();
  }
  return "#262320";
}

function BookDetailPage() {
  const { slug } = Route.useParams();
  const { returnTo } = Route.useSearch();
  const safeReturnTo = sanitizeReturnTo(returnTo);
  const navigate = useNavigate();
  const isLoggedIn = !!Route.useRouteContext().session;
  const sessionUser = Route.useRouteContext().session?.user;

  const { data: book } = useBookDetail(slug);
  const { data: reviews = [] } = useBookReviews(slug);
  const primaryCategory = book.categories?.[0] || book.genres?.[0];
  const { data: relatedBooksData } = useCatalogBooks(
    { category: primaryCategory },
    Boolean(primaryCategory),
  );
  const relatedBooks = (relatedBooksData?.data || []).filter(
    (b: { slug: string }) => b.slug !== book.slug,
  );

  const [shelfError, setShelfError] = useState<string | null>(null);
  const [selectedRating, setSelectedRating] = useState(5.0);
  const [reviewTier, setReviewTier] = useState<EditionTier | "digital">(
    "rakyat_economy",
  );
  const [reviewContent, setReviewContent] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState(false);

  const [shareTrigger, setShareTrigger] = useState<HTMLButtonElement | null>(
    null,
  );
  const [authGate, setAuthGate] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const openAuthGate = (title: string, description: string) => {
    setAuthGate({ title, description });
  };

  const upsertShelfMutation = useUpsertShelf();
  const removeShelfMutation = useRemoveShelf();
  const { data: userShelves } = useQuery({
    ...userShelvesQuery(),
    enabled: isLoggedIn,
  });
  const existingShelf = userShelves?.find((item) => item.bookId === book.id);
  const isBookSaved =
    Boolean(existingShelf?.favorite) ||
    existingShelf?.shelfStatus === "want_to_read";
  const isShelfBusy =
    upsertShelfMutation.isPending || removeShelfMutation.isPending;
  const createReviewMutation = useCreateReview(slug);

  // Capture opt-in affiliate campaign code (?ref=CODE) to sessionStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref")?.trim().toUpperCase();
      if (ref && !ref.startsWith("CAL_") && /^[A-Z0-9_-]{3,48}$/.test(ref)) {
        sessionStorage.setItem("anzabook_affiliate_ref", ref);
      }
    }
  }, []);

  const handleStartReading = () => {
    const targetReturn = isLoggedIn
      ? (safeReturnTo ?? `/books/${book.slug}`)
      : undefined;
    navigate({
      to: "/read/$slug",
      params: { slug: book.slug },
      search: targetReturn ? { returnTo: targetReturn } : {},
    });
  };

  const handleToggleSaveToLibrary = async () => {
    if (!isLoggedIn) {
      openAuthGate(
        "Masuk untuk menyimpan ke rak baca",
        `Simpan "${book.title}" ke daftar bacaan pribadimu setelah masuk ke AnzaBook.`,
      );
      return;
    }

    if (isShelfBusy) return;
    setShelfError(null);
    try {
      if (isBookSaved) {
        await removeShelfMutation.mutateAsync(book.id);
      } else {
        await upsertShelfMutation.mutateAsync({
          bookId: book.id,
          shelfStatus: "want_to_read",
          favorite: true,
        });
      }
    } catch {
      setShelfError(
        isBookSaved
          ? "Gagal menghapus buku dari rak. Coba lagi."
          : "Buku belum tersimpan. Coba lagi.",
      );
    }
  };

  // Handle Review Submission
  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      openAuthGate(
        "Masuk untuk mengirim ulasan",
        `Tulis evaluasi dan bagikan refleksimu tentang "${book.title}" setelah masuk ke akun AnzaBook.`,
      );
      return;
    }
    if (reviewContent.trim().length < 5) {
      setReviewError("Tulis minimal 5 karakter ulasan.");
      return;
    }
    setReviewError(null);

    try {
      await createReviewMutation.mutateAsync({
        bookId: book.id,
        rating: selectedRating,
        content: reviewContent.trim(),
        editionTierReviewed: reviewTier,
      });
      setReviewContent("");
      setReviewSuccess(true);
      setTimeout(() => setReviewSuccess(false), 5000);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setReviewError(
        error?.message ||
          "Gagal mengirim ulasan. Pastikan Anda sudah masuk ke akun Anda.",
      );
    }
  };

  const isPremium = book.accessTier !== "free";
  const isUnlocked = Boolean(
    book.hasClaimedDigital || book.hasPurchasedDigital,
  );
  const showClaimCode =
    book.digitalPolicy !== "free_open" || book.hasClaimedDigital;
  const hasSinglePurchasePrice =
    book.digitalPolicy === "single_purchase" &&
    typeof book.digitalPriceIdr === "number" &&
    book.digitalPriceIdr > 0;
  const stageTint = getStageTintColor(book.coverColor);
  const showAccessInfoRow =
    (book.digitalPolicy === "nakama_subscription" ||
      book.digitalPolicy === "single_purchase") &&
    !isUnlocked;

  const body = (
    <>
      {/* Full-Width Atmospheric Book Stage */}
      <section
        aria-label={`Sampul dan aksi utama ${book.title}`}
        className="relative overflow-hidden bg-[#242220] text-white"
        style={{
          backgroundImage: `radial-gradient(ellipse 52% 68% at 50% 40%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 48%, transparent 76%), radial-gradient(ellipse 72% 90% at 50% 44%, ${stageTint}cc 0%, #242220e8 60%, #1a1816 100%)`,
        }}
      >
        {isUsableAssetUrl(book.coverUrl) && (
          <img
            src={book.coverUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-40 blur-3xl"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/50"
        />

        <div className="relative z-10 w-full px-5 sm:px-8 lg:px-10 pt-[max(1rem,env(safe-area-inset-top,0px))] md:pt-4 pb-4 flex flex-col gap-3 sm:gap-5">
          {/* Top Bar Inside Stage */}
          <div className="flex items-center justify-between gap-3">
            <SmartBackButton
              returnTo={safeReturnTo}
              fallbackTo={sessionUser ? "/app" : "/"}
              label="Kembali"
              iconOnly
              className="border border-white/20 bg-black/35 text-white backdrop-blur-md hover:bg-black/55 hover:text-white focus-visible:outline-white"
            />

            {showClaimCode &&
              (isLoggedIn ? (
                <ClaimCodeDialog
                  slug={book.slug}
                  bookTitle={book.title}
                  hasClaimedDigital={book.hasClaimedDigital}
                  returnTo={safeReturnTo}
                  triggerLabel={
                    <>
                      <span className="hidden sm:inline">Klaim Kode Cetak</span>
                      <span className="sm:hidden">Klaim Kode</span>
                    </>
                  }
                  className={
                    book.hasClaimedDigital
                      ? "rounded-full border-white/20 bg-black/40 text-white backdrop-blur-md"
                      : "rounded-full border-white/25 bg-black/35 px-4 text-white backdrop-blur-md hover:bg-black/55 hover:text-white font-sans"
                  }
                />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    openAuthGate(
                      "Masuk untuk klaim kode buku fisik",
                      `Masuk ke akunmu terlebih dahulu agar kode akses digital "${book.title}" tersimpan ke pustakamu.`,
                    )
                  }
                  className="min-h-11 rounded-full border-white/25 bg-black/35 px-4 text-xs text-white backdrop-blur-md hover:bg-black/55 hover:text-white gap-1.5 cursor-pointer"
                >
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Klaim Kode Cetak</span>
                  <span className="sm:hidden">Klaim Kode</span>
                </Button>
              ))}
          </div>

          {/* Centered Floating Book Cover */}
          <div className="flex justify-center py-1 sm:py-3">
            <BookCover
              book={book}
              className="w-[164px] sm:w-[196px] lg:w-[216px] max-w-full rounded-[6px] ring-1 ring-white/15 drop-shadow-[0_24px_48px_rgba(0,0,0,0.45)]"
            />
          </div>

          {/* Unified Bottom Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                onClick={(event) => setShareTrigger(event.currentTarget)}
                variant="outline"
                size="icon"
                aria-label="Bagikan Buku"
                title="Bagikan Buku"
                className="size-11 rounded-full border-white/25 bg-black/35 text-white backdrop-blur-md hover:bg-black/55 hover:text-white cursor-pointer focus-visible:outline-white"
              >
                <Share2 className="size-[18px]" aria-hidden="true" />
              </Button>

              <Button
                type="button"
                onClick={() => void handleToggleSaveToLibrary()}
                variant="outline"
                size="icon"
                disabled={isShelfBusy}
                aria-label={
                  isBookSaved ? "Hapus dari Rak Baca" : "Simpan ke Rak Baca"
                }
                aria-pressed={isBookSaved}
                title={
                  isBookSaved ? "Hapus dari Rak Baca" : "Simpan ke Rak Baca"
                }
                className={`size-11 rounded-full border backdrop-blur-md transition-colors cursor-pointer focus-visible:outline-white ${
                  isBookSaved
                    ? "border-white/45 bg-white/15 text-white hover:bg-white/25 hover:text-white"
                    : "border-white/25 bg-black/35 text-white hover:bg-black/55 hover:text-white"
                }`}
              >
                <Bookmark
                  className={`size-[18px] transition-colors ${
                    isBookSaved ? "fill-current" : ""
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </Button>
            </div>

            <StageActionBar
              book={book}
              isLoggedIn={isLoggedIn}
              onStartReading={handleStartReading}
              onRequireAuth={openAuthGate}
              returnTo={safeReturnTo}
            />
          </div>
        </div>
      </section>

      <div className="w-full px-5 sm:px-8 lg:px-10 pt-7 sm:pt-8 pb-12 space-y-8">
        <div className="space-y-4">
          {shelfError && (
            <p role="alert" className="text-sm text-destructive font-sans">
              {shelfError}
            </p>
          )}

          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-foreground leading-[1.16]">
            {book.title}
          </h1>

          {/* Author & Publisher Details */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm text-foreground/90">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-muted-foreground">
                Penulis:
              </span>
              {book.authorUserId ? (
                <Link
                  to="/u/$username"
                  params={{
                    username: book.authorUsername || book.authorUserId,
                  }}
                  className="flex items-center gap-2 hover:underline group cursor-pointer"
                >
                  {isUsableAssetUrl(book.authorAvatar) ? (
                    <img
                      src={book.authorAvatar}
                      alt={book.author}
                      className="size-6 rounded-full object-cover border border-border"
                    />
                  ) : (
                    <div className="size-6 rounded-full bg-[var(--color-paper-3)] flex items-center justify-center text-xs font-bold text-[var(--color-ink-2)]">
                      {book.author.slice(0, 1)}
                    </div>
                  )}
                  <span className="font-semibold group-hover:text-[var(--color-accent-text)]">
                    {book.author}
                  </span>
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  {isUsableAssetUrl(book.authorAvatar) ? (
                    <img
                      src={book.authorAvatar}
                      alt={book.author}
                      className="size-6 rounded-full object-cover border border-border"
                    />
                  ) : (
                    <div className="size-6 rounded-full bg-[var(--color-paper-3)] flex items-center justify-center text-xs font-bold text-[var(--color-ink-2)]">
                      {book.author.slice(0, 1)}
                    </div>
                  )}
                  <span className="font-semibold">{book.author}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-muted-foreground">
                Penerbit:
              </span>
              {book.publisherSlug || book.publisherId ? (
                <Link
                  to="/p/$slug"
                  params={{
                    slug: (book.publisherSlug || book.publisherId)!,
                  }}
                  className="flex items-center gap-2 hover:underline group cursor-pointer"
                >
                  {isUsableAssetUrl(
                    book.publisherLogoUrl || book.editorAvatar,
                  ) ? (
                    <img
                      src={book.publisherLogoUrl || book.editorAvatar || ""}
                      alt={book.publisherName || book.editor || "AnzaBook"}
                      className="size-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <AnzaLogoMark className="size-5 text-foreground shrink-0" />
                  )}
                  <span className="font-semibold text-foreground/90 group-hover:text-[var(--color-accent-text)]">
                    {book.publisherName || book.editor || "AnzaBook"}
                  </span>
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  {isUsableAssetUrl(
                    book.publisherLogoUrl || book.editorAvatar,
                  ) ? (
                    <img
                      src={book.publisherLogoUrl || book.editorAvatar || ""}
                      alt={book.publisherName || book.editor || "AnzaBook"}
                      className="size-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <AnzaLogoMark className="size-5 text-foreground shrink-0" />
                  )}
                  <span className="font-semibold text-foreground/90">
                    {book.publisherName || book.editor || "AnzaBook"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Compact Rating, Language & Access Row */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-muted-foreground">
            <div className="flex items-center gap-1 text-amber-500">
              <Star className="size-3.5 fill-amber-500" aria-hidden="true" />
              <span className="font-bold text-foreground tabular-nums">
                {book.ratingAvg.toFixed(1)}/5
              </span>
              <span className="text-muted-foreground tabular-nums">
                ({book.ratingCount || reviews.length} ulasan)
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-foreground/80">
              <Users
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {(book.readCount ?? 0) < BOOK_READ_COUNT_THRESHOLD
                  ? "Baru terbit"
                  : formatCompactMetric(book.readCount ?? 0)}
              </span>
            </div>

            {(book.shareCount ?? 0) > 0 && (
              <div className="flex items-center gap-1.5 text-foreground/80">
                <Share2
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="tabular-nums">
                  {formatCompactMetric(book.shareCount ?? 0)}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-foreground">
              {book.availableLanguages?.includes("id") && (
                <FlagIcon lang="id" size="md" />
              )}
              {book.availableLanguages?.includes("en") && (
                <FlagIcon lang="en" size="md" />
              )}
            </div>

            {isPremium && <BookAccessBadge book={book} className="size-6" />}
          </div>

          {/* Categories Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(book.categories || book.genres).map((cat) => (
              <span
                key={cat}
                className="font-mono text-xs px-2.5 py-1 bg-[var(--color-paper-2)] border border-[var(--color-rule)] rounded-md text-foreground/80"
              >
                {cat}
              </span>
            ))}
          </div>

          {showAccessInfoRow && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[var(--color-rule)] py-3 text-xs text-[var(--color-ink-2)] max-w-3xl">
              {book.digitalPolicy === "nakama_subscription" ? (
                <>
                  <Crown
                    className="size-4 shrink-0 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <span>
                    Termasuk dalam keanggotaan <strong>Nakama Club</strong>.
                    Baca bab sampel gratis atau buka penuh dengan langganan.
                  </span>
                </>
              ) : (
                <>
                  <span>
                    Pembelian satuan digital{" "}
                    {hasSinglePurchasePrice && book.digitalPriceIdr && (
                      <strong className="font-mono tabular-nums text-foreground">
                        {formatRupiah(book.digitalPriceIdr)}
                      </strong>
                    )}
                    . Akses penuh semua chapter selamanya.
                  </span>
                </>
              )}
            </div>
          )}

          {/* Synopsis */}
          <div className="pt-2 max-w-[70ch] space-y-2">
            <h2 className="font-serif text-lg font-bold tracking-tight text-foreground">
              Tentang Buku
            </h2>
            <p className="font-serif text-base leading-[1.75] text-foreground/90">
              {book.synopsis}
            </p>
          </div>

          {/* Hairline Bibliography Ledger */}
          {(() => {
            const hasBibliography = Boolean(
              book.publishedYear || book.collectionName || book.pageCount > 0,
            );
            if (!hasBibliography) return null;
            return (
              <dl className="mt-4 max-w-3xl grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-[var(--color-rule)] py-4 text-xs">
                {book.publishedYear && (
                  <div>
                    <dt className="font-mono text-[11px] text-[var(--color-muted)]">
                      Tahun Terbit
                    </dt>
                    <dd className="font-semibold text-[var(--color-ink)] mt-0.5 tabular-nums">
                      {book.publishedYear}
                    </dd>
                  </div>
                )}
                {book.pageCount > 0 && (
                  <div>
                    <dt className="font-mono text-[11px] text-[var(--color-muted)]">
                      Tebal Halaman
                    </dt>
                    <dd className="font-semibold text-[var(--color-ink)] mt-0.5 tabular-nums">
                      {book.pageCount} halaman
                    </dd>
                  </div>
                )}
                {book.collectionName && (
                  <div>
                    <dt className="font-mono text-[11px] text-[var(--color-muted)]">
                      Seri / Koleksi
                    </dt>
                    <dd className="font-semibold text-[var(--color-ink)] mt-0.5">
                      {book.collectionName}
                    </dd>
                  </div>
                )}
              </dl>
            );
          })()}
        </div>

        {/* Interactive Table of Contents */}
        <div className="pt-2 space-y-4">
          <h2 className="font-serif text-xl font-bold tracking-tight text-foreground">
            Daftar Isi
          </h2>
          <div className="divide-y divide-[var(--color-rule)] border-y border-[var(--color-rule)]">
            {book.chapters.map((chap) => (
              <Link
                key={chap.id}
                to="/read/$slug"
                params={{ slug: book.slug }}
                search={{
                  chapter: chap.chapterNumber,
                  ...(safeReturnTo ? { returnTo: safeReturnTo } : {}),
                }}
                className="flex min-h-12 items-center justify-between gap-4 py-3 px-2 transition-colors hover:bg-[var(--color-paper-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono text-xs font-semibold text-muted-foreground group-hover:text-[var(--color-accent-text)] w-5 shrink-0 tabular-nums">
                    {chap.chapterNumber}
                  </span>
                  <span className="font-serif text-sm font-medium text-foreground/90 group-hover:text-foreground truncate">
                    {chap.title}
                  </span>
                </div>

                <div className="flex items-center gap-1 text-muted-foreground group-hover:text-foreground transition-colors shrink-0">
                  <span className="hidden sm:inline text-[11px] font-mono opacity-0 group-hover:opacity-100 transition-opacity">
                    Baca
                  </span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Section: Verified Reader Reviews */}
        <div className="pt-6 border-t border-border space-y-6">
          <div className="flex items-center justify-between pb-2">
            <div>
              <div className="flex items-center gap-2">
                <Star className="size-5 text-amber-500 fill-amber-500" />
                <h2 className="font-serif text-xl font-bold tracking-tight text-foreground">
                  Ulasan Pembaca Terverifikasi
                </h2>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Catatan murni dari pembaca edisi cetak rakyat dan naskah digital
                dwibahasa.
              </p>
            </div>

            <div className="text-right">
              <div className="font-serif text-2xl font-bold text-foreground">
                {book.ratingAvg.toFixed(1)}
                <span className="text-sm font-sans font-normal text-muted-foreground">
                  {" "}
                  / 5.0
                </span>
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {reviews.length} ulasan
              </div>
            </div>
          </div>

          {/* Review Submission Form */}
          <form
            onSubmit={handleReviewSubmit}
            className="p-4 rounded-[8px] bg-muted/20 border border-border space-y-4"
          >
            <h3 className="font-serif text-sm font-bold text-foreground">
              Tulis Evaluasi & Refleksi Bacaan
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Rating selector */}
              <div>
                <label
                  htmlFor="ratingSelector"
                  className="block text-xs font-mono text-muted-foreground mb-1"
                >
                  Rating ({selectedRating} Bintang)
                </label>
                <div className="flex items-center gap-1.5" id="ratingSelector">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setSelectedRating(star)}
                      className="p-1 text-amber-500 hover:scale-110 transition-transform focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] rounded-[4px]"
                      aria-label={`${star} Bintang`}
                    >
                      <Star
                        className={`size-5 ${
                          selectedRating >= star
                            ? "fill-amber-500 text-amber-500"
                            : "text-muted-foreground/40"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Edition tier reviewed */}
              <div>
                <label
                  htmlFor="tierReviewedSelect"
                  className="block text-xs font-mono text-muted-foreground mb-1"
                >
                  Edisi yang Anda Baca
                </label>
                <select
                  id="tierReviewedSelect"
                  value={reviewTier}
                  onChange={(e) =>
                    setReviewTier(e.target.value as EditionTier | "digital")
                  }
                  className="w-full bg-background border border-border rounded-[6px] px-3 py-2 text-xs font-sans text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
                >
                  <option value="rakyat_economy">
                    Edisi Rakyat Newsprint 48.8 gsm
                  </option>
                  <option value="standard_trade">
                    Edisi Standar Bookpaper 72 gsm
                  </option>
                  <option value="kolektor_hardcover">
                    Edisi Kolektor Hardcover 80 gsm
                  </option>
                  <option value="digital">Pustaka Digital Dwibahasa</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="reviewTextInput"
                className="block text-xs font-mono text-muted-foreground mb-1"
              >
                Catatan Reflektif
              </label>
              <Textarea
                id="reviewTextInput"
                rows={3}
                placeholder="Bagikan kesan terhadap ketajaman terjemahan, keterbacaan teks, atau relevansi gagasannya..."
                value={reviewContent}
                onChange={(e) => {
                  setReviewContent(e.target.value);
                  if (reviewError) setReviewError(null);
                }}
                className="text-xs font-sans"
              />
            </div>

            {reviewError && (
              <p className="text-xs text-destructive font-mono">
                {reviewError}
              </p>
            )}

            {reviewSuccess && (
              <p className="text-xs text-[var(--color-accent-text)] font-medium">
                Ulasan berhasil diterbitkan ke linimasa pembaca.
              </p>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={
                  createReviewMutation.isPending || !reviewContent.trim()
                }
              >
                {createReviewMutation.isPending ? (
                  <>
                    <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                    Mengirim Ulasan...
                  </>
                ) : (
                  "Kirim Ulasan"
                )}
              </Button>
            </div>
          </form>

          {/* Reviews List */}
          <div className="space-y-3">
            {reviews.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <MessageSquare className="size-8 mx-auto mb-2 opacity-50" />
                <p className="text-xs font-sans">
                  Belum ada ulasan untuk buku ini. Jadilah pembaca pertama yang
                  meninggalkan catatan!
                </p>
              </div>
            ) : (
              reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-4 rounded-[8px] bg-background border border-border/80 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="size-7 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-serif font-bold text-xs flex items-center justify-center">
                        {rev.userName.slice(0, 1)}
                      </div>
                      <div>
                        <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                          <span>{rev.userName}</span>
                          <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 bg-[var(--color-paper-3)] text-[var(--color-ink-2)] rounded-[3px]">
                            {rev.userRole}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {rev.editionTierReviewed === "rakyat_economy"
                            ? "Edisi Rakyat Newsprint"
                            : rev.editionTierReviewed === "standard_trade"
                              ? "Edisi Standar"
                              : rev.editionTierReviewed === "kolektor_hardcover"
                                ? "Edisi Kolektor"
                                : "Pustaka Digital"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: Math.round(rev.rating) }).map(
                        (_, i) => (
                          <Star key={i} className="size-3 fill-amber-500" />
                        ),
                      )}
                    </div>
                  </div>

                  <p className="font-sans text-xs text-foreground/90 leading-relaxed pl-9">
                    {rev.content}
                  </p>

                  <div className="pl-9 text-[10px] font-mono text-muted-foreground">
                    {new Date(rev.createdAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Wide Breakouts: Events & Related Books */}
      {(Boolean(book.upcomingEvents && book.upcomingEvents.length > 0) ||
        relatedBooks.length > 0) && (
        <div className="w-full px-5 sm:px-8 lg:px-10 pb-16 space-y-12">
          {/* Acara & Diskusi Komunitas Membahas Buku Ini */}
          {book.upcomingEvents && book.upcomingEvents.length > 0 && (
            <div className="pt-12 border-t border-border space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--color-accent)] font-semibold">
                      Agenda Komunitas
                    </span>
                  </div>
                  <h2 className="font-serif text-2xl font-bold tracking-tight text-foreground">
                    Diskusi & Acara Buku Ini
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Ikuti bedah buku, sesi baca bersama, atau temu penulis yang
                    diselenggarakan komunitas.
                  </p>
                </div>

                <Link
                  to="/app"
                  search={{ tab: "events" }}
                  className="text-xs font-mono text-[var(--color-accent)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Semua Agenda</span>
                  <ChevronRight className="size-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {book.upcomingEvents.map((ev) => (
                  <Link
                    key={ev.id}
                    to="/events/$slug"
                    params={{ slug: ev.slug }}
                    className="group block p-4 rounded-[10px] bg-[var(--color-paper-2)] border border-[var(--color-rule)] hover:border-[var(--color-ink)]/30 transition-colors"
                  >
                    <div className="flex gap-3">
                      {ev.coverUrl ? (
                        <img
                          src={ev.coverUrl}
                          alt={ev.title}
                          className="size-16 rounded-[8px] object-cover shrink-0 border border-border/50"
                        />
                      ) : (
                        <div className="size-16 rounded-[8px] bg-muted/60 flex items-center justify-center shrink-0 border border-border/50">
                          <Calendar className="size-6 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-mono text-[var(--color-accent)] font-medium">
                          {new Date(ev.startsAt).toLocaleDateString("id-ID", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          })}
                          {" — "}
                          {new Date(ev.startsAt).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        <h3 className="font-serif text-sm font-semibold text-foreground truncate group-hover:text-[var(--color-accent)] transition-colors">
                          {ev.title}
                        </h3>
                        <p className="text-[11px] text-muted-foreground truncate">
                          Oleh {ev.calendarName}
                        </p>
                        <div className="flex items-center gap-1 text-[10px] text-muted-foreground pt-1">
                          <MapPin className="size-3 shrink-0" />
                          <span className="truncate">
                            {ev.format === "online"
                              ? "Daring (Virtual)"
                              : ev.venueName ||
                                `${ev.district || ""}, ${ev.city || ""}`.trim() ||
                                "Lokasi Offline"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Carousel / List: Buku di Kategori yang Sama */}
          {relatedBooks.length > 0 && (
            <div className="pt-12 border-t border-border space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-2xl font-bold tracking-tight text-foreground">
                    Buku di Kategori yang Sama
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Rekomendasi bacaan seputar topik {primaryCategory}.
                  </p>
                </div>

                <Link
                  to="/"
                  className="text-xs font-mono text-[var(--color-accent)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Lihat Semua</span>
                  <ChevronRight className="size-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                {relatedBooks.slice(0, 4).map((relBook: BookSummaryDto) => (
                  <BookCatalogCard key={relBook.id} book={relBook} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {shareTrigger && (
        <BookShareDialog
          bookId={book.id}
          slug={book.slug}
          title={book.title}
          author={book.author}
          synopsis={book.synopsis}
          coverUrl={book.coverUrl}
          coverColor={book.coverColor}
          genre={book.genres?.[0] || book.categories?.[0] || null}
          pageCount={book.pageCount}
          isSignedIn={Boolean(sessionUser)}
          onRequireSignIn={() => {
            setShareTrigger(null);
            setAuthGate({
              title: "Masuk untuk membagikan ke Cerita",
              description:
                "Masuk ke akun AnzaBook agar kartu buku ini dapat dilampirkan ke Cerita barumu.",
            });
          }}
          url={
            typeof window !== "undefined"
              ? new URL(bookPagePath(book.slug), window.location.origin).href
              : bookPagePath(book.slug)
          }
          trigger={shareTrigger}
          onClose={() => setShareTrigger(null)}
        />
      )}

      <AuthGateDialog
        isOpen={Boolean(authGate)}
        onClose={() => setAuthGate(null)}
        title={authGate?.title}
        description={authGate?.description}
        returnTo={`/books/${book.slug}`}
      />
    </>
  );

  if (sessionUser) {
    return (
      <AppShell
        user={sessionUser}
        activeTab="explore"
        title="Detail Buku"
        fluid
        hideMobileChrome
      >
        <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-4 md:-mt-6">{body}</div>
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground pb-24">
      <main id="main-content">{body}</main>
      <SiteFooter />
    </div>
  );
}
