"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, Flag } from "lucide-react";
import { Banner, Button, Chip, ChipRow, Dialog, EmptyState, ListRowSkeleton, StatusPill, TextArea } from "@/components/pk";
import { Icons } from "@/components/icons";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission, type AdminSubRole } from "@/lib/adminPermissions";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Row {
  id: string;
  title: string;
  about: string;
  by: string;
  urgent: boolean;
  at: string;
}
interface Detail {
  id: string;
  title: string;
  contact: boolean;
  details: string | null;
  photos: string[];
  urgent: boolean;
  open: boolean;
  at: string;
  reporter: { id: string; name: string; orders: number; reports: number };
  assignedTo: { id: string; name: string } | null;
  decided: { decision: string | null; message: string | null; at: string; by: string | null } | null;
  order: { id: string; ref: string; status: string; total: number; placedAt: string; collectedAt: string | null; paidWith: string | null; items: { name: string; quantity: number; price: number }[] } | null;
  shop: { id: string; name: string; verified: boolean; otherReports: number; warnings: number } | null;
}

const tz = { timeZone: "Africa/Lusaka" } as const;
function when(iso: string) {
  const d = new Date(iso);
  if (d.toLocaleDateString("en-GB", tz) === new Date().toLocaleDateString("en-GB", tz)) return d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}
const STATUS_WORD: Record<string, string> = { OrderPlaced: "Waiting for the shop", Approved: "Confirmed", ReadyForPickup: "Ready for pickup", Completed: "Collected", Delivered: "Collected", Cancelled: "Cancelled" };
const PAID: Record<string, string> = { Cash: "cash", AirtelMoney: "Airtel Money", MtnMomo: "MTN MoMo", ZamtelKwacha: "Zamtel Kwacha", MobileMoney: "mobile money" };

export function AdminReports() {
  const params = useSearchParams();
  const router = useRouter();
  const status = params.get("status") === "closed" ? "closed" : "open";
  const selected = params.get("id");
  const [list, setList] = useState<{ reports: Row[]; counts: { open: number; urgent: number } } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/reports?status=${status}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!live) return;
        setList(d);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [status, attempt]);

  const go = (q: Record<string, string>) => router.replace(`/admin/reports?${new URLSearchParams(q)}`, { scroll: false });
  const reload = useCallback(() => {
    setAttempt((n) => n + 1);
    window.dispatchEvent(new Event("admin-alerts-refresh"));
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-10 pt-4 lg:px-6 lg:pt-6">
      <div className={cn("flex flex-wrap items-end justify-between gap-3", selected && "max-lg:hidden")}>
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">Reports</h1>
          {list && (
            <p className="mb-0 mt-1 text-body text-ink-muted">
              {list.counts.open} open{list.counts.urgent ? ` · ${list.counts.urgent} urgent` : ""}
            </p>
          )}
        </div>
        <ChipRow label="Show">
          <Chip selected={status === "open"} onClick={() => go({})}>
            Open{list ? ` (${list.counts.open})` : ""}
          </Chip>
          <Chip selected={status === "closed"} onClick={() => go({ status: "closed" })}>
            Closed
          </Chip>
        </ChipRow>
      </div>

      {failed ? (
        <EmptyState icon={Icons.error} title="Reports didn't load" action={<Button variant="primary" onClick={reload}>Try again</Button>}>
          Check your connection and try again.
        </EmptyState>
      ) : !list ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          <ListRowSkeleton />
          <ListRowSkeleton />
        </div>
      ) : (
        <div className="grid min-h-[480px] overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface lg:grid-cols-[340px_minmax(0,1fr)]">
          <ul className={cn("m-0 list-none overflow-y-auto border-line p-0 lg:border-r", selected && "max-lg:hidden")}>
            {list.reports.length === 0 && (
              <li>
                <EmptyState icon={Flag} title={status === "open" ? "No open reports" : "Nothing closed yet"}>
                  {status === "open" ? "When a buyer reports an order or messages Pakalale Help, it shows here." : "Closed reports show here."}
                </EmptyState>
              </li>
            )}
            {list.reports.map((r) => (
              <li key={r.id} className="border-b border-line">
                <button type="button" onClick={() => go({ ...(status === "closed" ? { status } : {}), id: r.id })} className={cn("flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-fill-hover", selected === r.id && "bg-brand-soft")}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-body font-semibold text-ink">{r.title}</span>
                    <span className="flex-none text-caption text-ink-muted">{when(r.at)}</span>
                  </span>
                  <span className="text-body-sm text-ink-muted">
                    {r.about} · by {r.by}
                  </span>
                  {r.urgent && (
                    <StatusPill tone="danger" className="self-start">
                      Urgent
                    </StatusPill>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div className={cn("min-w-0", !selected && "max-lg:hidden")}>
            {selected ? (
              <ReportPane key={selected} id={selected} onBack={() => go(status === "closed" ? { status } : {})} onChanged={reload} />
            ) : (
              <div className="flex h-full items-center justify-center p-6">
                <p className="m-0 text-body text-ink-muted">Choose a report on the left.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ReportPane({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const me = useAuthStore((s) => s.user);
  const role = (me?.adminRole as AdminSubRole | undefined) || "super_admin";
  const canAct = hasAdminPermission(role, "reports:write");
  const [data, setData] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [warnText, setWarnText] = useState("");
  const [warning, setWarning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/reports/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id]);

  const act = async (kind: string, extra: Record<string, unknown> = {}, done?: string) => {
    setBusy(kind);
    const res = await fetch(`/api/admin/reports/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, ...extra }) }).catch(() => null);
    setBusy(null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return toast.error(d.error || "That didn't work. Try again.");
    setData(d);
    if (done) toast.success(done);
    if (kind === "reply" || kind === "close") setMessage("");
    if (kind === "warn") {
      setWarnText("");
      setWarning(false);
    }
    onChanged();
  };

  if (failed) return <div className="p-6"><EmptyState icon={Icons.error} title="This report didn't load">Try again in a moment.</EmptyState></div>;
  if (!data)
    return (
      <div className="flex flex-col gap-2 p-4" aria-busy="true">
        <ListRowSkeleton />
        <ListRowSkeleton />
      </div>
    );

  const facts: [string, React.ReactNode][] = [
    ["From", <span key="r">{data.reporter.name} · {data.reporter.orders} {data.reporter.orders === 1 ? "order" : "orders"}, {data.reporter.reports} {data.reporter.reports === 1 ? "report" : "reports"}</span>],
    ...(data.shop
      ? ([["Shop", <Link key="s" href={`/admin/shops/${data.shop.id}`} className="font-semibold text-ink-brand underline underline-offset-2">{data.shop.name}</Link>], ["Shop history", `${data.shop.otherReports} other ${data.shop.otherReports === 1 ? "report" : "reports"} · ${data.shop.warnings} ${data.shop.warnings === 1 ? "warning" : "warnings"} · ${data.shop.verified ? "verified" : "not verified"}`]] as [string, React.ReactNode][])
      : []),
    ...(data.assignedTo ? ([["Handled by", data.assignedTo.name]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-5">
      <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1.5 self-start text-body-sm font-semibold text-ink-brand lg:hidden">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Reports
      </button>
      <div className="flex flex-wrap items-center gap-2">
        {data.urgent && <StatusPill tone="danger">Urgent</StatusPill>}
        {!data.open && <StatusPill tone="neutral">Closed</StatusPill>}
        <h2 className="m-0 text-title text-ink">{data.title}</h2>
        <span className="text-caption text-ink-muted">{when(data.at)}</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line p-4">
            <h3 className="m-0 text-body font-semibold text-ink">What {data.reporter.name.split(" ")[0]} wrote</h3>
            <p className="m-0 whitespace-pre-wrap text-body text-ink">{data.details || <span className="text-ink-muted">No words, just the reason.</span>}</p>
            {data.photos.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {data.photos.map((src) => (
                  <a key={src} href={src} target="_blank" rel="noreferrer" className="block h-24 w-24 overflow-hidden rounded-[var(--radius-md)] bg-fill-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the buyer's own upload, opened full size on tap */}
                    <img src={src} alt="Photo from the report" className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            )}
          </section>
          {data.order && (
            <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line p-4">
              <h3 className="m-0 text-body font-semibold text-ink">Order {data.order.ref}</h3>
              {data.order.items.map((i, n) => (
                <div key={n} className="flex justify-between gap-3 text-body-sm">
                  <span className="text-ink">
                    {i.name} × {i.quantity}
                  </span>
                  <span className="text-ink">{formatMoney(i.price * i.quantity)}</span>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t border-line pt-2 text-body-sm font-semibold text-ink">
                <span>Total</span>
                <span>{formatMoney(data.order.total)}</span>
              </div>
              <p className="m-0 text-caption text-ink-muted">
                {STATUS_WORD[data.order.status] ?? data.order.status} · placed {when(data.order.placedAt)}
                {data.order.collectedAt ? ` · collected ${when(data.order.collectedAt)}` : ""}
                {data.order.paidWith ? ` · paid with ${PAID[data.order.paidWith] ?? data.order.paidWith}` : ""}
              </p>
            </section>
          )}
          {data.decided && (
            <Banner tone="plain" title={`Closed${data.decided.by ? ` by ${data.decided.by}` : ""}, ${when(data.decided.at)}`}>
              {data.decided.message}
            </Banner>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <dl className="m-0 flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line p-4 text-body-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex flex-col">
                <dt className="text-ink-muted">{k}</dt>
                <dd className="m-0 text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {canAct && data.open && (
            <>
              <TextArea label={`Message to ${data.reporter.name.split(" ")[0]}`} rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} help="They get it as a notification. They don't see who wrote it." />
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" loading={busy === "reply"} disabled={message.trim().length < 5} onClick={() => void act("reply", { message }, "Reply sent")}>
                  Reply
                </Button>
                <Button variant="primary" className="flex-1" loading={busy === "close"} disabled={message.trim().length < 5} onClick={() => void act("close", { message }, "Report closed")}>
                  Send and close
                </Button>
              </div>
              {data.shop && (
                <Button variant="danger-quiet" icon={AlertTriangle} onClick={() => setWarning(true)}>
                  Warn the shop
                </Button>
              )}
              <div className="flex flex-wrap gap-x-4">
                <button type="button" className="min-h-11 text-body-sm font-semibold text-ink-brand underline underline-offset-2" onClick={() => void act("urgent", { urgent: !data.urgent })}>
                  {data.urgent ? "Not urgent" : "Mark urgent"}
                </button>
                {data.assignedTo?.id !== me?.id && (
                  <button type="button" className="min-h-11 text-body-sm font-semibold text-ink-brand underline underline-offset-2" onClick={() => void act("assign", {}, "It's yours")}>
                    Assign to me
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog
        open={warning}
        onOpenChange={setWarning}
        title={`Warn ${data.shop?.name ?? "the shop"}?`}
        description="The owner gets this as a notification, and it's added to the shop's history. The report stays open."
        actions={
          <>
            <Button variant="secondary" onClick={() => setWarning(false)}>
              Back
            </Button>
            <Button variant="danger" loading={busy === "warn"} disabled={warnText.trim().length < 5} onClick={() => void act("warn", { message: warnText }, "Warning sent")}>
              Send warning
            </Button>
          </>
        }
      >
        <TextArea label="What should change?" rows={3} maxLength={2000} value={warnText} onChange={(e) => setWarnText(e.target.value)} />
      </Dialog>
    </div>
  );
}
