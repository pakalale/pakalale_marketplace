import type { NotificationPreferenceKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Which kinds of push a person can switch off in Settings → Notifications.
 * Only kinds Pakalale actually sends today; the others in the enum (pickup
 * reminders, followed shops' posts, news) wait until something sends them.
 * Switching one off stops the push only: it still shows in Notifications.
 */
export const PUSH_KINDS = ["OrderUpdates", "Messages", "PriceDrops", "BackInStock"] as const satisfies readonly NotificationPreferenceKind[];
export type PushKind = (typeof PUSH_KINDS)[number];

export function isPushKind(value: unknown): value is PushKind {
  return typeof value === "string" && (PUSH_KINDS as readonly string[]).includes(value);
}

/** Everyone who hasn't turned this kind off (no row means on). */
export async function wantsPush(userIds: string[], kind: PushKind): Promise<string[]> {
  if (userIds.length === 0) return userIds;
  try {
    const off = await prisma.notificationPreference.findMany({
      where: { userId: { in: userIds }, kind, push: false },
      select: { userId: true },
    });
    if (off.length === 0) return userIds;
    const muted = new Set(off.map((r) => r.userId));
    return userIds.filter((id) => !muted.has(id));
  } catch (error) {
    // A failed check shouldn't swallow an order update: send as before.
    console.error("Notification preference check failed:", error);
    return userIds;
  }
}

export async function pushPreferences(userId: string): Promise<Record<PushKind, boolean>> {
  const rows = await prisma.notificationPreference.findMany({ where: { userId, kind: { in: [...PUSH_KINDS] } }, select: { kind: true, push: true } });
  const result = Object.fromEntries(PUSH_KINDS.map((k) => [k, true])) as Record<PushKind, boolean>;
  for (const r of rows) result[r.kind as PushKind] = r.push;
  return result;
}

export async function setPushPreference(userId: string, kind: PushKind, push: boolean) {
  await prisma.notificationPreference.upsert({
    where: { userId_kind: { userId, kind } },
    create: { userId, kind, push },
    update: { push },
  });
}
