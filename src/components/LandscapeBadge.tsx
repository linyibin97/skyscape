'use client';

import { LANDSCAPE_META, scoreToLevel } from '@/lib/presets';
import type { LandscapeType } from '@/types/weather';
import { CloudFog, Snowflake, Sunrise, Sunset } from 'lucide-react';
import React from 'react';

export function LandscapeIcon({
  type,
  className = 'h-4 w-4',
}: {
  type: LandscapeType;
  className?: string;
}) {
  switch (type) {
    case 'sunrise':
      return <Sunrise className={className} />;
    case 'sunset':
      return <Sunset className={className} />;
    case 'seaOfClouds':
      return <CloudFog className={className} />;
    case 'rime':
      return <Snowflake className={className} />;
  }
}

export function levelBadgeClass(probability: number): string {
  if (probability >= 80) {
    return 'blob-sage';
  }
  if (probability >= 65) {
    return 'blob-terracotta';
  }
  if (probability >= 45) {
    return 'blob-lake';
  }
  return 'blob-linen';
}

export function LandscapeMeter({
  type,
  probability,
  subtitle,
  compact = false,
}: {
  type: LandscapeType;
  probability: number;
  subtitle?: string;
  compact?: boolean;
}) {
  const meta = LANDSCAPE_META[type];
  const clamped = Math.max(0, Math.min(100, Math.round(probability)));
  const isHigh = clamped >= 65;

  return (
    <div
      className={`rounded-[22px] border border-[#e9e0d4] transition-colors duration-500 ease-in-out ${
        isHigh ? `${meta.bgClass} border-transparent` : 'bg-[#faf6f1]'
      } ${compact ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1">
          <span className={`shrink-0 ${meta.textClass}`}>
            <LandscapeIcon type={type} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </span>
          <span
            className={`whitespace-nowrap font-medium text-[#5c4033] ${
              compact ? 'text-[13px]' : 'text-[15px]'
            }`}
          >
            {meta.label}
          </span>
        </div>
        <span
          className={`font-editorial shrink-0 tabular-nums leading-none text-[#5c4033] ${
            compact ? 'text-[17px] font-medium' : 'text-[24px] font-medium'
          }`}
        >
          {clamped}%
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#e9e0d4]">
        <div
          className={`organic-bar h-full rounded-full bg-gradient-to-r ${meta.barClass}`}
          style={{ width: `${Math.max(4, clamped)}%` }}
        />
      </div>
      {subtitle && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-[#5c4033]/72">
          <span className="truncate">{subtitle}</span>
          <span
            className={`blob-badge shrink-0 px-2.5 py-0.5 text-[11px] font-medium ${levelBadgeClass(
              clamped
            )}`}
          >
            {scoreToLevel(clamped)}
          </span>
        </div>
      )}
    </div>
  );
}
