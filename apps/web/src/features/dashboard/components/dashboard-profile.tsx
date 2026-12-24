import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Quote,
  Settings,
  UserCheck,
  UserPlus,
} from "lucide-react";
import type {
  BookHighlightDto,
  ExplorePostItemDto,
  ReadingSessionDto,
  SocialProfileDto,
} from "@starter/shared/types";
import { ProfileSkeleton } from "@/components/ui/page-skeletons";
import { EntityProfileHeader } from "@/components/profile/entity-profile-header";
import {
  ProfileActivityFeed,
  type ProfileActivityEntry,
} from "@/components/profile/profile-activity-feed";
import { ProfileReadingShelf } from "@/components/profile/profile-reading-shelf";
import {
  ProfileTabs,
  type ProfileTabItem,
} from "@/components/profile/profile-tabs";
import { Button } from "@/components/ui/button";
import { BookCard } from "@/features/books/components/book-card";
import { useMyCreatorPosts } from "@/features/creator/hooks";
import { useAllHighlights } from "@/features/books/hooks";
import { useReadingSessions, useUserShelves } from "@/features/community/hooks";
import { HighlightStoryDialog } from "@/features/reader/components/highlight-story-dialog";
import { FlexReadingDialog } from "@/features/share/components/flex-reading-dialog";
import { SocialRelationsDialog } from "@/features/social/components/social-relations-dialog";
import {
  useCreateManuscriptDraft,
  useFollowUser,
  useMySocialProfile,
  useUnfollowUser,
} from "@/features/social/hooks";
import { EditProfileView } from "./edit-profile-view";

export type ProfileSubTab = "activity" | "reviews" | "works";

type DashboardProfileProps = {
  isOwnProfile?: boolean;
  profile?: SocialProfileDto;
  isEditing?: boolean;
  subtab?: ProfileSubTab;
  onSubTabChange?: (nextSubTab: ProfileSubTab) => void;
  onStartEdit?: () => void;
  onFinishEdit?: () => void;
  onNavigateSettings?: () => void;
  onOpenFlexStory?: (session: ReadingSessionDto, bookTitle: string) => void;
  onOpenQuoteStory?: (highlight: BookHighlightDto) => void;
};

export function DashboardProfile(props: DashboardProfileProps) {
  if (props.isEditing) {
    return (
      <EditProfileView
        onBack={() => {
          props.onFinishEdit?.();
        }}
      />
    );
  }

  return <DashboardProfileContent {...props} />;
}

function DashboardProfileContent({
  isOwnProfile = true,
  profile: externalProfile,
  subtab,
  onSubTabChange,
  onStartEdit,
  onNavigateSettings,
  onOpenFlexStory,
  onOpenQuoteStory,
}: DashboardProfileProps) {
  const {
    data: myProfile,
    isLoading: isMyProfileLoading,
    isError: isMyProfileError,
    refetch: refetchMyProfile,
  } = useMySocialProfile(isOwnProfile && !externalProfile);
  const profile = externalProfile || myProfile;

  const isVerifiedAuthor = profile?.authorStatus === "verified";
  const isPendingAuthor = profile?.authorStatus === "pending";

  const { data: shelves = [] } = useUserShelves(isOwnProfile);
  const { data: sessionsData } = useReadingSessions(undefined, isOwnProfile);
  const sessions = sessionsData?.data || [];
  const telemetrySummary = sessionsData?.summary;
  const userHighlights = useAllHighlights(isOwnProfile);
  const myNotesQuery = useMyCreatorPosts(
    { postType: "note", status: "published", limit: 30 },
    isOwnProfile,
  );

  const followMutation = useFollowUser();
  const unfollowMutation = useUnfollowUser();
  const createDraftMutation = useCreateManuscriptDraft();
  const navigate = useNavigate();

  const [localSubTab, setLocalSubTab] = useState<ProfileSubTab>(
    subtab ?? "activity",
  );
  const requestedSubTab = subtab ?? localSubTab;

  const [relationsDialogState, setRelationsDialogState] = useState<{
    isOpen: boolean;
    initialTab: "followers" | "following";
  }>({
    isOpen: false,
    initialTab: "followers",
  });

  const [internalSessionTarget, setInternalSessionTarget] =
    useState<ReadingSessionDto | null>(null);
  const [internalQuoteTarget, setInternalQuoteTarget] =
    useState<BookHighlightDto | null>(null);

  const resolveBookMeta = (
    bookId?: string | null,
    fallbackTitle?: string | null,
    fallbackCoverUrl?: string | null,
  ) => {
    const matched = bookId
      ? (shelves.find((item) => item.bookId === bookId)?.book ?? null)
      : null;

    return {
      title: matched?.title || fallbackTitle?.trim() || "AnzaBook",
      author: matched?.author ?? null,
      slug: matched?.slug ?? null,
      coverUrl: matched?.coverUrl ?? fallbackCoverUrl ?? null,
      coverColor: matched?.coverColor ?? null,
      publishedYear: matched?.publishedYear,
      genres: matched?.genres,
      pageCount: matched?.pageCount,
    };
  };

  const [isCreatingDraft, setIsCreatingDraft] = useState(false);

  const handleToggleFollow = async () => {
    if (!profile) return;
    if (profile.isFollowing) {
      await unfollowMutation.mutateAsync(profile.id);
    } else {
      await followMutation.mutateAsync({
        targetUserId: profile.id,
        isSubscribedUpdates: true,
      });
    }
  };

  const handleStartNewManuscript = async () => {
    try {
      setIsCreatingDraft(true);
      const created = await createDraftMutation.mutateAsync({
        title: "",
        synopsis: "",
        proposedDigitalPolicy: "nakama_subscription",
        chapters: [
          {
            chapterNumber: 1,
            titleId: "",
            contentId: "",
            estimatedMinutes: 5,
          },
        ],
      });
      void navigate({
        to: "/read/$slug",
        params: { slug: `manuscript-${created.id}` },
        search: {
          editorial: "edit",
          returnTo: "/studio",
        } as never,
      });
    } catch {
      // handled
    } finally {
      setIsCreatingDraft(false);
    }
  };

  if (!profile && isMyProfileLoading) {
    return <ProfileSkeleton />;
  }

  if (!profile && isMyProfileError) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-destructive/30 bg-destructive/10 p-6 text-center space-y-3"
      >
        <p className="text-sm font-semibold text-foreground">
          Profil gagal dimuat
        </p>
        <p className="text-xs text-muted-foreground">
          Periksa koneksi Anda lalu coba muat ulang halaman profil.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetchMyProfile()}
          className="min-h-10 cursor-pointer"
        >
          Coba Lagi
        </Button>
      </div>
    );
  }

  const name = profile?.name || "Pembaca AnzaBook";
  const username = profile?.username || "nakama";
  const bio =
    profile?.bio ||
    "Pembaca setia AnzaBook. Menikmati perjumpaan gagasan, catatan marjinalia, dan buku berkualitas.";

  const ownerAuthorSummary = {
    id: profile?.id || "me",
    name,
    username: profile?.username ?? null,
    image: profile?.image ?? null,
  };

  const activityEntries: ProfileActivityEntry[] = [
    ...(myNotesQuery.data ?? []).map((creatorPost): ProfileActivityEntry => ({
      kind: "note",
      creatorPost,
      createdAt: creatorPost.publishedAt || creatorPost.createdAt,
    })),
    ...(userHighlights.data ?? [])
      .filter((hl) => Boolean(hl.isPosted))
      .map((hl): ProfileActivityEntry => {
        const meta = resolveBookMeta(hl.bookId, hl.bookTitle, hl.bookCoverUrl);
        const quotePost: ExplorePostItemDto = {
          id: hl.id,
          type: "quote",
          content: hl.selectedText,
          note: hl.note,
          postCaption: hl.postCaption ?? null,
          postConfig: hl.postConfig ?? null,
          color: hl.color,
          chapterNumber: hl.chapterNumber,
          pageNumber: hl.pageNumber,
          createdAt: hl.postedAt || hl.createdAt,
          author: ownerAuthorSummary,
          book: {
            id: hl.bookId,
            slug: hl.bookSlug || meta.slug || hl.bookId,
            title: hl.bookTitle || meta.title,
            author: hl.bookAuthor || meta.author || "AnzaBook",
            coverUrl: hl.bookCoverUrl ?? meta.coverUrl,
            coverColor: hl.bookCoverColor ?? meta.coverColor,
            publishedYear: hl.bookPublishedYear ?? meta.publishedYear,
            genres: hl.bookGenres ?? meta.genres,
            pageCount: hl.bookPageCount ?? meta.pageCount,
          },
        };

        return {
          post: quotePost,
          isPosted: true,
          onOwnerShare: isOwnProfile
            ? () => {
                if (onOpenQuoteStory) {
                  onOpenQuoteStory(hl);
                  return;
                }
                setInternalQuoteTarget(hl);
              }
            : undefined,
        };
      }),
    ...sessions
      .filter((session) => Boolean(session.isPosted))
      .map((session): ProfileActivityEntry => {
        const meta = resolveBookMeta(
          session.bookId,
          session.bookTitle,
          session.bookCoverUrl,
        );
        const sessionPost: ExplorePostItemDto = {
          id: session.id,
          type: "session",
          title: session.title ?? null,
          content: session.note?.trim() || "Menyelesaikan sesi membaca.",
          note: session.note ?? null,
          postConfig: session.postConfig ?? null,
          pagesRead: session.pagesRead,
          wordsRead: session.wordsRead ?? null,
          durationSeconds: session.durationSeconds,
          avgWpm: session.avgWpm,
          startProgressPercent: session.startProgressPercent ?? null,
          endProgressPercent: session.endProgressPercent ?? null,
          startChapterNumber: session.startChapterNumber ?? null,
          endChapterNumber: session.endChapterNumber ?? null,
          highlightsCount: session.highlightsCount ?? 0,
          createdAt: session.postedAt || session.createdAt,
          author: ownerAuthorSummary,
          book: {
            id: session.bookId,
            slug: meta.slug || session.bookId,
            title: session.bookTitle || meta.title,
            author: meta.author || "AnzaBook",
            coverUrl: session.bookCoverUrl ?? meta.coverUrl,
            coverColor: meta.coverColor,
            publishedYear: meta.publishedYear,
            genres: meta.genres,
            pageCount: meta.pageCount,
          },
        };

        return {
          post: sessionPost,
          isPosted: true,
          onOwnerShare: isOwnProfile
            ? () => {
                if (onOpenFlexStory) {
                  onOpenFlexStory(session, session.bookTitle);
                  return;
                }
                setInternalSessionTarget(session);
              }
            : undefined,
        };
      }),
    ...(profile?.publicReviews ?? []).map((review): ProfileActivityEntry => ({
      post: {
        id: review.id,
        type: "review",
        content: review.content,
        rating: review.rating,
        createdAt: review.createdAt,
        author: ownerAuthorSummary,
        book: review.book,
      },
      isPosted: true,
    })),
  ].sort((a, b) => {
    const aTime = a.kind === "note" ? a.createdAt : a.post.createdAt;
    const bTime = b.kind === "note" ? b.createdAt : b.post.createdAt;
    return new Date(bTime).getTime() - new Date(aTime).getTime();
  });

  const profileTabs: ProfileTabItem<ProfileSubTab>[] = [
    {
      id: "activity",
      label: "Rak Bacaan",
      count: shelves.length,
      icon: <BookMarked className="size-4" aria-hidden="true" />,
    },
    {
      id: "reviews",
      label: "Aktivitas",
      count: activityEntries.length,
      icon: <Quote className="size-4" aria-hidden="true" />,
    },
    ...(isVerifiedAuthor || (profile?.publishedBooks?.length ?? 0) > 0
      ? [
          {
            id: "works" as const,
            label: "Karya",
            count: profile?.publishedBooks?.length || null,
            icon: <BookOpen className="size-4" aria-hidden="true" />,
          },
        ]
      : []),
  ];

  const activeSubTab: ProfileSubTab =
    !profile || profileTabs.some((t) => t.id === requestedSubTab)
      ? requestedSubTab
      : "activity";

  const handleSubTabChange = (nextTab: ProfileSubTab) => {
    setLocalSubTab(nextTab);
    onSubTabChange?.(nextTab);
  };

  const rawUsername = profile?.username?.trim() || "";

  return (
    <div className="space-y-6 pb-12">
      <EntityProfileHeader
        kind="user"
        headingLevel="h2"
        ariaLabel="Informasi Profil Pengguna"
        name={name}
        handleOrSlug={`@${username}`}
        handleHref={rawUsername ? `/u/${rawUsername}` : undefined}
        avatarUrl={profile?.image}
        bannerUrl={profile?.headerImage || profile?.socialLinks?.headerImage}
        isVerified={isVerifiedAuthor}
        verifiedEntityType="author"
        shareConfig={
          rawUsername
            ? {
                entityType: isVerifiedAuthor ? "author" : "user",
                name,
                handle: rawUsername,
                avatarUrl: profile?.image,
                sharePath: `/u/${rawUsername}`,
              }
            : undefined
        }
        metaItems={
          profile?.locationCity
            ? [
                {
                  icon: <MapPin className="size-3.5" aria-hidden="true" />,
                  label: profile.locationCity,
                },
              ]
            : []
        }
        bio={bio}
        socialLinks={profile?.socialLinks}
        affiliations={
          isOwnProfile && isPendingAuthor ? (
            <div className="pt-1">
              <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-3 text-xs font-medium text-[var(--color-ink)]">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Pengajuan Penulis Resmi sedang ditinjau oleh kurator AnzaBook.
                </span>
              </span>
            </div>
          ) : !isVerifiedAuthor && !isPendingAuthor && isOwnProfile ? (
            <div className="pt-1">
              <Link
                to="/partner-program"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-[var(--color-ink-2)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] transition-colors"
              >
                <span>Daftar Program Penulis Resmi</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : undefined
        }
        actions={
          isOwnProfile ? undefined : (
            <Button
              type="button"
              onClick={handleToggleFollow}
              disabled={followMutation.isPending || unfollowMutation.isPending}
              className={`min-h-11 px-5 text-xs font-semibold cursor-pointer inline-flex items-center gap-2 rounded-xl ${
                profile?.isFollowing
                  ? "bg-[var(--color-paper)] text-[var(--color-ink)] border border-[var(--color-rule)] hover:bg-[var(--color-paper-3)]"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
              }`}
            >
              {profile?.isFollowing ? (
                <>
                  <UserCheck className="size-4" aria-hidden="true" />
                  <span>Mengikuti</span>
                </>
              ) : (
                <>
                  <UserPlus className="size-4" aria-hidden="true" />
                  <span>Ikuti Penulis</span>
                </>
              )}
            </Button>
          )
        }
        menuItems={
          isOwnProfile
            ? [
                {
                  id: "edit-profile",
                  label: "Edit Profil",
                  icon: (
                    <Edit3
                      className="size-4 shrink-0 text-[var(--color-muted)]"
                      aria-hidden="true"
                    />
                  ),
                  onSelect: () => onStartEdit?.(),
                },
                ...(onNavigateSettings
                  ? [
                      {
                        id: "settings",
                        label: "Pengaturan",
                        icon: (
                          <Settings
                            className="size-4 shrink-0 text-[var(--color-muted)]"
                            aria-hidden="true"
                          />
                        ),
                        onSelect: () => onNavigateSettings(),
                      },
                    ]
                  : []),
              ]
            : undefined
        }
        inlineStats={[
          {
            label: "pengikut",
            value: profile?.followersCount || 0,
            title: "Lihat daftar pengikut",
            onClick: () =>
              setRelationsDialogState({
                isOpen: true,
                initialTab: "followers",
              }),
          },
          {
            label: "mengikuti",
            value: profile?.followingCount || 0,
            title: "Lihat daftar akun yang diikuti",
            onClick: () =>
              setRelationsDialogState({
                isOpen: true,
                initialTab: "following",
              }),
          },
        ]}
      />

      <ProfileTabs
        tabs={profileTabs}
        activeTab={activeSubTab}
        onChange={handleSubTabChange}
        ariaLabel="Navigasi isi profil"
        idPrefix="dash-profile"
      />

      <div className="min-h-[55vh]">
        {/* Sub-Tab 1: Rak Bacaan */}
        {activeSubTab === "activity" && (
          <div role="tabpanel" aria-labelledby="dash-profile-tab-activity">
            <ProfileReadingShelf
              shelves={shelves}
              isOwner={isOwnProfile}
              ownerName={name}
            />
          </div>
        )}

        {/* Sub-Tab 2: Aktivitas */}
        {activeSubTab === "reviews" && (
          <div role="tabpanel" aria-labelledby="dash-profile-tab-reviews">
            <ProfileActivityFeed
              entries={activityEntries}
              isOwner={isOwnProfile}
              ownerName={name}
            />
          </div>
        )}

        {/* Sub-Tab 3: Karya Penulis Resmi */}
        {activeSubTab === "works" && (
          <div
            role="tabpanel"
            aria-labelledby="dash-profile-tab-works"
            className="space-y-6"
          >
            <div className="p-6 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--color-rule)] pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <BookOpen
                      className="size-5 text-[var(--color-accent)]"
                      aria-hidden="true"
                    />
                    <h3 className="font-serif text-lg font-bold">
                      Katalog Karya Resmi Terbitan
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--color-muted)]">
                    Buku resmi Anda yang telah diterbitkan dan dapat diakses
                    oleh pembaca AnzaBook.
                  </p>
                </div>

                {isVerifiedAuthor && (
                  <Button
                    type="button"
                    onClick={handleStartNewManuscript}
                    disabled={isCreatingDraft}
                    className="bg-[var(--color-ink)] text-[var(--color-paper)] hover:opacity-90 text-xs font-semibold min-h-11 px-4 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>
                      {isCreatingDraft
                        ? "Menyiapkan Draf..."
                        : "Tulis Karya Baru"}
                    </span>
                  </Button>
                )}
              </div>

              {!profile?.publishedBooks ||
              profile.publishedBooks.length === 0 ? (
                <div className="p-10 rounded-xl border border-dashed border-[var(--color-rule)] text-center space-y-2">
                  <BookOpen
                    className="size-8 mx-auto text-[var(--color-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs text-[var(--color-muted)]">
                    Belum ada buku resmi yang diterbitkan atas nama profil Anda.
                  </p>
                  <p className="text-xs text-[var(--color-muted)]">
                    Gunakan Studio Penulis untuk menyusun draf naskah dan
                    mengajukannya ke mitra penerbit resmi AnzaBook.
                  </p>
                </div>
              ) : (
                <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                  {profile.publishedBooks.map((book) => (
                    <li key={book.id}>
                      <BookCard book={book} variant="catalog" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <SocialRelationsDialog
        isOpen={relationsDialogState.isOpen}
        onClose={() =>
          setRelationsDialogState((prev) => ({ ...prev, isOpen: false }))
        }
        targetUsername={username}
        initialTab={relationsDialogState.initialTab}
        currentUserId={myProfile?.id}
      />

      {!onOpenFlexStory &&
        internalSessionTarget &&
        (() => {
          const sessionMeta = resolveBookMeta(
            internalSessionTarget.bookId,
            internalSessionTarget.bookTitle,
            internalSessionTarget.bookCoverUrl,
          );
          return (
            <FlexReadingDialog
              isOpen={Boolean(internalSessionTarget)}
              onClose={() => setInternalSessionTarget(null)}
              session={internalSessionTarget}
              bookTitle={sessionMeta.title}
              bookAuthor={sessionMeta.author}
              bookSlug={sessionMeta.slug}
              bookCoverUrl={sessionMeta.coverUrl}
              bookCoverColor={sessionMeta.coverColor}
              streakDays={telemetrySummary?.currentStreakDays ?? null}
              recentSessions={sessions}
              userName={profile?.name || "Pembaca AnzaBook"}
            />
          );
        })()}

      {!onOpenQuoteStory &&
        internalQuoteTarget &&
        (() => {
          const quoteMeta = resolveBookMeta(
            internalQuoteTarget.bookId,
            internalQuoteTarget.bookTitle,
            internalQuoteTarget.bookCoverUrl,
          );
          return (
            <HighlightStoryDialog
              isOpen={Boolean(internalQuoteTarget)}
              onClose={() => setInternalQuoteTarget(null)}
              highlightId={internalQuoteTarget.id}
              bookTitle={quoteMeta.title}
              bookAuthor={quoteMeta.author}
              bookSlug={quoteMeta.slug}
              bookCoverUrl={
                internalQuoteTarget.bookCoverUrl ?? quoteMeta.coverUrl
              }
              bookCoverColor={quoteMeta.coverColor}
              chapterNumber={internalQuoteTarget.chapterNumber}
              pageNumber={internalQuoteTarget.pageNumber}
              highlightText={internalQuoteTarget.selectedText}
              color={internalQuoteTarget.color}
              note={internalQuoteTarget.note || undefined}
              isPosted={internalQuoteTarget.isPosted}
              postCaption={internalQuoteTarget.postCaption}
              postConfig={internalQuoteTarget.postConfig}
              readerName={profile?.name || "Pembaca AnzaBook"}
            />
          );
        })()}
    </div>
  );
}
