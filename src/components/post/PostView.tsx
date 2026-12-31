"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  Dialog,
  EmptyState,
  FeedPost,
  FeedPostSkeleton,
  IconButton,
  Picture,
  Price,
  RailSection,
  ShellColumns,
  Skeleton,
  StatusPill,
  StockLabel,
  TopBar,
  showToast,
} from "@/components/pk";
import { DesktopBar } from "@/components/discover/shared";
import { HomeRail } from "@/components/home/HomeRail";
import { toCard, usePostActions, type ApiPost, type PostState } from "@/components/home/HomeFeed";
import { productHref } from "@/lib/productLink";
import EditPostDialog from "@/components/post/EditPostDialog";
import { ClosedNotice, ShopReplies, ShopReplyPanel, YourPostCard, editValues, useLooking } from "@/components/post/LookingParts";
import { LookingForSheet } from "@/components/home/LookingForComposer";
import ImageViewerModal from "@/components/ImageViewerModal";
import { addFeedComment, deleteFeedComment, editFeedComment, reactToFeedComment } from "@/hooks/useApi";
import { formatRelative, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";

interface Comment {
  id: string;
  authorId?: string;
  authorName: string;
  authorAvatar?: string;
  authorShopId?: string | null;
  authorVerified?: boolean;
  content: string;
  createdAt: string;
  parentId?: string | null;
  likes: string[];
  dislikes: string[];
}

interface Detail {
  authorId: string;
  locationId?: string;
  images: string[];
  updatedAt?: string;
  comments: Comment[];
  unavailableMessage?: string;
}

type Target = { id: string; name: string };

const isLookingFor = (post: PostState) => post.kind === "looking_for";

/** One comment: the bubble with the name (and "Shop" for shops), then time · Like · Reply. */
function CommentItem({
  comment: c,
  small,
  viewerId,
  canModerate,
  highlighted,
  onLike,
  onReply,
  onEdit,
  onDelete,
}: {
  comment: Comment;
  small?: boolean;
  viewerId?: string;
  canModerate: boolean;
  highlighted: boolean;
  onLike: () => void;
  onReply: () => void;
  onEdit: (content: string) => Promise<void>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.content);
  const [busy, setBusy] = useState(false);
  const liked = Boolean(viewerId && c.likes.includes(viewerId));
  const mine = Boolean(viewerId && c.authorId === viewerId);
  const href = c.authorShopId ? `/s/${c.authorShopId}` : null;
  const name = href ? (
    <Link href={href} className="hover:underline">
      {c.authorName}
    </Link>
  ) : (
    c.authorName
  );

  const save = async () => {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    try {
      await onEdit(text);
      setEditing(false);
    } catch {
      // The toast already said what went wrong; keep the draft.
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id={`comment-${c.id}`} className={cn("flex items-start gap-2 rounded-[var(--radius-lg)]", highlighted && "pk-comment-flash")}>
      <Avatar name={c.authorName} src={c.authorAvatar} kind={c.authorShopId ? "shop" : "person"} size={small ? "sm" : "md"} className="mt-1 flex-none" />
      <div className="min-w-0 flex-1">
        <div className="pk-comment-bubble">
          <div className="flex flex-wrap items-center gap-1.5 text-body-sm font-semibold text-ink">
            {name}
            {c.authorShopId && <StatusPill tone="solid">Shop</StatusPill>}
          </div>
          {editing ? (
            <div className="mt-2 flex flex-col gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
                maxLength={1000}
                aria-label="Edit your comment"
                className="w-full resize-none rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 py-2 text-[16px] leading-6 text-ink outline-none focus:border-[var(--focus)]"
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" onClick={() => setEditing(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button size="sm" variant="brand" onClick={() => void save()} loading={busy} disabled={!draft.trim()}>
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <p className="m-0 whitespace-pre-wrap break-words text-body text-ink">{c.content}</p>
          )}
        </div>
        <div className="pk-comment-meta">
          <span>{formatRelative(c.createdAt)}</span>
          <button type="button" aria-pressed={liked} onClick={onLike}>
            Like{c.likes.length > 0 ? ` · ${c.likes.length}` : ""}
          </button>
          <button type="button" onClick={onReply}>
            Reply
          </button>
          {mine && !editing && (
            <button
              type="button"
              onClick={() => {
                setDraft(c.content);
                setEditing(true);
              }}
            >
              Edit
            </button>
          )}
          {(mine || canModerate) && (
            <button type="button" onClick={onDelete}>
              Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Write a comment: a field and Send. Guests get the sign-in sheet instead of the keyboard. */
function CommentComposer({
  signedIn,
  name,
  avatar,
  isShop,
  replyingTo,
  onCancelReply,
  onSubmit,
  onSignIn,
  inputRef,
  inline,
}: {
  signedIn: boolean;
  name: string;
  avatar?: string | null;
  isShop: boolean;
  replyingTo: Target | null;
  onCancelReply: () => void;
  onSubmit: (text: string) => Promise<boolean>;
  onSignIn: () => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Desktop: inside the comments card with a "Post" button; phones pin it at the bottom with a send button. */
  inline?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const ok = await onSubmit(text);
    setSending(false);
    if (ok) setDraft("");
  };
  return (
    <div className="flex flex-col gap-1">
      {replyingTo && (
        <div className="flex items-center gap-1 pl-10 text-caption text-ink-muted">
          <span className="truncate">Replying to {replyingTo.name}</span>
          <button type="button" className="relative font-semibold text-ink-brand after:absolute after:-inset-3 after:content-['']" onClick={onCancelReply}>
            Cancel
          </button>
        </div>
      )}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {signedIn && <Avatar name={name} src={avatar} kind={isShop ? "shop" : "person"} size="md" className="mb-1.5 flex-none" />}
        {signedIn ? (
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && inline) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder={replyingTo ? `Reply to ${replyingTo.name}` : "Write a comment"}
            aria-label={replyingTo ? `Reply to ${replyingTo.name}` : "Write a comment"}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-[22px] bg-fill-muted px-4 py-2.5 text-[16px] leading-6 text-ink outline-none [field-sizing:content] placeholder:text-ink-muted focus:ring-2 focus:ring-[var(--focus)]"
          />
        ) : (
          <button type="button" onClick={onSignIn} className="flex min-h-11 flex-1 items-center rounded-[22px] bg-fill-muted px-4 text-left text-[16px] text-ink-muted">
            Write a comment
          </button>
        )}
        {inline ? (
          <Button type="submit" variant="primary" size="sm" className="mb-1.5" disabled={!signedIn || !draft.trim()} loading={sending}>
            Post
          </Button>
        ) : (
          <IconButton icon={Icons.send} label="Send comment" variant="primary" type="submit" disabled={!signedIn || !draft.trim() || sending} />
        )}
      </form>
    </div>
  );
}

/**
 * A post with its comments (/post/<id>), public to everyone. Guests read it
 * and sign in to like, save or comment; shops answer in their own name.
 * Opened from a notification (?comment=<id>), it scrolls to that comment.
 */
export function PostView({ postId }: { postId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const target = searchParams.get("comment");
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const signedIn = Boolean(isAuthenticated && user);
  const askToSignIn = useSignInPrompt((s) => s.open);

  const [post, setPost] = useKept<PostState | null>(`post:${postId}`, null);
  const [detail, setDetail] = useKept<Detail | null>(`post-detail:${postId}`, null);
  const [state, setState] = useState<"loading" | "ready" | "gone" | "error">(post && detail ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [replyingTo, setReplyingTo] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [lookingEdit, setLookingEdit] = useState(false);
  const [closing, setClosing] = useState(false);
  const phoneInput = useRef<HTMLTextAreaElement>(null);
  const deskInput = useRef<HTMLTextAreaElement>(null);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/feed/v2?view=home&id=${postId}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("card")))),
      fetch(`/api/feed/${postId}`).then((r) => (r.status === 404 ? null : r.ok ? r.json() : Promise.reject(new Error("detail")))),
    ])
      .then(([card, full]: [{ posts: ApiPost[] }, { post: Detail } | null]) => {
        if (!active) return;
        const found = card.posts[0];
        if (!found || !full) {
          setState("gone");
          return;
        }
        setPost({ ...found, liked: Boolean(user?.id && found.likedBy.includes(user.id)) });
        setDetail(full.post);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [postId, attempt, user?.id, setPost, setDetail]);

  // From a notification: bring that comment into view and light it briefly.
  useEffect(() => {
    if (!target || state !== "ready" || handled.current === target) return;
    handled.current = target;
    const timer = window.setTimeout(() => {
      const node = document.getElementById(`comment-${target}`);
      if (!node) return;
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      setFlash(target);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [target, state]);

  // Looking-for posts carry a request: the buyer sees the shops' replies and
  // can edit or close it; a shop sees its own reply.
  const { looking, reload: reloadLooking } = useLooking(postId, Boolean(post && isLookingFor(post)), user?.id);
  const seen = useRef(false);
  useEffect(() => {
    if (!looking || looking.viewer === "author" || !signedIn || seen.current) return;
    seen.current = true;
    // "Seen by" on the buyer's page counts people who opened it.
    void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "feed_view", targetId: postId }) }).catch(() => {});
  }, [looking, signedIn, postId]);

  const reloadPost = () => setAttempt((n) => n + 1);

  const closeLooking = async () => {
    setClosing(false);
    try {
      const res = await fetch(`/api/looking/${postId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ close: true }) });
      if (!res.ok) throw new Error("close");
      showToast("Post closed. Shops can't reply any more.");
      reloadLooking();
    } catch {
      showToast("Couldn't close the post. Try again.");
    }
  };

  const patch = (_id: string, change: Partial<PostState>) => setPost((p) => (p ? { ...p, ...change } : p));
  const home = user?.role === "shop_owner" ? "/shop" : user?.role === "admin" ? "/admin" : signedIn ? "/customer" : "/";
  const { like, save, share, add, canAdd, menuFor, deleteDialog } = usePostActions({
    signedIn,
    patch,
    onDeleted: () => router.replace(home),
  });

  const { roots, replies } = useMemo(() => {
    const comments = detail?.comments ?? [];
    const ids = new Set(comments.map((c) => c.id));
    const byParent = new Map<string, Comment[]>();
    const top: Comment[] = [];
    for (const c of comments) {
      // A reply whose comment was deleted shows as a comment of its own.
      if (c.parentId && ids.has(c.parentId)) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
      else top.push(c);
    }
    const byTime = (a: Comment, b: Comment) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    top.sort(byTime);
    byParent.forEach((list) => list.sort(byTime));
    return { roots: top, replies: byParent };
  }, [detail?.comments]);

  const setComments = (update: (list: Comment[]) => Comment[]) => setDetail((d) => (d ? { ...d, comments: update(d.comments) } : d));

  const promptSignIn = (title: string) =>
    askToSignIn({ title, description: "You'll come straight back to this post.", onSignedIn: () => `/post/${postId}` });

  const focusComposer = () => {
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    (wide ? deskInput : phoneInput).current?.focus();
  };

  const startReply = (t: Target | null) => {
    if (!signedIn) {
      promptSignIn(post && isLookingFor(post) ? "Sign in to reply" : "Sign in to comment");
      return;
    }
    setReplyingTo(t);
    window.requestAnimationFrame(focusComposer);
  };

  const submit = async (text: string) => {
    if (!user || !post) return false;
    try {
      const result = await addFeedComment(post.id, user.id, text, replyingTo?.id ?? null);
      const created = result.comment as Comment | null;
      if (created) {
        setComments((list) => [
          ...list,
          {
            ...created,
            authorAvatar: created.authorAvatar || user.avatar,
          },
        ]);
        setPost((p) => (p ? { ...p, commentsCount: p.commentsCount + 1 } : p));
        setFlash(created.id);
      }
      setReplyingTo(null);
      return true;
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't post your comment. Try again.");
      return false;
    }
  };

  const likeComment = async (c: Comment) => {
    if (!user || !post) {
      promptSignIn("Sign in to like comments");
      return;
    }
    const was = c.likes.includes(user.id);
    const apply = (on: boolean) =>
      setComments((list) => list.map((x) => (x.id === c.id ? { ...x, likes: on ? [...new Set([...x.likes, user.id])] : x.likes.filter((id) => id !== user.id) } : x)));
    apply(!was);
    try {
      const result = await reactToFeedComment(post.id, c.id, user.id, "like");
      apply(result.liked);
    } catch {
      apply(was);
      showToast("Couldn't like the comment. Try again.");
    }
  };

  const editComment = async (c: Comment, content: string) => {
    if (!post) return;
    try {
      await editFeedComment(post.id, c.id, content);
      setComments((list) => list.map((x) => (x.id === c.id ? { ...x, content } : x)));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't save your comment. Try again.");
      throw e;
    }
  };

  const confirmDeleteComment = async () => {
    const c = deleting;
    if (!c || !post) return;
    setDeleting(null);
    try {
      const result = await deleteFeedComment(post.id, c.id);
      const removed = 1 + (replies.get(c.id)?.length ?? 0);
      setComments((list) => list.filter((x) => x.id !== c.id && x.parentId !== c.id));
      setPost((p) => (p ? { ...p, commentsCount: typeof result?.commentsCount === "number" ? result.commentsCount : Math.max(0, p.commentsCount - removed) } : p));
      showToast("Comment deleted");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't delete the comment. Try again.");
    }
  };

  const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : "You";
  const isShop = user?.role === "shop_owner";
  const isAuthor = Boolean(user && post && post.authorId === user.id);
  const canModerate = isAuthor || user?.role === "admin";

  if (state !== "ready" || !post || !detail) {
    return (
      <>
        <TopBar title="Post" backHref={home} />
        <DesktopBar />
        <ShellColumns className="pt-3 lg:pt-6">
          {state === "gone" ? (
            <EmptyState icon={Icons.home} title="This post isn't here any more" action={<Button href={home}>Back to feed</Button>}>
              Whoever wrote it may have deleted it.
            </EmptyState>
          ) : state === "error" ? (
            <div className="px-4 lg:px-0">
              <Banner
                tone="danger"
                title="This post didn't load"
                actions={
                  <Button
                    size="sm"
                    onClick={() => {
                      setState("loading");
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Try again
                  </Button>
                }
              >
                Check your connection, then try again.
              </Banner>
            </div>
          ) : (
            <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading post">
              <FeedPostSkeleton />
              <div className="flex flex-col gap-3 px-4 lg:px-0">
                <Skeleton line className="w-1/4" />
                <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
                <Skeleton className="h-14 w-4/5 rounded-[var(--radius-lg)]" />
              </div>
            </div>
          )}
        </ShellColumns>
      </>
    );
  }

  const mine = looking?.viewer === "author";
  const baseCard = toCard(post, signedIn && user?.role === "customer" ? "/customer/profile" : null);
  // The buyer's own request: "3 shop replies", and comments are comments.
  const card = mine ? { ...baseCard, countLabel: looking.replyCount > 0 ? plural(looking.replyCount, "shop reply", "shop replies") : null, commentLabel: "Comment" } : baseCard;
  const product = post.product && post.product.name ? post.product : null;
  const word = isLookingFor(post) && !mine ? "reply" : "comment";
  const words = isLookingFor(post) && !mine ? "replies" : "comments";
  const menuExtra = mine
    ? looking.state === "open"
      ? [
          { label: "Edit post", icon: Icons.edit, onSelect: () => setLookingEdit(true) },
          { label: "Close post", icon: Icons.close, onSelect: () => setClosing(true) },
        ]
      : []
    : isAuthor && !looking
      ? [{ label: "Edit post", icon: Icons.edit, onSelect: () => setEditOpen(true) }]
      : [];

  const thread: ReactNode =
    roots.length === 0 ? (
      <p className="m-0 py-2 text-body-sm text-ink-muted">{mine ? "No comments yet." : isLookingFor(post) ? "No replies yet. Know a shop that has it? Say so here." : "No comments yet. Ask about sizes, price or pickup."}</p>
    ) : (
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {roots.map((c) => (
          <li key={c.id} className="flex flex-col gap-3">
            <CommentItem
              comment={c}
              viewerId={user?.id}
              canModerate={canModerate}
              highlighted={flash === c.id}
              onLike={() => void likeComment(c)}
              onReply={() => startReply({ id: c.id, name: c.authorName })}
              onEdit={(text) => editComment(c, text)}
              onDelete={() => setDeleting(c)}
            />
            {(replies.get(c.id) ?? []).length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-3 p-0 pl-9">
                {(replies.get(c.id) ?? []).map((r) => (
                  <li key={r.id}>
                    <CommentItem
                      comment={r}
                      small
                      viewerId={user?.id}
                      canModerate={canModerate}
                      highlighted={flash === r.id}
                      onLike={() => void likeComment(r)}
                      // Replies stay one level deep: answering a reply joins its thread.
                      onReply={() => startReply({ id: c.id, name: r.authorName })}
                      onEdit={(text) => editComment(r, text)}
                      onDelete={() => setDeleting(r)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    );

  const composer = (inline: boolean) => (
    <CommentComposer
      inline={inline}
      signedIn={signedIn}
      name={name}
      avatar={user?.avatar}
      isShop={isShop}
      replyingTo={replyingTo}
      onCancelReply={() => setReplyingTo(null)}
      onSubmit={submit}
      onSignIn={() => promptSignIn(isLookingFor(post) ? "Sign in to reply" : "Sign in to comment")}
      inputRef={inline ? deskInput : phoneInput}
    />
  );

  const rail = mine ? (
    <YourPostCard looking={looking} onEdit={() => setLookingEdit(true)} onClose={() => setClosing(true)} />
  ) : (
    <>
      {product && (
        <RailSection title="In this post">
          <div className="flex items-center gap-3">
            <Picture src={product.image} alt={product.name} className="h-16 w-16 flex-none rounded-[var(--radius-sm)]" sizes="64px" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link href={card.product?.href ?? `/post/${post.id}`} className="truncate text-body font-medium text-ink hover:underline">
                {product.name}
              </Link>
              <Price amount={product.price} was={card.product?.wasPrice} />
              {!product.isService && <StockLabel stock={card.product?.stock ?? 0} />}
            </div>
          </div>
          {canAdd(post) && (
            <Button variant="primary" icon={product.bookable ? Icons.time : Icons.add} block onClick={() => add(post)}>
              {product.bookable ? "Book" : "Add to cart"}
            </Button>
          )}
        </RailSection>
      )}
      <HomeRail signedIn={signedIn && user?.role === "customer"} markets={false} marketsHref="/markets" marketHref={(slug) => `/markets/${slug}`} shopHref={(shop) => `/s/${shop.id}`} />
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={mine ? "Your post" : "Post"} backHref={home} actions={menuFor(post, menuExtra)} />
      <DesktopBar />
      <ShellColumns className="flex-1 pt-0 lg:pt-6" rail={rail}>
        <div className="flex flex-col gap-0 lg:gap-3">
          <Link href={home} className="hidden h-11 items-center gap-1 self-start text-body-sm font-semibold text-ink-brand lg:inline-flex">
            <Icons.back className="pk-ico-sm" aria-hidden />
            {mine ? "Home" : "Back to feed"}
          </Link>
          {mine && <h1 className="m-0 hidden text-headline text-ink lg:block">Your Looking for post</h1>}
          {looking && looking.state !== "open" && (
            <ClosedNotice looking={looking} mine={mine} className="mx-4 mt-3 lg:mx-0 lg:mt-0" />
          )}
          {detail.unavailableMessage && (
            <Banner tone="warning" title="This shop isn't trading right now" className="mx-4 mt-3 lg:mx-0 lg:mt-0">
              {detail.unavailableMessage}
            </Banner>
          )}
          <FeedPost
            className="pk-anim-fade"
            post={card}
            detail
            liked={post.liked}
            saved={post.saved}
            likesHref={signedIn ? `/post/${post.id}/likes` : undefined}
            onLike={() => void like(post)}
            onComment={() => startReply(null)}
            onShare={() => void share(post)}
            onSave={() => void save(post)}
            onAdd={canAdd(post) ? () => add(post) : undefined}
            menu={menuFor(post, menuExtra)}
            onPhoto={setViewer}
            photoHref={post.product?.id ? productHref({ id: post.product.id, slug: post.product.slug }) : undefined}
          />

          {mine && <ShopReplies looking={looking} returnTo={`/post/${post.id}`} />}
          {looking?.viewer === "shop" && (
            <ShopReplyPanel looking={looking} postId={post.id} buyerName={post.author.name.split(" ")[0] || post.author.name} onSent={reloadLooking} className="px-4 pt-4 lg:px-0 lg:pt-0" />
          )}

          <section id="comments" className="flex flex-col gap-4 px-4 py-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface" aria-labelledby="comments-title">
            <h2 id="comments-title" className="m-0 text-body font-semibold text-ink">
              {post.commentsCount > 0 ? plural(post.commentsCount, word, words) : isLookingFor(post) && !mine ? "Replies" : "Comments"}
            </h2>
            {thread}
            <div className="hidden border-t border-line pt-4 lg:block">{composer(true)}</div>
          </section>
        </div>
      </ShellColumns>

      <div className="pk-actionbar flex-col">{composer(false)}</div>

      {deleteDialog}
      {mine && (
        <>
          <LookingForSheet
            open={lookingEdit}
            onOpenChange={setLookingEdit}
            editing={{ postId: post.id, values: editValues(looking) }}
            onSaved={() => {
              reloadLooking();
              reloadPost();
            }}
          />
          <Dialog
            open={closing}
            onOpenChange={setClosing}
            title="Close this post?"
            description="It leaves the feed and shops stop replying. The replies you have stay here."
            actions={
              <>
                <Button onClick={() => setClosing(false)}>Keep it open</Button>
                <Button variant="danger" onClick={() => void closeLooking()}>
                  Close post
                </Button>
              </>
            }
          />
        </>
      )}
      {viewer !== null && <ImageViewerModal isOpen onClose={() => setViewer(null)} images={post.images} initialIndex={viewer} alt={`Photos from ${post.author.name}`} />}
      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this comment?"
        description={deleting && (replies.get(deleting.id)?.length ?? 0) > 0 ? "Its replies are deleted with it. You can't undo this." : "You can't undo this."}
        actions={
          <>
            <Button onClick={() => setDeleting(null)}>Keep comment</Button>
            <Button variant="danger" onClick={() => void confirmDeleteComment()}>
              Delete comment
            </Button>
          </>
        }
      />
      {isAuthor && (
        <EditPostDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          post={{ id: post.id, content: post.content, images: detail.images, locationId: detail.locationId, updatedAt: detail.updatedAt, price: product?.id ? product.price : undefined, normalPrice: product?.originalPrice }}
          onSaved={(updated) => {
            setPost((p) => (p ? { ...p, content: updated.content, images: updated.images } : p));
            setDetail((d) => (d ? { ...d, images: updated.images, locationId: updated.locationId, updatedAt: updated.updatedAt } : d));
          }}
        />
      )}
    </div>
  );
}
