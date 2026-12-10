"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { getInstallMode, type InstallMode } from "@/lib/installPrompt";
import { useInstallStore } from "@/store/installStore";

/** null on the server and until hydration, because it depends on the browser. */
export function useInstallMode(): InstallMode {
  const hydrated = useHydrated();
  const hasPromptEvent = useInstallStore((state) => state.promptEvent !== null);
  return hydrated ? getInstallMode(hasPromptEvent) : null;
}
