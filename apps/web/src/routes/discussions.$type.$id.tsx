import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { discussionParamsSchema } from "@starter/shared/validators/creator";
import { siteConfig } from "@/config/site";
import { DiscussionView } from "@/features/creator/components/discussion-view";
import { discussionDetailQuery } from "@/features/creator/queries";
import { ApiError } from "@/lib/api/client";

const discussionSearchSchema = z.object({
  replyId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/discussions/$type/$id")({
  validateSearch: discussionSearchSchema,
  beforeLoad: ({ params, search }) => {
    if (params.type === "article") {
      throw redirect({
        to: "/articles/$id",
        params: { id: params.id },
        search: search.replyId ? { replyId: search.replyId } : {},
        replace: true,
      });
    }
  },
  loaderDeps: ({ search }) => ({ replyId: search.replyId }),
  loader: async ({ context, params, deps }) => {
    const parsed = discussionParamsSchema.safeParse({
      targetType: params.type,
      id: params.id,
    });
    if (!parsed.success) {
      throw notFound();
    }
    try {
      await context.queryClient.ensureQueryData(
        discussionDetailQuery(
          parsed.data.targetType,
          parsed.data.id,
          deps.replyId,
        ),
      );
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.status === 422 || error.status === 400)
      ) {
        throw notFound();
      }
      throw error;
    }
  },
  head: () => ({
    meta: [{ title: `Diskusi | ${siteConfig.name}` }],
  }),
  component: DiscussionRoutePage,
});

function DiscussionRoutePage() {
  const { type, id } = Route.useParams();
  const { replyId } = Route.useSearch();
  const { session } = Route.useRouteContext();
  const parsed = discussionParamsSchema.safeParse({ targetType: type, id });
  if (!parsed.success) return null;

  return (
    <DiscussionView
      targetType={parsed.data.targetType}
      targetId={parsed.data.id}
      focusedReplyId={replyId}
      viewerUser={session?.user ?? null}
    />
  );
}
