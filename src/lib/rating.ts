/** The average buyers see: two 5-star reviews are 5.0. */
export function averageRating(totalScore: number, reviewCount: number) {
  if (!Number.isFinite(totalScore) || reviewCount <= 0) return 0;
  return Math.round((totalScore / reviewCount) * 100) / 100;
}

/**
 * For sorting only, never shown. Sorting on a plain average is unfair on a
 * marketplace: one five-star review would put a new product above a shop that
 * has earned fifty of them, and one bad review would sink a shop that has
 * hundreds. This is a Bayesian average — every rating is pooled with a small
 * number of "average" phantom ratings (4.0) so a score only moves towards the
 * real average as real reviews come in.
 */
export const RATING_BASELINE = 4;
export const RATING_CONFIDENCE = 5;

export function ratingScore(totalScore: number, reviewCount: number) {
  if (!Number.isFinite(totalScore) || reviewCount <= 0) return 0;
  const pooled = (totalScore + RATING_BASELINE * RATING_CONFIDENCE) / (reviewCount + RATING_CONFIDENCE);
  return Math.round(pooled * 100) / 100;
}
