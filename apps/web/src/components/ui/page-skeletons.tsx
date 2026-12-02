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

export function ExploreSkeleton({
  label = "Memuat halaman jelajah AnzaBook…",
}: {
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="space-y-8">
      <span className="sr-only">{label}</span>

      <div className="space-y-3">
        <Skeleton className="h-3.5 w-32" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3.5"
            >
              <Skeleton className="size-10 rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Skeleton className="h-3.5 w-40" />
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="rounded-xl border border-border/60 bg-card p-4 space-y-3"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-3.5 w-36" />
                  <Skeleton className="h-2.5 w-24" />
                </div>
              </div>
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Skeleton className="h-3.5 w-36" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((item) => (
            <BookCardSkeleton key={item} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DashboardHomeSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-12 pb-16">
      <span className="sr-only">Memuat beranda AnzaBook…</span>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-5 w-24" />
        </div>
        <Skeleton className="h-[210px] sm:h-[300px] w-full rounded-none" />
      </section>

      <section className="space-y-3">
        <Skeleton className="h-6 w-44" />
        <div className="flex flex-col items-start gap-5 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
          <Skeleton className="aspect-[2/3] w-24 shrink-0 rounded-lg sm:w-28" />
          <div className="w-full flex-1 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-11 w-44 rounded-md" />
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-5 w-24" />
        </div>
        <div className="flex gap-4 sm:gap-5 overflow-hidden">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="w-[205px] sm:w-[225px] shrink-0">
              <BookCardSkeleton variant="reading" />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-5 w-28" />
        </div>
        <div className="flex gap-4 sm:gap-5 overflow-hidden">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="w-[205px] sm:w-[225px] shrink-0">
              <BookCardSkeleton />
            </div>
          ))}
        </div>
      </section>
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
      className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-8"
    >
      <span className="sr-only">Memuat halaman AnzaBook…</span>
      <div className="flex items-center justify-between border-b border-border pb-4">
        <Skeleton className="h-7 w-40" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-24 rounded-md" />
          <Skeleton className="size-9 rounded-full" />
        </div>
      </div>
      <DashboardHomeSkeleton />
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
