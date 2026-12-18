"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import toast from "react-hot-toast";
import { ArrowDown, ArrowUp, Megaphone, Pencil, Plus, Send, X } from "lucide-react";
import { Banner, Button, Chip, ChipRow, Dialog, EmptyState, IconButton, ListRowSkeleton, SelectField, Skeleton, StatusPill, TextArea, TextField } from "@/components/pk";
import { Icons } from "@/components/icons";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission, type AdminPermission, type AdminSubRole } from "@/lib/adminPermissions";
import { cn } from "@/lib/utils";
import type { Pin } from "@/components/shop/PinPicker";

const PinPicker = dynamic(() => import("@/components/shop/PinPicker"), { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> });

/* ---------------------------------------------------------------- shared */

const tz = { timeZone: "Africa/Lusaka" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
/** YYYY-MM-DD of a moment in Lusaka, for date fields. */
const ymd = (iso: string) => new Date(iso).toLocaleDateString("en-CA", tz);

function useCan(permission: AdminPermission) {
  const role = (useAuthStore((s) => s.user?.adminRole) as AdminSubRole | undefined) || "super_admin";
  return hasAdminPermission(role, permission);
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

/** POST to an admin route; returns the fresh page data, or shows the error and returns null. */
async function post<T>(url: string, body: unknown, onField?: (field: string, error: string) => void): Promise<T | null> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) {
    if (d.field && onField) onField(d.field, d.error);
    else toast.error(d.error || "That didn't save. Try again.");
    return null;
  }
  return d as T;
}

function Page({ title, sub, action, children }: { title: string; sub: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-10 pt-4 lg:px-6 lg:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">{title}</h1>
          <p className="mb-0 mt-1 text-body text-ink-muted">{sub}</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-title-sm text-ink">{title}</h2>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </div>
      {children}
    </section>
  );
}

function States({ failed, loading, onRetry, what }: { failed: boolean; loading: boolean; onRetry: () => void; what: string }) {
  if (failed)
    return (
      <EmptyState icon={Icons.error} title={`${what} didn't load`} action={<Button variant="primary" onClick={onRetry}>Try again</Button>}>
        Check your connection and try again.
      </EmptyState>
    );
  if (loading)
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
        <ListRowSkeleton />
        <ListRowSkeleton />
        <ListRowSkeleton />
      </div>
    );
  return null;
}

/* ---------------------------------------------------------------- markets */

type MarketStatus = "Active" | "ComingSoon" | "Inactive";
interface Market {
  id: string;
  name: string;
  slug: string;
  status: MarketStatus;
  area: string | null;
  areaId: string | null;
  shops: number;
  hours: string;
  pin: Pin | null;
}
interface MarketsData {
  markets: Market[];
  areas: { id: string; name: string }[];
}
const LUSAKA: Pin = { lat: -15.4167, lng: 28.2833 };

export function MarketsAdmin() {
  const canEdit = useCan("locations:write");
  const { data, setData, failed, reload } = useAdminData<MarketsData>("/api/admin/markets");
  const [editing, setEditing] = useState<Market | "new" | null>(null);
  const shown = data?.markets.filter((m) => m.status !== "Inactive").length ?? 0;

  const toggle = async (m: Market) => {
    const next = await post<MarketsData>("/api/admin/markets", { id: m.id, name: m.name, areaId: m.areaId, hours: m.hours, pin: m.pin, status: m.status === "Inactive" ? "Active" : "Inactive" });
    if (next) setData(next);
  };

  return (
    <Page
      title="Markets"
      sub={data ? `${data.markets.length} markets · ${shown} shown to buyers` : "Buyers pick from this list"}
      action={
        canEdit && (
          <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>
            Add a market
          </Button>
        )
      }
    >
      <States failed={failed} loading={!data && !failed} onRetry={reload} what="Markets" />
      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
            <table className="w-full min-w-[560px] text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Market</th>
                  <th className="px-4 py-3 text-left font-medium">Area</th>
                  <th className="px-4 py-3 text-right font-medium">Shops</th>
                  <th className="px-4 py-3 text-left font-medium">Shown to buyers</th>
                  <th className="px-2 py-3">
                    <span className="sr-only">Edit</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.markets.map((m) => (
                  <tr key={m.id} className={cn("border-t border-line", editing !== "new" && editing?.id === m.id && "bg-brand-soft")}>
                    <td className="px-4 py-3 font-medium text-ink">{m.name}</td>
                    <td className="px-4 py-3 text-ink">{m.area ?? "—"}</td>
                    <td className="px-4 py-3 text-right text-ink">{m.shops}</td>
                    <td className="px-4 py-3">
                      {canEdit ? (
                        <span className="flex items-center gap-2">
                          <input type="checkbox" role="switch" className="pk-switch" checked={m.status !== "Inactive"} onChange={() => void toggle(m)} aria-label={`Show ${m.name} to buyers`} />
                          {m.status === "ComingSoon" && <StatusPill tone="info">Coming soon</StatusPill>}
                        </span>
                      ) : (
                        <StatusPill tone={m.status === "Inactive" ? "neutral" : "success"}>{m.status === "Inactive" ? "Hidden" : "Shown"}</StatusPill>
                      )}
                    </td>
                    <td className="px-2 py-2">{canEdit && <IconButton icon={Pencil} label={`Edit ${m.name}`} onClick={() => setEditing(m)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editing && (
            <MarketForm
              key={editing === "new" ? "new" : editing.id}
              market={editing === "new" ? null : editing}
              areas={data.areas}
              onClose={() => setEditing(null)}
              onSaved={(d) => {
                setData(d);
                setEditing(null);
                toast.success("Saved");
              }}
            />
          )}
        </div>
      )}
      <p className="m-0 text-body-sm text-ink-muted">
        Provinces, areas and each market&apos;s numbers:{" "}
        <Link href="/admin/locations/structure" className="font-semibold text-ink-brand underline underline-offset-2">
          areas and numbers
        </Link>
      </p>
    </Page>
  );
}

function MarketForm({ market, areas, onClose, onSaved }: { market: Market | null; areas: MarketsData["areas"]; onClose: () => void; onSaved: (d: MarketsData) => void }) {
  const [name, setName] = useState(market?.name ?? "");
  const [areaId, setAreaId] = useState(market?.areaId ?? "");
  const [status, setStatus] = useState<MarketStatus>(market?.status ?? "Active");
  const [hours, setHours] = useState(market?.hours ?? "");
  const [pin, setPin] = useState<Pin | null>(market?.pin ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const onMove = useCallback((p: Pin) => setPin(p), []);

  const save = async () => {
    setBusy(true);
    const d = await post<MarketsData>("/api/admin/markets", { id: market?.id, name, areaId, status, hours, pin }, (f, e) => setErrors({ [f]: e }));
    setBusy(false);
    if (d) onSaved(d);
  };

  return (
    <Panel title={market ? `Edit ${market.name}` : "Add a market"} onClose={onClose}>
      <TextField label="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <SelectField label="Area" value={areaId} placeholder="Choose the area" options={areas.map((a) => ({ value: a.id, label: a.name }))} onChange={(e) => setAreaId(e.target.value)} error={errors.areaId} />
      <SelectField
        label="Shown to buyers"
        value={status}
        options={[
          { value: "Active", label: "Shown" },
          { value: "ComingSoon", label: "Shown as coming soon" },
          { value: "Inactive", label: "Hidden" },
        ]}
        onChange={(e) => setStatus(e.target.value as MarketStatus)}
      />
      <div className="pk-field">
        <span className="pk-label">Main gate on the map</span>
        <div className="relative h-[200px] overflow-hidden rounded-[var(--radius-md)] border border-line">
          <PinPicker center={pin ?? LUSAKA} onMove={onMove} label={pin ? name || undefined : undefined} />
        </div>
        <p className="pk-help m-0">{errors.pin ?? (pin ? "Pin placed. Shops here put their own pins inside the market." : "Move the map so the pin sits on the main gate.")}</p>
      </div>
      <TextField label="Usual hours" optional value={hours} maxLength={80} onChange={(e) => setHours(e.target.value)} help="Like 07:00 to 18:00. Buyers see Open now or Closed from this." error={errors.hours} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" loading={busy} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------- categories */

interface Category {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  searchWords: string[];
  products: number;
  children: { id: string; name: string; products: number }[];
}

export function CategoriesAdmin() {
  const canEdit = useCan("catalogue:write");
  const { data, setData, failed, reload } = useAdminData<{ categories: Category[] }>("/api/admin/categories");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const selected = data?.categories.find((c) => c.id === open) ?? null;

  const move = async (id: string, direction: "up" | "down") => {
    const d = await post<{ categories: Category[] }>("/api/admin/categories", { action: "move", id, direction });
    if (d) setData(d);
  };
  const add = async () => {
    const d = await post<{ categories: Category[] }>("/api/admin/categories", { action: "add", name: newName });
    if (!d) return;
    setData(d);
    setAdding(false);
    setNewName("");
    toast.success("Category added");
  };

  return (
    <Page
      title="Categories"
      sub="The one list used everywhere: home, search, filters, opening a shop and adding products"
      action={
        canEdit && (
          <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
            Add a category
          </Button>
        )
      }
    >
      <Banner tone="info">Use the arrows to change the order buyers see. A category you switch off disappears from buyers&apos; lists.</Banner>
      <States failed={failed} loading={!data && !failed} onRetry={reload} what="Categories" />
      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          <ul className="m-0 list-none overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface p-0">
            {data.categories.map((c, i) => (
              <li key={c.id} className={cn("flex items-center gap-2 border-b border-line px-2 py-2 last:border-b-0", open === c.id && "bg-brand-soft")}>
                {canEdit && (
                  <span className="flex flex-col">
                    <IconButton icon={ArrowUp} size="sm" label={`Move ${c.name} up`} disabled={i === 0} onClick={() => void move(c.id, "up")} />
                    <IconButton icon={ArrowDown} size="sm" label={`Move ${c.name} down`} disabled={i === data.categories.length - 1} onClick={() => void move(c.id, "down")} />
                  </span>
                )}
                <button type="button" onClick={() => setOpen(c.id)} className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 px-2 text-left">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body font-medium text-ink">{c.name}</span>
                    <span className="text-caption text-ink-muted">
                      {c.children.length} sub-categories · {c.products} products
                    </span>
                  </span>
                  <span className="flex flex-none items-center gap-2">
                    {!c.active && <StatusPill tone="neutral">Off</StatusPill>}
                    <Icons.open className="h-5 w-5 text-ink-muted" aria-hidden />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected && <CategoryForm key={selected.id} category={selected} canEdit={canEdit} onClose={() => setOpen(null)} onSaved={(d) => setData(d)} />}
        </div>
      )}
      <Dialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a category"
        description="It goes at the end of the list. Add sub-categories after."
        actions={
          <>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={newName.trim().length < 2} onClick={() => void add()}>
              Add
            </Button>
          </>
        }
      >
        <TextField label="Name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} />
      </Dialog>
    </Page>
  );
}

function CategoryForm({ category, canEdit, onClose, onSaved }: { category: Category; canEdit: boolean; onClose: () => void; onSaved: (d: { categories: Category[] }) => void }) {
  const [name, setName] = useState(category.name);
  const [active, setActive] = useState(category.active);
  const [words, setWords] = useState(category.searchWords.join(", "));
  const [children, setChildren] = useState(category.children.map((c) => ({ id: c.id as string | null, name: c.name, products: c.products })));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const d = await post<{ categories: Category[] }>("/api/admin/categories", {
      action: "save",
      id: category.id,
      name,
      active,
      searchWords: words.split(",").map((w) => w.trim()).filter(Boolean),
      children: children.filter((c) => c.name.trim()),
    });
    setBusy(false);
    if (d) {
      onSaved(d);
      toast.success("Saved");
    }
  };

  return (
    <Panel title={category.name} onClose={onClose}>
      <TextField label="Name" value={name} maxLength={80} disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
      <label className="pk-check">
        <input type="checkbox" checked={active} disabled={!canEdit} onChange={(e) => setActive(e.target.checked)} />
        <span>Shown to buyers and shops</span>
      </label>
      <div className="pk-field">
        <span className="pk-label">Sub-categories</span>
        <ul className="m-0 flex list-none flex-col p-0">
          {children.map((c, i) => (
            <li key={c.id ?? `new-${i}`} className="flex items-center gap-2 border-b border-line py-1">
              <input
                aria-label={`Sub-category ${i + 1}`}
                value={c.name}
                disabled={!canEdit}
                onChange={(e) => setChildren((list) => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                className="min-h-11 min-w-0 flex-1 bg-transparent text-body text-ink outline-none"
              />
              <span className="flex-none text-caption text-ink-muted">{c.products ? `${c.products} products` : ""}</span>
              {canEdit && (
                <IconButton icon={X} size="sm" label={`Remove ${c.name}`} disabled={c.products > 0} onClick={() => setChildren((list) => list.filter((_, j) => j !== i))} />
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <button type="button" className="flex min-h-11 items-center gap-1.5 self-start text-body-sm font-semibold text-ink-brand" onClick={() => setChildren((l) => [...l, { id: null, name: "", products: 0 }])}>
            <Plus className="h-4 w-4" aria-hidden />
            Add a sub-category
          </button>
        )}
        <p className="pk-help m-0">A sub-category with products can&apos;t be removed until they&apos;re moved.</p>
      </div>
      <TextField label="Search words" optional value={words} disabled={!canEdit} onChange={(e) => setWords(e.target.value)} help="Other words people type for this, with commas. Helps search find it." />
      {canEdit && (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </div>
      )}
    </Panel>
  );
}

/* ---------------------------------------------------------------- banners */

type BannerState = "draft" | "scheduled" | "live" | "ended" | "stopped";
interface BannerRow {
  id: string;
  title: string;
  subtitle: string;
  categoryIds: string[];
  startsAt: string;
  endsAt: string;
  state: BannerState;
}
interface BannersData {
  banners: BannerRow[];
  categories: { id: string; name: string }[];
}
const STATE_PILL: Record<BannerState, { tone: "success" | "info" | "neutral" | "warning"; label: string }> = {
  live: { tone: "success", label: "Live" },
  scheduled: { tone: "info", label: "Scheduled" },
  draft: { tone: "neutral", label: "Draft" },
  ended: { tone: "neutral", label: "Ended" },
  stopped: { tone: "warning", label: "Stopped" },
};

export function BannersAdmin() {
  const canEdit = useCan("catalogue:write");
  const { data, setData, failed, reload } = useAdminData<BannersData>("/api/admin/banners");
  const [editing, setEditing] = useState<BannerRow | "new" | null>(null);
  const catName = (ids: string[]) => (ids.length ? ids.map((id) => data?.categories.find((c) => c.id === id)?.name).filter(Boolean).join(", ") : "Every category");

  return (
    <Page
      title="Deals and banners"
      sub="What shows at the top of Deals and the home feed"
      action={
        canEdit && (
          <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>
            New banner
          </Button>
        )
      }
    >
      <States failed={failed} loading={!data && !failed} onRetry={reload} what="Banners" />
      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          {data.banners.length === 0 ? (
            <EmptyState icon={Megaphone} title="No banners yet">
              A banner shows at the top of Deals and the home feed while it runs.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
              <table className="w-full min-w-[560px] text-body-sm">
                <thead className="bg-fill-muted text-caption text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Banner</th>
                    <th className="px-4 py-3 text-left font-medium">Shows products from</th>
                    <th className="px-4 py-3 text-left font-medium">When</th>
                    <th className="px-4 py-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.banners.map((b) => (
                    <tr key={b.id} onClick={() => setEditing(b)} className={cn("cursor-pointer border-t border-line hover:bg-fill-hover", editing !== "new" && editing?.id === b.id && "bg-brand-soft")}>
                      <td className="px-4 py-3 font-medium text-ink">{b.title}</td>
                      <td className="px-4 py-3 text-ink">{catName(b.categoryIds)}</td>
                      <td className="px-4 py-3 text-ink">
                        {day(b.startsAt)} to {day(new Date(new Date(b.endsAt).getTime() - 1).toISOString())}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill tone={STATE_PILL[b.state].tone}>{STATE_PILL[b.state].label}</StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {editing && (
            <BannerForm
              key={editing === "new" ? "new" : editing.id}
              banner={editing === "new" ? null : editing}
              categories={data.categories}
              canEdit={canEdit}
              onClose={() => setEditing(null)}
              onSaved={(d, msg) => {
                setData(d);
                setEditing(null);
                toast.success(msg);
              }}
            />
          )}
        </div>
      )}
    </Page>
  );
}

function BannerForm({ banner, categories, canEdit, onClose, onSaved }: { banner: BannerRow | null; categories: BannersData["categories"]; canEdit: boolean; onClose: () => void; onSaved: (d: BannersData, msg: string) => void }) {
  const today = ymd(new Date().toISOString());
  const [title, setTitle] = useState(banner?.title ?? "");
  const [subtitle, setSubtitle] = useState(banner?.subtitle ?? "");
  const [starts, setStarts] = useState(banner ? ymd(banner.startsAt) : today);
  // The saved end is the moment after the last day; the field shows the last day.
  const [ends, setEnds] = useState(banner ? ymd(new Date(new Date(banner.endsAt).getTime() - 1).toISOString()) : today);
  const [cats, setCats] = useState<string[]>(banner?.categoryIds ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const running = banner?.state === "live" || banner?.state === "scheduled";

  const save = async (action: "draft" | "publish" | "stop" | undefined) => {
    setBusy(action ?? "save");
    const d = await post<BannersData>("/api/admin/banners", { id: banner?.id, title, subtitle, starts, ends, categoryIds: cats, action }, (f, e) => setErrors({ [f]: e }));
    setBusy(null);
    if (d) onSaved(d, action === "publish" ? "Published" : action === "stop" ? "Stopped" : "Saved");
  };

  return (
    <Panel title={banner ? banner.title : "New banner"} onClose={onClose}>
      <div className="rounded-[var(--radius-lg)] bg-[#002583] p-4 text-white" aria-label="Preview">
        <span className="mb-2 flex gap-1" aria-hidden>
          <span className="h-1 w-8 rounded-full bg-[#ffb800]" />
          <span className="h-1 w-4 rounded-full bg-white/40" />
        </span>
        <p className="m-0 text-title-sm font-bold">{title || "Banner title"}</p>
        <p className="m-0 mt-1 text-body-sm text-white/85">{subtitle || "The line under it"}</p>
      </div>
      <TextField label="Title" value={title} maxLength={60} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} error={errors.title} />
      <TextField label="Line under it" optional value={subtitle} maxLength={60} disabled={!canEdit} onChange={(e) => setSubtitle(e.target.value)} help={`${subtitle.length} of 60 letters`} />
      {/* Correction 4: the two dates sit side by side and always fit the panel. */}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="First day" type="date" value={starts} disabled={!canEdit} onChange={(e) => setStarts(e.target.value)} error={errors.starts} fieldClassName="min-w-0" className="min-w-0" />
        <TextField label="Last day" type="date" value={ends} disabled={!canEdit} onChange={(e) => setEnds(e.target.value)} error={errors.ends} fieldClassName="min-w-0" className="min-w-0" />
      </div>
      <div className="pk-field">
        <span className="pk-label">Products from</span>
        <ChipRow label="Categories" className="flex-wrap">
          <Chip selected={cats.length === 0} onClick={() => canEdit && setCats([])}>
            Every category
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} selected={cats.includes(c.id)} onClick={() => canEdit && setCats((list) => (list.includes(c.id) ? list.filter((x) => x !== c.id) : [...list, c.id]))}>
              {c.name}
            </Chip>
          ))}
        </ChipRow>
        <p className="pk-help m-0">Shown at the top of Deals and the home feed while it runs. The categories are the theme; Deals still lists every promotion under it.</p>
      </div>
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-2">
          {running ? (
            <Button variant="danger-quiet" loading={busy === "stop"} onClick={() => void save("stop")}>
              Stop it
            </Button>
          ) : (
            <Button variant="secondary" loading={busy === "draft"} onClick={() => void save("draft")}>
              Save as draft
            </Button>
          )}
          <Button variant="primary" loading={busy === "publish" || busy === "save"} onClick={() => void save(running ? undefined : "publish")}>
            {running ? "Save" : "Publish"}
          </Button>
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------- broadcasts */

type Audience = "shop_owners" | "buyers" | "everyone";
interface BroadcastsData {
  sent: { id: string; message: string; audience: string; sentAt: string | null; recipientCount: number }[];
  markets: { id: string; name: string }[];
}

export function BroadcastsAdmin() {
  const { data, failed, reload } = useAdminData<BroadcastsData>("/api/admin/broadcasts");
  const [audience, setAudience] = useState<Audience>("everyone");
  const [markets, setMarkets] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // How many people the current choice reaches, recounted as it changes.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      void post<{ count: number }>("/api/admin/broadcasts", { action: "count", audience, marketIds: markets }).then((d) => live && d && setCount(d.count));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [audience, markets]);

  const send = async (action: "test" | "send") => {
    setBusy(action);
    setError(null);
    const d = await post<{ sent: number }>("/api/admin/broadcasts", { action, audience, marketIds: markets, message }, (_f, e) => setError(e));
    setBusy(null);
    if (!d) return;
    if (action === "test") return toast.success("Sent to you. Check your notifications.");
    toast.success(`Sent to ${d.sent} people`);
    setConfirm(false);
    setMessage("");
    reload();
  };

  const groups: { value: Audience; label: string }[] = [
    { value: "shop_owners", label: "Shop owners" },
    { value: "buyers", label: "Buyers" },
    { value: "everyone", label: "Everyone" },
  ];
  const ready = message.trim().length >= 10;

  return (
    <Page title="Broadcasts" sub="Send a message to many people at once. Use it rarely.">
      <States failed={failed} loading={!data && !failed} onRetry={reload} what="Broadcasts" />
      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <section className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5">
            <h2 className="m-0 text-title-sm text-ink">New broadcast</h2>
            <div className="pk-field">
              <span className="pk-label">Who gets it</span>
              <ChipRow label="Who gets it" className="flex-wrap">
                {groups.map((g) => (
                  <Chip key={g.value} selected={audience === g.value} onClick={() => setAudience(g.value)}>
                    {g.label}
                  </Chip>
                ))}
              </ChipRow>
              <ChipRow label="Markets" className="flex-wrap">
                <Chip selected={markets.length === 0} onClick={() => setMarkets([])}>
                  All markets
                </Chip>
                {data.markets.map((m) => (
                  <Chip key={m.id} selected={markets.includes(m.id)} onClick={() => setMarkets((l) => (l.includes(m.id) ? l.filter((x) => x !== m.id) : [...l, m.id]))}>
                    {m.name}
                  </Chip>
                ))}
              </ChipRow>
              <p className="pk-help m-0">{count == null ? "Counting…" : `${count} ${count === 1 ? "person" : "people"}. Buyers count by the nearest market they chose; shop owners by their shop's market.`}</p>
            </div>
            <TextArea label="Message" rows={4} maxLength={480} value={message} onChange={(e) => setMessage(e.target.value)} help="Sent as a notification in the app and a push to phones that allow it. SMS isn't set up yet." error={error} />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" icon={Send} loading={busy === "test"} disabled={!ready} onClick={() => void send("test")} className="text-ink-brand">
                Send a test to me
              </Button>
              <Button variant="primary" disabled={!ready || !count} onClick={() => setConfirm(true)}>
                {count ? `Send to ${count} ${count === 1 ? "person" : "people"}` : "Send"}
              </Button>
            </div>
          </section>
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
              <h2 className="m-0 text-title-sm text-ink">On a phone</h2>
              <div className="flex gap-3 rounded-[var(--radius-md)] bg-fill-muted p-3">
                <Icons.notifications className="mt-0.5 h-5 w-5 flex-none text-ink-brand" aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span className="text-body-sm font-semibold text-ink">Pakalale</span>
                  <span className="line-clamp-3 text-body-sm text-ink">{message || "Your message shows here."}</span>
                </span>
              </div>
            </section>
            <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
              <h2 className="m-0 text-title-sm text-ink">Sent before</h2>
              {data.sent.length === 0 && <p className="m-0 text-body-sm text-ink-muted">Nothing sent yet.</p>}
              {data.sent.map((b) => (
                <div key={b.id} className="flex flex-col border-t border-line pt-2 first:border-t-0 first:pt-0">
                  <span className="line-clamp-2 text-body-sm text-ink">{b.message}</span>
                  <span className="text-caption text-ink-muted">
                    {b.sentAt ? day(b.sentAt) : ""} · {b.recipientCount} {b.recipientCount === 1 ? "person" : "people"}
                  </span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Send to ${count ?? 0} ${count === 1 ? "person" : "people"}?`}
        description="It goes out now and can't be taken back."
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Back
            </Button>
            <Button variant="primary" loading={busy === "send"} onClick={() => void send("send")}>
              Send now
            </Button>
          </>
        }
      >
        <p className="m-0 rounded-[var(--radius-md)] bg-fill-muted p-3 text-body-sm text-ink">{message}</p>
      </Dialog>
    </Page>
  );
}
