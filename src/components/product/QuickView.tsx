"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icons } from "@/components/icons";
import { Banner, Button, Meta, Picture, Price, QuantityStepper, SheetOrDialog, Skeleton, useIsWide } from "@/components/pk";
import { formatMoney } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import { useQuickView } from "@/store/quickViewStore";
import { OptionPicker, chooseTitle, useOptionChoice } from "./OptionPicker";
import type { ProductDetail } from "./types";
import { useAddToCart } from "./useAddToCart";

/**
 * Choose colour and size without leaving the feed: a sheet on phones, a
 * dialog on wider screens. Opened by Add on any product with options.
 */
export function QuickView() {
  const productKey = useQuickView((s) => s.productKey);
  const close = useQuickView((s) => s.close);
  const [data, setData] = useState<{ key: string; detail: ProductDetail } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!productKey) return;
    let active = true;
    fetch(`/api/discover/products/${encodeURIComponent(productKey)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((detail: ProductDetail) => active && setData({ key: productKey, detail }))
      .catch(() => active && setFailedKey(productKey));
    return () => {
      active = false;
    };
  }, [productKey, attempt]);

  const detail = data && data.key === productKey ? data.detail : null;
  const failed = failedKey === productKey && !detail;
  const names = detail?.product.optionNames ?? [];

  return (
    <SheetOrDialog
      open={Boolean(productKey)}
      onOpenChange={(open) => !open && close()}
      title={detail ? chooseTitle(names) : "Choose options"}
    >
      {failed ? (
        <Banner
          tone="danger"
          title="This product didn't load"
          actions={
            <Button
              size="sm"
              onClick={() => {
                setFailedKey(null);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        >
          Check your connection, then try again.
        </Banner>
      ) : detail ? (
        // Keyed so a different product starts with fresh choices.
        <Chooser key={detail.product.id} detail={detail} onDone={close} />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
          <div className="flex gap-3">
            <Skeleton className="h-[88px] w-[88px] rounded-[var(--radius-md)]" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-5 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}
    </SheetOrDialog>
  );
}

function Chooser({ detail, onDone }: { detail: ProductDetail; onDone: () => void }) {
  const { product: p, shop } = detail;
  const wide = useIsWide();
  const { add, canBuy } = useAddToCart();
  const choice = useOptionChoice(p.optionNames, p.variants);
  const [quantity, setQuantity] = useState(1);
  const variant = choice.variant;
  const price = variant?.price ?? p.price;
  const stock = variant ? variant.stock : p.optionNames.length ? 0 : p.stock;
  const max = p.isService ? undefined : Math.max(1, stock);
  const href = productHref(p);

  const submit = () => {
    if (p.optionNames.length && !variant) {
      choice.setShowMissing(true);
      return;
    }
    add(
      { ...p, shopName: shop.name, hasOptions: false },
      { quantity: Math.min(quantity, max ?? quantity), variant: variant ? { id: variant.id, label: variant.label, price: variant.price, stock: variant.stock } : undefined }
    );
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3">
        <Picture src={p.photo} alt={p.name} className="h-[88px] w-[88px] flex-none rounded-[var(--radius-md)]" sizes="88px" />
        <div className="flex min-w-0 flex-col gap-1">
          <Link href={href} onClick={onDone} className="text-body font-semibold text-ink hover:underline">
            {p.name}
          </Link>
          <Meta items={[shop.name, shop.market?.name]} />
          <Price amount={price} was={variant ? null : p.wasPrice} />
        </div>
      </div>

      {!p.orderable ? (
        <Banner tone="warning" title="Not available to order">
          {p.unavailableReason}
        </Banner>
      ) : (
        <>
          {p.optionNames.length > 0 && <OptionPicker names={p.optionNames} variants={p.variants} choice={choice} />}
          <div className="flex items-center justify-between gap-4">
            <span className="text-body-sm font-medium text-ink">Quantity</span>
            <QuantityStepper value={quantity} onChange={(n) => setQuantity(Math.max(1, Math.min(n, max ?? n)))} max={max} />
          </div>
          {canBuy && (
            <div className="flex flex-col-reverse gap-2 pt-1 bp-md:flex-row bp-md:justify-end">
              {wide && (
                <Button href={href} onClick={onDone}>
                  View details
                </Button>
              )}
              <Button variant="primary" size={wide ? "md" : "lg"} icon={p.bookable ? Icons.time : Icons.cart} onClick={submit} disabled={Boolean(variant) && stock <= 0}>
                {p.bookable ? "Book" : "Add to cart"} · {formatMoney(price * quantity)}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
