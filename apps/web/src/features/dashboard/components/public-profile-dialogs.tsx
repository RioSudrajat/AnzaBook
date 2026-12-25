import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, CalendarDays, Check, Copy, Loader2, X } from "lucide-react";
import type { SocialProfileDto } from "@starter/shared/types";
import type { UserReportReason } from "@starter/shared/validators/creator";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { useCreateUserReport } from "@/features/creator/hooks";
import { drawQrCodeToCanvas } from "@/features/share/qr-canvas";
import { cn } from "@/lib/utils";

function useModalDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return ref;
}

function isOutsideDialog(
  dialog: HTMLDialogElement | null,
  e: React.PointerEvent<HTMLDialogElement>,
) {
  if (!dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

const DIALOG_SHELL_CLASS =
  "m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[var(--color-rule)] bg-[var(--color-sheet)] p-0 text-[var(--color-ink)] shadow-[var(--shadow-lift)] backdrop:bg-black/55 backdrop:backdrop-blur-xs overscroll-contain";

function formatJoinDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(parsed);
}

export function UserProfileQrDialog({
  open,
  onClose,
  name,
  username,
  avatarUrl,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  username: string;
  avatarUrl?: string | null;
}) {
  const dialogRef = useModalDialog(open);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pressedOutsideRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleId = useId();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle",
  );

  const profileUrl = useMemo(() => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://avens.my.id";
    return new URL(`/u/${encodeURIComponent(username)}`, origin).toString();
  }, [username]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const size = 220;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasRef.current.width = size * dpr;
    canvasRef.current.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawQrCodeToCanvas(ctx, profileUrl, 0, 0, size, {
      borderColor: "rgba(19, 17, 15, 0.12)",
      radius: 14,
    });
  }, [open, profileUrl]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
    copyTimerRef.current = setTimeout(() => setCopyStatus("idle"), 2000);
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current =
          e.target === dialogRef.current &&
          isOutsideDialog(dialogRef.current, e);
      }}
      onPointerUp={(e) => {
        if (
          pressedOutsideRef.current &&
          e.target === dialogRef.current &&
          isOutsideDialog(dialogRef.current, e)
        ) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className={DIALOG_SHELL_CLASS}
    >
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <EntityAvatar
              src={avatarUrl}
              name={name}
              size="md"
              shape="circle"
            />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-serif text-base font-bold truncate text-[var(--color-ink)]"
              >
                Kode QR {name}
              </h2>
              <p className="font-mono text-xs text-[var(--color-muted)] truncate">
                @{username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kode QR"
            className="inline-flex size-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex justify-center">
          <canvas
            ref={canvasRef}
            style={{ width: 220, height: 220 }}
            role="img"
            aria-label={`Kode QR menuju profil @${username}`}
            className="block rounded-2xl"
          />
        </div>

        <p className="text-center text-xs text-[var(--color-muted)]">
          Pindai untuk membuka profil ini langsung di AnzaBook.
        </p>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className={cn(
            "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
            copyStatus === "copied"
              ? "border-[var(--color-green)]/50 bg-[var(--color-green-soft)] text-[var(--color-ink)]"
              : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)]",
          )}
        >
          {copyStatus === "copied" ? (
            <>
              <Check
                className="size-4 text-[var(--color-green)]"
                aria-hidden="true"
              />
              <span>Tautan tersalin</span>
            </>
          ) : (
            <>
              <Copy className="size-4" aria-hidden="true" />
              <span>
                {copyStatus === "error"
                  ? "Gagal menyalin tautan"
                  : "Salin tautan profil"}
              </span>
            </>
          )}
        </button>
      </div>
    </dialog>
  );
}

export function AboutProfileDialog({
  open,
  onClose,
  profile,
}: {
  open: boolean;
  onClose: () => void;
  profile: SocialProfileDto;
}) {
  const dialogRef = useModalDialog(open);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const isVerifiedAuthor = profile.authorStatus === "verified";
  const publishers = profile.managedPublishers ?? [];
  const communities = profile.managedCommunities ?? [];

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current =
          e.target === dialogRef.current &&
          isOutsideDialog(dialogRef.current, e);
      }}
      onPointerUp={(e) => {
        if (
          pressedOutsideRef.current &&
          e.target === dialogRef.current &&
          isOutsideDialog(dialogRef.current, e)
        ) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className={DIALOG_SHELL_CLASS}
    >
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h2
            id={titleId}
            className="font-serif text-lg font-bold text-[var(--color-ink)]"
          >
            Tentang profil ini
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup informasi profil"
            className="inline-flex size-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <EntityAvatar
            src={profile.image}
            name={profile.name}
            size="lg"
            shape="circle"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="font-serif text-base font-bold truncate text-[var(--color-ink)]">
                {profile.name}
              </p>
              {isVerifiedAuthor && (
                <VerifiedBadge entityType="author" size="sm" />
              )}
            </div>
            {profile.username && (
              <p className="font-mono text-xs text-[var(--color-muted)] truncate">
                @{profile.username}
              </p>
            )}
            <p className="text-xs text-[var(--color-ink-2)] mt-0.5">
              {isVerifiedAuthor ? "Penulis Resmi AnzaBook" : "Pembaca AnzaBook"}
            </p>
          </div>
        </div>

        <dl className="divide-y divide-[var(--color-rule)] border-y border-[var(--color-rule)] text-xs">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="flex items-center gap-2 text-[var(--color-muted)]">
              <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
              <span>Bergabung sejak</span>
            </dt>
            <dd className="font-medium text-[var(--color-ink)]">
              {formatJoinDate(profile.createdAt)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="flex items-center gap-2 text-[var(--color-muted)]">
              <BookOpen className="size-4 shrink-0" aria-hidden="true" />
              <span>Buku selesai dibaca</span>
            </dt>
            <dd className="font-medium tabular-nums text-[var(--color-ink)]">
              {profile.booksCompletedCount ?? 0}
            </dd>
          </div>
          {(profile.booksPublishedCount ?? 0) > 0 && (
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="flex items-center gap-2 text-[var(--color-muted)]">
                <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                <span>Karya terbit</span>
              </dt>
              <dd className="font-medium tabular-nums text-[var(--color-ink)]">
                {profile.booksPublishedCount}
              </dd>
            </div>
          )}
        </dl>

        {(publishers.length > 0 || communities.length > 0) && (
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              Afiliasi
            </p>
            <ul className="space-y-1.5">
              {publishers.map((p) => (
                <li key={p.id}>
                  <Link
                    to="/p/$slug"
                    params={{ slug: p.slug }}
                    onClick={onClose}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs hover:bg-[var(--color-paper-3)] transition-colors"
                  >
                    <EntityAvatar
                      src={p.logoUrl}
                      name={p.name}
                      size="xs"
                      shape="rounded"
                      fit="contain"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[var(--color-ink)]">
                        {p.name}
                      </span>
                      <span className="block font-mono text-[11px] text-[var(--color-muted)]">
                        Penerbit
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
              {communities.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/c/$slug"
                    params={{ slug: c.slug }}
                    onClick={onClose}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs hover:bg-[var(--color-paper-3)] transition-colors"
                  >
                    <EntityAvatar
                      src={c.avatarUrl}
                      name={c.name}
                      size="xs"
                      shape="rounded"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[var(--color-ink)]">
                        {c.name}
                      </span>
                      <span className="block font-mono text-[11px] text-[var(--color-muted)]">
                        Komunitas
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </dialog>
  );
}

export function BlockUserConfirmDialog({
  open,
  isBlocked,
  targetLabel,
  isPending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  isBlocked: boolean;
  targetLabel: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useModalDialog(open);
  const titleId = useId();

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onCancel();
      }}
      className={DIALOG_SHELL_CLASS}
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <h2 id={titleId} className="font-serif text-base font-bold">
            {isBlocked
              ? `Buka blokir ${targetLabel}?`
              : `Blokir ${targetLabel}?`}
          </h2>
          <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
            {isBlocked
              ? `Postingan dan balasan dari ${targetLabel} akan kembali dapat muncul di beranda Anda.`
              : `Postingan dan balasan dari ${targetLabel} akan disembunyikan dari beranda Anda, dan hubungan mengikuti akan dilepas. Anda dapat membuka blokir kapan saja di Pengaturan Akun.`}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50",
              isBlocked
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                : "bg-destructive text-white hover:opacity-90",
            )}
          >
            {isPending && (
              <Loader2
                className="size-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>{isBlocked ? "Ya, Buka Blokir" : "Ya, Blokir"}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

const USER_REPORT_REASONS: ReadonlyArray<{
  value: UserReportReason;
  label: string;
}> = [
  { value: "spam", label: "Spam atau penipuan" },
  { value: "harassment", label: "Ujaran kebencian atau pelecehan" },
  { value: "impersonation", label: "Penyamaran identitas" },
  { value: "inappropriate", label: "Perilaku atau profil tidak pantas" },
];

export function ReportUserDialog({
  open,
  targetUserId,
  targetLabel,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  targetUserId: string;
  targetLabel: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const dialogRef = useModalDialog(open);
  const titleId = useId();
  const reportMutation = useCreateUserReport();
  const [reason, setReason] = useState<UserReportReason>("spam");
  const [details, setDetails] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!open) return null;

  const handleClose = () => {
    setSubmitted(false);
    setDetails("");
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    try {
      await reportMutation.mutateAsync({
        userId: targetUserId,
        input: {
          reason,
          details: details.trim() || null,
        },
      });
      setSubmitted(true);
      timerRef.current = setTimeout(() => {
        setSubmitted(false);
        setDetails("");
        onSubmitted();
      }, 900);
    } catch {
      setErrorMsg("Gagal mengirim laporan. Coba lagi.");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className={DIALOG_SHELL_CLASS}
    >
      <div className="p-5 sm:p-6">
        {submitted ? (
          <div className="py-6 text-center space-y-2">
            <Check
              className="mx-auto size-8 text-[var(--color-green)]"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold">Laporan terkirim</p>
            <p className="text-xs text-[var(--color-muted)]">
              Tim moderasi AnzaBook akan meninjau laporan Anda.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2
                id={titleId}
                className="font-serif text-base font-bold truncate text-[var(--color-ink)]"
              >
                Laporkan {targetLabel}
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Tutup dialog laporan"
                className="inline-flex size-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1.5">
              {USER_REPORT_REASONS.map((item) => (
                <label
                  key={item.value}
                  className={cn(
                    "flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors",
                    reason === item.value
                      ? "border-[var(--color-ink)] bg-[var(--color-paper)] font-semibold"
                      : "border-[var(--color-rule)] hover:bg-[var(--color-paper-3)]/60",
                  )}
                >
                  <input
                    type="radio"
                    name="user-report-reason"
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
              aria-label="Catatan tambahan laporan"
              className="block w-full resize-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs text-[var(--color-ink)] outline-none focus-visible:border-[var(--color-ink)]/50"
            />

            {errorMsg && (
              <p role="alert" className="text-xs text-destructive">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={reportMutation.isPending}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-destructive px-4 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {reportMutation.isPending && (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                <span>Kirim laporan</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
