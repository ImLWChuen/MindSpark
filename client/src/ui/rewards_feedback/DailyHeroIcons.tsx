import React from 'react';

export type DailyHeroBadgeCode =
  'BRUSH_TEETH' | 'TIDY_UP' | 'CALM_BREATHS' | 'DRINK_WATER' | 'PUT_ON_SHOES' | 'KIND_HELLO';

interface IconProps {
  size?: number;
  className?: string;
}

const Badge: React.FC<IconProps & { color: string; children: React.ReactNode }> = ({
  size = 48,
  className,
  color,
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <circle cx="32" cy="32" r="30" fill={color} />
    {children}
  </svg>
);
export const BrushTeethIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#E0F2FE">
    <path
      d="M22 25c0-6 4.5-9 10-9s10 3 10 9c0 5.5-2.2 9.5-3.2 15-.4 2.3-2.4 3.5-4.2 2.4-.9-.5-1.5-1.6-2.6-1.6s-1.7 1.1-2.6 1.6c-1.8 1.1-3.8-.1-4.2-2.4C24.2 34.5 22 30.5 22 25Z"
      fill="white"
      stroke="#38BDF8"
      strokeWidth="2.5"
    />
    <rect x="16" y="42" width="32" height="5.5" rx="2.75" fill="#0284C7" />
  </Badge>
);
export const TidyUpIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#FEF3C7">
    <rect
      x="20"
      y="19"
      width="13"
      height="13"
      rx="3"
      fill="#FCA5A5"
      stroke="#EF4444"
      strokeWidth="2"
    />
    <circle cx="40" cy="24" r="6" fill="#93C5FD" />
    <path
      d="M14 31h36l-3 15a4 4 0 0 1-4 3H21a4 4 0 0 1-4-3Z"
      fill="#FBBF24"
      stroke="#D97706"
      strokeWidth="2.5"
    />
  </Badge>
);
export const CalmBreathsIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#DCFCE7">
    <path
      d="M21 38h22a7 7 0 0 0 1-14A9.5 9.5 0 0 0 26 23a7.5 7.5 0 0 0-5 15Z"
      fill="white"
      stroke="#34D399"
      strokeWidth="2.5"
    />
    <path d="M18 44h18m-12 5h22" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
  </Badge>
);
export const DrinkWaterIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#DBEAFE">
    <path
      d="M20 18h24l-3 27a4 4 0 0 1-4 4H27a4 4 0 0 1-4-4Z"
      fill="white"
      stroke="#3B82F6"
      strokeWidth="2.5"
    />
    <path d="M22 31h20l-2 14H25Z" fill="#60A5FA" />
  </Badge>
);
export const PutOnShoesIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#EDE9FE">
    <path
      d="M15 38c0-6 3-12 7-15l5 6c4 1 8 2 11 4l9 4a4 4 0 0 1 2 4v2H18a3 3 0 0 1-3-3Z"
      fill="#8B5CF6"
      stroke="#6D28D9"
      strokeWidth="2.5"
    />
    <path d="M14 44h36" stroke="white" strokeWidth="4" />
  </Badge>
);
export const KindHelloIcon: React.FC<IconProps> = (p) => (
  <Badge {...p} color="#FCE7F3">
    <path
      d="M23 36V23a3 3 0 0 1 6 0v8-11a3 3 0 0 1 6 0v11-9a3 3 0 0 1 6 0v12-7a3 3 0 0 1 6 1v7c0 7-5 12-12 12-5 0-10-3-11-8l-3-6a3 3 0 0 1 5-3Z"
      fill="#FDE68A"
      stroke="#D97706"
      strokeWidth="2"
    />
  </Badge>
);
