"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Skeleton, TextField } from "@/components/pk";
import { Mail } from "lucide-react";
import { AuthFrame, FormAlert } from "@/components/auth/AuthFrame";
import { useAuthStore } from "@/store/authStore";
import { destinationAfterLogin, safeNextPath } from "@/lib/authRedirect";

function VerifyEmailForm() {
  const params = useSearchParams();
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const token = params.get("token");
  const [email, setEmail] = useState(params.get("email") || "");
  const [status, setStatus] = useState(token ? "checking" : "waiting");
  const [message, setMessage] = useState("");
  const [sentOk, setSentOk] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.user) throw new Error(result.error || "This link has expired or was already used.");
        login(result.user);
        const next = safeNextPath(params.get("next")) || safeNextPath(sessionStorage.getItem("redirectAfterLogin"));
        sessionStorage.removeItem("redirectAfterLogin");
        router.replace(destinationAfterLogin(result.user.role, next));
      })
      .catch((error: unknown) => {
        setSentOk(false);
        setMessage(error instanceof Error ? error.message : "We couldn't confirm this email.");
        setStatus("waiting");
      });
  }, [login, params, router, token]);

  const resend = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus("sending");
    const response = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).catch(() => null);
    setSentOk(Boolean(response?.ok));
    setMessage(response?.ok ? "If that account still needs confirming, a new link is on its way." : "We couldn't send a new link. Try again shortly.");
    setStatus("waiting");
  };

  return (
    <AuthFrame nav="back" backHref="/login" panel="signup">
      {status === "checking" ? (
        <div className="flex flex-col gap-3" aria-busy="true" role="status" aria-label="Confirming your email">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-5 w-full" />
          <p className="m-0 text-body text-ink-muted">Confirming your email…</p>
        </div>
      ) : (
        <>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-ink-brand">
            <Mail className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="mb-0 mt-4 text-title text-ink">Confirm your email</h1>
          <p className="mb-6 mt-2 text-body text-ink-muted">Enter the email you signed up with and we&apos;ll send a new link.</p>
          {message && (sentOk ? <p className="mb-4 mt-0 rounded-[var(--radius-md)] bg-success-soft p-3 text-body-sm text-ink" role="status">{message}</p> : <FormAlert title={message} />)}
          <form onSubmit={resend} noValidate className="flex flex-col gap-4">
            <TextField label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            <Button type="submit" variant="primary" size="lg" block loading={status === "sending"}>
              Send a new link
            </Button>
          </form>
          <p className="mb-0 mt-6 text-center text-body-sm">
            <Link href="/login" className="font-semibold text-ink-brand underline underline-offset-2">Back to sign in</Link>
          </p>
        </>
      )}
    </AuthFrame>
  );
}

export default function VerifyEmailPage() {
  return <Suspense><VerifyEmailForm /></Suspense>;
}