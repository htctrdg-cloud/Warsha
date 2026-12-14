import React from 'react';

interface YemeniShopIconProps {
  className?: string;
}

export const YemeniShopIcon: React.FC<YemeniShopIconProps> = ({
  className = 'w-10 h-10 rounded-xl',
}) => {
  return (
    <img
      src="/pwa-192x192.png"
      alt="شعار ورشة الإصلاح"
      draggable={false}
      className={`${className} object-cover shrink-0`}
    />
  );
};
