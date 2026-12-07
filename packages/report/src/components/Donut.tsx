import type { ReactNode } from 'react';

interface Segment {
  value: number;
  className: string;
}

/** Pass-rate ring. Segments are drawn in order around the circle. */
export function Donut({
  segments,
  size = 132,
  stroke = 12,
  children,
}: {
  segments: Segment[];
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-slate-100 dark:stroke-slate-800"
        />
        {total > 0 &&
          segments.map((segment, i) => {
            if (segment.value === 0) return null;
            const length = (segment.value / total) * circumference;
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(length - 2, 0.5)} ${circumference}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
                className={segment.className}
              />
            );
            offset += length;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
