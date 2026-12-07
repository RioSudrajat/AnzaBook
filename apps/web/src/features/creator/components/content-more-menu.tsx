import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Ban,
  Check,
  Flag,
  Link2,
  Loader2,
  MoreHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type { CreatorReportReason } from "@starter/shared/validators/creator";
import { useBlockUserAccount, useCreateCreatorReport } from "../hooks";

const REPORT_REASONS: ReadonlyArray<{
  value: CreatorReportReason;
  label: string;
}> = [
  { value: "spam", label: "Spam atau penipuan" },
  { value: "harassment", label: "Ujaran kebencian atau pelecehan" },
  { value: "spoiler", label: "Spoiler tanpa peringatan" },
  { value: "inappropriate", label: "Konten tidak pantas" },
];

type ContentMoreMenuProps = {
  targetType: "post" | "reply" | "quote" | "session";
  targetId: string;
  authorId: string;
  authorLabel: string;
  isOwner: boolean;
  isSignedIn: boolean;
  sharePath: string;
  onDelete?: () => Promise<void> | void;
  onBlocked?: () => void;
  onRequireSignIn?: () => void;
};

export function ContentMoreMenu({
  targetType,
  targetId,
  authorId,
  authorLabel,
  isOwner,
  isSignedIn,
  sharePath,
  onDelete,
  onBlocked,
  onRequireSignIn,
}: ContentMoreMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"delete" | "block" | null>(
    null,
  );
  const [reportOpen, setReportOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);

  const blockMutation = useBlockUserAccount();

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (confirmAction) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [confirmAction]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  const handleCopy = () => {
    try {
      const url = new URL(sharePath, window.location.origin).toString();
      void navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
        setMenuOpen(false);
      }, 900);
    } catch {
      setMenuOpen(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDelete();
      setConfirmAction(null);
      setMenuOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleBlock = async () => {
    if (!isSignedIn) {
      setConfirmAction(null);
      onRequireSignIn?.();
      return;
    }
    await blockMutation.mutateAsync(authorId);
    setConfirmAction(null);
    setStatusMessage(`${authorLabel} diblokir.`);
    onBlocked?.();
  };

  const handleOpenReport = () => {
    setMenuOpen(false);
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    setReportOpen(true);
  };

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="Opsi lainnya"
        onClick={() => {
          if (!menuOpen && triggerRef.current) {
            const rect = triggerRef.current.getBoundingClientRect();
            setOpenUpward(window.innerHeight - rect.bottom < 200);
          }
          setMenuOpen((prev) => !prev);
        }}
        className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>

      {statusMessage && (
        <span className="sr-only" role="status">
          {statusMessage}
        </span>
      )}

      {menuOpen && (
        <div
          role="menu"
          className={`absolute right-0 z-50 w-52 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1.5 shadow-xl ${
            openUpward ? "bottom-full mb-1" : "top-full mt-1"
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleCopy}
            className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-muted/70 cursor-pointer"
          >
            <span>{copied ? "Tautan disalin" : "Salin tautan"}</span>
            {copied ? (
              <Check className="size-4 text-emerald-600" aria-hidden="true" />
            ) : (
              <Link2
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            )}
          </button>

          <hr className="my-1 border-[var(--color-rule)]" />

          {isOwner ? (
            <button
              type="button"
              role="menuitem"
              disabled={isDeleting}
              onClick={() => {
                setMenuOpen(false);
                setConfirmAction("delete");
              }}
              className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer disabled:opacity-50"
            >
              <span>
                {targetType === "post"
                  ? "Hapus postingan"
                  : targetType === "quote"
                    ? "Tarik kutipan dari feed"
                    : targetType === "session"
                      ? "Tarik sesi dari feed"
                      : "Hapus balasan"}
              </span>
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={blockMutation.isPending}
                onClick={() => {
                  setMenuOpen(false);
                  if (!isSignedIn) {
                    onRequireSignIn?.();
                    return;
                  }
                  setConfirmAction("block");
                }}
                className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer disabled:opacity-50"
              >
                <span className="truncate">Blokir {authorLabel}</span>
                <Ban className="size-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenReport}
                className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <span>Laporkan</span>
                <Flag className="size-4 shrink-0" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}

      <dialog
        ref={confirmDialogRef}
        aria-label={
          confirmAction === "block"
            ? `Konfirmasi blokir ${authorLabel}`
            : "Konfirmasi hapus konten"
        }
        onCancel={(e) => {
          e.preventDefault();
          setConfirmAction(null);
        }}
        onClick={(e) => {
          if (e.target === confirmDialogRef.current) setConfirmAction(null);
        }}
        className="m-auto w-[min(92vw,24rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 text-foreground shadow-2xl backdrop:bg-black/55"
      >
        {confirmAction === "delete" ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif text-base font-bold">
                {targetType === "post"
                  ? "Hapus postingan ini?"
                  : targetType === "quote"
                    ? "Tarik kutipan dari beranda?"
                    : targetType === "session"
                      ? "Tarik sesi baca dari beranda?"
                      : "Hapus balasan ini?"}
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {targetType === "quote" || targetType === "session"
                  ? "Postingan akan ditarik dari beranda publik, sedangkan catatan bacaan pribadi Anda tetap aman."
                  : "Tindakan ini tidak dapat dibatalkan setelah dihapus."}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={isDeleting}
                className="min-h-10 rounded-full border border-[var(--color-rule)] px-4 text-xs font-semibold hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleDelete()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-destructive px-4 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {isDeleting && (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {targetType === "quote" || targetType === "session"
                    ? "Ya, Tarik"
                    : "Ya, Hapus"}
                </span>
              </button>
            </div>
          </div>
        ) : confirmAction === "block" ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif text-base font-bold">
                Blokir {authorLabel}?
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Postingan dan balasan dari {authorLabel} akan disembunyikan dari
                beranda Anda, dan hubungan mengikuti akan dilepas. Anda dapat
                membuka blokir kapan saja di Pengaturan Akun.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={blockMutation.isPending}
                className="min-h-10 rounded-full border border-[var(--color-rule)] px-4 text-xs font-semibold hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={blockMutation.isPending}
                onClick={() => void handleBlock()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-destructive px-4 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {blockMutation.isPending && (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                <span>Ya, Blokir</span>
              </button>
            </div>
          </div>
        ) : null}
      </dialog>

      {reportOpen && (
        <ReportContentDialog
          targetType={targetType}
          targetId={targetId}
          onClose={() => setReportOpen(false)}
          onSubmitted={() => {
            setReportOpen(false);
            setStatusMessage("Laporan terkirim.");
          }}
        />
      )}
    </div>
  );
}

function ReportContentDialog({
  targetType,
  targetId,
  onClose,
  onSubmitted,
}: {
  targetType: "post" | "reply" | "quote" | "session";
  targetId: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reportMutation = useCreateCreatorReport();
  const [reason, setReason] = useState<CreatorReportReason>("spam");
  const [details, setDetails] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await reportMutation.mutateAsync({
      targetType,
      targetId,
      reason,
      details: details.trim() || null,
    });
    setSubmitted(true);
    window.setTimeout(() => onSubmitted(), 900);
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      {submitted ? (
        <div className="py-6 text-center space-y-2">
          <Check
            className="mx-auto size-8 text-emerald-600"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold">Laporan berhasil dikirim</p>
          <p className="text-xs text-muted-foreground">
            Tim moderasi AnzaBook akan meninjau laporan Anda.
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Laporkan{" "}
              {targetType === "reply"
                ? "balasan"
                : targetType === "quote"
                  ? "kutipan"
                  : targetType === "session"
                    ? "sesi baca"
                    : "postingan"}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            {REPORT_REASONS.map((item) => (
              <label
                key={item.value}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                  reason === item.value
                    ? "border-foreground bg-[var(--color-paper)] font-semibold"
                    : "border-[var(--color-rule)] hover:bg-muted/50"
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item.value}
                  checked={reason === item.value}
                  onChange={() => setReason(item.value)}
                  className="accent-[var(--color-accent)]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Catatan tambahan (opsional)…"
            className="block w-full resize-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs outline-none focus:border-foreground/40"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-full px-4 text-xs font-medium text-muted-foreground hover:bg-muted cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={reportMutation.isPending}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-destructive px-4 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {reportMutation.isPending && (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>Kirim laporan</span>
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
