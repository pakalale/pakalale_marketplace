"use client";

import { useEffect } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Copy } from "lucide-react";
import toast from "react-hot-toast";
import PromptCard from "@/components/pwa/PromptCard";
import { Button } from "@/components/ui/button";
import { useInstallMode } from "@/hooks/useInstallMode";
import { allowsInstallPopup, isInstallSnoozed, snoozeInstall, type BeforeInstallPromptEvent } from "@/lib/installPrompt";
import { useInstallStore } from "@/store/installStore";
import { usePushStore } from "@/store/pushStore";

export default function InstallPrompt() {
  const pathname = usePathname();
  const mode = useInstallMode();
  const { isOpen, setOpen, setPromptEvent, install } = useInstallStore();
  const allowed = allowsInstallPopup(pathname);
  const askingAboutPush = usePushStore((state) => state.moment !== null);

  useEffect(() => {
    if (window.__installPromptEvent) setPromptEvent(window.__installPromptEvent);
    const onOffer = (event: Event) => setPromptEvent(event as BeforeInstallPromptEvent);
    const onInstalled = () => {
      window.__installPromptEvent = undefined;
      setPromptEvent(null);
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [setOpen, setPromptEvent]);

  useEffect(() => {
    if (!mode || !allowed || isInstallSnoozed()) return;
    const timer = setTimeout(() => {
      if (!isInstallSnoozed()) setOpen(true);
    }, 5000);
    return () => clearTimeout(timer);
  }, [allowed, mode, setOpen]);

  if (!isOpen || !mode || !allowed || askingAboutPush) return null;

  const close = (forever = false) => {
    snoozeInstall(forever);
    setOpen(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  return (
    <PromptCard
      icon={<Image src="/icons/icon-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-xl" />}
      title="Install Pakalale"
      description={
        mode === "in-app"
          ? "This page can&apos;t install the app directly."
          : mode === "ios"
            ? "iPhone: Tap Share to add to home screen"
            : "Android: Tap menu → Install"
      }
      onClose={() => close()}
    >
      {mode === "native" && <Button className="h-11 flex-1" onClick={install}>Install</Button>}
      {mode === "in-app" && <Button className="h-11 flex-1" onClick={copyLink}><Copy /> Copy link</Button>}
      <Button variant="outline" className="h-11 flex-1" onClick={() => close()}>Not now</Button>
    </PromptCard>
  );
}
