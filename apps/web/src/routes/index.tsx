import { createFileRoute } from "@tanstack/react-router";
import type { BookSummaryDto } from "@starter/shared/types";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { booksListQuery } from "@/features/books/queries";
import { EcosystemAnatomyStage } from "@/features/landing/components/ecosystem-anatomy-stage";
import { EcosystemPreviewSection } from "@/features/landing/components/ecosystem-preview-section";
import { LandingCatalogSection } from "@/features/landing/components/landing-catalog-section";
import { LandingFaqAndCta } from "@/features/landing/components/landing-faq-and-cta";
import { LandingHero } from "@/features/landing/components/landing-hero";
import { RoleAndSpotsSection } from "@/features/landing/components/role-and-spots-section";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    return context.queryClient.ensureQueryData(booksListQuery({ limit: 30 }));
  },
  component: LandingPage,
});

function LandingPage() {
  const { session } = Route.useRouteContext();
  const data = Route.useLoaderData();
  const books: BookSummaryDto[] = data?.data || [];
  const bulletin: BookSummaryDto | null = data?.bulletin || books[0] || null;

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] selection:bg-[var(--color-accent)] selection:text-[var(--color-accent-ink)]">
      <SiteHeader session={session} />

      <main id="main-content">
        <LandingHero books={books} />
        <EcosystemPreviewSection featuredBook={bulletin ?? books[0]} />
        <EcosystemAnatomyStage />
        <LandingCatalogSection books={books} bulletin={bulletin} />
        <RoleAndSpotsSection />
        <LandingFaqAndCta />
      </main>

      <SiteFooter variant="obsidian" />
    </div>
  );
}
