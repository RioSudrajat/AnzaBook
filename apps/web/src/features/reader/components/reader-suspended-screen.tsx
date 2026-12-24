import { useState, type ReactNode } from "react";
import type { ReaderDrmStatusDto } from "@starter/shared/types";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

type ReaderSuspendedScreenProps = {
  readerDrmStatus: ReaderDrmStatusDto | undefined;
  isSubmittingAppeal: boolean;
  onSubmitAppeal: (appealMessage: string) => Promise<unknown>;
  onCheckStatus: () => Promise<void> | void;
  backLink: ReactNode;
};

/** Full-screen DRM suspension notice with appeal submission and status refresh. */
export function ReaderSuspendedScreen({
  readerDrmStatus,
  isSubmittingAppeal,
  onSubmitAppeal,
  onCheckStatus,
  backLink,
}: ReaderSuspendedScreenProps) {
  const [appealMessageInput, setAppealMessageInput] = useState("");
  const [appealFeedback, setAppealFeedback] = useState<string | null>(null);

  const suspension = readerDrmStatus?.latestSuspension ?? null;
  const status = readerDrmStatus?.status ?? "suspended";
  const canAppeal = status === "suspended" || status === "rejected";
  const statusText =
    status === "appeal_pending"
      ? "Peninjauan Diajukan"
      : status === "rejected"
        ? "Peninjauan Ditolak"
        : "Pembekuan Aktif";

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center px-4 py-12"
    >
      <section
        aria-labelledby="drm-suspended-title"
        className="w-full rounded-[10px] border border-border bg-card overflow-hidden"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
          <Brand asLink={false} size="sm" />
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-destructive tabular-nums">
            <span
              className="size-1.5 shrink-0 rounded-full bg-destructive"
              aria-hidden="true"
            />
            {statusText}
          </span>
        </header>

        <div className="p-6 sm:p-7 space-y-6 text-left">
          <div className="space-y-2.5 border-b border-border/70 pb-5 text-center">
            <h1
              id="drm-suspended-title"
              className="font-serif text-2xl font-semibold tracking-tight text-foreground"
            >
              Akses Baca Dibekukan Sementara
            </h1>
            <p className="mx-auto max-w-md text-sm text-muted-foreground leading-relaxed">
              Sistem keamanan DRM mendeteksi{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {suspension?.triggerCount ?? 7} /{" "}
                {readerDrmStatus?.strikeLimit ?? 7} pelanggaran prioritas tinggi
              </strong>{" "}
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                (siklus ke-{suspension?.cycleNumber ?? 1})
              </span>
              . Akses baca ditahan sementara untuk melindungi hak cipta penulis
              dan penerbit.
            </p>
          </div>

          {suspension?.reviewNote && (
            <div className="border-l-2 border-destructive pl-3.5 py-0.5 text-xs space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground block">
                Catatan Admin
              </span>
              <p className="text-foreground leading-relaxed">
                {suspension.reviewNote}
              </p>
            </div>
          )}

          {status === "appeal_pending" ? (
            <div className="rounded-lg border border-border/80 bg-muted/30 p-3 text-xs space-y-1.5">
              <p className="font-semibold text-foreground">
                Permintaan Peninjauan Terkirim
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Tim Admin AnzaBook sedang meninjau laporan Anda. Klik periksa
                status setelah Admin menyetujui pemulihan akses baca.
              </p>
              {suspension?.appealMessage && (
                <p className="pt-1 italic text-muted-foreground">
                  &ldquo;{suspension.appealMessage}&rdquo;
                </p>
              )}
            </div>
          ) : canAppeal ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAppealFeedback(null);
                try {
                  await onSubmitAppeal(appealMessageInput.trim());
                  setAppealMessageInput("");
                  setAppealFeedback(
                    "Permintaan peninjauan berhasil dikirim ke Admin.",
                  );
                } catch (err) {
                  setAppealFeedback(
                    err instanceof Error
                      ? err.message
                      : "Gagal mengirim permintaan peninjauan.",
                  );
                }
              }}
              className="space-y-3"
            >
              <label
                htmlFor="drm-appeal-message"
                className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                Ajukan Peninjauan Akses ke Admin
              </label>
              <textarea
                id="drm-appeal-message"
                aria-label="Alasan Peninjauan Akses"
                value={appealMessageInput}
                onChange={(e) => setAppealMessageInput(e.target.value)}
                minLength={10}
                maxLength={1000}
                required
                rows={3}
                placeholder="Jelaskan kronologi aktivitas Anda agar Admin dapat meninjau pemulihan akses baca..."
                className="w-full resize-none rounded-[6px] border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
              {appealFeedback && (
                <p className="text-xs text-muted-foreground">
                  {appealFeedback}
                </p>
              )}
              <Button
                type="submit"
                disabled={
                  isSubmittingAppeal || appealMessageInput.trim().length < 10
                }
                className="w-full min-h-11 font-mono text-xs bg-[var(--color-accent)] text-[var(--color-accent-ink)] font-semibold hover:brightness-105 disabled:bg-[var(--color-accent)]/45 disabled:text-[var(--color-accent-ink)]/80 disabled:opacity-100"
              >
                {isSubmittingAppeal ? "Mengirim..." : "Ajukan Peninjauan Akses"}
              </Button>
            </form>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-6 py-3.5">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 font-mono text-xs"
            onClick={() => void onCheckStatus()}
          >
            Periksa Status Akses
          </Button>
          {backLink}
        </footer>
      </section>
    </main>
  );
}
