import * as React from "react";
import { Check, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getEventTypeLabel } from "../event-share";

export const PRESET_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
  description: string;
}> = [
  {
    id: "book_club",
    label: "Klub Buku",
    description: "Bedah bacaan pilihan bersama anggota komunitas",
  },
  {
    id: "film_discussion",
    label: "Diskusi Film",
    description: "Nobar dan diskusi adaptasi karya atau dokumenter",
  },
  {
    id: "silent_reading",
    label: "Silent Reading",
    description: "Membaca tenang bersama di ruang publik atau kafe",
  },
  {
    id: "book_launch",
    label: "Peluncuran Buku",
    description: "Perkenalan buku terbitan baru bersama penulis",
  },
  {
    id: "writing_session",
    label: "Sesi Menulis",
    description: "Latihan menulis esai, fiksi, atau catatan bersama",
  },
  {
    id: "community_meetup",
    label: "Temu Komunitas",
    description: "Silaturahmi lintas klub baca dan pegiat literasi",
  },
];

interface EventTypePickerModalProps {
  open: boolean;
  value: string;
  onSelect: (nextType: string) => void;
  onClose: () => void;
}

export function EventTypePickerModal({
  open,
  value,
  onSelect,
  onClose,
}: EventTypePickerModalProps) {
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
      }
    };

    // Fallback for browsers lacking HTMLDialogElement `closedby="any"` (e.g. Safari)
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      }
      pressedOutside = false;
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("keydown", handleKeyDown);
    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("keydown", handleKeyDown);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="m-auto w-[calc(100vw-2rem)] max-w-lg rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
    >
      {open ? (
        <EventTypePickerBody
          key={value}
          titleId={titleId}
          value={value}
          onSelect={onSelect}
          onClose={onClose}
        />
      ) : null}
    </dialog>
  );
}

function EventTypePickerBody({
  titleId,
  value,
  onSelect,
  onClose,
}: {
  titleId: string;
  value: string;
  onSelect: (nextType: string) => void;
  onClose: () => void;
}) {
  const inputId = React.useId();
  const isPresetValue = PRESET_EVENT_TYPE_OPTIONS.some(
    (item) => item.id === value,
  );
  const [customDraft, setCustomDraft] = React.useState(
    isPresetValue ? "" : value,
  );
  const [customError, setCustomError] = React.useState<string | null>(null);

  const handleApplyCustom = () => {
    const trimmed = customDraft.trim();
    if (trimmed.length < 2) {
      setCustomError("Jenis acara custom minimal 2 karakter.");
      return;
    }
    if (trimmed.length > 40) {
      setCustomError("Jenis acara maksimal 40 karakter.");
      return;
    }
    onSelect(trimmed);
    onClose();
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 id={titleId} className="font-serif text-lg font-bold">
            Pilih Jenis Acara
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Pilih dari kategori yang tersedia atau tulis jenis acaramu sendiri.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pilihan jenis acara"
          className="size-10 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {PRESET_EVENT_TYPE_OPTIONS.map((item) => {
          const active = value === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onSelect(item.id);
                onClose();
              }}
              className={`flex items-start justify-between gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                active
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                  : "border-border bg-[var(--color-paper-2)] hover:border-foreground/30"
              }`}
            >
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-foreground">
                  {item.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                  {item.description}
                </span>
              </div>
              {active && (
                <Check
                  className="size-4 shrink-0 text-[var(--color-accent)] mt-0.5"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="pt-4 border-t border-border space-y-2.5">
        <label
          htmlFor={inputId}
          className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
        >
          <Sparkles
            className="size-3.5 text-[var(--color-accent)]"
            aria-hidden="true"
          />
          <span>Atau buat jenis acara custom</span>
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            id={inputId}
            type="text"
            maxLength={40}
            value={customDraft}
            onChange={(e) => {
              setCustomDraft(e.target.value);
              if (customError) setCustomError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleApplyCustom();
              }
            }}
            placeholder="Mis. Lokakarya Zine, Bedah Puisi..."
            className="h-11 flex-1 bg-[var(--color-paper-2)] border-border text-xs"
          />
          <Button
            type="button"
            onClick={handleApplyCustom}
            className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Gunakan Jenis</span>
          </Button>
        </div>
        {customError && (
          <p
            role="alert"
            className="text-xs font-medium text-[var(--color-error)]"
          >
            {customError}
          </p>
        )}
        {!isPresetValue && value.trim().length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Saat ini dipilih:{" "}
            <span className="font-semibold text-foreground">
              {getEventTypeLabel(value)}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
