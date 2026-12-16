import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  Check,
  ChevronDown,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import {
  findCuratedFeedTopic,
  normalizeFeedTopicSlug,
} from "@starter/shared/feed-topics";
import type { HomeFeedMode } from "@starter/shared/types";
import { useFeedPreferences } from "../hooks";
import { FeedPreferencesDialog } from "./feed-preferences-dialog";
import { FeedTopicIcon } from "./feed-topic-icon";
import { FeedTopicsDialog } from "./feed-topics-dialog";

type HomeTimelineSwitcherProps = {
  mode: HomeFeedMode;
  topic?: string | null;
  isAuthenticated: boolean;
  onSelectTimeline: (next: {
    mode: HomeFeedMode;
    topic?: string | null;
  }) => void;
  onRequireAuth: () => void;
};

export function HomeTimelineSwitcher({
  mode,
  topic,
  isAuthenticated,
  onSelectTimeline,
  onRequireAuth,
}: HomeTimelineSwitcherProps) {
  const triggerId = useId();
  const menuId = useId();
  const anchorName = "--timeline-switcher-anchor";

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const menuListRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isTopicsOpen, setIsTopicsOpen] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  const { data: preferences } = useFeedPreferences(isAuthenticated);
  const pinnedTimelines = useMemo(
    () => preferences?.pinnedTimelines ?? [],
    [preferences?.pinnedTimelines],
  );
  const activeRules = useMemo(
    () => preferences?.rules ?? [],
    [preferences?.rules],
  );

  const activeTopicSlug =
    mode === "topic" && topic ? normalizeFeedTopicSlug(topic) : null;

  const activeLabel = useMemo(() => {
    if (mode === "following") return "Mengikuti";
    if (mode === "topic" && topic) {
      const matchedPin = pinnedTimelines.find(
        (p) => p.topicSlug === activeTopicSlug,
      );
      if (matchedPin) return matchedPin.topicLabel;
      const curated = findCuratedFeedTopic(topic);
      return curated?.label ?? topic;
    }
    return "Untuk Anda";
  }, [mode, topic, pinnedTimelines, activeTopicSlug]);

  const closeMenu = useCallback(() => {
    const popover = popoverRef.current;
    if (popover && popover.matches(":popover-open")) {
      popover.hidePopover();
    }
  }, []);

  const positionFallback = useCallback(() => {
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    if (!popover || !trigger) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area: block-start")
    ) {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 264;
    const maxLeft = Math.max(12, window.innerWidth - menuWidth - 12);
    popover.style.top = `${Math.round(rect.bottom + 8)}px`;
    popover.style.left = `${Math.round(Math.min(maxLeft, Math.max(12, rect.left)))}px`;
  }, []);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    const onToggle = (event: Event) => {
      const nextOpen = (event as ToggleEvent).newState === "open";
      setIsOpen(nextOpen);
      if (nextOpen) {
        positionFallback();
      }
    };
    popover.addEventListener("toggle", onToggle);
    return () => popover.removeEventListener("toggle", onToggle);
  }, [positionFallback]);

  useEffect(() => {
    if (!isOpen) return;
    const firstItem =
      menuListRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
  }, [isOpen]);

  const handleTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const popover = popoverRef.current;
      if (popover && !popover.matches(":popover-open")) {
        popover.showPopover();
      }
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuListRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
        [],
    );
    if (items.length === 0) return;
    const idx = items.findIndex((el) => el === document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      triggerRef.current?.focus();
    }
  };

  const handleSelectMode = (
    nextMode: HomeFeedMode,
    nextTopic?: string | null,
  ) => {
    closeMenu();
    if (nextMode === "following" && !isAuthenticated) {
      onRequireAuth();
      return;
    }
    onSelectTimeline({ mode: nextMode, topic: nextTopic ?? null });
  };

  const handleOpenTopics = () => {
    closeMenu();
    setIsTopicsOpen(true);
  };

  const handleOpenPreferences = () => {
    closeMenu();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setIsPreferencesOpen(true);
  };

  const desktopShortcutPins = pinnedTimelines.slice(0, 2);

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {/* Primary dropdown trigger (Mobile & Desktop) */}
        <button
          id={triggerId}
          ref={triggerRef}
          type="button"
          popoverTarget={menuId}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-controls={menuId}
          onKeyDown={handleTriggerKeyDown}
          style={{ anchorName } as CSSProperties}
          className="inline-flex min-h-11 min-w-0 max-w-full sm:max-w-[230px] items-center gap-1.5 rounded-full px-2 sm:px-3 text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="font-serif text-lg sm:text-xl font-bold tracking-tight truncate">
            {activeLabel}
          </span>
          <ChevronDown
            className={`size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none ${
              isOpen ? "rotate-180" : "rotate-0"
            }`}
            aria-hidden="true"
          />
        </button>

        {/* Native popover menu */}
        <div
          id={menuId}
          ref={popoverRef}
          popover="auto"
          style={{ positionAnchor: anchorName } as CSSProperties}
          className="timeline-switcher-popover"
        >
          {isOpen && (
            <div
              ref={menuListRef}
              role="menu"
              aria-labelledby={triggerId}
              onKeyDown={handleMenuKeyDown}
              className="flex flex-col gap-0.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectMode("for_you")}
                className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm text-left hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Sparkles
                    className={`size-4 shrink-0 ${
                      mode === "for_you"
                        ? "text-[var(--color-accent-text)]"
                        : "text-muted-foreground"
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={
                      mode === "for_you"
                        ? "font-semibold text-foreground"
                        : "font-medium text-foreground/90"
                    }
                  >
                    Untuk Anda
                  </span>
                </span>
                {mode === "for_you" && (
                  <Check
                    className="size-4 shrink-0 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectMode("following")}
                className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm text-left hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Users
                    className={`size-4 shrink-0 ${
                      mode === "following"
                        ? "text-[var(--color-accent-text)]"
                        : "text-muted-foreground"
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={
                      mode === "following"
                        ? "font-semibold text-foreground"
                        : "font-medium text-foreground/90"
                    }
                  >
                    Mengikuti
                  </span>
                </span>
                {mode === "following" && (
                  <Check
                    className="size-4 shrink-0 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                )}
              </button>

              {pinnedTimelines.length > 0 && (
                <>
                  <div
                    role="separator"
                    className="my-1 border-t border-[var(--color-rule)]"
                  />
                  <div className="px-3 py-1 text-[11px] font-medium text-muted-foreground">
                    Topik tersemat
                  </div>
                  {pinnedTimelines.map((pin) => {
                    const isActive =
                      mode === "topic" && activeTopicSlug === pin.topicSlug;
                    return (
                      <button
                        key={pin.id}
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          handleSelectMode("topic", pin.topicLabel)
                        }
                        className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm text-left hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <FeedTopicIcon
                            iconKey={pin.iconKey}
                            className={`size-4 shrink-0 ${
                              isActive
                                ? "text-[var(--color-accent-text)]"
                                : "text-muted-foreground"
                            }`}
                          />
                          <span
                            className={`truncate ${
                              isActive
                                ? "font-semibold text-foreground"
                                : "font-medium text-foreground/90"
                            }`}
                          >
                            {pin.topicLabel}
                          </span>
                        </span>
                        {isActive && (
                          <Check
                            className="size-4 shrink-0 text-[var(--color-accent-text)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </>
              )}

              <div
                role="separator"
                className="my-1 border-t border-[var(--color-rule)]"
              />

              <button
                type="button"
                role="menuitem"
                onClick={handleOpenTopics}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Plus
                  className="size-4 shrink-0 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
                <span className="truncate">Pilih topik linimasa</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleOpenPreferences}
                className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <SlidersHorizontal
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate">Atur minat linimasa</span>
                </span>
                {activeRules.length > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
                    {activeRules.length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Desktop (lg+) quick 1-click shortcuts; pinned shortcuts appear at xl+ to prevent crowding at 1024px */}
        <div className="hidden lg:flex items-center gap-1 min-w-0 overflow-hidden border-l border-[var(--color-rule)] pl-2.5">
          <button
            type="button"
            onClick={() => handleSelectMode("following")}
            aria-pressed={mode === "following"}
            className={`inline-flex min-h-9 shrink-0 items-center rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
              mode === "following"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            }`}
          >
            Mengikuti
          </button>

          {desktopShortcutPins.map((pin) => {
            const isActive =
              mode === "topic" && activeTopicSlug === pin.topicSlug;
            return (
              <button
                key={pin.id}
                type="button"
                onClick={() => handleSelectMode("topic", pin.topicLabel)}
                aria-pressed={isActive}
                className={`hidden xl:inline-flex min-h-9 max-w-[136px] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                  isActive
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                <FeedTopicIcon
                  iconKey={pin.iconKey}
                  className="size-3.5 shrink-0"
                />
                <span className="truncate">{pin.topicLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleOpenTopics}
            aria-label="Pilih topik linimasa"
            title="Pilih topik linimasa"
            className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--color-rule)] text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleOpenPreferences}
            aria-label={
              activeRules.length > 0
                ? `Atur minat linimasa (${activeRules.length} aturan aktif)`
                : "Atur minat linimasa"
            }
            title="Atur minat linimasa"
            className="relative inline-flex size-9 items-center justify-center rounded-full border border-[var(--color-rule)] text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            {activeRules.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 inline-flex size-4 items-center justify-center rounded-full bg-[var(--color-accent)] text-[9px] font-bold text-[var(--color-accent-ink)] ring-2 ring-background">
                {activeRules.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <FeedTopicsDialog
        open={isTopicsOpen}
        onClose={() => {
          setIsTopicsOpen(false);
          triggerRef.current?.focus();
        }}
        isAuthenticated={isAuthenticated}
        pinnedTimelines={pinnedTimelines}
        activeTopic={mode === "topic" ? topic : null}
        onSelectTopic={(label) =>
          onSelectTimeline({ mode: "topic", topic: label })
        }
        onRequireAuth={onRequireAuth}
      />

      {isAuthenticated && (
        <FeedPreferencesDialog
          open={isPreferencesOpen}
          onClose={() => {
            setIsPreferencesOpen(false);
            triggerRef.current?.focus();
          }}
          rules={activeRules}
        />
      )}
    </>
  );
}
