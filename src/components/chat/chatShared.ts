import { formatMoney } from "@/lib/format";
import { stockWords } from "@/lib/stockCount";
import { getMessageReplyPreview } from "@/lib/chat";

/** What a chat is about, as /api/chat and /api/chat/[chatId] send it. */
export type ChatAbout =
  | { kind: "order"; id: string; code: string; status: string; total: number; items: string; photo: string | null }
  | { kind: "product"; id: string; slug: string | null; name: string; price: number; photo: string | null; stock: number | null; available: boolean; bookable?: boolean };

export interface ChatShop {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  hours: string | null;
  phone: string | null;
}

export type MessageMeta =
  | { kind: "order_event"; event: "placed" | "confirmed" | "ready" | "arrived" | "collected" | "cancelled"; orderId: string; code: string; actor: "buyer" | "shop" | "system" | "admin" }
  | { kind: "product"; productId: string }
  | { kind: "order"; orderId: string }
  | { kind: "location"; lat: number; lng: number; /** The shop's saved pin, not where the phone was. */ shop?: boolean }
  | { kind: "voice"; seconds: number };

export interface ChatListItem {
  id: string;
  otherParticipant: { id: string; name: string; avatar?: string | null; role: string; lastActiveAt?: string } | null;
  lastMessage: { id: string; content: string; senderId: string; type?: string; meta?: MessageMeta | null; timestamp: string; isRead?: boolean; readBy?: string[] } | null;
  lastMessageTime: string;
  unreadCount?: number;
  about: ChatAbout | null;
  shop: ChatShop | null;
}

export type ProductCard = Extract<ChatAbout, { kind: "product" }> & { shopName: string };
export type OrderCard = Extract<ChatAbout, { kind: "order" }>;

export interface ThreadMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  content: string;
  type: "text" | "image" | "file" | "voice" | "system";
  isRead: boolean;
  readBy: string[];
  replyTo?: { messageId: string; content: string; senderName: string };
  meta: MessageMeta | null;
  card: ProductCard | OrderCard | null;
  timestamp: string;
  /** Shown before the server has it. */
  pending?: boolean;
}

export interface Thread {
  chat: {
    id: string;
    about: ChatAbout | null;
    /** Set when the reader is a shop: whether it has a pin to send. */
    myShop: { hasPin: boolean } | null;
    other: { id: string; role: string; name: string; avatar: string | null; phone?: string | null; lastActiveAt: string; shop: ChatShop | null } | null;
  };
  messages: ThreadMessage[];
}

/**
 * An order step, worded for whoever reads it: "You placed order #D18026" for
 * the buyer, "Mwila Fabrics marked it ready" when the shop did it.
 */
export function orderLineText(meta: Extract<MessageMeta, { kind: "order_event" }>, viewerIsBuyer: boolean, names: { shop: string; buyer: string }) {
  const you = (actor: string) => (actor === "buyer" ? viewerIsBuyer : actor === "shop" ? !viewerIsBuyer : false);
  const who = (actor: string) => (you(actor) ? "You" : actor === "buyer" ? names.buyer : actor === "shop" ? names.shop : "Pakalale");
  switch (meta.event) {
    case "placed":
      return `${who("buyer")} placed order ${meta.code}`;
    case "confirmed":
      return `${who("shop")} confirmed order ${meta.code}`;
    case "ready":
      return `${who("shop")} marked it ready`;
    case "arrived":
      return you("buyer") ? "You're at the shop" : `${names.buyer} is at the shop`;
    case "collected":
      return `Order ${meta.code} collected`;
    case "cancelled":
      return meta.actor === "system" ? `Order ${meta.code} cancelled: the shop didn't confirm in time` : `${who(meta.actor)} cancelled order ${meta.code}`;
  }
}

/** The list's second line: the last message, with "You: " on your own. */
export function previewText(last: ChatListItem["lastMessage"], viewerId: string, viewerIsBuyer: boolean, names: { shop: string; buyer: string }) {
  if (!last) return "No messages yet";
  const meta = last.meta;
  if (meta?.kind === "order_event") return orderLineText(meta, viewerIsBuyer, names);
  const mine = last.senderId === viewerId ? "You: " : "";
  if (meta?.kind === "product") return `${mine}Sent a product`;
  if (meta?.kind === "order") return `${mine}Sent an order`;
  if (meta?.kind === "location") return `${mine}Sent a location`;
  return mine + getMessageReplyPreview(last.content, last.type ?? "text");
}

/** The list's third line: what the chat is about. */
export function aboutLine(about: ChatAbout | null) {
  if (!about) return null;
  return about.kind === "order" ? `Order ${about.code}` : about.name;
}

export function productSubtitle(p: { price: number; stock: number | null; available: boolean }, shopName?: string) {
  const stock = !p.available ? "Not available" : p.stock === null ? null : stockWords(p.stock);
  return { price: formatMoney(p.price), meta: [shopName, stock].filter(Boolean).join(" · ") };
}

export function mapsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
