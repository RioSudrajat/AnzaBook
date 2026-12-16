import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Lock, LogIn, Plus, UserPlus } from "lucide-react";
import { z } from "zod";
import type {
  BookHighlightDto,
  HomeFeedMode,
  ReadingSessionDto,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { useCatalogBooks } from "@/features/books/hooks";
import { useReadingSessions, useUserShelves } from "@/features/community/hooks";
import { communityKeys } from "@/features/community/queries";
import { HomeDiscoveryRail } from "@/features/creator/components/home-discovery-rail";
import { HomeTimelineSwitcher } from "@/features/creator/components/home-timeline-switcher";
import { creatorKeys } from "@/features/creator/queries";
import { discoveryKeys } from "@/features/discovery/queries";
import { eventsKeys } from "@/features/events/queries";
import { socialKeys } from "@/features/social/queries";
import { prefetchAppTab } from "@/features/dashboard/prefetch";
import { AllHighlightsDialog } from "@/features/dashboard/components/all-highlights-dialog";
import { AppShell } from "@/features/dashboard/components/app-shell";
import { DashboardEvents } from "@/features/events/components/dashboard-events";
import { CommunityHubView } from "@/features/events/components/community-hub-view";
import { DashboardExplore } from "@/features/dashboard/components/dashboard-explore";
import { DashboardHome } from "@/features/dashboard/components/dashboard-home";
import { DashboardLibrary } from "@/features/dashboard/components/dashboard-library";
import { DashboardProfile } from "@/features/dashboard/components/dashboard-profile";
import { DashboardSettings } from "@/features/dashboard/components/dashboard-settings";
import { PublisherHubView } from "@/features/publisher/components/publisher-hub-view";
import { useMembershipSummary } from "@/features/membership/hooks";
import { HighlightStoryDialog } from "@/features/reader/components/highlight-story-dialog";
import { FlexReadingDialog } from "@/features/share/components/flex-reading-dialog";

export type AppTab =
  | "home"
  | "explore"
  | "events"
  | "library"
  | "profile"
  | "settings"
  | "shelves"
  | "history"
  | "share"
  | "publisher"
  | "community";

const appSearchSchema = z.object({
  tab: z
    .enum([
      "home",
      "explore",
      "events",
      "library",
      "profile",
      "settings",
      "shelves",
      "history",
      "share",
      "publisher",
      "community",
    ])
    .optional()
    .catch(undefined),
  slug: z.string().optional(),
  view: z.string().optional(),
  subtab: z
    .enum([
      "activity",
      "reviews",
      "works",
      "community",
      "author_studio",
      "publisher_studio",
    ])
    .optional()
    .catch(undefined),
  feed: z.enum(["for_you", "following", "topic"]).optional().catch(undefined),
  feedTopic: z.string().min(1).max(64).optional().catch(undefined),
  category: z.string().min(1).max(50).optional().catch(undefined),
  topic: z.string().min(1).max(64).optional().catch(undefined),
  collection: z.string().min(1).max(120).optional().catch(undefined),
  q: z.string().max(120).optional().catch(undefined),
  scope: z
    .enum(["top", "latest", "posts", "books", "articles", "people", "groups"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/app")({
  validateSearch: appSearchSchema,
  loaderDeps: ({ search }) => ({
    tab: search.tab ?? "home",
    feed: search.feed,
    feedTopic: search.feedTopic,
    category: search.category,
    topic: search.topic,
    collection: search.collection,
    q: search.q,
    scope: search.scope,
  }),
  loader: ({ context, deps }) => {
    const work = prefetchAppTab(
      context.queryClient,
      deps.tab,
      {
        feed: deps.feed,
        feedTopic: deps.feedTopic,
        category: deps.category,
        topic: deps.topic,
        collection: deps.collection,
        q: deps.q,
        scope: deps.scope,
      },
      Boolean(context.session?.user),
    );
    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({ meta: [{ title: `Pustaka & Studio | ${siteConfig.name}` }] }),
  component: AppPage,
});

const TAB_TITLES: Record<string, string> = {
  home: "Beranda",
  explore: "Jelajahi",
  events: "Agenda",
  library: "Pustaka Saya",
  community: "Komunitas Literasi",
  publisher: "Studio Penerbit",
  settings: "Pengaturan",
};

const PRIVATE_APP_TABS = new Set<AppTab>([
  "library",
  "profile",
  "settings",
  "publisher",
]);

function GuestTabAuthPrompt({ tab }: { tab: AppTab }) {
  const redirectTarget = `/app?tab=${encodeURIComponent(tab)}`;
  return (
    <section
      aria-label="Akses memerlukan akun AnzaBook"
      className="mx-auto my-8 max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-xs"
    >
      <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Lock className="size-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-serif text-xl font-bold text-foreground">
        Masuk untuk Membuka Halaman Ini
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Anda sedang menjelajah sebagai tamu. Masuk atau daftar akun gratis untuk
        menyimpan rak buku, melihat profil, dan mengatur akunmu.
      </p>
      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
        <Button asChild className="min-h-11 gap-2">
          <Link to="/sign-in" search={{ redirect: redirectTarget }}>
            <LogIn className="size-4" aria-hidden="true" />
            <span>Masuk ke AnzaBook</span>
          </Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11 gap-2">
          <Link to="/sign-up" search={{ redirect: redirectTarget }}>
            <UserPlus className="size-4" aria-hidden="true" />
            <span>Daftar Gratis</span>
          </Link>
        </Button>
      </div>
    </section>
  );
}

function AppPage() {
  const sessionUser = Route.useRouteContext().session?.user ?? null;
  const isSignedIn = Boolean(sessionUser);
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const currentTabRaw = search.tab || "home";
  const activeTab: AppTab =
    currentTabRaw === "shelves" ||
    currentTabRaw === "history" ||
    currentTabRaw === "share"
      ? "library"
      : (currentTabRaw as AppTab);

  const [isAllHighlightsOpen, setIsAllHighlightsOpen] = useState(false);
  const [flexStoryState, setFlexStoryState] = useState<{
    isOpen: boolean;
    session: ReadingSessionDto | null;
    bookTitle: string;
  }>({
    isOpen: false,
    session: null,
    bookTitle: "",
  });

  const [quoteStoryState, setQuoteStoryState] = useState<{
    isOpen: boolean;
    highlight: BookHighlightDto | null;
  }>({
    isOpen: false,
    highlight: null,
  });
  const eventCreateActionRef = useRef<(() => void) | null>(null);

  const needsHomeData = activeTab === "home";
  const needsShelvesData =
    isSignedIn &&
    (activeTab === "home" ||
      activeTab === "library" ||
      activeTab === "profile");
  const needsSessionsData =
    isSignedIn && (activeTab === "library" || activeTab === "profile");
  const needsCatalogForStories =
    needsHomeData ||
    flexStoryState.isOpen ||
    Boolean(quoteStoryState.highlight);

  const { data: booksData, isPending: isBooksPending } = useCatalogBooks(
    {},
    needsCatalogForStories,
  );
  const { data: shelves = [], isPending: isShelvesPending } =
    useUserShelves(needsShelvesData);
  const { data: sessionsData } = useReadingSessions(
    undefined,
    needsSessionsData,
  );
  const { data: membership } = useMembershipSummary(isSignedIn);

  const recentSessions = sessionsData?.data ?? [];
  const streakDays = sessionsData?.summary?.currentStreakDays ?? null;

  const books = booksData?.data || [];
  const resolveBookMeta = (
    bookId?: string | null,
    fallbackTitle?: string | null,
    fallbackCoverUrl?: string | null,
  ) => {
    const matched = bookId
      ? (shelves.find((item) => item.bookId === bookId)?.book ??
        books.find((item) => item.id === bookId) ??
        null)
      : null;

    return {
      title: matched?.title || fallbackTitle?.trim() || "AnzaBook",
      author: matched?.author ?? null,
      slug: matched?.slug ?? null,
      coverUrl: matched?.coverUrl ?? fallbackCoverUrl ?? null,
      coverColor: matched?.coverColor ?? null,
    };
  };
  const currentlyReading = shelves.filter(
    (item) => item.shelfStatus === "reading",
  );

  const handleTabChange = (tab: AppTab) => {
    void navigate({
      to: "/app",
      search: { tab },
    });
  };

  const sidebarTab =
    activeTab === "community"
      ? "events"
      : activeTab === "publisher"
        ? "profile"
        : (activeTab as Exclude<
            AppTab,
            "community" | "publisher" | "shelves" | "history" | "share"
          >);

  const title =
    activeTab === "profile"
      ? search.view === "edit"
        ? "Sunting Profil"
        : "Profil Saya"
      : (TAB_TITLES[activeTab] ?? "Settings");

  const isGuestBlockedTab = !isSignedIn && PRIVATE_APP_TABS.has(activeTab);
  const isDiscoveryTab =
    !isGuestBlockedTab && (activeTab === "home" || activeTab === "explore");
  const isExploreSearchMode =
    activeTab === "explore" &&
    (Boolean(search.q?.trim()) ||
      Boolean(search.topic?.trim()) ||
      Boolean(search.category?.trim()) ||
      Boolean(search.collection?.trim()) ||
      Boolean(search.scope && search.scope !== "top"));

  const activeFeedMode: HomeFeedMode =
    search.feed === "topic" && search.feedTopic?.trim()
      ? "topic"
      : search.feed === "following"
        ? "following"
        : "for_you";
  const activeFeedTopic =
    activeFeedMode === "topic" ? (search.feedTopic?.trim() ?? null) : null;

  const handleSelectTimeline = useCallback(
    (next: { mode: HomeFeedMode; topic?: string | null }) => {
      void navigate({
        to: "/app",
        search: {
          tab: "home",
          feed: next.mode === "for_you" ? undefined : next.mode,
          feedTopic:
            next.mode === "topic" && next.topic?.trim()
              ? next.topic.trim()
              : undefined,
        },
        resetScroll: false,
      });
    },
    [navigate],
  );

  const handleRequireHomeAuth = useCallback(() => {
    void navigate({
      to: "/sign-in",
      search: { redirect: "/app?tab=home" },
    });
  }, [navigate]);

  const handleMobileRefresh = useCallback(async () => {
    if (activeTab === "home") {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() }),
        ...(isSignedIn
          ? [
              queryClient.invalidateQueries({
                queryKey: discoveryKeys.followingActivityRoot(),
              }),
              queryClient.invalidateQueries({
                queryKey: creatorKeys.feedPreferences(),
              }),
            ]
          : []),
      ]);
      return;
    }
    if (activeTab === "explore") {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: discoveryKeys.all }),
        queryClient.invalidateQueries({ queryKey: socialKeys.all }),
      ]);
      return;
    }
    if (activeTab === "events" || activeTab === "community") {
      await queryClient.invalidateQueries({ queryKey: eventsKeys.all });
      return;
    }
    if (activeTab === "library" || activeTab === "profile") {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: communityKeys.all }),
        queryClient.invalidateQueries({ queryKey: socialKeys.all }),
        ...(activeTab === "profile"
          ? [queryClient.invalidateQueries({ queryKey: creatorKeys.myPosts() })]
          : []),
      ]);
    }
  }, [activeTab, isSignedIn, queryClient]);

  const isEventsListView =
    activeTab === "events" || (activeTab === "community" && !search.slug);

  return (
    <AppShell
      user={sessionUser}
      activeTab={sidebarTab}
      title={title}
      headerLeading={
        activeTab === "home" && !isGuestBlockedTab ? (
          <HomeTimelineSwitcher
            mode={activeFeedMode}
            topic={activeFeedTopic}
            isAuthenticated={isSignedIn}
            onSelectTimeline={handleSelectTimeline}
            onRequireAuth={handleRequireHomeAuth}
          />
        ) : undefined
      }
      mobileHeaderAction={
        isEventsListView ? (
          <button
            type="button"
            onClick={() => eventCreateActionRef.current?.()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap"
          >
            <Plus className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Buat Acara</span>
          </button>
        ) : undefined
      }
      onMobileRefresh={handleMobileRefresh}
      fluid={isDiscoveryTab}
      wide={!isDiscoveryTab}
    >
      {isGuestBlockedTab ? (
        <GuestTabAuthPrompt tab={activeTab} />
      ) : isDiscoveryTab ? (
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-evenly lg:gap-8 pb-20">
          {/* Independent Center Column */}
          <div className="w-full min-w-0 lg:flex-1 lg:max-w-[720px] 2xl:max-w-[760px]">
            {activeTab === "home" &&
              isSignedIn &&
              membership?.status === "expired" && (
                <section
                  aria-label="Keanggotaan Nakama"
                  className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4"
                >
                  <p className="text-sm">
                    Masa aktif Nakama sudah berakhir. Perpanjang untuk
                    melanjutkan buku Premium dari posisi terakhir.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTabChange("settings")}
                    className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Perpanjang Nakama
                  </button>
                </section>
              )}

            {activeTab === "home" ? (
              <DashboardHome
                books={books}
                currentlyReading={currentlyReading}
                isSignedIn={isSignedIn}
                isLoading={isBooksPending || (isSignedIn && isShelvesPending)}
                feedMode={activeFeedMode}
                feedTopic={activeFeedTopic}
                onSelectTimeline={handleSelectTimeline}
                onRequireAuth={handleRequireHomeAuth}
              />
            ) : (
              <DashboardExplore
                category={search.category}
                topic={search.topic}
                collection={search.collection}
                q={search.q}
                scope={search.scope}
                isSignedIn={isSignedIn}
              />
            )}
          </div>

          {/* Persistent Memoized Right Rail */}
          <HomeDiscoveryRail
            isSignedIn={isSignedIn}
            mode={isExploreSearchMode ? "search" : "discovery"}
          />
        </div>
      ) : (
        <>
          {activeTab === "events" && (
            <DashboardEvents
              key={search.view === "hosting" ? "hosting" : "default"}
              initialView={search.view === "hosting" ? "hosting" : undefined}
              createActionRef={eventCreateActionRef}
            />
          )}

          {activeTab === "community" &&
            (search.slug ? (
              <CommunityHubView
                slug={search.slug}
                isInsideApp
                returnTo="/app?tab=events"
              />
            ) : (
              <DashboardEvents
                key={search.view === "hosting" ? "hosting" : "default"}
                initialView={search.view === "hosting" ? "hosting" : undefined}
                createActionRef={eventCreateActionRef}
              />
            ))}

          {activeTab === "publisher" && <PublisherHubView />}

          {activeTab === "library" && (
            <DashboardLibrary
              shelves={shelves}
              isLoading={isShelvesPending}
              onOpenAllHighlights={() => setIsAllHighlightsOpen(true)}
              onOpenFlexStory={(session, bookTitle) => {
                setFlexStoryState({ isOpen: true, session, bookTitle });
              }}
            />
          )}

          {activeTab === "profile" && (
            <DashboardProfile
              isOwnProfile
              isEditing={search.view === "edit"}
              subtab={search.subtab}
              onSubTabChange={(nextSubTab) => {
                void navigate({
                  to: "/app",
                  search: (prev) => ({
                    ...prev,
                    tab: "profile",
                    subtab: nextSubTab,
                  }),
                  replace: true,
                  resetScroll: false,
                });
              }}
              onStartEdit={() => {
                navigate({
                  to: "/app",
                  search: {
                    tab: "profile",
                    view: "edit",
                    subtab: search.subtab,
                  },
                });
              }}
              onFinishEdit={() => {
                navigate({
                  to: "/app",
                  search: {
                    tab: "profile",
                    subtab: search.subtab,
                  },
                });
              }}
              onNavigateSettings={() => handleTabChange("settings")}
              onOpenFlexStory={(session, bookTitle) => {
                setFlexStoryState({ isOpen: true, session, bookTitle });
              }}
              onOpenQuoteStory={(hl) => {
                setQuoteStoryState({ isOpen: true, highlight: hl });
              }}
            />
          )}

          {activeTab === "settings" && sessionUser && (
            <DashboardSettings
              userName={sessionUser.name}
              userEmail={sessionUser.email}
              userRole={sessionUser.role ?? undefined}
              userImage={sessionUser.image}
              emailVerified={sessionUser.emailVerified}
              memberSince={
                typeof sessionUser.createdAt === "string"
                  ? sessionUser.createdAt
                  : sessionUser.createdAt.toISOString()
              }
            />
          )}
        </>
      )}

      {isSignedIn && (
        <AllHighlightsDialog
          isOpen={isAllHighlightsOpen}
          onClose={() => setIsAllHighlightsOpen(false)}
          onOpenStory={(hl) => {
            setIsAllHighlightsOpen(false);
            setQuoteStoryState({ isOpen: true, highlight: hl });
          }}
        />
      )}

      {(() => {
        const flexMeta = resolveBookMeta(
          flexStoryState.session?.bookId,
          flexStoryState.bookTitle || flexStoryState.session?.bookTitle,
          flexStoryState.session?.bookCoverUrl,
        );
        return (
          <FlexReadingDialog
            isOpen={flexStoryState.isOpen}
            session={flexStoryState.session}
            bookTitle={flexMeta.title}
            bookAuthor={flexMeta.author}
            bookSlug={flexMeta.slug}
            bookCoverUrl={flexMeta.coverUrl}
            bookCoverColor={flexMeta.coverColor}
            streakDays={streakDays}
            recentSessions={recentSessions}
            userName={sessionUser?.name ?? "Pembaca"}
            onClose={() =>
              setFlexStoryState((prev) => ({ ...prev, isOpen: false }))
            }
          />
        );
      })()}

      {quoteStoryState.highlight &&
        (() => {
          const hl = quoteStoryState.highlight;
          const quoteMeta = resolveBookMeta(
            hl.bookId,
            hl.bookTitle,
            hl.bookCoverUrl,
          );
          return (
            <HighlightStoryDialog
              isOpen={quoteStoryState.isOpen}
              onClose={() =>
                setQuoteStoryState({ isOpen: false, highlight: null })
              }
              highlightId={hl.id}
              bookTitle={quoteMeta.title}
              bookAuthor={quoteMeta.author}
              bookSlug={quoteMeta.slug}
              bookCoverUrl={hl.bookCoverUrl ?? quoteMeta.coverUrl}
              bookCoverColor={quoteMeta.coverColor}
              chapterNumber={hl.chapterNumber}
              pageNumber={hl.pageNumber}
              highlightText={hl.selectedText}
              color={hl.color}
              note={hl.note || undefined}
              isPosted={hl.isPosted}
              postCaption={hl.postCaption}
              postConfig={hl.postConfig}
              readerName={sessionUser?.name ?? "Pembaca"}
            />
          );
        })()}
    </AppShell>
  );
}
