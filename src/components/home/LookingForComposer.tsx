"use client";

import { useState } from "react";
import { Button, Composer, SheetOrDialog, TextArea, showToast } from "@/components/pk";
import { useAuthStore } from "@/store/authStore";

const MAX = 300;

interface LookingForSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** From an empty search: the words the person searched for. */
  initialText?: string;
  onPosted?: () => void;
}

/**
 * A customer's "Looking for" request. It goes out two ways at once: as a post
 * in the feed, where shops and other buyers can reply, and as a demand record,
 * which tells the shops at the customer's market what people want (their
 * demand insights). Text only for now; photos come with the post composer in
 * Phase 5.
 */
export function LookingForSheet({ open, onOpenChange, initialText = "", onPosted }: LookingForSheetProps) {
  const location = useAuthStore((s) => s.user?.location);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (next: boolean) => {
    if (next) setText(initialText);
    setError(null);
    onOpenChange(next);
  };

  const submit = async () => {
    const content = text.trim();
    if (content.length < 5) {
      setError("Say what you're looking for, for example the item, size and area.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/feed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, postType: "customer_request", ...(location ? { locationId: location } : {}) }),
      });
      if (!res.ok) throw new Error("post");
      // Best effort: the post is what the customer sees; demand insights are extra.
      void fetch("/api/demand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: content, ...(location ? { locationId: location } : {}) }),
      }).catch(() => {});
      onOpenChange(false);
      setText("");
      showToast("Posted. Shops near you can reply.");
      onPosted?.();
    } catch {
      setError("Couldn't post. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetOrDialog
      open={open}
      onOpenChange={change}
      title="What are you looking for?"
      description="Shops at your markets see this and can reply with what they have."
      footer={
        <Button variant="primary" size="lg" block loading={busy} onClick={() => void submit()}>
          Post
        </Button>
      }
      actions={
        <>
          <Button onClick={() => change(false)}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void submit()}>
            Post
          </Button>
        </>
      }
    >
      <TextArea
        label="Your request"
        rows={4}
        maxLength={MAX}
        placeholder="A Zambia home jersey, size L, near Kamwala"
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={error}
      />
    </SheetOrDialog>
  );
}

/** The composer row on Home: "What are you looking for, Dee?" */
export function LookingForComposer({ name, avatar, onPosted }: { name: string; avatar?: string | null; onPosted: () => void }) {
  const [open, setOpen] = useState(false);
  const firstName = name.split(" ")[0] || name;
  return (
    <>
      <Composer name={name} avatar={avatar} prompt={`What are you looking for, ${firstName}?`} onOpen={() => setOpen(true)} />
      <LookingForSheet open={open} onOpenChange={setOpen} onPosted={onPosted} />
    </>
  );
}
