import { create } from "zustand";
import { snoozeInstall, type BeforeInstallPromptEvent } from "@/lib/installPrompt";

interface InstallState {
  promptEvent: BeforeInstallPromptEvent | null;
  isOpen: boolean;
  setPromptEvent: (event: BeforeInstallPromptEvent | null) => void;
  setOpen: (isOpen: boolean) => void;
  /** Opens the browser's install window when it offers one, otherwise our steps. */
  install: () => Promise<void>;
}

export const useInstallStore = create<InstallState>((set, get) => ({
  promptEvent: null,
  isOpen: false,

  setPromptEvent: (promptEvent) => set({ promptEvent }),
  setOpen: (isOpen) => set({ isOpen }),

  install: async () => {
    const { promptEvent } = get();
    if (!promptEvent) {
      set({ isOpen: true });
      return;
    }
    // The browser allows each offer to be used once.
    window.__installPromptEvent = undefined;
    set({ promptEvent: null, isOpen: false });
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "dismissed") snoozeInstall();
    } catch (error) {
      console.error("Install prompt failed:", error);
    }
  },
}));
