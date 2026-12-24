import * as React from "react";
import { roleHasPermission } from "@starter/shared/permissions";
import { Link } from "@tanstack/react-router";
import {
  AlignLeft,
  ArrowLeft,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  Globe,
  Info,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Ticket,
  Users,
  Video,
  X,
} from "lucide-react";
import type {
  EventCoHostDto,
  EventRegistrationQuestionDto,
} from "@starter/shared/types";
import {
  detectMeetingPlatform,
  encodeEventThemeSpec,
  getMeetingPlatformMeta,
  parseEventThemeSpec,
  sanitizeCoHostAvatarUrl,
  type CreateEventInput,
  type EventThemeSpec,
} from "@starter/shared/validators/community";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { isUsableAssetUrl } from "@/lib/media-url";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useCatalogBooks } from "@/features/books/hooks";
import { uploadMediaImage } from "@/features/social/api";
import {
  PRESET_EVENT_BANNERS,
  createDefaultEventFormState,
  eventDescriptionToPlainExcerpt,
  formatEventApiError,
  normalizeOptionalHttpUrl,
} from "../event-description-doc";
import { useCalendars, useCreateEvent } from "../hooks";
import { uploadEventOgCard } from "../event-og-renderer";
import { getEventTypeLabel } from "../event-share";
import { EventAtmosphereDock } from "./event-atmosphere-dock";
import { EventCoHostsField } from "./event-cohosts-field";
import { EventDescriptionDialog } from "./event-description-dialog";
import { EventRegistrationQuestionsEditor } from "./event-registration-questions-editor";
import { EventTypePickerModal } from "./event-type-picker-modal";
import {
  EVENT_THEME_PRESETS,
  EventAtmosphereBackdrop,
  HARMONIOUS_THEME_MIXES,
  ThemeMiniatureGraphic,
  resolveEventThemeVars,
} from "./event-theme-atmosphere";
import {
  LocationPickerPopover,
  type SelectedLocationState,
} from "./location-picker-popover";

interface CreateEventDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (eventSlug: string) => void;
}

type SubDialogKey = "work" | "cohosts" | "questions" | "logistics" | null;

function formatDurationBadge(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): { durationLabel: string | null; isInvalid: boolean } {
  const start = new Date(`${startDate}T${startTime}:00+07:00`);
  const end = new Date(`${endDate}T${endTime}:00+07:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { durationLabel: null, isInvalid: false };
  }
  const diffMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (diffMinutes <= 0) {
    return {
      durationLabel: "Waktu selesai tidak valid",
      isInvalid: true,
    };
  }
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (mins > 0) parts.push(`${mins} mnt`);
  return { durationLabel: parts.join(" "), isInvalid: false };
}

function CreateEventSubDialog({
  open,
  title,
  subtitle,
  maxWidthClass = "max-w-lg",
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      {...({ closedby: "any" } as Record<string, string>)}
      data-lenis-prevent=""
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className={`m-auto max-h-[88dvh] w-[calc(100vw-24px)] ${maxWidthClass} overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-5 sm:p-6 text-[var(--color-ink)] shadow-lift outline-none backdrop:bg-black/55 backdrop:backdrop-blur-xs`}
    >
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--color-rule)]">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="font-serif text-lg font-semibold tracking-tight text-foreground"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Tutup ${title}`}
          className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="pt-4">{children}</div>
      <div className="mt-5 flex justify-end border-t border-[var(--color-rule)] pt-4">
        <Button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-xl bg-[var(--color-accent)] px-5 text-xs font-semibold text-[var(--color-accent-ink)] hover:opacity-90"
        >
          Selesai
        </Button>
      </div>
    </dialog>
  );
}

export function CreateEventDialog({
  open,
  onClose,
  onSuccess,
}: CreateEventDialogProps) {
  useBodyScrollLock(open);

  if (!open) return null;

  return <CreateEventForm onClose={onClose} onSuccess={onSuccess} />;
}

type CreateEventFormProps = {
  onClose: () => void;
  onSuccess?: (eventSlug: string) => void;
};

function CreateEventForm({ onClose, onSuccess }: CreateEventFormProps) {
  const [defaults] = React.useState(() => createDefaultEventFormState());
  const { data: session } = authClient.useSession();
  const { data: calendars = [] } = useCalendars();
  const createEventMutation = useCreateEvent();

  const userRole = session?.user?.role || "user";
  const managedCalendars = React.useMemo(
    () =>
      calendars.filter(
        (c) =>
          (c.isManager && c.verificationStatus === "verified") ||
          roleHasPermission(userRole, { events: ["manage-any"] }),
      ),
    [calendars, userRole],
  );

  const [selectedCalendarId, setSelectedCalendarId] = React.useState("");
  const [isCalendarMenuOpen, setIsCalendarMenuOpen] = React.useState(false);
  const [isVisibilityMenuOpen, setIsVisibilityMenuOpen] = React.useState(false);
  const [isPaymentPopoverOpen, setIsPaymentPopoverOpen] = React.useState(false);
  const [isCapacityEditing, setIsCapacityEditing] = React.useState(false);
  const [isTagEditing, setIsTagEditing] = React.useState(false);
  const [isThemeOpen, setIsThemeOpen] = React.useState(false);
  const [isDescriptionOpen, setIsDescriptionOpen] = React.useState(false);
  const [isTypeModalOpen, setIsTypeModalOpen] = React.useState(false);
  const [activeSubDialog, setActiveSubDialog] =
    React.useState<SubDialogKey>(null);
  const [isBookPickerOpen, setIsBookPickerOpen] = React.useState(false);
  const [bookSearch, setBookSearch] = React.useState("");
  const [isUploadingPoster, setIsUploadingPoster] = React.useState(false);

  const [title, setTitle] = React.useState(defaults.title);
  const [coverUrl, setCoverUrl] = React.useState(defaults.coverUrl);
  const [themeSpec, setThemeSpec] = React.useState<EventThemeSpec>(() =>
    parseEventThemeSpec(defaults.themePreset),
  );
  const [visibility, setVisibility] = React.useState<"public" | "private_link">(
    defaults.visibility,
  );
  const [eventType, setEventType] = React.useState<string>(defaults.eventType);
  const [categoryTag, setCategoryTag] = React.useState(defaults.categoryTag);

  const [startDate, setStartDate] = React.useState(defaults.startDate);
  const [startTime, setStartTime] = React.useState(defaults.startTime);
  const [endDate, setEndDate] = React.useState(defaults.endDate);
  const [endTime, setEndTime] = React.useState(defaults.endTime);

  const [locationState, setLocationState] =
    React.useState<SelectedLocationState>({
      ...defaults.locationState,
      onlineMeetingUrl: defaults.onlineMeetingUrl || undefined,
    });

  const [description, setDescription] = React.useState(defaults.description);
  const [logisticsNotes, setLogisticsNotes] = React.useState(
    defaults.logisticsNotes,
  );

  const { data: catalogBooksData } = useCatalogBooks({ limit: 50 });
  const booksList = React.useMemo(
    () => catalogBooksData?.data || [],
    [catalogBooksData?.data],
  );

  const [selectedBookId, setSelectedBookId] = React.useState(
    defaults.selectedBookId,
  );
  const [isLinkingWork, setIsLinkingWork] = React.useState(
    defaults.isLinkingWork,
  );
  const [workMediaType, setWorkMediaType] = React.useState<
    "book" | "film" | "article" | "other"
  >(defaults.workMediaType);
  const [workTitle, setWorkTitle] = React.useState(defaults.workTitle);
  const [workCreator, setWorkCreator] = React.useState(defaults.workCreator);
  const [workUrl, setWorkUrl] = React.useState(defaults.workUrl);

  const [coHosts, setCoHosts] = React.useState<EventCoHostDto[]>(
    defaults.coHosts,
  );
  const [requiresApproval, setRequiresApproval] = React.useState(
    defaults.requiresApproval,
  );
  const [registrationQuestions, setRegistrationQuestions] = React.useState<
    EventRegistrationQuestionDto[]
  >([]);
  const [isUnlimitedCapacity, setIsUnlimitedCapacity] = React.useState(
    defaults.isUnlimitedCapacity,
  );
  const [capacityInput, setCapacityInput] = React.useState<string>(
    String(defaults.capacity),
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const errorBannerRef = React.useRef<HTMLDivElement | null>(null);
  const calendarMenuRef = React.useRef<HTMLDivElement | null>(null);
  const visibilityMenuRef = React.useRef<HTMLDivElement | null>(null);

  const reportFormError = React.useCallback((message: string) => {
    setErrorMsg(message);
    requestAnimationFrame(() => {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      errorBannerRef.current?.focus();
    });
  }, []);

  const effectiveCalendarId =
    selectedCalendarId || managedCalendars[0]?.id || "";
  const activeCalendar = managedCalendars.find(
    (c) => c.id === effectiveCalendarId,
  );

  const filteredBooks = React.useMemo(() => {
    const query = bookSearch.trim().toLowerCase();
    if (!query) return booksList;
    return booksList.filter(
      (b) =>
        b.title.toLowerCase().includes(query) ||
        b.author.toLowerCase().includes(query),
    );
  }, [bookSearch, booksList]);

  const selectedBook = booksList.find((b) => b.id === selectedBookId);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (isDescriptionOpen || isTypeModalOpen || activeSubDialog !== null) {
        return;
      }
      if (isCalendarMenuOpen) {
        setIsCalendarMenuOpen(false);
        return;
      }
      if (isVisibilityMenuOpen) {
        setIsVisibilityMenuOpen(false);
        return;
      }
      if (isPaymentPopoverOpen) {
        setIsPaymentPopoverOpen(false);
        return;
      }
      if (isThemeOpen) {
        setIsThemeOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeSubDialog,
    isCalendarMenuOpen,
    isDescriptionOpen,
    isPaymentPopoverOpen,
    isThemeOpen,
    isTypeModalOpen,
    isVisibilityMenuOpen,
    onClose,
  ]);

  React.useEffect(() => {
    if (!isCalendarMenuOpen && !isVisibilityMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        isCalendarMenuOpen &&
        calendarMenuRef.current &&
        target &&
        !calendarMenuRef.current.contains(target)
      ) {
        setIsCalendarMenuOpen(false);
      }
      if (
        isVisibilityMenuOpen &&
        visibilityMenuRef.current &&
        target &&
        !visibilityMenuRef.current.contains(target)
      ) {
        setIsVisibilityMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [isCalendarMenuOpen, isVisibilityMenuOpen]);

  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setIsUploadingPoster(true);
    try {
      const uploaded = await uploadMediaImage(file);
      if (!isUsableAssetUrl(uploaded.url)) {
        reportFormError("URL poster yang dikembalikan server tidak valid.");
        return;
      }
      setCoverUrl(uploaded.url);
    } catch (err: unknown) {
      reportFormError(
        formatEventApiError(
          err,
          "Gagal mengunggah poster (JPG/PNG/WebP maks. 5 MB).",
        ),
      );
    } finally {
      setIsUploadingPoster(false);
    }
  };

  const handleShuffleTheme = () => {
    const currentIdx = HARMONIOUS_THEME_MIXES.findIndex(
      (mix) =>
        mix.preset === themeSpec.preset &&
        mix.style === themeSpec.style &&
        mix.accent === themeSpec.accent &&
        mix.mode === themeSpec.mode,
    );
    const nextMix =
      HARMONIOUS_THEME_MIXES[(currentIdx + 1) % HARMONIOUS_THEME_MIXES.length];
    setThemeSpec({ ...nextMix });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!effectiveCalendarId) {
      reportFormError(
        "Pilih atau buat kalender komunitas Anda untuk acara ini.",
      );
      return;
    }
    if (title.trim().length < 3) {
      reportFormError("Nama acara minimal 3 karakter.");
      return;
    }

    const activeFormat = locationState.format;
    const rawMeetingUrl = locationState.onlineMeetingUrl?.trim() || "";
    const normalizedMeetingUrl = normalizeOptionalHttpUrl(rawMeetingUrl);
    const hasPhysicalVenue = Boolean(
      locationState.venueName?.trim() || locationState.venueAddress?.trim(),
    );

    if (activeFormat === "offline" && !hasPhysicalVenue) {
      reportFormError("Pilih atau ketik lokasi tempat untuk acara tatap muka.");
      return;
    }
    if (activeFormat === "online" && !rawMeetingUrl) {
      reportFormError(
        "Masukkan tautan Google Meet, Zoom, atau ruang rapat untuk acara daring.",
      );
      return;
    }
    if (activeFormat === "hybrid" && (!hasPhysicalVenue || !rawMeetingUrl)) {
      reportFormError(
        "Acara hibrida memerlukan lokasi tatap muka sekaligus tautan rapat virtual.",
      );
      return;
    }
    if (activeFormat !== "offline" && rawMeetingUrl && !normalizedMeetingUrl) {
      reportFormError(
        "Tautan rapat virtual tidak valid. Contoh: https://meet.google.com/nama-ruang",
      );
      return;
    }
    if (description.trim().length < 10) {
      reportFormError(
        "Deskripsi acara minimal 10 karakter. Klik 'Tambahkan Deskripsi' untuk mengisi.",
      );
      return;
    }

    const startDateObj = new Date(`${startDate}T${startTime}:00+07:00`);
    const endDateObj = new Date(`${endDate}T${endTime}:00+07:00`);
    if (
      !startDate ||
      !startTime ||
      !endDate ||
      !endTime ||
      Number.isNaN(startDateObj.getTime()) ||
      Number.isNaN(endDateObj.getTime())
    ) {
      reportFormError("Tanggal dan jam mulai maupun selesai wajib diisi.");
      return;
    }
    if (endDateObj <= startDateObj) {
      reportFormError("Waktu selesai harus setelah waktu mulai.");
      return;
    }

    const normalizedWorkUrl = workUrl.trim()
      ? normalizeOptionalHttpUrl(workUrl)
      : undefined;
    if (isLinkingWork && workUrl.trim() && !normalizedWorkUrl) {
      reportFormError(
        "Tautan referensi karya harus berupa alamat web yang valid (https://...).",
      );
      return;
    }

    let parsedCapacity: number | undefined;
    if (!isUnlimitedCapacity) {
      const numericCap = Number(capacityInput.trim());
      if (
        !capacityInput.trim() ||
        !Number.isInteger(numericCap) ||
        numericCap < 1 ||
        numericCap > 10000
      ) {
        reportFormError(
          "Kapasitas kursi harus berupa angka bulat antara 1 hingga 10.000.",
        );
        return;
      }
      parsedCapacity = numericCap;
    }

    const sanitizedCoHosts: EventCoHostDto[] = coHosts
      .map((item) => {
        const cleanName = item.name.trim();
        const cleanRole = item.roleLabel?.trim();
        const cleanAvatar = sanitizeCoHostAvatarUrl(item.avatarUrl);
        return {
          ...(item.userId ? { userId: item.userId } : {}),
          name: cleanName,
          ...(cleanAvatar ? { avatarUrl: cleanAvatar } : {}),
          ...(cleanRole ? { roleLabel: cleanRole } : {}),
        };
      })
      .filter((item) => Boolean(item.name));

    const normalizedQuestions: EventRegistrationQuestionDto[] = [];
    for (let i = 0; i < registrationQuestions.length; i += 1) {
      const q = registrationQuestions[i];
      const cleanLabel = q.label.trim();
      if (cleanLabel.length < 2) {
        reportFormError(
          `Isi teks pertanyaan ${i + 1} pada formulir pendaftaran (minimal 2 karakter).`,
        );
        return;
      }
      if (q.type === "select" || q.type === "multi_select") {
        const cleanOptions = (q.options ?? [])
          .map((opt) => opt.trim())
          .filter(Boolean);
        if (cleanOptions.length < 2) {
          reportFormError(
            `Pertanyaan "${cleanLabel}" harus memiliki minimal 2 pilihan jawaban.`,
          );
          return;
        }
        normalizedQuestions.push({
          id: q.id,
          type: q.type,
          label: cleanLabel,
          required: q.required,
          options: cleanOptions,
        });
        continue;
      }
      normalizedQuestions.push({
        id: q.id,
        type: q.type,
        label: cleanLabel,
        ...(q.placeholder?.trim() ? { placeholder: q.placeholder.trim() } : {}),
        required: q.required,
      });
    }

    try {
      const payload: CreateEventInput = {
        calendarId: effectiveCalendarId,
        bookId: isLinkingWork && selectedBookId ? selectedBookId : undefined,
        title: title.trim(),
        description: description.trim(),
        logisticsNotes: logisticsNotes.trim() || undefined,
        coverUrl,
        themePreset: encodeEventThemeSpec(themeSpec),
        visibility,
        eventType,
        categoryTag: categoryTag.trim() || "Literasi",
        format: activeFormat,
        venueName:
          activeFormat !== "online"
            ? locationState.venueName?.trim() || undefined
            : undefined,
        venueAddress:
          activeFormat !== "online"
            ? locationState.venueAddress?.trim() || undefined
            : undefined,
        city:
          activeFormat !== "online"
            ? locationState.city?.trim() || undefined
            : undefined,
        district:
          activeFormat !== "online"
            ? locationState.district?.trim() || undefined
            : undefined,
        latitude:
          activeFormat !== "online" ? locationState.latitude : undefined,
        longitude:
          activeFormat !== "online" ? locationState.longitude : undefined,
        placeSourceLat:
          activeFormat !== "online" ? locationState.placeSourceLat : undefined,
        placeSourceLng:
          activeFormat !== "online" ? locationState.placeSourceLng : undefined,
        onlineMeetingUrl:
          activeFormat !== "offline" ? normalizedMeetingUrl : undefined,
        hideAddressUntilApproved:
          activeFormat !== "online"
            ? locationState.hideAddressUntilApproved
            : false,
        startsAt: startDateObj.toISOString(),
        endsAt: endDateObj.toISOString(),
        timezone: "Asia/Jakarta",
        capacity: parsedCapacity,
        requiresApproval,
        allowWaitlist: true,
        registrationQuestions: normalizedQuestions,
        coHosts: sanitizedCoHosts,
      };

      if (isLinkingWork && workTitle.trim()) {
        payload.featuredWork = {
          mediaType: workMediaType,
          title: workTitle.trim(),
          creator: workCreator.trim() || undefined,
          externalUrl: normalizedWorkUrl,
        };
      }

      const res = await createEventMutation.mutateAsync(payload);
      void uploadEventOgCard(res);
      onClose();
      onSuccess?.(res.slug);
    } catch (err: unknown) {
      reportFormError(formatEventApiError(err, "Gagal membuat acara."));
    }
  };

  const themeVars = resolveEventThemeVars(themeSpec);
  const currentEventTypeLabel = getEventTypeLabel(eventType);
  const descriptionExcerpt = eventDescriptionToPlainExcerpt(description);
  const effectiveMeetingUrl = locationState.onlineMeetingUrl || "";
  const normalizedPreviewMeeting =
    normalizeOptionalHttpUrl(effectiveMeetingUrl);
  const detectedMeetingPlatform = detectMeetingPlatform(
    normalizedPreviewMeeting || effectiveMeetingUrl,
  );
  const previewPlatformMeta = getMeetingPlatformMeta(detectedMeetingPlatform);
  const scheduleMeta = formatDurationBadge(
    startDate,
    startTime,
    endDate,
    endTime,
  );
  const linkedWorkLabel =
    isLinkingWork && workTitle.trim() ? workTitle.trim() : null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col text-foreground ${themeVars.darkClass}`}
      style={{ ...themeVars.backdropStyle, overscrollBehavior: "contain" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-dialog-title"
    >
      <EventAtmosphereBackdrop spec={themeSpec} variant="studio" />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <header
          style={themeVars.glassElevatedStyle}
          className="evt-glass-elevated relative z-30 shrink-0 border-b px-3 sm:px-6 lg:px-8"
        >
          <div className="mx-auto flex h-14 max-w-[1000px] items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Kembali"
                style={{
                  backgroundColor: "var(--evt-control-bg, var(--background))",
                  borderColor: "var(--evt-border-subtle, var(--border))",
                }}
                className="inline-flex min-h-11 sm:min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Kembali</span>
              </button>
              <span
                aria-hidden="true"
                className="hidden h-5 w-px bg-[var(--evt-border-subtle,var(--border))] sm:block"
              />
              <h1
                id="create-event-dialog-title"
                className="truncate font-serif text-base font-bold text-foreground sm:text-lg"
              >
                <span className="sm:hidden">Acara Baru</span>
                <span className="hidden sm:inline">Lembar Undangan Baru</span>
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div ref={visibilityMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={isVisibilityMenuOpen}
                  aria-haspopup="menu"
                  aria-label={`Visibilitas acara: ${visibility === "public" ? "Publik" : "Tautan Pribadi"}`}
                  onClick={() => setIsVisibilityMenuOpen((prev) => !prev)}
                  style={{
                    backgroundColor: "var(--evt-control-bg, var(--background))",
                    borderColor: "var(--evt-border-subtle, var(--border))",
                  }}
                  className="inline-flex min-h-11 sm:min-h-10 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {visibility === "public" ? (
                    <Globe className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Lock className="size-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {visibility === "public" ? "Publik" : "Privat"}
                  </span>
                  <ChevronDown
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>

                {isVisibilityMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Visibilitas acara"
                    className="absolute right-0 top-11 z-50 w-52 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl"
                  >
                    {(
                      [
                        {
                          id: "public",
                          label: "Publik",
                          desc: "Tampil di halaman Agenda",
                          Icon: Globe,
                        },
                        {
                          id: "private_link",
                          label: "Tautan Pribadi",
                          desc: "Hanya lewat tautan undangan",
                          Icon: Lock,
                        },
                      ] as const
                    ).map(({ id, label, desc, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={visibility === id}
                        onClick={() => {
                          setVisibility(id);
                          setIsVisibilityMenuOpen(false);
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          visibility === id
                            ? "bg-[var(--color-accent-soft)] text-foreground"
                            : "hover:bg-muted text-foreground"
                        }`}
                      >
                        <Icon
                          className="mt-0.5 size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="block font-semibold">{label}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {desc}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button
                type="submit"
                form="create-event-studio-form"
                disabled={createEventMutation.isPending || !effectiveCalendarId}
                style={themeVars.ctaPrimaryStyle}
                className="min-h-11 sm:min-h-10 rounded-lg px-4 sm:px-5 text-xs sm:text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {createEventMutation.isPending
                  ? "Menerbitkan..."
                  : "Buat Acara"}
              </Button>
            </div>
          </div>
        </header>

        <div
          ref={scrollContainerRef}
          data-lenis-prevent
          className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-3.5"
          style={{ overscrollBehavior: "contain" }}
        >
          <form
            id="create-event-studio-form"
            noValidate
            onSubmit={handleSubmit}
            className="mx-auto w-full max-w-[1000px] space-y-3"
          >
            {errorMsg && (
              <div
                ref={errorBannerRef}
                tabIndex={-1}
                role="alert"
                className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-4 py-3 text-xs font-medium text-[var(--color-error)] outline-none"
              >
                {errorMsg}
              </div>
            )}

            {/* Editorial Broadsheet Invitation Sheet */}
            <div
              style={themeVars.glassSurfaceStyle}
              className="evt-glass overflow-visible rounded-2xl border shadow-sm"
            >
              {/* Band 1: Split Masthead (Title & Metadata left, Book-jacket Poster right) */}
              <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-x-3 gap-y-3 p-3.5 sm:px-6 sm:py-4 lg:grid-cols-[minmax(0,1fr)_188px] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-x-7 lg:gap-y-2.5">
                {/* Publisher / Calendar Overline */}
                <div
                  ref={calendarMenuRef}
                  className="relative z-30 col-span-2 flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2 lg:col-span-1 lg:col-start-1 lg:row-start-1"
                >
                  <span className="font-mono text-[10px] tracking-wider text-muted-foreground sm:text-[11px]">
                    DITERBITKAN OLEH
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCalendarMenuOpen((prev) => !prev)}
                    aria-expanded={isCalendarMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Pilih kalender penyelenggara"
                    className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-lg border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                  >
                    <span
                      className="size-2 shrink-0 rounded-full bg-[var(--color-accent)]"
                      aria-hidden="true"
                    />
                    <span className="truncate sm:max-w-[240px]">
                      {activeCalendar
                        ? activeCalendar.name
                        : "Pilih Kalender Komunitas"}
                    </span>
                    <ChevronDown
                      className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                        isCalendarMenuOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isCalendarMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Daftar kalender kelolaan"
                      className="absolute left-0 top-full mt-1.5 z-50 w-72 max-w-[calc(100vw-48px)] rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
                      style={{ overscrollBehavior: "contain" }}
                    >
                      <div className="px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                        Kalender Kelolaan
                      </div>
                      {managedCalendars.length === 0 ? (
                        <div className="p-2.5 text-xs text-muted-foreground">
                          Anda belum memiliki kalender komunitas terverifikasi.
                        </div>
                      ) : (
                        <div
                          data-lenis-prevent
                          className="max-h-56 space-y-0.5 overflow-y-auto"
                        >
                          {managedCalendars.map((cal) => (
                            <button
                              key={cal.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={effectiveCalendarId === cal.id}
                              onClick={() => {
                                setSelectedCalendarId(cal.id);
                                setIsCalendarMenuOpen(false);
                              }}
                              className={`flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 text-left text-xs transition-colors cursor-pointer ${
                                effectiveCalendarId === cal.id
                                  ? "bg-[var(--color-accent-soft)] font-semibold text-foreground"
                                  : "text-foreground hover:bg-muted"
                              }`}
                            >
                              <span className="truncate">{cal.name}</span>
                              {effectiveCalendarId === cal.id && (
                                <Check className="size-3.5 shrink-0 text-[var(--color-accent)]" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="mt-1 space-y-0.5 border-t border-border pt-1">
                        {activeCalendar && (
                          <Link
                            to="/c/$slug"
                            params={{ slug: activeCalendar.slug }}
                            onClick={() => {
                              setIsCalendarMenuOpen(false);
                              onClose();
                            }}
                            className="flex min-h-10 w-full items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            <Plus
                              className="size-3.5 text-[var(--color-accent)]"
                              aria-hidden="true"
                            />
                            <span>Kelola Pengurus Komunitas</span>
                          </Link>
                        )}
                        <Link
                          to="/partner-program"
                          onClick={() => {
                            setIsCalendarMenuOpen(false);
                            onClose();
                          }}
                          className="flex min-h-10 w-full items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[var(--color-accent-text)] hover:bg-muted"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          <span>Daftarkan Komunitas</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bare Editorial Display Title */}
                <div className="col-start-1 row-start-2 self-center lg:row-start-2 lg:self-start">
                  <label htmlFor="create-event-title" className="sr-only">
                    Nama Acara
                  </label>
                  <input
                    id="create-event-title"
                    type="text"
                    required
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Judul Acara Anda..."
                    style={{ fontFamily: themeVars.fontFamily }}
                    className="w-full bg-transparent py-1 text-xl sm:text-3xl lg:text-4xl font-bold leading-tight tracking-tight text-foreground placeholder:text-muted-foreground/50 outline-none"
                  />
                </div>

                {/* Right Portrait Book-Jacket Poster & Preset Strip */}
                <div className="contents lg:col-start-2 lg:row-start-1 lg:row-span-4 lg:flex lg:flex-col lg:gap-2">
                  <div className="relative col-start-2 row-start-2 w-full self-start">
                    <img
                      src={coverUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-1.5 scale-105 rounded-2xl object-cover blur-2xl opacity-30 sm:inset-2"
                    />
                    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[3px_10px_10px_3px] border border-[var(--evt-border-subtle,var(--border))] bg-muted shadow-md lg:rounded-[4px_12px_12px_4px]">
                      <img
                        src={coverUrl}
                        alt="Poster acara"
                        className="size-full object-cover"
                      />
                      <label
                        aria-label="Unggah poster acara"
                        title="Unggah poster acara"
                        className="absolute bottom-1.5 right-1.5 inline-flex size-9 items-center justify-center rounded-full border border-white/25 bg-black/75 text-white shadow-md backdrop-blur-xs transition-colors hover:bg-black/90 cursor-pointer focus-within:outline-2 focus-within:outline-white lg:bottom-2.5 lg:right-2.5 lg:size-10"
                      >
                        {isUploadingPoster ? (
                          <Loader2
                            className="size-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <Camera className="size-4" aria-hidden="true" />
                        )}
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/webp"
                          onChange={(event) => void handlePosterUpload(event)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="col-span-2 grid grid-cols-4 gap-2 lg:gap-1.5">
                    {PRESET_EVENT_BANNERS.map((preset, idx) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCoverUrl(preset)}
                        aria-label={`Pilih poster bawaan ${idx + 1}`}
                        aria-pressed={coverUrl === preset}
                        className={`h-11 w-full overflow-hidden rounded-md border-2 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-ring lg:h-auto lg:aspect-[4/3] lg:min-h-9 ${
                          coverUrl === preset
                            ? "border-[var(--color-accent)] scale-[1.03]"
                            : "border-[var(--evt-border-subtle,var(--border))] opacity-75 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={preset}
                          alt=""
                          className="size-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Literary Metadata Strip */}
                <div className="col-span-2 grid grid-cols-2 gap-1.5 text-xs sm:flex sm:flex-wrap sm:items-center sm:gap-2 lg:col-span-1 lg:col-start-1 lg:row-start-3 lg:self-start">
                  <button
                    type="button"
                    onClick={() => setIsTypeModalOpen(true)}
                    className="inline-flex min-h-10 w-full items-center gap-1.5 rounded-md border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 font-medium text-foreground transition-colors hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:w-auto"
                  >
                    <span>{currentEventTypeLabel}</span>
                  </button>

                  {isTagEditing ? (
                    <div className="inline-flex min-h-10 w-full items-center gap-1 rounded-md border border-[var(--color-accent)] bg-[var(--color-paper)] px-2 sm:min-h-9 sm:w-auto">
                      <span className="font-mono text-xs text-muted-foreground">
                        #
                      </span>
                      <input
                        autoFocus
                        type="text"
                        value={categoryTag}
                        maxLength={50}
                        aria-label="Tag topik acara"
                        onChange={(e) => setCategoryTag(e.target.value)}
                        onBlur={() => setIsTagEditing(false)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") {
                            e.preventDefault();
                            setIsTagEditing(false);
                          }
                        }}
                        className="w-full bg-transparent font-mono text-xs text-foreground outline-none sm:w-24"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsTagEditing(true)}
                      className="inline-flex min-h-10 w-full items-center rounded-md border border-dashed border-[var(--evt-border-subtle,var(--border))] px-2.5 font-mono text-xs text-muted-foreground transition-colors hover:border-[var(--color-accent)] hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:w-auto"
                    >
                      <span className="truncate">
                        #{categoryTag.trim() || "Topik"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsLinkingWork(true);
                      setActiveSubDialog("work");
                    }}
                    className={`inline-flex min-h-10 w-full items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:w-auto ${
                      linkedWorkLabel
                        ? "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)]/50 text-foreground"
                        : "border-dashed border-[var(--evt-border-subtle,var(--border))] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <BookOpen
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate sm:max-w-[180px]">
                      {linkedWorkLabel ?? "Kaitkan Karya"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSubDialog("cohosts")}
                    className={`inline-flex min-h-10 w-full items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:w-auto ${
                      coHosts.length > 0
                        ? "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)]/50 text-foreground"
                        : "border-dashed border-[var(--evt-border-subtle,var(--border))] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Users className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {coHosts.length > 0
                        ? `${coHosts.length} Kolaborator`
                        : "Kolaborator"}
                    </span>
                  </button>
                </div>

                {/* Description Lead Rule */}
                <button
                  type="button"
                  onClick={() => setIsDescriptionOpen(true)}
                  className="group col-span-2 flex min-h-11 w-full items-start justify-between gap-3 border-t border-dashed border-[var(--evt-border-subtle,var(--border))] pt-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring rounded-sm lg:col-span-1 lg:col-start-1 lg:row-start-4 lg:self-end"
                >
                  <span className="flex min-w-0 items-start gap-2.5">
                    <AlignLeft
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                      aria-hidden="true"
                    />
                    <span
                      className={`line-clamp-2 text-sm leading-relaxed ${
                        descriptionExcerpt
                          ? "text-foreground"
                          : "text-muted-foreground group-hover:text-foreground"
                      }`}
                    >
                      {descriptionExcerpt ||
                        "Tulis sinopsis singkat, susunan sesi, atau catatan pembuka acara..."}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--color-accent-text)] group-hover:underline">
                    {descriptionExcerpt ? "Sunting" : "Tulis"}
                  </span>
                </button>
              </div>

              {/* Band 2: Ruled Two-Column Ledger (Jadwal & Tempat | Pendaftaran & Logistik) */}
              <div className="grid grid-cols-1 border-t border-[var(--evt-border-subtle,var(--border))] lg:grid-cols-2">
                {/* Jadwal & Tempat */}
                <section
                  aria-label="Jadwal dan tempat"
                  className="relative z-20 space-y-2.5 p-3.5 sm:px-6 sm:py-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Jadwal &amp; Tempat
                    </h2>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-muted-foreground">
                        GMT+07:00 WIB
                      </span>
                      {scheduleMeta.durationLabel && (
                        <span
                          className={`font-semibold ${
                            scheduleMeta.isInvalid
                              ? "text-[var(--color-error)]"
                              : "text-[var(--color-accent-text)]"
                          }`}
                        >
                          · {scheduleMeta.durationLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--evt-border-subtle,var(--border))] border-y border-[var(--evt-border-subtle,var(--border))]">
                    <div className="flex items-center gap-2 py-2 sm:gap-2.5 sm:py-1.5">
                      <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground sm:w-12">
                        Mulai
                      </span>
                      <input
                        aria-label="Tanggal mulai"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-md border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 text-xs text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:h-9"
                      />
                      <input
                        aria-label="Jam mulai"
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="h-10 w-[116px] shrink-0 rounded-md border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 font-mono text-xs text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:h-9"
                      />
                    </div>
                    <div className="flex items-center gap-2 py-2 sm:gap-2.5 sm:py-1.5">
                      <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground sm:w-12">
                        Akhir
                      </span>
                      <input
                        aria-label="Tanggal selesai"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-md border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 text-xs text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:h-9"
                      />
                      <input
                        aria-label="Jam selesai"
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="h-10 w-[116px] shrink-0 rounded-md border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 font-mono text-xs text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:h-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-0.5">
                    <LocationPickerPopover
                      variant="ruled"
                      value={locationState}
                      onChange={setLocationState}
                    />

                    {locationState.format !== "offline" && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-3 py-2 text-xs">
                        <Video
                          className="size-4 shrink-0 text-[var(--color-water)]"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          inputMode="url"
                          aria-label="Tautan rapat virtual"
                          value={effectiveMeetingUrl}
                          onChange={(e) =>
                            setLocationState((prev) => ({
                              ...prev,
                              onlineMeetingUrl: e.target.value,
                            }))
                          }
                          placeholder="Tempel tautan Google Meet, Zoom, atau ruang virtual..."
                          className="h-8 min-w-[160px] flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
                        />
                        {normalizedPreviewMeeting && (
                          <span className="rounded-md bg-[var(--color-green-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-green)]">
                            {previewPlatformMeta.label}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                {/* Pendaftaran & Logistik */}
                <section
                  aria-label="Pendaftaran dan logistik"
                  className="space-y-1.5 border-t border-[var(--evt-border-subtle,var(--border))] p-3.5 sm:px-6 sm:py-3.5 lg:border-l lg:border-t-0"
                >
                  <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Pendaftaran &amp; Logistik
                  </h2>

                  <div className="divide-y divide-[var(--evt-border-subtle,var(--border))] text-xs">
                    {/* Ticket Price */}
                    <div className="relative flex items-center justify-between gap-3 py-0.5 sm:py-1.5">
                      <span className="flex items-center gap-2.5 font-medium text-foreground">
                        <Ticket
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Harga Tiket</span>
                      </span>
                      <button
                        type="button"
                        aria-expanded={isPaymentPopoverOpen}
                        onClick={() => setIsPaymentPopoverOpen((prev) => !prev)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-black/5 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                      >
                        <span>Gratis</span>
                        <Pencil className="size-3" aria-hidden="true" />
                      </button>

                      {isPaymentPopoverOpen && (
                        <div
                          role="dialog"
                          aria-label="Info tiket berbayar"
                          className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl space-y-2 sm:top-10"
                        >
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            Tiket berbayar untuk agenda komunitas sedang
                            disiapkan. Saat ini semua acara gratis.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setIsPaymentPopoverOpen(false)}
                            className="h-9 w-full text-xs sm:h-8"
                          >
                            Mengerti
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Requires Approval switch */}
                    <div className="flex items-center justify-between gap-3 py-0.5 sm:py-1.5">
                      <span className="flex items-center gap-2.5 font-medium text-foreground">
                        <Lock
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Persetujuan Host</span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={requiresApproval}
                        aria-label="Memerlukan persetujuan host"
                        onClick={() => setRequiresApproval((prev) => !prev)}
                        className="inline-flex min-h-11 min-w-11 items-center justify-end rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9"
                      >
                        <span
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors motion-reduce:transition-none ${
                            requiresApproval
                              ? "bg-[var(--color-accent)]"
                              : "border border-[var(--color-rule)] bg-[var(--color-paper-3)]"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`inline-block size-5 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none ${
                              requiresApproval
                                ? "translate-x-5"
                                : "translate-x-0.5"
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Capacity inline editor */}
                    <div className="flex items-center justify-between gap-3 py-0.5 sm:py-1.5">
                      <span className="flex items-center gap-2.5 font-medium text-foreground">
                        <Users
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Kapasitas</span>
                      </span>
                      {isCapacityEditing ? (
                        <div className="flex items-center gap-1.5 py-1 sm:py-0">
                          <input
                            autoFocus
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            aria-label="Jumlah kursi maksimal"
                            value={isUnlimitedCapacity ? "" : capacityInput}
                            placeholder="∞"
                            onChange={(e) => {
                              const digits = e.target.value.replace(
                                /[^0-9]/g,
                                "",
                              );
                              if (!digits) {
                                setIsUnlimitedCapacity(true);
                                setCapacityInput("");
                              } else {
                                setIsUnlimitedCapacity(false);
                                setCapacityInput(digits);
                              }
                            }}
                            className="h-9 w-16 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 text-center font-mono text-xs text-foreground outline-none focus:border-[var(--color-focus)] sm:h-8"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setIsUnlimitedCapacity(true);
                              setCapacityInput("");
                              setIsCapacityEditing(false);
                            }}
                            className="min-h-9 px-1.5 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer sm:min-h-0 sm:px-0"
                          >
                            Reset
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsCapacityEditing(false)}
                            className="min-h-9 rounded-md bg-[var(--color-paper-3)] px-2.5 py-1 text-[11px] font-semibold text-foreground cursor-pointer sm:min-h-0 sm:px-2"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsCapacityEditing(true)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-black/5 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                        >
                          <span className="tabular-nums">
                            {isUnlimitedCapacity
                              ? "Tak terbatas"
                              : `${capacityInput || "1"} kursi`}
                          </span>
                          <Pencil className="size-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Registration Questions modal trigger */}
                    <div className="flex items-center justify-between gap-3 py-0.5 sm:py-1.5">
                      <span className="flex items-center gap-2.5 font-medium text-foreground">
                        <ClipboardList
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Formulir Pendaftaran</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveSubDialog("questions")}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-black/5 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                      >
                        <span
                          className={
                            registrationQuestions.length > 0
                              ? "font-semibold text-[var(--color-accent-text)]"
                              : ""
                          }
                        >
                          {registrationQuestions.length > 0
                            ? `${registrationQuestions.length} pertanyaan`
                            : "Atur pertanyaan"}
                        </span>
                        <Pencil className="size-3" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Logistics note modal trigger */}
                    <div className="flex items-center justify-between gap-3 py-0.5 sm:py-1.5">
                      <span className="flex items-center gap-2.5 font-medium text-foreground">
                        <Info
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Catatan Logistik</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveSubDialog("logistics")}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-black/5 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                      >
                        <span className="max-w-[140px] truncate">
                          {logisticsNotes.trim() || "Opsional"}
                        </span>
                        <Pencil className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </section>
              </div>

              {/* Band 3: Inline Print-Theme Colophon Footer */}
              <div className="flex flex-col gap-2.5 border-t border-[var(--evt-border-subtle,var(--border))] px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 sm:py-2.5">
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:order-1 sm:mr-1">
                    Suasana Cetak
                  </span>
                  <div className="flex items-center gap-1.5 sm:order-3">
                    <button
                      type="button"
                      aria-expanded={isThemeOpen}
                      onClick={() => setIsThemeOpen((prev) => !prev)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] px-2.5 text-[11px] font-medium text-foreground hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                    >
                      <span>Tema Lain</span>
                      <ChevronsUpDown
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={handleShuffleTheme}
                      aria-label="Acak tema acara"
                      title="Racik tema"
                      className="inline-flex size-10 items-center justify-center rounded-lg border border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] text-foreground hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:size-9"
                    >
                      <Shuffle className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid w-full grid-cols-5 gap-1.5 sm:order-2 sm:mr-auto sm:flex sm:w-auto sm:items-center sm:gap-2">
                  {EVENT_THEME_PRESETS.slice(0, 5).map((preset) => {
                    const selected = themeSpec.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-label={`Pilih tema ${preset.name}`}
                        aria-pressed={selected}
                        onClick={() => setThemeSpec({ ...preset.defaults })}
                        className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:justify-start ${
                          selected
                            ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 text-foreground font-semibold"
                            : "border-[var(--evt-border-subtle,var(--border))] bg-[var(--evt-control-bg,var(--background))] text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span className="inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border border-black/10 sm:size-5">
                          <ThemeMiniatureGraphic
                            compact
                            styleId={preset.defaults.style}
                            bg={preset.thumbBg}
                            paper={preset.thumbPaper}
                            ink={preset.thumbInk}
                            accent={preset.thumbAccent}
                          />
                        </span>
                        <span className="hidden sm:inline">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </form>
        </div>
        {isThemeOpen && (
          <EventAtmosphereDock value={themeSpec} onChange={setThemeSpec} />
        )}
      </div>

      <EventTypePickerModal
        open={isTypeModalOpen}
        value={eventType}
        onSelect={setEventType}
        onClose={() => setIsTypeModalOpen(false)}
      />

      <EventDescriptionDialog
        open={isDescriptionOpen}
        value={description}
        onSave={setDescription}
        onClose={() => setIsDescriptionOpen(false)}
      />

      <CreateEventSubDialog
        open={activeSubDialog === "questions"}
        title="Formulir Pendaftaran"
        subtitle="Tambahkan pertanyaan yang diisi peserta saat mendaftar."
        maxWidthClass="max-w-xl"
        onClose={() => setActiveSubDialog(null)}
      >
        <EventRegistrationQuestionsEditor
          embedded
          questions={registrationQuestions}
          onChange={setRegistrationQuestions}
          requiresApproval={requiresApproval}
          idPrefix="create-reg-q"
        />
      </CreateEventSubDialog>

      <CreateEventSubDialog
        open={activeSubDialog === "work"}
        title="Kaitkan Karya"
        subtitle="Pilih buku katalog AnzaBook (sampel terbuka otomatis) atau tautkan film/artikel."
        onClose={() => {
          if (!workTitle.trim() && !selectedBookId && !workUrl.trim()) {
            setIsLinkingWork(false);
          }
          setActiveSubDialog(null);
        }}
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-2">
            {(["book", "film", "article", "other"] as const).map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => {
                  setWorkMediaType(mt);
                  if (mt !== "book") setSelectedBookId("");
                }}
                className={`min-h-10 rounded-xl border px-3 text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                  workMediaType === mt
                    ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] font-semibold text-foreground"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                }`}
              >
                {mt === "book"
                  ? "Buku"
                  : mt === "film"
                    ? "Film"
                    : mt === "article"
                      ? "Artikel"
                      : "Lainnya"}
              </button>
            ))}
          </div>

          {workMediaType === "book" && (
            <div className="space-y-1.5">
              <button
                type="button"
                aria-expanded={isBookPickerOpen}
                onClick={() => setIsBookPickerOpen((prev) => !prev)}
                className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-left text-xs text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="truncate">
                  {selectedBook
                    ? `${selectedBook.title} (${selectedBook.author})`
                    : "Pilih buku dari katalog (opsional)"}
                </span>
                <ChevronDown
                  className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                    isBookPickerOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isBookPickerOpen && (
                <div className="rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-md space-y-2">
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5">
                    <Search
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                      placeholder="Cari judul buku atau penulis..."
                      aria-label="Cari buku katalog"
                      className="h-9 w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBookId("");
                        setIsBookPickerOpen(false);
                      }}
                      className="flex min-h-10 w-full items-center rounded-lg px-2.5 text-left text-xs text-muted-foreground hover:bg-muted cursor-pointer"
                    >
                      Tanpa buku katalog
                    </button>
                    {filteredBooks.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBookId(b.id);
                          setWorkTitle(b.title);
                          setWorkCreator(b.author);
                          setIsBookPickerOpen(false);
                        }}
                        className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          selectedBookId === b.id
                            ? "bg-[var(--color-accent-soft)] font-semibold text-foreground"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        <span className="truncate">
                          {b.title}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({b.author})
                          </span>
                        </span>
                        {selectedBookId === b.id && (
                          <Check className="size-3.5 shrink-0 text-[var(--color-accent)]" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Input
              value={workTitle}
              onChange={(e) => setWorkTitle(e.target.value)}
              placeholder="Judul karya"
              className="h-11 bg-[var(--color-paper-2)] text-xs"
            />
            <Input
              value={workCreator}
              onChange={(e) => setWorkCreator(e.target.value)}
              placeholder="Penulis atau sutradara"
              className="h-11 bg-[var(--color-paper-2)] text-xs"
            />
          </div>

          <Input
            value={workUrl}
            onChange={(e) => setWorkUrl(e.target.value)}
            type="text"
            inputMode="url"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Tautan referensi (https://...)"
            className="h-11 bg-[var(--color-paper-2)] text-xs"
          />

          {linkedWorkLabel && (
            <button
              type="button"
              onClick={() => {
                setSelectedBookId("");
                setWorkTitle("");
                setWorkCreator("");
                setWorkUrl("");
                setIsLinkingWork(false);
              }}
              className="text-xs font-medium text-[var(--color-error)] hover:underline cursor-pointer"
            >
              Hapus kaitan karya
            </button>
          )}
        </div>
      </CreateEventSubDialog>

      <CreateEventSubDialog
        open={activeSubDialog === "cohosts"}
        title="Kolaborator Acara"
        subtitle="Tambahkan penulis, narasumber, atau komunitas pendamping."
        onClose={() => setActiveSubDialog(null)}
      >
        <EventCoHostsField
          variant="ruled"
          coHosts={coHosts}
          onChange={setCoHosts}
          calendarSlug={activeCalendar?.slug}
          calendars={calendars}
        />
      </CreateEventSubDialog>

      <CreateEventSubDialog
        open={activeSubDialog === "logistics"}
        title="Catatan Logistik Peserta"
        subtitle="Tampil hanya bagi peserta yang sudah disetujui atau terdaftar."
        onClose={() => setActiveSubDialog(null)}
      >
        <textarea
          rows={3}
          maxLength={3000}
          aria-label="Catatan logistik peserta"
          value={logisticsNotes}
          onChange={(e) => setLogisticsNotes(e.target.value)}
          placeholder="Misal: bawa buku catatan, masuk lewat pintu samping, atau kode akses ruang..."
          className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--color-focus)]"
        />
      </CreateEventSubDialog>
    </div>
  );
}
