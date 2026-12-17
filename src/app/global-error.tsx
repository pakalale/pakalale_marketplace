"use client";

import "./globals.css";
import { ErrorView } from "@/components/system/SystemStates";

/** When even the root layout fails: its own html and body, light theme. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-full bg-bg text-ink antialiased">
        <ErrorView digest={error.digest} onRetry={reset} />
      </body>
    </html>
  );
}
