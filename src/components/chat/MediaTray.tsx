"use client";

import { Play, Plus, X } from "lucide-react";
import { Button, Dialog } from "@/components/pk";
import { plural } from "@/lib/format";

export interface PickedMedia {
  id: string;
  file: File;
  /** The phone's own copy, for showing it before it is sent. */
  url: string;
  video: boolean;
}

/** Every photo and video about to be sent, each with its own remove button. */
export function MediaTray({ items, max, onRemove, onCancel, onAdd, onSend }: { items: PickedMedia[]; max: number; onRemove: (item: PickedMedia) => void; onCancel: () => void; onAdd: () => void; onSend: () => void }) {
  const videos = items.filter((i) => i.video).length;
  const photos = items.length - videos;
  return (
    <Dialog
      open={items.length > 0}
      onOpenChange={(open) => !open && onCancel()}
      title="Send media"
      description={[photos ? plural(photos, "photo") : null, videos ? plural(videos, "video") : null].filter(Boolean).join(" and ")}
      actions={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" onClick={onSend}>
            Send {items.length}
          </Button>
        </>
      }
    >
      <ul className="m-0 grid max-h-[50dvh] list-none grid-cols-3 gap-2 overflow-y-auto p-0">
        {items.map((item, i) => (
          <li key={item.id} className="relative aspect-square overflow-hidden rounded-[var(--radius-md)] bg-fill-muted">
            {item.video ? (
              <>
                {/* The #t asks phones to show the first frame instead of an empty box. */}
                <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                <span className="pointer-events-none absolute bottom-1 left-1 grid size-6 place-items-center rounded-full bg-black/60 text-white">
                  <Play className="size-3.5" aria-hidden />
                </span>
              </>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a local file, not on any CDN yet
              <img src={item.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
            )}
            <button type="button" onClick={() => onRemove(item)} aria-label={`Remove ${item.video ? "video" : "photo"} ${i + 1}`} className="group absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1 focus-visible:outline-none">
              <span className="grid size-6 place-items-center rounded-full bg-black/60 text-white group-focus-visible:ring-2 group-focus-visible:ring-white">
                <X className="size-4" aria-hidden />
              </span>
            </button>
          </li>
        ))}
        {items.length < max && (
          <li>
            <button type="button" onClick={onAdd} className="grid aspect-square w-full place-items-center rounded-[var(--radius-md)] border border-dashed border-line-strong text-ink-muted hover:bg-fill-hover" aria-label="Add more">
              <Plus aria-hidden />
            </button>
          </li>
        )}
      </ul>
    </Dialog>
  );
}
