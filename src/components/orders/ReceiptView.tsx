"use client";

import { useEffect } from "react";
import { useKept } from "@/lib/pageMemory";
import Logo from "@/components/brand/Logo";
import { Icons } from "@/components/icons";
import { Banner, Button, Skeleton, TopBar } from "@/components/pk";
import { formatDateTime, formatMoney, shortOrderId } from "@/lib/format";
import { designOf, itemCount, paidLine, type BuyerOrder } from "./buyerShared";

/**
 * A printable receipt for a collected order (/customer/orders/<id>/receipt).
 * No design exists for it; it follows the order page's items card. Print or
 * "Save as PDF" comes from the browser, so nothing is generated on the server.
 */
export function ReceiptView({ orderId }: { orderId: string }) {
  const [order, setOrder] = useKept<BuyerOrder | null | undefined>(`order:${orderId}`, undefined);
  const orderHref = `/customer/orders/${orderId}`;

  useEffect(() => {
    let active = true;
    fetch(`/api/customer/orders/${orderId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: { order: BuyerOrder }) => active && setOrder(data.order))
      .catch(() => active && setOrder((old) => old ?? null));
    return () => {
      active = false;
    };
  }, [orderId, setOrder]);

  const collected = order && (designOf(order) === "collected" || designOf(order) === "delivered");

  return (
    <div className="flex min-h-dvh flex-col print:min-h-0">
      <TopBar title="Receipt" backHref={orderHref} className="print:hidden" />
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-4 px-4 pb-8 pt-4 lg:pt-10 print:max-w-none print:p-0">
        <div className="hidden items-center justify-between gap-2 lg:flex print:hidden">
          <Button size="sm" variant="ghost" icon={Icons.back} href={orderHref} className="-ml-3">
            Order {shortOrderId(orderId)}
          </Button>
        </div>

        {order === null ? (
          <Banner tone="danger" title="We couldn't load this receipt">
            Check your connection and try again.
          </Banner>
        ) : order === undefined ? (
          <Skeleton className="h-96 rounded-[var(--radius-lg)]" />
        ) : !collected ? (
          <Banner tone="info" title="No receipt yet" actions={<Button size="sm" href={orderHref}>Back to the order</Button>}>
            Your receipt is ready once you collect and pay.
          </Banner>
        ) : (
          <>
            <article className="pk-card flex flex-col gap-4 p-5 print:border-0 print:p-0">
              <div className="flex items-start justify-between gap-3">
                <Logo height={28} />
                <div className="text-right">
                  <p className="m-0 text-title-sm font-semibold">Receipt</p>
                  <p className="m-0 text-caption text-ink-muted">Order {shortOrderId(order.id)}</p>
                </div>
              </div>
              <div className="flex flex-col gap-0.5 border-t border-line pt-4">
                <p className="m-0 text-body font-semibold">{order.shop.name}</p>
                {order.shop.marketName && <p className="m-0 text-body-sm text-ink-muted">{order.shop.marketName}</p>}
                {order.shop.address && order.shop.address !== order.shop.marketName && <p className="m-0 text-body-sm text-ink-muted">{order.shop.address}</p>}
                {order.shop.phone && <p className="pk-num m-0 text-body-sm text-ink-muted">{order.shop.phone}</p>}
              </div>
              <table className="w-full border-collapse text-body-sm">
                <thead>
                  <tr className="text-left text-caption text-ink-muted">
                    <th className="pb-2 font-medium">Item</th>
                    <th className="pb-2 text-right font-medium">Qty</th>
                    <th className="pb-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item, i) => (
                    <tr key={`${item.productId}-${i}`} className="border-t border-line align-top">
                      <td className="py-2 pr-2">
                        {item.name}
                        {item.variantText && <span className="block text-caption text-ink-muted">{item.variantText}</span>}
                        <span className="block text-caption text-ink-muted">{formatMoney(item.unitPrice)} each</span>
                      </td>
                      <td className="pk-num py-2 text-right">{item.quantity}</td>
                      <td className="pk-num py-2 text-right">{formatMoney(item.unitPrice * item.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="m-0 flex flex-col gap-2 border-t border-line pt-3 text-body-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Items ({itemCount(order)})</dt>
                  <dd className="pk-num m-0">{formatMoney(order.total)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Buyer</dt>
                  <dd className="m-0 min-w-0 text-right">{order.buyerName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Placed</dt>
                  <dd className="pk-num m-0">{formatDateTime(order.createdAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Paid</dt>
                  <dd className="pk-num m-0 text-right">{paidLine(order)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                  <dt className="text-body font-semibold">Total paid</dt>
                  <dd className="pk-price pk-num m-0">{formatMoney(order.total)}</dd>
                </div>
              </dl>
              <p className="m-0 text-caption text-ink-muted">Paid to {order.shop.name} at pickup. Ordered on Pakalale.</p>
            </article>
            <Button variant="primary" size="lg" block icon={Icons.share} onClick={() => window.print()} className="print:hidden">
              Print or save as PDF
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
