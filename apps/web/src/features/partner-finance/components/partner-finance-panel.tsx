import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  Building2,
  Check,
  Clock,
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import type { PartnerOwnerType } from "@starter/shared/validators/partner-finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import {
  useCreatePartnerAffiliateCampaign,
  useCreatePartnerPayoutRequest,
  usePartnerAffiliateCampaigns,
  usePartnerFinanceOverview,
  useRegisterPartnerBankAccount,
  useUpdatePartnerAffiliateCampaign,
} from "../hooks";

const BANK_PRESETS = [
  { code: "BCA", name: "Bank Central Asia (BCA)" },
  { code: "MANDIRI", name: "Bank Mandiri" },
  { code: "BRI", name: "Bank Rakyat Indonesia (BRI)" },
  { code: "BNI", name: "Bank Negara Indonesia (BNI)" },
  { code: "BSI", name: "Bank Syariah Indonesia (BSI)" },
  { code: "CIMB", name: "CIMB Niaga" },
  { code: "PERMATA", name: "Bank Permata" },
  { code: "JAGO", name: "Bank Jago" },
  { code: "SEABANK", name: "SeaBank Indonesia" },
  { code: "OTHER", name: "Bank Lainnya" },
] as const;

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatIdr(value: number): string {
  return idrFormatter.format(value);
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : dateTimeFormatter.format(d);
}

function formatEntryType(entryType: string): string {
  switch (entryType) {
    case "sale_credit":
    case "book_sale":
      return "Penjualan Buku";
    case "nakama_settlement":
    case "nakama_royalty":
      return "Royalti Nakama";
    case "affiliate_commission":
      return "Komisi Afiliasi";
    case "platform_fee":
      return "Biaya Platform";
    case "escrow_release":
      return "Kliring Selesai";
    case "payout_hold":
      return "Penahanan Pencairan";
    case "payout_settled":
    case "payout_complete":
      return "Pencairan Selesai";
    case "payout_rejected":
    case "payout_reject_refund":
      return "Pengembalian Penarikan";
    case "refund_reversal":
      return "Pengembalian Dana Pembeli";
    case "manual_adjustment":
      return "Penyesuaian Saldo";
    default:
      return entryType;
  }
}

function formatBucketLabel(bucket: string): string {
  switch (bucket) {
    case "pending_escrow":
      return "Kliring";
    case "available_balance":
      return "Siap Tarik";
    case "held_for_payout":
      return "Diproses";
    default:
      return bucket;
  }
}

function formatBankStatus(status: "pending" | "verified" | "rejected") {
  if (status === "verified") {
    return {
      label: "Terverifikasi",
      className:
        "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]",
    };
  }
  if (status === "rejected") {
    return {
      label: "Ditolak",
      className:
        "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-[var(--color-ink)]",
    };
  }
  return {
    label: "Menunggu Verifikasi",
    className:
      "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
  };
}

function formatDisbursementStatus(status: string) {
  switch (status) {
    case "completed":
      return {
        label: "Selesai",
        className:
          "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]",
      };
    case "approved":
      return {
        label: "Disetujui",
        className:
          "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
      };
    case "processing":
      return {
        label: "Sedang Ditransfer",
        className:
          "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
      };
    case "rejected":
      return {
        label: "Ditolak",
        className:
          "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-[var(--color-ink)]",
      };
    default:
      return {
        label: "Menunggu Review",
        className:
          "border-[var(--color-rule)] bg-[var(--color-paper-3)] text-[var(--color-ink)]",
      };
  }
}

function formatCampaignStatus(status: string) {
  switch (status) {
    case "active":
      return {
        label: "Aktif",
        className:
          "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]",
      };
    case "paused":
      return {
        label: "Dijeda",
        className:
          "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
      };
    case "exhausted":
      return {
        label: "Kuota Habis",
        className:
          "border-[var(--color-rule)] bg-[var(--color-paper-3)] text-[var(--color-muted)]",
      };
    default:
      return {
        label: "Kedaluwarsa",
        className:
          "border-[var(--color-rule)] bg-[var(--color-paper-3)] text-[var(--color-muted)]",
      };
  }
}

export type PartnerBookOption = {
  id: string;
  slug: string;
  title: string;
  digitalPolicy: string;
};

export type PartnerFinancePanelProps = {
  ownerType: PartnerOwnerType;
  ownerId: string;
  heading?: string;
  subtitle?: string;
  books?: PartnerBookOption[];
  canManageFinance?: boolean;
  canManageAffiliates?: boolean;
};

export function PartnerFinancePanel({
  ownerType,
  ownerId,
  heading = "Dompet & Pencairan Mitra",
  subtitle = "Pantau saldo kliring, saldo siap tarik, rekening tujuan, dan pengajuan pencairan dana secara transparan.",
  books = [],
  canManageFinance = true,
  canManageAffiliates = ownerType === "publisher" || ownerType === "author",
}: PartnerFinancePanelProps) {
  const PAGE_SIZE = 15;
  const [entriesOffset, setEntriesOffset] = useState(0);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Bank dialog state
  const [isBankDialogOpen, setIsBankDialogOpen] = useState(false);
  const [bankPreset, setBankPreset] = useState<string>("BCA");
  const [customBankCode, setCustomBankCode] = useState("");
  const [customBankName, setCustomBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankFormError, setBankFormError] = useState<string | null>(null);
  const bankDialogRef = useRef<HTMLDialogElement>(null);
  const bankTitleId = useId();

  // Payout dialog state
  const [isPayoutDialogOpen, setIsPayoutDialogOpen] = useState(false);
  const [selectedBankId, setSelectedBankId] = useState("");
  const [payoutAmountInput, setPayoutAmountInput] = useState("");
  const [payoutFormError, setPayoutFormError] = useState<string | null>(null);
  const payoutRequestIdRef = useRef<string | null>(null);
  const payoutDialogRef = useRef<HTMLDialogElement>(null);
  const payoutTitleId = useId();

  // Affiliate dialog state
  const [isAffiliateDialogOpen, setIsAffiliateDialogOpen] = useState(false);
  const [affBookId, setAffBookId] = useState("");
  const [affName, setAffName] = useState("");
  const [affCode, setAffCode] = useState("");
  const [affCommissionPct, setAffCommissionPct] = useState("10");
  const [affMaxConversions, setAffMaxConversions] = useState("100");
  const [affExpiresAt, setAffExpiresAt] = useState("");
  const [affFormError, setAffFormError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const affiliateDialogRef = useRef<HTMLDialogElement>(null);
  const affiliateTitleId = useId();

  const overviewQuery = usePartnerFinanceOverview(ownerType, ownerId, {
    limit: PAGE_SIZE,
    offset: entriesOffset,
    enabled: canManageFinance && Boolean(ownerId),
  });

  const supportsAffiliates =
    canManageAffiliates &&
    (ownerType === "publisher" || ownerType === "author");
  const affiliatesQuery = usePartnerAffiliateCampaigns(
    ownerType === "author" ? "author" : "publisher",
    ownerId,
    supportsAffiliates && Boolean(ownerId),
  );

  const registerBankMutation = useRegisterPartnerBankAccount();
  const createPayoutMutation = useCreatePartnerPayoutRequest();
  const createAffiliateMutation = useCreatePartnerAffiliateCampaign();
  const updateAffiliateMutation = useUpdatePartnerAffiliateCampaign();

  useEffect(() => {
    const dialog = bankDialogRef.current;
    if (!dialog) return;
    if (isBankDialogOpen && !dialog.open) dialog.showModal();
    else if (!isBankDialogOpen && dialog.open) dialog.close();
  }, [isBankDialogOpen]);

  useEffect(() => {
    const dialog = payoutDialogRef.current;
    if (!dialog) return;
    if (isPayoutDialogOpen && !dialog.open) dialog.showModal();
    else if (!isPayoutDialogOpen && dialog.open) dialog.close();
  }, [isPayoutDialogOpen]);

  useEffect(() => {
    const dialog = affiliateDialogRef.current;
    if (!dialog) return;
    if (isAffiliateDialogOpen && !dialog.open) dialog.showModal();
    else if (!isAffiliateDialogOpen && dialog.open) dialog.close();
  }, [isAffiliateDialogOpen]);

  const overview = overviewQuery.data;
  const verifiedBanks = (overview?.bankAccounts ?? []).filter(
    (b) => b.verificationStatus === "verified",
  );
  const minPayout = overview?.rates.minPayoutAmountIdr ?? 50_000;
  const availableBalance = overview?.wallet.availableBalanceIdr ?? 0;
  const canRequestPayout =
    canManageFinance &&
    verifiedBanks.length > 0 &&
    availableBalance >= minPayout;

  const singlePurchaseBooks = books.filter(
    (b) => b.digitalPolicy === "single_purchase",
  );

  const openPayoutDialog = () => {
    setPayoutFormError(null);
    payoutRequestIdRef.current = crypto.randomUUID();
    setSelectedBankId(verifiedBanks[0]?.id ?? "");
    setPayoutAmountInput(String(availableBalance));
    setIsPayoutDialogOpen(true);
  };

  const openAffiliateDialog = () => {
    setAffFormError(null);
    setAffBookId(singlePurchaseBooks[0]?.id ?? "");
    setAffName("");
    setAffCode("");
    setAffCommissionPct("10");
    setAffMaxConversions("100");
    setAffExpiresAt("");
    setIsAffiliateDialogOpen(true);
  };

  const handleRegisterBank = async (e: FormEvent) => {
    e.preventDefault();
    setBankFormError(null);
    const presetObj = BANK_PRESETS.find((b) => b.code === bankPreset);
    const resolvedCode =
      bankPreset === "OTHER"
        ? customBankCode.trim().toUpperCase()
        : (presetObj?.code ?? "BCA");
    const resolvedName =
      bankPreset === "OTHER"
        ? customBankName.trim()
        : (presetObj?.name ?? "Bank Central Asia (BCA)");

    if (resolvedCode.length < 2 || resolvedName.length < 2) {
      setBankFormError("Kode dan nama bank wajib diisi.");
      return;
    }
    if (accountNumber.replace(/\D/g, "").length < 6) {
      setBankFormError("Nomor rekening minimal 6 digit angka.");
      return;
    }
    if (accountHolderName.trim().length < 3) {
      setBankFormError("Nama pemilik rekening minimal 3 karakter.");
      return;
    }

    try {
      await registerBankMutation.mutateAsync({
        ownerType,
        ownerId,
        bankCode: resolvedCode,
        bankName: resolvedName,
        accountNumber: accountNumber.trim(),
        accountHolderName: accountHolderName.trim(),
      });
      setIsBankDialogOpen(false);
      setAccountNumber("");
      setAccountHolderName("");
      setCustomBankCode("");
      setCustomBankName("");
      setFeedback({
        type: "success",
        text: "Rekening bank berhasil didaftarkan dan menunggu verifikasi tim keuangan.",
      });
    } catch (err) {
      setBankFormError(
        err instanceof ApiError
          ? err.message
          : "Gagal mendaftarkan rekening bank. Coba lagi.",
      );
    }
  };

  const handleCreatePayout = async (e: FormEvent) => {
    e.preventDefault();
    setPayoutFormError(null);
    const amountIdr = Number.parseInt(payoutAmountInput.trim(), 10);
    if (!selectedBankId) {
      setPayoutFormError("Pilih rekening bank terverifikasi terlebih dahulu.");
      return;
    }
    if (!Number.isFinite(amountIdr) || amountIdr < minPayout) {
      setPayoutFormError(`Nominal pencairan minimal ${formatIdr(minPayout)}.`);
      return;
    }
    if (amountIdr > availableBalance) {
      setPayoutFormError(
        `Nominal melebihi saldo siap tarik (${formatIdr(availableBalance)}).`,
      );
      return;
    }
    if (!payoutRequestIdRef.current) {
      payoutRequestIdRef.current = crypto.randomUUID();
    }

    try {
      await createPayoutMutation.mutateAsync({
        ownerType,
        ownerId,
        bankAccountId: selectedBankId,
        amountIdr,
        requestId: payoutRequestIdRef.current,
      });
      payoutRequestIdRef.current = null;
      setIsPayoutDialogOpen(false);
      setFeedback({
        type: "success",
        text: `Pengajuan pencairan ${formatIdr(amountIdr)} berhasil dikirim ke antrean keuangan.`,
      });
    } catch (err) {
      setPayoutFormError(
        err instanceof ApiError
          ? err.message
          : "Pengajuan pencairan gagal diproses. Coba lagi.",
      );
    }
  };

  const handleCreateAffiliate = async (e: FormEvent) => {
    e.preventDefault();
    setAffFormError(null);
    if (!affBookId) {
      setAffFormError("Pilih buku beli satuan yang ingin dipromosikan.");
      return;
    }
    const pct = Number.parseFloat(affCommissionPct);
    const maxConv = Number.parseInt(affMaxConversions, 10);
    if (!Number.isFinite(pct) || pct < 1 || pct > 50) {
      setAffFormError("Komisi afiliasi harus antara 1% hingga 50%.");
      return;
    }
    if (!Number.isFinite(maxConv) || maxConv < 1) {
      setAffFormError("Kuota maksimal minimal 1 transaksi.");
      return;
    }

    try {
      await createAffiliateMutation.mutateAsync({
        ownerType: ownerType === "author" ? "author" : "publisher",
        ownerId,
        bookId: affBookId,
        name: affName.trim(),
        code: affCode.trim().toUpperCase(),
        commissionBps: Math.round(pct * 100),
        maxConversions: maxConv,
        expiresAt: affExpiresAt ? new Date(affExpiresAt).toISOString() : null,
      });
      setIsAffiliateDialogOpen(false);
      setFeedback({
        type: "success",
        text: `Kampanye afiliasi ${affCode.trim().toUpperCase()} berhasil diaktifkan.`,
      });
    } catch (err) {
      setAffFormError(
        err instanceof ApiError
          ? err.message
          : "Gagal membuat kampanye afiliasi. Coba lagi.",
      );
    }
  };

  const handleCopyAffiliateUrl = async (
    code: string,
    bookSlug?: string | null,
  ) => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://anzabook.id";
    const targetPath = bookSlug ? `/books/${bookSlug}` : "/explore";
    const url = `${origin}${targetPath}?ref=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal menyalin tautan ke clipboard.",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--color-rule)] pb-4">
        <div className="space-y-1">
          <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">
            {heading}
          </h2>
          <p className="text-xs text-[var(--color-muted)] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        </div>

        {canManageFinance && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void overviewQuery.refetch()}
              disabled={overviewQuery.isFetching}
              className="min-h-11 px-3.5 text-xs border-[var(--color-rule)] cursor-pointer gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${overviewQuery.isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </Button>
            <Button
              type="button"
              onClick={openPayoutDialog}
              disabled={!canRequestPayout}
              className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer gap-1.5 disabled:cursor-not-allowed disabled:bg-[var(--color-paper-3)] disabled:text-[var(--color-muted)] disabled:border disabled:border-[var(--color-rule)] disabled:opacity-100"
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              <span>Ajukan Pencairan</span>
            </Button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            feedback.type === "error"
              ? "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-[var(--color-ink)]"
              : "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
            className="inline-flex min-h-11 min-w-11 -mr-2 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Wallet & Payout Section */}
      {!canManageFinance ? (
        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 text-xs text-[var(--color-muted)] flex items-start gap-3">
          <AlertCircle
            className="size-4 shrink-0 text-[var(--color-accent)] mt-0.5"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Akses saldo dompet, pendaftaran rekening bank, dan pencairan dana
            hanya tersedia untuk peran <strong>Pemilik</strong> atau{" "}
            <strong>Tim Keuangan</strong>. Anda tetap dapat mengelola kampanye
            afiliasi buku di bawah ini.
          </p>
        </div>
      ) : overviewQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : overviewQuery.isError || !overview ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-6 text-center space-y-3"
        >
          <p className="text-sm font-semibold text-[var(--color-ink)]">
            Gagal memuat data keuangan mitra.
          </p>
          <p className="text-xs text-[var(--color-muted)]">
            {overviewQuery.error instanceof ApiError
              ? overviewQuery.error.message
              : "Periksa koneksi Anda lalu coba lagi."}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void overviewQuery.refetch()}
            className="min-h-11 px-4 text-xs cursor-pointer"
          >
            Coba Lagi
          </Button>
        </div>
      ) : (
        <>
          {/* 3-Bucket Balance Strip */}
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/45 p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-ink)]">
                <span>Saldo Siap Tarik</span>
                <Wallet
                  className="size-4 text-[var(--color-accent)]"
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                  {formatIdr(overview.wallet.availableBalanceIdr)}
                </p>
                <p className="text-[11px] leading-snug text-[var(--color-ink-2)]">
                  Minimal pencairan {formatIdr(minPayout)} ke rekening
                  terverifikasi.
                </p>
              </div>
            </div>

            <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
                <span>Saldo Menunggu Kliring</span>
                <Clock className="size-4" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                  {formatIdr(overview.wallet.pendingEscrowIdr)}
                </p>
                <p className="text-[11px] leading-snug text-[var(--color-muted)]">
                  Otomatis siap tarik setelah H+
                  {overview.rates.escrowClearanceDaysBook} hari.
                </p>
              </div>
            </div>

            <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
                <span>Sedang Diproses</span>
                <ArrowDownToLine className="size-4" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                  {formatIdr(overview.wallet.heldForPayoutIdr)}
                </p>
                <p className="text-[11px] leading-snug text-[var(--color-muted)]">
                  Dalam antrean transfer oleh tim keuangan.
                </p>
              </div>
            </div>
          </div>

          {!canRequestPayout && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 text-xs text-[var(--color-muted)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle
                  className="size-4 shrink-0 text-[var(--color-accent)]"
                  aria-hidden="true"
                />
                <span>
                  {verifiedBanks.length === 0
                    ? "Tambahkan rekening bank dan tunggu verifikasi tim keuangan untuk mengaktifkan pencairan dana."
                    : `Saldo siap tarik minimal ${formatIdr(minPayout)} untuk mengajukan pencairan.`}
                </span>
              </div>
              {verifiedBanks.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setBankFormError(null);
                    setIsBankDialogOpen(true);
                  }}
                  className="min-h-10 px-3.5 text-xs border-[var(--color-rule)] cursor-pointer gap-1.5 shrink-0"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Tambah Rekening</span>
                </Button>
              )}
            </div>
          )}

          {/* Bank Accounts & Disbursement History */}
          <div className="grid gap-6 lg:grid-cols-2 items-start">
            {/* Rekening Bank */}
            <section className="space-y-3">
              <div className="flex min-h-10 items-center justify-between gap-2">
                <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
                  <Building2
                    className="size-4 text-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                  <span>
                    Rekening Bank Tujuan ({overview.bankAccounts.length})
                  </span>
                </h3>
                {verifiedBanks.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setBankFormError(null);
                      setIsBankDialogOpen(true);
                    }}
                    className="min-h-10 px-3.5 text-xs border-[var(--color-rule)] cursor-pointer gap-1.5"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Tambah</span>
                  </Button>
                )}
              </div>

              {overview.bankAccounts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
                  Belum ada rekening terdaftar.
                </div>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                  {overview.bankAccounts.map((bank) => {
                    const badge = formatBankStatus(bank.verificationStatus);
                    return (
                      <li key={bank.id} className="p-4 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-xs text-[var(--color-ink)]">
                            {bank.bankName}{" "}
                            <span className="font-mono text-[var(--color-muted)]">
                              ••••{bank.accountNumberLast4}
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-muted)]">
                          a.n. {bank.accountHolderName}
                        </p>
                        {bank.rejectionReason && (
                          <p className="text-[11px] text-[var(--color-error)]">
                            Catatan: {bank.rejectionReason}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Riwayat Pencairan */}
            <section className="space-y-3">
              <div className="flex min-h-10 items-center justify-between gap-2">
                <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
                  <ArrowDownToLine
                    className="size-4 text-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                  <span>Riwayat Pengajuan Pencairan</span>
                </h3>
              </div>

              {overview.disbursements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
                  Belum ada pengajuan pencairan dana.
                </div>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                  {overview.disbursements.map((wd) => {
                    const badge = formatDisbursementStatus(wd.status);
                    return (
                      <li key={wd.id} className="p-4 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold tabular-nums text-[var(--color-ink)]">
                            {formatIdr(wd.amountIdr)}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-muted)]">
                          {wd.bankName} ••••{wd.accountNumberLast4} (
                          {wd.accountHolderName})
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--color-muted)]">
                          <span>{formatDateTime(wd.createdAt)}</span>
                          {wd.referenceNumber && (
                            <span>Ref: {wd.referenceNumber}</span>
                          )}
                        </div>
                        {wd.rejectionReason && (
                          <p className="text-[11px] text-[var(--color-error)]">
                            Alasan ditolak: {wd.rejectionReason}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* Studio Book Affiliate Campaigns */}
      {supportsAffiliates && (
        <section className="space-y-3 border-t border-[var(--color-rule)] pt-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
                <Tag
                  className="size-4 text-[var(--color-accent)]"
                  aria-hidden="true"
                />
                <span>Kampanye Afiliasi Buku (Terkuota)</span>
              </h3>
              <p className="text-xs text-[var(--color-muted)] max-w-2xl leading-relaxed">
                Buat kode afiliasi dengan batas kuota untuk buku beli satuan
                Anda. Komisi afiliasi yang dibuat dari Studio dipotong langsung
                dari porsi penerbit/penulis tanpa memotong biaya platform.
              </p>
            </div>
            <Button
              type="button"
              onClick={openAffiliateDialog}
              disabled={singlePurchaseBooks.length === 0}
              className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer gap-1.5 disabled:opacity-50 shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Buat Kampanye Buku</span>
            </Button>
          </div>

          {singlePurchaseBooks.length === 0 && (
            <p className="text-xs text-[var(--color-muted)]">
              Terbitkan minimal satu buku dengan model{" "}
              <strong>Beli Satuan Digital</strong> untuk membuat kampanye
              afiliasi buku.
            </p>
          )}

          {affiliatesQuery.isLoading ? (
            <div className="h-24 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
          ) : (affiliatesQuery.data ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
              Belum ada kampanye afiliasi buku aktif.
            </div>
          ) : (
            <div className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
              {(affiliatesQuery.data ?? []).map((camp) => {
                const badge = formatCampaignStatus(camp.status);
                const pctUsed = Math.min(
                  100,
                  Math.round(
                    (camp.claimedConversions /
                      Math.max(camp.maxConversions, 1)) *
                      100,
                  ),
                );
                const isStudioFunded = camp.fundedBy === "studio";
                return (
                  <div
                    key={camp.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--color-ink)] bg-[var(--color-paper)] border border-[var(--color-rule)] rounded px-2 py-0.5">
                          {camp.code}
                        </span>
                        <span className="text-sm font-semibold text-[var(--color-ink)] truncate">
                          {camp.name}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--color-muted)]">
                        Buku: <strong>{camp.bookTitle ?? "Semua Buku"}</strong>{" "}
                        · Komisi {(camp.commissionBps / 100).toFixed(2)}% ·
                        Kuota{" "}
                        <span className="font-mono tabular-nums">
                          {camp.claimedConversions}/{camp.maxConversions}
                        </span>
                        {camp.expiresAt
                          ? ` · Berakhir ${formatDateTime(camp.expiresAt)}`
                          : ""}
                      </p>
                      <progress
                        value={camp.claimedConversions}
                        max={camp.maxConversions}
                        aria-label={`Kuota terpakai ${pctUsed}%`}
                        className="h-1.5 w-full max-w-xs overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[var(--color-paper-3)] [&::-webkit-progress-value]:bg-[var(--color-accent)] [&::-moz-progress-bar]:bg-[var(--color-accent)]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          void handleCopyAffiliateUrl(camp.code, camp.bookSlug)
                        }
                        className="min-h-11 px-3.5 text-xs border-[var(--color-rule)] cursor-pointer gap-1.5"
                      >
                        {copiedCode === camp.code ? (
                          <>
                            <Check
                              className="size-3.5 text-[var(--color-green)]"
                              aria-hidden="true"
                            />
                            <span>Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" aria-hidden="true" />
                            <span>Salin Tautan</span>
                          </>
                        )}
                      </Button>

                      {isStudioFunded &&
                        (camp.status === "active" ||
                          camp.status === "paused") && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={updateAffiliateMutation.isPending}
                            onClick={async () => {
                              try {
                                await updateAffiliateMutation.mutateAsync({
                                  id: camp.id,
                                  input: {
                                    ownerType:
                                      ownerType === "author"
                                        ? "author"
                                        : "publisher",
                                    ownerId,
                                    status:
                                      camp.status === "active"
                                        ? "paused"
                                        : "active",
                                  },
                                });
                              } catch (err) {
                                setFeedback({
                                  type: "error",
                                  text:
                                    err instanceof ApiError
                                      ? err.message
                                      : "Gagal memperbarui status kampanye.",
                                });
                              }
                            }}
                            className="min-h-11 px-3.5 text-xs border-[var(--color-rule)] cursor-pointer gap-1.5"
                          >
                            {camp.status === "active" ? (
                              <>
                                <Pause
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Jeda</span>
                              </>
                            ) : (
                              <>
                                <Play className="size-3.5" aria-hidden="true" />
                                <span>Aktifkan</span>
                              </>
                            )}
                          </Button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Paginated Ledger History */}
      {canManageFinance && overview && (
        <section className="space-y-3 border-t border-[var(--color-rule)] pt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-bold text-[var(--color-ink)]">
              Riwayat Mutasi Dompet ({overview.entriesMeta.total})
            </h3>
          </div>

          {overview.entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
              Belum ada mutasi tercatat di dompet ini.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] text-[11px] font-mono uppercase text-[var(--color-muted)]">
                    <th className="px-4 py-3 font-medium">Waktu</th>
                    <th className="px-4 py-3 font-medium">Jenis</th>
                    <th className="px-4 py-3 font-medium">Dompet</th>
                    <th className="px-4 py-3 font-medium">Catatan</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Nominal
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {overview.entries.map((entry) => {
                    const isPositive = entry.amountIdr >= 0;
                    return (
                      <tr key={entry.id}>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--color-muted)] whitespace-nowrap">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--color-ink)] whitespace-nowrap">
                          {formatEntryType(entry.entryType)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px]">
                            {formatBucketLabel(entry.bucket)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[var(--color-ink-2)] max-w-md">
                          <p className="truncate">{entry.note ?? "-"}</p>
                          {entry.bucket === "pending_escrow" &&
                            entry.releaseEligibleAt &&
                            !entry.releasedAt && (
                              <p className="text-[11px] font-mono text-[var(--color-muted)]">
                                Estimasi kliring:{" "}
                                {formatDateTime(entry.releaseEligibleAt)}
                              </p>
                            )}
                        </td>
                        <td
                          className={`px-4 py-3 font-mono font-semibold tabular-nums text-right whitespace-nowrap ${
                            isPositive
                              ? "text-[var(--color-green)]"
                              : "text-[var(--color-ink)]"
                          }`}
                        >
                          {isPositive ? "+" : ""}
                          {formatIdr(entry.amountIdr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {overview.entriesMeta.total > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
              <span className="font-mono tabular-nums">
                Menampilkan {entriesOffset + 1}-
                {Math.min(
                  entriesOffset + overview.entries.length,
                  overview.entriesMeta.total,
                )}{" "}
                dari {overview.entriesMeta.total}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={entriesOffset === 0}
                  onClick={() =>
                    setEntriesOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                  }
                  className="min-h-11 px-3.5 text-xs cursor-pointer"
                >
                  Sebelumnya
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!overview.entriesMeta.hasMore}
                  onClick={() => setEntriesOffset((prev) => prev + PAGE_SIZE)}
                  className="min-h-11 px-3.5 text-xs cursor-pointer"
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Dialog: Register Bank Account */}
      <dialog
        ref={bankDialogRef}
        aria-labelledby={bankTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setIsBankDialogOpen(false);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-[var(--color-ink)] shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleRegisterBank} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={bankTitleId} className="font-serif text-lg font-bold">
                Tambah Rekening Bank Tujuan
              </h3>
              <p className="text-xs text-[var(--color-muted)] mt-1">
                Nomor rekening disimpan terenkripsi dan diverifikasi oleh tim
                keuangan sebelum pencairan pertama.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsBankDialogOpen(false)}
              aria-label="Tutup dialog rekening"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {bankFormError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {bankFormError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="pf-bank-preset" className="text-xs font-semibold">
              Nama Bank
            </Label>
            <select
              id="pf-bank-preset"
              value={bankPreset}
              onChange={(e) => setBankPreset(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-[var(--color-ink)]"
            >
              {BANK_PRESETS.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>

          {bankPreset === "OTHER" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pf-bank-code" className="text-xs font-semibold">
                  Kode Bank
                </Label>
                <Input
                  id="pf-bank-code"
                  value={customBankCode}
                  onChange={(e) => setCustomBankCode(e.target.value)}
                  placeholder="Contoh: DANAMON"
                  className="min-h-11 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pf-bank-name" className="text-xs font-semibold">
                  Nama Lengkap Bank
                </Label>
                <Input
                  id="pf-bank-name"
                  value={customBankName}
                  onChange={(e) => setCustomBankName(e.target.value)}
                  placeholder="Bank Danamon Indonesia"
                  className="min-h-11 text-xs"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor="pf-account-number"
              className="text-xs font-semibold"
            >
              Nomor Rekening
            </Label>
            <Input
              id="pf-account-number"
              inputMode="numeric"
              value={accountNumber}
              onChange={(e) =>
                setAccountNumber(e.target.value.replace(/[^0-9\s-]/g, ""))
              }
              placeholder="Contoh: 1234567890"
              className="min-h-11 text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="pf-account-holder"
              className="text-xs font-semibold"
            >
              Nama Pemilik Rekening (sesuai buku tabungan)
            </Label>
            <Input
              id="pf-account-holder"
              value={accountHolderName}
              onChange={(e) => setAccountHolderName(e.target.value)}
              placeholder="PT Penerbit Nusantara atau Nama Lengkap"
              className="min-h-11 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setIsBankDialogOpen(false)}
              className="min-h-11 px-4 text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={registerBankMutation.isPending}
              className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] cursor-pointer"
            >
              {registerBankMutation.isPending
                ? "Menyimpan..."
                : "Daftarkan Rekening"}
            </Button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Request Payout */}
      <dialog
        ref={payoutDialogRef}
        aria-labelledby={payoutTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setIsPayoutDialogOpen(false);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-[var(--color-ink)] shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleCreatePayout} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={payoutTitleId} className="font-serif text-lg font-bold">
                Ajukan Pencairan Dana
              </h3>
              <p className="text-xs text-[var(--color-muted)] mt-1">
                Saldo siap tarik saat ini:{" "}
                <strong className="font-mono text-[var(--color-ink)]">
                  {formatIdr(availableBalance)}
                </strong>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsPayoutDialogOpen(false)}
              aria-label="Tutup dialog pencairan"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {payoutFormError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {payoutFormError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="pf-wd-bank" className="text-xs font-semibold">
              Rekening Tujuan (Terverifikasi)
            </Label>
            <select
              id="pf-wd-bank"
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-[var(--color-ink)]"
            >
              {verifiedBanks.map((bank) => (
                <option key={bank.id} value={bank.id}>
                  {bank.bankName} ••••{bank.accountNumberLast4} —{" "}
                  {bank.accountHolderName}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="pf-wd-amount" className="text-xs font-semibold">
                Nominal Pencairan (IDR)
              </Label>
              <button
                type="button"
                onClick={() => setPayoutAmountInput(String(availableBalance))}
                className="text-[11px] font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
              >
                Tarik Semua
              </button>
            </div>
            <Input
              id="pf-wd-amount"
              inputMode="numeric"
              value={payoutAmountInput}
              onChange={(e) =>
                setPayoutAmountInput(e.target.value.replace(/[^0-9]/g, ""))
              }
              className="min-h-11 text-xs font-mono"
            />
            <p className="text-[11px] text-[var(--color-muted)]">
              Minimal penarikan {formatIdr(minPayout)}. Saldo akan ditahan
              sementara hingga transfer selesai diverifikasi.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setIsPayoutDialogOpen(false)}
              className="min-h-11 px-4 text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={createPayoutMutation.isPending}
              className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] cursor-pointer"
            >
              {createPayoutMutation.isPending
                ? "Mengirim..."
                : "Kirim Pengajuan"}
            </Button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Create Studio Book Affiliate Campaign */}
      <dialog
        ref={affiliateDialogRef}
        aria-labelledby={affiliateTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setIsAffiliateDialogOpen(false);
        }}
        className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-[var(--color-ink)] shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleCreateAffiliate} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3
                id={affiliateTitleId}
                className="font-serif text-lg font-bold"
              >
                Buat Kampanye Afiliasi Buku
              </h3>
              <p className="text-xs text-[var(--color-muted)] mt-1">
                Komisi dibayarkan dari porsi studio dan berhenti otomatis saat
                kuota terpenuhi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAffiliateDialogOpen(false)}
              aria-label="Tutup dialog kampanye"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {affFormError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {affFormError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="pf-aff-book" className="text-xs font-semibold">
              Buku Target (Beli Satuan)
            </Label>
            <select
              id="pf-aff-book"
              value={affBookId}
              onChange={(e) => setAffBookId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-[var(--color-ink)]"
            >
              {singlePurchaseBooks.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pf-aff-name" className="text-xs font-semibold">
                Nama Kampanye
              </Label>
              <Input
                id="pf-aff-name"
                value={affName}
                onChange={(e) => setAffName(e.target.value)}
                placeholder="Promo Peluncuran Mei"
                className="min-h-11 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pf-aff-code" className="text-xs font-semibold">
                Kode Tautan (?ref=)
              </Label>
              <Input
                id="pf-aff-code"
                value={affCode}
                onChange={(e) =>
                  setAffCode(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                  )
                }
                placeholder="PROMO_MEI"
                className="min-h-11 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pf-aff-pct" className="text-xs font-semibold">
                Komisi Afiliasi (%)
              </Label>
              <Input
                id="pf-aff-pct"
                type="number"
                min={1}
                max={50}
                step="0.5"
                value={affCommissionPct}
                onChange={(e) => setAffCommissionPct(e.target.value)}
                className="min-h-11 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pf-aff-quota" className="text-xs font-semibold">
                Batas Kuota Transaksi
              </Label>
              <Input
                id="pf-aff-quota"
                type="number"
                min={1}
                max={100000}
                value={affMaxConversions}
                onChange={(e) => setAffMaxConversions(e.target.value)}
                className="min-h-11 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pf-aff-expires" className="text-xs font-semibold">
              Batas Waktu Berakhir (Opsional)
            </Label>
            <Input
              id="pf-aff-expires"
              type="datetime-local"
              value={affExpiresAt}
              onChange={(e) => setAffExpiresAt(e.target.value)}
              className="min-h-11 text-xs font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setIsAffiliateDialogOpen(false)}
              className="min-h-11 px-4 text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={createAffiliateMutation.isPending}
              className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] cursor-pointer"
            >
              {createAffiliateMutation.isPending
                ? "Membuat..."
                : "Aktifkan Kampanye"}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
