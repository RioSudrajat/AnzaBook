import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Hash,
  History,
  Loader2,
  Search,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type {
  BookSummaryDto,
  ExploreUserItemDto,
  FollowingActivityItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
  TrendingTopicDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { getEntityProfileHref } from "@/components/profile/entity-identity";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";
import {
  useFollowingActivity,
  useMarkFollowingSeen,
  useRecentSearches,
  useSearchSuggestions,
  useTrendingTopics,
} from "@/features/discovery/hooks";

type GlobalSearchModalContextValue = {
  isOpen: boolean;
  openSearch: (initialQuery?: string) => void;
  closeSearch: () => void;
};

type GlobalSearchActionsContextValue = {
  openSearch: (initialQuery?: string) => void;
  closeSearch: () => void;
};

const GlobalSearchModalContext =
  createContext<GlobalSearchModalContextValue | null>(null);

const GlobalSearchActionsContext =
  createContext<GlobalSearchActionsContextValue | null>(null);

export function useGlobalSearchModal() {
  return useContext(GlobalSearchModalContext);
}

export function useGlobalSearchActions() {
  return useContext(GlobalSearchActionsContext);
}

type SearchActionItem =
  | { id: string; kind: "topic"; topic: TrendingTopicDto }
  | { id: string; kind: "recent"; term: string }
  | { id: string; kind: "user"; user: ExploreUserItemDto }
  | { id: string; kind: "publisher"; publisher: ManagedPublisherSummaryDto }
  | { id: string; kind: "community"; community: ManagedCommunitySummaryDto }
  | { id: string; kind: "book"; book: BookSummaryDto }
  | { id: string; kind: "submit"; query: string };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

function isPointOutsideRect(x: number, y: number, rect: DOMRect): boolean {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

export function GlobalSearchProvider({
  userId,
  isSignedIn,
  children,
}: {
  userId?: string | null;
  isSignedIn: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [seedQuery, setSeedQuery] = useState("");

  const openSearch = useCallback((initialQuery?: string) => {
    if (typeof initialQuery === "string") {
      setSeedQuery(initialQuery);
    }
    setIsOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() !== "k") return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      setIsOpen(true);
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const actionsValue = useMemo(
    () => ({ openSearch, closeSearch }),
    [openSearch, closeSearch],
  );

  const contextValue = useMemo(
    () => ({ isOpen, openSearch, closeSearch }),
    [isOpen, openSearch, closeSearch],
  );

  return (
    <GlobalSearchActionsContext.Provider value={actionsValue}>
      <GlobalSearchModalContext.Provider value={contextValue}>
        {children}
        <GlobalSearchDialog
          open={isOpen}
          onOpenChange={setIsOpen}
          initialQuery={seedQuery}
          userId={userId}
          isSignedIn={isSignedIn}
        />
      </GlobalSearchModalContext.Provider>
    </GlobalSearchActionsContext.Provider>
  );
}

export function GlobalSearchDialog({
  open,
  onOpenChange,
  initialQuery = "",
  userId,
  isSignedIn,
}: {
  open: boolean;
  onOpenChange: (nextOpen: boolean) => void;
  initialQuery?: string;
  userId?: string | null;
  isSignedIn: boolean;
}) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pointerDownOutsideRef = useRef(false);

  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setQuery(initialQuery);
      setActiveIndex(-1);
    }
  }

  const trimmedQuery = query.trim();
  const isTypingMode = trimmedQuery.length >= 2;

  const { data: followingItems = [] } = useFollowingActivity(
    open && isSignedIn,
    12,
  );
  const markSeen = useMarkFollowingSeen();
  const { data: trendingTopics = [], isLoading: loadingTrends } =
    useTrendingTopics(5, open && !isTypingMode);
  const {
    items: recentSearches,
    addSearch,
    removeSearch,
    clearAll,
  } = useRecentSearches(userId);
  const { data: suggestions, isFetching: fetchingSuggestions } =
    useSearchSuggestions(trimmedQuery, open && isTypingMode);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const closeDialog = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    onOpenChange(false);
  }, [onOpenChange]);

  // Safari fallback for closedby="any": dismiss only when both pointerdown
  // and pointerup land outside the dialog bounding box.
  const handleDialogPointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) {
      pointerDownOutsideRef.current = false;
      return;
    }
    const rect = dialog.getBoundingClientRect();
    pointerDownOutsideRef.current = isPointOutsideRect(
      event.clientX,
      event.clientY,
      rect,
    );
  };

  const handleDialogPointerUp = (event: PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (
      !dialog ||
      !pointerDownOutsideRef.current ||
      "closedBy" in HTMLDialogElement.prototype
    ) {
      pointerDownOutsideRef.current = false;
      return;
    }
    pointerDownOutsideRef.current = false;
    const rect = dialog.getBoundingClientRect();
    if (isPointOutsideRect(event.clientX, event.clientY, rect)) {
      closeDialog();
    }
  };

  const submitSearchQuery = useCallback(
    (term: string) => {
      const normalized = term.trim();
      if (!normalized) return;
      addSearch(normalized);
      closeDialog();
      void navigate({
        to: "/app",
        search: { tab: "explore", q: normalized, scope: "top" },
      });
    },
    [addSearch, closeDialog, navigate],
  );

  const selectTopic = useCallback(
    (topic: TrendingTopicDto) => {
      const cleanLabel = topic.label.replace(/^#+/, "");
      closeDialog();
      if (topic.kind === "category") {
        void navigate({
          to: "/app",
          search: { tab: "explore", category: cleanLabel, scope: "top" },
        });
        return;
      }
      void navigate({
        to: "/app",
        search: { tab: "explore", topic: cleanLabel, scope: "top" },
      });
    },
    [closeDialog, navigate],
  );

  const selectFollowingQuickAccess = useCallback(
    (item: FollowingActivityItemDto) => {
      if (item.hasUnreadUpdate) {
        markSeen.mutate({ entityType: item.entityType, entityId: item.id });
      }
      closeDialog();
      void navigate({
        to: getEntityProfileHref(item.entityType, item.handleOrSlug) as never,
      });
    },
    [closeDialog, markSeen, navigate],
  );

  const actionItems = useMemo<SearchActionItem[]>(() => {
    const list: SearchActionItem[] = [];
    if (!isTypingMode) {
      for (const topic of trendingTopics) {
        list.push({
          id: `topic-${topic.kind}-${topic.slug}`,
          kind: "topic",
          topic,
        });
      }
      for (const term of recentSearches) {
        list.push({ id: `recent-${term}`, kind: "recent", term });
      }
      return list;
    }

    if (suggestions) {
      for (const topic of suggestions.topics) {
        list.push({
          id: `suggest-topic-${topic.kind}-${topic.slug}`,
          kind: "topic",
          topic,
        });
      }
      for (const person of suggestions.people) {
        list.push({
          id: `suggest-user-${person.id}`,
          kind: "user",
          user: person,
        });
      }
      for (const publisher of suggestions.publishers) {
        list.push({
          id: `suggest-publisher-${publisher.id}`,
          kind: "publisher",
          publisher,
        });
      }
      for (const community of suggestions.communities) {
        list.push({
          id: `suggest-community-${community.id}`,
          kind: "community",
          community,
        });
      }
      for (const book of suggestions.books) {
        list.push({ id: `suggest-book-${book.id}`, kind: "book", book });
      }
    }

    list.push({
      id: "suggest-submit-all",
      kind: "submit",
      query: trimmedQuery,
    });

    return list;
  }, [isTypingMode, trendingTopics, recentSearches, suggestions, trimmedQuery]);

  const executeAction = useCallback(
    (item: SearchActionItem) => {
      switch (item.kind) {
        case "topic":
          selectTopic(item.topic);
          break;
        case "recent":
          submitSearchQuery(item.term);
          break;
        case "user":
          closeDialog();
          void navigate({
            to: getEntityProfileHref(
              "user",
              item.user.username || item.user.id,
            ) as never,
          });
          break;
        case "publisher":
          closeDialog();
          void navigate({
            to: getEntityProfileHref("publisher", item.publisher.slug) as never,
          });
          break;
        case "community":
          closeDialog();
          void navigate({
            to: getEntityProfileHref("community", item.community.slug) as never,
          });
          break;
        case "book":
          closeDialog();
          void navigate({
            to: "/books/$slug",
            params: { slug: item.book.slug },
          });
          break;
        case "submit":
          submitSearchQuery(item.query);
          break;
      }
    },
    [closeDialog, navigate, selectTopic, submitSearchQuery],
  );

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === "ArrowDown") {
      if (actionItems.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev < actionItems.length - 1 ? prev + 1 : 0));
      return;
    }

    if (event.key === "ArrowUp") {
      if (actionItems.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : actionItems.length - 1));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0 && activeIndex < actionItems.length) {
        executeAction(actionItems[activeIndex]!);
        return;
      }
      if (trimmedQuery.length > 0) {
        submitSearchQuery(trimmedQuery);
      }
    }
  };

  const getIndexById = (id: string) =>
    actionItems.findIndex((item) => item.id === id);

  const hasTypedResults =
    Boolean(suggestions) &&
    (suggestions!.topics.length > 0 ||
      suggestions!.people.length > 0 ||
      suggestions!.publishers.length > 0 ||
      suggestions!.communities.length > 0 ||
      suggestions!.books.length > 0);

  const activeDescendantId =
    activeIndex >= 0 && actionItems[activeIndex]
      ? `global-search-option-${actionItems[activeIndex]!.id}`
      : undefined;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-label="Pencarian global AnzaBook"
      onClose={() => onOpenChange(false)}
      onPointerDown={handleDialogPointerDown}
      onPointerUp={handleDialogPointerUp}
      className="mt-10 sm:mt-16 mx-auto w-[min(94vw,580px)] max-h-[82dvh] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overflow-hidden backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col max-h-[82dvh]">
        {/* Search Input Header */}
        <div className="flex items-center gap-2 border-b border-[var(--color-rule)] px-3.5 py-2.5 bg-[var(--color-paper)]">
          <Search
            className="size-4 text-muted-foreground shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(-1);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Cari orang, penulis, penerbit, komunitas, buku, atau topik..."
            aria-label="Kata kunci pencarian AnzaBook"
            aria-activedescendant={activeDescendantId}
            autoComplete="off"
            spellCheck={false}
            className="flex-1 min-w-0 min-h-11 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {fetchingSuggestions && isTypingMode ? (
            <Loader2
              className="size-4 animate-spin text-muted-foreground shrink-0"
              aria-hidden="true"
            />
          ) : null}
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveIndex(-1);
                inputRef.current?.focus();
              }}
              aria-label="Bersihkan kata kunci"
              className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--color-paper-3)] hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={closeDialog}
            aria-label="Tutup pencarian"
            className="inline-flex size-10 items-center justify-center rounded-full border border-[var(--color-rule)] text-muted-foreground hover:bg-[var(--color-paper-3)] hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-[var(--color-rule)]">
          {!isTypingMode ? (
            <>
              {/* Quick Access Following Strip */}
              {isSignedIn && followingItems.length > 0 ? (
                <section aria-label="Akses cepat akun diikuti" className="p-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground mb-3">
                    Mengikuti
                  </p>
                  <div className="flex items-start gap-3 overflow-x-auto pb-1 scrollbar-none">
                    {followingItems.slice(0, 10).map((item) => (
                      <button
                        key={`${item.entityType}:${item.id}`}
                        type="button"
                        onClick={() => selectFollowingQuickAccess(item)}
                        className="group flex w-14 shrink-0 flex-col items-center gap-1.5 rounded-xl p-1 text-center transition-colors hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                      >
                        <span className="relative inline-flex">
                          <EntityAvatar
                            src={item.avatarUrl}
                            name={item.name}
                            size="md"
                            shape={
                              item.entityType === "user" ? "circle" : "rounded"
                            }
                          />
                          {item.hasUnreadUpdate ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-[var(--color-green)] ring-2 ring-[var(--color-paper-2)]"
                              />
                              <span className="sr-only">
                                Ada pembaruan baru
                              </span>
                            </>
                          ) : null}
                        </span>
                        <span className="w-full truncate text-[11px] font-medium text-foreground">
                          {item.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Trending Topics */}
              <section aria-label="Topik sedang ramai" className="p-3">
                <p className="px-2 pb-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Sedang Ramai
                </p>
                {loadingTrends ? (
                  <div className="space-y-1.5 px-2 py-1">
                    {[1, 2, 3].map((row) => (
                      <div
                        key={row}
                        className="h-9 rounded-lg bg-[var(--color-paper-3)] animate-pulse"
                      />
                    ))}
                  </div>
                ) : trendingTopics.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-muted-foreground">
                    Mulai ketik untuk mencari buku, penulis, penerbit,
                    komunitas, atau topik bacaan.
                  </p>
                ) : (
                  <ul className="space-y-0.5">
                    {trendingTopics.map((topic) => {
                      const optionId = `topic-${topic.kind}-${topic.slug}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      const totalPosts = topic.postCount + topic.bookCount;
                      const metaLabel = `${totalPosts.toLocaleString("id-ID")} postingan`;

                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() => selectTopic(topic)}
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <TrendingUp
                                className="size-4 text-[var(--color-accent-text)] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate text-sm font-medium text-foreground">
                                {topic.label}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                              {metaLabel}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Recent Searches */}
              {recentSearches.length > 0 ? (
                <section aria-label="Pencarian terakhir" className="p-3">
                  <div className="flex items-center justify-between px-2 pb-1.5">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Pencarian terakhir
                    </p>
                    <button
                      type="button"
                      onClick={clearAll}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      Hapus semua
                    </button>
                  </div>
                  <ul className="space-y-0.5">
                    {recentSearches.map((term) => {
                      const optionId = `recent-${term}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;

                      return (
                        <li
                          key={term}
                          className={`flex items-center gap-1 rounded-xl pr-1 transition-colors ${
                            isActive
                              ? "bg-[var(--color-paper-3)]"
                              : "hover:bg-[var(--color-paper-3)]/70"
                          }`}
                        >
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() => submitSearchQuery(term)}
                            onMouseEnter={() => setActiveIndex(idx)}
                            className="flex flex-1 min-w-0 min-h-11 items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer"
                          >
                            <History
                              className="size-4 text-muted-foreground shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate text-sm text-foreground">
                              {term}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSearch(term)}
                            aria-label={`Hapus riwayat ${term}`}
                            className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--color-paper-2)] hover:text-foreground transition-colors cursor-pointer shrink-0"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </>
          ) : (
            <div className="p-3 space-y-3">
              {/* Topics Suggestions */}
              {suggestions && suggestions.topics.length > 0 ? (
                <div>
                  <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Topik &amp; Kategori
                  </p>
                  <ul className="space-y-0.5">
                    {suggestions.topics.map((topic) => {
                      const optionId = `suggest-topic-${topic.kind}-${topic.slug}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() => selectTopic(topic)}
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Hash
                                className="size-4 text-muted-foreground shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate text-sm font-medium text-foreground">
                                {topic.label}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                              {topic.kind === "category" ? "Kategori" : "Topik"}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {/* People & Authors */}
              {suggestions && suggestions.people.length > 0 ? (
                <div>
                  <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Orang &amp; Penulis
                  </p>
                  <ul className="space-y-0.5">
                    {suggestions.people.map((person) => {
                      const optionId = `suggest-user-${person.id}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() =>
                              executeAction({
                                id: optionId,
                                kind: "user",
                                user: person,
                              })
                            }
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <EntityAvatar
                              src={person.image}
                              name={person.name}
                              size="sm"
                              shape="circle"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1 text-sm font-medium text-foreground truncate">
                                <span className="truncate">{person.name}</span>
                                {person.authorStatus === "verified" ? (
                                  <VerifiedBadge
                                    entityType="author"
                                    size="xs"
                                  />
                                ) : null}
                              </p>
                              <p className="truncate font-mono text-[11px] text-muted-foreground">
                                {person.username
                                  ? `@${person.username}`
                                  : "Pembaca AnzaBook"}
                                {(person.followerCount ?? 0) > 0
                                  ? ` · ${person.followerCount ?? 0} pengikut`
                                  : ""}
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {/* Publishers & Communities */}
              {suggestions &&
              (suggestions.publishers.length > 0 ||
                suggestions.communities.length > 0) ? (
                <div>
                  <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Penerbit &amp; Komunitas
                  </p>
                  <ul className="space-y-0.5">
                    {suggestions.publishers.map((pub) => {
                      const optionId = `suggest-publisher-${pub.id}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() =>
                              executeAction({
                                id: optionId,
                                kind: "publisher",
                                publisher: pub,
                              })
                            }
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <EntityAvatar
                              src={pub.logoUrl}
                              name={pub.name}
                              size="sm"
                              shape="rounded"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1 text-sm font-medium text-foreground truncate">
                                <span className="truncate">{pub.name}</span>
                                {pub.verificationStatus === "verified" ? (
                                  <VerifiedBadge
                                    entityType="publisher"
                                    size="xs"
                                  />
                                ) : null}
                              </p>
                              <p className="flex items-center gap-1 truncate font-mono text-[11px] text-muted-foreground">
                                <Building2
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Penerbit</span>
                                {pub.city ? <span>· {pub.city}</span> : null}
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}

                    {suggestions.communities.map((comm) => {
                      const optionId = `suggest-community-${comm.id}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() =>
                              executeAction({
                                id: optionId,
                                kind: "community",
                                community: comm,
                              })
                            }
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <EntityAvatar
                              src={comm.avatarUrl}
                              name={comm.name}
                              size="sm"
                              shape="rounded"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1 text-sm font-medium text-foreground truncate">
                                <span className="truncate">{comm.name}</span>
                                {comm.verificationStatus === "verified" ? (
                                  <VerifiedBadge
                                    entityType="community"
                                    size="xs"
                                  />
                                ) : null}
                              </p>
                              <p className="flex items-center gap-1 truncate font-mono text-[11px] text-muted-foreground">
                                <Users
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Komunitas</span>
                                {comm.city ? <span>· {comm.city}</span> : null}
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {/* Books */}
              {suggestions && suggestions.books.length > 0 ? (
                <div>
                  <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Buku
                  </p>
                  <ul className="space-y-0.5">
                    {suggestions.books.map((book) => {
                      const optionId = `suggest-book-${book.id}`;
                      const idx = getIndexById(optionId);
                      const isActive = idx === activeIndex;
                      return (
                        <li key={optionId}>
                          <button
                            id={`global-search-option-${optionId}`}
                            type="button"
                            onClick={() =>
                              executeAction({
                                id: optionId,
                                kind: "book",
                                book,
                              })
                            }
                            onMouseEnter={() => setActiveIndex(idx)}
                            className={`flex w-full min-h-11 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-[var(--color-paper-3)]"
                                : "hover:bg-[var(--color-paper-3)]/70"
                            }`}
                          >
                            <BookCover
                              book={book}
                              decorative
                              className="w-8 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-serif text-sm font-semibold text-foreground truncate">
                                {book.title}
                              </p>
                              <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                <BookOpen
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{book.author}</span>
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {!fetchingSuggestions && suggestions && !hasTypedResults ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  Belum ada kecocokan langsung. Tekan Enter untuk mencari di
                  seluruh AnzaBook.
                </p>
              ) : null}

              {/* Submit All CTA */}
              {(() => {
                const submitId = "suggest-submit-all";
                const idx = getIndexById(submitId);
                const isActive = idx === activeIndex;
                return (
                  <button
                    id={`global-search-option-${submitId}`}
                    type="button"
                    onClick={() => submitSearchQuery(trimmedQuery)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] px-3 py-2.5 text-sm font-medium text-foreground transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[var(--color-paper-3)]"
                        : "bg-[var(--color-paper)] hover:bg-[var(--color-paper-3)]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Search
                        className="size-4 text-[var(--color-accent-text)] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        Lihat semua hasil untuk &ldquo;{trimmedQuery}&rdquo;
                      </span>
                    </span>
                    <ArrowRight
                      className="size-4 text-muted-foreground shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })()}
            </div>
          )}
        </div>

        {/* Keyboard Hint Footer */}
        <div className="hidden sm:flex items-center justify-between border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-2 font-mono text-[11px] text-muted-foreground">
          <span>↑↓ navigasi · Enter buka · Esc tutup</span>
          <span>⌘K / Ctrl+K</span>
        </div>
      </div>
    </dialog>
  );
}
