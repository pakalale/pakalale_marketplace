import { calendarDaysBetween, formatDate, formatTime } from "@/lib/format";

/**
 * A shop has an hour to confirm a new order before it cancels itself
 * (correction 1). An order placed while the shop is closed gets its hour from
 * when the shop next opens, so nothing cancels overnight. `confirmBy` on the
 * order already carries that; these read it for the screens.
 */
export const CONFIRM_WITHIN_MS = 60 * 60 * 1000;

/** When the shop opens and its hour starts, or null when the hour is already running. */
export function hourStartsLater(confirmBy: string | Date | null | undefined, now = new Date()): Date | null {
  if (!confirmBy) return null;
  const start = new Date(new Date(confirmBy).getTime() - CONFIRM_WITHIN_MS);
  // A minute's grace: the phone's clock can be a little behind the server's.
  return start.getTime() - now.getTime() > 60_000 ? start : null;
}

/** "09:00", "09:00 tomorrow", "09:00 on Mon 4 Jan". */
export function timeAndDay(value: string | Date, now = new Date()): string {
  const days = calendarDaysBetween(now, value);
  const time = formatTime(value);
  return days <= 0 ? time : days === 1 ? `${time} tomorrow` : `${time} on ${formatDate(value, now)}`;
}
