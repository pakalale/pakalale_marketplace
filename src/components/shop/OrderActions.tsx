"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icons } from "@/components/icons";
import { Button, Checkbox, Radio, SheetOrDialog, TextArea, showToast } from "@/components/pk";
import { createChat } from "@/hooks/useApi";
import { softName, type ShopOrder } from "./shopOrderShared";

const MESSAGE_MAX = 500;

type Step = "approved" | "ready_for_pickup";

/** PUT /api/orders: the one place an order's step changes, for buyers and shops alike. */
async function move(id: string, body: Record<string, unknown>) {
  const r = await fetch("/api/orders", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
  const d = (await r?.json().catch(() => null)) as { error?: string; code?: string; triesLeft?: number } | null;
  return { ok: Boolean(r?.ok), status: r?.status ?? 0, error: d?.error, code: d?.code, triesLeft: d?.triesLeft };
}

/**
 * Confirm and Mark ready, with the toasts. `onChanged` gets the new step when
 * it saved, so the page can show it at once: the reload behind it can take a
 * few seconds, and the toast shouldn't run ahead of the card.
 */
export function useOrderSteps(onChanged: (id: string, to?: Step) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const step = async (o: ShopOrder, to: Step) => {
    setBusy(`${o.id}:${to}`);
    const r = await move(o.id, { status: to });
    setBusy(null);
    if (r.ok) showToast(to === "approved" ? `Confirmed. ${o.buyer.firstName} knows you're getting it ready.` : `Ready. ${o.buyer.firstName} knows they can collect.`);
    else showToast(r.status === 409 ? "This order changed. Here it is now." : (r.error ?? "Couldn't save. Try again."));
    onChanged(o.id, r.ok ? to : undefined);
  };
  return { busy, confirm: (o: ShopOrder) => step(o, "approved"), markReady: (o: ShopOrder) => step(o, "ready_for_pickup") };
}

/** Message the buyer: opens the shop's chat with them, pinned to this order. */
export function useMessageBuyer() {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const open = async (o: ShopOrder, ownerId: string | undefined) => {
    if (!ownerId) return;
    setOpening(true);
    try {
      const chatId = (await createChat({ type: "general", participants: [ownerId, o.buyer.id], orderId: o.id }))?.chat?.id;
      router.push(chatId ? `/shop/chat?chatId=${chatId}` : "/shop/chat");
    } catch {
      setOpening(false);
      showToast("Couldn't open the chat. Try again.");
    }
  };
  return { opening, open };
}

const DECLINE_REASONS = ["Out of stock", "I can't have it ready in time", "The price has changed", "Something else"];
const CANCEL_REASONS = ["The buyer didn't come", "Out of stock", "The buyer asked me to cancel", "Something else"];

/**
 * Decline a new order or cancel one already confirmed: the reason goes on the
 * order (the buyer reads it there and in chat), the optional message goes to
 * their chat, and "Out of stock" can mark the items sold out.
 */
export function DeclineSheet({ order, onClose, onDone }: { order: ShopOrder | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [soldOut, setSoldOut] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forId, setForId] = useState<string | null>(null);
  // A fresh form each time it opens for an order.
  if ((order?.id ?? null) !== forId) {
    setForId(order?.id ?? null);
    setReason(null);
    setMessage("");
    setSoldOut(true);
    setError(null);
  }
  if (!order) return null;

  const isNew = order.status === "order_placed";
  const first = order.buyer.firstName;
  const reasons = isNew ? DECLINE_REASONS : CANCEL_REASONS;
  const goods = order.items.length === 1 ? softName(order.items[0].name) : "these items";

  const submit = async () => {
    if (!reason) return setError("Choose a reason.");
    const note = message.trim();
    // "Something else" says nothing to the buyer: their own words become the reason.
    const kept = reason === "Something else" && note ? note.slice(0, 200) : reason;
    setSaving(true);
    setError(null);
    const r = await move(order.id, { status: "cancelled", cancellationReason: kept });
    if (!r.ok) {
      setSaving(false);
      setError(r.status === 409 ? "This order changed, so it can't be cancelled from here. Close this and look again." : (r.error ?? "Couldn't cancel. Try again."));
      return;
    }
    const extra = { message: kept === note ? null : note || null, soldOut: reason === "Out of stock" && soldOut };
    if (extra.message || extra.soldOut) {
      const after = await fetch(`/api/shop/orders/${order.id}/declined`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(extra) }).catch(() => null);
      if (!after?.ok) showToast(extra.message ? "Cancelled, but your message didn't send. Send it in chat." : "Cancelled, but the stock didn't change. Change it in Products.");
    }
    setSaving(false);
    showToast(isNew ? `Declined. ${first} has been told.` : `Cancelled. ${first} has been told.`);
    onDone();
  };

  const actions = (
    <>
      <Button onClick={onClose} className="max-sm:flex-1">
        {isNew ? "Keep order" : "Keep it"}
      </Button>
      <Button variant="danger" loading={saving} onClick={() => void submit()} className="max-sm:flex-1">
        {isNew ? "Decline order" : "Cancel order"}
      </Button>
    </>
  );

  return (
    <SheetOrDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? "Decline this order?" : "Cancel this order?"}
      description={`${first} is told straight away and can order somewhere else.`}
      footer={<div className="flex gap-3">{actions}</div>}
      actions={actions}
    >
      <div className="flex flex-col gap-4">
        <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
          <legend className="pk-label mb-1 p-0">Why?</legend>
          {reasons.map((r) => (
            <Radio key={r} name="decline-reason" label={r} checked={reason === r} onChange={() => { setReason(r); setError(null); }} />
          ))}
        </fieldset>
        {reason === "Out of stock" && order.items.length > 0 && (
          <Checkbox label={`Mark ${goods} as sold out`} checked={soldOut} onChange={(e) => setSoldOut(e.target.checked)} />
        )}
        <TextArea
          label={`Message to ${first}`}
          optional={reason !== "Something else"}
          rows={3}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={isNew ? "Sorry, we can't do this one today. Please try us tomorrow." : undefined}
        />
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
