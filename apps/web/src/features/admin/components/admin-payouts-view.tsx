import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AdminRoyaltyAllocationRowDto,
  AdminWalletAccountDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminCashReconciliation,
  useAdminPayoutBanks,
  useAdminPayoutDisbursements,
  useAdminRoyaltyPreview,
  useAdminWalletAccounts,
  useAdminWalletEntries,
  useLockAdminRoyaltyPeriod,
  useProcessAdminPayoutDisbursement,
  useReleaseAdminMaturedEscrow,
  useVerifyAdminPayoutBank,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

type PayoutSubTab = "royalties" | "wallets" | "banks" | "disbursements";

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function defaultPeriodMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getErr(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Gagal memproses tindakan keuangan.";
}

type AdminPayoutsViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminPayoutsView({ currentUserRole }: AdminPayoutsViewProps) {
  const canManage = roleHasPermission(currentUserRole, { finance: ["manage"] });
  const [subTab, setSubTab] = useState<PayoutSubTab>("royalties");
  const [periodMonth, setPeriodMonth] = useState(defaultPeriodMonth);
  const [selectedWalletId, setSelectedWalletId] = useState<string>("");
  const [walletOffset, setWalletOffset] = useState(0);
  const [wdOffset, setWdOffset] = useState(0);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Dialog states
  const [showLockDialog, setShowLockDialog] = useState(false);
  const [lockReason, setLockReason] = useState("");
  const [wdTarget, setWdTarget] = useState<{
    row: AdminPayoutDisbursementDto;
    action: "approve" | "complete" | "reject";
  } | null>(null);
  const [wdRefNumber, setWdRefNumber] = useState("");
  const [wdReason, setWdReason] = useState("");
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const reconQuery = useAdminCashReconciliation();
  const royaltyQuery = useAdminRoyaltyPreview(periodMonth);
  const walletsQuery = useAdminWalletAccounts({
    limit: 25,
    offset: walletOffset,
  });
  const walletEntriesQuery = useAdminWalletEntries(selectedWalletId);
  const banksQuery = useAdminPayoutBanks();
  const disbursementsQuery = useAdminPayoutDisbursements({
    limit: 25,
    offset: wdOffset,
  });

  const lockRoyaltyMutation = useLockAdminRoyaltyPeriod();
  const releaseEscrowMutation = useReleaseAdminMaturedEscrow();
  const verifyBankMutation = useVerifyAdminPayoutBank();
  const processWdMutation = useProcessAdminPayoutDisbursement();

  const dialogOpen = showLockDialog || Boolean(wdTarget);
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (dialogOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [dialogOpen]);

  const handleReleaseEscrow = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await releaseEscrowMutation.mutateAsync();
      setFeedback(
        `Kliring selesai: ${res.releasedEntriesCount} entri (${formatIdr(res.releasedAmountIdr)}) dipindahkan ke saldo siap tarik.`,
      );
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const handleLockRoyalty = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await lockRoyaltyMutation.mutateAsync({
        periodMonth,
        reason: lockReason.trim(),
      });
      setShowLockDialog(false);
      setLockReason("");
      setFeedback(
        `Periode royalti ${periodMonth} berhasil dikunci dan saldo mitra langsung dikreditkan.`,
      );
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const handleVerifyBank = useCallback(
    async (
      bank: AdminPayoutBankAccountDto,
      status: "verified" | "rejected",
    ) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await verifyBankMutation.mutateAsync({
          bankId: bank.id,
          input: {
            status,
            reason:
              status === "verified"
                ? `Verifikasi rekening ${bank.bankName} ****${bank.accountNumberLast4}`
                : `Penolakan verifikasi rekening ${bank.bankName} ****${bank.accountNumberLast4}`,
          },
        });
        setFeedback(
          `Rekening ${bank.bankName} ****${bank.accountNumberLast4} ditandai ${status === "verified" ? "Terverifikasi" : "Ditolak"}.`,
        );
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [verifyBankMutation],
  );

  const handleProcessWd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wdTarget) return;
    setErrorMsg(null);
    try {
      await processWdMutation.mutateAsync({
        disbursementId: wdTarget.row.id,
        input: {
          action: wdTarget.action,
          referenceNumber:
            wdTarget.action === "complete" ? wdRefNumber.trim() : undefined,
          reason: wdReason.trim(),
        },
      });
      setWdTarget(null);
      setWdRefNumber("");
      setWdReason("");
      setFeedback("Status pencairan dana berhasil diperbarui.");
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const royaltyColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminRoyaltyAllocationRowDto>>
  >(
    () => [
      {
        id: "recipient",
        header: "Penerima Royalti",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">
              {row.recipientLabel}
            </p>
            <p className="text-xs text-muted-foreground capitalize">
              {row.recipientType === "publisher" ? "Penerbit Mitra" : "Penulis"}
            </p>
          </div>
        ),
      },
      {
        id: "minutes",
        header: "Menit Baca Valid",
        align: "right",
        numeric: true,
        render: (row) => row.validMinutesRecipient.toLocaleString("id-ID"),
      },
      {
        id: "share",
        header: "Porsi",
        align: "right",
        numeric: true,
        render: (row) => `${row.sharePercent}%`,
      },
      {
        id: "amount",
        header: "Hak Royalti",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.nakamaShareIdr),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
            {row.status}
          </span>
        ),
      },
    ],
    [],
  );

  const walletColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminWalletAccountDto>>
  >(
    () => [
      {
        id: "owner",
        header: "Entitas Dompet",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">
              {row.ownerLabel || row.ownerId}
            </p>
            <p className="text-xs text-muted-foreground">{row.ownerType}</p>
          </div>
        ),
      },
      {
        id: "pending",
        header: "Pending Escrow",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.pendingEscrowIdr),
      },
      {
        id: "available",
        header: "Saldo Siap Tarik",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-semibold text-foreground">
            {formatIdr(row.availableBalanceIdr)}
          </span>
        ),
      },
      {
        id: "held",
        header: "Tertahan WD",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.heldForPayoutIdr),
      },
    ],
    [],
  );

  const bankColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPayoutBankAccountDto>>
  >(
    () => [
      {
        id: "owner",
        header: "Mitra & Bank",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">
              {row.ownerLabel || row.ownerId}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.bankName} · ****{row.accountNumberLast4} · a.n.{" "}
              {row.accountHolderName}
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
            {row.verificationStatus}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && row.verificationStatus === "pending" ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={verifyBankMutation.isPending}
                onClick={() => void handleVerifyBank(row, "verified")}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Verifikasi
              </button>
              <button
                type="button"
                disabled={verifyBankMutation.isPending}
                onClick={() => void handleVerifyBank(row, "rejected")}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Tolak
              </button>
            </div>
          ) : null,
      },
    ],
    [canManage, handleVerifyBank, verifyBankMutation.isPending],
  );

  const wdColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPayoutDisbursementDto>>
  >(
    () => [
      {
        id: "partner",
        header: "Penerima & Rekening",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">
              {row.walletOwnerLabel || row.walletAccountId}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.bankName} ****{row.accountNumberLast4} · a.n.{" "}
              {row.accountHolderName}
            </p>
          </div>
        ),
      },
      {
        id: "amount",
        header: "Nominal WD",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.amountIdr),
      },
      {
        id: "status",
        header: "Status & Ref",
        render: (row) => (
          <div>
            <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
              {row.status}
            </span>
            {row.referenceNumber && (
              <p className="font-mono text-[11px] text-muted-foreground mt-0.5">
                Ref: {row.referenceNumber}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage &&
          (row.status === "pending" || row.status === "approved") ? (
            <div className="inline-flex items-center gap-1.5">
              {row.status === "pending" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setWdReason("");
                    setWdTarget({ row, action: "approve" });
                  }}
                  className="min-h-8 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-semibold cursor-pointer"
                >
                  Setujui
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setWdRefNumber("");
                  setWdReason("");
                  setWdTarget({ row, action: "complete" });
                }}
                className="min-h-8 rounded-lg bg-foreground px-2.5 text-xs font-semibold text-background cursor-pointer"
              >
                Selesaikan Transfer
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setWdReason("");
                  setWdTarget({ row, action: "reject" });
                }}
                className="min-h-8 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
              >
                Tolak
              </button>
            </div>
          ) : null,
      },
    ],
    [canManage],
  );

  const recon = reconQuery.data;
  const royalty = royaltyQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Escrow, Royalti &amp; Pencairan WD
          </h2>
          <p className="text-sm text-muted-foreground">
            Kelola bagi hasil Nakama Pool bulanan, buku besar escrow mitra,
            verifikasi rekening, dan antrean pencairan dana.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            disabled={releaseEscrowMutation.isPending}
            onClick={() => void handleReleaseEscrow()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Jalankan Kliring Escrow Jatuh Tempo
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

      {errorMsg && !dialogOpen && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Rekonsiliasi Kas */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: "Total Rekonsiliasi Kas",
            value: recon ? formatIdr(recon.totalCustodyIdr) : "-",
          },
          {
            label: "Pendapatan Platform",
            value: recon ? formatIdr(recon.platformRevenueIdr) : "-",
          },
          {
            label: "Pending Escrow Mitra",
            value: recon ? formatIdr(recon.partnerPendingEscrowIdr) : "-",
          },
          {
            label: "Siap Tarik Mitra",
            value: recon ? formatIdr(recon.partnerAvailableBalanceIdr) : "-",
          },
          {
            label: "Sedang Diproses WD",
            value: recon ? formatIdr(recon.partnerHeldForPayoutIdr) : "-",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4"
          >
            <p className="text-xs text-muted-foreground">{card.label}</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-foreground">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* 4 Sub-Tabs */}
      <div
        role="tablist"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--color-rule)] pb-1"
      >
        {(
          [
            { id: "royalties", label: "Periode Nakama Pool" },
            { id: "wallets", label: "Buku Besar Escrow" },
            { id: "banks", label: "Rekening Bank Mitra" },
            { id: "disbursements", label: "Antrean Pencairan WD" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              subTab === tab.id
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === "royalties" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label
                  htmlFor="royalty-month"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Periode Bulan
                </label>
                <input
                  id="royalty-month"
                  type="month"
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  className="mt-1 min-h-9 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-mono"
                />
              </div>
              {royalty && (
                <div className="text-xs space-y-0.5">
                  <p className="text-muted-foreground">
                    Omzet Bersih Nakama:{" "}
                    <strong className="font-mono text-foreground">
                      {formatIdr(royalty.netNakamaRevenueIdr)}
                    </strong>
                  </p>
                  <p className="text-muted-foreground">
                    Creator Pool ({(10000 - royalty.nakamaPlatformFeeBps) / 100}
                    %):{" "}
                    <strong className="font-mono text-foreground">
                      {formatIdr(royalty.creatorPoolIdr)}
                    </strong>{" "}
                    · Menit Valid:{" "}
                    <strong className="font-mono text-foreground">
                      {royalty.validMinutesPlatform.toLocaleString("id-ID")}
                    </strong>
                  </p>
                </div>
              )}
            </div>

            {royalty &&
              (royalty.isLocked ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  Periode Terkunci
                </span>
              ) : (
                canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setLockReason("");
                      setShowLockDialog(true);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background cursor-pointer"
                  >
                    <Lock className="size-3.5" aria-hidden="true" />
                    Kunci &amp; Kreditkan Periode
                  </button>
                )
              ))}
          </div>

          <AdminDataTable
            caption="Rincian alokasi Nakama Pool per penerima"
            columns={royaltyColumns}
            rows={royalty?.allocations ?? []}
            getRowKey={(row) => row.recipientKey}
            isLoading={royaltyQuery.isLoading}
            emptyTitle="Belum ada menit baca valid pada periode ini"
            emptyDescription="Pilih bulan lain atau tunggu pembaca menyelesaikan sesi baca valid."
          />
        </div>
      )}

      {subTab === "wallets" && (
        <div className="space-y-4">
          <AdminDataTable
            caption="Daftar dompet escrow mitra"
            columns={walletColumns}
            rows={walletsQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={walletsQuery.isLoading}
            emptyTitle="Belum ada dompet tercatat"
            onRowClick={(row) => setSelectedWalletId(row.id)}
            pagination={
              walletsQuery.data
                ? {
                    total: walletsQuery.data.meta.total,
                    limit: walletsQuery.data.meta.limit,
                    offset: walletsQuery.data.meta.offset,
                    onOffsetChange: setWalletOffset,
                  }
                : undefined
            }
          />

          {selectedWalletId && (
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  Riwayat Mutasi Dompet Terpilih
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedWalletId("")}
                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              {walletEntriesQuery.isLoading ? (
                <p className="text-xs text-muted-foreground">
                  Memuat mutasi...
                </p>
              ) : (walletEntriesQuery.data?.length ?? 0) === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada mutasi pada dompet ini.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] text-xs">
                  {walletEntriesQuery.data?.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div>
                        <p className="font-medium text-foreground">
                          {entry.entryType} ({entry.bucket})
                        </p>
                        {entry.note && (
                          <p className="text-muted-foreground">{entry.note}</p>
                        )}
                      </div>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          entry.amountIdr >= 0
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-red-700 dark:text-red-300"
                        }`}
                      >
                        {entry.amountIdr >= 0 ? "+" : ""}
                        {formatIdr(entry.amountIdr)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === "banks" && (
        <AdminDataTable
          caption="Daftar rekening bank mitra"
          columns={bankColumns}
          rows={banksQuery.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={banksQuery.isLoading}
          emptyTitle="Belum ada rekening bank terdaftar"
          emptyDescription="Rekening bank mitra yang didaftarkan dari Studio akan muncul di sini."
        />
      )}

      {subTab === "disbursements" && (
        <AdminDataTable
          caption="Antrean pencairan dana WD"
          columns={wdColumns}
          rows={disbursementsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={disbursementsQuery.isLoading}
          emptyTitle="Belum ada pengajuan pencairan dana"
          pagination={
            disbursementsQuery.data
              ? {
                  total: disbursementsQuery.data.meta.total,
                  limit: disbursementsQuery.data.meta.limit,
                  offset: disbursementsQuery.data.meta.offset,
                  onOffsetChange: setWdOffset,
                }
              : undefined
          }
        />
      )}

      {/* Native Dialog */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setShowLockDialog(false);
          setWdTarget(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setShowLockDialog(false);
            setWdTarget(null);
          }
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {showLockDialog && (
          <form onSubmit={handleLockRoyalty} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              Kunci Periode Royalti {periodMonth}
            </h3>
            <p className="text-xs text-muted-foreground">
              Setelah dikunci, alokasi royalti bulan ini bersifat final dan
              langsung dikreditkan ke saldo siap tarik masing-masing mitra.
            </p>
            <div>
              <label
                htmlFor="lock-reason"
                className="block text-xs font-semibold mb-1"
              >
                Catatan penguncian (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="lock-reason"
                rows={3}
                required
                minLength={5}
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                placeholder="Contoh: Tutup buku royalti bulanan sesuai verifikasi keuangan..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
            </div>
            {errorMsg && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLockDialog(false)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={lockRoyaltyMutation.isPending}
                className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer disabled:opacity-50"
              >
                {lockRoyaltyMutation.isPending
                  ? "Mengunci..."
                  : "Kunci Periode"}
              </button>
            </div>
          </form>
        )}

        {wdTarget && (
          <form onSubmit={handleProcessWd} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              {wdTarget.action === "approve" && "Setujui Pengajuan WD"}
              {wdTarget.action === "complete" && "Selesaikan Transfer WD"}
              {wdTarget.action === "reject" && "Tolak Pengajuan WD"}
            </h3>
            <p className="text-xs text-muted-foreground">
              Nominal:{" "}
              <strong className="font-mono text-foreground">
                {formatIdr(wdTarget.row.amountIdr)}
              </strong>{" "}
              ke {wdTarget.row.bankName} ****{wdTarget.row.accountNumberLast4}.
            </p>

            {wdTarget.action === "complete" && (
              <div>
                <label
                  htmlFor="wd-ref"
                  className="block text-xs font-semibold mb-1"
                >
                  Nomor Referensi Transfer Bank (wajib)
                </label>
                <input
                  id="wd-ref"
                  required
                  minLength={3}
                  value={wdRefNumber}
                  onChange={(e) => setWdRefNumber(e.target.value)}
                  placeholder="Contoh: TRF-BCA-20261206-001"
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="wd-reason"
                className="block text-xs font-semibold mb-1"
              >
                Catatan Audit (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="wd-reason"
                rows={2}
                required
                minLength={5}
                value={wdReason}
                onChange={(e) => setWdReason(e.target.value)}
                placeholder="Tuliskan keterangan persetujuan atau bukti transfer..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWdTarget(null)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={processWdMutation.isPending}
                className={`min-h-10 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  wdTarget.action === "reject"
                    ? "bg-red-600 text-white"
                    : "bg-foreground text-background"
                }`}
              >
                {processWdMutation.isPending ? "Memproses..." : "Simpan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
