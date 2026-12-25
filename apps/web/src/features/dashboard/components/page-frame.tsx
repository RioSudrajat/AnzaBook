import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AnzaLogoMark } from "@/components/brand";
import { SiteFooter } from "@/components/site-footer";
import { SmartBackButton } from "@/components/smart-back-button";
import { AppShell } from "@/features/dashboard/components/app-shell";
import type { AppTab } from "@/features/dashboard/components/app-sidebar";

type FrameUser = {
  id?: string;
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
};

type PageFrameProps = {
  user?: FrameUser | null;
  activeTab: AppTab;
  title: string;
  backLabel?: string;
  backFallback?: string;
  showBack?: boolean;
  wide?: boolean;
  hideMobileChrome?: boolean;
  children: ReactNode;
};

/**
 * Signed-in visitors stay inside the app shell (desktop sidebar/header);
 * anonymous visitors get the lightweight public header so shared links still work.
 */
export function PageFrame({
  user,
  activeTab,
  title,
  backLabel = "Kembali",
  backFallback = "/app",
  showBack = true,
  wide = true,
  hideMobileChrome = true,
  children,
}: PageFrameProps) {
  if (user) {
    return (
      <AppShell
        user={user}
        activeTab={activeTab}
        title={title}
        wide={wide}
        hideMobileChrome={hideMobileChrome}
      >
        {showBack && (
          <SmartBackButton
            fallbackTo={backFallback}
            label={backLabel}
            className="-ml-2 mb-3"
          />
        )}
        {children}
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-md px-4 sm:px-8 py-2 flex items-center justify-between">
        {showBack ? (
          <SmartBackButton fallbackTo="/" label={backLabel} />
        ) : (
          <span />
        )}
        <Link to="/" className="flex items-center gap-2">
          <AnzaLogoMark className="size-5 text-foreground shrink-0" />
          <span className="font-serif font-bold text-sm">AnzaBook</span>
        </Link>
      </header>
      <main
        id="main-content"
        className={`w-full mx-auto px-4 sm:px-8 py-8 flex-1 ${
          wide ? "max-w-6xl" : "max-w-5xl"
        }`}
      >
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
