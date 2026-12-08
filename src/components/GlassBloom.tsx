import { useId } from 'react';

/** Original vector sculpture. Local, resolution-independent, and theme-aware. */
export function GlassBloom({ className = '' }: { className?: string }) {
  const id = useId().replaceAll(':', '');
  return (
    <svg
      className={`glass-bloom ${className}`}
      viewBox="0 0 520 520"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${id}-body`}
          x1="80"
          y1="70"
          x2="422"
          y2="451"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--sculpture-highlight)" />
          <stop offset=".28" stopColor="var(--sculpture-light)" />
          <stop offset=".62" stopColor="var(--sculpture-mid)" />
          <stop offset="1" stopColor="var(--sculpture-dark)" />
        </linearGradient>
        <linearGradient
          id={`${id}-rim`}
          x1="129"
          y1="105"
          x2="366"
          y2="428"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--sculpture-reflection)" stopOpacity=".96" />
          <stop offset=".42" stopColor="var(--sculpture-reflection)" stopOpacity=".06" />
          <stop offset=".8" stopColor="var(--sculpture-reflection)" stopOpacity=".5" />
          <stop offset="1" stopColor="var(--sculpture-reflection)" stopOpacity=".08" />
        </linearGradient>
        <linearGradient
          id={`${id}-inner`}
          x1="185"
          y1="171"
          x2="330"
          y2="347"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--sculpture-dark)" stopOpacity=".7" />
          <stop offset="1" stopColor="var(--sculpture-reflection)" stopOpacity=".8" />
        </linearGradient>
        <filter id={`${id}-shadow`} x="-50%" y="-50%" width="200%" height="220%">
          <feDropShadow
            dx="1"
            dy="19"
            stdDeviation="14"
            floodColor="var(--sculpture-shadow)"
            floodOpacity=".24"
          />
        </filter>
        <filter id={`${id}-blur`}>
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>
      <ellipse
        cx="270"
        cy="454"
        rx="124"
        ry="15"
        fill="var(--sculpture-shadow)"
        opacity=".12"
        filter={`url(#${id}-blur)`}
      />
      <g filter={`url(#${id}-shadow)`} transform="translate(260 248) rotate(-25)">
        {[0, 60, 120].map((angle) => (
          <g key={angle} transform={`rotate(${angle}) translate(-260 -260)`}>
            <ellipse
              cx="260"
              cy="260"
              rx="87"
              ry="159"
              stroke={`url(#${id}-body)`}
              strokeWidth="57"
            />
            <ellipse
              cx="260"
              cy="260"
              rx="110"
              ry="182"
              stroke={`url(#${id}-rim)`}
              strokeWidth="2"
            />
            <ellipse
              cx="260"
              cy="260"
              rx="60"
              ry="132"
              stroke={`url(#${id}-inner)`}
              strokeWidth="3"
              opacity=".6"
            />
            <path
              d="M 177 196 C 190 114 237 76 278 106"
              stroke="var(--sculpture-reflection)"
              strokeWidth="10"
              strokeLinecap="round"
              opacity=".18"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}
