"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, ChevronRight, Info, RotateCcw, Share2, ThumbsDown, ThumbsUp, Wallet, X } from "lucide-react";
import { useKept } from "@/lib/pageMemory";
import { Banner, Button, EmptyState, SearchField, SelectField, Skeleton, TextArea, TopBar } from "@/components/pk";
import { Icons } from "@/components/icons";
import { DesktopBar } from "@/components/discover/shared";
import { useAuthStore } from "@/store/authStore";
import { useHydrated } from "@/hooks/useHydrated";
import { useUpload } from "@/hooks/useUpload";
import { loginHref } from "@/lib/authRedirect";
import { HELP_ARTICLES, HELP_CATEGORIES, POPULAR, articleBySlug, type HelpArticle, type HelpCategory } from "@/lib/helpArticles";
import type { LegalPage as LegalContent, LegalSlug } from "@/lib/legalPages";
import { cn } from "@/lib/utils";

const CATEGORY_ICON: Record<HelpCategory, typeof Icons.cart> = {
  orders: Icons.ordersCustomer,
  paying: Wallet,
  account: Icons.account,
  selling: Icons.shop,
  safety: Icons.verified,
  returns: RotateCcw,
};

function Frame({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={title} backHref={back} />
      <DesktopBar />
      <div className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-12 pt-4 lg:px-8 lg:pt-6">{children}</div>
    </div>
  );
}

function ArticleLinks({ slugs, title }: { slugs: string[]; title?: string }) {
  const items = slugs.map(articleBySlug).filter((a): a is HelpArticle => Boolean(a));
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="m-0 px-1 text-title-sm text-ink">{title}</h2>}
      <ul className="m-0 list-none overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface p-0">
        {items.map((a, i) => (
          <li key={a.slug} className={cn(i > 0 && "border-t border-line")}>
            <Link href={`/help/${a.slug}`} className="flex min-h-14 items-center gap-3 px-4 py-3 text-body text-ink hover:bg-fill-hover">
              <span className="flex-1">{a.title}</span>
              <ChevronRight className="h-5 w-5 flex-none text-ink-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The support number, once an admin sets it in Settings; nothing shows until then. */
function useSupportPhone() {
  const [phone, setPhone] = useKept<string | null>("support-phone", null);
  useEffect(() => {
    let live = true;
    fetch("/api/help/support")
      .then((r) => r.json())
      .then((d) => live && setPhone(typeof d.phone === "string" ? d.phone : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [setPhone]);
  return phone;
}

const showPhone = (p: string) => p.replace(/^\+260(\d{2})(\d{3})(\d{4})$/, "+260 $1 $2 $3");

function StillStuck() {
  const phone = useSupportPhone();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 px-1 text-title-sm text-ink">Still stuck?</h2>
      <Link href="/contact" className="flex min-h-16 items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3 hover:bg-fill-hover">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-soft text-ink-brand">
          <Icons.messages className="h-5 w-5" aria-hidden />
        </span>
        <span className="flex flex-1 flex-col">
          <span className="text-body font-semibold text-ink">Message Pakalale Help</span>
          <span className="text-body-sm text-ink-muted">The team reads every message</span>
        </span>
        <ChevronRight className="h-5 w-5 flex-none text-ink-muted" aria-hidden />
      </Link>
      {phone && (
        <a href={`tel:${phone}`} className="flex min-h-16 items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3 hover:bg-fill-hover">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-soft text-ink-brand">
            <Icons.call className="h-5 w-5" aria-hidden />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-body font-semibold text-ink">Call us</span>
            <span className="text-body-sm text-ink-muted">{showPhone(phone)}</span>
          </span>
          <ChevronRight className="h-5 w-5 flex-none text-ink-muted" aria-hidden />
        </a>
      )}
    </section>
  );
}

function CategoryNav({ active }: { active?: HelpCategory }) {
  return (
    <nav aria-label="Help topics" className="hidden lg:block">
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {HELP_CATEGORIES.map((c) => {
          const Icon = CATEGORY_ICON[c.key];
          const on = c.key === active;
          return (
            <li key={c.key}>
              <Link href={`/help?topic=${c.key}`} aria-current={on ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-body", on ? "bg-brand-soft font-semibold text-ink-brand" : "text-ink hover:bg-fill-hover")}>
                <Icon className="h-5 w-5" aria-hidden />
                {c.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* ------------------------------------------------------------ help home */

export function HelpHome() {
  const params = useSearchParams();
  const router = useRouter();
  const topic = HELP_CATEGORIES.find((c) => c.key === params.get("topic"))?.key;
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const words = q.split(/\s+/);
    return HELP_ARTICLES.filter((a) => {
      const hay = [a.title, a.intro, a.keywords ?? "", ...(a.steps ?? []).map((s) => `${s.lead} ${s.text}`), ...(a.body ?? [])].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [query]);

  const inTopic = topic ? HELP_ARTICLES.filter((a) => a.category === topic) : null;
  const topicLabel = HELP_CATEGORIES.find((c) => c.key === topic)?.label;

  return (
    <Frame title="Help" back="/">
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)_300px] lg:gap-8">
        <div className="hidden lg:block">
          <h1 className="mb-4 mt-0 text-headline font-bold text-ink">Help centre</h1>
          <CategoryNav active={topic} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <h1 className="m-0 text-headline font-bold text-ink lg:hidden">How can we help?</h1>
          <SearchField label="Search help" placeholder="Search help, for example “pickup code”" value={query} onChange={(e) => setQuery(e.target.value)} />

          {results ? (
            results.length ? (
              <ArticleLinks title={`${results.length} ${results.length === 1 ? "answer" : "answers"}`} slugs={results.map((a) => a.slug)} />
            ) : (
              <EmptyState icon={Icons.search} title="No answers for that yet" action={<Button variant="secondary" href="/contact">Message Pakalale Help</Button>}>
                Try other words, or ask us.
              </EmptyState>
            )
          ) : inTopic ? (
            <>
              <div className="flex items-center gap-2">
                <h2 className="m-0 flex-1 text-title text-ink">{topicLabel}</h2>
                <Button variant="ghost" size="sm" icon={X} onClick={() => router.replace("/help")}>
                  All topics
                </Button>
              </div>
              <ArticleLinks slugs={inTopic.map((a) => a.slug)} />
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 lg:hidden">
                {HELP_CATEGORIES.map((c) => {
                  const Icon = CATEGORY_ICON[c.key];
                  return (
                    <Link key={c.key} href={`/help?topic=${c.key}`} className="flex min-h-14 items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3 text-body font-medium text-ink hover:bg-fill-hover">
                      <Icon className="h-5 w-5 flex-none text-ink-brand" aria-hidden />
                      {c.label}
                    </Link>
                  );
                })}
              </div>
              <ArticleLinks title="Popular questions" slugs={POPULAR} />
              <div className="hidden lg:block">
                <ArticleLinks title="Everything" slugs={HELP_ARTICLES.filter((a) => !POPULAR.includes(a.slug)).map((a) => a.slug)} />
              </div>
            </>
          )}
          <div className="lg:hidden">
            <StillStuck />
          </div>
        </div>
        <aside className="hidden flex-col gap-6 lg:flex">
          <StillStuck />
          <LegalLinks />
        </aside>
      </div>
    </Frame>
  );
}

function LegalLinks() {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 px-1 text-title-sm text-ink">Policies</h2>
      <ul className="m-0 list-none p-0 text-body-sm">
        {[
          ["returns", "Returns and refunds"],
          ["terms", "Terms of use"],
          ["privacy", "Privacy notice"],
        ].map(([slug, label]) => (
          <li key={slug}>
            <Link href={`/legal/${slug}`} className="flex min-h-11 items-center px-1 font-semibold text-ink-brand underline underline-offset-2">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* --------------------------------------------------------------- article */

export function HelpArticleView({ slug }: { slug: string }) {
  const article = articleBySlug(slug);
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);

  if (!article) {
    return (
      <Frame title="Help" back="/help">
        <EmptyState icon={Icons.search} title="That help page isn't here" action={<Button variant="secondary" href="/help">See all help</Button>}>
          It may have moved.
        </EmptyState>
      </Frame>
    );
  }

  const category = HELP_CATEGORIES.find((c) => c.key === article.category)!;
  const vote = async (helpful: boolean) => {
    setAnswer(helpful ? "yes" : "no");
    await fetch(`/api/help/${article.slug}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ helpful }) }).catch(() => null);
  };

  return (
    <Frame title="Help" back="/help">
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)_300px] lg:gap-8">
        <div className="hidden lg:block">
          <h2 className="mb-4 mt-0 text-headline font-bold text-ink">Help centre</h2>
          <CategoryNav active={article.category} />
        </div>
        <article className="flex min-w-0 flex-col gap-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-7">
          <p className="m-0 text-caption text-ink-muted">
            <Link href={`/help?topic=${category.key}`} className="underline-offset-2 hover:underline">
              {category.label}
            </Link>
          </p>
          <h1 className="m-0 text-headline font-bold text-ink">{article.title}</h1>
          <p className="m-0 text-body-lg text-ink">{article.intro}</p>
          {article.steps && (
            <ol className="m-0 flex list-decimal flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface py-4 pl-10 pr-4 text-body text-ink lg:bg-transparent">
              {article.steps.map((s) => (
                <li key={s.lead} className="pl-1">
                  {s.href ? (
                    <Link href={s.href} className="font-semibold text-ink-brand underline underline-offset-2">
                      {s.lead}
                    </Link>
                  ) : (
                    <b>{s.lead}</b>
                  )}{" "}
                  {s.text}
                </li>
              ))}
            </ol>
          )}
          {article.body?.map((p) => (
            <p key={p} className="m-0 text-body text-ink">
              {p}
            </p>
          ))}
          {article.note && (
            <Banner tone="info" icon={Info}>
              {article.note}
            </Banner>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3">
            <span className="text-body text-ink" role="status">
              {answer ? "Thanks for telling us." : "Did this help?"}
            </span>
            {!answer && (
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" icon={ThumbsUp} onClick={() => void vote(true)}>
                  Yes
                </Button>
                <Button variant="secondary" size="sm" icon={ThumbsDown} onClick={() => void vote(false)}>
                  No
                </Button>
              </div>
            )}
            {answer === "no" && (
              <Button variant="secondary" size="sm" href="/contact">
                Message Pakalale Help
              </Button>
            )}
          </div>
          <ArticleLinks title="Related" slugs={article.related} />
        </article>
        <aside className="mt-6 flex flex-col gap-6 lg:mt-0">
          <StillStuck />
          <div className="hidden lg:block">
            <ArticleLinks title="Popular" slugs={POPULAR.filter((s) => s !== article.slug)} />
          </div>
        </aside>
      </div>
    </Frame>
  );
}

/* --------------------------------------------------------------- contact */

const TOPICS = [
  { value: "order", label: "A problem with an order" },
  { value: "shop", label: "A problem with a shop" },
  { value: "account", label: "My account" },
  { value: "selling", label: "Selling on Pakalale" },
  { value: "other", label: "Something else" },
];

export function ContactView() {
  const supportPhone = useSupportPhone();
  const mounted = useHydrated();
  const user = useAuthStore((s) => s.user);
  const pathname = usePathname();
  const [topic, setTopic] = useState("");
  const [orderId, setOrderId] = useState("");
  const [orders, setOrders] = useState<{ id: string; label: string }[] | null>(null);
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useUpload({ folder: "pakalale/help", type: "image" });
  const signedIn = mounted && Boolean(user);

  useEffect(() => {
    if (!signedIn || user?.role !== "customer") return;
    let live = true;
    fetch("/api/help/contact")
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((d) => live && setOrders(d.orders ?? []))
      .catch(() => live && setOrders([]));
    return () => {
      live = false;
    };
  }, [signedIn, user?.role]);

  const send = async () => {
    const found: Record<string, string> = {};
    if (!topic) found.topic = "Choose what it's about";
    if (message.trim().length < 10) found.message = "Tell us a little more";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const res = await fetch("/api/help/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic, orderId: orderId || undefined, message, photo }) }).catch(() => null);
    setBusy(false);
    const result = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      if (result.field) setErrors({ [result.field]: result.error });
      else toast.error(result.error || "Your message didn't send. Try again.");
      return;
    }
    setSent(true);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErrors((e) => ({ ...e, photo: "Use a photo (JPG, PNG or WebP)" }));
    const r = await upload(file);
    if (r?.url) setPhoto(r.url);
    else setErrors((e) => ({ ...e, photo: "The photo didn't upload. Try again." }));
  };

  if (!mounted) {
    return (
      <Frame title="Contact us" back="/help">
        <Skeleton className="h-40 w-full" />
      </Frame>
    );
  }

  if (!signedIn) {
    return (
      <Frame title="Contact us" back="/help">
        <div className="mx-auto max-w-[560px]">
          <EmptyState icon={Icons.messages} title="Sign in to message us" action={<Button variant="primary" href={loginHref(pathname ?? "/contact")}>Sign in</Button>}>
            So we can see your orders and reply to you. Many answers are in Help without signing in.
          </EmptyState>
        </div>
      </Frame>
    );
  }

  if (sent) {
    return (
      <Frame title="Contact us" back="/help">
        <div className="mx-auto max-w-[560px]">
          <EmptyState icon={Icons.success} title="Message sent" action={<Button variant="secondary" href="/help">Back to Help</Button>}>
            The Pakalale team reads every message. We reply in your notifications.
          </EmptyState>
        </div>
      </Frame>
    );
  }

  return (
    <Frame title="Contact us" back="/help">
      <div className="mx-auto flex max-w-[560px] flex-col gap-5 pb-24 lg:pb-0">
        <h1 className="m-0 hidden text-headline font-bold text-ink lg:block">Contact us</h1>
        <p className="m-0 text-body text-ink-muted">
          Tell us what happened. The Pakalale team reads every message and replies in your notifications.
          {supportPhone && (
            <>
              {" "}Or call us on{" "}
              <a href={`tel:${supportPhone}`} className="font-semibold text-ink-brand underline underline-offset-2">
                {showPhone(supportPhone)}
              </a>
              .
            </>
          )}
        </p>
        <SelectField label="What is it about?" value={topic} placeholder="Choose one" options={TOPICS} onChange={(e) => setTopic(e.target.value)} error={errors.topic} />
        {user?.role === "customer" && (topic === "order" || topic === "shop") && (
          orders ? (
            <SelectField label="Which order?" optional value={orderId} placeholder={orders.length ? "Choose an order" : "No orders yet"} disabled={!orders.length} options={orders.map((o) => ({ value: o.id, label: o.label }))} onChange={(e) => setOrderId(e.target.value)} error={errors.order} />
          ) : (
            <Skeleton className="h-[76px] w-full" />
          )
        )}
        <TextArea label="Your message" rows={5} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} error={errors.message} />
        <div className="pk-field">
          <span className="pk-label">
            Photo<span className="pk-opt"> (optional)</span>
          </span>
          {photo ? (
            <div className="relative h-20 w-20 overflow-hidden rounded-[var(--radius-md)] border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element -- a Cloudinary upload, shown as picked */}
              <img src={photo} alt="Your photo" className="h-full w-full object-cover" />
              <button type="button" aria-label="Remove photo" onClick={() => setPhoto(null)} className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center bg-black/50 text-white">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Add a photo" className="flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-line-strong text-ink-muted hover:bg-fill-hover">
              {uploading ? <Skeleton className="h-full w-full" /> : <Camera className="h-6 w-6" aria-hidden />}
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
          {errors.photo && <p className="pk-help pk-help-error m-0" role="alert">{errors.photo}</p>}
        </div>
        <div className="hidden lg:flex lg:justify-end">
          <Button variant="primary" size="lg" loading={busy} onClick={() => void send()} className="min-w-40">
            Send
          </Button>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <Button variant="primary" size="lg" block loading={busy} onClick={() => void send()}>
          Send
        </Button>
      </div>
    </Frame>
  );
}

/* ----------------------------------------------------------------- legal */

export interface PublishedLegal {
  title: string;
  version: number;
  summary: string[];
  body: string;
  publishedAt: string;
}

/** "## Heading" lines and paragraphs: enough for the editor's numbered sections. */
function renderBody(body: string) {
  return body.split(/\n{2,}/).map((block, i) =>
    block.startsWith("## ") ? (
      <h2 key={i} id={`s${i}`} className="mb-0 mt-4 scroll-mt-24 text-title text-ink">
        {block.slice(3)}
      </h2>
    ) : (
      <p key={i} className="m-0 text-body text-ink">
        {block}
      </p>
    )
  );
}

export function LegalView({ page, published, all }: { page: LegalContent; published: PublishedLegal | null; all: { slug: LegalSlug; navLabel: string }[] }) {
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: page.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      /* closed the share sheet */
    }
  };
  const summary = published?.summary.length ? published.summary : page.summary;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Policies" backHref="/help" actions={<Button variant="ghost" size="sm" icon={Share2} onClick={() => void share()} aria-label="Share" className="!px-3"><span className="sr-only">Share</span></Button>} />
      <DesktopBar />
      <nav aria-label="Policies" className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-2 lg:hidden">
        {all.map((p) => (
          <Link key={p.slug} href={`/legal/${p.slug}`} aria-current={p.slug === page.slug ? "page" : undefined} className={cn("flex min-h-11 flex-none items-center border-b-2 px-3 text-body-sm", p.slug === page.slug ? "border-[var(--ink-brand)] font-semibold text-ink-brand" : "border-transparent text-ink-muted")}>
            {p.navLabel.split(" ")[0]}
          </Link>
        ))}
      </nav>
      <div className="mx-auto w-full max-w-[1000px] flex-1 px-4 pb-12 pt-4 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:pt-6">
        <aside className="hidden lg:block">
          <h2 className="mb-2 mt-0 text-body font-semibold text-ink">Policies</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {all.map((p) => (
              <li key={p.slug}>
                <Link href={`/legal/${p.slug}`} aria-current={p.slug === page.slug ? "page" : undefined} className={cn("flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-body", p.slug === page.slug ? "bg-brand-soft font-semibold text-ink-brand" : "text-ink hover:bg-fill-hover")}>
                  {p.navLabel}
                </Link>
              </li>
            ))}
          </ul>
          {!published && (
            <>
              <h2 className="mb-2 mt-6 text-body font-semibold text-ink">On this page</h2>
              <ol className="m-0 flex list-none flex-col gap-1 p-0 text-body-sm">
                {page.sections.map((s, i) => (
                  <li key={s.title}>
                    <a href={`#s${i + 1}`} className="flex min-h-9 items-center px-3 text-ink-muted hover:text-ink">
                      {i + 1}. {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </>
          )}
        </aside>
        <article className="flex min-w-0 flex-col gap-4">
          <h1 className="m-0 text-headline font-bold text-ink lg:text-[36px] lg:leading-[44px]">{published?.title ?? page.title}</h1>
          <p className="m-0 text-caption text-ink-muted">
            {published
              ? `Last changed ${new Date(published.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lusaka" })} · Version ${published.version}`
              : "Draft: not final until Pakalale publishes it"}
          </p>
          <div className="rounded-[var(--radius-lg)] bg-brand-soft p-4">
            <h2 className="m-0 text-body font-semibold text-ink-brand">In short</h2>
            <ul className="mb-0 mt-2 flex list-disc flex-col gap-1 pl-5 text-body text-ink">
              {summary.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          {published
            ? renderBody(published.body)
            : page.sections.map((s, i) => (
                <section key={s.title} id={`s${i + 1}`} className="flex scroll-mt-24 flex-col gap-2">
                  <h2 className="mb-0 mt-2 text-title text-ink">
                    {i + 1}. {s.title}
                  </h2>
                  {s.text?.map((t) => (
                    <p key={t} className="m-0 text-body text-ink">
                      {t}
                    </p>
                  ))}
                  {s.missing && (
                    <p className="m-0 rounded-[var(--radius-md)] border border-dashed border-[var(--warning)] bg-warning-soft p-3 text-body-sm text-ink">
                      <b>Text coming from Pakalale.</b> {s.missing}
                    </p>
                  )}
                </section>
              ))}
        </article>
      </div>
    </div>
  );
}
