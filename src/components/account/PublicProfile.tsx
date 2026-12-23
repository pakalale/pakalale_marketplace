"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Eye, Lock, Star } from "lucide-react";
import { useKept } from "@/lib/pageMemory";
import { Avatar, Button, EmptyState, ListRowSkeleton, ShellColumns, Skeleton, TopBar } from "@/components/pk";
import ImageViewerModal from "@/components/ImageViewerModal";
import { Icons } from "@/components/icons";
import { DesktopBar } from "@/components/discover/shared";
import { ShopDesktopBar } from "@/components/shop/ShopHome";
import { useOwnShop } from "@/components/shop/useOwnShop";
import { HomeFeed } from "@/components/home/HomeFeed";
import { FollowingRow, useCustomerHome } from "@/components/home/HomeSections";
import { useAuthStore } from "@/store/authStore";
import { createChat } from "@/hooks/useApi";

interface Profile {
  person: { id: string; name: string; avatar: string | null; bio: string | null; market: string | null; since: string; shopId: string | null };
  counts: { collected: number; reviews: number; posts: number };
  reviews: { id: string; rating: number; comment: string | null; createdAt: string; shop: { id: string; name: string; logo: string | null } }[];
  isSelf: boolean;
}

/** "Sat 30 Nov" for the last month, then "Oct", then "Oct 2024". */
function when(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const opts = { timeZone: "Africa/Lusaka" } as const;
  if (now.getTime() - d.getTime() < 31 * 86_400_000) return d.toLocaleDateString("en-GB", { ...opts, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const month = d.toLocaleDateString("en-GB", { ...opts, month: "short" });
  return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`;
}

const tile = (n: number, one: string, many: string) => (
  <div className="flex flex-col items-center rounded-[var(--radius-md)] bg-fill-muted px-2 py-3">
    <span className="text-title-sm font-bold text-ink">{n}</span>
    <span className="text-caption text-ink-muted">{n === 1 ? one : many}</span>
  </div>
);

/**
 * A person's public profile, for buyers (/customer/profile/:id) and shop
 * owners looking at a buyer (/shop/profile/:id). The person sees their own
 * with what's public explained, and Edit.
 */
export function PublicProfile({ userId, area }: { userId: string; area: "customer" | "shop" }) {
  const router = useRouter();
  const me = useAuthStore((s) => s.user);
  const own = useOwnShop(area === "shop" ? me?.id : undefined);
  const [data, setData] = useKept<Profile | null>(`person:${userId}`, null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "failed">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState(false);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const isSelf = me?.id === userId;
  const home = useCustomerHome(Boolean(isSelf));

  useEffect(() => {
    let live = true;
    fetch(`/api/people/${userId}`)
      .then(async (r) => {
        if (!live) return;
        if (r.status === 404) return setState("missing");
        if (!r.ok) throw new Error();
        const d: Profile = await r.json();
        // A shop owner's profile is their shop.
        if (d.person.shopId) return router.replace(`/s/${d.person.shopId}`);
        setData(d);
        setState("ready");
      })
      .catch(() => live && setState((s) => (s === "ready" ? s : "failed")));
    return () => {
      live = false;
    };
  }, [userId, attempt, router, setData]);

  const settings = area === "shop" ? "/shop/settings" : "/customer/settings";
  const editHref = area === "shop" ? "/shop/settings/me" : "/customer/settings/profile";

  const message = async () => {
    if (!me?.id || !data) return;
    setStarting(true);
    try {
      const res = await createChat({ type: "general", participants: [me.id, data.person.id] });
      const id = res?.chat?.id;
      router.push(id ? (area === "shop" ? `/shop/chat?chatId=${id}` : `/customer/chat/${id}`) : area === "shop" ? "/shop/chat" : "/customer/chat");
    } catch {
      toast.error("That didn't open. Try again.");
      setStarting(false);
    }
  };

  const self = data?.isSelf ?? false;
  const note = (
    <p className="m-0 flex items-start gap-2 text-body-sm text-ink-muted">
      <Eye className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
      This is what shops and other buyers see. Your phone number and email are never shown.
    </p>
  );

  const rail = self ? (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-5">
      <h2 className="m-0 text-title-sm text-ink">Only you see this</h2>
      {note}
      <Button variant="secondary" icon={Icons.edit} href={editHref} block>
        Edit profile
      </Button>
      <Link href={`${settings}/privacy`} className="flex min-h-11 items-center justify-center gap-1.5 text-body-sm font-semibold text-ink-brand">
        <Lock className="h-4 w-4" aria-hidden />
        Privacy settings
      </Link>
    </div>
  ) : undefined;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar
        title={self ? "Public profile" : data?.person.name ?? "Profile"}
        backHref={area === "shop" ? "/shop/feed" : "/customer"}
        actions={
          self ? (
            <Link href={editHref} className="flex min-h-11 items-center px-3 text-body font-semibold text-ink-brand">
              Edit
            </Link>
          ) : undefined
        }
      />
      {area === "shop" ? <ShopDesktopBar shop={own} /> : <DesktopBar />}
      <ShellColumns rail={rail}>
        <div className="flex flex-col gap-5 px-4 pb-10 pt-3 lg:px-0 lg:pt-6">
          {state === "loading" && (
            <>
              <div className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-busy="true" aria-label="Loading profile">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-[72px] w-[72px] rounded-full" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-6 w-1/2" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                </div>
                <Skeleton className="h-16 w-full" />
              </div>
              <ListRowSkeleton />
            </>
          )}
          {state === "missing" && (
            <EmptyState icon={Icons.account} title="This profile isn't here" action={<Button variant="secondary" href={area === "shop" ? "/shop/feed" : "/customer"}>Go home</Button>}>
              The account may have closed.
            </EmptyState>
          )}
          {state === "failed" && (
            <EmptyState
              icon={Icons.error}
              title="This profile didn't load"
              action={
                <Button
                  variant="primary"
                  onClick={() => {
                    setState("loading");
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
              }
            >
              Check your internet and try again.
            </EmptyState>
          )}

          {state === "ready" && data && (
            <>
              <section className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4 lg:p-6">
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => data.person.avatar && setViewingImage(data.person.avatar)} className="flex-none" aria-label="View profile picture">
                    <Avatar name={data.person.name} src={data.person.avatar} size="xl" className="!h-[72px] !w-[72px] flex-none text-title lg:!h-[72px] lg:!w-[72px]" />
                  </button>
                  <div className="flex min-w-0 flex-col">
                    <h1 className="m-0 truncate text-title text-ink">{data.person.name}</h1>
                    <p className="m-0 text-body-sm text-ink-muted">
                      {[data.person.market, `On Pakalale since ${new Date(data.person.since).getFullYear()}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                {data.person.bio && <p className="m-0 text-body text-ink">{data.person.bio}</p>}
                <div className="grid grid-cols-3 gap-2">
                  {tile(data.counts.collected, "Collected", "Collected")}
                  {tile(data.counts.reviews, "Review", "Reviews")}
                  {tile(data.counts.posts, "Post", "Posts")}
                </div>
                {!self && (
                  // Shop pages already have New post as their yellow button.
                  <Button variant={area === "shop" ? "secondary" : "primary"} icon={Icons.messages} loading={starting} onClick={() => void message()} className="lg:self-start">
                    Message
                  </Button>
                )}
              </section>
              {self && <div className="xl:hidden">{note}</div>}

              <section className="flex flex-col gap-2">
                <h2 className="m-0 px-1 text-title-sm text-ink">Reviews</h2>
                {data.reviews.length === 0 ? (
                  <p className="m-0 rounded-[var(--radius-lg)] border border-line bg-surface p-4 text-body-sm text-ink-muted">
                    {self ? "Reviews you write after collecting an order show here." : "No reviews yet."}
                  </p>
                ) : (
                  <ul className="m-0 list-none rounded-[var(--radius-lg)] border border-line bg-surface p-0">
                    {data.reviews.map((r, i) => (
                      <li key={r.id} className={`flex flex-col gap-1.5 px-4 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                        <div className="flex items-center gap-2">
                          <Link href={`/s/${r.shop.id}`} className="flex min-h-11 min-w-0 items-center gap-2">
                            <Avatar name={r.shop.name} src={r.shop.logo} kind="shop" size="md" />
                            <span className="truncate text-body font-semibold text-ink">{r.shop.name}</span>
                          </Link>
                          <span className="flex flex-none items-center gap-0.5 text-body-sm text-ink" aria-label={`${r.rating} out of 5`}>
                            <Star className="h-4 w-4 fill-[#ffb800] text-[#ffb800]" aria-hidden />
                            {r.rating}
                          </span>
                          <span className="ml-auto flex-none text-caption text-ink-muted">{when(r.createdAt)}</span>
                        </div>
                        {r.comment && <p className="m-0 text-body text-ink">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {self && home && home.following.length > 0 && <FollowingRow shops={home.following} />}

              <section className="flex flex-col gap-2">
                <h2 className="m-0 px-1 text-title-sm text-ink">Posts</h2>
                <div className="-mx-4 lg:mx-0">
                  <HomeFeed
                    signedIn
                    marketsHref={null}
                    profileBase={area === "shop" ? "/shop/profile" : "/customer/profile"}
                    scope={{ authorId: data.person.id, emptyTitle: "No posts yet", emptyText: self ? "When you post what you're looking for, it shows here." : "When they post, it shows here." }}
                  />
                </div>
              </section>
            </>
          )}
        </div>
      </ShellColumns>
      {viewingImage && (
        <ImageViewerModal isOpen onClose={() => setViewingImage(null)} images={[viewingImage]} alt={data?.person.name ?? "Profile picture"} />
      )}
    </div>
  );
}
