import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  MAX_PINNED_TIMELINES,
  normalizeFeedTopicLabel,
  normalizeFeedTopicSlug,
  type FeedTopicIconKey,
} from "@starter/shared/feed-topics";
import type {
  FeedTopicOptionDto,
  PinnedTimelineDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useFeedTopics,
  usePinFeedTopic,
  useReorderFeedPins,
  useUnpinFeedTopic,
} from "../hooks";
import { FeedTopicIcon } from "./feed-topic-icon";

type FeedTopicsDialogProps = {
  open: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  pinnedTimelines: PinnedTimelineDto[];
  activeTopic?: string | null;
  onSelectTopic: (topicLabel: string) => void;
  onRequireAuth: () => void;
};

const INITIAL_VISIBLE_COUNT = 6;

function formatTopicMeta(option: FeedTopicOptionDto): string | null {
  const parts: string[] = [];
  if (option.postCount > 0) parts.push(`${option.postCount} kiriman`);
  if (option.bookCount > 0) parts.push(`${option.bookCount} buku`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function FeedTopicsDialog({
  open,
  onClose,
  isAuthenticated,
  pinnedTimelines,
  activeTopic,
  onSelectTopic,
  onRequireAuth,
}: FeedTopicsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const searchId = useId();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isEditingPins, setIsEditingPins] = useState(false);
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const topicsQuery = useFeedTopics(debouncedQuery, open);
  const pinMutation = usePinFeedTopic();
  const unpinMutation = useUnpinFeedTopic();
  const reorderMutation = useReorderFeedPins();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      const focusTimer = window.setTimeout(
        () => searchInputRef.current?.focus(),
        40,
      );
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
    setQuery("");
    setDebouncedQuery("");
    setIsEditingPins(false);
    setShowAllTopics(false);
    setErrorMessage(null);
    onClose();
  };

  const pinnedSlugSet = useMemo(
    () => new Set(pinnedTimelines.map((p) => p.topicSlug)),
    [pinnedTimelines],
  );

  const activeSlug = activeTopic ? normalizeFeedTopicSlug(activeTopic) : null;

  const combinedTopics = useMemo(() => {
    const data = topicsQuery.data;
    if (!data) return [];
    const seen = new Set<string>();
    const list: FeedTopicOptionDto[] = [];
    for (const item of [...data.curatedTopics, ...data.liveTopics]) {
      if (seen.has(item.slug)) continue;
      seen.add(item.slug);
      list.push(item);
    }
    return list;
  }, [topicsQuery.data]);

  const normalizedInput = normalizeFeedTopicLabel(query);
  const inputSlug = normalizeFeedTopicSlug(normalizedInput);
  const canCreateCustomTopic =
    normalizedInput.length >= 2 &&
    inputSlug.length > 0 &&
    !combinedTopics.some(
      (t) =>
        t.slug === inputSlug ||
        t.label.toLowerCase() === normalizedInput.toLowerCase(),
    );

  const displayedTopics =
    showAllTopics || debouncedQuery.length > 0
      ? combinedTopics
      : combinedTopics.slice(0, INITIAL_VISIBLE_COUNT);
  const remainingTopicsCount = Math.max(
    0,
    combinedTopics.length - displayedTopics.length,
  );

  const handleTogglePin = async (label: string, iconKey?: FeedTopicIconKey) => {
    if (!isAuthenticated) {
      onClose();
      onRequireAuth();
      return;
    }
    setErrorMessage(null);
    const slug = normalizeFeedTopicSlug(label);
    try {
      if (pinnedSlugSet.has(slug)) {
        await unpinMutation.mutateAsync(slug);
      } else {
        await pinMutation.mutateAsync({ label, iconKey });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Gagal memperbarui topik tersemat. Coba lagi.");
      }
    }
  };

  const handleMovePin = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pinnedTimelines.length) return;
    setErrorMessage(null);
    const slugs = pinnedTimelines.map((p) => p.topicSlug);
    const [moved] = slugs.splice(index, 1);
    slugs.splice(target, 0, moved!);
    try {
      await reorderMutation.mutateAsync({ slugs });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Gagal mengubah urutan topik.");
      }
    }
  };

  const handleOpenTopic = (label: string) => {
    onSelectTopic(label);
    handleClose();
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
          <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 px-5 py-3.5 backdrop-blur-md">
            <h2
              id={titleId}
              className="font-serif text-lg font-bold tracking-tight"
            >
              Topik Linimasa
            </h2>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup Topik Linimasa"
              className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <div className="flex flex-col gap-5 p-5">
            {/* Search or free-text topic input */}
            <div>
              <label htmlFor={searchId} className="sr-only">
                Cari atau ketik topik linimasa
              </label>
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id={searchId}
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  maxLength={64}
                  placeholder="Cari atau ketik topik apa saja (mis. teknologi, startup, filsafat)"
                  className="w-full min-h-11 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-[var(--color-accent)] focus:outline-none"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Hapus pencarian topik"
                    className="absolute right-0.5 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {errorMessage}
              </div>
            )}

            {/* Custom free-text topic action */}
            {canCreateCustomTopic && (
              <section className="rounded-2xl border border-[var(--color-accent)]/35 bg-[var(--color-paper)] p-3">
                <p className="px-1 text-[11px] font-medium text-muted-foreground mb-2">
                  Topik bebas pilihan Anda
                </p>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenTopic(normalizedInput)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-muted/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
                      <Plus className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        Buka linimasa &ldquo;{normalizedInput}&rdquo;
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Tampilkan kiriman yang membahas topik ini
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={pinMutation.isPending}
                    onClick={() => void handleTogglePin(normalizedInput)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Pin className="size-3.5" aria-hidden="true" />
                    <span>
                      {pinnedSlugSet.has(inputSlug) ? "Lepas" : "Sematkan"}
                    </span>
                  </button>
                </div>
              </section>
            )}

            {/* Pinned topics section */}
            {isAuthenticated && pinnedTimelines.length > 0 && (
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Disematkan ({pinnedTimelines.length}/{MAX_PINNED_TIMELINES})
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingPins((prev) => !prev)}
                    className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-semibold text-[var(--color-accent-text)] hover:bg-muted/60 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {isEditingPins ? "Selesai" : "Ubah"}
                  </button>
                </div>
                <div className="divide-y divide-[var(--color-rule)] overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)]">
                  {pinnedTimelines.map((pin, index) => {
                    const isActive = activeSlug === pin.topicSlug;
                    return (
                      <div
                        key={pin.id}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenTopic(pin.topicLabel)}
                          className="flex min-w-0 flex-1 min-h-10 items-center gap-3 rounded-xl px-1.5 text-left hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <FeedTopicIcon
                            iconKey={pin.iconKey}
                            className={`size-4 shrink-0 ${
                              isActive
                                ? "text-[var(--color-accent-text)]"
                                : "text-muted-foreground"
                            }`}
                          />
                          <span
                            className={`truncate text-sm ${
                              isActive
                                ? "font-semibold text-[var(--color-accent-text)]"
                                : "font-medium text-foreground"
                            }`}
                          >
                            {pin.topicLabel}
                          </span>
                        </button>

                        {isEditingPins ? (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={
                                index === 0 || reorderMutation.isPending
                              }
                              onClick={() => void handleMovePin(index, -1)}
                              aria-label={`Naikkan urutan ${pin.topicLabel}`}
                              className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="size-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                index === pinnedTimelines.length - 1 ||
                                reorderMutation.isPending
                              }
                              onClick={() => void handleMovePin(index, 1)}
                              aria-label={`Turunkan urutan ${pin.topicLabel}`}
                              className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown
                                className="size-4"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={unpinMutation.isPending}
                              onClick={() =>
                                void handleTogglePin(pin.topicLabel)
                              }
                              aria-label={`Lepas sematan ${pin.topicLabel}`}
                              className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
                            >
                              <PinOff className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={unpinMutation.isPending}
                            onClick={() => void handleTogglePin(pin.topicLabel)}
                            aria-label={`Lepas sematan ${pin.topicLabel}`}
                            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--color-accent-text)] hover:bg-muted/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <Pin
                              className="size-4 fill-current"
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Directory topics section */}
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  Pilihan Topik
                </span>
                {!isAuthenticated && (
                  <span className="text-[11px] text-muted-foreground">
                    Masuk untuk menyematkan topik
                  </span>
                )}
              </div>

              {topicsQuery.isPending && combinedTopics.length === 0 ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] py-8 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Memuat daftar topik...</span>
                </div>
              ) : displayedTopics.length === 0 ? (
                <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-6 text-center text-sm text-muted-foreground">
                  Tidak ada topik bawaan yang cocok. Anda tetap bisa membuka
                  atau menyematkan topik bebas di atas.
                </div>
              ) : (
                <div className="divide-y divide-[var(--color-rule)] overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)]">
                  {displayedTopics.map((topic) => {
                    const isPinned = pinnedSlugSet.has(topic.slug);
                    const isActive = activeSlug === topic.slug;
                    const meta = formatTopicMeta(topic);
                    return (
                      <div
                        key={topic.slug}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenTopic(topic.label)}
                          className="flex min-w-0 flex-1 min-h-11 items-center gap-3 rounded-xl px-1.5 text-left hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <FeedTopicIcon
                            iconKey={topic.iconKey}
                            className={`size-4 shrink-0 ${
                              isActive
                                ? "text-[var(--color-accent-text)]"
                                : "text-muted-foreground"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`truncate text-sm ${
                                isActive
                                  ? "font-semibold text-[var(--color-accent-text)]"
                                  : "font-medium text-foreground"
                              }`}
                            >
                              {topic.label}
                            </div>
                            {meta && (
                              <div className="truncate text-[11px] text-muted-foreground">
                                {meta}
                              </div>
                            )}
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={
                            pinMutation.isPending || unpinMutation.isPending
                          }
                          onClick={() =>
                            void handleTogglePin(
                              topic.label,
                              topic.iconKey as FeedTopicIconKey,
                            )
                          }
                          aria-label={
                            isPinned
                              ? `Lepas sematan ${topic.label}`
                              : `Sematkan ${topic.label}`
                          }
                          aria-pressed={isPinned}
                          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                            isPinned
                              ? "text-[var(--color-accent-text)] hover:bg-muted/70"
                              : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                          }`}
                        >
                          <Pin
                            className={`size-4 ${isPinned ? "fill-current" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    );
                  })}

                  {remainingTopicsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllTopics(true)}
                      className="flex w-full min-h-11 items-center justify-between px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span>Lihat {remainingTopicsCount} topik lainnya</span>
                      <ChevronDown className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </dialog>
  );
}
