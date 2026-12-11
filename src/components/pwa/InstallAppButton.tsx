"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useInstallMode } from "@/hooks/useInstallMode";
import { useInstallStore } from "@/store/installStore";

/** Lets people install after closing the popup. Hidden when there is nothing to install. */
export default function InstallAppButton({ className }: { className?: string }) {
  const mode = useInstallMode();
  const install = useInstallStore((state) => state.install);

  if (!mode) return null;

  return (
    <Button type="button" variant="outline" size="lg" className={className} onClick={install}>
      <Download /> Install app
    </Button>
  );
}
