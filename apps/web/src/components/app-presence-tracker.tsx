import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { apiFetch } from "@/lib/api/client";
import { resolveAppPresenceRouteGroup } from "@/lib/app-presence-route";

const PRESENCE_STORAGE_KEY = "anzabook:presence:v1";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function getTodayWib(): string {
  return new Date(Date.now() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

function readStoredPresenceKey(): string | null {
  try {
    return window.localStorage.getItem(PRESENCE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredPresenceKey(value: string): void {
  try {
    window.localStorage.setItem(PRESENCE_STORAGE_KEY, value);
  } catch {
    // Ignore storage quota or private-mode restrictions; server deduplicates daily.
  }
}

export function AppPresenceTracker({ userId }: { userId: string | null }) {
  const { pathname, searchStr } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      searchStr: state.location.searchStr,
    }),
  });
  const inFlightKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const routeGroup = resolveAppPresenceRouteGroup(pathname, searchStr);
    if (!routeGroup) return;

    const identityKey = `${getTodayWib()}:${userId ?? "guest"}`;

    const sendPresence = () => {
      if (document.visibilityState !== "visible") return;
      if (readStoredPresenceKey() === identityKey) return;
      if (inFlightKeyRef.current === identityKey) return;

      inFlightKeyRef.current = identityKey;
      void apiFetch<void>("/api/telemetry/presence", {
        method: "POST",
        body: { routeGroup },
        keepalive: true,
      })
        .then(() => {
          writeStoredPresenceKey(identityKey);
        })
        .catch(() => {
          if (inFlightKeyRef.current === identityKey) {
            inFlightKeyRef.current = null;
          }
        });
    };

    if (document.visibilityState === "visible") {
      sendPresence();
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        sendPresence();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [pathname, searchStr, userId]);

  return null;
}
