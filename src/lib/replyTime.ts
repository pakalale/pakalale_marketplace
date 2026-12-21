import { getCached, setCache } from "@/lib/cache";
import { prisma } from "@/lib/prisma";

/**
 * "Replies in about 1 hour" on a storefront and product page (B41), worked out
 * from how fast the owner really answered buyers in chat over the last 60
 * days. Each time a buyer writes and the owner answers, that wait is one
 * sample; the line shows the middle one (the median), so one slow night
 * doesn't paint the shop as slow. With fewer than 3 answers there's nothing
 * honest to say, so nothing is shown.
 */
const WINDOW_DAYS = 60;
const MIN_SAMPLES = 3;

export function replyLine(minutes: number): string {
  if (minutes <= 20) return "Replies in minutes";
  if (minutes <= 90) return "Replies in about 1 hour";
  if (minutes <= 6 * 60) return `Replies in about ${Math.round(minutes / 60)} hours`;
  if (minutes <= 24 * 60) return "Replies within a day";
  return "Replies in a few days";
}

export async function shopReplyLine(ownerId: string): Promise<string | null> {
  const key = `reply-time:${ownerId}`;
  const cached = getCached<{ line: string | null }>(key);
  if (cached) return cached.line;

  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000);
  const messages = await prisma.message.findMany({
    where: {
      createdAt: { gte: since },
      type: { not: "System" },
      chat: { participants: { some: { userId: ownerId } } },
    },
    orderBy: [{ chatId: "asc" }, { createdAt: "asc" }],
    select: { chatId: true, senderId: true, createdAt: true },
    take: 5000,
  });

  const waits: number[] = [];
  let chat: string | null = null;
  let waitingSince: Date | null = null;
  for (const m of messages) {
    if (m.chatId !== chat) {
      chat = m.chatId;
      waitingSince = null;
    }
    if (m.senderId !== ownerId) {
      // The first unanswered buyer message starts the clock; more before the reply don't restart it.
      waitingSince ??= m.createdAt;
    } else if (waitingSince) {
      waits.push((m.createdAt.getTime() - waitingSince.getTime()) / 60_000);
      waitingSince = null;
    }
  }

  let line: string | null = null;
  if (waits.length >= MIN_SAMPLES) {
    waits.sort((a, b) => a - b);
    const mid = Math.floor(waits.length / 2);
    const median = waits.length % 2 ? waits[mid] : (waits[mid - 1] + waits[mid]) / 2;
    line = replyLine(median);
  }
  setCache(key, { line }, 60 * 60_000);
  return line;
}
