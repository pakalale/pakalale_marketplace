/**
 * The design shows five kinds of post; the database keeps eight finer types.
 * This is the one place that maps them (question 3, decided 15 Dec 2026):
 *   product_arrival → New arrival
 *   promotion, price_drop → Promo
 *   customer_request, demand_signal → Looking for
 *   general, shop_announcement, customer_review → Post
 * "Featured" is not a type: any shop post can be featured, and it stays
 * Featured while `featuredUntil` is in the future.
 */
export type FeedKind = "new_arrival" | "promo" | "featured" | "looking_for" | "post";

export function feedKind(postType: string, featuredUntil?: Date | string | null, now = Date.now()): FeedKind {
  if (featuredUntil && new Date(featuredUntil).getTime() > now) return "featured";
  switch (postType.toLowerCase().replace(/_/g, "")) {
    case "productarrival":
      return "new_arrival";
    case "promotion":
    case "pricedrop":
      return "promo";
    case "customerrequest":
    case "demandsignal":
      return "looking_for";
    default:
      return "post";
  }
}
