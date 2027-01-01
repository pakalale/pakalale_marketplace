"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Banner, Button, ListRow, Skeleton, TextField } from "@/components/pk";
import { Icons } from "@/components/icons";
import { PasswordInput } from "@/components/auth/AuthFrame";
import { Group, LoadFailed, SettingsFrame } from "./AccountSettings";
import { shortOrderId } from "@/lib/format";

interface Check {
  allowed: boolean;
  email: string;
  hasPassword: boolean;
  openOrders: { id: string; shopName: string }[];
}

const GOES = ["Your name, email, phone number, photo and password", "Your posts, saved items, searches and the shops you follow"];
const STAYS = ["Your reviews, comments and messages, shown as “Deleted user”", "What you ordered and paid, for the shop's records, without your name or number"];

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="m-0 text-body font-semibold text-ink">{title}</h2>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-body-sm text-ink-muted">
        {items.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </div>
  );
}

/** "Delete my account": what goes, what stays, and the password to confirm. */
export function DeleteAccount() {
  const [check, setCheck] = useState<Check | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/user/deletion", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: Check) => {
        if (!active) return;
        setCheck(data);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  const remove = async () => {
    if (!check) return;
    setFieldError(null);
    setError(null);
    if (check.hasPassword && !password) return setFieldError("Enter your password");
    if (!check.hasPassword && confirm.trim().toUpperCase() !== "DELETE") return setFieldError("Type DELETE to confirm");
    setBusy(true);
    const res = await fetch("/api/user/deletion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(check.hasPassword ? { password } : { confirm }),
    }).catch(() => null);
    const result = await res?.json().catch(() => null);
    if (res?.ok && result?.closing) {
      // A full page load: the next page clears what this browser remembers about them.
      window.location.replace(`/account-closing?on=${encodeURIComponent(result.closing.on)}`);
      return;
    }
    setBusy(false);
    if (result?.code === "PASSWORD" || result?.code === "CONFIRM") setFieldError(result.error);
    else if (result?.code === "OPEN_ORDER") setAttempt((n) => n + 1);
    else setError(result?.error ?? "No connection. Try again.");
  };

  const blocked = Boolean(check?.openOrders.length);
  return (
    <SettingsFrame
      title="Delete my account"
      footer={
        check?.allowed && !blocked ? (
          <Button variant="danger" size="lg" block loading={busy} onClick={() => void remove()} className="lg:w-auto lg:min-w-40">
            Delete my account
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        {failed ? (
          <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />
        ) : !check ? (
          <Skeleton className="h-40 w-full" />
        ) : !check.allowed ? (
          <Banner tone="brand" actions={<Button size="sm" href="/contact">Contact us</Button>}>
            Closing a shop affects its products and buyers&rsquo; orders, so message us and we&rsquo;ll do it with you.
          </Banner>
        ) : blocked ? (
          <>
            <Banner tone="warning">You have an open order. Collect it or cancel it first, then come back here.</Banner>
            <Group title="Open orders">
              {check.openOrders.map((order) => (
                <ListRow key={order.id} icon={Icons.ordersCustomer} title={order.shopName} subtitle={`Order ${shortOrderId(order.id)}`} href={`/customer/orders/${order.id}`} />
              ))}
            </Group>
          </>
        ) : (
          <>
            <p className="m-0 text-body text-ink">
              Your account closes now and is deleted after 30 days. Changed your mind? Sign in before then and tap Keep my account.
            </p>
            <Points title="What we delete" items={GOES} />
            <Points title="What stays" items={STAYS} />
            <Group>
              <ListRow icon={Download} title="Download my data first" subtitle="Your orders, messages, posts and saved items, as a file" href="/api/user/export" />
            </Group>
            {check.hasPassword ? (
              <div className="flex flex-col gap-2">
                <PasswordInput id="delete-password" label="Your password" value={password} onChange={setPassword} shown={shown} onToggle={() => setShown((v) => !v)} autoComplete="current-password" error={fieldError} />
                <Link href={`/forgot-password?email=${encodeURIComponent(check.email)}`} className="self-start text-body-sm font-semibold text-ink-brand underline underline-offset-2">
                  Forgot it?
                </Link>
              </div>
            ) : (
              <TextField label="Type DELETE to confirm" autoComplete="off" autoCapitalize="characters" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={fieldError ?? undefined} />
            )}
            {error && <Banner tone="danger">{error}</Banner>}
          </>
        )}
      </div>
    </SettingsFrame>
  );
}
