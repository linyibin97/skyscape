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
  if (probability >= 80) return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35';
  if (probability >= 65) return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35';
  if (probability >= 45) return 'bg-amber-500/15 text-amber-200 border-amber-400/30';
  if (probability >= 25) return 'bg-slate-500/20 text-slate-300 border-slate-400/25';
  return 'bg-slate-800/70 text-slate-400 border-slate-700/70';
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
      className={`rounded-xl border transition-all ${
        isHigh
          ? `${meta.bgClass} ${meta.borderClass} ${meta.glowShadow}`
          : 'bg-slate-900/50 border-slate-800/80'
      } ${compact ? 'px-2.5 py-2' : 'px-3 py-2.5'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={meta.textClass}>
            <LandscapeIcon type={type} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </span>
          <span className={`font-medium text-slate-200 truncate ${compact ? 'text-xs' : 'text-sm'}`}>
            {meta.label}
          </span>
        </div>
        <span
          className={`tabular-nums font-semibold tracking-tight ${
            compact ? 'text-sm' : 'text-base'
          } ${isHigh ? meta.textClass : 'text-slate-200'}`}
        >
          {clamped}%
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${meta.barClass} transition-all duration-500`}
          style={{ width: `${Math.max(3, clamped)}%` }}
        />
      </div>
      {subtitle && (
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span className="truncate">{subtitle}</span>
          <span className={`shrink-0 rounded border px-1 py-0 text-[10px] ${levelBadgeClass(clamped)}`}>
            {scoreToLevel(clamped)}
          </span>
        </div>
      )}
    </div>
  );
}
