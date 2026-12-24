import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Loader2, X } from "lucide-react";
import type { EventRegistrationQuestionDto } from "@starter/shared/types";
import type { RegistrationAnswerInput } from "@starter/shared/validators/community";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type EventRegistrationDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  questions: EventRegistrationQuestionDto[];
  eventTitle: string;
  submitLabel: string;
  isSubmitting?: boolean;
  serverError?: string | null;
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  onSubmit: (answers: RegistrationAnswerInput[]) => Promise<void> | void;
};

type AnswerValue = string | string[] | boolean;

function buildInitialAnswers(
  questions: EventRegistrationQuestionDto[],
): Record<string, AnswerValue> {
  const initial: Record<string, AnswerValue> = {};
  for (const q of questions) {
    if (q.type === "multi_select") initial[q.id] = [];
    else if (q.type === "checkbox") initial[q.id] = false;
    else initial[q.id] = "";
  }
  return initial;
}

const PHONE_REGEX = /^[+\d\s().-]{7,25}$/;

export function EventRegistrationDialog({
  isOpen,
  onClose,
  questions,
  eventTitle,
  submitLabel,
  isSubmitting = false,
  serverError,
  user,
  onSubmit,
}: EventRegistrationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
    buildInitialAnswers(questions),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(isOpen);

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setAnswers(buildInitialAnswers(questions));
      setFieldErrors({});
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const setAnswer = (questionId: string, value: AnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setFieldErrors((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const toggleMultiOption = (questionId: string, option: string) => {
    const current = Array.isArray(answers[questionId])
      ? (answers[questionId] as string[])
      : [];
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    setAnswer(questionId, next);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors: Record<string, string> = {};
    const payload: RegistrationAnswerInput[] = [];

    for (const q of questions) {
      const raw = answers[q.id];
      if (q.type === "checkbox") {
        const checked = raw === true;
        if (q.required && !checked) {
          nextErrors[q.id] = "Centang pernyataan ini untuk melanjutkan.";
        }
        payload.push({ questionId: q.id, value: checked });
        continue;
      }

      if (q.type === "multi_select") {
        const selected = Array.isArray(raw) ? raw : [];
        if (q.required && selected.length === 0) {
          nextErrors[q.id] = "Pilih minimal satu opsi.";
        }
        payload.push({ questionId: q.id, value: selected });
        continue;
      }

      const strVal = typeof raw === "string" ? raw.trim() : "";
      if (q.required && !strVal) {
        nextErrors[q.id] = "Bagian ini wajib diisi.";
        continue;
      }

      if (strVal && q.type === "phone" && !PHONE_REGEX.test(strVal)) {
        nextErrors[q.id] = "Masukkan nomor telepon yang valid.";
        continue;
      }

      if (strVal && q.type === "url") {
        let validUrl = false;
        try {
          const parsed = new URL(strVal);
          validUrl =
            parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          validUrl = false;
        }
        if (!validUrl) {
          nextErrors[q.id] =
            "Gunakan tautan yang diawali https:// atau http://.";
          continue;
        }
      }

      if (strVal) {
        payload.push({ questionId: q.id, value: strVal });
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    await onSubmit(payload);
  };

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      {...({ closedby: "any" } as Record<string, string>)}
      data-lenis-prevent=""
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (isSubmitting) e.preventDefault();
      }}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !isSubmitting) {
          onClose();
        }
      }}
      className="m-auto max-h-[88dvh] w-[min(480px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-5 sm:p-6 text-[var(--color-ink)] shadow-lift outline-none backdrop:bg-black/55 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="font-serif text-xl font-semibold tracking-tight text-foreground"
          >
            Informasi Anda
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {eventTitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Tutup formulir pendaftaran"
          className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-3">
        <EntityAvatar
          name={user.name || "Peserta"}
          src={user.image}
          shape="circle"
          size="sm"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {user.name || "Peserta AnzaBook"}
          </p>
          {user.email && (
            <p className="truncate font-mono text-xs text-muted-foreground">
              {user.email}
            </p>
          )}
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
        {serverError && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--color-error)]/30 bg-[var(--color-error-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-error)]"
          >
            {serverError}
          </p>
        )}

        {questions.map((question) => {
          const error = fieldErrors[question.id];
          const fieldId = `evt-reg-${question.id}`;
          const errorId = `${fieldId}-err`;

          if (question.type === "checkbox") {
            return (
              <div key={question.id} className="space-y-1">
                <label
                  htmlFor={fieldId}
                  className="flex min-h-11 items-start gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 p-3 text-xs leading-relaxed text-foreground cursor-pointer"
                >
                  <input
                    id={fieldId}
                    type="checkbox"
                    checked={answers[question.id] === true}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(e) => setAnswer(question.id, e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)] cursor-pointer"
                  />
                  <span>
                    {question.label}
                    {question.required && (
                      <span
                        aria-hidden="true"
                        className="ml-1 text-[var(--color-accent-text)]"
                      >
                        *
                      </span>
                    )}
                  </span>
                </label>
                {error && (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-xs text-[var(--color-error)]"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }

          if (question.type === "multi_select") {
            const selected = Array.isArray(answers[question.id])
              ? (answers[question.id] as string[])
              : [];
            return (
              <fieldset key={question.id} className="space-y-1.5">
                <legend className="text-xs font-medium text-foreground">
                  {question.label}
                  {question.required && (
                    <span
                      aria-hidden="true"
                      className="ml-1 text-[var(--color-accent-text)]"
                    >
                      *
                    </span>
                  )}
                </legend>
                <div className="space-y-1.5">
                  {(question.options ?? []).map((opt) => {
                    const checked = selected.includes(opt);
                    return (
                      <label
                        key={opt}
                        className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-xs transition-colors cursor-pointer ${
                          checked
                            ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 font-medium text-foreground"
                            : "border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMultiOption(question.id, opt)}
                          className="size-4 shrink-0 accent-[var(--color-accent)] cursor-pointer"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
                {error && (
                  <p role="alert" className="text-xs text-[var(--color-error)]">
                    {error}
                  </p>
                )}
              </fieldset>
            );
          }

          return (
            <div key={question.id} className="space-y-1.5">
              <label
                htmlFor={fieldId}
                className="block text-xs font-medium text-foreground"
              >
                {question.label}
                {question.required && (
                  <span
                    aria-hidden="true"
                    className="ml-1 text-[var(--color-accent-text)]"
                  >
                    *
                  </span>
                )}
              </label>

              {question.type === "select" ? (
                <div className="relative">
                  <select
                    id={fieldId}
                    value={
                      typeof answers[question.id] === "string"
                        ? (answers[question.id] as string)
                        : ""
                    }
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(e) => setAnswer(question.id, e.target.value)}
                    className="h-11 w-full appearance-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-3 pr-9 text-sm text-foreground outline-none focus:border-[var(--color-focus)]"
                  >
                    <option value="">Pilih opsi</option>
                    {(question.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                </div>
              ) : question.type === "long_text" ? (
                <textarea
                  id={fieldId}
                  rows={3}
                  maxLength={2000}
                  value={
                    typeof answers[question.id] === "string"
                      ? (answers[question.id] as string)
                      : ""
                  }
                  placeholder={question.placeholder || "Tuliskan jawabanmu..."}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  onChange={(e) => setAnswer(question.id, e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--color-focus)]"
                />
              ) : (
                <Input
                  id={fieldId}
                  type={
                    question.type === "phone"
                      ? "tel"
                      : question.type === "url"
                        ? "url"
                        : "text"
                  }
                  inputMode={
                    question.type === "phone"
                      ? "tel"
                      : question.type === "url"
                        ? "url"
                        : "text"
                  }
                  maxLength={2000}
                  value={
                    typeof answers[question.id] === "string"
                      ? (answers[question.id] as string)
                      : ""
                  }
                  placeholder={
                    question.placeholder ||
                    (question.type === "phone"
                      ? "+62 812 3456 7890"
                      : question.type === "url"
                        ? "https://"
                        : "Tuliskan jawabanmu...")
                  }
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  onChange={(e) => setAnswer(question.id, e.target.value)}
                  className="h-11 rounded-xl border-[var(--color-rule)] bg-[var(--color-paper-2)] text-sm"
                />
              )}

              {error && (
                <p
                  id={errorId}
                  role="alert"
                  className="text-xs text-[var(--color-error)]"
                >
                  {error}
                </p>
              )}
            </div>
          );
        })}

        <div className="pt-2">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="min-h-11 w-full gap-2 rounded-xl bg-[var(--color-accent)] text-sm font-semibold text-[var(--color-accent-ink)] hover:opacity-90"
          >
            {isSubmitting && (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>{isSubmitting ? "Mengirim..." : submitLabel}</span>
          </Button>
        </div>
      </form>
    </dialog>
  );
}
