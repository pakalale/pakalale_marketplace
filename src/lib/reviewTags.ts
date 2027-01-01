/**
 * The quick answers on the review sheet, by the keys a review keeps. Shared by
 * the sheet, the API and the shop's order page, so all three use the same words.
 */
export interface ReviewTag {
  key: string;
  label: string;
}

/** 4 and 5 stars: "What went well?" */
const WENT_WELL: ReviewTag[] = [
  { key: "on_time", label: "On time" },
  { key: "friendly", label: "Friendly" },
  { key: "as_described", label: "As described" },
  { key: "good_price", label: "Good price" },
  { key: "easy_to_find", label: "Easy to find" },
];

/** 1 to 3 stars: "What went wrong?" */
const WENT_WRONG: ReviewTag[] = [
  { key: "late", label: "Late" },
  { key: "not_as_described", label: "Not as described" },
  { key: "poor_quality", label: "Poor quality" },
  { key: "price_changed", label: "Price changed" },
  { key: "unfriendly", label: "Unfriendly" },
  { key: "hard_to_find", label: "Hard to find" },
];

export const isLowRating = (rating: number) => rating <= 3;

/** The answers offered with this many stars. The other set never goes with them. */
export const reviewTagsFor = (rating: number) => (isLowRating(rating) ? WENT_WRONG : WENT_WELL);

const LABELS = new Map([...WENT_WELL, ...WENT_WRONG].map((t) => [t.key, t.label]));

/** Words for the keys a review kept, whichever set they came from (older reviews mixed them). */
export const reviewTagLabels = (keys: string[]) => keys.flatMap((key) => LABELS.get(key) ?? []);
