import { Link } from "@tanstack/react-router";
import { Building2, Users } from "lucide-react";
import type {
  ExploreUserItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { EntityFollowButton } from "@/components/profile/entity-follow-button";
import {
  communityToEntityIdentity,
  publisherToEntityIdentity,
  userToEntityIdentity,
} from "@/components/profile/entity-identity";
import { VerifiedBadge } from "@/components/profile/verified-badge";

export function UserSearchRow({
  user,
  isSelf = false,
  isSignedIn = false,
  redirectTo = "/app?tab=explore&scope=people",
}: {
  user: ExploreUserItemDto;
  isSelf?: boolean;
  isSignedIn?: boolean;
  redirectTo?: string;
}) {
  const entity = userToEntityIdentity(user);

  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--color-paper-3)]/50 transition-colors">
      <Link
        to="/u/$username"
        params={{ username: entity.handle }}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        <EntityAvatar
          src={entity.avatarUrl}
          name={entity.name}
          size="lg"
          shape="circle"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent-text)] transition-colors truncate">
              {entity.name}
            </span>
            {entity.isVerified ? (
              <VerifiedBadge entityType="author" size="sm" />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>@{user.username || "pembaca"}</span>
            {user.locationCity ? <span>· {user.locationCity}</span> : null}
          </div>

          {user.bio ? (
            <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
              {user.bio}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-mono text-muted-foreground mt-1">
            <span>{entity.followerCount} pengikut</span>
            {(user.booksReadCount ?? 0) > 0 ? (
              <span>{user.booksReadCount} tamat</span>
            ) : null}
            {(user.bookCount ?? 0) > 0 ? (
              <span>{user.bookCount} buku terbit</span>
            ) : null}
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        {isSelf ? (
          <span className="inline-flex min-h-9 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-[11px] font-mono text-muted-foreground">
            Akun Anda
          </span>
        ) : (
          <EntityFollowButton
            kind="user"
            id={entity.id}
            handle={entity.handle}
            isFollowing={entity.isFollowing}
            isSignedIn={isSignedIn}
            redirectTo={redirectTo}
          />
        )}
      </div>
    </div>
  );
}

export function PublisherSearchRow({
  publisher,
  isSignedIn = false,
  redirectTo = "/app?tab=explore&scope=groups",
}: {
  publisher: ManagedPublisherSummaryDto;
  isSignedIn?: boolean;
  redirectTo?: string;
}) {
  const entity = publisherToEntityIdentity(publisher);

  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--color-paper-3)]/50 transition-colors">
      <Link
        to="/p/$slug"
        params={{ slug: entity.handle }}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        <EntityAvatar
          src={entity.avatarUrl}
          name={entity.name}
          size="lg"
          shape="rounded"
          fit="contain"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent-text)] transition-colors truncate">
              {entity.name}
            </span>
            {entity.isVerified ? (
              <VerifiedBadge entityType="publisher" size="sm" />
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-mono font-medium text-foreground">
              <Building2 className="size-3" aria-hidden="true" />
              Penerbit
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>/p/{entity.handle}</span>
            {publisher.city ? <span>· {publisher.city}</span> : null}
          </div>

          {publisher.description ? (
            <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
              {publisher.description}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-mono text-muted-foreground mt-1">
            <span>{entity.followerCount} pengikut</span>
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        <EntityFollowButton
          kind="publisher"
          id={entity.id}
          handle={entity.handle}
          isFollowing={entity.isFollowing}
          isSignedIn={isSignedIn}
          redirectTo={redirectTo}
        />
      </div>
    </div>
  );
}

export function CommunitySearchRow({
  community,
  isSignedIn = false,
  redirectTo = "/app?tab=explore&scope=groups",
}: {
  community: ManagedCommunitySummaryDto;
  isSignedIn?: boolean;
  redirectTo?: string;
}) {
  const entity = communityToEntityIdentity(community);

  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--color-paper-3)]/50 transition-colors">
      <Link
        to="/c/$slug"
        params={{ slug: entity.handle }}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        <EntityAvatar
          src={entity.avatarUrl}
          name={entity.name}
          size="lg"
          shape="rounded"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent-text)] transition-colors truncate">
              {entity.name}
            </span>
            {entity.isVerified ? (
              <VerifiedBadge entityType="community" size="sm" />
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-mono font-medium text-foreground">
              <Users className="size-3" aria-hidden="true" />
              Komunitas
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>/c/{entity.handle}</span>
            {community.city ? <span>· {community.city}</span> : null}
          </div>

          {community.description ? (
            <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
              {community.description}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-mono text-muted-foreground mt-1">
            <span>{entity.followerCount} pengikut</span>
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        <EntityFollowButton
          kind="community"
          id={entity.id}
          handle={entity.handle}
          isFollowing={entity.isFollowing}
          isSignedIn={isSignedIn}
          redirectTo={redirectTo}
        />
      </div>
    </div>
  );
}
