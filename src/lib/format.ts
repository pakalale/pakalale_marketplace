/**
 * How numbers, money, times and dates are written everywhere in the redesign
 * (design-system README, "Voice and copy"). Dates and times are shown in
 * Lusaka time whatever the server's zone is, so a server render and the phone
 * agree on what "today" means.
 */

export const LUSAKA_TZ = "Africa/Lusaka";

type DateInput = Date | string | number;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

const moneyWhole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const moneyNgwee = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * K + the amount with thousands commas, no space: K517, K12,499. Ngwee only
 * when the amount has them (K12.50), never ".00".
 */
export function formatMoney(amount: number | string | null | undefined): string {
  const n = typeof amount === "string" ? Number(amount) : amount ?? 0;
  if (!Number.isFinite(n)) return "K0";
  const negative = n < 0;
  const abs = Math.abs(n);
  const hasNgwee = Math.round(abs * 100) % 100 !== 0;
  const body = hasNgwee ? moneyNgwee.format(abs) : moneyWhole.format(Math.round(abs));
  return `${negative ? "−" : ""}K${body}`;
}

/** Whole numbers with commas, for counts and stats: 1,180. */
export function formatNumber(n: number): string {
  return moneyWhole.format(n);
}

/** "1 shop", "3 shops". Pass the plural when it isn't just + "s". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

/** 24-hour time: 17:45. */
export function formatTime(value: DateInput): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: LUSAKA_TZ,
  }).format(toDate(value));
}

const PARTS = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: LUSAKA_TZ,
});

function lusakaParts(value: DateInput) {
  const parts = Object.fromEntries(PARTS.formatToParts(toDate(value)).map((p) => [p.type, p.value]));
  return {
    weekday: parts.weekday as string,
    day: parts.day as string,
    month: parts.month as string,
    year: Number(parts.year),
  };
}

/** Whole calendar days from `from` to `to`, counted in Lusaka (0 = same day). */
export function calendarDaysBetween(from: DateInput, to: DateInput): number {
  const key = (v: DateInput) => {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: LUSAKA_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
    const [y, m, d] = f.format(toDate(v)).split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((key(to) - key(from)) / 86_400_000);
}

/** "Thu 12 Dec"; the year is added only when it isn't this year. */
export function formatDate(value: DateInput, now: DateInput = new Date()): string {
  const p = lusakaParts(value);
  const base = `${p.weekday} ${p.day} ${p.month}`;
  return p.year === lusakaParts(now).year ? base : `${base} ${p.year}`;
}

/** "30 January 2027", for dates people plan around. */
export function formatLongDate(value: string | Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lusaka" }).format(new Date(value));
}

/** "Thu 12 Dec, 17:45". */
export function formatDateTime(value: DateInput, now: DateInput = new Date()): string {
  return `${formatDate(value, now)}, ${formatTime(value)}`;
}

/**
 * Feed and list times: "Now", "5m", "2h" within a day, the weekday within a
 * week, then "Thu 12 Dec".
 */
export function formatRelative(value: DateInput, now: DateInput = new Date()): string {
  const then = toDate(value).getTime();
  const diffSec = Math.max(0, Math.floor((toDate(now).getTime() - then) / 1000));
  if (diffSec < 60) return "Now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h`;
  if (calendarDaysBetween(value, now) < 7) return lusakaParts(value).weekday;
  return formatDate(value, now);
}

/**
 * When something was posted, short enough to sit beside the market's name on a
 * small phone: as formatRelative, but "23 Dec" after a week. The year only shows
 * once the date could be mistaken for a recent one ("23 Dec 2026").
 */
export function formatPosted(value: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysBetween(value, now);
  if (days < 7) return formatRelative(value, now);
  const p = lusakaParts(value);
  return days < 300 ? `${p.day} ${p.month}` : `${p.day} ${p.month} ${p.year}`;
}

/**
 * When a deal ends (correction 3): "Ends today", "Ends tomorrow", a weekday
 * within the next 6 days, otherwise a date. A weekday is only used when it
 * can't be mistaken for today.
 */
export function formatEndsAt(end: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysBetween(now, end);
  if (days < 0) return "Ended";
  if (days === 0) return "Ends today";
  if (days === 1) return "Ends tomorrow";
  if (days <= 6) return `Ends ${lusakaParts(end).weekday}`;
  return `Ends ${formatDate(end, now)}`;
}

/** # + the last 6 characters in capitals, the same everywhere: #D18026. */
export function shortOrderId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "");
  return `#${clean.slice(-6).toUpperCase()}`;
}

/** Two initials from the first two words: "BED ROSE" → "BR", "Chanda" → "C". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  // A one-word name ("SUPPERTECH") shows its first two letters, as the design does.
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}
