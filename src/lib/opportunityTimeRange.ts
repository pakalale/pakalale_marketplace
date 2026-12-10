export interface OpportunityTimeRange {
  since?: Date;
  until?: Date;
}

/**
 * Parse an optional time range from query params:
 * - `days=7|30|90` (relative to now)
 * - `since=<iso>` / `until=<iso>`
 * - no params → undefined (no filter)
 */
export function parseOpportunityTimeRange(searchParams: URLSearchParams): OpportunityTimeRange | undefined {
  const days = searchParams.get("days");
  if (days === "7" || days === "30" || days === "90") {
    const until = new Date();
    const since = new Date(until.getTime() - Number(days) * 24 * 60 * 60 * 1000);
    return { since, until };
  }
  const since = searchParams.get("since");
  const until = searchParams.get("until");
  if (since || until) {
    return {
      ...(since ? { since: new Date(since) } : {}),
      ...(until ? { until: new Date(until) } : {}),
    };
  }
  return undefined;
}
