import { useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, QrCode } from "lucide-react";
import { z } from "zod";
import { bookSlugSchema } from "@starter/shared/validators/books";
import {
  membershipPlanId,
  membershipUsernameSchema,
  type MembershipPlanDto,
} from "@starter/shared/validators/membership";
import { AnzaLogoMark, Brand } from "@/components/brand";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NakamaPassCard } from "@/features/membership/components/nakama-pass-card";
import {
  useCheckMembershipRecipient,
  useMembershipPlans,
  useMembershipSummary,
  useStartMembershipCheckout,
} from "@/features/membership/hooks";
import { membershipPlansQuery } from "@/features/membership/queries";
import {
  isMidtransCheckoutUrl,
  MembershipPriceBreakdown,
} from "@/features/membership/presentation";
import { ApiError } from "@/lib/api/client";

const searchSchema = z.object({
  book: bookSlugSchema.shape.slug.optional().catch(undefined),
  plan: membershipPlanId.optional().catch(undefined),
  gift: z.literal(true).optional().catch(undefined),
});

export const Route = createFileRoute("/membership")({
  validateSearch: searchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(membershipPlansQuery()),
  head: () => ({ meta: [{ title: "Keanggotaan Nakama | AnzaBook" }] }),
  component: MembershipPage,
});

function MembershipPage() {
  const { session } = Route.useRouteContext();
  const { book, plan, gift } = Route.useSearch();
  const { data: plans } = useMembershipPlans();
  const membership = useMembershipSummary(!!session);
  const selected = plans.find((item) => item.id === plan);
  const back =
    book && session ? (
      <Link to="/read/$slug" params={{ slug: book }} search={{}}>
        Kembali ke e-reader
      </Link>
    ) : session ? (
      <Link to="/app" search={{ tab: "home" }}>
        Kembali ke Home
      </Link>
    ) : (
      <Link to="/">Kembali ke katalog</Link>
    );

  return (
    <div
      data-theme="night"
      className="min-h-svh bg-[var(--surface-obsidian)] text-[var(--surface-obsidian-ink)] flex flex-col overflow-x-clip"
    >
      <header className="relative z-20 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8 w-full">
        <Brand />
        <Button
          asChild
          variant="ghost"
          className="min-h-11 text-[var(--surface-obsidian-ink)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)]"
        >
          {back}
        </Button>
      </header>

      <main
        id="main-content"
        className="relative flex-1 flex flex-col justify-center w-full"
      >
        {/* Matching oversized tilted hardcover relief on left edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-48 hidden h-[440px] w-[300px] -rotate-12 items-center justify-center rounded-r-3xl border border-white/10 bg-[#1B1815] shadow-[0_32px_70px_-24px_rgba(0,0,0,0.85)] lg:flex"
        >
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-8 bg-linear-to-r from-black/70 via-white/10 to-transparent"
          />
          <AnzaLogoMark className="size-24 text-[#F6F2E9]/30" />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-8 md:pt-12 w-full">
          <header className="max-w-2xl space-y-3 lg:ml-16">
            <h1 className="font-serif text-4xl font-semibold tracking-tight md:text-5xl text-[var(--surface-obsidian-ink)]">
              Jadi Nakama
            </h1>
            <p className="text-base leading-7 text-[var(--surface-obsidian-muted)] md:text-lg">
              Baca naskah Premium selama masa keanggotaanmu. Pilih durasi untuk
              akunmu atau berikan keanggotaan kepada teman.
            </p>
            {membership.data?.status === "expired" && (
              <p className="rounded-lg border border-[var(--color-accent)]/40 bg-[#1B1815] px-4 py-3 text-sm text-[var(--surface-obsidian-ink)]">
                Masa aktif Nakama kamu berakhir. Pilih paket untuk membuka
                kembali buku Premium.
              </p>
            )}
          </header>

          <section
            aria-label="Paket Nakama"
            className="mt-11 grid gap-6 sm:grid-cols-3 lg:ml-16"
          >
            {plans.map((item) => (
              <NakamaPassCard
                key={item.id}
                plan={item}
                lang="id"
                signedIn={!!session}
                book={book}
                selected={item.id === plan}
              />
            ))}
          </section>

          <p className="mt-7 text-sm text-[var(--surface-obsidian-muted)] lg:ml-16">
            Pembayaran satu kali dengan QRIS. Perpanjangan dilakukan secara
            manual.
          </p>

          {selected && session && (
            <div className="lg:ml-16">
              <CheckoutReview
                key={`${selected.id}:${!!gift}:${book ?? ""}`}
                plan={selected}
                gift={!!gift}
                book={book}
                available={membership.data?.checkoutAvailable === true}
                statusPending={membership.isPending}
                statusError={membership.isError}
                retryStatus={() => void membership.refetch()}
              />
            </div>
          )}
        </div>
      </main>
      <SiteFooter variant="obsidian" />
    </div>
  );
}

function CheckoutReview({
  plan,
  gift,
  book,
  available,
  statusPending,
  statusError,
  retryStatus,
}: {
  plan: MembershipPlanDto;
  gift: boolean;
  book?: string;
  available: boolean;
  statusPending: boolean;
  statusError: boolean;
  retryStatus: () => void;
}) {
  const [username, setUsername] = useState("");
  const [recipientError, setRecipientError] = useState<string>();
  const [paymentError, setPaymentError] = useState<string>();
  const navigate = useNavigate();
  const recipient = useCheckMembershipRecipient();
  const checkout = useStartMembershipCheckout();
  const request = useRef<{ username?: string; id: string } | null>(null);

  const confirmed =
    recipient.data?.username === username.trim().toLowerCase()
      ? recipient.data
      : null;

  function checkRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = membershipUsernameSchema.safeParse({ username });
    setRecipientError(
      result.success ? undefined : result.error.issues[0]?.message,
    );
    if (result.success) recipient.mutate(result.data.username);
  }

  async function pay() {
    if (!available || checkout.isPending || (gift && !confirmed)) return;
    const recipientUsername = confirmed?.username;
    if (!request.current || request.current.username !== recipientUsername) {
      request.current = {
        username: recipientUsername,
        id: crypto.randomUUID(),
      };
    }
    setPaymentError(undefined);
    const rawAffiliateRef =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("ref") ||
          sessionStorage.getItem("anzabook_affiliate_ref")
        : null;
    const normalizedAffiliateCode = rawAffiliateRef?.trim().toUpperCase();
    const affiliateCode =
      normalizedAffiliateCode &&
      !normalizedAffiliateCode.startsWith("CAL_") &&
      /^[A-Z0-9_-]{3,48}$/.test(normalizedAffiliateCode)
        ? normalizedAffiliateCode
        : undefined;
    try {
      const order = await checkout.mutateAsync({
        planId: plan.id,
        requestId: request.current.id,
        recipientUsername,
        bookSlug: gift ? undefined : book,
        affiliateCode,
      });
      if (
        order.status === "pending" &&
        isMidtransCheckoutUrl(order.checkoutUrl)
      ) {
        window.location.assign(order.checkoutUrl);
      } else {
        await navigate({
          to: "/membership/checkout/$orderId",
          params: { orderId: order.id },
        });
      }
    } catch (error) {
      setPaymentError(
        error instanceof ApiError
          ? error.message
          : "Pembayaran belum bisa dibuka. Coba lagi.",
      );
    }
  }

  return (
    <section
      id="ringkasan"
      aria-labelledby="ringkasan-title"
      className="mt-12 max-w-lg space-y-5 rounded-2xl border border-white/12 bg-[#1B1815] p-6 sm:p-7"
    >
      <div>
        <h2
          id="ringkasan-title"
          className="font-serif text-2xl font-semibold text-[#F6F2E9]"
        >
          Ringkasan pembayaran
        </h2>
        <p className="mt-1 text-sm text-[var(--surface-obsidian-muted)]">
          Nakama {plan.months} bulan &middot; {gift ? "Hadiah" : "Untuk akunmu"}
        </p>
      </div>

      {gift && (
        <form onSubmit={checkRecipient} className="space-y-2">
          <Label htmlFor="recipient-username" className="text-[#F6F2E9]">
            Username penerima
          </Label>
          <p
            id="recipient-hint"
            className="text-sm text-[var(--surface-obsidian-muted)]"
          >
            Masukkan username AnzaBook yang diberikan penerima.
          </p>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              id="recipient-username"
              className="h-11 border-white/20 bg-[#13110F] text-[#F6F2E9]"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setRecipientError(undefined);
                recipient.reset();
              }}
              aria-describedby="recipient-hint"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={24}
              required
            />
            <Button
              type="submit"
              variant="outline"
              className="min-h-11 border-white/20 bg-transparent text-[#F6F2E9] hover:bg-white/10 hover:text-[#F6F2E9]"
              disabled={recipient.isPending || checkout.isPending}
            >
              {recipient.isPending ? "Mengecek…" : "Cek penerima"}
            </Button>
          </div>
          {(recipientError || recipient.error) && (
            <p role="alert" className="text-sm text-rose-400">
              {recipientError ??
                (recipient.error instanceof ApiError
                  ? recipient.error.message
                  : "Penerima belum dapat dicek. Coba lagi.")}
            </p>
          )}
          {confirmed && (
            <p role="status" className="text-sm text-[#F6F2E9]">
              Hadiah dikirim ke{" "}
              <strong>
                {confirmed.displayName} (@{confirmed.username})
              </strong>
              .
            </p>
          )}
        </form>
      )}

      <MembershipPriceBreakdown total={plan.priceIdr} tax={plan.tax} />
      {!available && (
        <div className="text-sm text-[var(--surface-obsidian-muted)]">
          <p role="status">
            {statusPending
              ? "Memeriksa ketersediaan pembayaran…"
              : statusError
                ? "Status pembayaran belum dapat dimuat."
                : "Pembayaran QRIS belum tersedia saat ini."}
          </p>
          {statusError && (
            <Button type="button" variant="link" onClick={retryStatus}>
              Muat ulang
            </Button>
          )}
        </div>
      )}
      {paymentError && (
        <p role="alert" className="text-sm text-rose-400">
          {paymentError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          type="button"
          className="min-h-11 rounded-full"
          disabled={!available || checkout.isPending || (gift && !confirmed)}
          onClick={() => void pay()}
        >
          <QrCode aria-hidden="true" />
          {checkout.isPending ? "Membuka QRIS…" : "Bayar dengan QRIS"}
          <ArrowRight aria-hidden="true" />
        </Button>
        {book && (
          <Button
            variant="ghost"
            asChild
            className="min-h-11 text-[#E4DDD0] hover:bg-white/10 hover:text-[#F6F2E9]"
          >
            <Link to="/read/$slug" params={{ slug: book }} search={{}}>
              <ArrowLeft aria-hidden="true" /> Lanjut baca
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
