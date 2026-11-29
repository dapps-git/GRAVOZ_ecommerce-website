'use client';

import { Star } from 'lucide-react';
import { getProductRating } from '@/lib/ratingUtils';

interface ProductRatingRowProps {
  rating?: number;
  reviewsCount?: number;
  className?: string;
}

export default function ProductRatingRow({
  rating,
  reviewsCount,
  className = 'text-[10px] sm:text-[11px] text-slate-500 font-normal',
}: ProductRatingRowProps) {
  const real = getProductRating({ rating, reviewsCount });
  if (!real.hasReviews) return null;

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <div className="flex items-center gap-0.5" aria-label={`${real.rating.toFixed(1)} out of 5 stars`}>
        {[0, 1, 2, 3, 4].map((idx) => (
          <Star
            key={idx}
            className={`w-3 h-3 ${
              idx < real.roundedStars
                ? 'text-[#F37021] fill-[#F37021]'
                : 'text-slate-200 fill-slate-200'
            }`}
            strokeWidth={1.5}
          />
        ))}
      </div>
      <span className="font-normal text-slate-700">{real.rating.toFixed(1)}</span>
      <span className="text-slate-400 font-light">({real.reviewsCount})</span>
    </div>
  );
}

