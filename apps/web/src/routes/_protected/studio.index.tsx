import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { hasStaffAccess } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  CreatorWorkspace,
  type CreatorWorkspaceSearchState,
} from "@/features/creator/components/creator-workspace";
import { AppShell } from "@/features/dashboard/components/app-shell";
import {
  useCreateManuscriptDraft,
  useMySocialProfile,
} from "@/features/social/hooks";

const studioSearchSchema = z.object({
  module: z
    .enum(["posts", "manuscripts", "analytics", "finance"])
    .optional()
    .catch(undefined),
  status: z
    .enum(["published", "unpublished", "draft"])
    .optional()
    .catch(undefined),
  access: z.enum(["all", "free", "paid"]).optional().catch(undefined),
  q: z.string().max(120).optional().catch(undefined),
  sort: z
    .enum(["updated_desc", "published_desc", "popular_desc"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_protected/studio/")({
  validateSearch: studioSearchSchema,
  head: () => ({
    meta: [{ title: `Studio Penulis | ${siteConfig.name}` }],
  }),
  component: StudioIndexPage,
});

function StudioIndexPage() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(true);
  const createDraftMutation = useCreateManuscriptDraft();

  const canCreateBook =
    Boolean(myProfile?.canAccessAuthorStudio) ||
    myProfile?.authorStatus === "verified" ||
    Boolean(myProfile?.isApprovedWriter);
  const canUsePaidTier =
    canCreateBook ||
    Boolean(
      myProfile?.managedPublishers?.some(
        (p) => p.verificationStatus === "verified",
      ),
    ) ||
    hasStaffAccess(session.user.role);

  const handleStartBookManuscript = async () => {
    if (createDraftMutation.isPending) return;
    try {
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
          returnTo: "/studio?module=manuscripts",
        } as never,
      });
    } catch {
      // Remain on /studio if draft creation fails.
    }
  };

  const handleStateChange = (next: CreatorWorkspaceSearchState) => {
    void navigate({
      to: "/studio",
      search: {
        module: next.module === "posts" ? undefined : next.module,
        status: next.status === "published" ? undefined : next.status,
        access: next.access === "all" ? undefined : next.access,
        q: next.q || undefined,
        sort: next.sort === "updated_desc" ? undefined : next.sort,
      },
      replace: true,
      resetScroll: false,
    });
  };

  return (
    <AppShell
      user={session.user}
      activeTab={null}
      title={canCreateBook ? "Studio Penulis" : "Ruang Karya"}
      wide
    >
      <CreatorWorkspace
        userId={session.user.id}
        canCreateBook={canCreateBook}
        canUsePaidTier={canUsePaidTier}
        onStartBookManuscript={
          canCreateBook ? () => void handleStartBookManuscript() : undefined
        }
        manuscriptReturnTo="/studio?module=manuscripts"
        initialState={search}
        onStateChange={handleStateChange}
      />
    </AppShell>
  );
}
