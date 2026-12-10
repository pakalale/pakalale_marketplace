"use client";

import { useEffect } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Copy, EllipsisVertical, Share, SquarePlus, X } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { useInstallMode } from "@/hooks/useInstallMode";
import { allowsInstallPopup, isAppleMobile, isInstallSnoozed, snoozeInstall, type BeforeInstallPromptEvent } from "@/lib/installPrompt";
import { useInstallStore } from "@/store/installStore";

/** Long enough to see the page first. */
const SHOW_AFTER_MS = 5000;

function Step({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4">{icon}</span>
      <span>{children}</span>
    </li>
  );
}

export default function InstallPrompt() {
  const pathname = usePathname();
  const mode = useInstallMode();
  const { isOpen, setOpen, setPromptEvent, install } = useInstallStore();
  const allowed = allowsInstallPopup(pathname);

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
      // Checked again: they may have answered from the menu in the meantime.
      if (!isInstallSnoozed()) setOpen(true);
    }, SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [allowed, mode, setOpen]);

  if (!isOpen || !mode || !allowed) return null;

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

  const browser = isAppleMobile() ? "Safari" : "Chrome";
  const showsSteps = mode === "ios" || mode === "manual";

  return (
    // Sits above the phone tab bar, and below dialogs and sheets (z-50).
    <section
      role="dialog"
      aria-labelledby="install-title"
      className="fixed inset-x-3 bottom-20 z-45 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl animate-in fade-in slide-in-from-bottom-4 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96"
    >
      <div className="flex items-start gap-3">
        <Image src="/icons/icon-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <h2 id="install-title" className="font-semibold">Install Pakalale</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {mode === "in-app"
              ? `Open this page in ${browser} to install the app.`
              : "Open it straight from your device, like any other app."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => close()}
          aria-label="Close"
          className="-mt-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>

      {showsSteps && (
        <ol className="mt-4 space-y-2 text-sm">
          {mode === "ios" ? (
            <>
              <Step icon={<Share />}>Tap <strong>Share</strong>. If you don&apos;t see it, tap <strong>•••</strong> first.</Step>
              <Step icon={<SquarePlus />}>Scroll down and tap <strong>Add to Home Screen</strong>.</Step>
            </>
          ) : (
            <>
              <Step icon={<EllipsisVertical />}>Open your browser&apos;s menu.</Step>
              <Step icon={<SquarePlus />}>Tap <strong>Install</strong> or <strong>Add to Home screen</strong>.</Step>
            </>
          )}
        </ol>
      )}

      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="h-11 flex-1" onClick={() => close()}>Not now</Button>
        {mode === "native" && <Button className="h-11 flex-1" onClick={install}>Install</Button>}
        {mode === "in-app" && <Button className="h-11 flex-1" onClick={copyLink}><Copy /> Copy link</Button>}
        {/* These browsers can't tell us the app is installed, so let people say so. */}
        {showsSteps && <Button className="h-11 flex-1" onClick={() => close(true)}>I&apos;ve added it</Button>}
      </div>
    </section>
  );
}
