import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LANDING_FAQS } from "@/features/landing/data/landing-content";

export function LandingFaqAndCta() {
  return (
    <>
      <section
        id="faq"
        className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper)] py-16 sm:py-20 lg:py-24"
      >
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2
            className="font-serif font-semibold tracking-[-0.02em] leading-[1.15] text-foreground text-center"
            style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)" }}
          >
            Pertanyaan yang sering diajukan
          </h2>

          <div className="mt-10 divide-y divide-[var(--color-rule)] border-y border-[var(--color-rule)]">
            {LANDING_FAQS.map((item) => (
              <details
                key={item.id}
                className="editorial-disclosure group py-5"
              >
                <summary className="min-h-11 font-serif text-base font-semibold leading-snug text-foreground sm:text-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)] rounded-xs">
                  {item.question}
                </summary>
                <p className="mt-3 pl-5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section
        data-theme="night"
        className="bg-[var(--surface-obsidian)] py-16 text-[var(--surface-obsidian-ink)] sm:py-20"
      >
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2
            className="font-serif font-semibold tracking-[-0.025em] leading-[1.1] text-balance text-[var(--surface-obsidian-ink)]"
            style={{ fontSize: "clamp(1.9rem, 3.6vw, 3.1rem)" }}
          >
            Mulai membaca atau terbitkan karya pertamamu.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--surface-obsidian-muted)] sm:text-base">
            Buka AnzaBook langsung dari browser atau pasang ke layar utama
            ponsel Anda.
          </p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link to="/app">
                <BookOpen className="size-4" aria-hidden="true" />
                <span>Buka Aplikasi</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full border-[var(--surface-obsidian-rule)] bg-transparent text-[var(--surface-obsidian-ink)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)] sm:w-auto"
            >
              <Link to="/sign-up">
                <span>Daftar Akun Gratis</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
