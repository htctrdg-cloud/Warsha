import React from 'react';

interface YemeniShopIconProps {
  className?: string;
}

export const YemeniShopIcon: React.FC<YemeniShopIconProps> = ({
  className = 'w-10 h-10 rounded-xl',
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      className={`${className} shrink-0`}
      role="img"
      aria-label="شعار ورشة الإصلاح"
    >
      <defs>
        <linearGradient id="warshaBadgeGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0B7449" />
          <stop offset="100%" stopColor="#1A7F4B" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="url(#warshaBadgeGrad)" />
      <circle cx="64" cy="64" r="46" fill="none" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      <path
        d="M36 92L74 54a16 16 0 0 1 20-21l-9 9 6 6 9-9a16 16 0 0 1-21 20L41 97a5 5 0 0 1-5-5z"
        fill="#FFFFFF"
      />
      <path
        d="M44 30l-12 22h14l-6 20 18-26H44l8-16z"
        fill="#FBBF24"
      />
    </svg>
  );
};
