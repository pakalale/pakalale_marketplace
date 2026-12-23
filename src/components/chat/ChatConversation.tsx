"use client";

import { cdnUrl } from "@/lib/cdnImage";
import { Copy, Mic } from "lucide-react";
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
import { useUpload } from "@/hooks/useUpload";
import { groupMessagesByDay } from "@/lib/formatTime";
import { calendarDaysBetween, formatDate, formatMoney } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import { useCartStore } from "@/store/cartStore";
import { usePushStore } from "@/store/pushStore";
import { cn } from "@/lib/utils";
import { AttachSheet, OrderPicker, type AttachChoice } from "./ChatPickers";
import { mapsUrl, orderLineText, productSubtitle, type ChatAbout, type Thread, type ThreadMessage } from "./chatShared";

const SAFETY = "Pay only when you collect. Pakalale and shops never ask you to send money first.";
/** Vercel refuses request bodies over 4.5 MB, and videos can't be shrunk on the phone. */
const MAX_VIDEO = 4 * 1024 * 1024;
const QUICK_REPLIES = ["Where is the shop?", "Is the price final?"];

interface Props {
  chatId: string;
  viewer: { id: string; name: string };
  /** Phones: back to the list. Desktop has the list beside it. */
  backHref: string;
  /** The list should refresh: a message was sent or read. */
  onChanged: () => void;
  /** Base path for order links (defaults to /customer/orders). */
  ordersBase?: string;
  /** Base path for profile links (defaults to /customer/profile). */
  profileBase?: string;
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
  const other = thread?.chat.other;
  const shop = other?.shop ?? null;
  const name = other?.name ?? "";
  const subtitle = shop ? [shop.marketName, shop.hours].filter(Boolean).join(" · ") : null;
  const otherPhone = (other as { phone?: string } | null)?.phone ?? shop?.phone ?? null;
  const phone = otherPhone ? `tel:${otherPhone.replace(/[^\d+]/g, "")}` : null;
  const [viewingAvatar, setViewingAvatar] = useState<string | null>(null);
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
            {subtitle && <span className="truncate text-caption text-ink-muted">{subtitle}</span>}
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
                { label: "Delete conversation", icon: Icons.delete, danger: true, onSelect: () => {
                  fetch("/api/chat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", chatId }) })
                    .then((r) => {
                      if (!r.ok) throw new Error();
                      onChanged();
                      showToast("Conversation deleted.");
                      router.replace(backHref);
                    })
                    .catch(() => showToast("Couldn't delete the conversation. Try again."));
                } },
              ]}
            />
          </div>
        </>
      )}
    </header>
    {viewingAvatar && (
      <ImageViewerModal isOpen onClose={() => setViewingAvatar(null)} images={[viewingAvatar]} alt={name || "Profile picture"} />
    )}
    </>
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
        <span key={i} className="size-1.5 rounded-full bg-ink-muted motion-safe:animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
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

export function ChatConversation({ chatId, viewer, backHref, onChanged, ordersBase = "/customer/orders", profileBase = "/customer/profile" }: Props) {
  const router = useRouter();
  const [thread, setThread] = useState<Thread | undefined | null>(undefined);
  const [pending, setPending] = useState<ThreadMessage[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [editing, setEditing] = useState<ThreadMessage | null>(null);
  const [acting, setActing] = useState<ThreadMessage | null>(null);
  const [viewingImages, setViewingImages] = useState<string[]>([]);
  const [viewingIndex, setViewingIndex] = useState(0);
  const [typing, setTyping] = useState(false);
  const [sheet, setSheet] = useState<"attach" | "product" | "order" | "location" | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviewOpen, setMediaPreviewOpen] = useState(false);
  const [mediaUploading, setMediaUploading] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const pinnedToBottom = useRef(true);
  const { upload, uploading } = useUpload({ folder: "pakalale/chat", type: "image" });
  const { upload: uploadVideo } = useUpload({ folder: "pakalale/chat", type: "video" });

  const load = useCallback(() => {
    return fetch(`/api/chat/${chatId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Thread) => {
        setThread(d);
        setPending((p) => p.filter((m) => !d.messages.some((s) => s.content === m.content && s.senderId === m.senderId && Math.abs(new Date(s.timestamp).getTime() - new Date(m.timestamp).getTime()) < 60_000)));
      })
      .catch(() => setThread((t) => (t ? t : null)));
  }, [chatId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/chat/${chatId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Thread) => active && setThread(d))
      .catch(() => active && setThread(null));
    return () => {
      active = false;
    };
  }, [chatId]);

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
      .then((r) => r.ok && onChanged())
      .catch(() => undefined);
  }, [unreadIds, chatId, onChanged]);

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
  const names = { shop: other?.name ?? "The shop", buyer: viewer.name };

  /* ---------- sending */

  const post = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId, ...body }) });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new Error(d.error || "Couldn't send. Try again.");
    }
    onChanged();
    await load();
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
    const temp: ThreadMessage = { id: at.id, chatId, senderId: viewer.id, senderName: viewer.name, content, type: "text", isRead: false, readBy: [], meta: null, card: null, timestamp: at.iso, pending: true, replyTo: replyTo ? { messageId: replyTo.id, content: replyTo.content, senderName: replyTo.senderName } : undefined };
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

  const sendPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return showToast("Choose a photo.");
    const tempId = `pending-photo-${Date.now()}`;
    const blobUrl = URL.createObjectURL(file);
    setPending((p) => [...p, { id: tempId, chatId, senderId: viewer.id, senderName: viewer.name, content: blobUrl, type: "image", isRead: false, readBy: [], meta: null, card: null, timestamp: new Date().toISOString(), pending: true }]);
    pinnedToBottom.current = true;
          try {
        const result = await upload(file);
        if (!result) throw new Error("Upload failed");
        await post({ content: result.url, type: "image" });
        setPending((p) => p.filter((m) => m.id !== tempId));
      } catch (error) {
        setPending((p) => p.filter((m) => m.id !== tempId));
        showToast(error instanceof Error ? error.message : "Couldn't send the photo. Try again.");
      }
  };

  const sendSelectedMedia = async () => {
    if (mediaFiles.length === 0) return;
    const files = mediaFiles.filter((f) => !f.type.startsWith("video/") || f.size <= MAX_VIDEO);
    if (files.length < mediaFiles.length) showToast("Videos can be up to 4 MB. Longer ones weren't sent.");
    setMediaPreviewOpen(false);
    setMediaFiles([]);
    setMediaUploading(true);
    for (const file of files) {
      const isVideo = file.type.startsWith("video/");
      const tempId = `pending-media-${file.lastModified}-${Math.random().toString(36).slice(2)}`;
      const blobUrl = URL.createObjectURL(file);
      setPending((p) => [...p, { id: tempId, chatId, senderId: viewer.id, senderName: viewer.name, content: blobUrl, type: isVideo ? "file" : "image", isRead: false, readBy: [], meta: null, card: null, timestamp: new Date().toISOString(), pending: true }]);
      pinnedToBottom.current = true;
      try {
        // Photos shrink first: full-size phone photos are over the server's limit.
        const sent = await (isVideo ? uploadVideo(file) : upload(file));
        if (!sent) throw new Error();
        await post({ content: sent.url, type: isVideo ? "file" : "image" });
        setPending((p) => p.filter((m) => m.id !== tempId));
      } catch {
        setPending((p) => p.filter((m) => m.id !== tempId));
        showToast("Couldn't send some media. Try again.");
      }
    }
    setMediaUploading(false);
  };

  const shareLocation = () => {
    setSheet(null);
    if (!navigator.geolocation) return showToast("This phone can't share its location.");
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

  // Voice notes: the yellow button records while the box is empty.
  const toggleVoice = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm" });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        recorderRef.current = null;
        const blob = new Blob(chunks, { type: "audio/webm" });
        if (blob.size < 1500) return; // A tap, not a message.
        const tempId = `pending-voice-${Date.now()}`;
        const blobUrl = URL.createObjectURL(blob);
        setPending((p) => [...p, { id: tempId, chatId, senderId: viewer.id, senderName: viewer.name, content: blobUrl, type: "voice", isRead: false, readBy: [], meta: null, card: null, timestamp: new Date().toISOString(), pending: true }]);
        pinnedToBottom.current = true;
        const form = new FormData();
        form.append("file", new File([blob], `voice-${Date.now()}.webm`, { type: "audio/webm" }));
        form.append("folder", "pakalale/voice");
        form.append("type", "audio");
        setBusy(true);
        try {
          const r = await fetch("/api/upload", { method: "POST", body: form });
          if (!r.ok) throw new Error();
          const { url } = await r.json();
          await post({ content: url, type: "voice" });
          setPending((p) => p.filter((m) => m.id !== tempId));
        } catch {
          setPending((p) => p.filter((m) => m.id !== tempId));
          showToast("Couldn't send the voice note. Try again.");
        } finally {
          setBusy(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      showToast("Allow the microphone to record a voice note.");
    }
  };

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
    useCartStore.getState().addItem({ productId: about.id, name: about.name, image: about.photo ?? undefined, price: about.price, stock: about.stock ?? 99, shopId: shop.id, shopName: shop.name });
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
    if (m.type === "voice") return <VoiceMessage audioSrc={m.content} isOwn={mine} />;
    if (m.type === "file") {
      if (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(m.content) || m.content.includes("/video/")) {
        return <video src={m.content} controls className="max-h-72 w-full rounded-[var(--radius-md)]" />;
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
          {mine ? "My location" : "Their location"} · Open map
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
            {orderLineText(m.meta, true, names)}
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
      >
        <ChatBubble mine={mine} sentAt={m.timestamp} read={read} sent={mine && !read && !m.pending} pending={m.pending} className={cn(m.type === "image" && !m.pending && "!bg-transparent", m.type === "image" && "w-64")}>
          {m.replyTo && (
            <span className={cn("mb-1 block rounded-[var(--radius-sm)] border-l-2 px-2 py-1 text-caption", mine ? "border-on-brand/60 bg-white/10" : "border-brand bg-surface")}>
              <b className="block">{m.replyTo.senderName}</b>
              <span className="line-clamp-2">{m.replyTo.content}</span>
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
                        <div className="flex gap-1 w-64 overflow-hidden rounded-[var(--radius-md)]">
                          <div className="relative flex-1 cursor-pointer" onClick={() => !isPendingAny && (setViewingImages(imageGroup.map(m => m.content)), setViewingIndex(0))}>
                            <img src={cdnUrl(imageGroup[0].content, 400)} alt="Photo" className="block h-32 w-full object-cover" loading="lazy" decoding="async" />
                          </div>
                          <div className="relative flex-1 cursor-pointer" onClick={() => !isPendingAny && (setViewingImages(imageGroup.map(m => m.content)), setViewingIndex(1))}>
                            <img src={cdnUrl(imageGroup[1].content, 400)} alt="Photo" className="block h-32 w-full object-cover" loading="lazy" decoding="async" />
                            {imageGroup.length > 2 && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-2xl font-bold">
                                +{imageGroup.length - 2}
                              </div>
                            )}
                          </div>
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
              Add to cart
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
              <span className="block truncate text-ink-muted">{(editing ?? replyTo)!.content}</span>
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
          <IconButton icon={Icons.add} label="Send a photo, product, order or location" onClick={() => setSheet("attach")} disabled={!thread || busy || uploading} />
          <label className="sr-only" htmlFor={`chat-input-${chatId}`}>
            Message {other?.name}
          </label>
          <textarea
            id={`chat-input-${chatId}`}
            ref={inputRef}
            rows={1}
            value={text}
            disabled={!thread}
            placeholder={recording ? "Recording… tap the button to send" : `Message ${other?.name ?? ""}`.trim()}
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
          {empty && !editing ? (
            <IconButton
              icon={recording ? Icons.send : Mic}
              label={recording ? "Stop and send voice note" : "Record a voice note"}
              variant="primary"
              onClick={() => void toggleVoice()}
              disabled={!thread || busy}
              className={cn(recording && "motion-safe:animate-pulse")}
            />
          ) : (
            <IconButton icon={Icons.send} label={editing ? "Save" : "Send"} variant="primary" type="submit" disabled={!thread} />
          )}
        </form>
      </div>

      {viewingImages.length > 0 && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center" onClick={() => setViewingImages([])}>
          <button className="absolute top-4 right-4 z-10 rounded-full bg-white/10 p-2 hover:bg-white/20 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={e => { e.stopPropagation(); setViewingImages([]); }} aria-label="Close" type="button">
            <Icons.close aria-hidden />
          </button>
          {viewingImages.length > 1 && (
            <>
              <button className="absolute left-2 md:left-4 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/10 p-2 hover:bg-white/20 text-white" onClick={e => { e.stopPropagation(); setViewingIndex(i => (i - 1 + viewingImages.length) % viewingImages.length); }} aria-label="Previous" type="button">
                <Icons.back aria-hidden />
              </button>
              <button className="absolute right-2 md:right-4 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/10 p-2 hover:bg-white/20 text-white" onClick={e => { e.stopPropagation(); setViewingIndex(i => (i + 1) % viewingImages.length); }} aria-label="Next" type="button">
                <Icons.open aria-hidden />
              </button>
            </>
          )}
          <div className="flex items-center justify-center w-full h-full p-4 md:p-8" onClick={e => e.stopPropagation()}>
            <img src={viewingImages[viewingIndex]} alt="" className="max-w-full max-h-full object-contain" decoding="async" />
          </div>
          {viewingImages.length > 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white text-sm bg-white/10 px-3 py-1 rounded-full">
              {viewingIndex + 1} / {viewingImages.length}
            </div>
          )}
        </div>
      )}

      <input ref={photoRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) { setMediaFiles(files); setMediaPreviewOpen(true); } e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) { setMediaFiles(files); setMediaPreviewOpen(true); } e.target.value = ""; }} />

      <AttachSheet
        open={sheet === "attach"}
        onOpenChange={(o) => setSheet(o ? "attach" : null)}
        hide={[...(shop ? [] : (["product", "order"] as AttachChoice[]))]}
        onChoose={(c) => {
          if (c === "photo" || c === "camera") {
            setSheet(null);
            (c === "photo" ? photoRef : cameraRef).current?.click();
          } else if (c === "location") setSheet("location");
          else setSheet(c);
        }}
      />
      {other && shop && <OrderPicker open={sheet === "order"} onOpenChange={(o) => setSheet(o ? "order" : null)} shopOwnerId={other.id} onPick={(id) => void sendCard({ kind: "order", orderId: id })} />}
      <Dialog open={mediaPreviewOpen} onOpenChange={(o) => { if (o) setMediaPreviewOpen(true); else { setMediaPreviewOpen(false); setMediaFiles([]); } }} title="Send media" description="Preview selected media before sending" actions={<><Button onClick={() => { setMediaPreviewOpen(false); setMediaFiles([]); }}>Cancel</Button><Button variant="brand" onClick={sendSelectedMedia} disabled={mediaUploading}>Send {mediaFiles.length}</Button></>}>
        {mediaFiles.length <= 2 ? (
          <div className="flex gap-2">
            {mediaFiles.map((file, i) => (
              <div key={i} className="relative flex-1">
                {file.type.startsWith("video/") ? <video src={URL.createObjectURL(file)} className="h-40 w-full rounded object-cover" /> : <img src={URL.createObjectURL(file)} alt="" className="h-40 w-full rounded object-cover" />}
                <button type="button" onClick={() => setMediaFiles((prev) => prev.filter((_, idx) => idx !== i))} className="absolute right-1 top-1 rounded-full bg-black/60 px-1 text-xs text-white">×</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex gap-2">
            {mediaFiles.slice(0, 2).map((file, i) => (
              <div key={i} className="relative flex-1">
                {file.type.startsWith("video/") ? <video src={URL.createObjectURL(file)} className="h-40 w-full rounded object-cover" /> : <img src={URL.createObjectURL(file)} alt="" className="h-40 w-full rounded object-cover" />}
                {i === 1 && mediaFiles.length > 2 && (
                  <div className="absolute inset-0 flex items-center justify-center rounded bg-black/50 text-white text-2xl font-bold">+{mediaFiles.length - 2}</div>
                )}
                <button type="button" onClick={() => setMediaFiles((prev) => prev.filter((_, idx) => idx !== i))} className="absolute right-1 top-1 rounded-full bg-black/60 px-1 text-xs text-white">×</button>
              </div>
            ))}
          </div>
        )}
      </Dialog>
      <Dialog
        open={sheet === "location"}
        onOpenChange={(o) => setSheet(o ? "location" : null)}
        title="Send your location?"
        description={`${other?.name ?? "They"} will see where you are now on a map.`}
        actions={
          <>
            <Button onClick={() => setSheet(null)}>Cancel</Button>
            <Button variant="brand" onClick={shareLocation}>
              Send location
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

