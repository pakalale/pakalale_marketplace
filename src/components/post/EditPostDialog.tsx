"use client";

import { useState } from "react";
import { Image as ImageIcon, Loader2, MapPin, X } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import MediaCollage from "@/components/MediaCollage";
import UploadProgressBar from "@/components/UploadProgressBar";
import { useUpload } from "@/hooks/useUpload";
import { updateFeedPost } from "@/hooks/useApi";
import { priceMismatch } from "@/lib/textPrices";

interface EditPostDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: {
    id: string;
    content: string;
    images?: string[];
    locationId?: string;
    updatedAt?: string;
    /** What the linked product sells at, to warn about a different price in the text. */
    price?: number;
    normalPrice?: number | null;
  };
  onSaved: (updated: {
    content: string;
    images: string[];
    locationId?: string;
    updatedAt?: string;
  }) => void;
}

function EditPostForm({
  post,
  onOpenChange,
  onSaved,
}: Omit<EditPostDialogProps, "open">) {
  const [content, setContent] = useState(post.content);
  const [images, setImages] = useState<string[]>(post.images || []);
  const [locationId, setLocationId] = useState(post.locationId || "");
  const [saving, setSaving] = useState(false);
  const wrongPrice = post.price ? priceMismatch(content, post.price, post.normalPrice) : null;

  const {
    upload: uploadMedia,
    uploading,
    progress,
    error: uploadError,
  } = useUpload({ folder: "pakalale/feed" });

  const handleAddMedia = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,video/*";
    input.multiple = true;
    input.onchange = async (event) => {
      const files = Array.from((event.target as HTMLInputElement).files || []);
      for (const file of files) {
        const result = await uploadMedia(file);
        if (result?.url) {
          setImages((prev) => [...prev, result.url]);
        }
      }
    };
    input.click();
  };

  const handleSave = async () => {
    const trimmed = content.trim();
    if (!trimmed) {
      toast.error("Post content cannot be empty");
      return;
    }
    setSaving(true);
    try {
      const result = await updateFeedPost(post.id, {
        content: trimmed,
        images,
        locationId: locationId.trim() || null,
      });
      const updated = result?.post;
      onSaved({
        content: updated?.content ?? trimmed,
        images: updated?.images ?? images,
        locationId: updated?.locationId ?? (locationId.trim() || undefined),
        updatedAt: updated?.updatedAt ?? new Date().toISOString(),
      });
      toast.success("Post updated");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update post");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden p-0 sm:max-w-md">
      <DialogHeader className="shrink-0 border-b border-border p-3">
        <DialogTitle className="text-sm font-bold">Edit post</DialogTitle>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <Textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={5}
          placeholder="Update your post..."
          className="resize-none"
        />
        {wrongPrice && (
          <p role="status" className="m-0 rounded-md bg-warning-soft px-3 py-2 text-body-sm text-ink">
            {wrongPrice}
          </p>
        )}

        <UploadProgressBar uploading={uploading} progress={progress} error={uploadError} />

        {images.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{images.length} {images.length === 1 ? "attachment" : "attachments"}</span>
              <button
                type="button"
                onClick={() => setImages([])}
                className="font-medium text-destructive hover:underline"
              >
                Remove all
              </button>
            </div>
            <MediaCollage
              items={images}
              alt="Edit post attachment"
              maxHeightVh={32}
              onSelect={() => {}}
              onRemove={(index) => setImages((prev) => prev.filter((_, i) => i !== index))}
            />
          </div>
        )}

        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            value={locationId}
            onChange={(event) => setLocationId(event.target.value)}
            placeholder="Location slug or name (optional)"
            className="h-8 text-xs"
          />
          {locationId && (
            <button
              type="button"
              aria-label="Clear location"
              onClick={() => setLocationId("")}
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border p-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleAddMedia}
          disabled={uploading || saving}
          className="px-2 text-muted-foreground"
        >
          {uploading ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <ImageIcon className="mr-1.5 h-4 w-4" />
          )}
          Add media
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={!content.trim() || saving || uploading}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

export default function EditPostDialog({
  open,
  onOpenChange,
  post,
  onSaved,
}: EditPostDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <EditPostForm
          key={`${post.id}-${post.updatedAt || post.content}`}
          post={post}
          onOpenChange={onOpenChange}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}
