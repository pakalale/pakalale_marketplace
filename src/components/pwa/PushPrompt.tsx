"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Bell, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import PromptCard from "@/components/pwa/PromptCard";
import { Button } from "@/components/ui/button";
import { isInstalledApp } from "@/lib/installPrompt";
import { useAuthStore } from "@/store/authStore";
import { usePushStore, type PushMoment } from "@/store/pushStore";

const TEXT: Record<PushMoment, { title: string; description: string }> = {
  order: { title: "Know when your order is ready", description: "We'll notify you when the shop confirms it, even if Pakalale is closed." },
  message: { title: "Know when they reply", description: "We'll notify you about new messages, even if Pakalale is closed." },
  shop: { title: "Never miss an order", description: "We'll notify you about new orders and messages, even if Pakalale is closed." },
  app: { title: "Turn on notifications", description: "We'll notify you about your messages and orders, even if Pakalale is closed." },
};

/**
 * Our own question before the browser's. If someone taps Block on the browser's
 * one we can never ask again, so only people who said yes here get to see it.
 */
export default function PushPrompt() {
  const pathname = usePathname();
  const userId = useAuthStore((state) => (state.hasCheckedSession && state.isAuthenticated && state.user?.role !== "admin" ? state.user?.id : undefined));
  const { moment, busy, sync, refresh, suggest, enable, dismiss } = usePushStore();

  useEffect(() => {
    if (!userId) return;
    void sync().then(() => {
      if (isInstalledApp()) return suggest("app");
    });
    // They may come back from changing the permission in their phone's settings.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh, suggest, sync, userId]);

  useEffect(() => {
    if (userId && pathname === "/shop/orders") void suggest("shop");
  }, [pathname, suggest, userId]);

  if (!userId || !moment) return null;

  const turnOn = async () => {
    const result = await enable();
    if (result === "enabled") toast.success("Notifications are on");
    else if (result === "blocked") toast.error("Notifications are blocked. Open Settings in Pakalale to see how to allow them.");
    else if (result === "failed") toast.error("Could not turn on notifications. Please try again from Settings.");
  };

  return (
    <PromptCard
      icon={<span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand dark:text-[var(--icon-tint)]"><Bell className="size-6" /></span>}
      {...TEXT[moment]}
      onClose={dismiss}
      // In a chat, the newest messages and the message box are at the bottom.
      className={pathname.endsWith("/chat") ? "top-20 bottom-auto sm:bottom-auto" : undefined}
    >
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="h-11 flex-1" onClick={dismiss} disabled={busy}>Not now</Button>
        <Button className="h-11 flex-1" onClick={turnOn} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Turn on
        </Button>
      </div>
    </PromptCard>
  );
}
