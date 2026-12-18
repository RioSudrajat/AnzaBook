import type {
  EntityIdentityDto,
  EntityKind,
  ExploreUserItemDto,
  FollowingActivityItemDto,
  HomeRecommendationItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
} from "@starter/shared/types";

/**
 * Extracts a single uppercase initial character for fallback avatars.
 */
export function getEntityInitial(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "A";
  return trimmed.slice(0, 1).toUpperCase();
}

/**
 * Canonical public profile route for any entity kind.
 */
export function getEntityProfileHref(kind: EntityKind, handle: string): string {
  const encoded = encodeURIComponent(handle);
  if (kind === "publisher") return `/p/${encoded}`;
  if (kind === "community") return `/c/${encoded}`;
  return `/u/${encoded}`;
}

export function getVerifiedEntityType(
  kind: EntityKind,
): "author" | "publisher" | "community" {
  if (kind === "publisher") return "publisher";
  if (kind === "community") return "community";
  return "author";
}

export function userToEntityIdentity(
  user: Pick<
    ExploreUserItemDto,
    | "id"
    | "name"
    | "username"
    | "image"
    | "authorStatus"
    | "followerCount"
    | "isFollowing"
  >,
): EntityIdentityDto {
  return {
    kind: "user",
    id: user.id,
    name: user.name,
    handle: user.username || user.id,
    avatarUrl: user.image,
    isVerified: user.authorStatus === "verified",
    followerCount: user.followerCount ?? 0,
    isFollowing: Boolean(user.isFollowing),
  };
}

export function publisherToEntityIdentity(
  publisher: Pick<
    ManagedPublisherSummaryDto,
    | "id"
    | "name"
    | "slug"
    | "logoUrl"
    | "verificationStatus"
    | "followerCount"
    | "isFollowing"
  >,
): EntityIdentityDto {
  return {
    kind: "publisher",
    id: publisher.id,
    name: publisher.name,
    handle: publisher.slug,
    avatarUrl: publisher.logoUrl,
    isVerified: publisher.verificationStatus === "verified",
    followerCount: publisher.followerCount ?? 0,
    isFollowing: Boolean(publisher.isFollowing),
  };
}

export function communityToEntityIdentity(
  community: Pick<
    ManagedCommunitySummaryDto,
    | "id"
    | "name"
    | "slug"
    | "avatarUrl"
    | "verificationStatus"
    | "followerCount"
    | "isFollowing"
  >,
): EntityIdentityDto {
  return {
    kind: "community",
    id: community.id,
    name: community.name,
    handle: community.slug,
    avatarUrl: community.avatarUrl,
    isVerified: community.verificationStatus === "verified",
    followerCount: community.followerCount ?? 0,
    isFollowing: Boolean(community.isFollowing),
  };
}

export function recommendationToEntityIdentity(
  item: HomeRecommendationItemDto,
): EntityIdentityDto {
  return {
    kind: item.entityType,
    id: item.id,
    name: item.name,
    handle: item.handleOrSlug,
    avatarUrl: item.avatarUrl,
    isVerified: item.isVerified,
    followerCount: item.followerCount ?? 0,
    isFollowing: item.isFollowing,
  };
}

export function followingActivityToEntityIdentity(
  item: FollowingActivityItemDto,
): EntityIdentityDto {
  return {
    kind: item.entityType,
    id: item.id,
    name: item.name,
    handle: item.handleOrSlug,
    avatarUrl: item.avatarUrl,
    isVerified: item.isVerified,
    followerCount: item.followerCount,
    isFollowing: item.isFollowing,
  };
}
