import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import type {
  BookHighlightDto,
  ReadingSessionDto,
} from "@starter/shared/types";
import { siteConfig } from "@/config/site";
import {
  useAuthors,
  useCatalogBooks,
  useCollections,
} from "@/features/books/hooks";
import { useReadingSessions, useUserShelves } from "@/features/community/hooks";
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
      "community",
      "works",
      "author_studio",
      "publisher_studio",
    ])
    .optional()
    .catch(undefined),
  category: z.string().min(1).max(50).optional().catch(undefined),
  collection: z.string().min(1).max(120).optional().catch(undefined),
  q: z.string().max(120).optional().catch(undefined),
  scope: z
    .enum(["top", "latest", "posts", "books", "people", "groups"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_protected/app")({
  validateSearch: appSearchSchema,
  loaderDeps: ({ search }) => ({
    tab: search.tab ?? "home",
    category: search.category,
    collection: search.collection,
  }),
  loader: ({ context, deps }) => {
    const work = prefetchAppTab(context.queryClient, deps.tab, {
      category: deps.category,
      collection: deps.collection,
    });
    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({ meta: [{ title: `Pustaka & Studio | ${siteConfig.name}` }] }),
  component: AppPage,
});

const TAB_TITLES: Record<string, string> = {
  home: "Home",
  explore: "Explore",
  events: "Agenda",
  library: "My Library",
  community: "Komunitas Literasi",
  publisher: "Studio Penerbit",
  settings: "Settings",
};

function AppPage() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate();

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

  const needsHomeData = activeTab === "home";
  const needsShelvesData =
    activeTab === "home" || activeTab === "library" || activeTab === "profile";
  const needsSessionsData = activeTab === "library" || activeTab === "profile";
  const needsCatalogForStories =
    needsHomeData ||
    flexStoryState.isOpen ||
    Boolean(quoteStoryState.highlight);

  const { data: booksData, isPending: isBooksPending } = useCatalogBooks(
    {},
    needsCatalogForStories,
  );
  const { data: authors = [] } = useAuthors(needsHomeData);
  const { data: collections = [] } = useCollections(needsHomeData);
  const { data: shelves = [], isPending: isShelvesPending } =
    useUserShelves(needsShelvesData);
  const { data: sessionsData } = useReadingSessions(
    undefined,
    needsSessionsData,
  );
  const { data: membership } = useMembershipSummary();

  const recentSessions = sessionsData?.data ?? [];
  const streakDays = sessionsData?.summary?.currentStreakDays ?? null;

  const books = booksData?.data || [];
  const bulletinBook = booksData?.bulletin || null;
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
    navigate({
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

  return (
    <AppShell user={user} activeTab={sidebarTab} title={title} wide>
      {activeTab === "home" && membership?.status === "expired" && (
        <section
          aria-label="Keanggotaan Nakama"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4"
        >
          <p className="text-sm">
            Masa aktif Nakama sudah berakhir. Perpanjang untuk melanjutkan buku
            Premium dari posisi terakhir.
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

      {activeTab === "home" && (
        <DashboardHome
          books={books}
          authors={authors}
          bulletinBook={bulletinBook}
          collections={collections}
          currentlyReading={currentlyReading}
          isLoading={isBooksPending || isShelvesPending}
        />
      )}

      {activeTab === "explore" && (
        <DashboardExplore
          category={search.category}
          collection={search.collection}
        />
      )}

      {activeTab === "events" && (
        <DashboardEvents
          key={search.view === "hosting" ? "hosting" : "default"}
          initialView={search.view === "hosting" ? "hosting" : undefined}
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

      {activeTab === "settings" && (
        <DashboardSettings
          userName={user.name}
          userEmail={user.email}
          userRole={user.role ?? undefined}
          userImage={user.image}
          emailVerified={user.emailVerified}
          memberSince={
            typeof user.createdAt === "string"
              ? user.createdAt
              : user.createdAt.toISOString()
          }
        />
      )}

      <AllHighlightsDialog
        isOpen={isAllHighlightsOpen}
        onClose={() => setIsAllHighlightsOpen(false)}
        onOpenStory={(hl) => {
          setIsAllHighlightsOpen(false);
          setQuoteStoryState({ isOpen: true, highlight: hl });
        }}
      />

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
            userName={user.name}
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
              readerName={user.name}
            />
          );
        })()}
    </AppShell>
  );
}
