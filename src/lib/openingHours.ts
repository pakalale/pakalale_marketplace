import { LUSAKA_TZ } from "@/lib/format";
import { SHOP_DAYS, type ShopDay } from "@/lib/shopHours";

/**
 * Opening hours as buyers read them: "Open now", "Open until 18:00",
 * "Closes 18:00", "Mon–Fri 08:00–18:00 · Sat 09:00–17:00".
 *
 * Markets keep hours as free text ("6:00 AM - 10:00 PM" or "08:00 - 18:00");
 * shops keep a JSON object per weekday. Hours that were never set, or that
 * don't read as times, give null: the page then says nothing rather than
 * guess (the old storefront filled in default times, which buyers could
 * mistake for the shop's own).
 */

export type HoursTone = "success" | "warning" | "muted";
export interface HoursStatus {
  label: string;
  tone: HoursTone;
}

const DAY_SHORT: Record<ShopDay, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
};

/** Lusaka's time now as minutes since midnight and weekday, whatever the server's zone. */
export function lusakaNow(now = new Date()): { minutes: number; day: ShopDay; date: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LUSAKA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    day: get("weekday").toLowerCase() as ShopDay,
    date: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

/** "6:00 AM", "6pm", "18:00", "18.30", "18h30" → minutes since midnight. */
export function parseClock(value: string): number | null {
  const m = value.trim().match(/^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const half = m[3]?.toLowerCase().replace(/\./g, "");
  if (!m[2] && !half) return null; // A bare "6" isn't a time.
  if (half === "pm" && hour < 12) hour += 12;
  if (half === "am" && hour === 12) hour = 0;
  if (hour > 24 || minute > 59) return null;
  return hour * 60 + minute;
}

/** 360 → "06:00" (24-hour, as the spec writes every time). */
export function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "6:00 AM - 10:00 PM" → { open: 360, close: 1320 }; null when it doesn't read as one range. */
export function parseRange(text: string): { open: number; close: number } | null {
  const parts = text.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  const open = parseClock(parts[0]);
  const close = parseClock(parts[1]);
  return open === null || close === null ? null : { open, close };
}

function statusFor(open: number, close: number, now: number, kind: "market" | "shop"): HoursStatus {
  // A range past midnight (18:00–02:00) is open late, not closed all day.
  const overnight = close <= open;
  const isOpen = overnight ? now >= open || now < close : now >= open && now < close;
  if (!isOpen) {
    if (!overnight && now < open) return { label: `Opens ${clock(open)}`, tone: "muted" };
    return { label: "Closed now", tone: "muted" };
  }
  const left = (close - now + 1440) % 1440;
  if (kind === "shop") return { label: `Open until ${clock(close)}`, tone: left <= 60 ? "warning" : "success" };
  return left <= 120 ? { label: `Closes ${clock(close)}`, tone: "success" } : { label: "Open now", tone: "success" };
}

/** A market's free-text hours: the range in 24-hour time and whether it's open now. */
export function marketHours(text: string, now = new Date()): { range: string | null; status: HoursStatus | null } {
  const range = parseRange(text ?? "");
  if (!range) return { range: null, status: null };
  return { range: `${clock(range.open)}–${clock(range.close)}`, status: statusFor(range.open, range.close, lusakaNow(now).minutes, "market") };
}

export interface DayHours {
  day: ShopDay;
  open: number;
  close: number;
  closed: boolean;
}

/** A shop's hours JSON as seven days, or null when the shop never set any. */
export function readShopWeek(raw: unknown): DayHours[] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!SHOP_DAYS.some((d) => record[d] !== undefined)) return null;
  return SHOP_DAYS.map((day) => {
    const value = record[day];
    if (typeof value === "string") {
      const range = parseRange(value);
      return range ? { day, ...range, closed: false } : { day, open: 0, close: 0, closed: true };
    }
    if (value && typeof value === "object") {
      const v = value as { open?: unknown; close?: unknown; closed?: unknown };
      const open = typeof v.open === "string" ? parseClock(v.open) : null;
      const close = typeof v.close === "string" ? parseClock(v.close) : null;
      if (v.closed || open === null || close === null) return { day, open: 0, close: 0, closed: true };
      return { day, open, close, closed: false };
    }
    // A day left out of a week that was otherwise filled in is a day off.
    return { day, open: 0, close: 0, closed: true };
  });
}

export interface SpecialDay {
  date: string; // YYYY-MM-DD
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

/** "Open until 18:00", "Opens 09:00", "Closed today"; a special day (holiday) wins over the week. */
export function shopStatus(week: DayHours[] | null, specialDays: SpecialDay[] = [], now = new Date()): HoursStatus | null {
  const { minutes, day, date } = lusakaNow(now);
  const special = specialDays.find((s) => s.date === date);
  if (special) {
    if (special.isClosed) return { label: "Closed today", tone: "muted" };
    const open = special.opensAt ? parseClock(special.opensAt) : null;
    const close = special.closesAt ? parseClock(special.closesAt) : null;
    if (open !== null && close !== null) return statusFor(open, close, minutes, "shop");
  }
  const today = week?.find((d) => d.day === day);
  if (!today) return null;
  if (today.closed) return { label: "Closed today", tone: "muted" };
  return statusFor(today.open, today.close, minutes, "shop");
}

/** "Mon–Fri 08:00–18:00 · Sat 09:00–17:00 · Sun closed": runs of days with the same hours. */
export function weekSummary(week: DayHours[] | null): string | null {
  if (!week) return null;
  const key = (d: DayHours) => (d.closed ? "closed" : `${clock(d.open)}–${clock(d.close)}`);
  const runs: { from: ShopDay; to: ShopDay; hours: string }[] = [];
  for (const d of week) {
    const last = runs[runs.length - 1];
    if (last && last.hours === key(d)) last.to = d.day;
    else runs.push({ from: d.day, to: d.day, hours: key(d) });
  }
  if (runs.every((r) => r.hours === "closed")) return null;
  return runs
    .map((r) => `${DAY_SHORT[r.from]}${r.from === r.to ? "" : `–${DAY_SHORT[r.to]}`} ${r.hours}`)
    .join(" · ");
}
