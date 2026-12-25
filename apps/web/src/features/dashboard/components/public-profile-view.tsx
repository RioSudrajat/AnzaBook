import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Ban,
  BookMarked,
  BookOpen,
  Check,
  Flag,
  Info,
  Link2,
  QrCode,
  Quote,
  Share2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  ExplorePostItemDto,
  SocialProfileDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  EntityProfileHeader,
  type EntityProfileMenuItem,
} from "@/components/profile/entity-profile-header";
import { ProfileShareDialog } from "@/components/profile/profile-share-dialog";
import type { ProfileIconLinkItem } from "@/components/profile/social-icons";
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
import {
  useBlockedUsers,
  useBlockUserAccount,
  useMutedUsers,
  useMuteUserAccount,
  useUnblockUserAccount,
  useUnmuteUserAccount,
} from "@/features/creator/hooks";
import { SocialRelationsDialog } from "@/features/social/components/social-relations-dialog";
import { useFollowUser, useUnfollowUser } from "@/features/social/hooks";
import {
  AboutProfileDialog,
  BlockUserConfirmDialog,
  ReportUserDialog,
  UserProfileQrDialog,
} from "./public-profile-dialogs";

type PublicProfileViewProps = {
  profile: SocialProfileDto;
  /** Signed-in viewer's ID; anonymous visitors are sent to sign in to follow. */
  viewerId?: string;
};

type Tab = "shelf" | "activities" | "works";

export function PublicProfileView({
  profile,
  viewerId,
}: PublicProfileViewProps) {
  const navigate = useNavigate();
  const followMutation = useFollowUser();
  const unfollowMutation = useUnfollowUser();
  const blockedUsersQuery = useBlockedUsers(
    Boolean(viewerId && viewerId !== profile.id),
  );
  const mutedUsersQuery = useMutedUsers(
    Boolean(viewerId && viewerId !== profile.id),
  );
  const blockMutation = useBlockUserAccount();
  const unblockMutation = useUnblockUserAccount();
  const muteMutation = useMuteUserAccount();
  const unmuteMutation = useUnmuteUserAccount();

  const shelves = profile.publicShelves ?? [];
  const works = profile.publishedBooks ?? [];

  const activities: ExplorePostItemDto[] =
    profile.publicActivities && profile.publicActivities.length > 0
      ? profile.publicActivities
      : (profile.publicReviews ?? []).map((r) => ({
          id: r.id,
          type: "review" as const,
          content: r.content,
          createdAt: r.createdAt,
          author: {
            id: profile.id,
            name: profile.name,
            username: profile.username,
            image: profile.image,
          },
          book: r.book,
          rating: r.rating,
        }));

  const publicNoteEntries: ProfileActivityEntry[] = (
    profile.publicNotes ?? []
  ).map((creatorPost) => ({
    kind: "note" as const,
    creatorPost,
    createdAt: creatorPost.publishedAt || creatorPost.createdAt,
  }));

  const combinedActivityEntries: ProfileActivityEntry[] = [
    ...publicNoteEntries,
    ...activities.map((post): ProfileActivityEntry => ({ post })),
  ].sort((a, b) => {
    const aTime = a.kind === "note" ? a.createdAt : a.post.createdAt;
    const bTime = b.kind === "note" ? b.createdAt : b.post.createdAt;
    return new Date(bTime).getTime() - new Date(aTime).getTime();
  });

  const tabs: ProfileTabItem<Tab>[] = [
    {
      id: "shelf",
      label: "Rak Bacaan",
      count: shelves.length,
      icon: <BookMarked className="size-4" aria-hidden="true" />,
    },
    {
      id: "activities",
      label: "Aktivitas",
      count: combinedActivityEntries.length,
      icon: <Quote className="size-4" aria-hidden="true" />,
    },
    ...(works.length > 0
      ? [
          {
            id: "works" as const,
            label: "Karya",
            count: works.length,
            icon: <BookOpen className="size-4" aria-hidden="true" />,
          },
        ]
      : []),
  ];

  const [activeTab, setActiveTab] = useState<Tab>("shelf");
  const [relations, setRelations] = useState<{
    isOpen: boolean;
    initialTab: "followers" | "following";
  }>({ isOpen: false, initialTab: "followers" });
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isBlockDialogOpen, setIsBlockDialogOpen] = useState(false);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showFeedback = (message: string) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setFeedbackMsg(message);
    feedbackTimerRef.current = setTimeout(() => setFeedbackMsg(null), 2400);
  };

  const username = profile.username ?? "";
  const isVerifiedAuthor = profile.authorStatus === "verified";
  const isSelf = viewerId === profile.id;
  const communities = useMemo(
    () => profile.managedCommunities ?? [],
    [profile.managedCommunities],
  );
  const publishers = useMemo(
    () => profile.managedPublishers ?? [],
    [profile.managedPublishers],
  );
  const busy = followMutation.isPending || unfollowMutation.isPending;
  const isBlocked = Boolean(
    blockedUsersQuery.data?.some((item) => item.userId === profile.id),
  );
  const isMuted = Boolean(
    mutedUsersQuery.data?.some((item) => item.userId === profile.id),
  );
  const targetHandleLabel = username ? `@${username}` : profile.name;

  const affiliationIconLinks: ProfileIconLinkItem[] = useMemo(
    () => [
      ...publishers.map((p) => ({
        id: `publisher-${p.id}`,
        label: `Penerbit: ${p.name}`,
        href: `/p/${p.slug}`,
        icon: (
          <EntityAvatar
            src={p.logoUrl}
            name={p.name}
            size="xs"
            shape="rounded"
            fit="contain"
            className="size-7 rounded-lg border-0"
          />
        ),
      })),
      ...communities.map((c) => ({
        id: `community-${c.id}`,
        label: `Komunitas: ${c.name}`,
        href: `/c/${c.slug}`,
        icon: (
          <EntityAvatar
            src={c.avatarUrl}
            name={c.name}
            size="xs"
            shape="rounded"
            className="size-7 rounded-lg border-0"
          />
        ),
      })),
    ],
    [communities, publishers],
  );

  const handleCopyProfileLink = async () => {
    const path = username ? `/u/${encodeURIComponent(username)}` : "";
    if (!path || typeof window === "undefined") return;
    try {
      const fullUrl = new URL(path, window.location.origin).toString();
      await navigator.clipboard.writeText(fullUrl);
      showFeedback("Tautan profil disalin.");
    } catch {
      showFeedback("Gagal menyalin tautan profil.");
    }
  };

  const handleConfirmBlockToggle = async () => {
    if (!viewerId) {
      setIsBlockDialogOpen(false);
      void navigate({
        to: "/sign-in",
        search: { redirect: username ? `/u/${username}` : "/app" },
      });
      return;
    }
    try {
      if (isBlocked) {
        await unblockMutation.mutateAsync(profile.id);
        showFeedback(`Blokir ${targetHandleLabel} dibuka.`);
      } else {
        await blockMutation.mutateAsync(profile.id);
        showFeedback(`${targetHandleLabel} diblokir.`);
      }
      setIsBlockDialogOpen(false);
    } catch {
      showFeedback("Gagal memperbarui status blokir. Coba lagi.");
    }
  };

  const handleToggleMute = async () => {
    if (!viewerId) {
      void navigate({
        to: "/sign-in",
        search: { redirect: username ? `/u/${username}` : "/app" },
      });
      return;
    }
    try {
      if (isMuted) {
        await unmuteMutation.mutateAsync(profile.id);
        showFeedback(`Suara ${targetHandleLabel} diaktifkan kembali.`);
      } else {
        await muteMutation.mutateAsync(profile.id);
        showFeedback(`${targetHandleLabel} dibisukan dari beranda Anda.`);
      }
    } catch {
      showFeedback("Gagal memperbarui status bisukan. Coba lagi.");
    }
  };

  const menuItems: EntityProfileMenuItem[] = [
    ...(username
      ? [
          {
            id: "copy-link",
            label: "Salin tautan profil",
            icon: (
              <Link2
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ),
            onSelect: () => {
              void handleCopyProfileLink();
            },
          },
          {
            id: "qr-code",
            label: "Kode QR profil",
            icon: (
              <QrCode
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ),
            onSelect: () => setIsQrOpen(true),
          },
          {
            id: "share-profile",
            label: "Bagikan profil",
            icon: (
              <Share2
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ),
            onSelect: () => setIsShareOpen(true),
          },
        ]
      : []),
    {
      id: "about-profile",
      label: "Tentang profil ini",
      dividerBefore: Boolean(username),
      icon: (
        <Info
          className="size-4 shrink-0 text-[var(--color-muted)]"
          aria-hidden="true"
        />
      ),
      onSelect: () => setIsAboutOpen(true),
    },
    ...(!isSelf
      ? [
          {
            id: "toggle-mute",
            label: isMuted
              ? `Bunyikan ${targetHandleLabel}`
              : `Bisukan ${targetHandleLabel}`,
            dividerBefore: true,
            icon: isMuted ? (
              <Volume2
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ) : (
              <VolumeX
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ),
            onSelect: () => {
              void handleToggleMute();
            },
          },
          {
            id: "toggle-block",
            label: isBlocked
              ? `Buka blokir ${targetHandleLabel}`
              : `Blokir ${targetHandleLabel}`,
            tone: isBlocked ? ("default" as const) : ("destructive" as const),
            icon: isBlocked ? (
              <Check
                className="size-4 shrink-0 text-[var(--color-muted)]"
                aria-hidden="true"
              />
            ) : (
              <Ban className="size-4 shrink-0" aria-hidden="true" />
            ),
            onSelect: () => {
              if (!viewerId) {
                void navigate({
                  to: "/sign-in",
                  search: { redirect: username ? `/u/${username}` : "/app" },
                });
                return;
              }
              setIsBlockDialogOpen(true);
            },
          },
          {
            id: "report-user",
            label: `Laporkan ${targetHandleLabel}`,
            tone: "destructive" as const,
            icon: <Flag className="size-4 shrink-0" aria-hidden="true" />,
            onSelect: () => {
              if (!viewerId) {
                void navigate({
                  to: "/sign-in",
                  search: { redirect: username ? `/u/${username}` : "/app" },
                });
                return;
              }
              setIsReportDialogOpen(true);
            },
          },
        ]
      : []),
  ];

  const toggleFollow = async () => {
    if (profile.isFollowing) {
      await unfollowMutation.mutateAsync(profile.id);
    } else {
      await followMutation.mutateAsync({
        targetUserId: profile.id,
        isSubscribedUpdates: true,
      });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <EntityProfileHeader
        kind="user"
        headingLevel="h2"
        ariaLabel="Informasi profil"
        name={profile.name}
        handleOrSlug={username ? `@${username}` : undefined}
        avatarUrl={profile.image}
        bannerUrl={profile.headerImage || profile.socialLinks?.headerImage}
        isVerified={isVerifiedAuthor}
        verifiedEntityType="author"
        bio={profile.bio}
        socialLinks={profile.socialLinks}
        iconLinks={affiliationIconLinks}
        menuItems={menuItems}
        actions={
          isSelf ? undefined : viewerId ? (
            <Button
              type="button"
              onClick={toggleFollow}
              disabled={busy}
              className={`min-h-11 cursor-pointer gap-2 rounded-xl px-5 text-xs font-semibold transition-colors ${
                profile.isFollowing
                  ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)]"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
              }`}
            >
              {profile.isFollowing ? (
                <UserCheck className="size-4" aria-hidden="true" />
              ) : (
                <UserPlus className="size-4" aria-hidden="true" />
              )}
              <span>{profile.isFollowing ? "Mengikuti" : "Ikuti"}</span>
            </Button>
          ) : (
            <Button
              asChild
              className="min-h-11 rounded-xl bg-[var(--color-accent)] px-5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
            >
              <Link to="/sign-in" search={{ redirect: `/u/@${username}` }}>
                Masuk untuk mengikuti
              </Link>
            </Button>
          )
        }
        inlineStats={[
          {
            label: "pengikut",
            value: profile.followersCount,
            title: "Lihat daftar pengikut",
            onClick: () =>
              setRelations({ isOpen: true, initialTab: "followers" }),
          },
          {
            label: "mengikuti",
            value: profile.followingCount,
            title: "Lihat daftar akun yang diikuti",
            onClick: () =>
              setRelations({ isOpen: true, initialTab: "following" }),
          },
        ]}
      />

      <ProfileTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Isi profil"
        idPrefix="pub-user"
      />

      <div className="min-h-[55vh]">
        {activeTab === "shelf" && (
          <div role="tabpanel" aria-labelledby="pub-user-tab-shelf">
            <ProfileReadingShelf
              shelves={shelves}
              isOwner={false}
              ownerName={profile.name}
            />
          </div>
        )}

        {activeTab === "activities" && (
          <div role="tabpanel" aria-labelledby="pub-user-tab-activities">
            <ProfileActivityFeed
              entries={combinedActivityEntries}
              isOwner={false}
              isSignedIn={Boolean(viewerId)}
              ownerName={profile.name}
            />
          </div>
        )}

        {activeTab === "works" && (
          <div role="tabpanel" aria-labelledby="pub-user-tab-works">
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {works.map((book) => (
                <li key={book.id}>
                  <BookCard book={book} variant="catalog" />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <SocialRelationsDialog
        isOpen={relations.isOpen}
        onClose={() => setRelations((prev) => ({ ...prev, isOpen: false }))}
        targetUsername={username}
        initialTab={relations.initialTab}
        currentUserId={viewerId}
      />

      {username && (
        <>
          <ProfileShareDialog
            open={isShareOpen}
            onClose={() => setIsShareOpen(false)}
            entityType={isVerifiedAuthor ? "author" : "user"}
            name={profile.name}
            handle={username}
            avatarUrl={profile.image}
            sharePath={`/u/${username}`}
          />

          <UserProfileQrDialog
            open={isQrOpen}
            onClose={() => setIsQrOpen(false)}
            name={profile.name}
            username={username}
            avatarUrl={profile.image}
          />
        </>
      )}

      <AboutProfileDialog
        open={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        profile={profile}
      />

      <BlockUserConfirmDialog
        open={isBlockDialogOpen}
        isBlocked={isBlocked}
        targetLabel={targetHandleLabel}
        isPending={blockMutation.isPending || unblockMutation.isPending}
        onCancel={() => setIsBlockDialogOpen(false)}
        onConfirm={() => {
          void handleConfirmBlockToggle();
        }}
      />

      <ReportUserDialog
        open={isReportDialogOpen}
        targetUserId={profile.id}
        targetLabel={targetHandleLabel}
        onClose={() => setIsReportDialogOpen(false)}
        onSubmitted={() => {
          setIsReportDialogOpen(false);
          showFeedback("Laporan akun terkirim.");
        }}
      />

      {feedbackMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-ink)] px-4 py-2.5 text-xs font-medium text-[var(--color-paper)] shadow-lg"
        >
          {feedbackMsg}
        </div>
      )}
    </div>
  );
}
