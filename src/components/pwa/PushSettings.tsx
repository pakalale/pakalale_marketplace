"use client";

import { deviceWord } from "@/lib/deviceWord";
import { useEffect } from "react";
import toast from "react-hot-toast";
import { isAppleMobile, isInstalledApp } from "@/lib/installPrompt";
import { cn } from "@/lib/utils";
import { usePushStore } from "@/store/pushStore";

function unblockSteps() {
  if (isAppleMobile()) return "Open your iPhone's Settings, tap Notifications, then Pakalale, and allow them.";
  if (isInstalledApp()) return `Open your ${deviceWord()}'s settings, find Pakalale under Apps, and allow notifications.`;
  return "Tap the icon next to the web address, open the site's permissions, and allow notifications.";
}

/** The on/off switch for this device. It always shows what the device really does. */
export default function PushSettings({ description }: { description: string }) {
  const { status, busy, refresh, enable, disable } = usePushStore();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isOn = status === "on";
  const canSwitch = isOn || status === "off";

  const toggle = async () => {
    if (isOn) {
      await disable();
      return;
    }
    if ((await enable()) === "failed") toast.error("Could not turn on notifications. Please try again.");
  };

  const help =
    status === "blocked"
      ? `Notifications are blocked on this ${deviceWord()}. ${unblockSteps()}`
      : status === "needs-install"
        ? "On iPhone and iPad, add Pakalale to your home screen first. Then open it from there to turn on notifications."
        : status === "unsupported"
          ? "This browser can't receive notifications. Try Chrome, or install the app."
          : null;

  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span id="push-label" className="text-sm font-medium">Push notifications on this {deviceWord()}</span>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-labelledby="push-label"
          disabled={busy || !canSwitch}
          onClick={toggle}
          className={cn(
            "relative h-6 w-11 shrink-0 rounded-full transition-colors before:absolute before:-inset-y-2.5 before:inset-x-0 before:content-[''] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50",
            isOn ? "bg-primary" : "bg-muted-foreground/40"
          )}
        >
          <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white transition-transform", isOn && "translate-x-5")} />
        </button>
      </div>
      {help && <p className="mt-2 rounded-lg bg-muted p-3 text-xs">{help}</p>}
    </div>
  );
}
