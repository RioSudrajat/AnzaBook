import { useCallback, useSyncExternalStore } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let globalListenerAttached = false;

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function attachGlobalListener() {
  if (globalListenerAttached || typeof window === "undefined") return;
  globalListenerAttached = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notifyListeners();
  });
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  attachGlobalListener();
  listeners.add(callback);

  const standaloneMql = window.matchMedia("(display-mode: standalone)");
  standaloneMql.addEventListener("change", callback);

  return () => {
    listeners.delete(callback);
    standaloneMql.removeEventListener("change", callback);
  };
}

function getPromptSnapshot(): BeforeInstallPromptEvent | null {
  if (typeof window === "undefined") return null;
  return deferredPrompt;
}

function getInstalledSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean(nav.standalone)
  );
}

export function usePwaInstall() {
  const promptEvent = useSyncExternalStore(
    subscribe,
    getPromptSnapshot,
    () => null,
  );
  const isInstalled = useSyncExternalStore(
    subscribe,
    getInstalledSnapshot,
    () => false,
  );

  const install = useCallback(async (): Promise<
    "accepted" | "dismissed" | "manual"
  > => {
    const activeEvent = promptEvent ?? deferredPrompt;
    if (!activeEvent) {
      return "manual";
    }
    try {
      await activeEvent.prompt();
      const choice = await activeEvent.userChoice;
      deferredPrompt = null;
      notifyListeners();
      return choice.outcome;
    } catch {
      return "manual";
    }
  }, [promptEvent]);

  return {
    canPrompt: Boolean(promptEvent),
    isInstalled,
    install,
  };
}
