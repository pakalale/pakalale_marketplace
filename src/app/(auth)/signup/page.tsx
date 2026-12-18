"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, PhoneField, SegmentedControl, SelectField, TextField, buttonClass } from "@/components/pk";
import { Mail } from "lucide-react";
import { Icons } from "@/components/icons";
import GoogleButton from "@/components/auth/GoogleButton";
import { AuthFrame, FormAlert, OrLine, PasswordInput } from "@/components/auth/AuthFrame";
import { useAuthStore } from "@/store/authStore";
import { destinationAfterLogin, safeNextPath } from "@/lib/authRedirect";
import { EMAIL_PATTERN } from "@/lib/authTokens";
import { cn } from "@/lib/utils";

type Use = "buy" | "sell";
type Errors = Partial<Record<"name" | "email" | "phone" | "password", string>>;
interface Market {
  slug: string;
  name: string;
}

// After sign-up a seller opens the shop; a buyer carries on where they were.
const SELL_NEXT = "/shop/open";

function UseCard({ use, checked, onSelect }: { use: Use; checked: boolean; onSelect: () => void }) {
  const Icon = use === "buy" ? Icons.cart : Icons.shop;
  return (
    <div
      role="radio"
      aria-checked={checked}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onSelect();
        }
      }}
      className="pk-option items-start gap-4 p-4"
    >
      <span className={cn("flex h-12 w-12 flex-none items-center justify-center rounded-[var(--radius-md)]", use === "buy" ? "text-ink-brand" : "bg-primary-soft text-ink")}>
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <span className="pk-option-main">
        <span className="pk-option-title">{use === "buy" ? "I want to buy" : "I want to sell"}</span>
        <span className="text-body-sm text-ink-muted">
          {use === "buy" ? "Find products in the markets, order and collect." : "Open a shop for your stall. It's free to start."}
        </span>
      </span>
      <span className="pk-radio-dot mt-0.5" aria-hidden />
    </div>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, isAuthenticated, user } = useAuthStore();
  // "Sell on Pakalale" links arrive with ?as=shop and skip the choice.
  const fromSellLink = params.get("as") === "shop";
  const [use, setUse] = useState<Use>(fromSellLink ? "sell" : "buy");
  const [step, setStep] = useState<"choose" | "details">(fromSellLink ? "details" : "choose");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [market, setMarket] = useState("");
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<{ title: string; exists?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [resent, setResent] = useState("");

  useEffect(() => {
    if (isAuthenticated && user) router.replace(destinationAfterLogin(user.role, safeNextPath(params.get("next"))));
  }, [isAuthenticated, user, params, router]);

  useEffect(() => {
    let live = true;
    fetch("/api/discover/markets")
      .then((r) => r.json())
      .then((d) => {
        if (!live) return;
        const list: Market[] = Array.isArray(d.markets) ? d.markets.map((m: Market) => ({ slug: m.slug, name: m.name })) : [];
        setMarkets(list.sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => live && setMarkets([]));
    return () => {
      live = false;
    };
  }, []);

  const buyerNext = () => safeNextPath(params.get("next")) || safeNextPath(sessionStorage.getItem("redirectAfterLogin"));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Errors = {};
    if (!name.trim()) found.name = "Enter your name";
    if (!EMAIL_PATTERN.test(email.trim())) found.email = email.trim() ? "Check the email: it needs an @ and a dot" : "Enter your email";
    const digits = phone.replace(/\D/g, "");
    if (digits && !/^(260)?0?[79]\d{8}$/.test(digits)) found.phone = "Check the number: 9 digits after +260";
    if (password.length < 8) found.password = "Use at least 8 characters";
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    setProblem(null);
    const next = use === "sell" ? SELL_NEXT : buyerNext();
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: digits ? `+260${digits.replace(/^(260)?0?/, "")}` : "",
          password,
          role: use === "sell" ? "shop_owner" : "customer",
          marketSlug: use === "buy" && market ? market : undefined,
          next,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProblem(res.status === 409 ? { title: "There's already an account for this email", exists: true } : { title: result.error || "We couldn't create your account. Try again." });
        return;
      }
      if (result.verificationRequired) {
        setSentTo(email.trim());
        return;
      }
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const loginData = await loginRes.json().catch(() => ({}));
      if (loginRes.ok && loginData.user) {
        sessionStorage.removeItem("redirectAfterLogin");
        login(loginData.user);
        router.replace(use === "sell" ? SELL_NEXT : destinationAfterLogin(loginData.user.role, next));
      } else if (loginData.code === "EMAIL_NOT_VERIFIED") {
        setSentTo(email.trim());
      } else {
        setProblem({ title: "Your account is ready. Sign in to carry on.", exists: true });
      }
    } catch {
      setProblem({ title: "No connection. Check your internet and try again." });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    const res = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: sentTo }),
    }).catch(() => null);
    setResent(res?.ok ? "Sent again. Use the newest email." : "We couldn't send the email. Try again shortly.");
  };

  const signInHref = () => {
    const q = new URLSearchParams();
    if (email.trim()) q.set("email", email.trim());
    const next = safeNextPath(params.get("next"));
    if (next) q.set("next", next);
    const query = q.toString();
    return query ? `/login?${query}` : "/login";
  };

  if (sentTo) {
    return (
      <AuthFrame nav="close" panel="signup">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-ink-brand">
          <Mail className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mb-0 mt-4 text-title text-ink">Check your email</h1>
        <p className="mb-6 mt-2 text-body text-ink-muted">
          We sent a link to <strong className="text-ink">{sentTo}</strong>. Open it to finish {use === "sell" ? "and open your shop" : "creating your account"}. It works for 24 hours.
        </p>
        <Button variant="secondary" size="lg" block onClick={() => void resend()}>
          Send it again
        </Button>
        {resent && <p className="mb-0 mt-3 text-body-sm text-ink-muted" role="status">{resent}</p>}
        <p className="mb-0 mt-6 text-body-sm text-ink-muted">
          Wrong email?{" "}
          <button type="button" onClick={() => setSentTo("")} className="min-h-11 font-semibold text-ink-brand underline underline-offset-2">
            Change it
          </button>
        </p>
      </AuthFrame>
    );
  }

  const choosing = step === "choose";
  const createButton = (
    <Button type="submit" form="signup-form" variant="primary" size="lg" block loading={busy}>
      {use === "sell" ? "Create account and open shop" : "Create account"}
    </Button>
  );

  return (
    <AuthFrame
      nav="back"
      panel="signup"
      onBack={choosing || fromSellLink ? undefined : () => setStep("choose")}
      backHref="/login"
      footer={
        choosing ? (
          // Its own key: reusing this element as the submit button would submit the form on the same tap.
          <Button key="continue" variant="primary" size="lg" block onClick={() => setStep("details")}>
            Continue
          </Button>
        ) : (
          <div key="create">{createButton}</div>
        )
      }
      desktopFooter={null}
    >
      {/* Phones choose first; desktop shows the form with a switch at the top. */}
      <div className={cn(!choosing && "hidden", "lg:hidden")}>
        <h1 className="m-0 text-title text-ink">Create your account</h1>
        <p className="mb-4 mt-2 text-body text-ink-muted" id="use-label">How will you use Pakalale?</p>
        <div role="radiogroup" aria-labelledby="use-label" className="flex flex-col gap-3">
          <UseCard use="buy" checked={use === "buy"} onSelect={() => setUse("buy")} />
          <UseCard use="sell" checked={use === "sell"} onSelect={() => setUse("sell")} />
        </div>
        <p className="mb-0 mt-3 text-caption text-ink-muted">Shop owners can buy too, with the same account.</p>
        <p className="mb-0 mt-6 text-body-sm text-ink">
          Already have an account?{" "}
          <Link href={signInHref()} className="font-semibold text-ink-brand underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>

      <div className={cn(choosing && "hidden lg:block")}>
        <h1 className="m-0 hidden text-title text-ink lg:block">Create your account</h1>
        <h1 className="m-0 text-title text-ink lg:hidden">Your details</h1>
        <SegmentedControl
          label="How will you use Pakalale?"
          className="mt-4 hidden lg:flex"
          value={use}
          onChange={(v) => setUse(v)}
          options={[
            { value: "buy", label: "I want to buy" },
            { value: "sell", label: "I want to sell" },
          ]}
        />
        {use === "sell" && <p className="mb-0 mt-3 text-body-sm text-ink-muted">Next you&apos;ll add your shop: its name, where it is and how buyers pay.</p>}

        <div className="mt-4">
          {problem && (
            <FormAlert title={problem.title}>
              {problem.exists && (
                <Link href={signInHref()} className="inline-flex min-h-11 items-center font-semibold text-ink-brand underline underline-offset-2">
                  Sign in instead
                </Link>
              )}
            </FormAlert>
          )}
        </div>

        <form id="signup-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <TextField label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} help="Shops see this on your orders." error={errors.name} />
          <TextField label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} help="You'll sign in with this." error={errors.email} />
          <PhoneField label="Phone number" optional value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} />
          <PasswordInput
            id="new-password"
            label="Create a password"
            value={password}
            onChange={setPassword}
            shown={shown}
            onToggle={() => setShown((v) => !v)}
            autoComplete="new-password"
            help="At least 8 characters."
            error={errors.password}
          />
          {use === "buy" && (
            <SelectField
              label="Nearest market"
              optional
              value={market}
              onChange={(e) => setMarket(e.target.value)}
              disabled={markets === null}
              placeholder={markets === null ? "Loading markets…" : "Choose later"}
              options={(markets ?? []).map((m) => ({ value: m.slug, label: m.name }))}
              help="We show you shops near here first. You can change it later."
            />
          )}
          <div className="mt-2 hidden lg:block">{createButton}</div>
        </form>

        {use === "buy" && (
          <>
            <OrLine />
            <GoogleButton
              intent="signup"
              onError={(message) => setProblem({ title: message })}
              label="Continue with Google"
              className={buttonClass({ variant: "secondary", size: "lg", block: true }) + " gap-2.5"}
            />
          </>
        )}

        <p className="mb-0 mt-6 text-center text-body-sm text-ink">
          Already have an account?{" "}
          <Link href={signInHref()} className="font-semibold text-ink-brand underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
