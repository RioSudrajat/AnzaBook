import type { ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import { siteConfig } from "@/config/site";
import { AppPresenceTracker } from "@/components/app-presence-tracker";
import { GlobalPostReadingHost } from "@/components/global-post-reading-host";
import { Providers } from "@/components/providers";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { getSessionFn, type Session } from "@/lib/session";
import globalsCss from "@/styles/globals.css?url";

export type RouterContext = {
  queryClient: QueryClient;
  session: Session | null;
};

export const Route = createRootRouteWithContext<RouterContext>()({
  // One session read per navigation (the API, via the auth middleware), shared
  // with every route as context. Layouts decide what to do with it; the API
  // still authenticates every request on its own.
  beforeLoad: ({ context }) => {
    if (typeof window !== "undefined") {
      const state = context.queryClient.getQueryState<Session | null>([
        "auth",
        "session",
      ]);
      if (
        state?.status === "success" &&
        state.data !== undefined &&
        !state.isInvalidated
      ) {
        if (Date.now() - state.dataUpdatedAt > 60_000) {
          void context.queryClient.prefetchQuery({
            queryKey: ["auth", "session"],
            queryFn: () => getSessionFn(),
            staleTime: 60_000,
          });
        }
        return { session: state.data };
      }
    }
    return context.queryClient
      .ensureQueryData({
        queryKey: ["auth", "session"],
        queryFn: () => getSessionFn(),
        staleTime: 60_000,
      })
      .then((session) => ({ session }));
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { title: `${siteConfig.name} — Penerbitan Digital & Literasi Sosial` },
      { name: "description", content: siteConfig.description },
      { name: "theme-color", content: "#F6F2E9" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400;1,700&family=Literata:ital,opsz,wght@0,7..72,400..600;1,7..72,400&family=Plus+Jakarta+Sans:wght@400;500;600&family=Red+Hat+Mono:wght@400;500&display=swap",
      },
      { rel: "stylesheet", href: globalsCss },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/pwa-192.png" },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
  notFoundComponent: NotFound,
  errorComponent: ErrorPage,
});

function RootComponent() {
  const { session } = Route.useRouteContext();
  return (
    <>
      <Outlet />
      <AppPresenceTracker userId={session?.user?.id ?? null} />
      <GlobalPostReadingHost />
    </>
  );
}

const THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("anzabook-theme")==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning className="min-h-screen overflow-x-clip">
        <Providers>
          <a
            href="#main-content"
            className="sr-only z-50 rounded-md bg-foreground p-3 text-background focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
          >
            Lewati ke konten utama
          </a>
          {children}
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <div className="min-h-screen flex flex-col justify-between">
      <main id="main-content" className="mx-auto max-w-lg px-6 py-24 flex-1">
        <p className="mb-3 font-mono text-sm text-primary">404</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Halaman Tidak Ditemukan
        </h1>
        <p className="my-4 text-muted-foreground">
          Naskah atau tautan yang Anda tuju tidak tersedia di katalog ini.
        </p>
        <Button asChild>
          <Link to="/">Kembali ke Beranda</Link>
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}

function ErrorPage() {
  const router = useRouter();
  return (
    <div className="min-h-screen flex flex-col justify-between">
      <main id="main-content" className="mx-auto max-w-lg px-6 py-24 flex-1">
        <h1 className="text-2xl font-semibold">
          Terjadi Kendala Memuat Halaman
        </h1>
        <p className="my-4 leading-7 text-muted-foreground">
          Silakan muat ulang halaman ini.
        </p>
        <Button onClick={() => router.invalidate()}>Muat Ulang</Button>
      </main>
      <SiteFooter />
    </div>
  );
}
