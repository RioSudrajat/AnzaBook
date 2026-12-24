import { createFileRoute } from "@tanstack/react-router";
import { siteConfig } from "@/config/site";
import { ArticleEditorView } from "@/features/editorial/components/article-editor-view";

export const Route = createFileRoute("/_protected/studio_/articles/new")({
  head: () => ({
    meta: [{ title: `Tulis Artikel Baru | ${siteConfig.name}` }],
  }),
  component: NewArticleEditorPage,
});

function NewArticleEditorPage() {
  return <ArticleEditorView />;
}
