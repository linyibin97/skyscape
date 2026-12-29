'use client';

import {
  LANDSCAPE_META,
  LANDSCAPE_ORDER,
  describeWeatherCode,
  formatLocationDetailUrl,
} from '@/lib/presets';
import type {
  LandscapeType,
  LocationSummaryItem,
  SubscribedLocation,
} from '@/types/weather';
import {
  ArrowUpRight,
  Bell,
  Check,
  MapPin,
  Mountain,
  Pencil,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import Link from 'next/link';
import React, { useState } from 'react';
import { LandscapeIcon, LandscapeMeter } from './LandscapeBadge';

export type HorizonMode = 'today' | 'tomorrow' | 'peak3d';

export function LocationSummaryCard({
  location,
  summary,
  loading,
  error,
  horizon,
  onRemove,
  onUpdate,
}: {
  location: SubscribedLocation;
  summary?: LocationSummaryItem;
  loading: boolean;
  error?: string;
  horizon: HorizonMode;
  onRemove: (id: string) => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<SubscribedLocation, 'name' | 'customElevation'>>
  ) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(location.name);
  const [draftElev, setDraftElev] = useState(
    location.customElevation !== undefined ? String(location.customElevation) : ''
  );

  const snapshot = summary ? summary[horizon] : null;
  const bestMeta = snapshot ? LANDSCAPE_META[snapshot.bestType] : null;
  const isHotAlert = snapshot !== null && snapshot.bestProb >= 65;

  const effectiveElev = location.customElevation ?? summary?.elevationM ?? location.elevation;
  const detailUrl = formatLocationDetailUrl({
    lat: location.lat,
    lon: location.lon,
    name: location.name,
    elevation: location.customElevation,
    id: location.id,
  });

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedElev = draftElev.trim() === '' ? undefined : Number(draftElev);
    onUpdate(location.id, {
      name: draftName.trim() || location.name,
      customElevation:
        parsedElev !== undefined && Number.isFinite(parsedElev)
          ? Math.round(parsedElev)
          : undefined,
    });
    setEditing(false);
  };

  return (
    <article
      className={`glass-card group relative flex flex-col justify-between rounded-2xl p-4 transition-all duration-300 hover:border-slate-600/70 sm:p-5 ${
        isHotAlert && bestMeta ? bestMeta.glowShadow : ''
      }`}
    >
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          {editing ? (
            <form onSubmit={handleSaveEdit} className="w-full space-y-2">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="地点名称"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-400"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={draftElev}
                  onChange={(e) => setDraftElev(e.target.value)}
                  placeholder="校准海拔(m，可选)"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="min-w-0">
                <Link
                  href={detailUrl}
                  className="flex items-center gap-1.5 text-base font-semibold text-slate-50 transition hover:text-cyan-200"
                >
                  <span className="truncate">{location.name}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-cyan-300" />
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400">
                  {location.region && <span className="truncate">{location.region}</span>}
                  {effectiveElev !== undefined && (
                    <span className="inline-flex items-center gap-1 tabular-nums text-slate-300/80">
                      <Mountain className="h-3 w-3 text-slate-500" />
                      {Math.round(effectiveElev)}m
                    </span>
                  )}
                  <span className="tabular-nums text-slate-500">
                    {location.lat.toFixed(2)}°, {location.lon.toFixed(2)}°
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1 opacity-75 transition group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(location.name);
                    setDraftElev(
                      location.customElevation !== undefined ? String(location.customElevation) : ''
                    );
                    setEditing(true);
                  }}
                  title="编辑名称与观景台海拔"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <Link
                  href={`/map?lat=${location.lat}&lon=${location.lon}`}
                  title="在地图上定位"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-200"
                >
                  <MapPin className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => onRemove(location.id)}
                  title="取消订阅"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Highlight Banner */}
        {isHotAlert && snapshot && bestMeta && (
          <div
            className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs ${bestMeta.bgClass} ${bestMeta.borderClass}`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Bell className={`h-3.5 w-3.5 shrink-0 ${bestMeta.textClass}`} />
              <span className={`font-medium truncate ${bestMeta.textClass}`}>
                推荐守候：{bestMeta.label} {snapshot.bestProb}%
              </span>
            </div>
            <span className="shrink-0 tabular-nums text-[11px] text-slate-200/90">
              {horizon === 'peak3d' && snapshot.bestDate
                ? `${snapshot.bestDate.slice(5)} `
                : ''}
              {snapshot.bestWindowLabel}
            </span>
          </div>
        )}

        {/* Current weather strip */}
        {loading && !summary ? (
          <div className="mt-4 space-y-2.5">
            <div className="h-6 w-2/3 animate-pulse rounded-lg bg-slate-800/80" />
            <div className="grid grid-cols-2 gap-2.5">
              {LANDSCAPE_ORDER.map((t) => (
                <div key={t} className="h-14 animate-pulse rounded-xl bg-slate-800/60" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-950/30 p-3 text-xs text-rose-200">
            加载失败：{error}
          </div>
        ) : summary && snapshot ? (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/55 px-3 py-2 text-xs text-slate-300">
              <div className="flex items-center gap-2.5">
                <span className="text-base font-semibold tabular-nums text-slate-50">
                  {summary.current.temperature.toFixed(1)}°C
                </span>
                <span className="text-slate-400">
                  {describeWeatherCode(summary.current.weatherCode)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                <span>湿 {summary.current.relativeHumidity}%</span>
                <span className="inline-flex items-center gap-1">
                  <Wind className="h-3 w-3" />
                  {summary.current.windSpeed.toFixed(0)}km/h
                </span>
                <span>落差 {summary.prominenceM}m</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {LANDSCAPE_ORDER.map((type: LandscapeType) => (
                <LandscapeMeter
                  key={type}
                  type={type}
                  probability={snapshot[type]}
                  compact
                />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {/* Footer CTA */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-800/70 pt-3">
        <span className="text-[11px] text-slate-500 tabular-nums">
          {summary
            ? `更新于 ${new Date(summary.fetchedAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : '正在等待气象数据'}
        </span>
        <Link
          href={detailUrl}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20 hover:text-cyan-100"
        >
          {snapshot && (
            <LandscapeIcon type={snapshot.bestType} className="h-3 w-3" />
          )}
          <span>7日详情与 Windy</span>
        </Link>
      </div>
    </article>
  );
}
