"use client";

import { deviceWord } from "@/lib/deviceWord";
import { forgetKept, useKept } from "@/lib/pageMemory";
import { cdnUrl } from "@/lib/cdnImage";
import { Copy, Mic, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import VoiceMessage from "@/components/VoiceMessage";
import ImageViewerModal from "@/components/ImageViewerModal";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  BottomSheet,
  Button,
  ChatBubble,
  ChatContextCard,
  ChatDay,
  ChatSystemLine,
  Dialog,
  IconButton,
  Menu,
  OrderStatusPill,
  Picture,
  Skeleton,
  VerifiedTick,
  showToast,
  toDesignStatus,
} from "@/components/pk";
import { useSocket } from "@/hooks/useSocket";
import { useOnlineStore } from "@/store/onlineStore";
import { formatLastSeen } from "@/lib/formatTime";
import { useUpload } from "@/hooks/useUpload";
import { groupMessagesByDay } from "@/lib/formatTime";
import { calendarDaysBetween, formatDate, formatMoney } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import { getMessageReplyPreview } from "@/lib/chat";
import { useCartStore } from "@/store/cartStore";
import { useChatStore } from "@/store/chatStore";
import { usePushStore } from "@/store/pushStore";
import { MAX_VIDEO_MB, uploadVideo } from "@/lib/uploadVideo";
import {
  VOICE_AUDIO_CONSTRAINTS,
  createVoiceRecorder,
  prefetchVoiceUploadTicket,
  uploadVoice,
  type VoiceUploadTicket,
} from "@/lib/uploadVoice";
import { cn } from "@/lib/utils";
import { AttachSheet, OrderPicker, type AttachChoice } from "./ChatPickers";
import { MediaTray, type PickedMedia } from "./MediaTray";
import { mapsUrl, orderLineText, productSubtitle, type ChatAbout, type Thread, type ThreadMessage } from "./chatShared";

const SAFETY = "Pay only when you collect. Pakalale and shops never ask you to send money first.";
const MAX_MEDIA = 10;
const QUICK_REPLIES = ["Where is the shop?", "Is the price final?"];

interface Props {
  chatId: string;
  viewer: { id: string; name: string };
  /** Phones: back to the list. Desktop has the list beside it. */
  backHref: string;
  /** The list should refresh: a message was sent or removed. */
  onChanged: () => void;
  /** This chat was just read. */
  onRead: (chatId: string) => void;
  /** Base path for order links (defaults to /customer/orders). */
  ordersBase?: string;
  /** Base path for profile links (defaults to /customer/profile). */
  profileBase?: string;
}

/** The Messages badge moves with the answer, not with the next check. */
async function showUnread(r: Response) {
  const d: { totalUnread?: number } = await r.json().catch(() => ({}));
  if (typeof d.totalUnread === "number") useChatStore.getState().setTotalUnread(d.totalUnread);
}

/** "Today", "Yesterday", "Thursday" within the week, then "Thu 12 Dec". */
function dayLabel(iso: string) {
  const days = calendarDaysBetween(iso, new Date());
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Africa/Lusaka" }).format(new Date(iso));
  return formatDate(iso);
}

/* ------------------------------------------------------------ Pieces */

function Header({ thread, backHref, chatId, onChanged, profileBase = "/customer/profile" }: { thread: Thread | undefined; backHref: string; chatId: string; onChanged: () => void; profileBase?: string }) {
  const router = useRouter();
  const onlineUserIds = useOnlineStore((s) => s.onlineUserIds);
  const other = thread?.chat.other;
  const shop = other?.shop ?? null;
  const name = other?.name ?? "";
  const subtitle = shop ? [shop.marketName, shop.hours].filter(Boolean).join(" · ") : null;
  const online = other?.id ? onlineUserIds.has(other.id) : false;
  const lastActiveAt = other?.lastActiveAt ?? null;
  const otherPhone = (other as { phone?: string } | null)?.phone ?? shop?.phone ?? null;
  const phone = otherPhone ? `tel:${otherPhone.replace(/[^\d+]/g, "")}` : null;
  const [viewingAvatar, setViewingAvatar] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    setDeleting(true);
    try {
      const r = await fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", chatId }) });
      if (!r.ok) throw new Error();
      await showUnread(r);
      onChanged();
      forgetKept(`chat:${chatId}`);
      showToast("Conversation deleted");
      router.replace(backHref);
    } catch {
      showToast("Couldn't delete the conversation. Try again.");
      setDeleting(false);
    }
  };
  return (
    <>
    <header className="flex min-h-[var(--topbar-h)] shrink-0 items-center gap-2 border-b border-line bg-surface px-1 lg:min-h-[68px] lg:px-4">
      <IconButton icon={Icons.back} label="Back to messages" href={backHref} className="lg:hidden" />
      {thread === undefined ? (
        <div className="flex flex-1 items-center gap-3">
          <Skeleton round className="size-10" />
          <Skeleton line className="w-32" />
        </div>
      ) : (
        <>
          <button type="button" onClick={() => other?.avatar && setViewingAvatar(other.avatar)} aria-label="View profile picture" className="flex-none">
            <Avatar name={name || "?"} src={other?.avatar} kind={shop ? "shop" : "person"} size="md" />
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-center gap-1 text-body font-semibold">
              <span className="truncate">{name}</span>
              {shop?.verified && <VerifiedTick />}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 truncate text-caption text-ink-muted">
              {other?.id && (
                <span className={cn("shrink-0 font-medium", online ? "text-emerald-500" : "")} title={online ? "Online" : formatLastSeen(lastActiveAt, false)}>
                  {formatLastSeen(lastActiveAt, online)}
                </span>
              )}
              {other?.id && subtitle && <span className="shrink-0" aria-hidden>·</span>}
              {subtitle && <span className="truncate">{subtitle}</span>}
            </span>
          </div>
          <div className="flex items-center gap-1 lg:gap-2">
            {phone && <IconButton icon={Icons.call} label={`Call ${name}`} href={phone} className="lg:hidden" />}
            {phone && (
              <Button size="sm" icon={Icons.call} href={phone} className="hidden lg:inline-flex">
                Call
              </Button>
            )}
            {shop && (
              <Button size="sm" icon={Icons.shop} href={`/s/${shop.id}`} className="hidden lg:inline-flex">
                Shop
              </Button>
            )}
            <Menu
              trigger={<IconButton icon={Icons.more} label="More" />}
              items={[
                ...(shop ? [{ label: "View shop", icon: Icons.shop, onSelect: () => router.push(`/s/${shop.id}`) }] : []),
                ...(other?.role === "customer" ? [{ label: "View profile", icon: Icons.account, onSelect: () => router.push(`${profileBase}/${other.id}`) }] : []),
                { label: "Delete conversation", icon: Icons.delete, danger: true, onSelect: () => setConfirming(true) },
              ]}
            />
          </div>
        </>
      )}
    </header>
    {viewingAvatar && (
      <ImageViewerModal isOpen onClose={() => setViewingAvatar(null)} images={[viewingAvatar]} alt={name || "Profile picture"} />
    )}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this conversation?"
        description={`Its messages are removed from your account for good. ${name || "The other person"} keeps their copy, and can still message you.`}
        actions={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="danger" loading={deleting} onClick={() => void remove()}>
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}

/** The product the chat is about, pinned under the header. */
function PinnedProduct({ about, shopName }: { about: Extract<ChatAbout, { kind: "product" }>; shopName?: string }) {
  const sub = productSubtitle(about, shopName);
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line bg-brand-soft/30 px-4 py-2 transition-colors duration-[120ms] hover:bg-brand-soft/50">
      {about.photo && (
        // eslint-disable-next-line @next/next/no-img-element -- chat photos come from any Cloudinary size
        <img src={about.photo} alt={about.name} className="size-10 shrink-0 rounded-[var(--radius-sm)] object-cover" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-sm font-semibold">{about.name}</span>
        <span className="truncate text-caption text-ink-muted">{sub.price}{sub.meta ? ` · ${sub.meta}` : ""}</span>
      </span>
      <Icons.open className="pk-ico shrink-0 text-ink-muted" aria-hidden />
    </div>
  );
}

/** The order the chat is about, pinned under the header. */
function PinnedOrder({ about, ordersBase = "/customer/orders" }: { about: Extract<ChatAbout, { kind: "order" }>; ordersBase?: string }) {
  return (
    <Link href={`${ordersBase}/${about.id}`} className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-2 transition-colors duration-[120ms] hover:bg-fill-muted">
      <Picture src={about.photo} alt="" sizes="40px" className="size-10 shrink-0 rounded-[var(--radius-sm)]" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-sm font-semibold">
          Order {about.code} · {formatMoney(about.total)}
        </span>
        <span className="truncate text-caption text-ink-muted">{about.items}</span>
      </span>
      <OrderStatusPill status={toDesignStatus(about.status, "pickup")} />
      <Icons.open className="pk-ico shrink-0 text-ink-muted" aria-hidden />
    </Link>
  );
}

function ProductCardView({ card, mine }: { card: Extract<ChatAbout, { kind: "product" }> & { shopName?: string }; mine: boolean }) {
  const sub = productSubtitle(card, card.shopName);
  return (
    <div className={cn("w-[78%] max-w-[340px]", mine ? "self-end" : "self-start")}>
      <ChatContextCard
        title={card.name}
        photo={card.photo}
        href={productHref(card)}
        subtitle={
          <>
            <b className="block text-body-sm text-ink">{sub.price}</b>
            {sub.meta}
          </>
        }
      />
    </div>
  );
}

function OrderCardView({ card, mine, ordersBase = "/customer/orders" }: { card: Extract<ChatAbout, { kind: "order" }>; mine: boolean; ordersBase?: string }) {
  return (
    <div className={cn("w-[78%] max-w-[340px]", mine ? "self-end" : "self-start")}>
      <ChatContextCard
        title={`Order ${card.code} · ${formatMoney(card.total)}`}
        photo={card.photo}
        href={`${ordersBase}/${card.id}`}
        subtitle={card.items}
        trailing={<OrderStatusPill status={toDesignStatus(card.status, "pickup")} />}
      />
    </div>
  );
}

function TypingDots() {
  return (
    <div className="pk-bubble pk-bubble-in flex items-center gap-1 py-3" role="status" aria-label="Typing">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  );
}

/** An id and time for a message shown before the server has it. */
function stamp() {
  const now = new Date();
  return { id: `pending-${now.getTime()}`, iso: now.toISOString() };
}

type MessageAction = "reply" | "copy" | "edit" | "delete";

/** What a long-press offers: your own words can be edited and deleted. */
function actionsFor(m: ThreadMessage, viewerId?: string) {
  const plain = m.type === "text" && !m.meta;
  const mine = m.senderId === viewerId;
  return [
    { kind: "reply" as const, label: "Reply", icon: Icons.comment },
    ...(plain ? [{ kind: "copy" as const, label: "Copy", icon: Copy }] : []),
    ...(plain && mine ? [{ kind: "edit" as const, label: "Edit", icon: Icons.edit }] : []),
    ...(mine ? [{ kind: "delete" as const, label: "Delete", icon: Icons.delete }] : []),
  ];
}

/* ------------------------------------------------------------ Conversation */

export function ChatConversation({ chatId, viewer, backHref, onChanged, onRead, ordersBase = "/customer/orders", profileBase = "/customer/profile" }: Props) {
  const router = useRouter();
  const [thread, setThread] = useKept<Thread | undefined | null>(`chat:${chatId}`, undefined);
  const [pending, setPending] = useState<ThreadMessage[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [editing, setEditing] = useState<ThreadMessage | null>(null);
  const [acting, setActing] = useState<ThreadMessage | null>(null);
  const [viewingImages, setViewingImages] = useState<string[]>([]);
  const [viewingIndex, setViewingIndex] = useState(0);
  const [typing, setTyping] = useState(false);
  const [sheet, setSheet] = useState<"attach" | "product" | "order" | "shop_location" | "location" | null>(null);
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [recordTime, setRecordTime] = useState(0);
  const [waveBars, setWaveBars] = useState<number[]>(Array(24).fill(0.2));
  const [canceling, setCanceling] = useState(false);
  const [slideX, setSlideX] = useState(0);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [media, setMedia] = useState<PickedMedia[]>([]);
  const [mediaUploading, setMediaUploading] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceTicketRef = useRef<Promise<VoiceUploadTicket | null> | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lockedRef = useRef(false);
  const cancelingRef = useRef(false);
  const cancelledRef = useRef(false);
  const isRecordingRef = useRef(false);
  const recordStartRef = useRef(0);
  const pinnedToBottom = useRef(true);
  const { upload, uploading } = useUpload({ folder: "pakalale/chat", type: "image" });

  const load = useCallback(() => {
    return fetch(`/api/chat/${chatId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Thread) => {
        setThread(d);
        setPending((p) => p.filter((m) => !d.messages.some((s) => s.content === m.content && s.senderId === m.senderId && Math.abs(new Date(s.timestamp).getTime() - new Date(m.timestamp).getTime()) < 60_000)));
      })
      .catch(() => setThread((t) => (t ? t : null)));
  }, [chatId, setThread]);

  useEffect(() => {
    let active = true;
    fetch(`/api/chat/${chatId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Thread) => active && setThread(d))
      .catch(() => active && setThread((t) => t ?? null));
    return () => {
      active = false;
    };
  }, [chatId, setThread]);

  // Realtime keeps it live; a slow poll covers a dropped connection.
  const { startTyping, stopTyping } = useSocket({
    userId: viewer.id,
    chatId,
    onMessage: () => void load(),
    onTyping: (d) => d.chatId === chatId && setTyping(true),
    onStopTyping: (d) => d.chatId === chatId && setTyping(false),
  });
  useEffect(() => {
    if (!typing) return;
    const t = setTimeout(() => setTyping(false), 4000);
    return () => clearTimeout(t);
  }, [typing]);
  useEffect(() => {
    isRecordingRef.current = recording;
  }, [recording]);
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => undefined);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    const reread = () => void load();
    const poll = setInterval(() => document.visibilityState === "visible" && reread(), 20_000);
    window.addEventListener("chat-messages-read", reread);
    return () => {
      clearInterval(poll);
      window.removeEventListener("chat-messages-read", reread);
    };
  }, [load]);

  // Opening a chat reads it.
  const unreadIds = useMemo(() => (thread?.messages ?? []).filter((m) => m.senderId !== viewer.id && !m.isRead).map((m) => m.id).join(","), [thread, viewer.id]);
  useEffect(() => {
    if (!unreadIds) return;
    fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "markRead", chatId }) })
      .then(async (r) => {
        if (!r.ok) return;
        await showUnread(r);
        onRead(chatId);
      })
      .catch(() => undefined);
  }, [unreadIds, chatId, onRead]);

  // Hide the chat from the header menu.
  useEffect(() => {
    const hide = () => {
      fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", chatId }) })
        .then((r) => {
          if (!r.ok) throw new Error();
          onChanged();
          showToast("Chat hidden. It comes back when someone writes.");
          router.replace(backHref);
        })
        .catch(() => showToast("Couldn't hide the chat. Try again."));
    };
    window.addEventListener("pk-chat-hide", hide);
    return () => window.removeEventListener("pk-chat-hide", hide);
  }, [chatId, backHref, onChanged, router]);

  const messages = useMemo(() => [...(thread?.messages ?? []), ...pending], [thread, pending]);
  const groups = useMemo(() => groupMessagesByDay(messages), [messages]);

  // Stay at the bottom unless the reader scrolled up.
  useEffect(() => {
    if (pinnedToBottom.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, typing]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) pinnedToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const other = thread?.chat.other ?? null;
  const shop = other?.shop ?? null;
  const about = thread?.chat.about ?? null;
  const myShop = thread?.chat.myShop ?? null;
  const names = myShop ? { shop: viewer.name, buyer: other?.name ?? "The buyer" } : { shop: other?.name ?? "The shop", buyer: viewer.name };

  /* ---------- sending */

  const post = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId, ...body }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; message?: ThreadMessage };
    if (!r.ok) {
      throw new Error(d.error || "Couldn't send. Try again.");
    }
    if (d.message && !body.meta) {
      const saved: ThreadMessage = { ...d.message, card: null };
      setThread((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((m) => m.id === saved.id)) return prev;
        return { ...prev, messages: [...prev.messages, saved] };
      });
    }
    onChanged();
    if (body.meta) {
      await load();
    } else {
      void load();
    }
  };

  const sendText = async (raw: string) => {
    const content = raw.trim();
    if (!content) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      setText("");
      const r = await fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "edit", messageId: target.id, content }) }).catch(() => null);
      if (!r?.ok) showToast("Couldn't edit the message. Try again.");
      void load();
      return;
    }
    const at = stamp();
    const temp: ThreadMessage = { id: at.id, chatId, senderId: viewer.id, senderName: viewer.name, content, type: "text", isRead: false, readBy: [], meta: null, card: null, timestamp: at.iso, pending: true, replyTo: replyTo ? { messageId: replyTo.id, content: getMessageReplyPreview(replyTo.content, replyTo.type), senderName: replyTo.senderName } : undefined };
    setPending((p) => [...p, temp]);
    setText("");
    const reply = replyTo;
    setReplyTo(null);
    pinnedToBottom.current = true;
    stopTyping();
    try {
      await post({ content, type: "text", ...(reply ? { replyTo: { messageId: reply.id } } : {}) });
      // Waiting for a reply is when notifications matter: offer them (once).
      void usePushStore.getState().suggest("message");
    } catch (error) {
      setPending((p) => p.filter((m) => m.id !== temp.id));
      setText(content);
      showToast(error instanceof Error ? error.message : "Couldn't send. Try again.");
    }
  };

  const sendCard = async (meta: Record<string, unknown>) => {
    setSheet(null);
    setBusy(true);
    try {
      pinnedToBottom.current = true;
      await post({ meta });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't send. Try again.");
    } finally {
      setBusy(false);
    }
  };

  /** Adds to the tray; nothing is sent until the person has seen it there. */
  const pickMedia = (files: File[]) => {
    const usable = files.filter((f) => f.type.startsWith("image/") || (f.type.startsWith("video/") && f.size <= MAX_VIDEO_MB * 1024 * 1024));
    const room = MAX_MEDIA - media.length;
    if (usable.length < files.length) {
      showToast(files.some((f) => f.type.startsWith("video/") && !usable.includes(f)) ? `Videos can be up to ${MAX_VIDEO_MB} MB.` : "Choose photos or videos.");
    } else if (usable.length > room) showToast(`You can send ${MAX_MEDIA} at a time.`);
    const picked = usable.slice(0, room).map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), video: file.type.startsWith("video/") }));
    if (picked.length) setMedia((m) => [...m, ...picked]);
  };

  const dropMedia = (items: PickedMedia[]) => {
    items.forEach((item) => URL.revokeObjectURL(item.url));
    setMedia((m) => m.filter((item) => !items.includes(item)));
  };

  const sendMedia = async () => {
    const items = media;
    if (!items.length) return;
    setMedia([]);
    setMediaUploading(true);
    pinnedToBottom.current = true;
    const at = new Date().toISOString();
    setPending((p) => [...p, ...items.map((item): ThreadMessage => ({ id: item.id, chatId, senderId: viewer.id, senderName: viewer.name, content: item.url, type: item.video ? "file" : "image", isRead: false, readBy: [], meta: null, card: null, timestamp: at, pending: true }))]);
    let failed = 0;
    // One at a time, so they arrive in the order they were picked.
    for (const item of items) {
      try {
        // Photos shrink first; videos can't, so they go straight to Cloudinary.
        const url = item.video ? await uploadVideo(item.file) : (await upload(item.file))?.url;
        if (!url) throw new Error();
        await post({ content: url, type: item.video ? "file" : "image" });
      } catch {
        failed += 1;
      }
      setPending((p) => p.filter((m) => m.id !== item.id));
      URL.revokeObjectURL(item.url);
    }
    setMediaUploading(false);
    if (failed) showToast(failed === items.length ? "Couldn't send. Check your connection and try again." : `${failed} of ${items.length} couldn't be sent. Try those again.`);
  };

  const shareLocation = () => {
    setSheet(null);
    if (!navigator.geolocation) return showToast(`This ${deviceWord()} can't share its location.`);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => void sendCard({ kind: "location", lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {
        setBusy(false);
        showToast("Allow location for Pakalale to send where you are.");
      },
      { enableHighAccuracy: true, timeout: 15_000 }
    );
  };

  const finishRecording = useCallback(
    async (cancelled: boolean) => {
      const seconds = Math.round((Date.now() - recordStartRef.current) / 100) / 10;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
      analyserRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const recorderMime = recorderRef.current?.mimeType || "audio/webm";
      recorderRef.current = null;
      setRecording(false);
      setLocked(false);
      lockedRef.current = false;
      setCanceling(false);
      cancelingRef.current = false;
      setSlideX(0);
      setWaveBars(Array(24).fill(0.2));
      setRecordTime(0);
      const ticketPromise = voiceTicketRef.current ?? undefined;
      voiceTicketRef.current = null;
      if (cancelled) {
        chunksRef.current = [];
        return;
      }
      const blob = new Blob(chunksRef.current, { type: recorderMime });
      chunksRef.current = [];
      if (blob.size < 1000) return; // A tap, not a message.
      const tempId = `pending-voice-${Date.now()}`;
      const blobUrl = URL.createObjectURL(blob);
      setPending((p) => [...p, { id: tempId, chatId, senderId: viewer.id, senderName: viewer.name, content: blobUrl, type: "voice", isRead: false, readBy: [], meta: { kind: "voice", seconds }, card: null, timestamp: new Date().toISOString(), pending: true }]);
      pinnedToBottom.current = true;
      try {
        const url = await uploadVoice(blob, ticketPromise);
        await post({ content: url, type: "voice", seconds });
      } catch {
        showToast("Couldn't send the voice note. Try again.");
      } finally {
        setPending((p) => p.filter((m) => m.id !== tempId));
        URL.revokeObjectURL(blobUrl);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- post is recreated per render; chatId and viewer cover active thread identity
    [chatId, viewer]
  );

  const startRecording = useCallback(async () => {
    if (isRecordingRef.current) return;
    try {
      voiceTicketRef.current = prefetchVoiceUploadTicket();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: VOICE_AUDIO_CONSTRAINTS });
      streamRef.current = stream;
      const recorder = createVoiceRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        void finishRecording(cancelledRef.current);
      };
      recorderRef.current = recorder;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      analyserRef.current = analyser;
      const update = () => {
        if (!analyserRef.current) return;
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const bars = Array.from({ length: 24 }, (_, i) => Math.max(0.12, (data[i * 2] || 0) / 255));
        setWaveBars(bars);
        animFrameRef.current = requestAnimationFrame(update);
      };
      update();
      recorder.start(250);
      recordStartRef.current = Date.now();
      setRecording(true);
      setLocked(false);
      lockedRef.current = false;
      cancelingRef.current = false;
      setCanceling(false);
      cancelledRef.current = false;
      setSlideX(0);
      setRecordTime(0);
      timerRef.current = setInterval(() => setRecordTime((t) => t + 1), 1000);
    } catch {
      showToast("Allow the microphone to record a voice note.");
    }
  }, [finishRecording]);

  const stopRecording = useCallback((cancelled: boolean) => {
    cancelledRef.current = cancelled;
    const r = recorderRef.current;
    if (r && r.state !== "inactive") {
      r.stop();
    } else {
      // Not started: clean up directly.
      void finishRecording(cancelled);
    }
  }, [finishRecording]);

  const lockRecording = useCallback(() => {
    setLocked(true);
    lockedRef.current = true;
  }, []);

  const onMicPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (busy) return;
      if (!isRecordingRef.current) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        pointerStartRef.current = { x: e.clientX, y: e.clientY };
        void startRecording();
      }
    },
    [busy, startRecording]
  );

  const onMicPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pointerStartRef.current || !isRecordingRef.current) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    setSlideX(dx);
    if (dx < -80 && !cancelingRef.current) {
      cancelingRef.current = true;
      setCanceling(true);
    } else if (dx >= -80 && cancelingRef.current) {
      cancelingRef.current = false;
      setCanceling(false);
    }
    if (dy < -80 && !lockedRef.current) {
      lockedRef.current = true;
      setLocked(true);
    }
  }, []);

  const onMicPointerUp = useCallback(() => {
    if (!isRecordingRef.current) return;
    pointerStartRef.current = null;
    if (cancelingRef.current) {
      void stopRecording(true);
    } else if (!lockedRef.current) {
      void stopRecording(false);
    }
  }, [stopRecording]);

  const onMicPointerCancel = useCallback(() => {
    if (!isRecordingRef.current) return;
    pointerStartRef.current = null;
    if (!lockedRef.current) void stopRecording(true);
  }, [stopRecording]);

  const remove = async (m: ThreadMessage) => {
    setActing(null);
    const r = await fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", messageId: m.id }) }).catch(() => null);
    if (!r?.ok) return showToast("Couldn't delete the message. Try again.");
    onChanged();
    void load();
  };

  const runAction = (kind: MessageAction, m: ThreadMessage) => {
    setActing(null);
    if (kind === "reply") {
      setReplyTo(m);
      inputRef.current?.focus();
    } else if (kind === "copy") {
      void navigator.clipboard?.writeText(m.content);
      showToast("Copied");
    } else if (kind === "edit") {
      setEditing(m);
      setReplyTo(null);
      setText(m.content);
      inputRef.current?.focus();
    } else void remove(m);
  };

  const addAboutToCart = () => {
    if (about?.kind !== "product" || !shop) return;
    if (!about.available || (about.stock !== null && about.stock < 1)) return showToast("This product isn't available right now.");
    useCartStore.getState().addItem({ productId: about.id, name: about.name, image: about.photo ?? undefined, price: about.price, stock: about.stock ?? 99, ...(about.stock === null ? { uncounted: true } : {}), shopId: shop.id, shopName: shop.name });
    showToast(`Added ${about.name} to your cart`);
  };

  /* ---------- rendering */

  const bodyOf = (m: ThreadMessage, mine: boolean): ReactNode => {
    if (m.type === "image") {
      return (
        <button type="button" onClick={() => { setViewingImages([m.content]); setViewingIndex(0); }} className="-mx-1 -mt-0.5 mb-1 block overflow-hidden rounded-[var(--radius-md)] cursor-pointer">
          {/* eslint-disable-next-line @next/next/no-img-element -- chat photos come from any Cloudinary size */}
          <img src={cdnUrl(m.content, 800)} alt="Photo" className="block max-h-72 w-full object-cover" loading="lazy" decoding="async" />
        </button>
      );
    }
    if (m.type === "voice") return <VoiceMessage audioSrc={m.content} isOwn={mine} duration={m.meta?.kind === "voice" ? m.meta.seconds : undefined} />;
    if (m.type === "file") {
      // A video still being sent plays from the phone's own copy (blob:).
      if (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(m.content) || m.content.includes("/video/") || m.content.startsWith("blob:")) {
        return <video src={m.content} controls playsInline preload="metadata" className="max-h-72 w-full rounded-[var(--radius-md)]" />;
      }
      return (
        <a href={m.content} target="_blank" rel="noreferrer" className="underline">
          Open file
        </a>
      );
    }
    if (m.meta?.kind === "location") {
      return (
        <a href={mapsUrl(m.meta.lat, m.meta.lng)} target="_blank" rel="noreferrer" className="flex items-center gap-2 font-medium underline-offset-2 hover:underline">
          <Icons.marketLocation className="pk-ico" aria-hidden />
          {m.meta.shop ? "Shop location" : mine ? "My location" : "Their location"} · Open map
        </a>
      );
    }
    return m.content;
  };

  const renderMessage = (m: ThreadMessage) => {
    const mine = m.senderId === viewer.id;
    if (m.type === "system") {
      if (m.meta?.kind !== "order_event") return <ChatSystemLine key={m.id}>{m.content}</ChatSystemLine>;
      const Icon = m.meta.event === "placed" ? Icons.ordersCustomer : m.meta.event === "cancelled" ? Icons.close : Icons.success;
      return (
        <ChatSystemLine key={m.id}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-fill-muted px-3 py-1">
            <Icon className="size-4 shrink-0" aria-hidden />
            {orderLineText(m.meta, !myShop, names)}
          </span>
        </ChatSystemLine>
      );
    }
    if (m.card) return m.card.kind === "product" ? <ProductCardView key={m.id} card={m.card} mine={mine} /> : <OrderCardView key={m.id} card={m.card} mine={mine} ordersBase={ordersBase} />;
    const read = mine && !!other && m.readBy.includes(other.id);
    return (
      <div
        key={m.id}
        className={cn("flex max-w-full flex-col", mine ? "items-end" : "items-start", m.pending && "opacity-70")}
        onContextMenu={(e) => {
          if (m.pending) return;
          e.preventDefault();
          setActing(m);
        }}
        onTouchStart={(e) => {
          if (m.pending) return;
          const touch = e.touches[0];
          (e.currentTarget as HTMLElement).dataset.touchStartX = String(touch.clientX);
          (e.currentTarget as HTMLElement).dataset.touchStartY = String(touch.clientY);
        }}
        onTouchMove={(e) => {
          if (m.pending) return;
          const touch = e.touches[0];
          const startX = Number((e.currentTarget as HTMLElement).dataset.touchStartX || 0);
          const startY = Number((e.currentTarget as HTMLElement).dataset.touchStartY || 0);
          const dx = touch.clientX - startX;
          const dy = touch.clientY - startY;
          if (dx > 30 && Math.abs(dx) > Math.abs(dy) * 2) {
            (e.currentTarget as HTMLElement).style.transform = `translateX(${Math.min(dx, 80)}px)`;
            (e.currentTarget as HTMLElement).style.transition = "none";
          }
        }}
        onTouchEnd={(e) => {
          if (m.pending) return;
          const el = e.currentTarget as HTMLElement;
          const startX = Number(el.dataset.touchStartX || 0);
          const touch = e.changedTouches[0];
          const dx = touch.clientX - startX;
          const startY = Number(el.dataset.touchStartY || 0);
          const dy = touch.clientY - startY;
          el.style.transform = "";
          el.style.transition = "";
          if (dx > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
            setReplyTo(m);
            inputRef.current?.focus();
          }
        }}
      >
        <ChatBubble mine={mine} sentAt={m.timestamp} read={read} sent={mine && !read && !m.pending} pending={m.pending} className={cn(m.type === "image" && !m.pending && "!bg-transparent", m.type === "image" && "w-64")}>
          {m.replyTo && (
            <span className={cn("mb-1 block rounded-[var(--radius-sm)] border-l-2 px-2 py-1 text-caption", mine ? "border-on-brand/60 bg-white/10" : "border-brand bg-surface")}>
              <b className="block">{m.replyTo.senderName}</b>
              <span className="line-clamp-2">{getMessageReplyPreview(m.replyTo.content, "text")}</span>
            </span>
          )}
          {bodyOf(m, mine)}
        </ChatBubble>
      </div>
    );
  };

  if (thread === null) {
    return (
      <div className="flex flex-1 flex-col">
        <Header thread={undefined} backHref={backHref} chatId={chatId} onChanged={onChanged} profileBase={profileBase} />
        <div className="p-4">
          <Banner tone="danger" title="We couldn't open this chat" actions={<Button size="sm" onClick={() => { setThread(undefined); void load(); }}>Try again</Button>}>
            It may have been removed, or your connection dropped.
          </Banner>
        </div>
      </div>
    );
  }

  const quickReplies = about?.kind === "product" && !text;
  const showSafety = !about || about.kind === "product";
  const empty = !text.trim();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Header thread={thread} backHref={backHref} chatId={chatId} onChanged={onChanged} profileBase={profileBase} />
      {about?.kind === "order" && <PinnedOrder about={about} ordersBase={ordersBase} />}
      {about?.kind === "product" && <PinnedProduct about={about} shopName={shop?.name} />}

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        {thread === undefined ? (
          <div className="flex flex-col gap-3 p-4">
            <Skeleton className="h-12 w-2/3 rounded-[var(--radius-lg)]" />
            <Skeleton className="h-12 w-1/2 self-end rounded-[var(--radius-lg)]" />
            <Skeleton className="h-16 w-3/5 rounded-[var(--radius-lg)]" />
          </div>
        ) : (
          <div className="pk-chat min-h-full justify-end pb-4">
            {showSafety && (
              <div className="mb-2 flex items-start gap-2 rounded-[var(--radius-md)] bg-fill-muted px-3 py-2 text-caption text-ink-muted">
                <Icons.admin className="mt-px size-4 shrink-0 text-success" aria-hidden />
                {SAFETY}
              </div>
            )}
            {about?.kind === "product" && <ProductCardView card={{ ...about, shopName: shop?.name }} mine />}
            {messages.length === 0 && <p className="m-0 py-6 text-center text-body-sm text-ink-muted">Say hello. Ask about the price, stock or pickup.</p>}
            {groups.map((g) => {
              const blocks: ReactNode[] = [];
              let i = 0;
              while (i < g.entries.length) {
                const msg = g.entries[i].message;
                const isImage = msg.type === "image";
                if (isImage) {
                  // Collect consecutive images from the same sender.
                  const imageGroup: ThreadMessage[] = [msg];
                  let j = i + 1;
                  while (j < g.entries.length) {
                    const nextMsg = g.entries[j].message;
                    const timeGap = Math.abs(new Date(nextMsg.timestamp).getTime() - new Date(imageGroup[imageGroup.length - 1].timestamp).getTime());
                    if (nextMsg.type === "image" && nextMsg.senderId === msg.senderId && timeGap < 60_000) {
                      imageGroup.push(nextMsg);
                      j++;
                    } else break;
                  }
                  if (imageGroup.length > 1) {
                    const mine = msg.senderId === viewer.id;
                    const isPendingAny = imageGroup.some((m) => m.pending);
                    blocks.push(
                      <div key={msg.id} className={cn("flex max-w-full flex-col", mine ? "items-end" : "items-start", isPendingAny && "opacity-70")}>
                        <div className="flex w-64 gap-1 overflow-hidden rounded-[var(--radius-md)]">
                          {imageGroup.slice(0, 2).map((m, at) => (
                            <button
                              key={m.id}
                              type="button"
                              disabled={isPendingAny}
                              aria-label={`View photo ${at + 1} of ${imageGroup.length}`}
                              onClick={() => { setViewingImages(imageGroup.map((g) => g.content)); setViewingIndex(at); }}
                              className="relative min-w-0 flex-1"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element -- chat photos come from any Cloudinary size */}
                              <img src={cdnUrl(m.content, 400)} alt="" className="block h-32 w-full object-cover" loading="lazy" decoding="async" />
                              {at === 1 && imageGroup.length > 2 && (
                                <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-bold text-white">+{imageGroup.length - 2}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  } else {
                    blocks.push(renderMessage(msg));
                  }
                  i = j;
                } else {
                  blocks.push(renderMessage(msg));
                  i++;
                }
              }
              return (
                <div key={g.key} className="flex flex-col gap-1">
                  <ChatDay>{dayLabel(g.entries[0].message.timestamp)}</ChatDay>
                  {blocks}
                </div>
              );
            })}
            {typing && <TypingDots />}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom,0px)]">
        {quickReplies && (
          <div className="flex gap-2 overflow-x-auto px-4 pb-1.5 pt-3 [scrollbar-width:none]">
            <button type="button" className="pk-chip pk-chip-outline shrink-0" onClick={addAboutToCart}>
              {about?.kind === "product" && about.bookable ? "Book" : "Add to cart"}
            </button>
            {QUICK_REPLIES.map((q) => (
              <button key={q} type="button" className="pk-chip pk-chip-outline shrink-0" onClick={() => void sendText(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {(replyTo || editing) && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-[var(--radius-md)] border-l-2 border-brand bg-fill-muted py-1.5 pl-3 pr-1 text-caption">
            <span className="min-w-0 flex-1">
              <b className="block">{editing ? "Edit message" : `Reply to ${replyTo!.senderId === viewer.id ? "yourself" : replyTo!.senderName}`}</b>
              <span className="block truncate text-ink-muted">{editing ? editing.content : getMessageReplyPreview(replyTo!.content, replyTo!.type)}</span>
            </span>
            <IconButton icon={Icons.close} label="Cancel" onClick={() => { setReplyTo(null); if (editing) setText(""); setEditing(null); }} />
          </div>
        )}
        <form
          className="flex items-end gap-2 px-2 py-2 lg:px-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendText(text);
          }}
        >
          <IconButton icon={Icons.add} label="Send photos, videos, an order or your location" onClick={() => setSheet("attach")} disabled={!thread || busy || uploading || mediaUploading} />
          <label className="sr-only" htmlFor={`chat-input-${chatId}`}>
            Message {other?.name}
          </label>
          {recording ? (
            <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-[22px] bg-fill-muted px-3 py-2">
              <span className={cn("size-2 shrink-0 rounded-full", canceling ? "bg-transparent" : "bg-red-500 motion-safe:animate-pulse")} />
              {canceling ? (
                <Trash2 className="size-4 shrink-0 text-red-500" />
              ) : (
                <span className="shrink-0 text-sm tabular-nums text-ink">{Math.floor(recordTime / 60)}:{(recordTime % 60).toString().padStart(2, "0")}</span>
              )}
              <div className="flex flex-1 items-end gap-[2px] h-6">
                {waveBars.map((h, i) => (
                  <span key={i} className={cn("flex-1 rounded-full transition-all duration-100", canceling ? "bg-red-400" : "bg-brand")} style={{ height: `${h * 100}%`, minHeight: "3px" }} />
                ))}
              </div>
              {!locked && (
                <span className="shrink-0 text-[11px] text-ink-muted">{canceling ? "Release to cancel" : "Slide left to cancel · up to lock"}</span>
              )}
            </div>
          ) : (
            <textarea
              id={`chat-input-${chatId}`}
              ref={inputRef}
              rows={1}
              value={text}
              disabled={!thread}
              placeholder={`Message ${other?.name ?? ""}`.trim()}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value) startTyping(viewer.name);
                else stopTyping();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 1024px)").matches) {
                  e.preventDefault();
                  void sendText(text);
                }
              }}
              className="max-h-32 min-h-[44px] min-w-0 flex-1 resize-none rounded-[22px] border-0 bg-fill-muted px-4 py-[11px] text-[15px] leading-[22px] text-ink outline-none placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-brand"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />
          )}
          {recording ? (
            locked ? (
              <>
                <IconButton
                  icon={Icons.delete}
                  label="Cancel voice note"
                  onClick={() => void stopRecording(true)}
                  disabled={busy}
                />
                <IconButton
                  icon={Icons.send}
                  label="Send voice note"
                  variant="primary"
                  onClick={() => void stopRecording(false)}
                  disabled={busy}
                />
              </>
            ) : (
              <button
                type="button"
                disabled={!thread || busy}
                onPointerDown={onMicPointerDown}
                onPointerMove={onMicPointerMove}
                onPointerUp={onMicPointerUp}
                onPointerCancel={onMicPointerCancel}
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand touch-none select-none",
                  canceling && "bg-red-500"
                )}
                aria-label="Hold to record, release to send"
              >
                {canceling ? <Trash2 className="size-5" /> : <Mic className="size-5" />}
              </button>
            )
          ) : empty && !editing ? (
            <button
              type="button"
              disabled={!thread || busy}
              onPointerDown={onMicPointerDown}
              onPointerMove={onMicPointerMove}
              onPointerUp={onMicPointerUp}
              onPointerCancel={onMicPointerCancel}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-fill-muted text-ink touch-none select-none"
              aria-label="Hold to record a voice note"
            >
              <Mic className="size-5" />
            </button>
          ) : (
            <IconButton icon={Icons.send} label={editing ? "Save" : "Send"} variant="primary" type="submit" disabled={!thread} />
          )}
        </form>
      </div>

      <ImageViewerModal isOpen={viewingImages.length > 0} onClose={() => setViewingImages([])} images={viewingImages} initialIndex={viewingIndex} alt="Photo" />

      <input ref={photoRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { pickMedia(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment" multiple hidden onChange={(e) => { pickMedia(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

      <AttachSheet
        open={sheet === "attach"}
        onOpenChange={(o) => setSheet(o ? "attach" : null)}
        hide={[...(shop ? [] : (["product", "order"] as AttachChoice[])), ...(myShop ? [] : (["shop_location"] as AttachChoice[]))]}
        onChoose={(c) => {
          if (c === "photo" || c === "camera") {
            setSheet(null);
            (c === "photo" ? photoRef : cameraRef).current?.click();
          } else setSheet(c);
        }}
      />
      {other && shop && <OrderPicker open={sheet === "order"} onOpenChange={(o) => setSheet(o ? "order" : null)} shopOwnerId={other.id} onPick={(id) => void sendCard({ kind: "order", orderId: id })} />}
      <MediaTray items={media} max={MAX_MEDIA} onRemove={(item) => dropMedia([item])} onCancel={() => dropMedia(media)} onAdd={() => photoRef.current?.click()} onSend={() => void sendMedia()} />
      <Dialog
        open={sheet === "shop_location"}
        onOpenChange={(o) => setSheet(o ? "shop_location" : null)}
        title={myShop?.hasPin ? "Send your shop's location?" : "Place your shop's pin first"}
        description={myShop?.hasPin ? `${other?.name ?? "They"} will see your shop's saved pin on a map.` : "Put your shop on the map once, then you can send it in any chat."}
        actions={
          <>
            <Button onClick={() => setSheet(null)}>Cancel</Button>
            {myShop?.hasPin ? (
              <Button variant="brand" onClick={() => void sendCard({ kind: "location", shop: true })}>
                Send shop location
              </Button>
            ) : (
              <Button variant="brand" href="/shop/settings/location">
                Place the pin
              </Button>
            )}
          </>
        }
      >
        {null}
      </Dialog>
      <Dialog
        open={sheet === "location"}
        onOpenChange={(o) => setSheet(o ? "location" : null)}
        title="Send your current location?"
        description={`${other?.name ?? "They"} will see where you are now on a map.`}
        actions={
          <>
            <Button onClick={() => setSheet(null)}>Cancel</Button>
            <Button variant="brand" onClick={shareLocation}>
              Send my location
            </Button>
          </>
        }
      >
        {null}
      </Dialog>

      {/* Long-press or right-click a message. */}
      <BottomSheet open={!!acting} onOpenChange={(o) => !o && setActing(null)} title="Message">
        {acting && (
          <div className="-mx-2 flex flex-col">
            {actionsFor(acting, viewer.id).map((a) => (
              <button key={a.kind} type="button" onClick={() => runAction(a.kind, acting)} className={cn("pk-row w-full text-left hover:bg-fill-muted", a.kind === "delete" && "text-danger")}>
                <a.icon className="pk-ico" aria-hidden />
                <span className="pk-row-main">
                  <span className="pk-row-title">{a.label}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

