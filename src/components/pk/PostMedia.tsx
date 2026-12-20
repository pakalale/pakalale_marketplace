"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { DATA_SAVER_WIDTH, useDataSaver } from "@/lib/dataSaver";
import { feedShape, focusPosition, isLandscape, ratioOf, type Photo } from "@/lib/photoShape";
import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Picture } from "./Commerce";

interface PostMediaProps {
  photos: Photo[];
  /** Describes the photos: the product's name, or who posted them. */
  alt: string;
  onPhoto?: (index: number) => void;
  /** A post about a product: the photos open its page instead of the viewer (the page has the viewer). */
  href?: string;
  /** The first post on screen loads its photo right away. */
  priority?: boolean;
}

/** The crop each cell asks for, by how many photos the post has. */
function cellCrop(count: number, index: number, leadLandscape: boolean): string {
  if (count === 2) return "4:5";
  // Three: a lead photo with two beside it, or a wide one with two below.
  if (count === 3) return !leadLandscape ? "2:3" : index === 0 ? "5:3" : "5:4";
  return "1:1";
}

/**
 * A post's photos. One photo keeps its own shape (within the feed's limits);
 * several share a frame whose shape depends only on how many there are, with
 * "+2" on the fourth when there are more. The box is reserved before anything
 * loads, so the feed never jumps.
 */
export function PostMedia({ photos: all, alt, onPhoto, href, priority }: PostMediaProps) {
  const saver = useDataSaver();
  const [loadAll, setLoadAll] = useState(false);
  // Data saver shows the first photo until the reader asks for the rest.
  const held = saver && !loadAll && all.length > 1 ? all.length - 1 : 0;
  const photos = held ? all.slice(0, 1) : all;
  const count = photos.length;
  if (count === 0) return null;
  const single = count === 1;
  const shape = feedShape(photos[0]);
  const leadLandscape = count === 3 && isLandscape(photos[0]);
  const shown = photos.slice(0, 4);
  const hidden = count - shown.length;

  return (
    <div
      className={cn("pk-media", `pk-media-${Math.min(count, 4)}`, leadLandscape && "pk-media-wide")}
      style={single ? ({ "--ratio": shape.ratio } as CSSProperties) : undefined}
    >
      {shown.map((photo, i) => {
        const large = single || (count === 3 && i === 0);
        const picture = (
          <Picture
            src={photo.url}
            alt={single ? alt : `${alt}, photo ${i + 1} of ${count}`}
            fill
            crop={photo.showWhole || photo.hasAlpha || photo.focus ? undefined : single ? shape.crop : cellCrop(count, i, leadLandscape)}
            whole={photo.showWhole}
            focus={focusPosition(photo, single ? shape.ratio : ratioOf(cellCrop(count, i, leadLandscape)))}
            clear={photo.hasAlpha}
            maxWidth={saver ? DATA_SAVER_WIDTH : undefined}
            colour={photo.colour}
            sizes={large ? "(min-width: 600px) 560px, 100vw" : "(min-width: 600px) 280px, 50vw"}
            priority={priority && i === 0}
          />
        );
        const more = hidden > 0 && i === shown.length - 1;
        if (href) {
          return (
            <Link key={photo.url + i} href={href} className="pk-media-cell pk-media-link" aria-label={`Open ${alt}`}>
              {picture}
              {more && (
                <span className="pk-media-more" aria-hidden>
                  +{hidden}
                </span>
              )}
            </Link>
          );
        }
        return (
          <button
            key={photo.url + i}
            type="button"
            className="pk-media-cell"
            aria-label={more ? `Open photos, ${hidden} more` : `Open photo ${i + 1} of ${count}`}
            onClick={onPhoto && (() => onPhoto(i))}
            disabled={!onPhoto}
          >
            {picture}
            {more && (
              <span className="pk-media-more" aria-hidden>
                +{hidden}
              </span>
            )}
          </button>
        );
      })}
      {count > 1 && (
        <span className="pk-post-count" aria-hidden>
          1/{count}
        </span>
      )}
      {held > 0 && (
        <button type="button" className="pk-media-load" onClick={() => setLoadAll(true)}>
          <Icons.photos aria-hidden />+{held} {held === 1 ? "photo" : "photos"} · tap to load
        </button>
      )}
    </div>
  );
}
