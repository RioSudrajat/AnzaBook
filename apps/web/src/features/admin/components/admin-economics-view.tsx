import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Plus, Save, Tag, X } from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type { AffiliateCampaignDto } from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminAffiliateCampaigns,
  useAdminEconomicConfig,
  useCreateAdminAffiliateCampaign,
  useUpdateAdminAffiliateCampaign,
  useUpdateAdminEconomicConfig,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

function bpsToPercent(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(iso: string | null): string {
  if (!iso) return "Tanpa batas";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function getErr(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Gagal memproses perubahan.";
}

type AdminEconomicsViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminEconomicsView({
  currentUserRole,
}: AdminEconomicsViewProps) {
  const canManage =
    roleHasPermission(currentUserRole, { economics: ["manage-fees"] }) ||
    roleHasPermission(currentUserRole, { economics: ["manage-affiliates"] });
  const configQuery = useAdminEconomicConfig();
  const updateConfigMutation = useUpdateAdminEconomicConfig();
  const createCampaignMutation = useCreateAdminAffiliateCampaign();
  const updateCampaignMutation = useUpdateAdminAffiliateCampaign();

  const [subTab, setSubTab] = useState<"config" | "affiliates">("config");
  const [offset, setOffset] = useState(0);
  const campaignsQuery = useAdminAffiliateCampaigns({ limit: 25, offset });

  // Config form state (overrides on top of server config; null = use latest server value)
  const [formOverrides, setFormOverrides] = useState<{
    nakamaFeePct?: string;
    singleFeePct?: string;
    eventFeePct?: string;
    clearanceDays?: string;
    minPayout?: string;
    makerChecker?: string;
  }>({});
  const cfg = configQuery.data;
  const nakamaFeePct =
    formOverrides.nakamaFeePct ??
    (cfg ? String(cfg.nakamaPlatformFeeBps / 100) : "45");
  const singleFeePct =
    formOverrides.singleFeePct ??
    (cfg ? String(cfg.singlePurchasePlatformFeeBps / 100) : "15");
  const eventFeePct =
    formOverrides.eventFeePct ??
    (cfg ? String(cfg.paidEventPlatformFeeBps / 100) : "5");
  const clearanceDays =
    formOverrides.clearanceDays ??
    (cfg ? String(cfg.escrowClearanceDaysBook) : "3");
  const minPayout =
    formOverrides.minPayout ?? (cfg ? String(cfg.minPayoutAmountIdr) : "50000");
  const makerChecker =
    formOverrides.makerChecker ??
    (cfg ? String(cfg.makerCheckerThresholdIdr) : "5000000");

  const setNakamaFeePct = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, nakamaFeePct: v }));
  const setSingleFeePct = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, singleFeePct: v }));
  const setEventFeePct = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, eventFeePct: v }));
  const setClearanceDays = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, clearanceDays: v }));
  const setMinPayout = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, minPayout: v }));
  const setMakerChecker = (v: string) =>
    setFormOverrides((prev) => ({ ...prev, makerChecker: v }));

  const [configReason, setConfigReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create campaign dialog
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [campName, setCampName] = useState("");
  const [campCode, setCampCode] = useState("");
  const [campScope, setCampScope] = useState<"nakama" | "book">("nakama");
  const [campCommPct, setCampCommPct] = useState("10");
  const [campQuota, setCampQuota] = useState("100");
  const [campReason, setCampReason] = useState("");
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (showCreateDialog) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [showCreateDialog]);

  const parsedNakamaPct = Number.parseFloat(nakamaFeePct) || 0;
  const creatorPoolPct = Math.max(0, 100 - parsedNakamaPct);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (configReason.trim().length < 5) {
      setErrorMsg("Alasan perubahan konfigurasi wajib minimal 5 karakter.");
      return;
    }
    try {
      await updateConfigMutation.mutateAsync({
        nakamaPlatformFeeBps: Math.round(parsedNakamaPct * 100),
        singlePurchasePlatformFeeBps: Math.round(
          (Number.parseFloat(singleFeePct) || 0) * 100,
        ),
        paidEventPlatformFeeBps: Math.round(
          (Number.parseFloat(eventFeePct) || 0) * 100,
        ),
        defaultPhygitalCodeFeeIdr:
          configQuery.data?.defaultPhygitalCodeFeeIdr ?? 2500,
        escrowClearanceDaysBook: Number.parseInt(clearanceDays, 10) || 3,
        minPayoutAmountIdr: Number.parseInt(minPayout, 10) || 50000,
        makerCheckerThresholdIdr: Number.parseInt(makerChecker, 10) || 5000000,
        reason: configReason.trim(),
      });
      setConfigReason("");
      setFormOverrides({});
      setFeedback(
        "Konfigurasi tarif ekonomi versi baru berhasil disimpan dan dicatat ke Log Audit.",
      );
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await createCampaignMutation.mutateAsync({
        name: campName.trim(),
        code: campCode.trim().toUpperCase(),
        scope: campScope,
        commissionBps: Math.round((Number.parseFloat(campCommPct) || 0) * 100),
        maxConversions: Number.parseInt(campQuota, 10) || 100,
        reason: campReason.trim(),
      });
      setShowCreateDialog(false);
      setCampName("");
      setCampCode("");
      setCampReason("");
      setFeedback("Kampanye afiliasi berkuota berhasil dibuat.");
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const handleToggleCampaignStatus = useCallback(
    async (row: AffiliateCampaignDto) => {
      setErrorMsg(null);
      setFeedback(null);
      const nextStatus = row.status === "active" ? "paused" : "active";
      try {
        await updateCampaignMutation.mutateAsync({
          campaignId: row.id,
          input: {
            status: nextStatus,
            reason:
              nextStatus === "paused"
                ? `Menjeda kampanye ${row.code}`
                : `Mengaktifkan kembali kampanye ${row.code}`,
          },
        });
        setFeedback(
          `Status kampanye ${row.code} diubah menjadi ${nextStatus === "active" ? "Aktif" : "Dijeda"}.`,
        );
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [updateCampaignMutation],
  );

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AffiliateCampaignDto>>
  >(
    () => [
      {
        id: "name",
        header: "Kampanye & Kode",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {row.code} ·{" "}
              {row.scope === "nakama" ? "Langganan Nakama" : "Buku Satuan"}
            </p>
          </div>
        ),
      },
      {
        id: "commission",
        header: "Komisi",
        align: "right",
        numeric: true,
        render: (row) => bpsToPercent(row.commissionBps),
      },
      {
        id: "quota",
        header: "Kuota Terpakai",
        align: "right",
        numeric: true,
        render: (row) => `${row.claimedConversions} / ${row.maxConversions}`,
      },
      {
        id: "expires",
        header: "Berlaku s.d.",
        render: (row) => (
          <span className="text-xs text-muted-foreground">
            {formatDate(row.expiresAt)}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
              row.status === "active"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : row.status === "paused"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-[var(--color-rule)] bg-muted text-muted-foreground"
            }`}
          >
            {row.status}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && (row.status === "active" || row.status === "paused") ? (
            <button
              type="button"
              disabled={updateCampaignMutation.isPending}
              onClick={() => void handleToggleCampaignStatus(row)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              {row.status === "active" ? (
                <>
                  <Pause className="size-3.5" aria-hidden="true" />
                  Jeda
                </>
              ) : (
                <>
                  <Play className="size-3.5" aria-hidden="true" />
                  Aktifkan
                </>
              )}
            </button>
          ) : null,
      },
    ],
    [canManage, handleToggleCampaignStatus, updateCampaignMutation.isPending],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Ekonomi &amp; Afiliasi
          </h2>
          <p className="text-sm text-muted-foreground">
            Atur porsi tarif platform dinamis dan kelola kampanye afiliasi
            berkuota secara transparan.
          </p>
        </div>

        {subTab === "affiliates" && canManage && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowCreateDialog(true);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 cursor-pointer shrink-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            Buat Kampanye Afiliasi
          </button>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorMsg && !showCreateDialog && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Bagian Ekonomi dan Afiliasi"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--color-rule)] pb-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "config"}
          onClick={() => setSubTab("config")}
          className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
            subTab === "config"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Tarif Platform Dinamis
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "affiliates"}
          onClick={() => setSubTab("affiliates")}
          className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
            subTab === "affiliates"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Kampanye Afiliasi Berkuota
        </button>
      </div>

      {subTab === "config" ? (
        <form onSubmit={handleSaveConfig} className="space-y-4 max-w-3xl">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="nakama-fee"
                className="block text-xs font-semibold text-foreground"
              >
                Porsi Platform Langganan Nakama (%)
              </label>
              <input
                id="nakama-fee"
                type="number"
                step="0.5"
                min={0}
                max={90}
                disabled={!canManage}
                value={nakamaFeePct}
                onChange={(e) => setNakamaFeePct(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
              <p className="text-xs text-muted-foreground">
                Creator Pool otomatis:{" "}
                <strong className="font-mono text-foreground">
                  {creatorPoolPct.toFixed(1)}%
                </strong>{" "}
                dari omzet bersih di luar pajak.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="single-fee"
                className="block text-xs font-semibold text-foreground"
              >
                Fee Platform Buku Digital Satuan (%)
              </label>
              <input
                id="single-fee"
                type="number"
                step="0.5"
                min={0}
                max={90}
                disabled={!canManage}
                value={singleFeePct}
                onChange={(e) => setSingleFeePct(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
              <p className="text-xs text-muted-foreground">
                Biaya QRIS/VA ditanggung dari porsi fee platform ini.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="event-fee"
                className="block text-xs font-semibold text-foreground"
              >
                Fee Platform Tiket Acara Berbayar (%)
              </label>
              <input
                id="event-fee"
                type="number"
                step="0.5"
                min={0}
                max={50}
                disabled={!canManage}
                value={eventFeePct}
                onChange={(e) => setEventFeePct(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="clearance-days"
                className="block text-xs font-semibold text-foreground"
              >
                Masa Kliring Escrow Buku Satuan (Hari)
              </label>
              <input
                id="clearance-days"
                type="number"
                min={0}
                max={30}
                disabled={!canManage}
                value={clearanceDays}
                onChange={(e) => setClearanceDays(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
              <p className="text-xs text-muted-foreground">
                Bawaan: H+3 setelah pembayaran sukses sebelum siap tarik.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="min-payout"
                className="block text-xs font-semibold text-foreground"
              >
                Minimum Penarikan Dana / WD (IDR)
              </label>
              <input
                id="min-payout"
                type="number"
                min={10000}
                step={5000}
                disabled={!canManage}
                value={minPayout}
                onChange={(e) => setMinPayout(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
              <p className="text-xs text-muted-foreground font-mono tabular-nums">
                {formatIdr(Number.parseInt(minPayout, 10) || 0)}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-2">
              <label
                htmlFor="maker-checker"
                className="block text-xs font-semibold text-foreground"
              >
                Ambang Persetujuan Berlapis WD (IDR)
              </label>
              <input
                id="maker-checker"
                type="number"
                min={100000}
                step={100000}
                disabled={!canManage}
                value={makerChecker}
                onChange={(e) => setMakerChecker(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
              />
              <p className="text-xs text-muted-foreground font-mono tabular-nums">
                {formatIdr(Number.parseInt(makerChecker, 10) || 0)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 text-xs text-muted-foreground flex items-start gap-2.5">
            <Tag className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Pengaturan tarif kode cetak fisik (Phygital) saat ini ditangguhkan
              sampai alur cetak mandiri di Studio Penerbit diaktifkan.
            </p>
          </div>

          {canManage && (
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <label
                htmlFor="config-reason"
                className="block text-xs font-semibold text-foreground"
              >
                Catatan perubahan (wajib untuk Log Audit)
              </label>
              <textarea
                id="config-reason"
                rows={2}
                required
                minLength={5}
                value={configReason}
                onChange={(e) => setConfigReason(e.target.value)}
                placeholder="Contoh: Penyesuaian fee buku satuan sesuai keputusan rapat Q4..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
              <button
                type="submit"
                disabled={updateConfigMutation.isPending}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <Save className="size-4" aria-hidden="true" />
                {updateConfigMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Versi Tarif Baru"}
              </button>
            </div>
          )}
        </form>
      ) : (
        <AdminDataTable
          caption="Daftar kampanye afiliasi berkuota"
          columns={columns}
          rows={campaignsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={campaignsQuery.isLoading}
          emptyTitle="Belum ada kampanye afiliasi"
          emptyDescription="Buat kampanye afiliasi berkuota untuk promo langganan Nakama atau buku tertentu."
          pagination={
            campaignsQuery.data
              ? {
                  total: campaignsQuery.data.meta.total,
                  limit: campaignsQuery.data.meta.limit,
                  offset: campaignsQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setShowCreateDialog(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setShowCreateDialog(false);
        }}
        className="m-auto w-[min(92vw,460px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleCreateCampaign} className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-serif text-lg font-bold">
              Buat Kampanye Afiliasi Berkuota
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateDialog(false)}
              aria-label="Tutup dialog"
              className="p-1 cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="camp-name"
                className="block text-xs font-semibold mb-1"
              >
                Nama Kampanye
              </label>
              <input
                id="camp-name"
                required
                minLength={3}
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="Promo Literasi Akhir Tahun"
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="camp-code"
                  className="block text-xs font-semibold mb-1"
                >
                  Kode Unik
                </label>
                <input
                  id="camp-code"
                  required
                  minLength={3}
                  value={campCode}
                  onChange={(e) => setCampCode(e.target.value.toUpperCase())}
                  placeholder="NAKAMA2026"
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono uppercase"
                />
              </div>

              <div>
                <label
                  htmlFor="camp-scope"
                  className="block text-xs font-semibold mb-1"
                >
                  Lingkup
                </label>
                <select
                  id="camp-scope"
                  value={campScope}
                  onChange={(e) =>
                    setCampScope(e.target.value as "nakama" | "book")
                  }
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
                >
                  <option value="nakama">Langganan Nakama</option>
                  <option value="book">Buku Satuan</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="camp-comm"
                  className="block text-xs font-semibold mb-1"
                >
                  Komisi (%)
                </label>
                <input
                  id="camp-comm"
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={50}
                  required
                  value={campCommPct}
                  onChange={(e) => setCampCommPct(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="camp-quota"
                  className="block text-xs font-semibold mb-1"
                >
                  Kuota Maksimal
                </label>
                <input
                  id="camp-quota"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={campQuota}
                  onChange={(e) => setCampQuota(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="camp-reason"
                className="block text-xs font-semibold mb-1"
              >
                Catatan Audit
              </label>
              <textarea
                id="camp-reason"
                rows={2}
                required
                minLength={5}
                value={campReason}
                onChange={(e) => setCampReason(e.target.value)}
                placeholder="Alasan pembukaan kampanye afiliasi..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateDialog(false)}
              className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={createCampaignMutation.isPending}
              className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer disabled:opacity-50"
            >
              {createCampaignMutation.isPending
                ? "Menyimpan..."
                : "Buat Kampanye"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
