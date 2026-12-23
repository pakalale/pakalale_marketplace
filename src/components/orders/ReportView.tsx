"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Banner, Button, IconButton, Meta, Picture, Radio, Skeleton, TextArea, TopBar, showToast } from "@/components/pk";
import { useUpload } from "@/hooks/useUpload";
import { formatMoney, shortOrderId } from "@/lib/format";
import { itemSummary, type BuyerOrder } from "./buyerShared";

const REASONS: { key: string; label: string }[] = [
  { key: "shop_closed", label: "The shop was closed" },
  { key: "item_different", label: "The item was different from the photos" },
  { key: "price_higher", label: "The price at pickup was higher" },
  { key: "order_missing", label: "The shop didn’t have my order" },
  { key: "other", label: "Something else" },
];
const MAX_PHOTOS = 4;

/**
 * Report a problem with an order (/customer/orders/<id>/report). It goes to
 * the Pakalale team, who reply within 1 working day; the shop sees it too.
 */
export function ReportView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [order, setOrder] = useKept<BuyerOrder | null | undefined>(`order:${orderId}`, undefined);
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ reason?: string; details?: string }>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useUpload({ folder: "pakalale/reports", type: "image" });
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
  }, [orderId, attempt, setOrder]);

  const addPhoto = async (file: File | undefined) => {
    if (!file) return;
    const result = await upload(file);
    if (result?.url) setPhotos((list) => [...list, result.url].slice(0, MAX_PHOTOS));
    else showToast("Couldn't add the photo. Try again.");
  };

  const send = async () => {
    const problems = {
      reason: reason ? undefined : "Choose what went wrong.",
      details: reason === "other" && !details.trim() ? "Tell us what went wrong." : undefined,
    };
    setFieldError(problems);
    if (problems.reason || problems.details) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/customer/orders/${orderId}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, details: details.trim(), photos }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok || res?.status === 409) {
      showToast(res.ok ? "Report sent. We’ll reply within 1 working day." : "You already reported this order. We’ll reply soon.");
      router.replace(orderHref);
      return;
    }
    const data = await res?.json().catch(() => null);
    setError(data?.error ?? "Couldn't send your report. Try again.");
  };

  const summary = order ? itemSummary(order) : null;
  const sendButton = (
    <Button variant="primary" size="lg" block loading={busy} disabled={!order || uploading} onClick={send}>
      Send report
    </Button>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Report a problem" backHref={orderHref} />
      <DesktopBar />
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4 px-4 pb-6 pt-4 lg:px-6 lg:pt-6">
        <div className="hidden flex-col items-start gap-4 lg:flex">
          <Button size="sm" variant="ghost" icon={Icons.back} href={orderHref} className="-ml-3">
            Order {shortOrderId(orderId)}
          </Button>
          <h1 className="m-0 text-headline font-bold">Report a problem</h1>
        </div>

        {order === null ? (
          <Banner tone="danger" title="We couldn't load this order" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            Check your connection and try again.
          </Banner>
        ) : order === undefined ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-[72px] rounded-[var(--radius-lg)]" />
            <Skeleton className="h-60 rounded-[var(--radius-lg)]" />
          </div>
        ) : order.report ? (
          <Banner tone="info" title="You already reported this order" actions={<Button size="sm" href={orderHref}>Back to the order</Button>}>
            We reply within 1 working day.
          </Banner>
        ) : (
          <div className="flex flex-col gap-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-6">
            <div className="pk-card px-4 py-3 lg:border-0 lg:bg-transparent lg:p-0">
              <div className="pk-order-items">
                <Picture src={order.items[0]?.photo} alt={order.items[0]?.name ?? "Product"} sizes="48px" />
                <div className="min-w-0 flex-1">
                  <div className="pk-strip-name">{summary?.name}</div>
                  <Meta items={[`Order ${shortOrderId(order.id)}`, order.shop.name]} />
                </div>
                <span className="pk-price pk-num">{formatMoney(order.total)}</span>
              </div>
            </div>

            <fieldset className="m-0 flex flex-col gap-1 border-0 p-0" aria-invalid={fieldError.reason ? true : undefined}>
              <legend className="pk-label mb-1">What went wrong?</legend>
              {REASONS.map((r) => (
                <Radio
                  key={r.key}
                  name="report-reason"
                  label={r.label}
                  checked={reason === r.key}
                  onChange={() => {
                    setReason(r.key);
                    setFieldError((f) => ({ ...f, reason: undefined }));
                  }}
                  className="min-h-11"
                />
              ))}
              {fieldError.reason && <span className="pk-help pk-help-error">{fieldError.reason}</span>}
            </fieldset>

            <TextArea
              label="Tell us more"
              optional={reason !== "other"}
              value={details}
              error={fieldError.details}
              onChange={(e) => {
                setDetails(e.target.value);
                setFieldError((f) => ({ ...f, details: undefined }));
              }}
            />

            <div className="flex flex-col gap-2">
              <span className="pk-label">
                Photos <span className="pk-opt">(optional)</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {photos.map((url) => (
                  <div key={url} className="relative size-[72px]">
                    <Picture src={url} alt="Photo you added" sizes="72px" className="size-[72px] rounded-[var(--radius-sm)]" />
                    <IconButton
                      icon={Icons.close}
                      label="Remove photo"
                      variant="float"
                      size="sm"
                      className="absolute -right-2 -top-2"
                      onClick={() => setPhotos((list) => list.filter((p) => p !== url))}
                    />
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <button
                    type="button"
                    aria-label="Add photo"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="grid size-[72px] cursor-pointer place-items-center rounded-[var(--radius-sm)] border-[1.5px] border-dashed border-line-strong bg-transparent text-ink-muted disabled:cursor-wait"
                  >
                    {uploading ? <span className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <Icons.takePhoto className="pk-ico" aria-hidden />}
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    void addPhoto(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>

            <p className="m-0 text-caption text-ink-muted">We reply within 1 working day. {order.shop.name} will see your report.</p>
            {error && <Banner tone="danger">{error}</Banner>}

            <div className="hidden justify-end gap-2 lg:flex">
              <Button size="lg" href={orderHref}>
                Cancel
              </Button>
              <Button variant="primary" size="lg" loading={busy} disabled={uploading} onClick={send}>
                Send report
              </Button>
            </div>
          </div>
        )}
      </div>
      {order && !order.report && <div className="pk-actionbar lg:hidden">{sendButton}</div>}
    </div>
  );
}
