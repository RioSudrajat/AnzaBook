import { Skeleton } from "./skeleton";

export function BookCardSkeleton({
  variant = "catalog",
}: {
  variant?: "catalog" | "reading" | "shelf";
}) {
  return (
    <div className="space-y-2.5">
      <Skeleton className="aspect-[2/3] w-full rounded-lg border border-border/50" />
      <div className="space-y-1.5">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3 w-1/2" />
        {variant === "reading" ? (
          <Skeleton className="h-2 w-full rounded-full" />
        ) : (
          <Skeleton className="h-3 w-1/3" />
        )}
      </div>
    </div>
  );
}

export function BookGridSkeleton({
  count = 8,
  label = "Memuat katalog buku…",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">{label}</span>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
        {Array.from({ length: count }).map((_, index) => (
          <BookCardSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}

function FeedCardSkeleton() {
  return (
    <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full shrink-0" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-2.5 w-24" />
        </div>
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="flex items-center gap-5 pt-1">
        <Skeleton className="h-3.5 w-10" />
        <Skeleton className="h-3.5 w-10" />
        <Skeleton className="h-3.5 w-10" />
      </div>
    </div>
  );
}

export function DiscoveryRailSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-11 w-full rounded-full" />

      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        <div className="grid grid-cols-4 gap-2.5">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="flex flex-col items-center gap-1.5">
              <Skeleton className="size-12 rounded-xl" />
              <Skeleton className="h-2.5 w-11" />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-1">
          <Skeleton className="h-9 rounded-lg" />
          <Skeleton className="h-9 rounded-lg opacity-50" />
        </div>
        <div className="divide-y divide-[var(--color-rule)]">
          {[0, 1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0"
            >
              <Skeleton className="h-3.5 w-4 shrink-0" />
              <Skeleton className="h-12 w-9 rounded shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-2.5 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ExploreSkeleton({
  variant = "discovery",
  label = "Memuat halaman jelajah AnzaBook…",
}: {
  variant?: "discovery" | "search";
  label?: string;
}) {
  if (variant === "search") {
    return (
      <div role="status" aria-live="polite" className="space-y-6">
        <span className="sr-only">{label}</span>

        {/* Unified People, Authors, Publishers & Communities List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-52" />
            <Skeleton className="h-3.5 w-24" />
          </div>
          <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Skeleton className="size-10 rounded-full shrink-0" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-36 max-w-full" />
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                </div>
                <Skeleton className="h-9 w-16 rounded-xl shrink-0" />
              </div>
            ))}
          </div>
        </div>

        {/* Books & Manuscripts */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3.5 w-20" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((item) => (
              <BookCardSkeleton key={item} />
            ))}
          </div>
        </div>

        {/* Notes & Posts */}
        <div className="space-y-3">
          <Skeleton className="h-3.5 w-40" />
          <div className="space-y-3">
            <FeedCardSkeleton />
            <FeedCardSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className="space-y-10">
      <span className="sr-only">{label}</span>

      {/* Band 1: Sorotan Literasi Hero Card */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-3.5 w-28" />
        </div>
        <div className="relative flex min-h-[268px] sm:min-h-[304px] w-full flex-col justify-end overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
          <div className="pointer-events-none absolute inset-x-0 top-5 sm:top-6 flex justify-center">
            <Skeleton className="w-[152px] sm:w-[176px] aspect-[2/3] rounded-lg" />
          </div>
          <div className="relative z-10 p-5 sm:p-6 pt-32 sm:pt-36 space-y-2 bg-gradient-to-t from-[var(--color-paper-2)] via-[var(--color-paper-2)]/90 to-transparent">
            <Skeleton className="h-6 sm:h-7 w-3/4" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
      </section>

      {/* Band 2: Sedang Tren */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-3.5 w-20" />
        </div>
        <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
          {[0, 1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="flex min-h-14 items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-2.5 w-36" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-2.5 w-20" />
              </div>
              <Skeleton className="size-4 rounded shrink-0" />
            </div>
          ))}
        </div>
      </section>

      {/* Band 3: Rak Kategori Buku */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div
              key={item}
              className="overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]"
            >
              <div className="flex h-[132px] items-end justify-center gap-1.5 bg-[var(--color-paper)] px-4 pt-5">
                <Skeleton className="h-20 w-12 rounded-t-md" />
                <Skeleton className="h-24 w-14 rounded-t-md" />
                <Skeleton className="h-20 w-12 rounded-t-md" />
              </div>
              <div className="flex flex-col items-center gap-1.5 border-t border-[var(--color-rule)] bg-[var(--color-paper-3)]/55 px-3 py-3">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-2.5 w-12" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Band 4: Ruang Esai & Komunitas Compact Card */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-4">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3.5 w-3/5" />
          </div>
          <Skeleton className="h-10 w-28 rounded-xl shrink-0" />
        </div>
      </section>
    </div>
  );
}

export function DashboardHomeSkeleton() {
  return (
    <div role="status" aria-live="polite" className="min-w-0 space-y-8">
      <span className="sr-only">Memuat beranda AnzaBook…</span>

      {/* Mobile Frameless Following Strip */}
      <div className="lg:hidden -mx-4 sm:-mx-8 px-4 sm:px-8 flex items-start gap-3.5 overflow-hidden py-1">
        {[0, 1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 py-0.5"
          >
            <Skeleton className="size-14 rounded-2xl" />
            <Skeleton className="h-2.5 w-12" />
          </div>
        ))}
      </div>

      {/* 1. Peta Sudut Baca Banner */}
      <section className="relative h-[175px] sm:h-[300px] w-full overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
        <Skeleton className="size-full rounded-none opacity-45" />
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 sm:inset-x-4 sm:top-4 flex items-start justify-between gap-2">
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)]/90 px-3 py-2 space-y-1.5">
            <Skeleton className="h-4 w-32 sm:w-40" />
            <Skeleton className="h-3 w-40 sm:w-52" />
          </div>
          <Skeleton className="h-8 sm:h-10 w-24 sm:w-28 rounded-xl" />
        </div>
      </section>

      {/* 2. Opening Feed Post */}
      <FeedCardSkeleton />

      {/* 3. Lanjutkan Membaca */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="flex gap-4 overflow-hidden pb-3 pt-1">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="w-[195px] sm:w-[215px] shrink-0">
              <BookCardSkeleton variant="reading" />
            </div>
          ))}
        </div>
      </section>

      {/* 4. Katalog Buku */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="flex gap-4 overflow-hidden pb-3 pt-1">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="w-[195px] sm:w-[215px] shrink-0">
              <BookCardSkeleton />
            </div>
          ))}
        </div>
      </section>

      {/* 5. Mobile Rekomendasi untukmu Card */}
      <div className="lg:hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-1">
          <Skeleton className="h-9 rounded-lg" />
          <Skeleton className="h-9 rounded-lg opacity-50" />
        </div>
        <div className="divide-y divide-[var(--color-rule)]">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0"
            >
              <Skeleton className="h-3.5 w-4 shrink-0" />
              <Skeleton className="h-12 w-9 rounded shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-2.5 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LibrarySkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-10 pb-16">
      <span className="sr-only">Memuat rak buku…</span>
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-border">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-36" />
        <div className="divide-y divide-border rounded-lg border border-border">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex items-center justify-between gap-4 px-4 py-3.5"
            >
              <div className="flex items-center gap-3 flex-1">
                <Skeleton className="h-12 w-9 rounded shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-48 max-w-full" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
              <Skeleton className="h-9 w-24 rounded-md shrink-0" />
            </div>
          ))}
        </div>
      </div>
      <BookGridSkeleton count={4} label="Memuat koleksi rak buku…" />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6 pb-16">
      <span className="sr-only">Memuat profil AnzaBook…</span>
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <Skeleton className="h-36 sm:h-44 w-full rounded-none" />
        <div className="px-5 pb-6 space-y-4">
          <div className="flex items-end justify-between -mt-10 gap-4">
            <Skeleton className="size-20 rounded-full border-4 border-card shrink-0" />
            <Skeleton className="h-9 w-32 rounded-lg" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-3/4 max-w-md" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-16 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
      <ListRowsSkeleton rows={3} label="Memuat aktivitas profil…" />
    </div>
  );
}

export function EventsGridSkeleton({
  count = 4,
  label = "Memuat agenda komunitas…",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="py-4">
      <span className="sr-only">{label}</span>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={index}
            className="rounded-2xl border border-border bg-card p-4 space-y-4"
          >
            <Skeleton className="h-40 w-full rounded-xl" />
            <div className="space-y-2">
              <div className="flex gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <div className="flex items-center justify-between pt-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-9 w-28 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReaderSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-background px-4 sm:px-8 py-6"
    >
      <span className="sr-only">Memuat naskah buku…</span>
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <Skeleton className="h-9 w-28 rounded-md" />
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-9 w-24 rounded-md" />
        </div>
        <div className="space-y-5 pt-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <div className="space-y-3 pt-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function StudioSkeleton({
  label = "Memuat studio penerbit…",
  rows = 3,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3"
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 rounded-xl border border-[var(--color-rule)]/60 bg-[var(--color-paper)] p-4"
        >
          <div className="space-y-2 flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-9 w-24 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function ListRowsSkeleton({
  rows = 4,
  label = "Memuat daftar…",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-3.5"
        >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Skeleton className="size-10 rounded-full shrink-0" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton className="h-8 w-20 rounded-md shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-6xl px-4 sm:px-8 py-6 space-y-6"
    >
      <span className="sr-only">Memuat halaman AnzaBook…</span>
      <div className="flex items-center justify-between border-b border-border pb-4">
        <Skeleton className="h-7 w-32" />
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="size-9 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_312px] xl:grid-cols-[minmax(0,1fr)_336px] gap-6 xl:gap-8 items-start pb-20">
        <DashboardHomeSkeleton />
        <div className="hidden lg:block">
          <DiscoveryRailSkeleton />
        </div>
      </div>
    </div>
  );
}

export function RouteTransitionBar() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman"
      className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-border/30 pointer-events-none"
    >
      <div className="h-full w-1/3 bg-[var(--color-accent)] animate-pulse motion-reduce:animate-none motion-reduce:w-full" />
    </div>
  );
}

export function BookDetailSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-6xl px-4 sm:px-6 py-6 space-y-8"
    >
      <span className="sr-only">Memuat detail buku…</span>
      <div className="flex items-center justify-between border-b border-border pb-3">
        <Skeleton className="h-10 w-24 rounded-md" />
        <Skeleton className="h-10 w-32 rounded-md" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-8">
        <Skeleton className="aspect-[2/3] w-48 sm:w-60 mx-auto md:mx-0 rounded-xl" />
        <div className="space-y-4">
          <div className="flex gap-2">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-5 w-44" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="h-11 w-40 rounded-lg" />
            <Skeleton className="h-11 w-32 rounded-lg" />
          </div>
          <div className="space-y-2.5 pt-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    </div>
  );
}
