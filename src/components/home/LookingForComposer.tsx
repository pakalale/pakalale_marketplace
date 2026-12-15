"use client";

import { useState } from "react";
import { Button, Composer, SheetOrDialog, TextArea, showToast } from "@/components/pk";

const MAX = 300;

/**
 * Customers post "Looking for" requests from Home; shops nearby see and reply.
 * Text only for now: photos come with the full post composer in Phase 5.
 */
export function LookingForComposer({ name, avatar, onPosted }: { name: string; avatar?: string | null; onPosted: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstName = name.split(" ")[0] || name;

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
        body: JSON.stringify({ content, postType: "customer_request" }),
      });
      if (!res.ok) throw new Error("post");
      setOpen(false);
      setText("");
      showToast("Posted. Shops near you can reply.");
      onPosted();
    } catch {
      setError("Couldn't post. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Composer name={name} avatar={avatar} prompt={`What are you looking for, ${firstName}?`} onOpen={() => setOpen(true)} />
      <SheetOrDialog
        open={open}
        onOpenChange={setOpen}
        title="What are you looking for?"
        description="Shops at your markets see this and can reply with what they have."
        footer={
          <Button variant="primary" size="lg" block loading={busy} onClick={() => void submit()}>
            Post
          </Button>
        }
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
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
    </>
  );
}
