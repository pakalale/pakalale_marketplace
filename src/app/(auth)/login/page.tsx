"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { Button, TextField, buttonClass } from "@/components/pk";
import GoogleButton, { GOOGLE_ERRORS } from "@/components/auth/GoogleButton";
import { AuthFrame, FormAlert, OrLine, PasswordInput } from "@/components/auth/AuthFrame";
import { CLOSING_PAGE, destinationAfterLogin, safeNextPath } from "@/lib/authRedirect";
import { EMAIL_PATTERN } from "@/lib/authTokens";
import Logo from "@/components/brand/Logo";

type Problem =
  | { kind: "mismatch" }
  | { kind: "unverified"; email: string }
  | { kind: "message"; title: string; text?: string };

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, isAuthenticated, user } = useAuthStore();
  // Sign-up sends people here with their email when the account already exists.
  const [email, setEmail] = useState(params.get("email") || "");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [fieldError, setFieldError] = useState<{ email?: string; password?: string }>({});
  const [resent, setResent] = useState("");
  const googleFinishing = useRef(false);

  const googleError = params.get("error");
  const shownProblem: Problem | null = problem ?? (googleError ? { kind: "message", title: GOOGLE_ERRORS[googleError] || GOOGLE_ERRORS.google_failed } : null);

  const next = () => {
    const target = safeNextPath(params.get("next")) || safeNextPath(sessionStorage.getItem("redirectAfterLogin"));
    sessionStorage.removeItem("redirectAfterLogin");
    return target;
  };

  // Signed-in people have nothing to do here: on to their own pages.
  useEffect(() => {
    if (isAuthenticated && user && params.get("google") !== "done") router.replace(destinationAfterLogin(user.role, safeNextPath(params.get("next"))));
  }, [isAuthenticated, user, params, router]);

  // Google's full-page fallback lands here with ?google=done.
  useEffect(() => {
    if (params.get("google") !== "done" || googleFinishing.current) return;
    googleFinishing.current = true;
    fetch("/api/auth/me")
      .then(async (res) => {
        const result = await res.json();
        if (result.closing) return router.replace(CLOSING_PAGE);
        if (!res.ok || !result.user) throw new Error("Could not load Google account");
        login(result.user);
        router.replace(destinationAfterLogin(result.user.role, next()));
      })
      .catch(() => {
        googleFinishing.current = false;
        setProblem({ kind: "message", title: GOOGLE_ERRORS.google_failed });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the ?google=done landing
  }, [login, params, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errors: typeof fieldError = {};
    if (!EMAIL_PATTERN.test(email.trim())) errors.email = email.trim() ? "Check the email: it needs an @ and a dot" : "Enter your email";
    if (!password) errors.password = "Enter your password";
    setFieldError(errors);
    if (errors.email || errors.password) return;

    setBusy(true);
    setProblem(null);
    setResent("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) setProblem({ kind: "mismatch" });
        else if (result.code === "EMAIL_NOT_VERIFIED") setProblem({ kind: "unverified", email: email.trim() });
        else setProblem({ kind: "message", title: result.error || "We couldn't sign you in. Try again." });
        return;
      }
      if (result.closing) return router.replace(CLOSING_PAGE);
      login(result.user);
      router.replace(destinationAfterLogin(result.user.role, next()));
    } catch {
      setProblem({ kind: "message", title: "No connection", text: "Check your internet and try again." });
    } finally {
      setBusy(false);
    }
  };

  const resend = async (to: string) => {
    const res = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: to }),
    }).catch(() => null);
    setResent(res?.ok ? "If this account still needs confirming, a new link is on its way." : "We couldn't send the email. Try again shortly.");
  };

  const nextParam = safeNextPath(params.get("next"));
  const withNext = (path: string) => (nextParam ? `${path}?next=${encodeURIComponent(nextParam)}` : path);

  return (
    <AuthFrame nav="close" panel="signin">
      <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
        <Link href="/" aria-label="Pakalale Market home" className="mb-4 lg:hidden">
          <Logo variant="full" height={96} priority />
        </Link>
        <h1 className="m-0 text-title text-ink">Welcome back</h1>
        <p className="mb-6 mt-2 text-body text-ink-muted">Sign in to order from shops near you, or to run your shop.</p>
      </div>

      {shownProblem?.kind === "mismatch" && (
        <FormAlert title="That email and password don't match">Check them and try again, or set a new password with Forgot password.</FormAlert>
      )}
      {shownProblem?.kind === "unverified" && (
        <FormAlert title="Confirm your email first">
          <p className="m-0">We sent a link to {shownProblem.email} when you signed up.</p>
          <div className="mt-1 flex flex-wrap gap-x-4">
            <button type="button" onClick={() => void resend(shownProblem.email)} className="min-h-11 font-semibold text-ink-brand underline underline-offset-2">
              Send the link again
            </button>
            <Link
              href={`/verify-email?${new URLSearchParams({ email: shownProblem.email, ...(nextParam ? { next: nextParam } : {}) }).toString()}`}
              className="inline-flex min-h-11 items-center font-semibold text-ink-brand underline underline-offset-2"
            >
              I have the link
            </Link>
          </div>
          {resent && <p className="m-0" role="status">{resent}</p>}
        </FormAlert>
      )}
      {shownProblem?.kind === "message" && <FormAlert title={shownProblem.title}>{shownProblem.text}</FormAlert>}

      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldError.email}
        />
        <div className="flex flex-col gap-1">
          <PasswordInput
            id="password"
            label="Password"
            value={password}
            onChange={setPassword}
            shown={shown}
            onToggle={() => setShown((v) => !v)}
            autoComplete="current-password"
            error={fieldError.password ?? (shownProblem?.kind === "mismatch" ? "Check your password" : null)}
          />
          <Link href={email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : "/forgot-password"} className="inline-flex min-h-11 items-center self-end text-body-sm font-semibold text-ink-brand underline underline-offset-2">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          Sign in
        </Button>
      </form>

      <OrLine />
      <GoogleButton
        onError={(message) => setProblem({ kind: "message", title: message })}
        label="Continue with Google"
        className={buttonClass({ variant: "secondary", size: "lg", block: true }) + " gap-2.5"}
      />

      <p className="mb-0 mt-6 text-center text-body-sm text-ink">
        New to Pakalale?{" "}
        <Link href={withNext("/signup")} className="font-semibold text-ink-brand underline underline-offset-2">
          Create an account
        </Link>
      </p>
    </AuthFrame>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
