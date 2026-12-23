"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface PromptCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}

/** Small card for app questions. Sits above the phone tab bar, and below dialogs and sheets (z-50). */
export default function PromptCard({ icon, title, description, onClose, className, children }: PromptCardProps) {
  return (
    <section
      role="dialog"
      aria-labelledby="app-prompt-title"
      className={cn(
        "absolute inset-x-3 bottom-20 z-45 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl animate-in fade-in slide-in-from-bottom-4 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96 lg:fixed",
        className
      )}
    >
      <div className="flex items-start gap-3">
        {icon}
        <div className="min-w-0 flex-1">
          <h2 id="app-prompt-title" className="font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mt-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>
      {children}
    </section>
  );
}
