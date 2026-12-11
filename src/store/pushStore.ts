import { create } from "zustand";
import { enablePush, getPushStatus, syncPush, turnOffPush, type PushStatus } from "@/lib/pushClient";
import { useAuthStore } from "@/store/authStore";

/** What the person just did, which decides how we word the question. */
export type PushMoment = "order" | "message" | "shop" | "app";

interface PushState {
  /** null until checked. */
  status: PushStatus | null;
  busy: boolean;
  moment: PushMoment | null;
  refresh: () => Promise<void>;
  /** Re-saves this device, then refreshes the status. */
  sync: () => Promise<void>;
  enable: () => Promise<Awaited<ReturnType<typeof enablePush>>>;
  disable: () => Promise<void>;
  /** Offers push if it's off here and they haven't said "Not now" recently. */
  suggest: (moment: PushMoment) => Promise<void>;
  dismiss: () => void;
}

const SNOOZE_KEY = "pakalale-push-snoozed-until";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

function isSnoozed() {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY)) > Date.now();
  } catch {
    // Without storage "Not now" can't be remembered, so don't keep asking.
    return true;
  }
}

function snooze() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
  } catch {
    /* storage disabled */
  }
}

const currentUserId = () => useAuthStore.getState().user?.id;

export const usePushStore = create<PushState>((set, get) => ({
  status: null,
  busy: false,
  moment: null,

  refresh: async () => {
    const userId = currentUserId();
    set({ status: userId ? await getPushStatus(userId) : null });
  },

  sync: async () => {
    // A question meant for the last person signed in here.
    set({ moment: null });
    const userId = currentUserId();
    if (userId) await syncPush(userId);
    await get().refresh();
  },

  enable: async () => {
    const userId = currentUserId();
    if (!userId) return "failed";
    set({ busy: true });
    const result = await enablePush(userId);
    // Closing the browser's question counts as "Not now".
    if (result !== "enabled") snooze();
    await get().refresh();
    set({ busy: false, moment: null });
    return result;
  },

  disable: async () => {
    const userId = currentUserId();
    if (!userId) return;
    set({ busy: true });
    await turnOffPush(userId);
    // They just chose "off", so don't suggest it again straight away.
    snooze();
    await get().refresh();
    set({ busy: false });
  },

  suggest: async (moment) => {
    if (isSnoozed()) return;
    await get().refresh();
    if (get().status === "off" && !get().busy) set({ moment });
  },

  dismiss: () => {
    snooze();
    set({ moment: null });
  },
}));
