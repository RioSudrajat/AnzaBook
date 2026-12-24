import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  EventRegistrationQuestionDto,
  EventRegistrationQuestionType,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MAX_QUESTIONS = 15;
const MAX_OPTIONS = 20;

const QUESTION_TYPE_OPTIONS: ReadonlyArray<{
  value: EventRegistrationQuestionType;
  label: string;
}> = [
  { value: "short_text", label: "Teks singkat" },
  { value: "long_text", label: "Paragraf" },
  { value: "phone", label: "Nomor HP / WhatsApp" },
  { value: "url", label: "Tautan URL" },
  { value: "select", label: "Pilihan tunggal" },
  { value: "multi_select", label: "Pilihan ganda" },
  { value: "checkbox", label: "Kotak persetujuan" },
];

type PresetTemplate = Omit<EventRegistrationQuestionDto, "id"> & {
  chipLabel: string;
};

const QUICK_PRESETS: ReadonlyArray<PresetTemplate> = [
  {
    chipLabel: "Nomor HP",
    type: "phone",
    label: "Nomor HP / WhatsApp",
    placeholder: "+62 812 3456 7890",
    required: true,
  },
  {
    chipLabel: "Domisili",
    type: "short_text",
    label: "Asal kota / domisili",
    placeholder: "Misal: Jakarta Selatan",
    required: true,
  },
  {
    chipLabel: "Instansi",
    type: "short_text",
    label: "Instansi, komunitas, atau kampus",
    placeholder: "Misal: Universitas Indonesia",
    required: false,
  },
  {
    chipLabel: "Tautan Profil",
    type: "url",
    label: "Tautan profil atau portofolio",
    placeholder: "https://",
    required: false,
  },
  {
    chipLabel: "Pilihan",
    type: "select",
    label: "Dari mana kamu mengetahui acara ini?",
    required: true,
    options: ["Media sosial", "Teman / komunitas", "Beranda AnzaBook"],
  },
  {
    chipLabel: "Persetujuan",
    type: "checkbox",
    label: "Saya bersedia mematuhi ketentuan dan etika acara ini.",
    required: true,
  },
];

function createQuestionId(): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `q_${rand}`;
}

type EventRegistrationQuestionsEditorProps = {
  questions: EventRegistrationQuestionDto[];
  onChange: (next: EventRegistrationQuestionDto[]) => void;
  requiresApproval?: boolean;
  idPrefix?: string;
  embedded?: boolean;
};

export function EventRegistrationQuestionsEditor({
  questions,
  onChange,
  requiresApproval = false,
  idPrefix = "reg-q",
  embedded = false,
}: EventRegistrationQuestionsEditorProps) {
  const canAddMore = questions.length < MAX_QUESTIONS;

  const addQuestion = (template?: Omit<EventRegistrationQuestionDto, "id">) => {
    if (!canAddMore) return;
    const nextItem: EventRegistrationQuestionDto = template
      ? {
          id: createQuestionId(),
          ...template,
          options: template.options ? [...template.options] : undefined,
        }
      : {
          id: createQuestionId(),
          type: "short_text",
          label: "",
          placeholder: "",
          required: false,
        };
    onChange([...questions, nextItem]);
  };

  const updateQuestion = (
    index: number,
    patch: Partial<EventRegistrationQuestionDto>,
  ) => {
    onChange(
      questions.map((item, idx) => {
        if (idx !== index) return item;
        const merged: EventRegistrationQuestionDto = { ...item, ...patch };
        if (
          (merged.type === "select" || merged.type === "multi_select") &&
          (!merged.options || merged.options.length < 2)
        ) {
          merged.options = ["Pilihan 1", "Pilihan 2"];
        }
        if (merged.type !== "select" && merged.type !== "multi_select") {
          delete merged.options;
        }
        return merged;
      }),
    );
  };

  const removeQuestion = (index: number) => {
    onChange(questions.filter((_, idx) => idx !== index));
  };

  const moveQuestion = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const updateOption = (qIndex: number, optIndex: number, value: string) => {
    const item = questions[qIndex];
    if (!item) return;
    const options = [...(item.options ?? [])];
    options[optIndex] = value;
    updateQuestion(qIndex, { options });
  };

  const addOption = (qIndex: number) => {
    const item = questions[qIndex];
    if (!item) return;
    const options = [...(item.options ?? [])];
    if (options.length >= MAX_OPTIONS) return;
    options.push(`Pilihan ${options.length + 1}`);
    updateQuestion(qIndex, { options });
  };

  const removeOption = (qIndex: number, optIndex: number) => {
    const item = questions[qIndex];
    if (!item) return;
    const options = (item.options ?? []).filter((_, idx) => idx !== optIndex);
    updateQuestion(qIndex, { options });
  };

  return (
    <div
      className={
        embedded
          ? "space-y-3"
          : "space-y-3 rounded-2xl border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--color-paper-2))]/50 p-4"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          {embedded ? (
            <span className="font-mono text-xs font-medium text-muted-foreground">
              {questions.length}/{MAX_QUESTIONS} pertanyaan
            </span>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ClipboardList
                className="size-4 text-[var(--color-accent)] shrink-0"
                aria-hidden="true"
              />
              <span>Formulir Pendaftaran</span>
              <span className="font-mono text-[11px] font-normal text-muted-foreground">
                ({questions.length}/{MAX_QUESTIONS})
              </span>
            </div>
          )}
          {!embedded && (
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {requiresApproval
                ? "Minta data tambahan seperti nomor HP, domisili, atau alasan hadir untuk membantu proses persetujuan."
                : "Tambahkan pertanyaan opsional yang harus diisi peserta saat mendaftar."}
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canAddMore}
          onClick={() => addQuestion()}
          className="min-h-10 gap-1.5 rounded-xl bg-background text-xs font-semibold"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Tambah Pertanyaan</span>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] text-muted-foreground">
          Tambah cepat:
        </span>
        {QUICK_PRESETS.map((preset) => (
          <button
            key={preset.chipLabel}
            type="button"
            disabled={!canAddMore}
            onClick={() => {
              const { chipLabel: _chipLabel, ...rest } = preset;
              void _chipLabel;
              addQuestion(rest);
            }}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]/50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="size-3" aria-hidden="true" />
            <span>{preset.chipLabel}</span>
          </button>
        ))}
      </div>

      {questions.length > 0 && (
        <div className="space-y-3 pt-1">
          {questions.map((question, qIndex) => {
            const hasOptions =
              question.type === "select" || question.type === "multi_select";
            const supportsPlaceholder =
              question.type === "short_text" ||
              question.type === "long_text" ||
              question.type === "phone" ||
              question.type === "url";

            return (
              <div
                key={question.id}
                className="space-y-3 rounded-xl border border-border bg-background p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                    Pertanyaan {qIndex + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={qIndex === 0}
                      onClick={() => moveQuestion(qIndex, -1)}
                      aria-label={`Pindahkan pertanyaan ${qIndex + 1} ke atas`}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={qIndex === questions.length - 1}
                      onClick={() => moveQuestion(qIndex, 1)}
                      aria-label={`Pindahkan pertanyaan ${qIndex + 1} ke bawah`}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(qIndex)}
                      aria-label={`Hapus pertanyaan ${qIndex + 1}`}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_190px] gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor={`${idPrefix}-${question.id}-label`}
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      {question.type === "checkbox"
                        ? "Teks pernyataan persetujuan"
                        : "Teks pertanyaan"}
                    </label>
                    <Input
                      id={`${idPrefix}-${question.id}-label`}
                      value={question.label}
                      maxLength={240}
                      onChange={(e) =>
                        updateQuestion(qIndex, { label: e.target.value })
                      }
                      placeholder={
                        question.type === "checkbox"
                          ? "Saya setuju dengan ketentuan acara..."
                          : "Misal: Nomor HP / WhatsApp"
                      }
                      className="h-10 text-xs bg-[var(--color-paper-2)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`${idPrefix}-${question.id}-type`}
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      Tipe jawaban
                    </label>
                    <select
                      id={`${idPrefix}-${question.id}-type`}
                      value={question.type}
                      onChange={(e) =>
                        updateQuestion(qIndex, {
                          type: e.target.value as EventRegistrationQuestionType,
                        })
                      }
                      className="h-10 w-full rounded-md border border-input bg-[var(--color-paper-2)] px-2.5 text-xs text-foreground outline-none focus:border-[var(--color-focus)]"
                    >
                      {QUESTION_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {supportsPlaceholder && (
                  <div className="space-y-1">
                    <label
                      htmlFor={`${idPrefix}-${question.id}-placeholder`}
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      Contoh isian (opsional)
                    </label>
                    <Input
                      id={`${idPrefix}-${question.id}-placeholder`}
                      value={question.placeholder ?? ""}
                      maxLength={160}
                      onChange={(e) =>
                        updateQuestion(qIndex, { placeholder: e.target.value })
                      }
                      placeholder="Teks petunjuk singkat di dalam kolom"
                      className="h-9 text-xs bg-[var(--color-paper-2)]"
                    />
                  </div>
                )}

                {hasOptions && (
                  <div className="space-y-2 rounded-lg border border-border/70 bg-[var(--color-paper-2)]/60 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Pilihan jawaban (minimal 2)
                      </span>
                      <button
                        type="button"
                        disabled={
                          (question.options?.length ?? 0) >= MAX_OPTIONS
                        }
                        onClick={() => addOption(qIndex)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-[var(--color-accent-text)] hover:bg-background disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="size-3" aria-hidden="true" />
                        <span>Tambah pilihan</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(question.options ?? []).map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-1.5">
                          <Input
                            value={opt}
                            maxLength={120}
                            aria-label={`Pilihan ${optIdx + 1} untuk pertanyaan ${qIndex + 1}`}
                            onChange={(e) =>
                              updateOption(qIndex, optIdx, e.target.value)
                            }
                            placeholder={`Pilihan ${optIdx + 1}`}
                            className="h-9 flex-1 text-xs bg-background"
                          />
                          <button
                            type="button"
                            disabled={(question.options?.length ?? 0) <= 2}
                            onClick={() => removeOption(qIndex, optIdx)}
                            aria-label={`Hapus pilihan ${optIdx + 1}`}
                            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-[var(--color-error)] disabled:opacity-30 cursor-pointer"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <label className="inline-flex min-h-9 items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={question.required}
                    onChange={(e) =>
                      updateQuestion(qIndex, { required: e.target.checked })
                    }
                    className="size-4 accent-[var(--color-accent)] cursor-pointer"
                  />
                  <span>Wajib diisi peserta</span>
                </label>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
