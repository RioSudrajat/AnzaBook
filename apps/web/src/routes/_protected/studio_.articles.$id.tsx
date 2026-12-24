import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { creatorPostIdParamSchema } from "@starter/shared/validators/creator";
import { siteConfig } from "@/config/site";
import { Button } from "@/components/ui/button";
import { editableArticleQuery } from "@/features/creator/queries";
import { useEditableArticle } from "@/features/creator/hooks";
import { ArticleEditorView } from "@/features/editorial/components/article-editor-view";
import { ApiError } from "@/lib/api/client";

export const Route = createFileRoute("/_protected/studio_/articles/$id")({
  loader: async ({ context, params }) => {
    const parsed = creatorPostIdParamSchema.safeParse(params);
    if (!parsed.success) {
      throw notFound();
    }
    try {
      const article = await context.queryClient.ensureQueryData(
        editableArticleQuery(parsed.data.id),
      );
      return { title: article.title };
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.status === 403 || error.status === 400)
      ) {
        throw notFound();
      }
      throw error;
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.title
          ? `Sunting: ${loaderData.title} | ${siteConfig.name}`
          : `Sunting Artikel | ${siteConfig.name}`,
      },
    ],
  }),
  component: EditArticlePage,
});

function EditArticlePage() {
  const { id } = Route.useParams();
  const articleQuery = useEditableArticle(id);

  if (articleQuery.isError) {
    return (
      <div className="min-h-dvh bg-[var(--color-paper)] flex items-center justify-center p-6">
        <div
          role="alert"
          className="max-w-md w-full rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center space-y-4"
        >
          <h1 className="font-serif text-lg font-bold text-foreground">
            Artikel tidak dapat dimuat
          </h1>
          <p className="text-sm text-muted-foreground">
            Periksa koneksi Anda atau pastikan artikel ini masih tersedia di
            Studio.
          </p>
          <div className="flex justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void articleQuery.refetch()}
              className="min-h-11"
            >
              Coba Lagi
            </Button>
            <Button asChild className="min-h-11">
              <Link to="/studio">Kembali ke Studio</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (articleQuery.isLoading || !articleQuery.data) {
    return (
      <div className="min-h-dvh bg-[var(--color-paper)] flex items-center justify-center text-sm text-muted-foreground">
        Memuat editor artikel…
      </div>
    );
  }

  return (
    <ArticleEditorView
      key={articleQuery.data.id}
      initialArticle={articleQuery.data}
    />
  );
}
