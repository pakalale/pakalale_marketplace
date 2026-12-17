"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, TextField } from "@/components/pk";
import { Mail } from "lucide-react";
import { AuthFrame, FormAlert } from "@/components/auth/AuthFrame";
import { EMAIL_PATTERN } from "@/lib/authTokens";

function ForgotForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") || "");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState("");

  const send = async (to: string) => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: to }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProblem(result.error || "We couldn't send the email. Try again shortly.");
        return false;
      }
      return true;
    } catch {
      setProblem("No connection. Check your internet and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!EMAIL_PATTERN.test(to)) {
      setError(to ? "Check the email: it needs an @ and a dot" : "Enter the email on your account");
      return;
    }
    setError(null);
    if (await send(to)) setSentTo(to);
  };

  if (sentTo) {
    return (
      <AuthFrame nav="back" backHref="/login" onBack={() => setSentTo("")}>
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-ink-brand">
          <Mail className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mb-0 mt-4 text-title text-ink">Check your email</h1>
        <p className="mb-6 mt-2 text-body text-ink-muted">
          If there&apos;s an account for <strong className="text-ink">{sentTo}</strong>, we&apos;ve sent a link to set a new password. It works for 1 hour.
        </p>
        {problem && <FormAlert title={problem} />}
        <div className="flex flex-col gap-3">
          <Button href="/login" variant="primary" size="lg" block>
            Back to sign in
          </Button>
          <Button
            variant="secondary"
            size="lg"
            block
            loading={busy}
            onClick={async () => {
              setAgain("");
              if (await send(sentTo)) setAgain("Sent again. Use the newest email: older links stop working.");
            }}
          >
            Send it again
          </Button>
        </div>
        {again && <p className="mb-0 mt-3 text-body-sm text-ink-muted" role="status">{again}</p>}
        <p className="mb-0 mt-6 text-body-sm text-ink-muted">Nothing after a few minutes? Check spam, or the spelling of the email.</p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame nav="back" backHref="/login">
      <h1 className="m-0 text-title text-ink">Reset your password</h1>
      <p className="mb-6 mt-2 text-body text-ink-muted">Enter the email on your account. We&apos;ll send you a link to set a new password.</p>
      {problem && <FormAlert title={problem} />}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          Send link
        </Button>
      </form>
      <p className="mb-0 mt-4 text-body-sm text-ink-muted">
        Signed up with Google? You don&apos;t need a password:{" "}
        <Link href="/login" className="font-semibold text-ink-brand underline underline-offset-2">
          use Continue with Google
        </Link>
        .
      </p>
    </AuthFrame>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotForm />
    </Suspense>
  );
}
