import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { creatorPostIdParamSchema } from "@starter/shared/validators/creator";
import { siteConfig } from "@/config/site";
import { DiscussionView } from "@/features/creator/components/discussion-view";
import { discussionDetailQuery } from "@/features/creator/queries";
import { ApiError } from "@/lib/api/client";

const noteDetailSearchSchema = z.object({
  replyId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/notes/$id")({
  validateSearch: noteDetailSearchSchema,
  loaderDeps: ({ search }) => ({ replyId: search.replyId }),
  loader: async ({ context, params, deps }) => {
    const parsed = creatorPostIdParamSchema.safeParse(params);
    if (!parsed.success) {
      throw notFound();
    }
    try {
      await context.queryClient.ensureQueryData(
        discussionDetailQuery("note", parsed.data.id, deps.replyId),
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
    meta: [{ title: `Catatan | ${siteConfig.name}` }],
  }),
  component: NoteDetailPage,
});

function NoteDetailPage() {
  const { id } = Route.useParams();
  const { replyId } = Route.useSearch();
  const { session } = Route.useRouteContext();

  return (
    <DiscussionView
      targetType="note"
      targetId={id}
      focusedReplyId={replyId}
      viewerUser={session?.user ?? null}
    />
  );
}
