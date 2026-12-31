"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthFrame, FormAlert } from "@/components/auth/AuthFrame";
import { Button, Skeleton, showToast } from "@/components/pk";
import { homeForRole } from "@/lib/authRedirect";
import { formatLongDate } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";

/**
 * An account in its 30 days before deletion. Right after asking, the person is
 * signed out and sees the date. When they sign in during those days this is the
 * only page they get: keep the account, or sign out and let it go.
 */
function AccountClosing() {
  const router = useRouter();
  const asked = useSearchParams().get("on");
  const login = useAuthStore((s) => s.login);
  const [state, setState] = useState<{ on: string; signedIn: boolean } | "loading" | "none">("loading");
  const [busy, setBusy] = useState<"keep" | "out" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // This browser may still remember them as signed in; the server no longer does.
    const store = useAuthStore.getState();
    // The sign-in sheet may have sent them here; it shouldn't be open when they go back.
    useSignInPrompt.getState().close();
    fetch("/api/user/deletion", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!active) return;
        const user = store.user;
        if (res.ok && !data?.closing && user) return router.replace(homeForRole(user.role));
        if (store.isAuthenticated) useAuthStore.setState({ user: null, isAuthenticated: false });
        const date = data?.closing?.on ?? (asked && !Number.isNaN(Date.parse(asked)) ? asked : null);
        setState(date ? { on: date, signedIn: Boolean(data?.closing) } : "none");
      })
      .catch(() => active && setState("none"));
    return () => {
      active = false;
    };
  }, [asked, router]);

  useEffect(() => {
    if (state === "none") router.replace("/login");
  }, [state, router]);

  const keep = async () => {
    setBusy("keep");
    setError(null);
    const res = await fetch("/api/user/deletion", { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.user) {
      login(data.user);
      showToast("Welcome back. Your account stays.");
      router.replace(homeForRole(data.user.role));
      return;
    }
    setBusy(null);
    setError(data?.error ?? "No connection. Try again.");
  };

  const signOut = async () => {
    setBusy("out");
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/");
  };

  return (
    <AuthFrame nav="close" panel="signin">
      {typeof state === "string" ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="flex flex-col gap-4">
          <h1 className="m-0 text-title text-ink">{state.signedIn ? "Your account is closed" : "We've closed your account"}</h1>
          <p className="m-0 text-body text-ink-muted">
            It will be deleted after <strong className="font-semibold text-ink">{formatLongDate(state.on)}</strong>. After that we can&rsquo;t bring it back.
          </p>
          {error && <FormAlert title={error} />}
          {state.signedIn ? (
            <>
              <Button variant="primary" size="lg" block loading={busy === "keep"} disabled={busy === "out"} onClick={() => void keep()}>
                Keep my account
              </Button>
              <Button size="lg" block loading={busy === "out"} disabled={busy === "keep"} onClick={() => void signOut()}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <p className="m-0 text-body text-ink-muted">Changed your mind? Sign in before then and tap Keep my account.</p>
              <Button variant="primary" size="lg" block href="/login">
                Sign in
              </Button>
              <Button size="lg" block href="/">
                Go to Pakalale
              </Button>
            </>
          )}
        </div>
      )}
    </AuthFrame>
  );
}

export default function AccountClosingPage() {
  return (
    <Suspense>
      <AccountClosing />
    </Suspense>
  );
}
