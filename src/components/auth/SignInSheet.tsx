"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import GoogleButton from "@/components/auth/GoogleButton";
import { Button, SheetOrDialog, TextField, buttonClass, showToast } from "@/components/pk";
import { CLOSING_PAGE, homeForRole } from "@/lib/authRedirect";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";

/**
 * The sign-in sheet (dialog on wide screens) for logged-out taps. It signs in
 * where the person is, runs the tap they made, then moves to their own home,
 * which shows the same feed.
 *
 * The design leads with a phone number and an SMS code. There is no SMS
 * provider yet (question 7), so email and password stand in until there is.
 */
export function SignInSheet() {
  const prompt = useSignInPrompt((s) => s.prompt);
  const close = useSignInPrompt((s) => s.close);
  const login = useAuthStore((s) => s.login);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = async (role: string) => {
    const pending = prompt?.onSignedIn;
    close();
    setEmail("");
    setPassword("");
    let target: string | void = undefined;
    try {
      target = await pending?.();
    } catch {
      showToast("Signed in, but that didn't go through. Try again.");
    }
    router.replace(typeof target === "string" ? target : homeForRole(role));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          result.code === "EMAIL_NOT_VERIFIED"
            ? "Confirm your email first. We sent you a link."
            : result.error || "That email and password don't match."
        );
        return;
      }
      if (result.closing) {
        close();
        router.push(CLOSING_PAGE);
        return;
      }
      login(result.user);
      await finish(result.user.role);
    } catch {
      setError("No connection. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetOrDialog
      open={Boolean(prompt)}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={prompt?.title ?? "Sign in"}
      description={prompt?.description}
    >
      <div className="flex flex-col gap-4">
        <GoogleButton
          label="Continue with Google"
          onError={setError}
          onSignedIn={(user) => finish(user.role)}
          className={buttonClass({ variant: "secondary", size: "lg", block: true })}
        />
        <div className="flex items-center gap-3 text-caption text-ink-muted" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          or
          <span className="h-px flex-1 bg-line" />
        </div>
        <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
          <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error}
          />
          <Button type="submit" variant="primary" size="lg" block loading={busy}>
            Sign in
          </Button>
        </form>
        <p className="m-0 text-center text-body-sm text-ink">
          New here?{" "}
          <Link href="/signup" className="font-semibold text-ink-brand underline" onClick={close}>
            Create an account
          </Link>
          {" · "}
          <Link href="/forgot-password" className="font-semibold text-ink-brand underline" onClick={close}>
            Forgot password
          </Link>
        </p>
      </div>
    </SheetOrDialog>
  );
}
