"use client";

import { useEffect } from "react";
import { ErrorView } from "@/components/system/SystemStates";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorView digest={error.digest} onRetry={reset} />;
}
