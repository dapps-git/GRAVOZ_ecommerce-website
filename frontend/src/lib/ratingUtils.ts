/**
 * Computes real dynamic rating and review count from database values.
 * Returns empty state (hasReviews: false) when a product has no approved reviews.
 */
export function getProductRating(product: {
  rating?: number;
  reviewsCount?: number;
}): { rating: number; reviewsCount: number; hasReviews: boolean; roundedStars: number } {
  const count = Number(product?.reviewsCount || 0);
  const rawRating = Number(product?.rating || 0);
  const hasReviews = count > 0 && rawRating > 0;
  const rating = hasReviews ? Math.round(rawRating * 10) / 10 : 0;
  const roundedStars = hasReviews ? Math.min(5, Math.max(1, Math.round(rating))) : 0;

  return {
    rating,
    reviewsCount: hasReviews ? count : 0,
    hasReviews,
    roundedStars,
  };
}
