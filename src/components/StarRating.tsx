import { useId } from 'react';

interface StarRatingProps {
  /** Current rating from 0 to 5 (snapped to 0.5 steps automatically) */
  rating: number;
  /** Optional potential rating (0..5) rendered as subtle dashed outlines */
  potentialRating?: number;
  /** Obscured mode for unscouted targets (dashed empty stars) */
  obscured?: boolean;
  size?: 'xs' | 'sm' | 'md';
  showValue?: boolean;
  className?: string;
}

const STAR_PATH =
  'M12 2.2l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.09l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z';

export default function StarRating({
  rating,
  potentialRating,
  obscured = false,
  size = 'sm',
  showValue = false,
  className = '',
}: StarRatingProps) {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(5, Math.round(rating * 2) / 2));
  const potClamped =
    potentialRating !== undefined
      ? Math.max(clamped, Math.min(5, Math.round(potentialRating * 2) / 2))
      : clamped;

  const px = size === 'xs' ? 11 : size === 'sm' ? 13 : 16;

  return (
    <span className={`inline-flex items-center gap-0.5 shrink-0 ${className}`}>
      {[1, 2, 3, 4, 5].map((idx) => {
        const fill = obscured ? 0 : Math.max(0, Math.min(1, clamped - (idx - 1)));
        const isPotOnly = !obscured && fill === 0 && idx <= Math.ceil(potClamped);
        const gradId = `${uid}_star_${idx}`;

        return (
          <svg
            key={idx}
            width={px}
            height={px}
            viewBox="0 0 24 24"
            className="shrink-0"
            aria-hidden="true"
          >
            {fill === 0.5 && (
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="50%" stopColor="#fbbf24" />
                  <stop offset="50%" stopColor="#27272a" />
                </linearGradient>
              </defs>
            )}
            <path
              d={STAR_PATH}
              fill={
                obscured
                  ? 'none'
                  : fill >= 1
                    ? '#fbbf24'
                    : fill === 0.5
                      ? `url(#${gradId})`
                      : '#27272a'
              }
              stroke={
                obscured
                  ? '#52525b'
                  : fill > 0
                    ? '#f59e0b'
                    : isPotOnly
                      ? '#a1a1aa'
                      : '#3f3f46'
              }
              strokeWidth={obscured || isPotOnly ? 1.8 : 1.2}
              strokeDasharray={obscured || isPotOnly ? '2.5 2' : undefined}
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
      {showValue && (
        <span
          className={`ml-1 font-mono-tabular font-bold leading-none ${
            size === 'xs' ? 'text-[10px]' : size === 'sm' ? 'text-[11px]' : 'text-xs'
          } ${obscured ? 'text-zinc-500' : 'text-amber-300'}`}
        >
          {obscured ? '?.?' : clamped.toFixed(1)}
        </span>
      )}
    </span>
  );
}
