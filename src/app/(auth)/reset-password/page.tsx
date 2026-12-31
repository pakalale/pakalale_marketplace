"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Button, Skeleton } from "@/components/pk";
import { Icons } from "@/components/icons";
import { AuthFrame, FormAlert, PasswordInput, StrengthMeter } from "@/components/auth/AuthFrame";
import { useAuthStore } from "@/store/authStore";
import { CLOSING_PAGE, homeForRole } from "@/lib/authRedirect";

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const login = useAuthStore((s) => s.login);
  const [state, setState] = useState<"checking" | "ready" | "expired">(token ? "checking" : "expired");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    fetch(`/api/auth/password-reset/confirm?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => live && setState(d.valid ? "ready" : "expired"))
      // A failed check shouldn't block: the save says if the link is bad.
      .catch(() => live && setState("ready"));
    return () => {
      live = false;
    };
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters");
      return;
    }
    setError(null);
    setProblem(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (result.code === "LINK_EXPIRED") setState("expired");
        else setProblem(result.error || "We couldn't save it. Try again.");
        return;
      }
      if (result.closing) return router.replace(CLOSING_PAGE);
      login(result.user);
      toast.success("New password saved");
      router.replace(homeForRole(result.user.role));
    } catch {
      setProblem("No connection. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "checking") {
    return (
      <AuthFrame nav="back" backHref="/login">
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Checking the link">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="mt-4 h-12 w-full" />
        </div>
      </AuthFrame>
    );
  }

  if (state === "expired") {
    return (
      <AuthFrame nav="back" backHref="/login">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-warning-soft text-warning">
          <Icons.time className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mb-0 mt-4 text-title text-ink">This link has expired</h1>
        <p className="mb-6 mt-2 text-body text-ink-muted">Links to reset a password work for 1 hour and only once. Ask for a new one.</p>
        <Button href="/forgot-password" variant="primary" size="lg" block>
          Send a new link
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame nav="back" backHref="/login">
      <h1 className="m-0 text-title text-ink">Set a new password</h1>
      <p className="mb-6 mt-2 text-body text-ink-muted">You&apos;ll be signed in here, and signed out on your other devices.</p>
      {problem && <FormAlert title={problem} />}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div>
          <PasswordInput
            id="new-password"
            label="New password"
            value={password}
            onChange={setPassword}
            shown={shown}
            onToggle={() => setShown((v) => !v)}
            autoComplete="new-password"
            help="At least 8 characters. A short sentence is easy to remember."
            error={error}
          />
          <StrengthMeter password={password} />
        </div>
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          Save new password
        </Button>
      </form>
    </AuthFrame>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
