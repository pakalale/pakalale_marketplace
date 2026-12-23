"use client";

import { ArrowLeft, ChevronDown, ExternalLink, EyeOff, Lightbulb } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { scrollPageTo } from "@/lib/appScroll";
import { Icons } from "@/components/icons";
import {
  Banner,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  Menu,
  Picture,
  SegmentedControl,
  SheetOrDialog,
  Skeleton,
  Switch,
  TextArea,
  TextField,
  showToast,
  type MenuAction,
} from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { useUpload } from "@/hooks/useUpload";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar } from "./ShopHome";
import { CountField, DeleteDialog } from "./ShopProducts";
import { useOwnShop } from "./useOwnShop";

const PHOTOS_MAX = 6;
const NAME_MAX = 80;
const DESCRIPTION_MAX = 1000;
const NOTE_MAX = 140;
const GROUPS_MAX = 2;
const VALUES_MAX = 12;

type Kind = "product" | "service";
type ServiceMode = "booking" | "walk_in";

interface Group {
  name: string;
  values: string[];
}

interface Values {
  kind: Kind;
  name: string;
  categoryId: string;
  price: string;
  oldPrice: string;
  costPrice: string;
  description: string;
  images: string[];
  trackStock: boolean;
  stock: string;
  groups: Group[];
  /** Stock per version, keyed by comboKey. */
  variantStock: Record<string, string>;
  serviceMode: ServiceMode;
  pickupNote: string;
  visible: boolean;
  postArrival: boolean;
}

interface Detail {
  id: string;
  slug: string | null;
  name: string;
  kind: Kind;
  price: number;
  oldPrice: number | null;
  costPrice: number | null;
  categoryId: string | null;
  description: string;
  photos: string[];
  trackStock: boolean;
  stock: number;
  serviceMode: ServiceMode | null;
  pickupNote: string | null;
  visible: boolean;
  soldIn30: number;
  optionGroups: Group[];
  variants: { values: string[]; stock: number }[];
}

type Errors = Partial<Record<"photos" | "name" | "categoryId" | "price" | "oldPrice" | "costPrice" | "stock" | "form", string>>;

const EMPTY: Values = {
  kind: "product",
  name: "",
  categoryId: "",
  price: "",
  oldPrice: "",
  costPrice: "",
  description: "",
  images: [],
  trackStock: true,
  stock: "1",
  groups: [],
  variantStock: {},
  serviceMode: "booking",
  pickupNote: "",
  visible: true,
  postArrival: true,
};

const comboKey = (values: string[]) => values.map((v) => v.toLowerCase()).join("\u0001");

function combinations(groups: Group[]): string[][] {
  if (!groups.length) return [];
  return groups.reduce<string[][]>((acc, g) => acc.flatMap((c) => g.values.map((v) => [...c, v])), [[]]);
}

const money = (v: string) => v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 10);
const plural = (name: string) => (/s$/i.test(name) ? name : `${name}s`);
/** "Colours", "Colours and sizes". */
const groupTitle = (groups: Group[]) => groups.map((g, i) => (i ? plural(g.name).toLowerCase() : plural(g.name))).join(" and ");

function fromDetail(d: Detail): Values {
  const variantStock: Record<string, string> = {};
  for (const v of d.variants) variantStock[comboKey(v.values)] = String(v.stock);
  return {
    kind: d.kind,
    name: d.name,
    categoryId: d.categoryId ?? "",
    price: String(d.price),
    oldPrice: d.oldPrice ? String(d.oldPrice) : "",
    costPrice: d.costPrice !== null ? String(d.costPrice) : "",
    description: d.description,
    images: d.photos,
    trackStock: d.trackStock,
    stock: String(d.stock),
    groups: d.optionGroups,
    variantStock,
    serviceMode: d.serviceMode ?? "booking",
    pickupNote: d.pickupNote ?? "",
    visible: d.visible,
    postArrival: false,
  };
}

function toBody(v: Values) {
  return {
    kind: v.kind,
    name: v.name,
    categoryId: v.categoryId,
    price: Number(v.price),
    oldPrice: v.oldPrice ? Number(v.oldPrice) : null,
    costPrice: v.costPrice ? Number(v.costPrice) : null,
    description: v.description,
    images: v.images,
    trackStock: v.trackStock,
    stock: Number(v.stock || 0),
    options: v.groups,
    variants: combinations(v.groups).map((values) => ({ values, stock: Number(v.variantStock[comboKey(values)] || 0) })),
    serviceMode: v.serviceMode,
    pickupNote: v.pickupNote,
    visible: v.visible,
    postArrival: v.postArrival,
  };
}

function check(v: Values, step: 1 | 2 | 3): Errors {
  const e: Errors = {};
  if (step === 1) {
    if (!v.images.length) e.photos = "Add at least one photo.";
  } else if (step === 2) {
    if (v.name.trim().length < 2) e.name = "Give it a name.";
    if (!v.categoryId) e.categoryId = "Choose a category.";
    const price = Number(v.price);
    if (!v.price || !(price > 0)) e.price = "Enter the price.";
    if (v.oldPrice && Number(v.oldPrice) > 0 && price > 0 && Number(v.oldPrice) <= price) e.oldPrice = "Make it more than the price, or leave it empty.";
  } else if (v.kind === "product" && v.trackStock && !v.groups.length && (v.stock === "" || !Number.isInteger(Number(v.stock)))) {
    e.stock = "Enter how many you have.";
  }
  return e;
}

const draftKey = (userId: string) => `pakalale-product-draft:${userId}`;
function readDraft(userId: string): Values | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Values>) } : null;
  } catch {
    return null;
  }
}

/** Adding a product (three steps on phones) or editing one (one page). */
export function ProductForm({ productId }: { productId?: string }) {
  const editing = Boolean(productId);
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [values, setValues] = useState<Values>(EMPTY);
  const [initial, setInitial] = useState<string>(JSON.stringify(EMPTY));
  const [detail, setDetail] = useState<Detail | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[] | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "error" | "missing">("loading");
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draftSeen, setDraftSeen] = useState(false);

  useEffect(() => {
    let active = true;
    const url = productId ? `/api/shop/products/${productId}` : "/api/shop/products?only=categories";
    fetch(url)
      .then(async (r) => {
        if (r.status === 404) return "missing" as const;
        if (!r.ok) throw new Error("load");
        return (await r.json()) as { product?: Detail; categories: { id: string; name: string }[] };
      })
      .then((d) => {
        if (!active) return;
        if (d === "missing") return setLoad("missing");
        setCategories(d.categories);
        if (d.product) {
          const v = fromDetail(d.product);
          setDetail(d.product);
          setValues(v);
          setInitial(JSON.stringify(v));
        }
        setLoad("ready");
      })
      .catch(() => active && setLoad("error"));
    return () => {
      active = false;
    };
  }, [productId, attempt]);

  const dirty = JSON.stringify(values) !== initial;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // A draft saved on this device, offered once when adding.
  const draft = !editing && hydrated && user && !draftSeen ? readDraft(user.id) : null;

  const set = (change: Partial<Values>) => {
    setValues((v) => ({ ...v, ...change }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(change)) delete next[(k === "images" ? "photos" : k) as keyof Errors];
      delete next.form;
      return next;
    });
  };

  const isService = values.kind === "service";
  const combos = useMemo(() => combinations(values.groups), [values.groups]);
  const variantTotal = combos.reduce((sum, c) => sum + (Number(values.variantStock[comboKey(c)]) || 0), 0);

  const goBack = () => router.push("/shop/products");
  const leave = () => (dirty ? setLeaving(true) : goBack());

  const saveDraft = () => {
    if (!user) return;
    try {
      localStorage.setItem(draftKey(user.id), JSON.stringify(values));
      setInitial(JSON.stringify(values));
      showToast("Draft saved on this phone");
    } catch {
      showToast("Couldn't save the draft");
    }
  };

  const next = () => {
    const e = check(values, step);
    setErrors(e);
    if (Object.keys(e).length) return;
    setStep((s) => (s === 1 ? 2 : 3));
    scrollPageTo(0);
  };

  const submit = async () => {
    // Desktop and editing show every section at once: check them all.
    const all = { ...check(values, 1), ...check(values, 2), ...check(values, 3) };
    setErrors(all);
    if (Object.keys(all).length) {
      if (!editing) setStep(all.photos ? 1 : all.name || all.categoryId || all.price || all.oldPrice ? 2 : 3);
      showToast("Check the fields marked in red");
      return;
    }
    setSaving(true);
    const r = await fetch(editing ? `/api/shop/products/${productId}` : "/api/shop/products", {
      method: editing ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(toBody(values)),
    }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSaving(false);
    if (!r?.ok) {
      setErrors({ form: d?.error ?? "Couldn't save. Check your connection and try again." });
      return;
    }
    if (editing) {
      setInitial(JSON.stringify(values));
      setDetail((x) => (x ? { ...x, name: values.name, visible: values.visible, slug: x.slug } : x));
      showToast("Changes saved");
      return;
    }
    if (user) localStorage.removeItem(draftKey(user.id));
    setInitial(JSON.stringify(values));
    showToast(d?.postId ? `${values.name} is in your shop and posted as a New arrival` : `${values.name} is in your shop`);
    router.replace("/shop/products");
  };

  const title = editing ? detail?.name || "Edit product" : "Add a product";
  const subtitle = detail
    ? [detail.visible ? "Live in your shop" : "Hidden from your shop", `${formatNumber(detail.soldIn30)} sold in 30 days`].join(" · ")
    : null;
  const stepNames = ["Photos", "Details", isService ? "Booking" : "Stock"];
  const onStep = (n: 1 | 2 | 3) => (!editing && step !== n ? "max-lg:hidden" : "");

  if (load === "missing") {
    return (
      <>
        <PhoneHeader title="Product not found" onClose={goBack} back />
        <EmptyState icon={Icons.products} title="This product isn't in your shop" action={<Button href="/shop/products">Back to products</Button>}>
          It may have been deleted.
        </EmptyState>
      </>
    );
  }

  const primary = (
    <Button variant="primary" loading={saving} disabled={load !== "ready"} onClick={() => void submit()} className="max-lg:flex-1">
      {editing ? "Save changes" : "Publish product"}
    </Button>
  );

  // ---- Sections -------------------------------------------------------------

  const photos = (
    <Card title="Photos" titleClassName={editing ? undefined : "max-lg:hidden"} className={cn("max-lg:order-1", onStep(1))}>
      {!editing && <h2 className="m-0 text-title font-semibold text-ink lg:hidden">Add photos</h2>}
      <p className="m-0 text-body-sm text-ink-muted">Up to {PHOTOS_MAX}. The first one is the cover. Drag to change the order, or tap a photo.</p>
      <PhotoGrid images={values.images} onChange={(images) => set({ images })} error={errors.photos} />
      {!editing && (
        <Banner tone="info" icon={Lightbulb} title="Good photos sell" className="lg:hidden">
          Use daylight and a plain background. Show the whole item, then the details.
        </Banner>
      )}
    </Card>
  );

  const details = (
    <Card title="Details" className={cn("max-lg:order-2", onStep(2))} titleClassName={editing ? undefined : "max-lg:sr-only"}>
      <div className="pk-field">
        <span className="pk-label" id="kind-label">
          What is it?
        </span>
        <SegmentedControl
          label="What is it?"
          value={values.kind}
          onChange={(kind) => set({ kind })}
          options={[
            { value: "product", label: "A product" },
            { value: "service", label: "A service" },
          ]}
        />
      </div>
      <TextField
        label="Name"
        value={values.name}
        maxLength={NAME_MAX}
        onChange={(e) => set({ name: e.target.value })}
        help={isService ? "Say what it is and how long it takes." : "Say what it is, then the size or colour."}
        error={errors.name}
        placeholder={isService ? "Event photo shoot, 2 hours" : "Wooden photo frame, A4"}
      />
      <div className="pk-field">
        <label className="pk-label" htmlFor="product-category">
          Category
        </label>
        {categories ? (
          <div className={cn("pk-input relative", errors.categoryId && "pk-input-error")}>
            <select
              id="product-category"
              className="appearance-none pr-8"
              value={values.categoryId}
              onChange={(e) => set({ categoryId: e.target.value })}
              aria-invalid={Boolean(errors.categoryId)}
              aria-describedby={errors.categoryId ? "category-error" : undefined}
            >
              <option value="">Choose a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pk-ico pointer-events-none absolute right-3 text-ink-muted" aria-hidden />
          </div>
        ) : (
          <Skeleton className="h-12 w-full rounded-[var(--radius-md)]" />
        )}
        {errors.categoryId && (
          <p id="category-error" className="pk-help pk-help-error m-0" role="alert">
            <Icons.error className="pk-ico-sm" aria-hidden />
            <span>{errors.categoryId}</span>
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Price" prefix="K" inputMode="decimal" value={values.price} onChange={(e) => set({ price: money(e.target.value) })} error={errors.price} />
        <TextField
          label="Old price"
          optional
          prefix="K"
          inputMode="decimal"
          placeholder="0"
          value={values.oldPrice}
          onChange={(e) => set({ oldPrice: money(e.target.value) })}
          help={errors.oldPrice ? undefined : "Shows as crossed out"}
          error={errors.oldPrice}
        />
      </div>
      <TextField
        label="What you paid"
        optional
        prefix="K"
        inputMode="decimal"
        value={values.costPrice}
        onChange={(e) => set({ costPrice: money(e.target.value) })}
        help={
          Number(values.costPrice) > 0 && Number(values.price) > 0
            ? `Only you see this. You make ${formatMoney(Number(values.price) - Number(values.costPrice))} on each one.`
            : "Only you see this. Your sales book uses it to show profit."
        }
        error={errors.costPrice}
      />
      <TextArea label="Description" optional value={values.description} maxLength={DESCRIPTION_MAX} rows={4} onChange={(e) => set({ description: e.target.value })} />
    </Card>
  );

  const stock = (
    <Card title={isService ? "Booking" : "Stock"} className={cn("max-lg:order-3", onStep(3))} titleClassName={editing ? undefined : "max-lg:sr-only"}>
      {isService ? (
        <div className="pk-field">
          <span className="pk-label">How do buyers get it?</span>
          <SegmentedControl
            label="How do buyers get it?"
            value={values.serviceMode}
            onChange={(serviceMode) => set({ serviceMode })}
            options={[
              { value: "booking", label: "Book a date" },
              { value: "walk_in", label: "Walk in" },
            ]}
          />
          <p className="pk-help m-0">{values.serviceMode === "booking" ? "Buyers order it, then you agree the date in chat." : "Buyers come to your shop when it's open."}</p>
        </div>
      ) : (
        <>
          <Switch
            label="Track stock"
            description={values.trackStock ? "We hide “Add to cart” when it runs out." : "Buyers can always order it. Check you have it when you confirm."}
            checked={values.trackStock}
            onChange={(e) => set({ trackStock: e.target.checked })}
          />
          {values.trackStock &&
            (values.groups.length ? (
              <CountField id="stock-total" label="How many do you have?" readOnly value={String(variantTotal)} onChange={() => setOptionsOpen(true)} help={`Total of all ${values.groups.map((g) => plural(g.name).toLowerCase()).join(" and ")}`} />
            ) : (
              <>
                <CountField id="stock-count" label="How many do you have?" value={values.stock} onChange={(stock) => set({ stock })} />
                {errors.stock && (
                  <p className="pk-help pk-help-error m-0" role="alert">
                    <Icons.error className="pk-ico-sm" aria-hidden />
                    <span>{errors.stock}</span>
                  </p>
                )}
              </>
            ))}
          {values.groups.length > 0 && (
            <section className="rounded-[var(--radius-lg)] border border-line p-4" aria-labelledby="versions-title">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 id="versions-title" className="m-0 text-body font-semibold text-ink">
                  {groupTitle(values.groups)}
                </h3>
                <Button variant="ghost" size="sm" icon={Icons.edit} onClick={() => setOptionsOpen(true)}>
                  Edit
                </Button>
              </div>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {combos.map((c) => (
                  <li key={comboKey(c)} className="flex items-center justify-between gap-3 text-body text-ink">
                    <span className="min-w-0 truncate">{c.join(" · ")}</span>
                    <span className="flex-none text-caption text-ink-muted">{values.trackStock ? `${formatNumber(Number(values.variantStock[comboKey(c)]) || 0)} in stock` : "Available"}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {values.groups.length < GROUPS_MAX && (
            <Button icon={Icons.add} block onClick={() => setOptionsOpen(true)}>
              Add sizes or colours
            </Button>
          )}
        </>
      )}
      <TextField
        label={isService ? "Note for buyers" : "Pickup note"}
        optional
        value={values.pickupNote}
        maxLength={NOTE_MAX}
        onChange={(e) => set({ pickupNote: e.target.value })}
        placeholder={isService ? "Bring your own outfit. Takes about 2 hours." : "Ready the same day. Ask at the front desk."}
      />
      <Switch label="Show in my shop" description={values.visible ? undefined : "Customers can't see it or order it."} checked={values.visible} onChange={(e) => set({ visible: e.target.checked, ...(e.target.checked ? {} : { postArrival: false }) })} />
      {!editing && (
        <Switch label="Also post it as a New arrival" description="It goes into nearby feeds today." checked={values.postArrival} disabled={!values.visible} onChange={(e) => set({ postArrival: e.target.checked })} />
      )}
    </Card>
  );

  const danger = editing && detail && (
    <Card title="Delete product" titleClassName="text-danger" className="max-lg:order-4">
      <p className="m-0 text-body-sm text-ink-muted">Old orders keep their details. You can hide it instead.</p>
      <div className="flex flex-wrap gap-2">
        {detail.visible && (
          <Button size="sm" icon={EyeOff} onClick={() => set({ visible: false })} disabled={!values.visible}>
            Hide instead
          </Button>
        )}
        <Button size="sm" variant="danger-quiet" icon={Icons.delete} onClick={() => setDeleting(true)}>
          Delete
        </Button>
      </div>
    </Card>
  );

  // ---- Page ------------------------------------------------------------------

  return (
    <>
      <PhoneHeader
        title={editing ? "Edit product" : "Add a product"}
        back={editing}
        onClose={leave}
        action={
          !editing && (
            <Button variant="ghost" size="sm" onClick={saveDraft} disabled={load !== "ready"}>
              Save draft
            </Button>
          )
        }
      />
      <ShopDesktopBar shop={shop} />

      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-4 pb-28 pt-3 lg:px-8 lg:pb-10 lg:pt-6">
        {/* Desktop heading */}
        <div className="hidden flex-col gap-3 lg:flex">
          <Link href="/shop/products" className="inline-flex w-fit items-center gap-1 text-body-sm font-medium text-ink-brand hover:underline" onClick={(e) => { if (dirty) { e.preventDefault(); setLeaving(true); } }}>
            <ArrowLeft className="pk-ico-sm" aria-hidden />
            Products
          </Link>
          <div className="flex items-end justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="m-0 truncate text-headline text-ink">{load === "loading" && editing ? <Skeleton line className="w-64" /> : title}</h1>
              {subtitle && <p className="m-0 text-body-sm text-ink-muted">{subtitle}</p>}
            </div>
            <div className="flex flex-none items-center gap-2">
              {detail?.slug && detail.visible && (
                <Button variant="ghost" icon={ExternalLink} href={`/p/${detail.slug}`}>
                  View in shop
                </Button>
              )}
              {primary}
            </div>
          </div>
        </div>

        {/* Phone steps */}
        {!editing && (
          <div className="flex flex-col gap-2 lg:hidden" aria-live="polite">
            <div className="flex items-center justify-between text-caption text-ink-muted">
              <span>Step {step} of 3</span>
              <span>{stepNames[step - 1]}</span>
            </div>
            <div className="grid grid-cols-3 gap-1" aria-hidden>
              {[1, 2, 3].map((n) => (
                <span key={n} className={cn("h-1 rounded-full", n <= step ? "bg-ink-brand" : "bg-fill-muted")} />
              ))}
            </div>
          </div>
        )}

        {draft && (
          <Banner
            tone="brand"
            title="You have a draft"
            actions={
              <>
                <Button
                  size="sm"
                  variant="brand"
                  onClick={() => {
                    setValues(draft);
                    setDraftSeen(true);
                  }}
                >
                  Carry on
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (user) localStorage.removeItem(draftKey(user.id));
                    setDraftSeen(true);
                  }}
                >
                  Start over
                </Button>
              </>
            }
          >
            {draft.name ? `${draft.name}, saved on this device.` : "Saved on this device."}
          </Banner>
        )}

        {errors.form && (
          <Banner tone="danger" title="Not saved">
            {errors.form}
          </Banner>
        )}

        {load === "error" ? (
          <Banner tone="danger" title="This didn't load" actions={<Button size="sm" onClick={() => { setLoad("loading"); setAttempt((n) => n + 1); }}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        ) : load === "loading" && editing ? (
          <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading the product">
            <Skeleton className="h-[320px] rounded-[var(--radius-lg)]" />
            <Skeleton className="h-[480px] rounded-[var(--radius-lg)]" />
          </div>
        ) : (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            <div className="flex flex-col gap-4 max-lg:contents lg:flex-1">
              {photos}
              {stock}
            </div>
            <div className="flex flex-col gap-4 max-lg:contents lg:flex-1">
              {details}
              {danger}
            </div>
          </div>
        )}
      </div>

      {/* Phone footer */}
      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex lg:hidden gap-3 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
        {editing ? (
          primary
        ) : (
          <>
            <Button className="flex-1" onClick={() => (step === 1 ? leave() : setStep((s) => (s === 3 ? 2 : 1)))}>
              Back
            </Button>
            {step < 3 ? (
              <Button variant="primary" className="flex-[2]" onClick={next} disabled={load !== "ready"}>
                {step === 1 ? "Next: details" : isService ? "Next: booking" : "Next: stock"}
              </Button>
            ) : (
              <Button variant="primary" className="flex-[2]" loading={saving} onClick={() => void submit()}>
                Publish product
              </Button>
            )}
          </>
        )}
      </div>

      <OptionsEditor
        open={optionsOpen}
        groups={values.groups}
        stock={values.variantStock}
        trackStock={values.trackStock}
        onClose={() => setOptionsOpen(false)}
        onSave={(groups, variantStock) => {
          set({ groups, variantStock });
          setOptionsOpen(false);
        }}
      />

      <Dialog
        open={leaving}
        onOpenChange={setLeaving}
        title={editing ? "Leave without saving?" : "Leave this product?"}
        description={editing ? "Your changes will be lost." : "Save it as a draft on this device to finish it later."}
        actions={
          <>
            <Button onClick={() => setLeaving(false)}>Keep editing</Button>
            {!editing && (
              <Button
                variant="brand"
                onClick={() => {
                  saveDraft();
                  goBack();
                }}
              >
                Save draft
              </Button>
            )}
            <Button variant="danger-quiet" onClick={() => { setInitial(JSON.stringify(values)); goBack(); }}>
              {editing ? "Leave" : "Discard"}
            </Button>
          </>
        }
      />

      {deleting && detail && (
        <DeleteDialog
          product={{ id: detail.id, name: detail.name, visible: detail.visible }}
          onClose={() => setDeleting(false)}
          onHide={async () => {
            setDeleting(false);
            const r = await fetch(`/api/shop/products/${detail.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ visible: false }) }).catch(() => null);
            if (!r?.ok) return showToast("Couldn't hide it. Try again.");
            setDetail({ ...detail, visible: false });
            setValues((v) => ({ ...v, visible: false }));
            setInitial((i) => JSON.stringify({ ...(JSON.parse(i) as Values), visible: false }));
            showToast(`${detail.name} is hidden. Customers can't see it.`);
          }}
          onDeleted={() => {
            setInitial(JSON.stringify(values));
            showToast(`${detail.name} is deleted`);
            router.replace("/shop/products");
          }}
        />
      )}
    </>
  );
}

function PhoneHeader({ title, back, onClose, action }: { title: string; back?: boolean; onClose: () => void; action?: ReactNode }) {
  return (
    <header className="pk-topbar pk-shell-mobile-only gap-2">
      <IconButton icon={back ? Icons.back : Icons.close} label={back ? "Back to products" : "Close"} onClick={onClose} />
      <h1 className="m-0 min-w-0 flex-1 truncate text-title font-semibold text-ink">{title}</h1>
      {action}
    </header>
  );
}

function Card({ title, titleClassName, className, children }: { title?: string; titleClassName?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("flex flex-col gap-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-5", className)}>
      {title && <h2 className={cn("m-0 text-title font-semibold text-ink", titleClassName)}>{title}</h2>}
      {children}
    </section>
  );
}

/** Photos in their order: the first is the cover. Drag (mouse) or tap a photo to move it. */
function PhotoGrid({ images, onChange, error }: { images: string[]; onChange: (images: string[]) => void; error?: string }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [pending, setPending] = useState(0);
  const { upload } = useUpload({ folder: "pakalale/products", type: "image" });

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setFailed(false);
    const picked = Array.from(files).slice(0, PHOTOS_MAX - images.length);
    setPending(picked.length);
    let current = images;
    for (const file of picked) {
      const result = await upload(file);
      setPending((n) => n - 1);
      if (result) {
        current = [...current, result.url];
        onChange(current);
      } else setFailed(true);
    }
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  const menu = (i: number): MenuAction[] => [
    ...(i > 0 ? [{ label: "Make it the cover", icon: Icons.photos, onSelect: () => move(i, 0) }] : []),
    ...(i > 0 ? [{ label: "Move earlier", icon: Icons.back, onSelect: () => move(i, i - 1) }] : []),
    ...(i < images.length - 1 ? [{ label: "Move later", icon: Icons.open, onSelect: () => move(i, i + 1) }] : []),
    { label: "Remove", icon: Icons.delete, danger: true, onSelect: () => onChange(images.filter((_, j) => j !== i)) },
  ];

  const room = PHOTOS_MAX - images.length - pending;
  // Grey boxes keep the first row's shape until it's filled, as designed.
  const placeholders = Math.max(0, 3 - images.length - pending);

  return (
    <div className="flex flex-col gap-2">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0" aria-label="Photos">
        {images.map((src, i) => (
          <li
            key={src}
            draggable
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e: DragEvent) => e.preventDefault()}
            onDrop={() => {
              if (dragFrom !== null) move(dragFrom, i);
              setDragFrom(null);
            }}
            onDragEnd={() => setDragFrom(null)}
            className={cn("relative aspect-square", dragFrom === i && "opacity-50")}
          >
            <Menu
              trigger={
                <button type="button" className="block size-full overflow-hidden rounded-[var(--radius-lg)] focus-visible:outline-2" aria-label={`Photo ${i + 1}${i === 0 ? ", the cover" : ""}. Move or remove`}>
                  <Picture src={src} alt="" sizes="(min-width: 1024px) 160px, 33vw" className="size-full" />
                </button>
              }
              items={menu(i)}
            />
            {i === 0 && <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-brand-soft px-2 py-0.5 text-caption font-semibold text-ink-brand">Cover</span>}
          </li>
        ))}
        {Array.from({ length: pending }, (_, i) => (
          <li key={`up-${i}`} className="aspect-square">
            <Skeleton className="size-full rounded-[var(--radius-lg)]" />
          </li>
        ))}
        {Array.from({ length: placeholders }, (_, i) => (
          <li key={`ph-${i}`} className="relative grid aspect-square place-items-center rounded-[var(--radius-lg)] bg-fill-muted text-ink-disabled" aria-hidden>
            <Icons.photos className="pk-ico-lg" />
            {images.length === 0 && i === 0 && <span className="absolute bottom-2 left-2 rounded-full bg-surface px-2 py-0.5 text-caption font-semibold text-ink-brand">Cover</span>}
          </li>
        ))}
        {room > 0 && (
          <>
            <li className="aspect-square">
              <AddTile icon={Icons.takePhoto} label="Take photo" onClick={() => camera.current?.click()} />
            </li>
            <li className="aspect-square">
              <AddTile icon={Icons.photos} label="From gallery" onClick={() => gallery.current?.click()} />
            </li>
          </>
        )}
      </ul>
      {(error || failed) && (
        <p className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>{failed ? "A photo didn't upload. Try again." : error}</span>
        </p>
      )}
    </div>
  );
}

function AddTile({ icon: Icon, label, onClick }: { icon: typeof Icons.photos; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex size-full flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-line-strong text-body-sm text-ink-muted hover:bg-fill-hover">
      <Icon className="pk-ico" aria-hidden />
      {label}
    </button>
  );
}

const SUGGESTED = ["Colour", "Size"];

/** Sizes or colours: up to two kinds of choice, and the stock of each version. */
function OptionsEditor({
  open,
  groups,
  stock,
  trackStock,
  onClose,
  onSave,
}: {
  open: boolean;
  groups: Group[];
  stock: Record<string, string>;
  trackStock: boolean;
  onClose: () => void;
  onSave: (groups: Group[], stock: Record<string, string>) => void;
}) {
  const [draft, setDraft] = useState<Group[]>(groups);
  const [counts, setCounts] = useState<Record<string, string>>(stock);
  const [typing, setTyping] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  // Each time it opens, start from the form's values.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(groups.length ? groups : [{ name: "Colour", values: [] }]);
      setCounts(stock);
      setTyping([]);
      setError(null);
    }
  }

  const setGroup = (i: number, g: Partial<Group>) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...g } : x)));
  const addValue = (i: number) => {
    const v = (typing[i] ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    if (!v) return;
    const g = draft[i];
    if (g.values.some((x) => x.toLowerCase() === v.toLowerCase())) return setError(`${v} is already there.`);
    if (g.values.length >= VALUES_MAX) return setError(`Up to ${VALUES_MAX} of each.`);
    setGroup(i, { values: [...g.values, v] });
    setTyping((t) => Object.assign([...t], { [i]: "" }));
    setError(null);
  };

  const live = draft.filter((g) => g.name.trim() && g.values.length);
  const combos = combinations(live);

  const save = () => {
    const named = draft.filter((g) => g.name.trim() || g.values.length);
    if (named.some((g) => !g.name.trim())) return setError("Name each choice, like Colour or Size.");
    if (named.some((g) => !g.values.length)) return setError(`Add at least one ${named.find((g) => !g.values.length)!.name.toLowerCase()}.`);
    const names = named.map((g) => g.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) return setError("Each choice needs its own name.");
    if (combinations(named).length > 60) return setError("That's too many versions. Use fewer colours or sizes.");
    onSave(named.map((g) => ({ name: g.name.trim(), values: g.values })), counts);
  };

  return (
    <SheetOrDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Sizes or colours"
      description="Buyers choose one when they order."
      wide
      footer={
        <div className="flex gap-3">
          {groups.length > 0 && (
            <Button variant="danger-quiet" onClick={() => onSave([], {})}>
              Remove all
            </Button>
          )}
          <Button variant="brand" className="flex-1" onClick={save}>
            Done
          </Button>
        </div>
      }
      actions={
        <>
          {groups.length > 0 && (
            <Button variant="danger-quiet" onClick={() => onSave([], {})}>
              Remove all
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="brand" onClick={save}>
            Done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {draft.map((g, i) => (
          <fieldset key={i} className="m-0 flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-line p-3">
            <legend className="sr-only">Choice {i + 1}</legend>
            <div className="flex items-end gap-2">
              <TextField label="Choice" className="min-w-0 flex-1" value={g.name} maxLength={30} placeholder="Colour" onChange={(e) => setGroup(i, { name: e.target.value })} />
              <IconButton icon={Icons.delete} label={`Remove ${g.name || "this choice"}`} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} />
            </div>
            {!g.name && (
              <div className="flex gap-2">
                {SUGGESTED.filter((s) => !draft.some((x) => x.name === s)).map((s) => (
                  <Button key={s} size="sm" onClick={() => setGroup(i, { name: s })}>
                    {s}
                  </Button>
                ))}
              </div>
            )}
            {g.values.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={`${g.name || "Choice"} options`}>
                {g.values.map((v) => (
                  <li key={v}>
                    <button type="button" className="pk-chip" aria-label={`Remove ${v}`} onClick={() => setGroup(i, { values: g.values.filter((x) => x !== v) })}>
                      <span>{v}</span>
                      <Icons.close className="pk-ico-sm" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addValue(i);
              }}
            >
              <TextField
                label={`Add a ${(g.name || "choice").toLowerCase()}`}
                className="min-w-0 flex-1"
                value={typing[i] ?? ""}
                maxLength={30}
                placeholder={g.name.toLowerCase().startsWith("size") ? "M, 42, A4…" : "Brown"}
                onChange={(e) => setTyping((t) => Object.assign([...t], { [i]: e.target.value }))}
              />
              <Button type="submit" icon={Icons.add}>
                Add
              </Button>
            </form>
          </fieldset>
        ))}
        {draft.length < GROUPS_MAX && (
          <Button icon={Icons.add} onClick={() => setDraft((d) => [...d, { name: d.some((x) => x.name === "Size") ? "" : "Size", values: [] }])}>
            Add another choice
          </Button>
        )}

        {trackStock && combos.length > 0 && (
          <section className="flex flex-col gap-2" aria-labelledby="version-stock">
            <h3 id="version-stock" className="m-0 text-body font-semibold text-ink">
              How many of each?
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {combos.map((c) => {
                const k = comboKey(c);
                return (
                  <li key={k} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate text-body text-ink">{c.join(" · ")}</span>
                    <div className="flex-none">
                      <CountField id={`v-${k}`} label={`${c.join(" · ")} in stock`} hideLabel value={counts[k] ?? "0"} onChange={(v) => setCounts((x) => ({ ...x, [k]: v }))} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {error && (
          <p className="pk-help pk-help-error m-0" role="alert">
            <Icons.error className="pk-ico-sm" aria-hidden />
            <span>{error}</span>
          </p>
        )}
      </div>
    </SheetOrDialog>
  );
}
