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
  wide = false,
  onRemove,
  onUpdate,
}: {
  location: SubscribedLocation;
  summary?: LocationSummaryItem;
  loading: boolean;
  error?: string;
  horizon: HorizonMode;
  wide?: boolean;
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
    <article className="paper-card flex h-full flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          {editing ? (
            <form onSubmit={handleSaveEdit} className="w-full space-y-3">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="地点名称"
                className="rounded-input-compact w-full"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={draftElev}
                  onChange={(e) => setDraftElev(e.target.value)}
                  placeholder="校准海拔(m，可选)"
                  className="rounded-input-compact flex-1 tabular-nums"
                />
                <button
                  type="submit"
                  aria-label="保存修改"
                  className="handmade-btn h-9 w-9 p-0"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  aria-label="取消编辑"
                  className="handmade-btn-secondary h-9 w-9 p-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="min-w-0">
                <Link
                  href={detailUrl}
                  className="font-editorial group inline-flex items-center gap-1.5 text-[24px] font-medium leading-[1.3] text-[#5c4033] transition-colors duration-300 ease-out hover:text-[#8c5a32]"
                >
                  <span className="truncate">{location.name}</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[#5c4033]/50 transition-colors duration-300 group-hover:text-[#5c4033]" />
                </Link>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#5c4033]/68">
                  {location.region && <span className="truncate">{location.region}</span>}
                  {effectiveElev !== undefined && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Mountain className="h-3.5 w-3.5 text-[#8b9d77]" />
                      {Math.round(effectiveElev)}m
                    </span>
                  )}
                  <span className="tabular-nums text-[#5c4033]/55">
                    {location.lat.toFixed(2)}°, {location.lon.toFixed(2)}°
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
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
                  aria-label="编辑名称与观景台海拔"
                  className="organic-pill cursor-pointer rounded-full p-2 text-[#5c4033]/55 hover:bg-[#5c4033]/10 hover:text-[#5c4033]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <Link
                  href={`/map?lat=${location.lat}&lon=${location.lon}`}
                  title="在地图上定位"
                  aria-label="在地图上定位"
                  className="organic-pill rounded-full p-2 text-[#5c4033]/55 hover:bg-[#5c4033]/10 hover:text-[#5c4033]"
                >
                  <MapPin className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => onRemove(location.id)}
                  title="取消订阅"
                  aria-label="取消订阅"
                  className="organic-pill cursor-pointer rounded-full p-2 text-[#5c4033]/55 hover:bg-[#d4a373]/28 hover:text-[#5c4033]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Highlight Blob Badge */}
        {isHotAlert && snapshot && bestMeta && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`blob-badge ${
                snapshot.bestProb >= 80 ? 'blob-sage' : 'blob-terracotta'
              }`}
            >
              <LandscapeIcon type={snapshot.bestType} className="h-3.5 w-3.5" />
              <span>
                推荐守候 · {bestMeta.label} {snapshot.bestProb}%
              </span>
            </span>
            <span className="tabular-nums text-[13px] text-[#5c4033]/68">
              {horizon === 'peak3d' && snapshot.bestDate
                ? `${snapshot.bestDate.slice(5)} `
                : ''}
              {snapshot.bestWindowLabel}
            </span>
          </div>
        )}

        {/* Weather & Probabilities */}
        {loading && !summary ? (
          <div className="mt-5 space-y-3">
            <div className="h-12 w-2/3 animate-pulse rounded-[20px] bg-[#faf6f1]/65" />
            <div className="grid grid-cols-2 gap-3">
              {LANDSCAPE_ORDER.map((t) => (
                <div key={t} className="h-16 animate-pulse rounded-[22px] bg-[#faf6f1]/55" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="mt-5 rounded-[22px] bg-[#d4a373]/20 px-4 py-3 text-[14px] text-[#5c4033]">
            加载失败：{error}
          </div>
        ) : summary && snapshot ? (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-[#faf6f1]/75 px-4 py-3">
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-[28px] font-normal leading-none tabular-nums text-[#5c4033]">
                  {summary.current.temperature.toFixed(1)}°C
                </span>
                <span className="text-[14px] text-[#5c4033]/72">
                  {describeWeatherCode(summary.current.weatherCode)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[13px] tabular-nums text-[#5c4033]/68">
                <span>湿 {summary.current.relativeHumidity}%</span>
                <span className="inline-flex items-center gap-1">
                  <Wind className="h-3.5 w-3.5 text-[#8b9d77]" />
                  {summary.current.windSpeed.toFixed(0)} km/h
                </span>
                <span>落差 {summary.prominenceM}m</span>
              </div>
            </div>

            <div className={`mt-3.5 grid gap-2.5 ${wide ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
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
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#5c4033]/12 pt-4">
        <span className="text-[13px] tabular-nums text-[#5c4033]/58">
          {summary
            ? `观测于 ${new Date(summary.fetchedAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : '正在等待气象数据'}
        </span>
        <Link href={detailUrl} className="handmade-btn-secondary handmade-btn-sm">
          {snapshot && <LandscapeIcon type={snapshot.bestType} className="h-3.5 w-3.5" />}
          <span>7日详情与 Windy</span>
        </Link>
      </div>
    </article>
  );
}
