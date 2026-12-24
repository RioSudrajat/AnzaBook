import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShoppingBag,
} from "lucide-react";
import type { BookDetailDto } from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { usePublicEconomicRates } from "@/features/partner-finance/hooks";
import { ApiError } from "@/lib/api/client";
import { usePurchaseDigitalBook, useStartBookCheckout } from "../hooks";
import { ClaimCodeDialog } from "./claim-code-dialog";

const rupiahFormatter = new Intl.NumberFormat("id-ID");

function formatRupiahPrice(value: number): string {
  return `Rp${rupiahFormatter.format(value)}`;
}

const subscribeNoop = () => () => {};

function getAffiliateCodeSnapshot(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const params = new URLSearchParams(window.location.search);
  const raw =
    params.get("ref") || sessionStorage.getItem("anzabook_affiliate_ref");
  const normalized = raw?.trim().toUpperCase();
  if (!normalized || normalized.startsWith("CAL_")) return undefined;
  return /^[A-Z0-9_-]{3,48}$/.test(normalized) ? normalized : undefined;
}

type SinglePurchaseCardProps = {
  book: BookDetailDto;
  isLoggedIn: boolean;
  onStartReading: () => void;
  onRequireAuth?: (title: string, description: string) => void;
  returnTo?: string | null;
  variant?: "card" | "stage";
};

export function SinglePurchaseCard({
  book,
  isLoggedIn,
  onStartReading,
  onRequireAuth,
  returnTo,
  variant = "card",
}: SinglePurchaseCardProps) {
  const navigate = useNavigate();
  const startCheckout = useStartBookCheckout(book.slug);
  const purchaseSandbox = usePurchaseDigitalBook(book.slug);
  const requestIdRef = useRef<{ slug: string; id: string } | null>(null);
  const sandboxDialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideSandboxRef = useRef(false);
  const sandboxTitleId = useId();
  const [isSandboxDialogOpen, setIsSandboxDialogOpen] = useState(false);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const [sandboxUnlockedSlug, setSandboxUnlockedSlug] = useState<string | null>(
    null,
  );
  const [checkoutErrorState, setCheckoutErrorState] = useState<{
    slug: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    const dialog = sandboxDialogRef.current;
    if (!dialog) return;
    if (isSandboxDialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isSandboxDialogOpen && dialog.open) {
      dialog.close();
    }
  }, [isSandboxDialogOpen]);

  const { data: economicRates } = usePublicEconomicRates(true);
  const affiliateCode = useSyncExternalStore(
    subscribeNoop,
    getAffiliateCodeSnapshot,
    () => undefined,
  );
  const partnerSharePct = Math.round(
    (10_000 - (economicRates?.singlePurchasePlatformFeeBps ?? 1500)) / 100,
  );

  const checkoutError =
    checkoutErrorState?.slug === book.slug ? checkoutErrorState.message : null;

  const hasFullAccess = Boolean(
    book.hasPurchasedDigital ||
    book.hasClaimedDigital ||
    sandboxUnlockedSlug === book.slug,
  );
  const hasPrice =
    typeof book.digitalPriceIdr === "number" && book.digitalPriceIdr > 0;
  const formattedPrice = hasPrice
    ? formatRupiahPrice(book.digitalPriceIdr!)
    : null;
  const hasAffiliateRef = Boolean(affiliateCode);

  const handleCheckout = async () => {
    if (startCheckout.isPending) return;
    setCheckoutErrorState(null);
    if (!requestIdRef.current || requestIdRef.current.slug !== book.slug) {
      requestIdRef.current = { slug: book.slug, id: crypto.randomUUID() };
    }
    try {
      const order = await startCheckout.mutateAsync({
        requestId: requestIdRef.current.id,
        affiliateCode,
      });
      requestIdRef.current = null;
      await navigate({
        to: "/books/$slug/checkout/$purchaseId",
        params: { slug: book.slug, purchaseId: order.id },
      });
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 503 &&
        error.code === "PAYMENT_UNAVAILABLE"
      ) {
        requestIdRef.current = null;
        setSandboxError(null);
        setIsSandboxDialogOpen(true);
        return;
      }
      setCheckoutErrorState({
        slug: book.slug,
        message:
          error instanceof ApiError
            ? error.message
            : "Pembayaran buku belum dapat dibuka. Silakan coba lagi.",
      });
    }
  };

  const handleConfirmSandboxPurchase = async () => {
    if (purchaseSandbox.isPending) return;
    setSandboxError(null);
    try {
      await purchaseSandbox.mutateAsync({
        bookId: book.id,
        affiliateCode,
      });
      setSandboxUnlockedSlug(book.slug);
      setIsSandboxDialogOpen(false);
    } catch (error) {
      setSandboxError(
        error instanceof ApiError
          ? error.message
          : "Simulasi pembayaran gagal diproses. Silakan coba lagi.",
      );
    }
  };

  if (variant === "stage") {
    const buyLabel = formattedPrice ? `Beli · ${formattedPrice}` : "Beli Buku";
    return (
      <>
        <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
          {hasFullAccess ? (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {sandboxUnlockedSlug === book.slug && (
                <p role="status" className="text-xs font-medium text-white/90">
                  Simulasi Pembelian Berhasil
                </p>
              )}
              <Button
                type="button"
                onClick={onStartReading}
                className="min-h-11 rounded-full bg-[var(--color-accent)] px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2 cursor-pointer"
              >
                <BookOpen className="size-4" aria-hidden="true" />
                <span>Mulai Membaca</span>
              </Button>
            </div>
          ) : (
            <>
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
                  type="button"
                  onClick={() => void handleCheckout()}
                  disabled={startCheckout.isPending}
                  className="min-h-11 flex-1 rounded-full bg-[var(--color-accent)] px-5 sm:flex-none sm:px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2 cursor-pointer"
                >
                  {startCheckout.isPending ? (
                    <>
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Menyiapkan...</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="size-4" aria-hidden="true" />
                      <span>{buyLabel}</span>
                    </>
                  )}
                </Button>
              ) : onRequireAuth ? (
                <Button
                  type="button"
                  onClick={() =>
                    onRequireAuth(
                      "Masuk untuk membeli buku digital",
                      `Masuk atau buat akun AnzaBook untuk membeli akses penuh "${book.title}".`,
                    )
                  }
                  className="min-h-11 flex-1 rounded-full bg-[var(--color-accent)] px-5 sm:flex-none sm:px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2 cursor-pointer"
                >
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  <span>{buyLabel}</span>
                </Button>
              ) : (
                <Button
                  asChild
                  className="min-h-11 flex-1 rounded-full bg-[var(--color-accent)] px-5 sm:flex-none sm:px-6 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] shadow-md hover:brightness-95 gap-2"
                >
                  <Link
                    to="/sign-in"
                    search={{ redirect: `/books/${book.slug}` }}
                  >
                    <ShoppingBag className="size-4" aria-hidden="true" />
                    <span>{buyLabel}</span>
                  </Link>
                </Button>
              )}
            </>
          )}
        </div>

        {checkoutError && (
          <p
            role="alert"
            className="w-full text-right text-xs font-sans text-red-200"
          >
            {checkoutError}
          </p>
        )}

        <dialog
          ref={sandboxDialogRef}
          aria-labelledby={sandboxTitleId}
          {...({ closedby: "any" } as Record<string, string>)}
          onClose={() => {
            if (sandboxDialogRef.current)
              sandboxDialogRef.current.returnValue = "";
            if (isSandboxDialogOpen) setIsSandboxDialogOpen(false);
          }}
          onPointerDown={(e) => {
            const dialog = sandboxDialogRef.current;
            if (!dialog) return;
            const r = dialog.getBoundingClientRect();
            pressedOutsideSandboxRef.current =
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom;
          }}
          onPointerUp={(e) => {
            const dialog = sandboxDialogRef.current;
            if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
            const r = dialog.getBoundingClientRect();
            const releasedOutside =
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom;
            if (pressedOutsideSandboxRef.current && releasedOutside) {
              setIsSandboxDialogOpen(false);
            }
            pressedOutsideSandboxRef.current = false;
          }}
          className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-[var(--color-ink)] shadow-2xl backdrop:bg-black/60"
        >
          {isSandboxDialogOpen && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--color-ink)]">
                  Simulasi Sandbox (Demo)
                </span>
              </div>

              <div className="space-y-1">
                <h2
                  id={sandboxTitleId}
                  className="font-serif text-xl font-bold text-[var(--color-ink)]"
                >
                  Simulasi Pembelian Buku Digital
                </h2>
                <p className="text-xs text-[var(--color-muted)]">
                  {book.title} · {book.author}
                </p>
              </div>

              {formattedPrice && (
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--color-ink-2)]">
                    Total Simulasi
                  </span>
                  <span className="font-mono text-lg font-bold text-[var(--color-ink)] tabular-nums">
                    {formattedPrice}
                  </span>
                </div>
              )}

              <p className="text-xs leading-relaxed text-[var(--color-muted)]">
                Kunci Midtrans QRIS belum dikonfigurasi di server lokal ini,
                jadi pembelian dapat disimulasikan langsung dalam mode sandbox
                untuk membuka akses penuh semua chapter.
              </p>

              {sandboxError && (
                <p
                  role="alert"
                  className="text-xs font-sans text-[var(--color-error)]"
                >
                  {sandboxError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--color-rule)]">
                <Button
                  type="button"
                  variant="outline"
                  autoFocus
                  disabled={purchaseSandbox.isPending}
                  onClick={() => setIsSandboxDialogOpen(false)}
                  className="min-h-11 px-4 text-xs border-[var(--color-rule)] cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  disabled={purchaseSandbox.isPending}
                  onClick={() => void handleConfirmSandboxPurchase()}
                  className="min-h-11 px-5 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
                >
                  {purchaseSandbox.isPending
                    ? "Memproses..."
                    : "Konfirmasi Simulasi"}
                </Button>
              </div>
            </div>
          )}
        </dialog>
      </>
    );
  }

  if (hasFullAccess) {
    return (
      <div className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5 text-left">
        <div className="flex items-start gap-2.5 text-xs font-sans text-[var(--color-green)]">
          <CheckCircle2 className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="font-semibold leading-snug">
            {sandboxUnlockedSlug === book.slug
              ? "Simulasi Pembelian Berhasil — Akses Digital Penuh Aktif"
              : "Akses Digital Penuh Aktif — Milik Anda Selamanya"}
          </p>
        </div>

        <Button
          type="button"
          onClick={onStartReading}
          size="lg"
          className="w-full min-h-11 bg-[var(--color-accent)] hover:brightness-95 text-[var(--color-accent-ink)] font-semibold text-xs gap-2 cursor-pointer"
        >
          <BookOpen className="size-4" aria-hidden="true" />
          <span>Mulai Membaca</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5 text-left">
      <div className="space-y-1.5">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
          Beli Satuan Digital
        </p>
        {formattedPrice && (
          <p className="font-serif text-2xl font-bold text-[var(--color-ink)] tabular-nums">
            {formattedPrice}
          </p>
        )}
        <p className="font-sans text-xs leading-relaxed text-[var(--color-ink-2)]">
          Akses penuh semua chapter selamanya dan mendukung penulis serta
          penerbit lokal hingga {partnerSharePct}%.
        </p>
        {hasAffiliateRef && (
          <p className="font-mono text-[11px] text-[var(--color-green)]">
            Kode kampanye afiliasi aktif: {affiliateCode}
          </p>
        )}
      </div>

      <div className="space-y-2.5 pt-1">
        {isLoggedIn ? (
          <Button
            type="button"
            onClick={() => void handleCheckout()}
            disabled={startCheckout.isPending}
            size="lg"
            className="w-full min-h-11 bg-[var(--color-accent)] hover:brightness-95 text-[var(--color-accent-ink)] font-semibold text-xs gap-2 cursor-pointer"
          >
            {startCheckout.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Menyiapkan Pembayaran...</span>
              </>
            ) : (
              <>
                <ShoppingBag className="size-4" aria-hidden="true" />
                <span>
                  {formattedPrice
                    ? `Beli Buku Digital — ${formattedPrice}`
                    : "Beli Buku Digital"}
                </span>
              </>
            )}
          </Button>
        ) : onRequireAuth ? (
          <Button
            type="button"
            onClick={() =>
              onRequireAuth(
                "Masuk untuk membeli buku digital",
                `Masuk atau buat akun AnzaBook untuk membeli akses penuh "${book.title}".`,
              )
            }
            size="lg"
            className="w-full min-h-11 bg-[var(--color-accent)] hover:brightness-95 text-[var(--color-accent-ink)] font-semibold text-xs gap-2 cursor-pointer"
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            <span>
              {formattedPrice
                ? `Beli Buku Digital — ${formattedPrice}`
                : "Beli Buku Digital"}
            </span>
          </Button>
        ) : (
          <Button
            asChild
            size="lg"
            className="w-full min-h-11 bg-[var(--color-accent)] hover:brightness-95 text-[var(--color-accent-ink)] font-semibold text-xs gap-2"
          >
            <Link to="/sign-in" search={{ redirect: `/books/${book.slug}` }}>
              <ShoppingBag className="size-4" aria-hidden="true" />
              <span>
                {formattedPrice
                  ? `Beli Buku Digital — ${formattedPrice}`
                  : "Beli Buku Digital"}
              </span>
            </Link>
          </Button>
        )}

        {checkoutError && (
          <p
            role="alert"
            className="text-xs font-sans text-[var(--color-error)]"
          >
            {checkoutError}
          </p>
        )}

        <Button
          type="button"
          onClick={onStartReading}
          variant="outline"
          size="lg"
          className="w-full min-h-11 border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] font-medium text-xs gap-2 cursor-pointer"
        >
          <BookOpen className="size-4" aria-hidden="true" />
          <span>Mulai Membaca</span>
        </Button>
      </div>

      <div className="pt-3 border-t border-[var(--color-rule)]">
        {isLoggedIn ? (
          <ClaimCodeDialog
            slug={book.slug}
            bookTitle={book.title}
            hasClaimedDigital={book.hasClaimedDigital}
            returnTo={returnTo}
            className="w-full"
          />
        ) : onRequireAuth ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onRequireAuth(
                "Masuk untuk klaim kode buku fisik",
                `Masuk ke akunmu terlebih dahulu agar kode akses digital "${book.title}" tersimpan ke pustakamu.`,
              )
            }
            className="w-full min-h-11 font-mono text-xs gap-1.5 border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <KeyRound
              className="size-3.5 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            <span>Klaim Akses Digital Buku Fisik</span>
          </Button>
        ) : (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full min-h-11 font-mono text-xs gap-1.5 border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)]"
          >
            <Link to="/sign-in" search={{ redirect: `/books/${book.slug}` }}>
              <KeyRound
                className="size-3.5 text-[var(--color-accent)]"
                aria-hidden="true"
              />
              <span>Klaim Akses Digital Buku Fisik</span>
            </Link>
          </Button>
        )}
      </div>

      <dialog
        ref={sandboxDialogRef}
        aria-labelledby={sandboxTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
        onClose={() => {
          if (sandboxDialogRef.current)
            sandboxDialogRef.current.returnValue = "";
          if (isSandboxDialogOpen) setIsSandboxDialogOpen(false);
        }}
        onPointerDown={(e) => {
          const dialog = sandboxDialogRef.current;
          if (!dialog) return;
          const r = dialog.getBoundingClientRect();
          pressedOutsideSandboxRef.current =
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom;
        }}
        onPointerUp={(e) => {
          const dialog = sandboxDialogRef.current;
          if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
          const r = dialog.getBoundingClientRect();
          const releasedOutside =
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom;
          if (pressedOutsideSandboxRef.current && releasedOutside) {
            setIsSandboxDialogOpen(false);
          }
          pressedOutsideSandboxRef.current = false;
        }}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-[var(--color-ink)] shadow-2xl backdrop:bg-black/60"
      >
        {isSandboxDialogOpen && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--color-ink)]">
                Simulasi Sandbox (Demo)
              </span>
            </div>

            <div className="space-y-1">
              <h2
                id={sandboxTitleId}
                className="font-serif text-xl font-bold text-[var(--color-ink)]"
              >
                Simulasi Pembelian Buku Digital
              </h2>
              <p className="text-xs text-[var(--color-muted)]">
                {book.title} · {book.author}
              </p>
            </div>

            {formattedPrice && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-ink-2)]">
                  Total Simulasi
                </span>
                <span className="font-mono text-lg font-bold text-[var(--color-ink)] tabular-nums">
                  {formattedPrice}
                </span>
              </div>
            )}

            <p className="text-xs leading-relaxed text-[var(--color-muted)]">
              Kunci Midtrans QRIS belum dikonfigurasi di server lokal ini, jadi
              pembelian dapat disimulasikan langsung dalam mode sandbox untuk
              membuka akses penuh semua chapter.
            </p>

            {sandboxError && (
              <p
                role="alert"
                className="text-xs font-sans text-[var(--color-error)]"
              >
                {sandboxError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--color-rule)]">
              <Button
                type="button"
                variant="outline"
                autoFocus
                disabled={purchaseSandbox.isPending}
                onClick={() => setIsSandboxDialogOpen(false)}
                className="min-h-11 px-4 text-xs border-[var(--color-rule)] cursor-pointer"
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={purchaseSandbox.isPending}
                onClick={() => void handleConfirmSandboxPurchase()}
                className="min-h-11 px-5 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
              >
                {purchaseSandbox.isPending
                  ? "Memproses..."
                  : "Konfirmasi Simulasi"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
