import * as React from "react";
import { X, Calendar as CalendarIcon, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useCreateCalendar } from "../hooks";

interface ApplyCalendarDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (calendarSlug: string) => void;
}

export function ApplyCalendarDialog({
  open,
  onClose,
  onSuccess,
}: ApplyCalendarDialogProps) {
  useBodyScrollLock(open);

  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [type, setType] = React.useState<"community" | "author" | "publisher">(
    "community",
  );
  const [description, setDescription] = React.useState("");
  const [city, setCity] = React.useState("");
  const [contactEmail, setContactEmail] = React.useState("");
  const [instagram, setInstagram] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const createCalendarMutation = useCreateCalendar();

  const handleNameChange = (val: string) => {
    setName(val);
    const generatedSlug = val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    setSlug(generatedSlug);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.length < 3) {
      setErrorMsg("Nama kalender minimal 3 karakter");
      return;
    }
    if (slug.length < 3) {
      setErrorMsg("Slug kalender minimal 3 karakter");
      return;
    }

    const trimmedEmail = contactEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(
        "Format email kontak tidak valid (contoh: halo@komunitas.id atau kosongkan jika tidak ada)",
      );
      return;
    }

    try {
      const res = await createCalendarMutation.mutateAsync({
        name: name.trim(),
        slug: slug.trim(),
        type,
        description: description.trim(),
        city: city.trim() || undefined,
        contactEmail: trimmedEmail || undefined,
        socialLinks: instagram.trim()
          ? { instagram: instagram.trim() }
          : undefined,
      });
      if (onSuccess) onSuccess(res.slug);
      onClose();
    } catch (err: unknown) {
      const apiErr = err as {
        details?: Array<{ message?: string }>;
        message?: string;
      };
      if (
        apiErr?.details &&
        Array.isArray(apiErr.details) &&
        apiErr.details.length > 0
      ) {
        const detailMessages = apiErr.details
          .map((d) => `${d.message ?? ""}`)
          .join(" • ");
        setErrorMsg(detailMessages);
      } else {
        setErrorMsg(apiErr?.message || "Gagal membuat kalender komunitas.");
      }
    }
  };

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-calendar-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-200 select-none"
      style={{ overscrollBehavior: "contain" }}
    >
      <div
        data-lenis-prevent
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
        style={{ overscrollBehavior: "contain" }}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <CalendarIcon className="size-5 text-[var(--color-accent-text)]" />
            <h2
              id="apply-calendar-title"
              className="text-base font-semibold text-foreground"
            >
              Buat Kalender Acara
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
        >
          {errorMsg && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-destructive">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="apply-calendar-name"
              className="text-foreground font-medium block"
            >
              Nama Kalender / Komunitas
            </label>
            <Input
              id="apply-calendar-name"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Contoh: Klub Buku Senja Jakarta"
              className="bg-background border-input text-foreground"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="apply-calendar-slug"
              className="text-foreground font-medium block"
            >
              Slug Tautan Unik
            </label>
            <div className="flex items-center rounded-md border border-input bg-background px-3 text-xs text-muted-foreground">
              <span>anzabook.com/c/</span>
              <input
                id="apply-calendar-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="klub-buku-senja"
                className="flex-1 bg-transparent py-2 pl-1 text-foreground outline-none"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-foreground font-medium block">
              Tipe Kalender
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "community", label: "Komunitas / TBM" },
                  { id: "author", label: "Penulis" },
                  { id: "publisher", label: "Penerbit" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setType(t.id)}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-center font-medium transition-colors cursor-pointer ${
                    type === t.id
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)] dark:text-[var(--color-accent-text)] font-semibold"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="apply-calendar-desc"
              className="text-foreground font-medium block"
            >
              Deskripsi Singkat
            </label>
            <Textarea
              id="apply-calendar-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tentang agenda, rutinitas pertemuan, atau visi komunitas Anda..."
              className="bg-background border-input text-foreground min-h-[80px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="apply-calendar-city"
                className="text-foreground font-medium block"
              >
                Kota / Wilayah
              </label>
              <Input
                id="apply-calendar-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Jakarta Selatan"
                className="bg-background border-input text-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="apply-calendar-email"
                className="text-foreground font-medium block"
              >
                Email Kontak
              </label>
              <Input
                id="apply-calendar-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="halo@komunitas.id"
                className="bg-background border-input text-foreground"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="apply-calendar-instagram"
              className="text-foreground font-medium block"
            >
              Instagram (Opsional)
            </label>
            <Input
              id="apply-calendar-instagram"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="@klubbukusenja"
              className="bg-background border-input text-foreground"
            />
          </div>

          <div className="rounded-lg bg-[var(--color-accent-soft)]/70 border border-[var(--color-accent)]/30 p-3 text-[11px] text-foreground flex items-start gap-2">
            <Sparkles className="size-4 shrink-0 mt-0.5 text-[var(--color-accent-text)]" />
            <div>
              Setelah dibuat, Anda dapat langsung menerbitkan acara publik atau
              privat ke kalender ini.
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-border bg-muted/40 hover:bg-muted px-4 py-2 text-xs font-medium text-foreground transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={createCalendarMutation.isPending}
              className="min-h-10 rounded-xl bg-[var(--color-accent)] px-5 py-2 text-xs font-semibold text-[var(--color-accent-ink)] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer shadow-sm"
            >
              {createCalendarMutation.isPending
                ? "Menyimpan..."
                : "Buat Kalender"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
