import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { creatorPostIdParamSchema } from "@starter/shared/validators/creator";
import { siteConfig } from "@/config/site";
import { bookShareOrigin } from "@/features/books/book-share";
import { ArticleReaderView } from "@/features/creator/components/article-reader-view";
import { discussionDetailQuery } from "@/features/creator/queries";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";

const articleSearchSchema = z.object({
  replyId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/articles/$id")({
  validateSearch: articleSearchSchema,
  loaderDeps: ({ search }) => ({ replyId: search.replyId }),
  loader: async ({ context, params, deps }) => {
    const parsed = creatorPostIdParamSchema.safeParse(params);
    if (!parsed.success) {
      throw notFound();
    }
    try {
      const detail = await context.queryClient.ensureQueryData(
        discussionDetailQuery("article", parsed.data.id, deps.replyId),
      );
      if (!detail.creatorPost) {
        throw notFound();
      }
      const post = detail.creatorPost;
      return {
        origin: bookShareOrigin(),
        isAuthenticated: Boolean(context.session),
        article: {
          id: post.id,
          title: post.title ?? "Artikel AnzaBook",
          excerpt: post.excerpt ?? "",
          coverUrl: post.coverUrl,
          hasSpoiler: post.hasSpoiler,
          status: post.status,
          accessTier: post.accessTier,
          authorName: post.author.name,
        },
      };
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
  headers: () => ({
    "Cache-Control": "private, no-store",
  }),
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: `Artikel | ${siteConfig.name}` }] };
    }
    const { article, origin } = loaderData;
    const url = new URL(`/articles/${encodeURIComponent(article.id)}`, origin)
      .href;
    const description = article.hasSpoiler
      ? `Artikel oleh ${article.authorName} di ${siteConfig.name} (mengandung peringatan spoiler).`
      : article.excerpt ||
        `Baca artikel "${article.title}" oleh ${article.authorName} di ${siteConfig.name}.`;
    const absoluteCover =
      !article.hasSpoiler && isUsableAssetUrl(article.coverUrl)
        ? new URL(article.coverUrl!, origin).href
        : null;

    const meta: Array<Record<string, string>> = [
      { title: `${article.title} | ${siteConfig.name}` },
      { name: "description", content: description },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: siteConfig.name },
      { property: "og:title", content: article.title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      {
        name: "twitter:card",
        content: absoluteCover ? "summary_large_image" : "summary",
      },
    ];

    if (absoluteCover) {
      meta.push({ property: "og:image", content: absoluteCover });
    }
    if (article.status !== "published") {
      meta.push({ name: "robots", content: "noindex, nofollow" });
    }

    return {
      meta,
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: ArticleReaderRoutePage,
});

function ArticleReaderRoutePage() {
  const { id } = Route.useParams();
  const { replyId } = Route.useSearch();
  const { session } = Route.useRouteContext();

  return (
    <ArticleReaderView
      articleId={id}
      focusedReplyId={replyId}
      viewerUser={session?.user ?? null}
    />
  );
}
