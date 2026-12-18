import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Archive,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Headphones,
  Link2,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminCatalogBookDetailDto,
  AdminCatalogBookRowDto,
  BookDistributionModel,
} from "@starter/shared/types";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { BookCover } from "@/features/books/components/book-cover";
import { uploadBookOgCard } from "@/features/books/book-og-renderer";
import { ApiError } from "@/lib/api/client";
import {
  formatAudioDuration,
  formatBookPolicyLabel,
  formatSecurityLevelLabel,
  usePrefersReducedMotion,
} from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatBpsPercent,
  formatDateTimeId,
  formatIdr,
} from "../admin-finance-formatters";
import { formatAuditActionLabel } from "../admin-user-formatters";
import {
  useAdminCatalogBookDetail,
  useAdminCatalogBooks,
  useAdminCatalogSummary,
  useUpdateAdminCatalogBook,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminCatalogSearchState = {
  q?: string;
  policy?: "all" | "free_open" | "nakama_subscription" | "single_purchase";
  status?: "all" | "active" | "archived" | "bulletin" | "orphan";
  publisherId?: string;
  isWeeklyBulletin?: "all" | "true" | "false";
  orphan?: "all" | "no_publisher" | "no_author" | "any";
  sortBy?:
    "default" | "createdAt" | "publishedYear" | "readCount" | "ratingAvg";
  sortDir?: "asc" | "desc";
  offset?: number;
  bookId?: string;
};

type AdminCatalogViewProps = {
  currentUserRole: string | null | undefined;
  search: AdminCatalogSearchState;
  onSearchChange: (patch: Partial<AdminCatalogSearchState>) => void;
};

type CatalogStatusTab = "all" | "active" | "bulletin" | "archived" | "orphan";

const STATUS_TABS: ReadonlyArray<{ value: CatalogStatusTab; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "active", label: "Tayang" },
  { value: "bulletin", label: "Buletin Mingguan" },
  { value: "archived", label: "Terarsip" },
  { value: "orphan", label: "Buku Yatim" },
];

const catalogChartConfig = {
  activeCount: {
    label: "Tayang",
    color: "var(--color-accent)",
  },
  archivedCount: {
    label: "Terarsip",
    color: "var(--color-muted)",
  },
} satisfies ChartConfig;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

type InspectorBodyProps = {
  detail: AdminCatalogBookDetailDto;
  canManage: boolean;
  canTakedown: boolean;
  isSaving: boolean;
  onSave: (
    bookId: string,
    payload: Parameters<
      ReturnType<typeof useUpdateAdminCatalogBook>["mutateAsync"]
    >[0]["input"],
  ) => Promise<void>;
  onOpenArchiveDialog: (
    book: { id: string; title: string; isArchived: boolean },
    nextArchived: boolean,
  ) => void;
  onClose: () => void;
};

function CatalogBookInspectorBody({
  detail,
  canManage,
  canTakedown,
  isSaving,
  onSave,
  onOpenArchiveDialog,
  onClose,
}: InspectorBodyProps) {
  const [inspectorTab, setInspectorTab] = useState<"metadata" | "chapters">(
    "metadata",
  );
  const [title, setTitle] = useState(detail.title);
  const [slug, setSlug] = useState(detail.slug);
  const [author, setAuthor] = useState(detail.author);
  const [publishedYear, setPublishedYear] = useState(
    String(detail.publishedYear),
  );
  const [synopsis, setSynopsis] = useState(detail.synopsis);
  const [collectionName, setCollectionName] = useState(
    detail.collectionName ?? "",
  );
  const [categoriesText, setCategoriesText] = useState(
    detail.categories.join(", "),
  );
  const [genresText, setGenresText] = useState(detail.genres.join(", "));
  const [langId, setLangId] = useState(
    detail.availableLanguages.includes("id"),
  );
  const [langEn, setLangEn] = useState(
    detail.availableLanguages.includes("en"),
  );
  const [policy, setPolicy] = useState<BookDistributionModel>(
    detail.digitalPolicy,
  );
  const [priceIdr, setPriceIdr] = useState(
    detail.digitalPriceIdr !== null ? String(detail.digitalPriceIdr) : "",
  );
  const [coSplitPct, setCoSplitPct] = useState(
    detail.authorRoyaltyShareBps !== null
      ? String(detail.authorRoyaltyShareBps / 100)
      : "",
  );
  const [securityLevel, setSecurityLevel] = useState(
    detail.securityLevel as "standard_blur" | "strict_blur" | "watermark_only",
  );
  const [publisherId, setPublisherId] = useState(detail.publisherId ?? "");
  const [authorUserId, setAuthorUserId] = useState(detail.authorUserId ?? "");
  const [isWeeklyBulletin, setIsWeeklyBulletin] = useState(
    detail.isWeeklyBulletin,
  );
  const [bulletinExcerpt, setBulletinExcerpt] = useState(
    detail.bulletinExcerpt ?? "",
  );
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError(null);

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setFormError("Alasan perubahan wajib diisi minimal 5 karakter.");
      return;
    }

    const parsedPrice = priceIdr.trim()
      ? Number.parseInt(priceIdr.trim(), 10)
      : null;
    if (
      policy === "single_purchase" &&
      (parsedPrice === null ||
        !Number.isFinite(parsedPrice) ||
        parsedPrice <= 0)
    ) {
      setFormError(
        "Buku dengan skema Beli Putus wajib memiliki harga di atas Rp0.",
      );
      return;
    }

    const parsedYear = Number.parseInt(publishedYear.trim(), 10);
    if (
      !Number.isFinite(parsedYear) ||
      parsedYear < 1900 ||
      parsedYear > 2100
    ) {
      setFormError("Tahun terbit harus antara 1900 sampai 2100.");
      return;
    }

    const availableLanguages: Array<"id" | "en"> = [];
    if (langId) availableLanguages.push("id");
    if (langEn) availableLanguages.push("en");
    if (availableLanguages.length === 0) {
      setFormError(
        "Pilih minimal satu bahasa tersedia (Indonesia atau Inggris).",
      );
      return;
    }

    const categories = categoriesText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const genres = genresText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      await onSave(detail.id, {
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        author: author.trim(),
        publishedYear: parsedYear,
        synopsis: synopsis.trim(),
        collectionName: collectionName.trim() || null,
        categories,
        genres,
        availableLanguages,
        digitalPolicy: policy,
        digitalPriceIdr: policy === "single_purchase" ? parsedPrice : null,
        authorRoyaltyShareBps: coSplitPct.trim()
          ? Math.round(Number.parseFloat(coSplitPct.trim()) * 100)
          : null,
        securityLevel,
        publisherId: publisherId || null,
        authorUserId: authorUserId.trim() || null,
        isWeeklyBulletin: detail.isArchived ? false : isWeeklyBulletin,
        bulletinExcerpt: bulletinExcerpt.trim() || null,
        reason: trimmedReason,
      });
    } catch (err) {
      setFormError(getErrorMessage(err, "Gagal menyimpan perubahan buku."));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <BookCover
            book={{
              title: detail.title,
              author: detail.author,
              coverUrl: detail.coverUrl,
              coverColor: detail.coverColor,
              publishedYear: detail.publishedYear,
              genres: detail.genres,
              pageCount: detail.pageCount,
            }}
            className="w-16 shrink-0"
            decorative
          />
          <div className="min-w-0">
            <h3
              id="catalog-inspector-title"
              className="font-serif text-lg font-bold text-foreground leading-snug"
            >
              {detail.title}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground truncate">
              {detail.author} · /books/{detail.slug}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(detail.isArchived ? "danger" : "success")}`}
              >
                {detail.isArchived ? "Terarsip" : "Tayang"}
              </span>
              {detail.isWeeklyBulletin && !detail.isArchived && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass("warning")}`}
                >
                  <Newspaper className="size-3" aria-hidden="true" />
                  Buletin Mingguan
                </span>
              )}
              {detail.isbn && (
                <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  ISBN {detail.isbn}
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup inspektor buku"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Bagian inspektor buku"
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--color-rule)] px-5"
      >
        {(
          [
            { id: "metadata", label: "Metadata & Kebijakan" },
            {
              id: "chapters",
              label: `Daftar Bab & Audio (${detail.chaptersCount})`,
            },
          ] as const
        ).map((tab) => {
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setInspectorTab(tab.id)}
              className={`min-h-11 shrink-0 whitespace-nowrap border-b-[3px] px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                active
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {inspectorTab === "metadata" ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!canManage && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs text-muted-foreground">
                Mode baca saja. Peran Anda tidak memiliki izin menyunting
                metadata atau kebijakan distribusi buku.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/books/$slug"
                  params={{ slug: detail.slug }}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-foreground underline-offset-4 hover:underline"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Halaman Publik Buku
                </Link>
                {detail.authorUserId && (
                  <Link
                    to="/admin/users/$userId"
                    params={{ userId: detail.authorUserId }}
                    className="inline-flex min-h-9 items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    Akun Penulis:{" "}
                    {detail.authorAccountName ||
                      detail.authorUsername ||
                      detail.authorUserId}
                  </Link>
                )}
              </div>

              {(canManage || (canTakedown && !detail.isArchived)) && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenArchiveDialog(
                      {
                        id: detail.id,
                        title: detail.title,
                        isArchived: detail.isArchived,
                      },
                      !detail.isArchived,
                    )
                  }
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    detail.isArchived
                      ? adminBadgeToneClass("success")
                      : adminBadgeToneClass("danger")
                  }`}
                >
                  {detail.isArchived ? (
                    <>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Tayangkan Kembali
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="size-3.5" aria-hidden="true" />
                      Arsipkan / Takedown
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="inspector-title"
                  className="block text-xs font-semibold mb-1"
                >
                  Judul Buku
                </label>
                <input
                  id="inspector-title"
                  type="text"
                  disabled={!canManage}
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label
                  htmlFor="inspector-slug"
                  className="block text-xs font-semibold mb-1"
                >
                  Alamat Tautan (Slug)
                </label>
                <input
                  id="inspector-slug"
                  type="text"
                  disabled={!canManage}
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 font-mono text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label
                  htmlFor="inspector-author"
                  className="block text-xs font-semibold mb-1"
                >
                  Nama Penulis Tampil
                </label>
                <input
                  id="inspector-author"
                  type="text"
                  disabled={!canManage}
                  required
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label
                  htmlFor="inspector-year"
                  className="block text-xs font-semibold mb-1"
                >
                  Tahun Terbit
                </label>
                <input
                  id="inspector-year"
                  type="number"
                  min={1900}
                  max={2100}
                  disabled={!canManage}
                  required
                  value={publishedYear}
                  onChange={(e) => setPublishedYear(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 font-mono text-xs tabular-nums disabled:opacity-65"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="inspector-synopsis"
                className="block text-xs font-semibold mb-1"
              >
                Sinopsis
              </label>
              <textarea
                id="inspector-synopsis"
                rows={3}
                disabled={!canManage}
                required
                minLength={10}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs leading-relaxed disabled:opacity-65"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="inspector-collection"
                  className="block text-xs font-semibold mb-1"
                >
                  Koleksi
                </label>
                <input
                  id="inspector-collection"
                  type="text"
                  disabled={!canManage}
                  value={collectionName}
                  onChange={(e) => setCollectionName(e.target.value)}
                  placeholder="Opsional"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label
                  htmlFor="inspector-categories"
                  className="block text-xs font-semibold mb-1"
                >
                  Kategori (pisahkan koma)
                </label>
                <input
                  id="inspector-categories"
                  type="text"
                  disabled={!canManage}
                  value={categoriesText}
                  onChange={(e) => setCategoriesText(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label
                  htmlFor="inspector-genres"
                  className="block text-xs font-semibold mb-1"
                >
                  Genre (pisahkan koma)
                </label>
                <input
                  id="inspector-genres"
                  type="text"
                  disabled={!canManage}
                  value={genresText}
                  onChange={(e) => setGenresText(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs disabled:opacity-65"
                />
              </div>
            </div>

            <fieldset className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3">
              <legend className="px-1 text-xs font-semibold text-foreground">
                Kebijakan Distribusi, Royalti & Keamanan DRM
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inspector-policy"
                    className="block text-xs font-semibold mb-1"
                  >
                    Skema Distribusi
                  </label>
                  <select
                    id="inspector-policy"
                    disabled={!canManage}
                    value={policy}
                    onChange={(e) => {
                      const next = e.target.value as BookDistributionModel;
                      setPolicy(next);
                      if (next !== "single_purchase") setPriceIdr("");
                    }}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs disabled:opacity-65"
                  >
                    <option value="free_open">Gratis Terbuka</option>
                    <option value="nakama_subscription">
                      Langganan Nakama
                    </option>
                    <option value="single_purchase">Beli Putus Satuan</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="inspector-price"
                    className="block text-xs font-semibold mb-1"
                  >
                    Harga Beli Putus (IDR)
                  </label>
                  <input
                    id="inspector-price"
                    type="number"
                    min={policy === "single_purchase" ? 1000 : 0}
                    disabled={!canManage || policy !== "single_purchase"}
                    required={policy === "single_purchase"}
                    value={priceIdr}
                    onChange={(e) => setPriceIdr(e.target.value)}
                    placeholder={
                      policy === "single_purchase"
                        ? "Contoh: 75000"
                        : "Hanya aktif untuk Beli Putus"
                    }
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs tabular-nums disabled:opacity-55"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inspector-cosplit"
                    className="block text-xs font-semibold mb-1"
                  >
                    Porsi Bagi Hasil Penulis (%, opsional)
                  </label>
                  <input
                    id="inspector-cosplit"
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    disabled={!canManage}
                    value={coSplitPct}
                    onChange={(e) => setCoSplitPct(e.target.value)}
                    placeholder="Kosongkan untuk default dompet penerbit"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs tabular-nums disabled:opacity-65"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inspector-security"
                    className="block text-xs font-semibold mb-1"
                  >
                    Tingkat Proteksi DRM
                  </label>
                  <select
                    id="inspector-security"
                    disabled={!canManage}
                    value={securityLevel}
                    onChange={(e) =>
                      setSecurityLevel(
                        e.target.value as
                          "standard_blur" | "strict_blur" | "watermark_only",
                      )
                    }
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs disabled:opacity-65"
                  >
                    <option value="standard_blur">
                      {formatSecurityLevelLabel("standard_blur")}
                    </option>
                    <option value="strict_blur">
                      {formatSecurityLevelLabel("strict_blur")}
                    </option>
                    <option value="watermark_only">
                      {formatSecurityLevelLabel("watermark_only")}
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <span className="font-semibold text-foreground">
                  Bahasa Tersedia:
                </span>
                <label className="inline-flex min-h-9 items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={langId}
                    onChange={(e) => setLangId(e.target.checked)}
                  />
                  <span>Indonesia (ID)</span>
                </label>
                <label className="inline-flex min-h-9 items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={langEn}
                    onChange={(e) => setLangEn(e.target.checked)}
                  />
                  <span>Inggris (EN)</span>
                </label>
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3">
              <legend className="px-1 text-xs font-semibold text-foreground">
                Penautan Kepemilikan (Penerbit & Penulis Resmi)
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inspector-publisher"
                    className="block text-xs font-semibold mb-1"
                  >
                    Penerbit Pemilik
                  </label>
                  <select
                    id="inspector-publisher"
                    disabled={!canManage}
                    value={publisherId}
                    onChange={(e) => setPublisherId(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs disabled:opacity-65"
                  >
                    <option value="">
                      Tanpa Penerbit (Penulis Independen)
                    </option>
                    {detail.publisherOptions.map((pub) => (
                      <option key={pub.id} value={pub.id}>
                        {pub.name} (/p/{pub.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="inspector-author-user"
                    className="block text-xs font-semibold mb-1"
                  >
                    ID Akun Penulis Resmi (opsional)
                  </label>
                  <input
                    id="inspector-author-user"
                    type="text"
                    disabled={!canManage}
                    value={authorUserId}
                    onChange={(e) => setAuthorUserId(e.target.value)}
                    placeholder="Kosongkan untuk melepas tautan akun"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs disabled:opacity-65"
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3">
              <legend className="px-1 text-xs font-semibold text-foreground">
                Kurasi Buletin Mingguan (Halaman Utama)
              </legend>
              <label className="inline-flex min-h-11 items-center gap-2.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManage || detail.isArchived}
                  checked={!detail.isArchived && isWeeklyBulletin}
                  onChange={(e) => setIsWeeklyBulletin(e.target.checked)}
                />
                <span>
                  Tampilkan sebagai Sorotan Buletin Mingguan di Halaman Utama
                </span>
              </label>
              {detail.isArchived && (
                <p className="text-[11px] text-muted-foreground">
                  Buku terarsip tidak dapat ditampilkan di Buletin Mingguan.
                  Pulihkan status tayang terlebih dahulu bila ingin disorot.
                </p>
              )}
              {!detail.isArchived && isWeeklyBulletin && (
                <>
                  <div>
                    <label
                      htmlFor="inspector-excerpt"
                      className="block text-xs font-semibold mb-1"
                    >
                      Ringkasan Pengantar Buletin Mingguan
                    </label>
                    <textarea
                      id="inspector-excerpt"
                      rows={3}
                      disabled={!canManage}
                      maxLength={500}
                      value={bulletinExcerpt}
                      onChange={(e) => setBulletinExcerpt(e.target.value)}
                      placeholder="Tulis pengantar editorial singkat yang tampil di halaman utama..."
                      className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs disabled:opacity-65"
                    />
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/50 p-3">
                    <BookCover
                      book={{
                        title: title || detail.title,
                        author: author || detail.author,
                        coverUrl: detail.coverUrl,
                        coverColor: detail.coverColor,
                        publishedYear:
                          Number.parseInt(publishedYear, 10) ||
                          detail.publishedYear,
                        genres: genresText
                          .split(",")
                          .map((g) => g.trim())
                          .filter(Boolean),
                      }}
                      className="w-14 shrink-0"
                      decorative
                    />
                    <div className="min-w-0 space-y-1.5">
                      <p className="text-[11px] font-semibold text-foreground">
                        Pratinjau Kutipan di Halaman Utama
                      </p>
                      <p className="font-serif text-sm font-bold text-foreground">
                        {title || detail.title}
                      </p>
                      <blockquote className="font-serif text-xs italic text-foreground/85 leading-relaxed">
                        &ldquo;
                        {bulletinExcerpt.trim() ||
                          synopsis.trim() ||
                          detail.synopsis}
                        &rdquo;
                      </blockquote>
                    </div>
                  </div>
                </>
              )}
            </fieldset>

            {canManage && (
              <>
                <div>
                  <label
                    htmlFor="inspector-reason"
                    className="block text-xs font-semibold mb-1"
                  >
                    Alasan Perubahan Audit (wajib, minimal 5 karakter)
                  </label>
                  <textarea
                    id="inspector-reason"
                    rows={2}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Catat konteks kurasi, koreksi harga, atau penautan penerbit..."
                    className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
                  />
                </div>

                {formError && (
                  <p
                    role="alert"
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
                  >
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
                  </button>
                </div>
              </>
            )}
          </form>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
                <p className="text-[11px] text-muted-foreground">Total Bab</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {detail.chaptersCount.toLocaleString("id-ID")}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
                <p className="text-[11px] text-muted-foreground">Bab Audio</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {detail.audioChaptersCount.toLocaleString("id-ID")}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
                <p className="text-[11px] text-muted-foreground">Halaman</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {detail.pageCount.toLocaleString("id-ID")}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
                <p className="text-[11px] text-muted-foreground">Durasi Baca</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {detail.readingMinutes} mnt
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] overflow-hidden">
              <div className="border-b border-[var(--color-rule)] px-3.5 py-2.5">
                <p className="text-xs font-semibold text-foreground">
                  Struktur Bab & Kelengkapan Audio (Hanya Baca)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Penyuntingan isi naskah mentah dilakukan eksklusif melalui
                  Studio Redaksi penerbit.
                </p>
              </div>
              {detail.chapters.length === 0 ? (
                <p className="p-4 text-xs text-muted-foreground">
                  Belum ada bab terdaftar untuk buku ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Daftar bab dan ketersediaan audio
                    </caption>
                    <thead className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">
                          Bab
                        </th>
                        <th scope="col" className="px-3 py-2 font-semibold">
                          Judul (ID / EN)
                        </th>
                        <th scope="col" className="px-3 py-2 font-semibold">
                          Audio
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2 text-right font-semibold"
                        >
                          Kata
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-rule)]">
                      {detail.chapters.map((ch) => (
                        <tr key={ch.id}>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                            {ch.chapterNumber}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-foreground">
                              {ch.titleId}
                              {ch.isBlueprintSummary && (
                                <span className="ml-1.5 rounded border border-[var(--color-rule)] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Intisari
                                </span>
                              )}
                            </p>
                            {ch.titleEn && (
                              <p className="text-[11px] text-muted-foreground">
                                {ch.titleEn}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {ch.hasAudio ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass("success")}`}
                              >
                                <Headphones
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                {formatAudioDuration(ch.audioDurationSec)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Tanpa audio
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                            {ch.wordCount.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-foreground">
                Riwayat Audit Buku (10 Terbaru)
              </p>
              {detail.recentAuditLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada catatan audit untuk buku ini.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] text-xs">
                  {detail.recentAuditLogs.map((log) => (
                    <li key={log.id} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-foreground">
                          {formatAuditActionLabel(log.action)}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {formatDateTimeId(log.createdAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        {log.actorName} ({log.actorRole})
                        {log.reason ? ` · ${log.reason}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminCatalogView({
  currentUserRole,
  search,
  onSearchChange,
}: AdminCatalogViewProps) {
  const canManage = roleHasPermission(currentUserRole, { catalog: ["manage"] });
  const canTakedown = roleHasPermission(currentUserRole, {
    catalog: ["takedown"],
  });
  const reducedMotion = usePrefersReducedMotion();

  const statusTab: CatalogStatusTab = search.status ?? "all";
  const policy = search.policy ?? "all";
  const orphanFilter = search.orphan ?? "all";
  const sortBy = search.sortBy ?? "default";
  const sortDir = search.sortDir ?? "desc";
  const offset = search.offset ?? 0;
  const selectedBookId = search.bookId ?? "";

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const [prevSearchQ, setPrevSearchQ] = useState(search.q ?? "");
  if ((search.q ?? "") !== prevSearchQ) {
    setPrevSearchQ(search.q ?? "");
    setSearchInput(search.q ?? "");
  }

  const [chartOpen, setChartOpen] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<{
    id: string;
    title: string;
    nextArchived: boolean;
  } | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const inspectorDialogRef = useRef<HTMLDialogElement | null>(null);
  const archiveDialogRef = useRef<HTMLDialogElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    const current = (search.q ?? "").trim();
    if (trimmed === current) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, search.q, onSearchChange]);

  const summaryQuery = useAdminCatalogSummary();
  const booksQuery = useAdminCatalogBooks({
    search: search.q || undefined,
    policy,
    status: statusTab,
    publisherId: search.publisherId,
    isWeeklyBulletin: search.isWeeklyBulletin ?? "all",
    orphan: orphanFilter,
    sortBy,
    sortDir,
    limit: 25,
    offset,
  });
  const bookDetailQuery = useAdminCatalogBookDetail(selectedBookId);
  const updateBookMutation = useUpdateAdminCatalogBook();

  useEffect(() => {
    const dlg = inspectorDialogRef.current;
    if (!dlg) return;
    if (selectedBookId) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [selectedBookId]);

  useEffect(() => {
    const dlg = archiveDialogRef.current;
    if (!dlg) return;
    if (archiveTarget) {
      if (!dlg.open) dlg.showModal();
      dlg.querySelector<HTMLButtonElement>("[data-dialog-cancel]")?.focus();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [archiveTarget]);

  const closeInspector = useCallback(() => {
    onSearchChange({ bookId: undefined });
  }, [onSearchChange]);

  const openInspector = useCallback(
    (bookId: string) => {
      setPageError(null);
      onSearchChange({ bookId });
    },
    [onSearchChange],
  );

  const openArchiveDialog = useCallback(
    (
      book: { id: string; title: string; isArchived: boolean },
      nextArchived: boolean,
    ) => {
      setArchiveError(null);
      setArchiveReason("");
      setArchiveTarget({
        id: book.id,
        title: book.title,
        nextArchived,
      });
    },
    [],
  );

  const handleSaveInspector = useCallback(
    async (
      bookId: string,
      input: Parameters<typeof updateBookMutation.mutateAsync>[0]["input"],
    ) => {
      const updated = await updateBookMutation.mutateAsync({ bookId, input });
      void uploadBookOgCard(updated);
      setFeedback(`Perubahan buku "${updated.title}" berhasil disimpan.`);
      closeInspector();
    },
    [updateBookMutation, closeInspector],
  );

  const handleConfirmArchive = async (e: FormEvent) => {
    e.preventDefault();
    if (!archiveTarget) return;
    setArchiveError(null);
    const trimmed = archiveReason.trim();
    if (trimmed.length < 5) {
      setArchiveError("Alasan audit wajib diisi minimal 5 karakter.");
      return;
    }
    try {
      await updateBookMutation.mutateAsync({
        bookId: archiveTarget.id,
        input: {
          isArchived: archiveTarget.nextArchived,
          reason: trimmed,
        },
      });
      setFeedback(
        archiveTarget.nextArchived
          ? `Buku "${archiveTarget.title}" berhasil diarsipkan (takedown).`
          : `Buku "${archiveTarget.title}" berhasil ditayangkan kembali.`,
      );
      setArchiveTarget(null);
      setArchiveReason("");
    } catch (err) {
      setArchiveError(
        getErrorMessage(err, "Gagal memperbarui status arsip buku."),
      );
    }
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % STATUS_TABS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + STATUS_TABS.length) % STATUS_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = STATUS_TABS.length - 1;
    else return;
    e.preventDefault();
    const target = STATUS_TABS[nextIdx];
    if (target) {
      onSearchChange({ status: target.value, offset: 0 });
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const handleSortChange = useCallback(
    (columnId: string) => {
      const allowed = new Set([
        "createdAt",
        "publishedYear",
        "readCount",
        "ratingAvg",
      ]);
      if (!allowed.has(columnId)) return;
      const typedCol = columnId as
        "createdAt" | "publishedYear" | "readCount" | "ratingAvg";
      if (sortBy === typedCol) {
        onSearchChange({
          sortBy: typedCol,
          sortDir: sortDir === "desc" ? "asc" : "desc",
          offset: 0,
        });
      } else {
        onSearchChange({ sortBy: typedCol, sortDir: "desc", offset: 0 });
      }
    },
    [sortBy, sortDir, onSearchChange],
  );

  const hasActiveFilters =
    Boolean(search.q) ||
    policy !== "all" ||
    statusTab !== "all" ||
    orphanFilter !== "all" ||
    Boolean(search.publisherId) ||
    sortBy !== "default";

  const resetFilters = () => {
    setSearchInput("");
    onSearchChange({
      q: undefined,
      policy: "all",
      status: "all",
      publisherId: undefined,
      isWeeklyBulletin: "all",
      orphan: "all",
      sortBy: "default",
      sortDir: "desc",
      offset: 0,
    });
  };

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminCatalogBookRowDto>>
  >(
    () => [
      {
        id: "book",
        header: "Judul & Kepemilikan",
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[205px]">
            <BookCover
              book={{
                title: row.title,
                author: row.author,
                coverUrl: row.coverUrl,
                coverColor: row.coverColor,
                publishedYear: row.publishedYear,
                genres: row.genres,
              }}
              className="w-11 shrink-0"
              decorative
            />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[195px]">
                {row.title}
              </p>
              <p className="text-xs text-muted-foreground truncate max-w-[195px]">
                {row.author}
                {row.authorUsername
                  ? ` (@${row.authorUsername})`
                  : !row.authorUserId
                    ? " · Akun belum tertaut"
                    : ""}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground truncate max-w-[195px]">
                {row.publisherName ?? "Tanpa Penerbit"} · /{row.slug}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "policy",
        header: "Skema & Harga",
        render: (row) => (
          <div className="min-w-[104px]">
            <p className="text-xs font-semibold text-foreground whitespace-nowrap">
              {formatBookPolicyLabel(row.digitalPolicy)}
            </p>
            {row.digitalPolicy === "single_purchase" && (
              <p className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                {formatIdr(row.digitalPriceIdr)}
              </p>
            )}
            {row.authorRoyaltyShareBps !== null && (
              <p className="font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                Penulis {formatBpsPercent(row.authorRoyaltyShareBps)}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status & Bab",
        render: (row) => (
          <div className="flex flex-col gap-1 min-w-[108px]">
            <div className="flex flex-wrap gap-1">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${adminBadgeToneClass(row.isArchived ? "danger" : "success")}`}
              >
                {row.isArchived ? (
                  <>
                    <Archive className="size-3" aria-hidden="true" />
                    Terarsip
                  </>
                ) : (
                  "Tayang"
                )}
              </span>
              {row.isWeeklyBulletin && !row.isArchived && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${adminBadgeToneClass("warning")}`}
                >
                  <Newspaper className="size-3" aria-hidden="true" />
                  Buletin
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
              {row.chaptersCount} bab · {row.audioChaptersCount} audio
            </p>
          </div>
        ),
      },
      {
        id: "readCount",
        header: "Dibaca",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {row.readCount.toLocaleString("id-ID")}
          </span>
        ),
      },
      {
        id: "ratingAvg",
        header: "Rating",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <div className="font-mono text-xs tabular-nums whitespace-nowrap">
            <p className="text-foreground">
              {row.ratingAvg > 0 ? row.ratingAvg.toFixed(1) : "-"}{" "}
              <span className="text-muted-foreground">({row.ratingCount})</span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {row.shareCount.toLocaleString("id-ID")} bagikan
            </p>
          </div>
        ),
      },
      {
        id: "publishedYear",
        header: "Tahun",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {row.publishedYear}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openInspector(row.id)}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              {canManage ? "Kelola" : "Inspeksi"}
            </button>

            {!row.isArchived && (canManage || canTakedown) && (
              <button
                type="button"
                disabled={updateBookMutation.isPending}
                onClick={() => openArchiveDialog(row, true)}
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("danger")}`}
              >
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                Takedown
              </button>
            )}

            {row.isArchived && canManage && (
              <button
                type="button"
                disabled={updateBookMutation.isPending}
                onClick={() => openArchiveDialog(row, false)}
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("success")}`}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Pulihkan
              </button>
            )}
          </div>
        ),
      },
    ],
    [
      canManage,
      canTakedown,
      openArchiveDialog,
      openInspector,
      updateBookMutation.isPending,
    ],
  );

  const summary = summaryQuery.data;

  const kpiCards = [
    {
      label: "Total Buku",
      value: summary?.totalBooks,
      sub: `${(summary?.totalReads ?? 0).toLocaleString("id-ID")} dibaca`,
      active: statusTab === "all" && policy === "all" && orphanFilter === "all",
      onClick: resetFilters,
    },
    {
      label: "Tayang",
      value: summary?.activeBooksCount,
      sub: "Aktif di katalog",
      active: statusTab === "active",
      onClick: () =>
        onSearchChange({ status: "active", orphan: "all", offset: 0 }),
    },
    {
      label: "Gratis Terbuka",
      value: summary?.freeOpenCount,
      sub: "Akses terbuka",
      active: policy === "free_open",
      onClick: () =>
        onSearchChange({
          policy: policy === "free_open" ? "all" : "free_open",
          offset: 0,
        }),
    },
    {
      label: "Langganan Nakama",
      value: summary?.nakamaCount,
      sub: "Creator Pool",
      active: policy === "nakama_subscription",
      onClick: () =>
        onSearchChange({
          policy:
            policy === "nakama_subscription" ? "all" : "nakama_subscription",
          offset: 0,
        }),
    },
    {
      label: "Beli Putus",
      value: summary?.singlePurchaseCount,
      sub: "Satuan digital",
      active: policy === "single_purchase",
      onClick: () =>
        onSearchChange({
          policy: policy === "single_purchase" ? "all" : "single_purchase",
          offset: 0,
        }),
    },
    {
      label: "Buletin Mingguan",
      value: summary?.weeklyBulletinCount,
      sub: "Sorotan beranda",
      active: statusTab === "bulletin",
      onClick: () =>
        onSearchChange({ status: "bulletin", orphan: "all", offset: 0 }),
    },
    {
      label: "Terarsip",
      value: summary?.archivedCount,
      sub: "Takedown / arsip",
      active: statusTab === "archived",
      onClick: () =>
        onSearchChange({ status: "archived", orphan: "all", offset: 0 }),
    },
    {
      label: "Buku Yatim",
      value: summary?.orphanCount,
      sub: `${summary?.orphanPublisherCount ?? 0} pub · ${summary?.orphanAuthorCount ?? 0} penulis`,
      active: statusTab === "orphan" || orphanFilter !== "all",
      onClick: () =>
        onSearchChange({ status: "orphan", orphan: "any", offset: 0 }),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground max-w-2xl">
          Kelola katalog buku digital lintas penerbit, kurasi sorotan Buletin
          Mingguan halaman utama, tautkan buku yatim, dan lakukan takedown
          beraudit.
        </p>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/partners"
            search={{ pillar: "publishers" }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Users className="size-4" aria-hidden="true" />
            Pengurus Redaksi
          </Link>
          <button
            type="button"
            onClick={() => {
              void summaryQuery.refetch();
              void booksQuery.refetch();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <RefreshCw
              className={`size-3.5 ${booksQuery.isFetching || summaryQuery.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass("success")}`}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {(pageError || summaryQuery.isError) && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass("danger")}`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {pageError ??
                "Gagal memuat ringkasan katalog. Periksa koneksi lalu coba lagi."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPageError(null);
              void summaryQuery.refetch();
            }}
            className="min-h-10 rounded-lg border border-current/25 px-3 text-xs font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={`min-h-[84px] rounded-2xl border p-3.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
              card.active
                ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/45"
                : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)]"
            }`}
          >
            <p className="text-xs font-medium text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {card.value !== undefined
                ? card.value.toLocaleString("id-ID")
                : "-"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
              {card.sub}
            </p>
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
        <button
          type="button"
          onClick={() => setChartOpen((prev) => !prev)}
          aria-expanded={chartOpen}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="inline-flex items-center gap-2">
            <BookOpen
              className="size-4 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            Distribusi Skema & Kesehatan Katalog
          </span>
          {chartOpen ? (
            <ChevronUp
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        {chartOpen && (
          <div className="border-t border-[var(--color-rule)] p-4">
            {summary && summary.policyDistribution.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <ChartContainer
                    config={catalogChartConfig}
                    className="h-56 w-full"
                  >
                    <BarChart
                      data={summary.policyDistribution}
                      margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                      barCategoryGap="32%"
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        fontSize={12}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        width={34}
                        fontSize={12}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar
                        dataKey="activeCount"
                        stackId="catalog"
                        fill="var(--color-activeCount)"
                        barSize={44}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                      />
                      <Bar
                        dataKey="archivedCount"
                        stackId="catalog"
                        fill="var(--color-archivedCount)"
                        barSize={44}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                      />
                    </BarChart>
                  </ChartContainer>
                </div>

                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-foreground">
                    Proporsi Skema &amp; Kesehatan
                  </p>
                  <ul className="divide-y divide-[var(--color-rule)] text-xs">
                    {summary.policyDistribution.map((item) => {
                      const totalForPolicy =
                        item.activeCount + item.archivedCount;
                      const sharePct =
                        summary.totalBooks > 0
                          ? Math.round(
                              (totalForPolicy / summary.totalBooks) * 100,
                            )
                          : 0;
                      const isSelected = policy === item.policy;
                      return (
                        <li key={item.policy}>
                          <button
                            type="button"
                            onClick={() =>
                              onSearchChange({
                                policy: isSelected ? "all" : item.policy,
                                offset: 0,
                              })
                            }
                            className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                              isSelected
                                ? "bg-[var(--color-accent-soft)]/50 text-foreground"
                                : "hover:bg-[var(--color-paper-2)]"
                            }`}
                          >
                            <span className="font-medium text-foreground">
                              {item.label}
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground">
                              <strong className="text-foreground">
                                {totalForPolicy.toLocaleString("id-ID")}
                              </strong>{" "}
                              ({sharePct}%)
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex items-center justify-between border-t border-[var(--color-rule)] pt-2 text-[11px] text-muted-foreground">
                    <span>Sorotan Buletin Aktif</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {summary.weeklyBulletinCount.toLocaleString("id-ID")} buku
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Buku Yatim (Tanpa Penerbit/Penulis)</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {summary.orphanCount.toLocaleString("id-ID")} buku
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Memuat grafik distribusi katalog...
              </p>
            )}
          </div>
        )}
      </section>

      <div className="space-y-3">
        <div className="border-b border-[var(--color-rule)]">
          <div
            role="tablist"
            aria-label="Filter status katalog buku"
            className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto"
          >
            {STATUS_TABS.map((tab, idx) => {
              const active = statusTab === tab.value;
              return (
                <button
                  key={tab.value}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  onClick={() =>
                    onSearchChange({
                      status: tab.value,
                      orphan: tab.value === "orphan" ? "any" : "all",
                      offset: 0,
                    })
                  }
                  className={`min-h-11 shrink-0 whitespace-nowrap border-b-[3px] px-3.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    active
                      ? "border-[var(--color-accent)] text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-[220px] sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari judul, penulis, slug, atau ISBN..."
              aria-label="Cari buku di katalog"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-10 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  onSearchChange({ q: undefined, offset: 0 });
                }}
                aria-label="Bersihkan kata kunci"
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter skema distribusi"
              value={policy}
              onChange={(e) =>
                onSearchChange({
                  policy: e.target.value as AdminCatalogSearchState["policy"],
                  offset: 0,
                })
              }
              className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <option value="all">Semua Skema</option>
              <option value="free_open">Gratis Terbuka</option>
              <option value="nakama_subscription">Langganan Nakama</option>
              <option value="single_purchase">Beli Putus</option>
            </select>

            <select
              aria-label="Filter kondisi buku yatim"
              value={orphanFilter}
              onChange={(e) =>
                onSearchChange({
                  orphan: e.target.value as AdminCatalogSearchState["orphan"],
                  offset: 0,
                })
              }
              className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <option value="all">Semua Kepemilikan</option>
              <option value="any">Yatim (Tanpa Penerbit / Penulis)</option>
              <option value="no_publisher">Tanpa Penerbit</option>
              <option value="no_author">Tanpa Akun Penulis</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <div role="tabpanel">
        <AdminDataTable
          caption="Katalog buku digital AnzaBook"
          columns={columns}
          rows={booksQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={booksQuery.isLoading}
          isError={booksQuery.isError}
          errorMessage="Gagal memuat katalog buku dari server. Periksa koneksi lalu coba lagi."
          onRetry={() => void booksQuery.refetch()}
          emptyTitle="Tidak ada buku yang cocok"
          emptyDescription="Coba ubah filter skema, status, atau kata kunci pencarian."
          sortBy={sortBy === "default" ? undefined : sortBy}
          sortDir={sortDir}
          onSortChange={handleSortChange}
          onRowClick={(row) => openInspector(row.id)}
          pagination={
            booksQuery.data
              ? {
                  total: booksQuery.data.meta.total,
                  limit: booksQuery.data.meta.limit,
                  offset: booksQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      </div>

      <dialog
        ref={inspectorDialogRef}
        aria-labelledby="catalog-inspector-title"
        onCancel={(e) => {
          e.preventDefault();
          closeInspector();
        }}
        onClick={(e) => {
          if (e.target === inspectorDialogRef.current) closeInspector();
        }}
        className="m-0 ml-auto h-dvh max-h-dvh w-[min(96vw,44rem)] max-w-none border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/50"
      >
        {selectedBookId &&
          (bookDetailQuery.isLoading ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
              <RefreshCw className="size-5 animate-spin" aria-hidden="true" />
              <p id="catalog-inspector-title">Memuat detail buku & bab...</p>
            </div>
          ) : bookDetailQuery.isError || !bookDetailQuery.data ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertCircle
                className="size-6 text-[var(--color-error)]"
                aria-hidden="true"
              />
              <p
                id="catalog-inspector-title"
                className="text-sm font-semibold text-foreground"
              >
                Gagal memuat detail buku.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void bookDetailQuery.refetch()}
                  className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={closeInspector}
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] px-4 text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : (
            <CatalogBookInspectorBody
              key={bookDetailQuery.data.id}
              detail={bookDetailQuery.data}
              canManage={canManage}
              canTakedown={canTakedown}
              isSaving={updateBookMutation.isPending}
              onSave={handleSaveInspector}
              onOpenArchiveDialog={openArchiveDialog}
              onClose={closeInspector}
            />
          ))}
      </dialog>

      <dialog
        ref={archiveDialogRef}
        aria-labelledby="catalog-archive-title"
        onCancel={(e) => {
          e.preventDefault();
          setArchiveTarget(null);
        }}
        onClick={(e) => {
          if (e.target === archiveDialogRef.current) setArchiveTarget(null);
        }}
        className="m-auto w-[min(94vw,460px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl overscroll-contain backdrop:bg-black/50"
      >
        {archiveTarget && (
          <form
            onSubmit={handleConfirmArchive}
            className="p-5 sm:p-6 space-y-4"
          >
            <h3
              id="catalog-archive-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              {archiveTarget.nextArchived
                ? "Arsipkan / Takedown Buku"
                : "Tayangkan Kembali Buku"}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {archiveTarget.nextArchived
                ? `Buku "${archiveTarget.title}" akan disembunyikan dari katalog publik, pencarian, dan Buletin Mingguan. Riwayat transaksi pembeli lama tetap terjaga.`
                : `Buku "${archiveTarget.title}" akan kembali tampil di katalog publik sesuai kebijakan distribusinya.`}
            </p>
            <div>
              <label
                htmlFor="catalog-archive-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan Audit (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="catalog-archive-reason"
                rows={3}
                required
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="Cantumkan laporan hak cipta, alasan moderasi, atau dasar pemulihan..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
              />
            </div>

            {archiveError && (
              <p
                role="alert"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {archiveError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-dialog-cancel=""
                autoFocus
                onClick={() => setArchiveTarget(null)}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updateBookMutation.isPending}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${
                  archiveTarget.nextArchived
                    ? "bg-[var(--color-error)] text-white hover:opacity-90"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {updateBookMutation.isPending
                  ? "Memproses..."
                  : archiveTarget.nextArchived
                    ? "Konfirmasi Takedown"
                    : "Konfirmasi Pulihkan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
