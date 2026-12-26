import { Link } from "@tanstack/react-router";
import { BookmarkCheck, Gift } from "lucide-react";
import type { MembershipPlanDto } from "@starter/shared/validators/membership";
import { Button } from "@/components/ui/button";
import { formatRupiah } from "@/features/membership/presentation";
import { cn } from "@/lib/utils";

type NakamaPassCardProps = {
  plan: MembershipPlanDto;
  lang?: "id" | "en";
  selected?: boolean;
  recommended?: boolean;
  signedIn?: boolean;
  book?: string;
  landingMode?: boolean;
  className?: string;
};

const COPY = {
  en: {
    months: (n: number) => `${n} Months`,
    recommended: "Recommended",
    perMonth: (price: string, hasTax: boolean) =>
      `${price} / month${hasTax ? " before tax" : ""}`,
    inclTax: (price: string) => `${price} incl. tax`,
    start: "Start Pass",
    gift: "Gift a Pass",
  },
  id: {
    months: (n: number) => `${n} bulan`,
    recommended: "Rekomendasi",
    perMonth: (price: string, hasTax: boolean) =>
      `${price} per bulan${hasTax ? " sebelum pajak" : ""}`,
    inclTax: (price: string) => `${price} setelah pajak`,
    start: "Pilih paket",
    gift: "Beli sebagai hadiah",
  },
} as const;

export function NakamaPassCard({
  plan,
  lang = "id",
  selected = false,
  recommended,
  signedIn = false,
  book,
  landingMode = false,
  className,
}: NakamaPassCardProps) {
  const copy = COPY[lang];
  const isRecommended = recommended ?? plan.id === "yearly";
  const subtotal = plan.tax?.subtotalIdr ?? plan.priceIdr;
  const perMonth = Math.round(subtotal / plan.months);
  const hasTax = (plan.tax?.taxIdr ?? 0) > 0;
  const isHighlighted = selected || (landingMode && isRecommended);

  const renderAction = (isGift: boolean) => {
    const label = isGift ? copy.gift : copy.start;
    const isPrimary = !isGift && (selected || isRecommended);
    const params = new URLSearchParams({ plan: plan.id });
    if (book) params.set("book", book);
    if (isGift) params.set("gift", "true");

    const buttonClass = cn(
      "min-h-11 w-full rounded-full whitespace-normal",
      !isPrimary &&
        (isGift
          ? "border-white/15 bg-white/[0.03] text-[#E4DDD0] hover:bg-white/10 hover:text-[#F6F2E9]"
          : "border-white/20 bg-transparent text-[#F6F2E9] hover:bg-white/10 hover:text-[#F6F2E9]"),
    );

    if (landingMode) {
      return (
        <Button
          asChild
          size="default"
          variant={isPrimary ? "default" : "outline"}
          className={buttonClass}
        >
          <Link
            to="/membership"
            search={isGift ? { plan: plan.id, gift: true } : { plan: plan.id }}
          >
            {isGift && <Gift className="size-4" aria-hidden="true" />}
            <span>{label}</span>
          </Link>
        </Button>
      );
    }

    if (signedIn) {
      return (
        <Button
          asChild
          size="default"
          variant={isPrimary ? "default" : "outline"}
          className={buttonClass}
        >
          <Link
            to="/membership"
            search={
              isGift
                ? { book, plan: plan.id, gift: true }
                : { book, plan: plan.id }
            }
            hash="ringkasan"
            aria-current={selected && !isGift ? "true" : undefined}
          >
            {isGift && <Gift className="size-4" aria-hidden="true" />}
            <span>{label}</span>
          </Link>
        </Button>
      );
    }

    return (
      <Button
        asChild
        size="default"
        variant={isPrimary ? "default" : "outline"}
        className={buttonClass}
      >
        <Link to="/sign-in" search={{ redirect: `/membership?${params}` }}>
          {isGift && <Gift className="size-4" aria-hidden="true" />}
          <span>{label}</span>
        </Link>
      </Button>
    );
  };

  return (
    <article
      data-nakama-card
      className={cn(
        "relative flex flex-col rounded-2xl border bg-[#1B1815] transition-transform duration-200 hover:-translate-y-1",
        isHighlighted
          ? "border-[var(--color-accent)]/75 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.82)]"
          : "border-white/12 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.75)]",
        className,
      )}
    >
      {isRecommended && (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD6C7] bg-[#F6F2E9] px-3 py-1 font-sans text-[11px] font-semibold whitespace-nowrap text-[#13110F] shadow-sm">
            <BookmarkCheck
              className="size-3.5 text-[#B34009]"
              aria-hidden="true"
            />
            {copy.recommended}
          </span>
        </div>
      )}

      {/* Upper pricing stub */}
      <div className="px-6 pt-8 pb-6 text-center">
        <h3 className="font-serif text-xl font-semibold tracking-tight text-[#F6F2E9]">
          {copy.months(plan.months)}
        </h3>
        <p className="mt-4 font-mono text-[2rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#F6F2E9]">
          {formatRupiah(subtotal)}
        </p>
        <p className="mt-2 font-mono text-xs tabular-nums text-[#B8B0A3]">
          {copy.perMonth(formatRupiah(perMonth), hasTax)}
        </p>
        {hasTax && (
          <p className="mt-1.5 text-xs font-medium text-[#E4DDD0]">
            {copy.inclTax(formatRupiah(plan.priceIdr))}
          </p>
        )}
      </div>

      {/* Perforated reading-pass divider with side notch cutouts */}
      <div className="relative flex items-center" aria-hidden="true">
        <span
          className={cn(
            "absolute -left-2.5 size-5 rounded-full border-r bg-[var(--surface-obsidian)]",
            isHighlighted
              ? "border-[var(--color-accent)]/75"
              : "border-white/12",
          )}
        />
        <span className="mx-4 w-full border-t border-dashed border-white/16" />
        <span
          className={cn(
            "absolute -right-2.5 size-5 rounded-full border-l bg-[var(--surface-obsidian)]",
            isHighlighted
              ? "border-[var(--color-accent)]/75"
              : "border-white/12",
          )}
        />
      </div>

      {/* Lower action stub */}
      <div className="flex flex-1 flex-col justify-end gap-2.5 px-6 pt-6 pb-6">
        {renderAction(false)}
        {renderAction(true)}
      </div>
    </article>
  );
}
