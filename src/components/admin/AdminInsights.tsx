"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Check, Download, ExternalLink, History, Search, UserPlus } from "lucide-react";
import { Banner, Button, Chip, ChipRow, EmptyState, ListRowSkeleton, SearchField, SegmentedControl, SelectField, StatusPill, TextArea, TextField, PhoneField } from "@/components/pk";
import { Icons } from "@/components/icons";
import { OrdersChart } from "@/components/admin/AdminHome";
import { AddAdmin } from "@/components/admin/AdminShops";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission, type AdminSubRole } from "@/lib/adminPermissions";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- shared */

const tz = { timeZone: "Africa/Lusaka" } as const;
const dayShort = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
function when(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toLocaleDateString("en-GB", tz) === new Date().toLocaleDateString("en-GB", tz) ? time : `${dayShort(iso)}, ${time}`;
}

function useRole() {
  return (useAuthStore((s) => s.user?.adminRole) as AdminSubRole | undefined) || "super_admin";
}

function useAdminData<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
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

function Page({ title, sub, action, children, narrow }: { title: string; sub?: ReactNode; action?: ReactNode; children: ReactNode; narrow?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-4 px-4 pb-10 pt-4 lg:px-6 lg:pt-6", narrow ? "max-w-[920px]" : "max-w-[1180px]")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">{title}</h1>
          {sub && <p className="mb-0 mt-1 text-body text-ink-muted">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function Loading({ failed, onRetry, what }: { failed: boolean; onRetry: () => void; what: string }) {
  if (failed)
    return (
      <EmptyState icon={Icons.error} title={`${what} didn't load`} action={<Button variant="primary" onClick={onRetry}>Try again</Button>}>
        Check your connection and try again.
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <ListRowSkeleton />
      <ListRowSkeleton />
      <ListRowSkeleton />
    </div>
  );
}

/* -------------------------------------------------------------- analytics */

interface Analytics {
  days: 7 | 14 | 90;
  from: string;
  stats: { orders: number; ordersChange: number | null; value: number; valueChange: number | null; collected: number | null; noReply: number | null };
  perDay: { date: string; count: number }[];
  bucket: "day" | "week";
  funnel: { saw: number; ordered: number; collected: number };
  markets: { id: string; name: string; orders: number; value: number; collected: number | null; noReply: number | null }[];
  totals: { orders: number; value: number; collected: number | null; noReply: number | null };
}

function Stat({ label, value, change, note }: { label: string; value: string; change?: number | null; note: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3">
      <span className="text-body-sm text-ink-muted">{label}</span>
      <span className="text-title font-bold text-ink">{value}</span>
      <span className="text-caption text-ink-muted">
        {change != null && <b className={cn("mr-1 font-semibold", change >= 0 ? "text-success" : "text-danger")}>{change >= 0 ? `+${change}%` : `${change}%`}</b>}
        {note}
      </span>
    </div>
  );
}

const pctText = (n: number | null) => (n == null ? "—" : `${n}%`);

export function AnalyticsAdmin() {
  const [days, setDays] = useState<"7" | "14" | "90">("14");
  const { data, failed, reload } = useAdminData<Analytics>(`/api/admin/analytics?days=${days}`);
  const steps = data
    ? [
        { label: "Looked at a product", n: data.funnel.saw, of: null as string | null },
        { label: "Placed an order", n: data.funnel.ordered, of: data.funnel.saw ? `${Math.round((data.funnel.ordered / data.funnel.saw) * 100)}% of them` : null },
        { label: "Collected an order", n: data.funnel.collected, of: data.funnel.ordered ? `${Math.round((data.funnel.collected / data.funnel.ordered) * 100)}% of those who ordered` : null },
      ]
    : [];
  const top = Math.max(1, ...steps.map((s) => s.n));

  return (
    <Page
      title="Analytics"
      sub={data ? `${dayShort(data.from)} to today` : undefined}
      action={
        <SegmentedControl
          label="Period"
          value={days}
          onChange={setDays}
          options={[
            { value: "7", label: "7 days" },
            { value: "14", label: "14 days" },
            { value: "90", label: "90 days" },
          ]}
        />
      }
    >
      {!data ? (
        <Loading failed={failed} onRetry={reload} what="Analytics" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Orders" value={formatNumber(data.stats.orders)} change={data.stats.ordersChange} note={`vs the ${days} days before`} />
            <Stat label="Order value" value={formatMoney(data.stats.value)} change={data.stats.valueChange} note="paid at pickup" />
            <Stat label="Collected" value={pctText(data.stats.collected)} note="of orders that finished" />
            <Stat label="No reply from the shop" value={pctText(data.stats.noReply)} note="of orders, cancelled after an hour" />
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <OrdersChart days={data.perDay} title={data.bucket === "week" ? "Orders per week" : "Orders per day"} />
            <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="funnel">
              <h2 id="funnel" className="m-0 text-body font-semibold text-ink">
                From looking to collecting
              </h2>
              {steps.map((s) => (
                <div key={s.label} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-body-sm">
                    <span className="text-ink">{s.label}</span>
                    <span className="text-ink">
                      <b>{formatNumber(s.n)}</b>
                      {s.of && <span className="text-ink-muted"> · {s.of}</span>}
                    </span>
                  </div>
                  <span className="h-2 overflow-hidden rounded-full bg-fill-muted" aria-hidden>
                    <span className="block h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(2, (s.n / top) * 100)}%` }} />
                  </span>
                </div>
              ))}
              <p className="m-0 text-caption text-ink-muted">Signed-in people who looked at a product in this period, then those of them who ordered and collected. Adding to cart isn&apos;t counted: carts stay on the phone.</p>
            </section>
          </div>
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
            <table className="w-full min-w-[560px] text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Market</th>
                  <th className="px-4 py-3 text-right font-medium">Orders</th>
                  <th className="px-4 py-3 text-right font-medium">Value</th>
                  <th className="px-4 py-3 text-right font-medium">Collected</th>
                  <th className="px-4 py-3 text-right font-medium">No reply</th>
                </tr>
              </thead>
              <tbody>
                {data.markets.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                      No orders in this period.
                    </td>
                  </tr>
                )}
                {data.markets.map((m) => (
                  <tr key={m.id} className="border-t border-line">
                    <td className="px-4 py-3 text-ink">{m.name}</td>
                    <td className="px-4 py-3 text-right text-ink">{m.orders}</td>
                    <td className="px-4 py-3 text-right text-ink">{formatMoney(m.value)}</td>
                    <td className="px-4 py-3 text-right text-ink">{pctText(m.collected)}</td>
                    <td className="px-4 py-3 text-right text-ink">{pctText(m.noReply)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-fill-muted font-semibold text-ink">
                  <td className="px-4 py-3">All markets</td>
                  <td className="px-4 py-3 text-right">{data.totals.orders}</td>
                  <td className="px-4 py-3 text-right">{formatMoney(data.totals.value)}</td>
                  <td className="px-4 py-3 text-right">{pctText(data.totals.collected)}</td>
                  <td className="px-4 py-3 text-right">{pctText(data.totals.noReply)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="m-0 text-body-sm text-ink-muted">
            Online users, revenue trends, top shops and popular products:{" "}
            <Link href="/admin/analytics/more" className="font-semibold text-ink-brand underline underline-offset-2">
              more numbers
            </Link>
          </p>
        </>
      )}
    </Page>
  );
}

/* --------------------------------------------------------------- audit log */

type AuditFilter = "everything" | "private" | "decisions" | "settings";
interface AuditData {
  entries: { id: string; at: string; who: string; what: string; to: string }[];
  total: number;
  page: number;
  totalPages: number;
}

export function AuditAdmin() {
  const [filter, setFilter] = useState<AuditFilter>("everything");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(q);
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [q]);
  const qs = new URLSearchParams({ filter, page: String(page), ...(query.trim() ? { q: query.trim() } : {}) });
  const { data, failed, reload } = useAdminData<AuditData>(`/api/admin/audit?${qs}`);
  const labels: Record<AuditFilter, string> = { everything: "Everything", private: "Papers and phone numbers", decisions: "Decisions", settings: "Settings" };

  return (
    <Page
      title="Audit log"
      sub="Every admin change, and every look at papers or phone numbers. Nobody can edit or delete it from the app."
      action={
        <Button variant="ghost" icon={Download} href={`/api/admin/audit?${new URLSearchParams({ filter, format: "csv", ...(query.trim() ? { q: query.trim() } : {}) })}`} className="text-ink-brand">
          Export
        </Button>
      }
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow label="Show" className="min-w-0 flex-1">
          {(Object.keys(labels) as AuditFilter[]).map((f) => (
            <Chip
              key={f}
              selected={filter === f}
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
            >
              {labels[f]}
            </Chip>
          ))}
        </ChipRow>
        <SearchField label="Search the log" placeholder="Search person or thing" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-72" />
      </div>
      {!data ? (
        <Loading failed={failed} onRetry={reload} what="The audit log" />
      ) : data.entries.length === 0 ? (
        <EmptyState icon={query ? Search : History} title="Nothing here">
          {query ? "Try a name, a shop or what was done." : "Admin changes show here as they happen."}
        </EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
            <table className="w-full min-w-[640px] text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">When</th>
                  <th className="px-4 py-3 text-left font-medium">Who</th>
                  <th className="px-4 py-3 text-left font-medium">Did what</th>
                  <th className="px-4 py-3 text-left font-medium">To what</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id} className="border-t border-line">
                    <td className="whitespace-nowrap px-4 py-3 text-ink">{when(e.at)}</td>
                    <td className="px-4 py-3 text-ink">{e.who}</td>
                    <td className="px-4 py-3 font-medium text-ink">{e.what}</td>
                    <td className="px-4 py-3 text-ink">{e.to}</td>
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
    </Page>
  );
}

/* -------------------------------------------------------------------- team */

interface Team {
  people: { id: string; name: string; email: string; role: AdminSubRole; lastActive: string; suspended: boolean; twoStep: boolean }[];
  roles: { id: AdminSubRole; label: string }[];
  capabilities: { label: string; roles: Record<AdminSubRole, boolean> }[];
}

export function TeamAdmin() {
  const role = useRole();
  const me = useAuthStore((s) => s.user?.id);
  const canChange = hasAdminPermission(role, "users:roles");
  const { data, failed, reload } = useAdminData<Team>("/api/admin/team");
  const [adding, setAdding] = useState(false);

  const change = async (id: string, value: string) => {
    const res = await fetch("/api/admin/users", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUserId: id, action: "setAdminRole", value }) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return toast.error(d.error || "That didn't save.");
    toast.success("Role changed");
    reload();
  };

  return (
    <Page
      title="Team and roles"
      sub={data ? `${data.people.length} ${data.people.length === 1 ? "person" : "people"}` : undefined}
      action={
        canChange && (
          <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
            Add someone
          </Button>
        )
      }
    >
      {!data ? (
        <Loading failed={failed} onRetry={reload} what="The team" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
            <table className="w-full min-w-[620px] text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Person</th>
                  <th className="px-4 py-3 text-left font-medium">Role</th>
                  <th className="px-4 py-3 text-left font-medium">Last active</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <span className="flex flex-col">
                        <span className="font-medium text-ink">
                          {p.name}
                          {p.suspended && <StatusPill tone="danger" className="ml-2">Suspended</StatusPill>}
                        </span>
                        <span className="text-caption text-ink-muted">{p.email}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      {canChange && p.id !== me ? (
                        <SelectField label={`Role for ${p.name}`} className="[&_.pk-label]:sr-only" value={p.role} options={data.roles.map((r) => ({ value: r.id, label: r.label }))} onChange={(e) => void change(p.id, e.target.value)} />
                      ) : (
                        <StatusPill tone="info">{data.roles.find((r) => r.id === p.role)?.label ?? p.role}</StatusPill>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink">{when(p.lastActive)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 text-body-sm text-ink-muted">
            To remove someone from the team, open them in{" "}
            <Link href="/admin/users?filter=admins" className="font-semibold text-ink-brand underline underline-offset-2">
              Users
            </Link>
            .
          </p>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-title-sm text-ink">What each role can do</h2>
            <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
              <table className="w-full min-w-[640px] text-body-sm">
                <thead className="bg-fill-muted text-caption text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">
                      <span className="sr-only">Can</span>
                    </th>
                    {data.roles.map((r) => (
                      <th key={r.id} className="px-4 py-3 text-center font-medium">
                        {r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.capabilities.map((c) => (
                    <tr key={c.label} className="border-t border-line">
                      <td className="px-4 py-3 text-ink">{c.label}</td>
                      {data.roles.map((r) => (
                        <td key={r.id} className="px-4 py-3 text-center">
                          {c.roles[r.id] ? <Check className="mx-auto h-5 w-5 text-success" aria-label="Yes" /> : <span className="text-caption text-ink-muted">No</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {adding && <AddAdmin onClose={() => setAdding(false)} onAdded={reload} />}
    </Page>
  );
}

/* ------------------------------------------------------------ content pages */

interface ContentList {
  pages: { slug: string; title: string; kind: string; live: number | null; latest: number | null; draftNewer: boolean; updatedAt: string | null }[];
}
interface ContentPage {
  slug: string;
  title: string;
  live: number | null;
  summary: string[];
  body: string;
  fromApp: boolean;
  history: { version: number; note: string | null; published: string | null; at: string; by: string | null }[];
}

/** The same simple reading as the public policy page: "## " headings and paragraphs. */
function Preview({ title, summary, body }: { title: string; summary: string[]; body: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line p-4">
      <h2 className="m-0 text-title text-ink">{title}</h2>
      {summary.length > 0 && (
        <div className="rounded-[var(--radius-md)] bg-brand-soft p-3">
          <p className="m-0 text-body-sm font-semibold text-ink-brand">In short</p>
          <ul className="mb-0 mt-1 list-disc pl-5 text-body-sm text-ink">
            {summary.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {body.split(/\n{2,}/).map((block, i) =>
        block.startsWith("## ") ? (
          <h3 key={i} className="mb-0 mt-2 text-title-sm text-ink">
            {block.slice(3)}
          </h3>
        ) : (
          <p key={i} className={cn("m-0 text-body text-ink", /^\[Text coming from Pakalale/.test(block) && "rounded-[var(--radius-md)] bg-warning-soft p-2")}>
            {block}
          </p>
        )
      )}
    </div>
  );
}

export function ContentAdmin() {
  const canEdit = hasAdminPermission(useRole(), "catalogue:write");
  const list = useAdminData<ContentList>("/api/admin/content");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Page title="Content pages" sub="Returns, Terms and Privacy. A published version shows in the app within 5 minutes.">
      {!list.data ? (
        <Loading failed={list.failed} onRetry={list.reload} what="Pages" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
          <ul className="m-0 list-none overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface p-0">
            {list.data.pages.map((p) => (
              <li key={p.slug} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => setOpen(p.slug)} className={cn("flex w-full flex-col gap-0.5 px-4 py-3 text-left hover:bg-fill-hover", open === p.slug && "bg-brand-soft")}>
                  <span className="text-body font-semibold text-ink">{p.title}</span>
                  <span className="text-caption text-ink-muted">
                    Policy · {p.live ? `Version ${p.live} is live` : "Not published: the app's draft shows"}
                    {p.draftNewer ? " · draft waiting" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <ContentEditor key={open} slug={open} canEdit={canEdit} onSaved={list.reload} />
          ) : (
            <div className="flex min-h-[200px] items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-line p-6 text-body text-ink-muted">Choose a page on the left.</div>
          )}
        </div>
      )}
      <p className="m-0 text-body-sm text-ink-muted">Help articles are written in the app for now; ask for changes to them.</p>
    </Page>
  );
}

function ContentEditor({ slug, canEdit, onSaved }: { slug: string; canEdit: boolean; onSaved: () => void }) {
  const { data, setData, failed, reload } = useAdminData<ContentPage>(`/api/admin/content/${slug}`);
  const [title, setTitle] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!data) return <Loading failed={failed} onRetry={reload} what="This page" />;
  const t = title ?? data.title;
  const sLines = (summary ?? data.summary.join("\n")).split("\n").map((s) => s.trim()).filter(Boolean);
  const b = body ?? data.body;
  const nextVersion = (data.history[0] && !data.history[0].published ? data.history[0].version : (data.history[0]?.version ?? 0) + 1);

  const save = async (publish: boolean) => {
    setBusy(publish ? "publish" : "draft");
    setError(null);
    const res = await fetch(`/api/admin/content/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: t, summary: sLines, body: b, changeNote: note, publish }) }).catch(() => null);
    setBusy(null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return setError(d.error || "That didn't save.");
    setData(d);
    setTitle(null);
    setSummary(null);
    setBody(null);
    setNote("");
    toast.success(publish ? `Published version ${nextVersion}` : "Draft saved");
    onSaved();
  };

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-title-sm text-ink">{data.title}</h2>
          <p className="m-0 text-caption text-ink-muted">{data.live ? `Version ${data.live} is live` : "Nothing published yet: buyers see the app's draft"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" icon={ExternalLink} href={`/legal/${slug}`} external className="text-ink-brand">
            Open in the app
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setPreview((v) => !v)}>
            {preview ? "Edit" : "Preview"}
          </Button>
        </div>
      </div>
      {data.fromApp && <Banner tone="info">This starts from the app&apos;s draft. Replace every line in [brackets] with Pakalale&apos;s own text before publishing.</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}
      {preview ? (
        <Preview title={t} summary={sLines} body={b} />
      ) : (
        <>
          <TextField label="Title" value={t} maxLength={120} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} />
          <TextArea label="In short" rows={3} disabled={!canEdit} value={summary ?? data.summary.join("\n")} onChange={(e) => setSummary(e.target.value)} help="One point per line, at most 6." />
          <TextArea label="The page" rows={18} maxLength={40000} disabled={!canEdit} value={b} onChange={(e) => setBody(e.target.value)} help='Start each section with "## " and its number, like "## 2. Check before you pay". Leave an empty line between paragraphs.' className="[&_textarea]:font-mono [&_textarea]:text-body-sm" />
        </>
      )}
      {canEdit && (
        <>
          <TextField label="What changed (for the history)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} help="Needed to publish." />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" loading={busy === "draft"} onClick={() => void save(false)}>
              Save draft
            </Button>
            <Button variant="primary" loading={busy === "publish"} onClick={() => void save(true)}>
              Publish version {nextVersion}
            </Button>
          </div>
        </>
      )}
      {data.history.length > 0 && (
        <details className="rounded-[var(--radius-md)] border border-line p-3">
          <summary className="cursor-pointer text-body-sm font-semibold text-ink">History</summary>
          <ul className="mb-0 mt-2 flex list-none flex-col gap-2 p-0 text-body-sm">
            {data.history.map((h) => (
              <li key={h.version} className="flex flex-col">
                <span className="text-ink">
                  Version {h.version} · {h.published ? `published ${dayShort(h.published)}` : "draft"}
                  {h.by ? ` · ${h.by}` : ""}
                </span>
                {h.note && <span className="text-caption text-ink-muted">{h.note}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- settings */

interface Settings {
  supportPhone: string | null;
  replyMinutes: number;
  freeLaunch: { target: number; noticeDays: number; shops: number };
  maintenance: boolean;
}

function Row({ title, note, value, children }: { title: string; note?: string; value?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex flex-col">
        <span className="text-body font-medium text-ink">{title}</span>
        {note && <span className="text-caption text-ink-muted">{note}</span>}
      </span>
      {value && <span className="text-body text-ink">{value}</span>}
      {children}
    </div>
  );
}

export function SettingsAdmin() {
  const canChange = hasAdminPermission(useRole(), "users:roles");
  const { data, setData, failed, reload } = useAdminData<Settings>("/api/admin/settings");
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const savePhone = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supportPhone: phone ?? "" }) }).catch(() => null);
    setBusy(false);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return setError(d.error || "That didn't save.");
    setData(d);
    setPhone(null);
    toast.success(d.supportPhone ? "Support number saved" : "Support number removed");
  };

  return (
    <Page title="Settings" sub="Changes apply to everyone and are recorded in the audit log." narrow>
      {!data ? (
        <Loading failed={failed} onRetry={reload} what="Settings" />
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-title-sm text-ink">Help</h2>
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface">
              <Row title="Support number" note="Shown on Help and Contact us as Call us. Leave it empty to hide it.">
                {canChange ? (
                  <div className="flex flex-col gap-2 sm:w-[320px]">
                    <PhoneField label="Support number" optional value={phone ?? (data.supportPhone ?? "").replace(/^\+260/, "")} onChange={(e) => setPhone(e.target.value)} error={error} className="[&_.pk-label]:sr-only" />
                    {phone !== null && (
                      <Button variant="primary" size="sm" loading={busy} onClick={() => void savePhone()} className="self-end">
                        Save
                      </Button>
                    )}
                  </div>
                ) : (
                  <span className="text-body text-ink">{data.supportPhone ?? "Not set"}</span>
                )}
              </Row>
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-title-sm text-ink">Orders</h2>
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface">
              <Row title="Time for a shop to reply to a new order" note="Orders cancel by themselves after this. Fixed for everyone (correction 1)." value="1 hour" />
              <Row title="Payment" note="Buyers pay the shop at pickup, in cash or to the shop's mobile money number." value="At pickup" />
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-title-sm text-ink">Fees</h2>
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface">
              <Row
                title="Free while Pakalale is new"
                note={`Shops get ${data.freeLaunch.noticeDays} days' notice before any fee, once ${data.freeLaunch.target} shops are open.`}
                value={`${data.freeLaunch.shops} of ${data.freeLaunch.target} shops`}
              />
              <Row title="Fees and rental" note="Set on the Revenue page.">
                <Button variant="ghost" size="sm" href="/admin/revenue" className="text-ink-brand">
                  Open Revenue
                </Button>
              </Row>
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 text-title-sm text-ink">Maintenance</h2>
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface">
              <Row title="Maintenance mode" note="Shows the maintenance page on every screen. Turned on in Vercel: set MAINTENANCE_MODE to 1 (and MAINTENANCE_UNTIL if you like), then redeploy." value={data.maintenance ? "On" : "Off"} />
            </div>
          </section>
        </>
      )}
    </Page>
  );
}
