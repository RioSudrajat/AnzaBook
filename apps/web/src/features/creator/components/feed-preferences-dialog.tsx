import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Clock,
  Loader2,
  Lock,
  MinusCircle,
  PlusCircle,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { MAX_FEED_RULES } from "@starter/shared/feed-topics";
import type { FeedRuleAction, FeedRuleDto } from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import { useCreateFeedRule, useDeleteFeedRule } from "../hooks";

type FeedPreferencesDialogProps = {
  open: boolean;
  onClose: () => void;
  rules: FeedRuleDto[];
};

type DurationChoice = 7 | 30 | null;

const DURATION_OPTIONS: { value: DurationChoice; label: string }[] = [
  { value: 7, label: "7 hari" },
  { value: 30, label: "30 hari" },
  { value: null, label: "Selamanya" },
];

const QUICK_EXAMPLES = [
  "Teknologi",
  "Startup & Bisnis",
  "Filsafat",
  "Sastra & Fiksi",
];

function formatRemainingDuration(rule: FeedRuleDto): string {
  if (!rule.expiresAt) return "Berlaku selamanya";
  const remainingMs = new Date(rule.expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) return "Segera berakhir";
  const remainingDays = Math.max(1, Math.ceil(remainingMs / 86_400_000));
  return `Berlaku ${remainingDays} hari lagi`;
}

export function FeedPreferencesDialog({
  open,
  onClose,
  rules,
}: FeedPreferencesDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const topicInputId = useId();

  const [action, setAction] = useState<FeedRuleAction>("boost");
  const [topicText, setTopicText] = useState("");
  const [durationDays, setDurationDays] = useState<DurationChoice>(7);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const createRuleMutation = useCreateFeedRule();
  const deleteRuleMutation = useDeleteFeedRule();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(focusTimer);
    }
    if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setErrorMessage(null);
    onClose();
  };

  const trimmed = topicText.trim();
  const isAtRuleLimit = rules.length >= MAX_FEED_RULES;
  const canSubmit =
    trimmed.length >= 2 && !createRuleMutation.isPending && !isAtRuleLimit;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setErrorMessage(null);
    try {
      await createRuleMutation.mutateAsync({
        action,
        topicText: trimmed,
        durationDays,
      });
      setTopicText("");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Gagal menyimpan aturan linimasa. Coba lagi.");
      }
    }
  };

  const handleDelete = async (ruleId: string) => {
    setErrorMessage(null);
    try {
      await deleteRuleMutation.mutateAsync(ruleId);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Gagal menghapus aturan.");
      }
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) handleClose();
      }}
      className="m-auto w-[min(94vw,32rem)] max-h-[86dvh] overflow-y-auto overflow-x-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      {open && (
        <div className="flex flex-col overflow-x-hidden">
          <header className="sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 px-4 py-3 backdrop-blur-md">
            <button
              type="button"
              onClick={handleClose}
              className="justify-self-start inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              Tutup
            </button>
            <div className="flex flex-col items-center text-center">
              <h2 id={titleId} className="font-serif text-base font-bold">
                Atur Linimasa Anda
              </h2>
              <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Lock className="size-3" aria-hidden="true" />
                <span>Hanya Anda yang dapat melihat ini</span>
              </p>
            </div>
            <div aria-hidden="true" />
          </header>

          <div className="flex flex-col gap-5 p-5">
            <div>
              <p className="text-sm font-semibold text-foreground mb-3">
                Apa yang ingin lebih sering atau lebih jarang Anda lihat?
              </p>

              <form
                onSubmit={(e) => void handleSubmit(e)}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4"
              >
                {/* Boost vs Mute toggle */}
                <div
                  role="radiogroup"
                  aria-label="Jenis aturan linimasa"
                  className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--color-paper-3)] p-1"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={action === "boost"}
                    aria-label="Tampilkan lebih banyak"
                    onClick={() => setAction("boost")}
                    className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                      action === "boost"
                        ? "bg-[var(--color-paper)] text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <PlusCircle
                      className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Lebih banyak</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={action === "mute"}
                    onClick={() => setAction("mute")}
                    className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                      action === "mute"
                        ? "bg-[var(--color-paper)] text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <MinusCircle
                      className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span>Kurangi</span>
                  </button>
                </div>

                <div>
                  <label
                    htmlFor={topicInputId}
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Topik, minat, atau kata kunci
                  </label>
                  <input
                    id={topicInputId}
                    ref={inputRef}
                    type="text"
                    value={topicText}
                    onChange={(e) => setTopicText(e.target.value)}
                    maxLength={80}
                    placeholder={
                      action === "boost"
                        ? "Misal: teknologi AI, startup, resensi sejarah"
                        : "Misal: spoiler novel, topik tertentu"
                    }
                    className="w-full min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div
                    className="inline-flex items-center gap-1.5"
                    role="group"
                    aria-label="Durasi berlaku aturan"
                  >
                    <Clock
                      className="size-3.5 text-muted-foreground mr-0.5"
                      aria-hidden="true"
                    />
                    {DURATION_OPTIONS.map((opt) => {
                      const selected = durationDays === opt.value;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setDurationDays(opt.value)}
                          aria-pressed={selected}
                          className={`min-h-11 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                            selected
                              ? "bg-foreground text-background"
                              : "bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="inline-flex w-full sm:w-auto min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {createRuleMutation.isPending && (
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>Simpan aturan</span>
                  </button>
                </div>
                {isAtRuleLimit && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Batas maksimal {MAX_FEED_RULES} aturan aktif tercapai. Hapus
                    salah satu aturan untuk menambah yang baru.
                  </p>
                )}
              </form>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {errorMessage}
              </div>
            )}

            {rules.length > 0 ? (
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Aturan aktif ({rules.length}/{MAX_FEED_RULES})
                  </span>
                </div>
                <div className="divide-y divide-[var(--color-rule)] overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)]">
                  {rules.map((rule) => {
                    const isBoost = rule.action === "boost";
                    return (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                isBoost
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              }`}
                            >
                              {isBoost ? "Lebih banyak" : "Kurangi"}
                            </span>
                            <span className="truncate text-sm font-semibold text-foreground">
                              {rule.topicText}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatRemainingDuration(rule)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={deleteRuleMutation.isPending}
                          onClick={() => void handleDelete(rule.id)}
                          aria-label={`Hapus aturan ${rule.topicText}`}
                          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-red-500/10 hover:text-red-600 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="flex flex-col items-center rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)]/60 px-6 py-8 text-center">
                <div className="inline-flex size-12 items-center justify-center rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground mb-3">
                  <SlidersHorizontal className="size-5" aria-hidden="true" />
                </div>
                <h3 className="font-serif text-base font-bold text-foreground">
                  Linimasa sesuai kendali Anda
                </h3>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                  Tentukan topik yang ingin lebih sering naik atau lebih jarang
                  muncul di tab Untuk Anda.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                  {QUICK_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setTopicText(example);
                        inputRef.current?.focus();
                      }}
                      className="inline-flex min-h-11 items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-medium text-muted-foreground hover:border-[var(--color-accent)] hover:text-foreground transition-colors cursor-pointer"
                    >
                      + {example}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
