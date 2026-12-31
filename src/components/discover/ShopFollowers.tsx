"use client";

import { useEffect, useState } from "react";
import { Avatar, Banner, Button, SheetOrDialog, Skeleton } from "@/components/pk";

interface Follower {
  id: string;
  name: string;
  avatar: string | null;
}

interface FollowerPage {
  followers: Follower[];
  nextCursor: string | null;
}

async function loadPage(shopId: string, cursor?: string | null): Promise<FollowerPage> {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  const response = await fetch(`/api/shops/${shopId}/followers?${query}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Followers didn't load");
  return response.json() as Promise<FollowerPage>;
}

export function ShopFollowers({ shopId, shopName, open, onOpenChange }: { shopId: string; shopName: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [followers, setFollowers] = useState<Follower[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadPage(shopId)
      .then((page) => {
        if (!active) return;
        setFollowers(page.followers);
        setNextCursor(page.nextCursor);
        setError(false);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, open, shopId]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadPage(shopId, nextCursor);
      setFollowers((current) => [...current, ...page.followers]);
      setNextCursor(page.nextCursor);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const retry = () => {
    setLoading(true);
    setError(false);
    setAttempt((current) => current + 1);
  };

  return (
    <SheetOrDialog open={open} onOpenChange={onOpenChange} title={`${shopName} followers`} description="People who follow this shop." wide>
      <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto" aria-busy={loading || loadingMore}>
        {loading && followers.length === 0 && <Skeleton className="h-16 rounded-[var(--radius-md)]" />}
        {error && followers.length === 0 && (
          <Banner tone="danger" title="Followers didn&rsquo;t load" actions={<Button size="sm" onClick={retry}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        )}
        {!loading && !error && followers.length === 0 && <p className="m-0 py-5 text-center text-body-sm text-ink-muted">No followers yet.</p>}
        {followers.length > 0 && (
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {followers.map((follower) => (
              <li key={follower.id} className="flex items-center gap-3 py-3">
                <Avatar name={follower.name} src={follower.avatar} size="md" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">{follower.name}</span>
              </li>
            ))}
          </ul>
        )}
        {error && followers.length > 0 && <Banner tone="danger">More followers didn&rsquo;t load. Try again.</Banner>}
        {nextCursor && <Button size="sm" variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>Load more</Button>}
      </div>
    </SheetOrDialog>
  );
}