"use client";

import { useEffect, useState, type ElementType } from "react";
import { Icons } from "@/components/icons";
import { Button, EmptyState, ListRowSkeleton, OrderStatusPill, Picture, SearchField, SheetOrDialog, toDesignStatus } from "@/components/pk";
import { formatMoney, shortOrderId } from "@/lib/format";
import type { BuyerOrder } from "@/components/orders/buyerShared";
import { itemSummary } from "@/components/orders/buyerShared";

export type AttachChoice = "photo" | "camera" | "product" | "order" | "shop_location" | "location";

const CHOICES: { value: AttachChoice; label: string; icon: ElementType }[] = [
  { value: "photo", label: "Photo", icon: Icons.photos },
  { value: "camera", label: "Camera", icon: Icons.takePhoto },
  { value: "order", label: "My order", icon: Icons.ordersCustomer },
  { value: "shop_location", label: "Shop location", icon: Icons.shop },
  { value: "location", label: "My location", icon: Icons.marketLocation },
];

/** The "+" sheet: what can go into a chat besides words. */
export function AttachSheet({ open, onOpenChange, onChoose, hide = [] }: { open: boolean; onOpenChange: (open: boolean) => void; onChoose: (choice: AttachChoice) => void; hide?: AttachChoice[] }) {
  return (
    <SheetOrDialog open={open} onOpenChange={onOpenChange} title="Send">
      <div className="flex flex-col gap-5 pb-2">
        <div className="grid grid-cols-5 gap-1">
          {CHOICES.filter((c) => !hide.includes(c.value)).map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => onChoose(c.value)}
              className="flex min-h-[44px] flex-col items-center gap-2 rounded-[var(--radius-md)] py-1 text-caption text-ink transition-colors duration-[120ms] hover:bg-fill-muted"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand dark:text-[var(--icon-tint)]">
                <c.icon className="pk-ico" aria-hidden />
              </span>
              {c.label}
            </button>
          ))}
        </div>
        <p className="m-0 text-caption text-ink-muted">Your phone number is only shared if you send it.</p>
      </div>
    </SheetOrDialog>
  );
}

interface ShopProduct {
  id: string;
  name: string;
  price: number;
  images?: string[];
  stock?: number;
}

/** Pick one of the shop's products to send as a card. */
export function ProductPicker({ open, onOpenChange, shopId, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; shopId: string; onPick: (productId: string) => void }) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ShopProduct[] | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = setTimeout(() => {
      const q = query.trim() ? `&search=${encodeURIComponent(query.trim())}` : "";
      fetch(`/api/products?shopId=${shopId}&limit=30${q}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => active && setProducts(d.products ?? []))
        .catch(() => active && setProducts(null));
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, query, shopId]);

  return (
    <SheetOrDialog open={open} onOpenChange={onOpenChange} title="Send a product">
      <div className="flex flex-col gap-3">
        <SearchField label="Search this shop" placeholder="Search this shop" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="-mx-4 max-h-[50dvh] overflow-y-auto sm:-mx-6">
          {products === undefined ? (
            Array.from({ length: 3 }, (_, i) => <ListRowSkeleton key={i} />)
          ) : products === null ? (
            <p className="m-0 px-4 py-6 text-center text-body-sm text-ink-muted">Couldn&rsquo;t load the products. Try again.</p>
          ) : products.length === 0 ? (
            <EmptyState icon={Icons.products} title="No products found" className="py-6">
              {query ? "Try another word." : "This shop hasn't added products yet."}
            </EmptyState>
          ) : (
            products.map((p) => (
              <button key={p.id} type="button" onClick={() => onPick(p.id)} className="pk-row w-full text-left hover:bg-fill-muted">
                <Picture src={p.images?.[0]} alt="" sizes="48px" className="size-12 shrink-0 rounded-[var(--radius-sm)]" />
                <span className="pk-row-main">
                  <span className="pk-row-title">{p.name}</span>
                  <span className="pk-row-sub">{formatMoney(p.price)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </SheetOrDialog>
  );
}

/** Pick one of your orders from this shop to send as a card. */
export function OrderPicker({ open, onOpenChange, shopOwnerId, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; shopOwnerId: string; onPick: (orderId: string) => void }) {
  const [orders, setOrders] = useState<BuyerOrder[] | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/customer/orders")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { orders: BuyerOrder[] }) => active && setOrders(d.orders.filter((o) => o.shop.ownerId === shopOwnerId)))
      .catch(() => active && setOrders(null));
    return () => {
      active = false;
    };
  }, [open, shopOwnerId]);

  return (
    <SheetOrDialog open={open} onOpenChange={onOpenChange} title="Send an order">
      <div className="-mx-4 max-h-[55dvh] overflow-y-auto sm:-mx-6">
        {orders === undefined ? (
          Array.from({ length: 3 }, (_, i) => <ListRowSkeleton key={i} />)
        ) : orders === null ? (
          <p className="m-0 px-4 py-6 text-center text-body-sm text-ink-muted">Couldn&rsquo;t load your orders. Try again.</p>
        ) : orders.length === 0 ? (
          <EmptyState icon={Icons.ordersCustomer} title="No orders from this shop" className="py-6" action={<Button onClick={() => onOpenChange(false)}>Close</Button>}>
            Orders you place with this shop show here.
          </EmptyState>
        ) : (
          orders.map((o) => (
            <button key={o.id} type="button" onClick={() => onPick(o.id)} className="pk-row w-full text-left hover:bg-fill-muted">
              <Picture src={o.items[0]?.photo} alt="" sizes="48px" className="size-12 shrink-0 rounded-[var(--radius-sm)]" />
              <span className="pk-row-main">
                <span className="pk-row-title">
                  Order {shortOrderId(o.id)} · {formatMoney(o.total)}
                </span>
                <span className="pk-row-sub">{itemSummary(o).name}</span>
              </span>
              <OrderStatusPill status={toDesignStatus(o.status, o.method)} />
            </button>
          ))
        )}
      </div>
    </SheetOrDialog>
  );
}
