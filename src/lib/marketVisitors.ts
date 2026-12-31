import { prisma } from "@/lib/prisma";

const VISITOR_DAYS = 30;
const ONLINE_MINUTES = 5;

export interface MarketVisitors {
  uniqueVisitors: number;
  onlineVisitors: number;
  returningVisitors: number;
}

export const NO_VISITORS: MarketVisitors = { uniqueVisitors: 0, onlineVisitors: 0, returningVisitors: 0 };

/**
 * People who opened each market's page in the last 30 days, and in the last 5
 * minutes ("online"), keyed by the market's slug in lower case. Pass a slug to
 * count one market only.
 *
 * The database groups the visits, so a busy market sends one row per person
 * instead of every visit it ever had.
 */
export async function marketVisitors(slug?: string, now = new Date()): Promise<Map<string, MarketVisitors>> {
  const since = new Date(now.getTime() - VISITOR_DAYS * 86_400_000);
  const onlineSince = new Date(now.getTime() - ONLINE_MINUTES * 60_000);
  const people = await prisma.locationActivity.groupBy({
    by: ["locationSlug", "visitorKey"],
    where: { activityType: "LocationVisit", timestamp: { gte: since }, ...(slug ? { locationSlug: slug.toLowerCase() } : {}) },
    _count: { _all: true },
    _max: { timestamp: true },
  });

  const markets = new Map<string, MarketVisitors>();
  for (const person of people) {
    const key = person.locationSlug.toLowerCase();
    const market = markets.get(key) ?? { ...NO_VISITORS };
    market.uniqueVisitors += 1;
    if (person._max.timestamp && person._max.timestamp >= onlineSince) market.onlineVisitors += 1;
    if (person._count._all > 1) market.returningVisitors += 1;
    markets.set(key, market);
  }
  return markets;
}
