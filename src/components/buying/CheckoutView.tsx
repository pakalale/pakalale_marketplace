"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, Chip, EmptyState, LogoSlot, OptionCard, PhoneField, Picture, Skeleton, TextArea, TextField, TopBar, VerifiedTick } from "@/components/pk";
import { formatMoney, plural } from "@/lib/format";
import { groupLocal, isMobileNumber } from "@/lib/phone";
import { timeAndDay } from "@/lib/replyLimit";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";
import { usePushStore } from "@/store/pushStore";
import { useCartCheck, type ViewLine, type ViewShop } from "./useCartCheck";

type Payment = "cash" | "mobile_money";
type FieldError = "name" | "phone" | null;

const ERRORS: Record<Exclude<FieldError, null>, { title: string; text: string; field: string }> = {
  name: { title: "Add your name", text: "The shops need to know who is collecting.", field: "Add the name of who will collect." },
  phone: { title: "Check your phone number", text: "The shops need it to tell you when your order is ready.", field: "Enter all 9 digits, like 97 123 4567." },
};

/** "Free. Both shops are at Town Center." */
function collectText(pickups: ViewShop[]): string {
  const markets = [...new Set(pickups.map((s) => s.marketName).filter(Boolean))];
  if (pickups.length === 1) return markets.length ? `Free. The shop is at ${markets[0]}.` : "Free.";
  if (markets.length === 1) return `Free. ${pickups.length === 2 ? "Both" : `All ${pickups.length}`} shops are at ${markets[0]}.`;
  if (markets.length > 1) return `Free. The shops are at ${markets.slice(0, -1).join(", ")} and ${markets[markets.length - 1]}.`;
  return "Free.";
}

/** "Power bank, Ring light × 2, Classic suit, brown, size 40". */
function itemsLine(lines: ViewLine[]): string {
  return lines
    .map((l) => [l.name, l.variantText?.split(" · ").join(", ").toLowerCase()].filter(Boolean).join(", ") + (l.quantity > 1 ? ` × ${l.quantity}` : ""))
    .join(", ");
}

/** Phones: a plain heading. Desktop: a numbered card. */
function Section({ n, title, children, className }: { n: number; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 lg:gap-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-5", className)}>
      <h2 className="m-0 flex items-center gap-3 text-title-sm font-semibold">
        <span className="hidden size-6 flex-none items-center justify-center rounded-full bg-fill-muted text-caption font-semibold text-ink-muted lg:flex" aria-hidden>
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PickupCard({ shop, index }: { shop: ViewShop; index: number }) {
  const rows: [typeof Icons.marketLocation, string][] = [];
  const where = shop.address || shop.marketName;
  if (where) rows.push([Icons.marketLocation, shop.address && shop.marketName && !shop.address.includes(shop.marketName) ? `${shop.address}, ${shop.marketName}` : where]);
  if (shop.today) rows.push([Icons.time, shop.today]);
  if (shop.opensAt) rows.push([Icons.info, `Closed now. It opens at ${timeAndDay(shop.opensAt)} and then has 1 hour to confirm your order.`]);
  rows.push([Icons.ordersCustomer, itemsLine(shop.included)]);
  return (
    <div className="pk-card pk-card-pad flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <Avatar name={shop.name} src={shop.logo} kind="shop" />
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-center gap-1 text-body font-semibold">
            <span className="truncate">{shop.name}</span>
            {shop.verified && <VerifiedTick />}
          </p>
          <p className="m-0 text-caption text-ink-muted">Pickup {index}</p>
        </div>
        <span className="text-title-sm font-semibold">{formatMoney(shop.subtotal)}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-body-sm text-ink">
        {rows.map(([Icon, text]) => (
          <li key={text} className="flex items-start gap-2">
            <Icon className="pk-ico-sm mt-0.5 flex-none text-ink-muted" aria-hidden />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FinePrint({ orders }: { orders: number }) {
  return (
    <p className="m-0 text-caption text-ink-muted">
      You can cancel any time before you collect. By placing {orders > 1 ? "these orders" : "this order"} you agree to the{" "}
      <Link href="/legal/terms" className="underline underline-offset-2">
        Terms
      </Link>
      .
    </p>
  );
}

/**
 * Checkout (/customer/checkout): collect at the shop, pick a day, who is
 * collecting and their number, how they'll pay at pickup. Places one order
 * per shop, all or none. Delivery and paying online show as coming soon.
 */
export function CheckoutView() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const removeLines = useCartStore((s) => s.removeLines);
  const cart = useCartCheck();
  const [nameInput, setName] = useState<string | null>(null);
  const [phoneInput, setPhone] = useState<string | null>(null);
  const [chosenDay, setDay] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment>("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<FieldError>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [done, setDone] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const name = nameInput ?? [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const phone = phoneInput ?? (user?.phone ? groupLocal(user.phone) : "");
  const days = cart.collectDays;
  const day = chosenDay && days.some((d) => d.date === chosenDay) ? chosenDay : (days[0]?.date ?? null);
  const { pickups, included, total, itemCount } = cart;
  const orders = pickups.length;
  const changed = cart.changedCount > 0;
  const placeLabel = orders > 1 ? `Place ${orders} orders` : "Place order";
  const ready = cart.checked && !changed && itemCount > 0;

  const showError = (which: Exclude<FieldError, null>) => {
    setError(which);
    requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById(`checkout-${which}`)?.focus({ preventScroll: true });
    });
  };

  const place = async () => {
    if (!ready || placing) return;
    if (name.trim().length < 2) return showError("name");
    if (!isMobileNumber(phone)) return showError("phone");
    setError(null);
    setFailure(null);
    setPlacing(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: included.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity, price: l.price })),
          collectBy: day,
          name: name.trim(),
          phone,
          payment,
          note: note.trim() || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        await logout();
        router.push(`/login?next=${encodeURIComponent("/customer/checkout")}`);
        return;
      }
      if (!response.ok) {
        if (data.code === "PHONE_INVALID") return showError("phone");
        if (data.code === "NAME_REQUIRED") return showError("name");
        if (data.code === "CART_CHANGED") {
          // The cart compares what changed with what's stored, then explains it.
          router.push("/cart");
          return;
        }
        if (data.code === "COLLECT_DAY") {
          setFailure("That day isn't open any more. Choose another day to collect.");
          cart.retry();
          return;
        }
        setFailure(data.error || "We couldn't place your order. Try again.");
        return;
      }
      const ids = (data.orders as { id: string }[]).map((o) => o.id);
      setDone(true);
      removeLines(included.map((l) => ({ productId: l.productId, variantId: l.variantId })));
      void usePushStore.getState().suggest("order");
      router.replace(`/customer/checkout/placed?orders=${ids.join(",")}`);
    } catch {
      setFailure("No connection. Your order wasn't placed; try again.");
    } finally {
      setPlacing(false);
    }
  };

  const bars = (
    <>
      <TopBar title="Checkout" backHref="/cart" />
      <DesktopBar />
    </>
  );

  if (done || !cart.mounted) {
    return (
      <div className="flex min-h-dvh flex-col" aria-busy="true">
        {bars}
        <div className="mx-auto flex w-full max-w-[1072px] flex-col gap-3 p-4 lg:px-0 lg:pt-6">
          <Skeleton className="h-24 rounded-[var(--radius-lg)]" />
          <Skeleton className="h-48 rounded-[var(--radius-lg)]" />
        </div>
      </div>
    );
  }

  if (cart.shops.length === 0) {
    return (
      <div className="flex min-h-dvh flex-col">
        {bars}
        <div className="mx-auto w-full max-w-[688px] p-4 lg:pt-6">
          <div className="pk-card">
            <EmptyState icon={Icons.cart} title="Your cart is empty" action={<Button variant="primary" href="/markets">Browse markets</Button>}>
              Add products from any shop, then come back to check out.
            </EmptyState>
          </div>
        </div>
      </div>
    );
  }

  const fieldError = error ? ERRORS[error] : null;

  return (
    <div className="flex min-h-dvh flex-col">
      {bars}
      <div className="mx-auto w-full max-w-[1072px] flex-1 px-4 pb-6 pt-4 lg:px-0 lg:pt-6">
        <div className="mb-4 hidden lg:block">
          <h1 className="m-0 text-title font-semibold">Checkout</h1>
          <p className="m-0 mt-1 text-body-sm text-ink-muted">{orders > 1 ? `${orders} orders, one for each shop` : `1 order from ${pickups[0]?.name ?? "the shop"}`}</p>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-6 lg:gap-4">
            {changed && (
              <Banner tone="warning" icon={Icons.warning} title="Some items in your cart changed" actions={<Button size="sm" href="/cart">Review cart</Button>}>
                Check them in your cart before you place your order.
              </Banner>
            )}
            {cart.status === "error" && (
              <Banner tone="danger" title="We couldn't check your cart" actions={<Button size="sm" onClick={cart.retry}>Try again</Button>}>
                Check your connection, then try again.
              </Banner>
            )}
            {failure && <Banner tone="danger" title={failure} />}

            <Section n={1} title="How you get it">
              <div className="flex flex-col gap-2" role="radiogroup" aria-label="How you get it">
                <OptionCard title="Collect at the shop" description={collectText(pickups)} checked onSelect={() => undefined} />
                {/* Delivery returns with its address and price step once the courier integration is on (BACKEND_TODO B43). */}
                <OptionCard title="Delivery" description="Coming soon" checked={false} disabled onSelect={() => undefined} trailing={<LogoSlot name="Yango" size="sm" comingSoon />} />
              </div>
            </Section>

            <Section n={2} title={orders > 1 ? "Pickups" : "Pickup"}>
              {cart.checked ? (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {pickups.map((shop, i) => (
                    <PickupCard key={shop.id} shop={shop} index={i + 1} />
                  ))}
                </div>
              ) : (
                <Skeleton className="h-36 rounded-[var(--radius-lg)]" />
              )}
              <div className="mt-3 flex flex-col gap-2 lg:mt-1">
                <h3 className="m-0 text-title-sm font-semibold lg:hidden">When will you collect?</h3>
                {days.length > 0 ? (
                  <>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="When will you collect?">
                      {days.map((d) => (
                        <Chip key={d.date} selected={d.date === day} onClick={() => setDay(d.date)}>
                          {d.label}
                        </Chip>
                      ))}
                    </div>
                    <p className="m-0 text-caption text-ink-muted">{orders > 1 ? "The shops set your items aside until then." : "The shop sets your items aside until then."}</p>
                  </>
                ) : cart.checked ? (
                  <p className="m-0 text-body-sm text-ink-muted">Collect while the {orders > 1 ? "shops are" : "shop is"} open. {orders > 1 ? "They" : "It"} set your items aside for you.</p>
                ) : (
                  <Skeleton className="h-11 w-64 rounded-full" />
                )}
              </div>
            </Section>

            <div ref={errorRef} className="scroll-mt-20 lg:scroll-mt-24">
              {fieldError && (
                <Banner tone="danger" icon={Icons.error} title={fieldError.title} className="mb-4">
                  {fieldError.text}
                </Banner>
              )}
              <Section n={3} title="Your details">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <TextField
                    id="checkout-name"
                    label="Your name"
                    autoComplete="name"
                    value={name}
                    maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    error={error === "name" ? fieldError?.field : null}
                  />
                  <PhoneField
                    id="checkout-phone"
                    label="Phone number"
                    value={phone}
                    maxLength={16}
                    onChange={(e) => setPhone(e.target.value)}
                    help={orders > 1 ? "The shops call or SMS this number about your order." : "The shop calls or SMSes this number about your order."}
                    error={error === "phone" ? fieldError?.field : null}
                  />
                </div>
              </Section>
            </div>

            <Section n={4} title="How will you pay?">
              <div className="flex flex-col gap-2" role="radiogroup" aria-label="How will you pay?">
                <OptionCard title="Cash" description="Pay the shop when you collect." checked={payment === "cash"} onSelect={() => setPayment("cash")} />
                <OptionCard
                  title="Mobile money"
                  description={
                    <span className="flex flex-col gap-2">
                      <span>Pay the shop’s number when you collect.</span>
                      <span className="flex flex-wrap gap-1">
                        <LogoSlot name="Airtel Money" size="sm" />
                        <LogoSlot name="MTN MoMo" size="sm" />
                        <LogoSlot name="Zamtel Kwacha" size="sm" />
                      </span>
                    </span>
                  }
                  checked={payment === "mobile_money"}
                  onSelect={() => setPayment("mobile_money")}
                />
                <OptionCard
                  title="Pay now online"
                  description={
                    <span className="flex flex-col gap-2">
                      <span>Coming soon</span>
                      <span className="flex flex-wrap gap-1">
                        <LogoSlot name="Visa" size="sm" comingSoon />
                        <LogoSlot name="Mastercard" size="sm" comingSoon />
                      </span>
                    </span>
                  }
                  checked={false}
                  disabled
                  onSelect={() => undefined}
                />
              </div>
              <TextArea
                label={orders > 1 ? "Note for the shops" : "Note for the shop"}
                optional
                rows={3}
                placeholder="For example: I will come after 16:00"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-3"
              />
            </Section>

            {/* Phones: the summary closes the page; the total sits in the bar below. */}
            <section className="flex flex-col gap-3 lg:hidden">
              <h2 className="m-0 text-title-sm font-semibold">Summary</h2>
              <dl className="pk-card pk-card-pad m-0 flex flex-col gap-3 text-body-sm">
                {pickups.map((shop) => (
                  <div key={shop.id} className="flex justify-between gap-3">
                    <dt className="min-w-0 truncate text-ink-muted">
                      {shop.name} · {plural(shop.itemCount, "item")}
                    </dt>
                    <dd className="m-0 text-ink">{formatMoney(shop.subtotal)}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Delivery</dt>
                  <dd className="m-0 text-ink">Collect at the shop</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-line pt-3 text-body font-semibold">
                  <dt>Total</dt>
                  <dd className="m-0">{formatMoney(total)}</dd>
                </div>
              </dl>
              <FinePrint orders={orders} />
            </section>
          </div>

          <aside className="pk-card hidden flex-col gap-4 p-5 lg:sticky lg:top-[calc(var(--topbar-h-desktop)+24px)] lg:flex" aria-label="Your orders">
            <h2 className="m-0 text-title-sm font-semibold">Your orders</h2>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {pickups.flatMap((shop) =>
                shop.included.map((l) => (
                  <li key={l.key} className="flex items-center gap-3">
                    <Picture src={l.photo} alt="" sizes="48px" className="size-12 flex-none rounded-[var(--radius-sm)]" />
                    <div className="min-w-0 flex-1">
                      <Link href={l.href} className="block truncate text-body-sm font-medium text-ink hover:underline">
                        {l.name}
                      </Link>
                      <p className="m-0 truncate text-caption text-ink-muted">
                        {[shop.name, l.variantText?.split(" · ").join(", "), l.quantity > 1 || !l.variantText ? `× ${l.quantity}` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span className="text-body-sm font-semibold">{formatMoney(l.price * l.quantity)}</span>
                  </li>
                ))
              )}
            </ul>
            <dl className="m-0 flex flex-col gap-3 border-t border-line pt-4 text-body-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Items ({itemCount})</dt>
                <dd className="m-0">{formatMoney(total)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Delivery</dt>
                <dd className="m-0">Collect at the shop</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-3 text-body font-semibold">
                <dt>Total</dt>
                <dd className="m-0">{formatMoney(total)}</dd>
              </div>
            </dl>
            <p className="m-0 text-body-sm text-ink-muted">{orders > 1 ? "Pay each shop when you collect." : "Pay the shop when you collect."}</p>
            <Button variant="primary" size="lg" block loading={placing} disabled={!ready} onClick={place}>
              {placeLabel} · {formatMoney(total)}
            </Button>
            <FinePrint orders={orders} />
          </aside>
        </div>
      </div>

      <div className="pk-actionbar items-center">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-title-sm font-semibold text-ink">{formatMoney(total)}</p>
          <p className="m-0 text-caption text-ink-muted">Pay at pickup</p>
        </div>
        <Button variant="primary" size="lg" loading={placing} disabled={!ready} onClick={place} className="flex-none px-8">
          {placeLabel}
        </Button>
      </div>
    </div>
  );
}
