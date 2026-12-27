import { useId } from 'react';

interface GroupwareLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const ICON_SIZES = {
  sm: 24,
  md: 30,
  lg: 44,
};

const TEXT_SIZES = {
  sm: 'text-[15px]',
  md: 'text-lg',
  lg: 'text-2xl',
};

export function GroupwareLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: GroupwareLogoProps) {
  const px = ICON_SIZES[size];
  const uid = useId().replace(/:/g, '');
  const gradId = `gw-grad-${uid}`;
  const coreId = `gw-core-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#71d167" />
            <stop offset="100%" stopColor="#57c564" />
          </linearGradient>
          <linearGradient id={coreId} x1="14" y1="14" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#a5e69e" />
            <stop offset="100%" stopColor="#71d167" />
          </linearGradient>
        </defs>

        {/* Outer hexagonal governance frame */}
        <path
          d="M20 2.5L35.155 11.25V28.75L20 37.5L4.845 28.75V11.25L20 2.5Z"
          stroke={`url(#${gradId})`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* Three collaborating node spokes converging to consensus core */}
        <path
          d="M20 8.5V15.5M10.1 25.7L16.2 22.2M29.9 25.7L23.8 22.2"
          stroke={`url(#${gradId})`}
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Team member outer nodes */}
        <circle cx="20" cy="8.2" r="2.6" fill="#6ec9d4" />
        <circle cx="9.8" cy="26" r="2.6" fill="#71d167" />
        <circle cx="30.2" cy="26" r="2.6" fill="#f5b366" />

        {/* Central verified commit diamond */}
        <path
          d="M20 14.5L25.5 20L20 25.5L14.5 20L20 14.5Z"
          fill={`url(#${coreId})`}
        />
        <path
          d="M17.8 20.1L19.4 21.7L22.6 18.4"
          stroke="#0a0a0b"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-display font-extrabold tracking-[-0.03em] leading-none whitespace-nowrap ${TEXT_SIZES[size]}`}
        >
          GROUPWARE
        </span>
      )}
    </span>
  );
}
