"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, ArrowRight, Ban, Download, ExternalLink, Eye, Lock, Search, Star, UserPlus, X, ZoomIn } from "lucide-react";
import { Avatar, Banner, Button, Chip, ChipRow, Dialog, EmptyState, IconButton, ListRowSkeleton, SearchField, SelectField, Skeleton, StatusPill, TextArea, TextField } from "@/components/pk";
import { Icons } from "@/components/icons";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission, ADMIN_ROLE_LABELS, type AdminSubRole } from "@/lib/adminPermissions";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------- helpers */

const tz = { timeZone: "Africa/Lusaka" } as const;
function when(iso: string) {
  const d = new Date(iso);
  const today = new Date().toLocaleDateString("en-GB", tz);
  const time = d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toLocaleDateString("en-GB", tz) === today) return `Today ${time}`;
  return d.toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit", hour12: false });

function useAdminRole() {
  const role = useAuthStore((s) => s.user?.adminRole) as AdminSubRole | undefined;
  return role || "super_admin";
}

function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        if (!live) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [url, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { data, setData, failed, reload };
}

function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-10 pt-4 lg:px-6 lg:pt-6">{children}</div>;
}

function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState icon={Icons.error} title={`${what} didn't load`} action={<Button variant="primary" onClick={onRetry}>Try again</Button>}>
      Check your connection and try again.
    </EmptyState>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <ListRowSkeleton />
      <ListRowSkeleton />
      <ListRowSkeleton />
    </div>
  );
}

/** A masked number with Show: the full number is fetched (and logged) only when asked. */
function PhoneReveal({ masked, url }: { masked: string | null; url: string }) {
  const [full, setFull] = useState<string | null>(null);
  if (!masked) return <span className="text-ink-muted">None saved</span>;
  if (full)
    return (
      <a href={`tel:${full}`} className="font-medium text-ink-brand underline underline-offset-2">
        {full}
      </a>
    );
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-mono text-ink">{masked}</span>
      <button
        type="button"
        className="min-h-9 text-body-sm font-semibold text-ink-brand underline underline-offset-2"
        onClick={async () => {
          const res = await fetch(url, { method: "POST" }).catch(() => null);
          const d = res ? await res.json().catch(() => ({})) : {};
          if (res?.ok && d.phone) setFull(d.phone);
          else toast.error(d.error || "Couldn't show the number");
        }}
      >
        Show
      </button>
    </span>
  );
}

/** One call to the existing admin actions on shops (verify, reject, requestInfo, suspend, reinstate). */
async function shopAction(shopId: string, action: string, reason?: string) {
  const res = await fetch("/api/admin/shops", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shopId, action, reason }) }).catch(() => null);
  const d = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) throw new Error(d.error || "That didn't work. Try again.");
  window.dispatchEvent(new Event("admin-alerts-refresh"));
}

function ReasonDialog({
  open,
  title,
  description,
  label,
  help,
  confirm,
  danger,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  label: string;
  help: string;
  confirm: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={description}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            loading={busy}
            disabled={reason.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reason.trim());
                setReason("");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "That didn't work.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <TextArea label={label} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} help={help} />
    </Dialog>
  );
}

/* --------------------------------------------------------- verify queue */

type VerifyFilter = "waiting" | "info" | "approved" | "rejected";
interface QueueShop {
  id: string;
  name: string;
  logo: string | null;
  owner: string;
  market: string | null;
  sentAt: string;
  photos: number;
  legacy: boolean;
  infoRequested: boolean;
}

export function VerifyQueue() {
  const params = useSearchParams();
  const router = useRouter();
  const filter = ((["waiting", "info", "approved", "rejected"] as VerifyFilter[]).find((f) => f === params.get("filter")) ?? "waiting") as VerifyFilter;
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);
  const { data, failed, reload } = useLoad<{ shops: QueueShop[]; counts: Record<VerifyFilter, number> }>(`/api/admin/verify?${new URLSearchParams({ filter, ...(query.trim() ? { q: query.trim() } : {}) })}`);
  const labels: Record<VerifyFilter, string> = { waiting: "Waiting", info: "Needs a new photo", approved: "Approved", rejected: "Turned down" };

  return (
    <Page>
      <div>
        <h1 className="m-0 text-headline font-bold text-ink">Shops to verify</h1>
        <p className="mb-0 mt-1 text-body text-ink-muted">Oldest first.</p>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow label="Show" className="min-w-0 flex-1">
          {(Object.keys(labels) as VerifyFilter[]).map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => router.replace(f === "waiting" ? "/admin/verify" : `/admin/verify?filter=${f}`, { scroll: false })}>
              {labels[f]}
              {data && (f === "waiting" || f === "info") ? ` (${data.counts[f]})` : ""}
            </Chip>
          ))}
        </ChipRow>
        <SearchField label="Search shops" placeholder="Search shop or owner" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-72" />
      </div>
      {failed ? (
        <Failed what="The queue" onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.shops.length === 0 ? (
        <EmptyState icon={Icons.verified} title={filter === "waiting" ? "No shops waiting" : "Nothing here"}>
          {filter === "waiting" ? "When a shop sends its photos, it shows here." : "Shops show here once decided."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
          <table className="w-full min-w-[720px] text-body-sm">
            <thead className="bg-fill-muted text-caption text-ink-muted">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Shop</th>
                <th className="px-4 py-3 text-left font-medium">Owner</th>
                <th className="px-4 py-3 text-left font-medium">Market</th>
                <th className="px-4 py-3 text-left font-medium">Sent</th>
                <th className="px-4 py-3 text-left font-medium">Photos</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Review</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.shops.map((s, i) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <Avatar name={s.name} src={s.logo} kind="shop" size="md" />
                      <span className="flex flex-col">
                        <span className="font-semibold text-ink">{s.name}</span>
                        <span className="text-caption text-ink-muted">{s.infoRequested ? "Needs a new photo" : filter === "approved" ? "Verified" : filter === "rejected" ? "Turned down" : "Pending"}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink">{s.owner}</td>
                  <td className="px-4 py-3 text-ink">{s.market ?? "—"}</td>
                  <td className="px-4 py-3 text-ink">{when(s.sentAt)}</td>
                  <td className="px-4 py-3 text-ink">{s.legacy ? "Older papers" : `${s.photos} of 4`}</td>
                  <td className="px-4 py-2 text-right">
                    <Button size="sm" variant={filter === "waiting" && i === 0 ? "primary" : "secondary"} href={`/admin/verify/${s.id}`}>
                      {filter === "waiting" || filter === "info" ? "Review" : "Open"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

/* --------------------------------------------------------- verify review */

interface Review {
  id: string;
  name: string;
  status: string;
  openedAt: string;
  owner: { id: string; name: string; phone: string | null };
  market: string | null;
  hasPin: boolean;
  products: number;
  orders: number;
  reports: number;
  photos: { key: string; label: string; url: string | null }[];
  message: string | null;
  history: { action: string; note: string | null; by: string | null; at: string }[];
  queue: { position: number | null; total: number; next: string | null };
}

export function VerifyReview({ shopId }: { shopId: string }) {
  const router = useRouter();
  const role = useAdminRole();
  const canDecide = hasAdminPermission(role, "shops:write");
  const { data, failed, reload } = useLoad<Review>(`/api/admin/verify/${shopId}`);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [dialog, setDialog] = useState<"info" | "reject" | null>(null);
  const [busy, setBusy] = useState(false);

  if (failed) return <Page><Failed what="This shop" onRetry={reload} /></Page>;
  if (!data)
    return (
      <Page>
        <Skeleton className="h-8 w-60" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-[420px] w-full" />
          <Skeleton className="h-[420px] w-full" />
        </div>
      </Page>
    );

  const items = [
    "Name on the NRC matches the owner's name",
    "NRC photos are clear and all 4 corners show",
    "The sign in the photo matches the shop's name",
    ...(data.hasPin ? [`The map pin is inside ${data.market?.split(",")[0] ?? "the market"}`] : []),
    "The owner in the shop matches the NRC photo",
  ];
  const allChecked = items.every((t) => checks[t]);
  const pending = data.status === "Pending";
  const goNext = () => router.push(data.queue.next ? `/admin/verify/${data.queue.next}` : "/admin/verify");

  const decide = async (action: "verify" | "requestInfo" | "reject", reason?: string) => {
    setBusy(true);
    try {
      await shopAction(data.id, action, reason);
      toast.success(action === "verify" ? `${data.name} is verified. The owner was told.` : action === "reject" ? `${data.name} was turned down. The owner was told why.` : `Asked ${data.name} for a new photo.`);
      setDialog(null);
      goNext();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };

  const actions = pending && canDecide && (
    <>
      <Button variant="secondary" onClick={() => setDialog("info")} className="flex-1">
        Ask for a new photo
      </Button>
      <Button variant="danger-quiet" onClick={() => setDialog("reject")} className="flex-1">
        Turn down
      </Button>
    </>
  );

  return (
    <Page>
      <Link href="/admin/verify" className="inline-flex min-h-11 items-center gap-1.5 self-start text-body-sm font-semibold text-ink-brand">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Shops to verify
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">{data.name}</h1>
          <p className="mb-0 mt-1 text-body text-ink-muted">
            {data.history[0] ? `Sent ${when(data.history[0].at)}` : `Opened ${dateOnly(data.openedAt)}`}
            {data.queue.position ? ` · ${data.queue.position} of ${data.queue.total} waiting` : ""}
          </p>
        </div>
        {data.queue.next && (
          <Button variant="secondary" icon={ArrowRight} href={`/admin/verify/${data.queue.next}`}>
            Next shop
          </Button>
        )}
      </div>
      {data.message && !pending && <Banner tone="info">Last message to the owner: {data.message}</Banner>}
      {data.status === "Pending" && data.message && <Banner tone="warning">Asked for: {data.message}</Banner>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 lg:p-5">
          <h2 className="m-0 text-title-sm text-ink">Papers and photos</h2>
          <div className="grid grid-cols-2 gap-3">
            {data.photos.map((p) => {
              const isPdf = p.url ? p.url.toLowerCase().includes(".pdf") : false;
              return (
              <figure key={p.key} className="m-0 flex flex-col gap-1.5">
                {p.url ? (
                  isPdf ? (
                    <a href={p.url} target="_blank" rel="noreferrer" className="flex aspect-[4/3] items-center justify-center rounded-[var(--radius-md)] bg-fill-muted text-body-sm font-semibold text-ink-brand">
                      Open PDF
                    </a>
                  ) : (
                    <a href={p.url} target="_blank" rel="noreferrer" className="block aspect-[4/3] overflow-hidden rounded-[var(--radius-md)] bg-fill-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private papers through the documents proxy, never optimised or cached */}
                      <img src={p.url} alt={p.label} className="h-full w-full object-cover" />
                    </a>
                  )
                ) : (
                  <span className="flex aspect-[4/3] items-center justify-center rounded-[var(--radius-md)] bg-fill-muted text-body-sm text-ink-muted">Not sent</span>
                )}
                <figcaption className="flex items-center justify-between gap-2 text-body-sm text-ink">
                  {p.label}
                  {p.url && (
                    <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 font-semibold text-ink-brand">
                      <ZoomIn className="h-4 w-4" aria-hidden />
                      {isPdf ? "Open" : "Zoom"}
                    </a>
                  )}
                </figcaption>
              </figure>
              );
            })}
          </div>
          <p className="m-0 flex items-start gap-2 text-caption text-ink-muted">
            <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
            You opened these papers at {timeOnly(data.openedAt)}. This is recorded in the audit log.
          </p>
        </section>

        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="m-0 text-title-sm text-ink">Shop</h2>
            {[
              ["Owner", data.owner.name],
              ["Phone", <PhoneReveal key="p" masked={data.owner.phone} url={`/api/admin/shops/${data.id}/phone`} />],
              ["Market", data.market ?? "Not set"],
              ["Shop opened", dateOnly(data.openedAt)],
              ["Products", data.products],
              ["Orders so far", `${data.orders} · ${data.reports ? `${data.reports} ${data.reports === 1 ? "report" : "reports"}` : "no reports"}`],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex items-center justify-between gap-3 text-body-sm">
                <span className="text-ink-muted">{k}</span>
                <span className="text-right text-ink">{v}</span>
              </div>
            ))}
            <Link href={`/admin/shops/${data.id}`} className="mt-1 text-body-sm font-semibold text-ink-brand underline underline-offset-2">
              Open the shop&apos;s admin page
            </Link>
          </section>

          {pending && (
            <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
              <h2 className="m-0 text-title-sm text-ink">Check each one</h2>
              {items.map((t) => (
                <label key={t} className="pk-check">
                  <input type="checkbox" checked={Boolean(checks[t])} onChange={(e) => setChecks((c) => ({ ...c, [t]: e.target.checked }))} />
                  <span>{t}</span>
                </label>
              ))}
            </section>
          )}

          {pending && canDecide && (
            <section className="hidden flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 lg:flex">
              <div className="flex gap-2">{actions}</div>
              <Button variant="primary" size="lg" block icon={Icons.verified} loading={busy} disabled={!allChecked} onClick={() => void decide("verify")}>
                Approve and give the blue tick
              </Button>
              <p className="m-0 text-caption text-ink-muted">{allChecked ? "The owner gets a notification either way." : "Tick every check to approve. If you turn it down, say which photo and why."}</p>
            </section>
          )}
          {!pending && (
            <Banner tone={data.status === "Verified" ? "success" : "plain"}>
              {data.status === "Verified" ? "This shop is verified." : data.status === "Rejected" ? "This shop was turned down." : `Status: ${data.status}`}
            </Banner>
          )}
        </div>
      </div>

      {pending && canDecide && (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex gap-2 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => setDialog("info")}>
            New photo
          </Button>
          <Button variant="primary" size="lg" className="flex-1" icon={Icons.verified} loading={busy} disabled={!allChecked} onClick={() => void decide("verify")}>
            Approve
          </Button>
        </div>
      )}

      <ReasonDialog
        open={dialog === "info"}
        title="Ask for a new photo"
        description="The owner sees this and sends the photos again."
        label="Which photo, and why?"
        help="For example: The NRC back is blurry. Take it again in good light."
        confirm="Send"
        onClose={() => setDialog(null)}
        onConfirm={(r) => decide("requestInfo", r)}
      />
      <ReasonDialog
        open={dialog === "reject"}
        title={`Turn down ${data.name}?`}
        description="The owner is told why and can send new photos."
        label="Why?"
        help="Say which photo and what's wrong."
        confirm="Turn down"
        danger
        onClose={() => setDialog(null)}
        onConfirm={(r) => decide("reject", r)}
      />
    </Page>
  );
}

/* ----------------------------------------------------------------- shops */

type ShopFilter = "all" | "verified" | "pending" | "not_verified" | "suspended";
interface ShopRow {
  id: string;
  name: string;
  logo: string | null;
  owner: string;
  market: string | null;
  status: string;
  products: number;
  orders30: number;
  rating: number | null;
}

function ShopStatus({ status }: { status: string }) {
  if (status === "Verified") return <StatusPill tone="success" icon={Icons.verified}>Verified</StatusPill>;
  if (status === "Pending") return <StatusPill tone="warning">Pending</StatusPill>;
  if (status === "Suspended") return <StatusPill tone="danger">Suspended</StatusPill>;
  return <StatusPill tone="neutral">Not verified</StatusPill>;
}

export function ShopsAdminList() {
  const params = useSearchParams();
  const router = useRouter();
  const filter = ((["all", "verified", "pending", "not_verified", "suspended"] as ShopFilter[]).find((f) => f === params.get("filter")) ?? "all") as ShopFilter;
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);
  const qs = new URLSearchParams({ filter, ...(query.trim() ? { q: query.trim() } : {}) });
  const { data, failed, reload } = useLoad<{ shops: ShopRow[]; counts: Record<ShopFilter, number>; markets: number }>(`/api/admin/shops/list?${qs}`);
  const labels: Record<ShopFilter, string> = { all: "All", verified: "Verified", pending: "Pending", not_verified: "Not verified", suspended: "Suspended" };

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">Shops</h1>
          {data && (
            <p className="mb-0 mt-1 text-body text-ink-muted">
              {data.counts.all} shops in {data.markets} {data.markets === 1 ? "market" : "markets"}
            </p>
          )}
        </div>
        <Button variant="ghost" icon={Download} href={`/api/admin/shops/list?${qs}&format=csv`} className="text-ink-brand">
          Export
        </Button>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow label="Show" className="min-w-0 flex-1">
          {(Object.keys(labels) as ShopFilter[]).map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => router.replace(f === "all" ? "/admin/shops" : `/admin/shops?filter=${f}`, { scroll: false })}>
              {labels[f]}
              {data ? ` (${data.counts[f]})` : ""}
            </Chip>
          ))}
        </ChipRow>
        <SearchField label="Search shops" placeholder="Search shop, owner or phone" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-72" />
      </div>
      {failed ? (
        <Failed what="Shops" onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.shops.length === 0 ? (
        <EmptyState icon={query ? Search : Icons.shop} title={query ? "No shops match" : "No shops here"}>
          {query ? "Try the shop's name, the owner's name or part of a phone number." : "Shops show here once they open."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
          <table className="w-full min-w-[820px] text-body-sm">
            <thead className="bg-fill-muted text-caption text-ink-muted">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Shop</th>
                <th className="px-4 py-3 text-left font-medium">Owner</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Products</th>
                <th className="px-4 py-3 text-right font-medium">Orders, 30 days</th>
                <th className="px-4 py-3 text-right font-medium">Rating</th>
                <th className="px-2 py-3">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.shops.map((s) => (
                <tr key={s.id} className="cursor-pointer border-t border-line hover:bg-fill-hover" onClick={() => router.push(`/admin/shops/${s.id}`)}>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <Avatar name={s.name} src={s.logo} kind="shop" size="md" />
                      <span className="flex flex-col">
                        <Link href={`/admin/shops/${s.id}`} className="font-semibold text-ink" onClick={(e) => e.stopPropagation()}>
                          {s.name}
                        </Link>
                        <span className="text-caption text-ink-muted">{s.market ?? "No market"}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink">{s.owner}</td>
                  <td className="px-4 py-3">
                    <ShopStatus status={s.status} />
                  </td>
                  <td className="px-4 py-3 text-right text-ink">{s.products}</td>
                  <td className="px-4 py-3 text-right text-ink">{s.orders30}</td>
                  <td className="px-4 py-3 text-right text-ink">
                    {s.rating == null ? (
                      <span className="text-ink-muted">None</span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-4 w-4 fill-[#ffb800] text-[#ffb800]" aria-hidden />
                        {s.rating.toFixed(1)}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-3 text-ink-muted">
                    <Icons.open className="h-5 w-5" aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

/* ------------------------------------------------------- one shop (admin) */

interface ShopAdminData {
  id: string;
  name: string;
  logo: string | null;
  status: string;
  openedAt: string;
  owner: { id: string; name: string };
  phone: string | null;
  market: string | null;
  suspended: { since: string | null; reason: string | null } | null;
  stats: { products: number; orders30: number; reports: number; rating: number | null; reviews: number };
  reports: { id: string; text: string; from: string; at: string; open: boolean; dispute: boolean }[];
  history: { id: string; title: string; note: string | null; at: string }[];
}

export function ShopAdminView({ shopId }: { shopId: string }) {
  const role = useAdminRole();
  const canWrite = hasAdminPermission(role, "shops:write");
  const { data, setData, failed, reload } = useLoad<ShopAdminData>(`/api/admin/shops/${shopId}`);
  const [suspending, setSuspending] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  if (failed) return <Page><Failed what="This shop" onRetry={reload} /></Page>;
  if (!data)
    return (
      <Page>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </Page>
    );

  const lift = async () => {
    try {
      await shopAction(data.id, "reinstate");
      toast.success("Suspension lifted. The owner was told.");
      reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work.");
    }
  };

  const addNote = async () => {
    setSaving(true);
    const res = await fetch(`/api/admin/shops/${data.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }) }).catch(() => null);
    setSaving(false);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return toast.error(d.error || "The note didn't save.");
    setData(d);
    setNote("");
  };

  return (
    <Page>
      <Link href="/admin/shops" className="inline-flex min-h-11 items-center gap-1.5 self-start text-body-sm font-semibold text-ink-brand">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Shops
      </Link>
      <section className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4 lg:flex-row lg:items-center lg:p-5">
        <Avatar name={data.name} src={data.logo} kind="shop" size="xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 flex flex-wrap items-center gap-2 text-headline font-bold text-ink">
            {data.name}
            <ShopStatus status={data.status} />
          </h1>
          <p className="m-0 flex flex-wrap items-center gap-x-2 text-body-sm text-ink-muted">
            <span>{data.owner.name}</span>·
            <PhoneReveal masked={data.phone} url={`/api/admin/shops/${data.id}/phone`} />·<span>{data.market ?? "No market"}</span>·<span>Opened {dateOnly(data.openedAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" icon={ExternalLink} href={`/s/${data.id}`} external className="text-ink-brand">
            View as buyer
          </Button>
          {data.status === "Pending" && (
            <Button variant="secondary" href={`/admin/verify/${data.id}`}>
              Review papers
            </Button>
          )}
          {canWrite &&
            (data.suspended ? (
              <Button variant="secondary" onClick={() => void lift()}>
                Lift suspension
              </Button>
            ) : (
              <Button variant="danger-quiet" icon={Ban} onClick={() => setSuspending(true)}>
                Suspend
              </Button>
            ))}
        </div>
      </section>

      {data.suspended && (
        <Banner tone="danger" icon={Ban} title={`Suspended${data.suspended.since ? ` since ${dateOnly(data.suspended.since)}` : ""}`}>
          {data.suspended.reason ? `${data.suspended.reason}. ` : ""}Buyers can&apos;t see the shop or order from it.
        </Banner>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Products", data.stats.products, ""],
              ["Orders", data.stats.orders30, "30 days"],
              ["Reports", data.stats.reports, "all time"],
              ["Rating", data.stats.rating == null ? "None" : data.stats.rating.toFixed(1), `${data.stats.reviews} ${data.stats.reviews === 1 ? "review" : "reviews"}`],
            ].map(([k, v, n]) => (
              <div key={String(k)} className="flex flex-col gap-0.5 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3">
                <span className="text-body-sm text-ink-muted">{k}</span>
                <span className="text-title font-bold text-ink">{v}</span>
                {n && <span className="text-caption text-ink-muted">{n}</span>}
              </div>
            ))}
          </div>
          <section className="flex flex-col rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="m-0 pb-2 text-title-sm text-ink">Reports</h2>
            {data.reports.length === 0 ? (
              <p className="m-0 text-body-sm text-ink-muted">No reports about this shop.</p>
            ) : (
              data.reports.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-3 border-t border-line py-3 text-body-sm first:border-t-0">
                  <span className="text-ink">
                    &ldquo;{r.text}&rdquo;, from {r.from}
                    {r.open && <StatusPill tone="warning" className="ml-2">Open</StatusPill>}
                    {r.dispute && <StatusPill tone="danger" className="ml-2">Dispute</StatusPill>}
                  </span>
                  <span className="flex-none text-caption text-ink-muted">{dateOnly(r.at)}</span>
                </div>
              ))
            )}
          </section>
        </div>
        <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <h2 className="m-0 text-title-sm text-ink">Notes and history</h2>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {data.history.map((h) => (
              <li key={h.id} className="flex gap-3">
                <span className="mt-2 h-2 w-2 flex-none rounded-full bg-line-strong" aria-hidden />
                <span className="flex flex-col">
                  <span className="text-body-sm font-semibold text-ink">{h.title}</span>
                  <span className="text-caption text-ink-muted">
                    {dateOnly(h.at)}, {timeOnly(h.at)}
                  </span>
                  {h.note && <span className="text-body-sm text-ink">{h.note}</span>}
                </span>
              </li>
            ))}
          </ol>
          {canWrite && (
            <>
              <TextArea label="Add a note for the team" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} help="Only the team sees notes." />
              <Button variant="secondary" size="sm" loading={saving} disabled={note.trim().length < 3} onClick={() => void addNote()} className="self-end">
                Save note
              </Button>
            </>
          )}
        </section>
      </div>

      <ReasonDialog
        open={suspending}
        title={`Suspend ${data.name}?`}
        description="Buyers can't see the shop or order from it until you lift it. The owner is told why."
        label="Why?"
        help="Shown to the owner."
        confirm="Suspend"
        danger
        onClose={() => setSuspending(false)}
        onConfirm={async (r) => {
          await shopAction(data.id, "suspend", r);
          toast.success(`${data.name} is suspended.`);
          setSuspending(false);
          reload();
        }}
      />
    </Page>
  );
}

/* ----------------------------------------------------------------- users */

type PeopleFilter = "everyone" | "buyers" | "owners" | "admins" | "suspended";
interface PersonRow {
  id: string;
  name: string;
  avatar: string | null;
  phone: string | null;
  role: "buyer" | "shop_owner" | "admin";
  suspended: boolean;
  market: string | null;
  joined: string;
}
interface Person {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  phone: string | null;
  role: "buyer" | "shop_owner" | "admin";
  adminRole: string | null;
  suspended: { reason: string | null } | null;
  emailConfirmed: boolean;
  market: string | null;
  joined: string;
  lastActive: string;
  shop: { id: string; name: string; status: string } | null;
  numbers: { collected: number; cancelled: number; reportsMade: number; reportsAgainst: number };
  lastOrders: { id: string; ref: string; shop: string; status: string }[];
  canDelete: boolean;
  history: { action: string; by: string; at: string }[];
}

const ROLE_WORD = { buyer: "Buyer", shop_owner: "Shop owner", admin: "Admin" } as const;
const ADMIN_DB_TO_API: Record<string, AdminSubRole> = { SuperAdmin: "super_admin", FinanceAdmin: "finance_admin", VerificationOfficer: "verification_officer", SupportAdmin: "support_admin" };

async function userAction(targetUserId: string, action: string, value?: string, reason?: string) {
  const res = await fetch("/api/admin/users", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUserId, action, value, reason }) }).catch(() => null);
  const d = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) throw new Error(d.error || "That didn't work. Try again.");
}

export function PeopleAdmin() {
  const params = useSearchParams();
  const router = useRouter();
  const role = useAdminRole();
  const canRoles = hasAdminPermission(role, "users:roles");
  const filter = ((["everyone", "buyers", "owners", "admins", "suspended"] as PeopleFilter[]).find((f) => f === params.get("filter")) ?? "everyone") as PeopleFilter;
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(params.get("id"));
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(q);
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [q]);
  const { data, failed, reload } = useLoad<{ people: PersonRow[]; total: number; page: number; totalPages: number; counts: Record<PeopleFilter, number>; runShops: number }>(
    `/api/admin/people?${new URLSearchParams({ filter, page: String(page), ...(query.trim() ? { q: query.trim() } : {}) })}`
  );
  const labels: Record<PeopleFilter, string> = { everyone: "Everyone", buyers: "Buyers", owners: "Shop owners", admins: "Admins", suspended: "Suspended" };

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">Users</h1>
          {data && (
            <p className="mb-0 mt-1 text-body text-ink-muted">
              {data.counts.everyone} people · {data.runShops} run a shop
            </p>
          )}
        </div>
        {canRoles && filter === "admins" && (
          <Button variant="secondary" icon={UserPlus} onClick={() => setAdding(true)}>
            Add an admin
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow label="Show" className="min-w-0 flex-1">
          {(Object.keys(labels) as PeopleFilter[]).map((f) => (
            <Chip
              key={f}
              selected={filter === f}
              onClick={() => {
                setPage(1);
                router.replace(f === "everyone" ? "/admin/users" : `/admin/users?filter=${f}`, { scroll: false });
              }}
            >
              {labels[f]}
              {data && f === "suspended" ? ` (${data.counts.suspended})` : ""}
            </Chip>
          ))}
        </ChipRow>
        <SearchField label="Search people" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-72" />
      </div>
      {failed ? (
        <Failed what="People" onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.people.length === 0 ? (
        <EmptyState icon={query ? Search : Icons.users} title={query ? "Nobody matches" : "Nobody here"}>
          {query ? "Try a name, an email or part of a phone number." : "People show here once they sign up."}
        </EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
            <table className="w-full min-w-[680px] text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Name</th>
                  <th className="px-4 py-3 text-left font-medium">Phone</th>
                  <th className="px-4 py-3 text-left font-medium">Role</th>
                  <th className="px-4 py-3 text-left font-medium">Market</th>
                  <th className="px-4 py-3 text-left font-medium">Joined</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id} className={cn("cursor-pointer border-t border-line hover:bg-fill-hover", open === p.id && "bg-brand-soft")} onClick={() => setOpen(p.id)}>
                    <td className="px-4 py-3">
                      <button type="button" className="flex items-center gap-3 text-left" onClick={() => setOpen(p.id)}>
                        <Avatar name={p.name} src={p.avatar} size="md" />
                        <span className="font-medium text-ink">{p.name}</span>
                        {p.suspended && <StatusPill tone="danger">Suspended</StatusPill>}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">{p.phone ?? <span className="font-sans text-ink-muted">None</span>}</td>
                    <td className="px-4 py-3 text-ink">{ROLE_WORD[p.role]}</td>
                    <td className="px-4 py-3 text-ink">{p.market ?? "—"}</td>
                    <td className="px-4 py-3 text-ink">{dateOnly(p.joined)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
                Newer
              </Button>
              <span className="text-body-sm text-ink-muted">
                Page {data.page} of {data.totalPages}
              </span>
              <Button variant="secondary" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((n) => n + 1)}>
                Older
              </Button>
            </div>
          )}
        </>
      )}
      {open && <PersonPanel id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {adding && <AddAdmin onClose={() => setAdding(false)} onAdded={reload} />}
    </Page>
  );
}

function PersonPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const role = useAdminRole();
  const me = useAuthStore((s) => s.user?.id);
  const canWrite = hasAdminPermission(role, "users:write");
  const canRoles = hasAdminPermission(role, "users:roles");
  const { data, failed, reload } = useLoad<Person>(`/api/admin/people/${id}`);
  const [dialog, setDialog] = useState<"suspend" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const act = async (action: string, value?: string, reason?: string, done?: string) => {
    setBusy(true);
    try {
      await userAction(id, action, value, reason);
      if (done) toast.success(done);
      setDialog(null);
      onChanged();
      if (action === "delete") onClose();
      else reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };

  const self = data?.id === me;

  return (
    <>
      <div className="fixed inset-0 z-[var(--z-overlay,60)] bg-[var(--scrim)]" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={data?.name ?? "Person"} className="fixed inset-y-0 right-0 z-[calc(var(--z-overlay,60)+1)] flex w-full max-w-[440px] flex-col gap-4 overflow-y-auto bg-surface p-5 shadow-lg">
        <div className="flex items-start gap-3">
          {data ? <Avatar name={data.name} src={data.avatar} size="lg" /> : <Skeleton className="h-10 w-10 rounded-full" />}
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-title-sm text-ink">{data?.name ?? "Loading…"}</span>
            {data && (
              <span className="text-caption text-ink-muted">
                {data.role === "admin" && data.adminRole ? ADMIN_ROLE_LABELS[ADMIN_DB_TO_API[data.adminRole]] ?? "Admin" : ROLE_WORD[data.role]} · joined {new Date(data.joined).toLocaleDateString("en-GB", { ...tz, month: "short", year: "numeric" })}
              </span>
            )}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        {failed ? (
          <Failed what="This person" onRetry={reload} />
        ) : !data ? (
          <Loading />
        ) : (
          <>
            {data.suspended && <Banner tone="danger" title="Suspended">{data.suspended.reason ?? "No reason saved."}</Banner>}
            <dl className="m-0 flex flex-col gap-2 text-body-sm">
              {[
                ["Email", <span key="e" className="break-all">{data.email}{data.emailConfirmed ? "" : " (not confirmed)"}</span>],
                ["Phone", <PhoneReveal key="p" masked={data.phone} url={`/api/admin/people/${data.id}/phone`} />],
                ["Nearest market", data.market ?? "—"],
                ...(data.shop ? [["Shop", <Link key="s" href={`/admin/shops/${data.shop.id}`} className="font-semibold text-ink-brand underline underline-offset-2">{data.shop.name}</Link>]] : []),
                ["Orders collected", data.numbers.collected],
                ["Cancelled", data.numbers.cancelled],
                ["Reports made", data.numbers.reportsMade],
                ["Reports against", data.numbers.reportsAgainst],
                ["Last active", `${dateOnly(data.lastActive)}, ${timeOnly(data.lastActive)}`],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex items-start justify-between gap-3">
                  <dt className="text-ink-muted">{k}</dt>
                  <dd className="m-0 text-right text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            {data.lastOrders.length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="m-0 text-body font-semibold text-ink">Last orders</h3>
                {data.lastOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-3 text-body-sm">
                    <span className="text-ink">
                      {o.ref} · {o.shop}
                    </span>
                    <span className="text-caption text-ink-muted">{o.status}</span>
                  </div>
                ))}
              </section>
            )}
            {canRoles && !self && (
              <section className="flex flex-col gap-2">
                <h3 className="m-0 text-body font-semibold text-ink">Role</h3>
                {data.role === "admin" ? (
                  <>
                    <SelectField
                      label="Admin role"
                      value={data.adminRole ? ADMIN_DB_TO_API[data.adminRole] ?? "" : ""}
                      options={(Object.keys(ADMIN_ROLE_LABELS) as AdminSubRole[]).map((r) => ({ value: r, label: ADMIN_ROLE_LABELS[r] }))}
                      onChange={(e) => void act("setAdminRole", e.target.value, undefined, "Admin role changed")}
                    />
                    <Button variant="danger-quiet" size="sm" className="self-start" onClick={() => void act("removeAdmin", undefined, undefined, "No longer an admin")}>
                      Remove from the team
                    </Button>
                  </>
                ) : (
                  <SelectField
                    label="Account type"
                    value={data.role === "buyer" ? "customer" : "shop_owner"}
                    options={[
                      { value: "customer", label: "Buyer" },
                      { value: "shop_owner", label: "Shop owner" },
                    ]}
                    onChange={(e) => void act("setRole", e.target.value, undefined, "Account type changed")}
                  />
                )}
              </section>
            )}
            {data.history.length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="m-0 text-body font-semibold text-ink">Team history</h3>
                {data.history.map((h, i) => (
                  <p key={i} className="m-0 text-caption text-ink-muted">
                    {h.action.replace(/[._]/g, " ")} by {h.by}, {dateOnly(h.at)}
                  </p>
                ))}
              </section>
            )}
            {canWrite && !self && (
              <div className="mt-auto flex flex-col gap-2 pt-2">
                {data.suspended ? (
                  <Button variant="secondary" block loading={busy} onClick={() => void act("reactivate", undefined, undefined, "Account active again")}>
                    Lift suspension
                  </Button>
                ) : (
                  <Button variant="danger-quiet" block icon={Ban} onClick={() => setDialog("suspend")}>
                    Suspend
                  </Button>
                )}
                {data.canDelete && data.role !== "admin" && (
                  <Button variant="ghost" block className="text-danger" onClick={() => setDialog("delete")}>
                    Delete account
                  </Button>
                )}
                <p className="m-0 text-caption text-ink-muted">
                  <Eye className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
                  Phone numbers show in full only after you tap Show, and that is recorded.
                </p>
              </div>
            )}
          </>
        )}
      </aside>
      {data && (
        <>
          <ReasonDialog
            open={dialog === "suspend"}
            title={`Suspend ${data.name}?`}
            description="They can't sign in until you lift it."
            label="Why?"
            help="Kept with the account and shown to the team."
            confirm="Suspend"
            danger
            onClose={() => setDialog(null)}
            onConfirm={(r) => act("suspend", undefined, r, `${data.name} is suspended`)}
          />
          <Dialog
            open={dialog === "delete"}
            onOpenChange={(o) => !o && setDialog(null)}
            title={`Delete ${data.name}'s account?`}
            description="They have no orders, reviews or messages. This can't be undone."
            actions={
              <>
                <Button variant="secondary" onClick={() => setDialog(null)}>
                  Keep
                </Button>
                <Button variant="danger" loading={busy} onClick={() => void act("delete", undefined, undefined, "Account deleted")}>
                  Delete
                </Button>
              </>
            }
          />
        </>
      )}
    </>
  );
}

export function AddAdmin({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [adminRole, setAdminRole] = useState<AdminSubRole>("support_admin");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const res = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, firstName, lastName, password, adminRole }) }).catch(() => null);
    setBusy(false);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return toast.error(d.error || "Couldn't add them.");
    toast.success("Added to the team");
    onAdded();
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add an admin"
      description="Someone with an account becomes an admin. For someone new, add their name and a first password they change later."
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} disabled={!email.includes("@")} onClick={() => void add()}>
            Add
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <SelectField label="Role" value={adminRole} options={(Object.keys(ADMIN_ROLE_LABELS) as AdminSubRole[]).map((r) => ({ value: r, label: ADMIN_ROLE_LABELS[r] }))} onChange={(e) => setAdminRole(e.target.value as AdminSubRole)} />
        <TextField label="First name" optional value={firstName} onChange={(e) => setFirstName(e.target.value)} help="Only for someone without an account." />
        <TextField label="Last name" optional value={lastName} onChange={(e) => setLastName(e.target.value)} />
        <TextField label="First password" optional type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
    </Dialog>
  );
}

