import { createFileRoute } from "@tanstack/react-router";
import type { BookSummaryDto } from "@starter/shared/types";
import type { MembershipPlanDto } from "@starter/shared/validators/membership";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { booksListQuery } from "@/features/books/queries";
import { BookStoryJourney } from "@/features/landing/components/book-story-journey";
import { LandingCatalogSection } from "@/features/landing/components/landing-catalog-section";
import { LandingFaqAndCta } from "@/features/landing/components/landing-faq-and-cta";
import { LandingHero } from "@/features/landing/components/landing-hero";
import { NakamaPassBand } from "@/features/landing/components/nakama-pass-band";
import {
  ReadingSpotsSection,
  RoleJourneySection,
} from "@/features/landing/components/role-and-spots-section";
import { membershipPlansQuery } from "@/features/membership/queries";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    const [booksData, plans] = await Promise.all([
      context.queryClient.ensureQueryData(booksListQuery({ limit: 30 })),
      context.queryClient
        .ensureQueryData(membershipPlansQuery())
        .catch(() => [] as MembershipPlanDto[]),
    ]);
    return { booksData, plans };
  },
  component: LandingPage,
});

function LandingPage() {
  const { session } = Route.useRouteContext();
  const { booksData, plans } = Route.useLoaderData();
  const books: BookSummaryDto[] = booksData?.data || [];
  const bulletin: BookSummaryDto | null =
    booksData?.bulletin || books[0] || null;

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] selection:bg-[var(--color-accent)] selection:text-[var(--color-accent-ink)]">
      <SiteHeader session={session} lang="en" />

      <main id="main-content">
        <LandingHero books={books} />
        <BookStoryJourney featuredBook={bulletin ?? books[0]} />
        <LandingCatalogSection books={books} bulletin={bulletin} />
        <RoleJourneySection />
        <NakamaPassBand plans={plans} />
        <ReadingSpotsSection />
        <LandingFaqAndCta />
      </main>

      <SiteFooter variant="obsidian" lang="en" />
    </div>
  );
}
