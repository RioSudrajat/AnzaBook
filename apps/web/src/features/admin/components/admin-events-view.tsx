import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Flag, Search, X, XCircle } from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminEventReportRowDto,
  AdminEventRowDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminEventReports,
  useAdminEvents,
  useModerateAdminEvent,
  useResolveAdminEventReport,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

type AdminEventsViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminEventsView({ currentUserRole }: AdminEventsViewProps) {
  const canManage = roleHasPermission(currentUserRole, {
    events: ["manage-any"],
  });

  const [subTab, setSubTab] = useState<"events" | "reports">("events");
  const [eventStatus, setEventStatus] = useState("all");
  const [reportStatus, setReportStatus] = useState<
    "all" | "open" | "resolved" | "dismissed"
  >("open");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [eventAction, setEventAction] = useState<{
    row: AdminEventRowDto;
    status: "published" | "canceled";
  } | null>(null);
  const [reportAction, setReportAction] = useState<{
    row: AdminEventReportRowDto;
    status: "resolved" | "dismissed";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [cancelEventOnResolve, setCancelEventOnResolve] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const eventsQuery = useAdminEvents({
    status: eventStatus === "all" ? undefined : eventStatus,
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const reportsQuery = useAdminEventReports({
    status: reportStatus,
    limit: 25,
    offset,
  });

  const moderateEventMutation = useModerateAdminEvent();
  const resolveReportMutation = useResolveAdminEventReport();

  const dialogOpen = Boolean(eventAction || reportAction);
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (dialogOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [dialogOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (eventAction) {
        await moderateEventMutation.mutateAsync({
          eventId: eventAction.row.id,
          input: { status: eventAction.status, reason: reason.trim() },
        });
        setFeedback(
          `Acara "${eventAction.row.title}" diubah menjadi ${eventAction.status === "published" ? "Tayang" : "Dibatalkan"}.`,
        );
        setEventAction(null);
      } else if (reportAction) {
        await resolveReportMutation.mutateAsync({
          reportId: reportAction.row.id,
          input: {
            status: reportAction.status,
            cancelEvent:
              reportAction.status === "resolved" && cancelEventOnResolve,
            resolutionNote: reason.trim(),
          },
        });
        setFeedback("Laporan acara berhasil ditindaklanjuti.");
        setReportAction(null);
      }
      setReason("");
      setCancelEventOnResolve(false);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Gagal memproses tindakan acara.",
      );
    }
  };

  const eventColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminEventRowDto>>
  >(
    () => [
      {
        id: "title",
        header: "Acara & Penyelenggara",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.title}</p>
            <p className="text-xs text-muted-foreground">
              {row.calendarName} · {row.format} · {row.locationCity || "Daring"}
            </p>
          </div>
        ),
      },
      {
        id: "schedule",
        header: "Jadwal",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTime(row.startAt)}
          </span>
        ),
      },
      {
        id: "rsvp",
        header: "RSVP / Hadir",
        align: "right",
        numeric: true,
        render: (row) => `${row.rsvpCount} / ${row.checkinCount}`,
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
              {row.status}
            </span>
            {row.openReportsCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
                <Flag className="size-3" aria-hidden="true" />
                {row.openReportsCount}
              </span>
            )}
          </div>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <div className="inline-flex items-center gap-1.5">
              {row.status !== "published" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setEventAction({ row, status: "published" });
                  }}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Tayangkan
                </button>
              )}
              {row.status !== "canceled" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setEventAction({ row, status: "canceled" });
                  }}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Batalkan
                </button>
              )}
            </div>
          ) : null,
      },
    ],
    [canManage],
  );

  const reportColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminEventReportRowDto>>
  >(
    () => [
      {
        id: "event",
        header: "Acara & Pelapor",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.eventTitle}</p>
            <p className="text-xs text-muted-foreground">
              Pelapor: {row.reporterName} ({row.reporterEmail})
            </p>
          </div>
        ),
      },
      {
        id: "reason",
        header: "Alasan Laporan",
        render: (row) => (
          <p className="text-xs text-foreground max-w-xs line-clamp-2">
            {row.reason}
          </p>
        ),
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
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && row.status === "open" ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setCancelEventOnResolve(false);
                  setReportAction({ row, status: "resolved" });
                }}
                className="min-h-8 rounded-lg bg-foreground px-2.5 text-xs font-semibold text-background cursor-pointer"
              >
                Tindak Lanjuti
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setReportAction({ row, status: "dismissed" });
                }}
                className="min-h-8 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium cursor-pointer"
              >
                Abaikan
              </button>
            </div>
          ) : null,
      },
    ],
    [canManage],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Agenda &amp; Laporan Acara
          </h2>
          <p className="text-sm text-muted-foreground">
            Awasi acara komunitas lintas penyelenggara dan tindak lanjuti
            laporan penyalahgunaan dari pembaca.
          </p>
        </div>

        {subTab === "events" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedSearch(searchInput.trim());
              setOffset(0);
            }}
            className="flex gap-2"
          >
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari acara atau kota..."
                aria-label="Cari acara"
                className="min-h-10 w-56 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-3 text-xs"
              />
            </div>
            <button
              type="submit"
              className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
            >
              Cari
            </button>
          </form>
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-1">
        <div role="tablist" className="flex items-center gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "events"}
            onClick={() => {
              setSubTab("events");
              setOffset(0);
            }}
            className={`min-h-10 rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              subTab === "events"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Direktori &amp; Kurasi Acara
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "reports"}
            onClick={() => {
              setSubTab("reports");
              setOffset(0);
            }}
            className={`min-h-10 rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              subTab === "reports"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Kotak Masuk Laporan Acara
          </button>
        </div>

        {subTab === "events" ? (
          <select
            aria-label="Filter status acara"
            value={eventStatus}
            onChange={(e) => {
              setEventStatus(e.target.value);
              setOffset(0);
            }}
            className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
          >
            <option value="all">Semua Status</option>
            <option value="pending_review">Menunggu Kurasi</option>
            <option value="published">Tayang</option>
            <option value="canceled">Dibatalkan</option>
          </select>
        ) : (
          <select
            aria-label="Filter status laporan"
            value={reportStatus}
            onChange={(e) => {
              setReportStatus(e.target.value as typeof reportStatus);
              setOffset(0);
            }}
            className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
          >
            <option value="open">Terbuka</option>
            <option value="resolved">Diselesaikan</option>
            <option value="dismissed">Diabaikan</option>
            <option value="all">Semua</option>
          </select>
        )}
      </div>

      {subTab === "events" ? (
        <AdminDataTable
          caption="Direktori acara komunitas"
          columns={eventColumns}
          rows={eventsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={eventsQuery.isLoading}
          emptyTitle="Belum ada acara yang cocok"
          pagination={
            eventsQuery.data
              ? {
                  total: eventsQuery.data.meta.total,
                  limit: eventsQuery.data.meta.limit,
                  offset: eventsQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      ) : (
        <AdminDataTable
          caption="Daftar laporan penyalahgunaan acara"
          columns={reportColumns}
          rows={reportsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={reportsQuery.isLoading}
          emptyTitle="Tidak ada laporan acara"
          pagination={
            reportsQuery.data
              ? {
                  total: reportsQuery.data.meta.total,
                  limit: reportsQuery.data.meta.limit,
                  offset: reportsQuery.data.meta.offset,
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
          setEventAction(null);
          setReportAction(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setEventAction(null);
            setReportAction(null);
          }
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {dialogOpen && (
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              {eventAction
                ? eventAction.status === "published"
                  ? "Tayangkan Acara"
                  : "Batalkan Acara"
                : reportAction?.status === "resolved"
                  ? "Selesaikan Laporan Acara"
                  : "Abaikan Laporan Acara"}
            </h3>

            {reportAction?.status === "resolved" && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cancelEventOnResolve}
                  onChange={(e) => setCancelEventOnResolve(e.target.checked)}
                />
                Sekaligus batalkan acara ini (status menjadi canceled)
              </label>
            )}

            <div>
              <label
                htmlFor="event-reason"
                className="block text-xs font-semibold mb-1"
              >
                Catatan resolusi / audit (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="event-reason"
                rows={3}
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tuliskan dasar keputusan moderasi..."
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
                onClick={() => {
                  setEventAction(null);
                  setReportAction(null);
                }}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
