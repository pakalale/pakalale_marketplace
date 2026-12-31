import { calendarDaysBetween, formatDate } from "@/lib/format";

/**
 * The day a buyer said they'd collect, in words. Dates are YYYY-MM-DD in
 * Lusaka; `closes` is when the shop closes that day ("17:30"), if it says.
 */

const daysUntil = (date: string) => calendarDaysBetween(new Date(), `${date}T12:00:00Z`);

/** "Today by 17:30", "Tomorrow", "Sat 2 Jan by 13:00". */
export function pickupDayText(date: string, closes?: string | null): string {
  const days = daysUntil(date);
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : formatDate(`${date}T12:00:00Z`);
  // A closing time only helps while the day is still to come.
  return closes && days >= 0 ? `${day} by ${closes}` : day;
}

/** "Collect today by 17:30", "Collect Sat 2 Jan by 13:00", "Pickup day was Wed 30 Dec". */
export function collectText(date: string, closes?: string | null): string {
  const text = pickupDayText(date, closes);
  const days = daysUntil(date);
  if (days < 0) return `Pickup day was ${text}`;
  return `Collect ${days <= 1 ? text.charAt(0).toLowerCase() + text.slice(1) : text}`;
}
