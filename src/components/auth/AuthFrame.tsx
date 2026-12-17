"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { IconButton } from "@/components/pk";
import { Icons } from "@/components/icons";
import Logo from "@/components/brand/Logo";
import { lastSitePage } from "@/lib/authRedirect";
import { passwordStrength } from "@/lib/passwordStrength";

const PANEL_TITLE = {
  signin: "Your market's shops in one feed.",
  signup: "Order from your market, then collect.",
} as const;

// What Pakalale does today, nothing more: pickup orders paid at the shop, chat.
const POINTS = [
  { icon: Icons.shop, text: "Shops from the markets near you, in one feed." },
  { icon: Icons.cash, text: "Order now, pay when you collect. Cash or mobile money." },
  { icon: Icons.messages, text: "Ask the shop anything before you go." },
];

interface AuthFrameProps {
  /** Sign-in pages close (back to the store); inner steps go back a step. */
  nav: "close" | "back";
  /** A step inside the page; otherwise Back leaves the page. */
  onBack?: () => void;
  /** Where Back goes when there is no history. */
  backHref?: string;
  panel?: keyof typeof PANEL_TITLE;
  /** The page's main button: pinned to the bottom on phones, under the form on desktop. */
  footer?: ReactNode;
  /** Desktop's own version of the footer; null when the page places it itself. */
  desktopFooter?: ReactNode | null;
  children: ReactNode;
}

/**
 * Sign in, sign up and password pages. Phones: a top bar with close or back
 * and the form. Desktop: the brand panel on the left, the form on the right.
 */
export function AuthFrame({ nav, onBack, backHref, panel = "signin", footer, desktopFooter, children }: AuthFrameProps) {
  const deskFooter = desktopFooter === undefined ? footer : desktopFooter;
  const router = useRouter();
  const leave = () => {
    if (onBack) return onBack();
    if (nav === "close") return router.replace(lastSitePage() ?? "/");
    if (window.history.length > 1) router.back();
    else router.replace(backHref ?? "/login");
  };

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-[var(--z-nav)] flex h-14 items-center border-b border-line bg-surface px-1 lg:hidden">
        <IconButton icon={nav === "close" ? Icons.close : Icons.back} label={nav === "close" ? "Close" : "Back"} onClick={leave} />
      </header>

      <div className="mx-auto w-full max-w-[1216px] lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,584px)_minmax(0,440px)] lg:items-center lg:justify-between lg:gap-16 lg:px-8 lg:py-12">
        <aside className="hidden h-[640px] flex-col rounded-[24px] bg-[#002583] p-10 text-white lg:flex">
          <Link href="/" aria-label="Pakalale Market home" className="self-start">
            <Logo variant="full" ground="dark" height={96} priority />
          </Link>
          <p className="mb-0 mt-8 max-w-[420px] text-[32px] font-bold leading-[40px] tracking-[-0.01em]">{PANEL_TITLE[panel]}</p>
          <ul className="m-0 mt-8 flex max-w-[420px] list-none flex-col gap-4 p-0">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-body-lg">
                <Icon className="mt-0.5 h-6 w-6 flex-none text-[#ffb800]" aria-hidden />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </aside>

        <main className={`mx-auto w-full max-w-[440px] px-4 pt-4 lg:mx-0 lg:px-0 lg:pt-0 ${footer ? "pb-32 lg:pb-0" : "pb-10 lg:pb-0"}`}>
          {children}
          {deskFooter && <div className="mt-6 hidden lg:block">{deskFooter}</div>}
        </main>
      </div>

      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <div className="mx-auto max-w-[440px]">{footer}</div>
        </div>
      )}
    </div>
  );
}

/** "or" between the form and Google. */
export function OrLine() {
  return (
    <div className="my-4 flex items-center gap-3 text-caption text-ink-muted" role="separator">
      <span className="h-px flex-1 bg-line" />
      or
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** The red box above a form: what went wrong, then what to do. */
export function FormAlert({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" className="mb-4 flex gap-3 rounded-[var(--radius-md)] bg-danger-soft p-3 text-ink">
      <Icons.error className="mt-0.5 h-5 w-5 flex-none text-danger" aria-hidden />
      <div className="min-w-0">
        <p className="m-0 text-body-sm font-semibold">{title}</p>
        {children && <div className="text-body-sm">{children}</div>}
      </div>
    </div>
  );
}

/** Password with a show/hide eye, built on the pk field look. */
export function PasswordInput({
  id,
  label,
  value,
  onChange,
  shown,
  onToggle,
  autoComplete,
  help,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  shown: boolean;
  onToggle: () => void;
  autoComplete: string;
  help?: ReactNode;
  error?: string | null;
}) {
  return (
    <div className="pk-field">
      <label className="pk-label" htmlFor={id}>{label}</label>
      <div className={`pk-input ${error ? "pk-input-error" : ""}`}>
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help ? `${id}-help` : undefined}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="-mr-2 flex h-11 w-11 flex-none items-center justify-center text-ink-muted hover:text-ink"
        >
          {shown ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
        </button>
      </div>
      {error ? (
        <p id={`${id}-help`} className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>{error}</span>
        </p>
      ) : help ? (
        <p id={`${id}-help`} className="pk-help m-0">{help}</p>
      ) : null}
    </div>
  );
}

const TONE = ["", "bg-danger", "bg-warning", "bg-success"] as const;

/** Three bars under a new password: Weak, Okay, Strong. */
export function StrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  if (!password) return null;
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3].map((step) => (
          <span key={step} className={`h-1 flex-1 rounded-full ${score >= step ? TONE[score] : "bg-fill-muted"}`} />
        ))}
      </div>
      <p className="mb-0 mt-1 text-caption text-ink-muted">{label}</p>
    </div>
  );
}
