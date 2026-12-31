'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import { LANDSCAPE_META, LANDSCAPE_ORDER, WEATHER_MODELS } from '@/lib/presets';
import type { LandscapeType, LocationSummaryItem } from '@/types/weather';
import {
  Compass,
  Leaf,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GitHubLink } from './GitHubLink';
import { LandscapeIcon } from './LandscapeBadge';
import { HorizonMode, LocationSummaryCard } from './LocationSummaryCard';

type SortKey = 'best' | LandscapeType;

export function DashboardView() {
  const {
    hydrated,
    subscriptions,
    model,
    removeSubscription,
    updateSubscription,
    restoreDefaults,
  } = useSubscriptions();

  const [summaries, setSummaries] = useState<Record<string, LocationSummaryItem>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [horizon, setHorizon] = useState<HorizonMode>('today');
  const [sortBy, setSortBy] = useState<SortKey>('best');
  const [refreshTick, setRefreshTick] = useState(0);

  const subSignature = useMemo(
    () =>
      subscriptions
        .map((s) => `${s.id}:${s.lat}:${s.lon}:${s.customElevation ?? ''}`)
        .join('|'),
    [subscriptions]
  );

  const loadBatch = useCallback(async () => {
    if (!hydrated || subscriptions.length === 0) return;
    setLoading(true);
    try {
      const res = await fetch('/api/forecast/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          locations: subscriptions.map((s) => ({
            id: s.id,
            lat: s.lat,
            lon: s.lon,
            elevation: s.customElevation,
          })),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        summaries: Record<string, LocationSummaryItem>;
        errors: Record<string, string>;
      };
      setSummaries(data.summaries ?? {});
      setErrors(data.errors ?? {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : '批量获取失败';
      const errMap: Record<string, string> = {};
      for (const s of subscriptions) errMap[s.id] = msg;
      setErrors(errMap);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, model, subSignature, refreshTick]);

  useEffect(() => {
    loadBatch();
  }, [loadBatch]);

  const sortedLocations = useMemo(() => {
    return [...subscriptions].sort((a, b) => {
      const sa = summaries[a.id]?.[horizon];
      const sb = summaries[b.id]?.[horizon];
      const va = sa ? (sortBy === 'best' ? sa.bestProb : sa[sortBy]) : -1;
      const vb = sb ? (sortBy === 'best' ? sb.bestProb : sb[sortBy]) : -1;
      return vb - va;
    });
  }, [subscriptions, summaries, horizon, sortBy]);

  const highProbCount = useMemo(
    () =>
      subscriptions.filter((s) => {
        const snap = summaries[s.id]?.[horizon];
        return snap && snap.bestProb >= 65;
      }).length,
    [subscriptions, summaries, horizon]
  );

  const topSpot = useMemo(() => {
    for (const loc of sortedLocations) {
      const snap = summaries[loc.id]?.[horizon];
      if (snap) return { loc, snap };
    }
    return null;
  }, [sortedLocations, summaries, horizon]);

  const activeModelMeta = WEATHER_MODELS.find((m) => m.id === model);

  // Asymmetric 7/5 and 5/7 column span pattern (avoiding rigid 1:1 grid)
  const getColSpan = (idx: number) => {
    const mod = idx % 4;
    if (mod === 0 || mod === 3) return 'lg:col-span-7';
    return 'lg:col-span-5';
  };

  return (
    <div className="mx-auto max-w-[1180px] px-6 py-12 sm:px-10 sm:py-16">
      {/* Asymmetric 7:5 Editorial Hero with faint organic backdrop blobs */}
      <section className="relative grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -top-12 -z-10 h-64 w-72 bg-[#e9e0d4]/55"
          style={{ borderRadius: '40% 60% 70% 30% / 40% 50% 60% 50%' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 top-16 -z-10 h-56 w-64 bg-[#8b9d77]/12"
          style={{ borderRadius: '60% 40% 55% 45% / 45% 55% 45% 55%' }}
        />
        <div className="flex flex-col justify-center lg:col-span-7">
          <div>
            <span className="blob-badge blob-sage">
              <Leaf className="h-3.5 w-3.5" />
              <span>山野天象观察手记</span>
            </span>
          </div>

          <h1 className="font-editorial mt-5 text-[40px] font-normal leading-[1.15] tracking-[-0.01em] text-[#5c4033] sm:text-[56px]">
            顺应云雾与天光，
            <br />
            守候一场好景观
          </h1>

          <p className="mt-5 max-w-xl text-[17px] leading-[1.7] text-[#5c4033]/75">
            借助 Open-Meteo 气压层逆温剖面、双光路云量与 90m 地形落差，
            为您记录朝霞、晚霞、云海与雾凇出现的适宜窗口。
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/map" className="handmade-btn">
              <Plus className="h-4 w-4" />
              <span>地图选点订阅</span>
            </Link>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={loading}
              className="handmade-btn-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新预报</span>
            </button>
          </div>
        </div>

        {/* Right 5-col Organic Summary Patch */}
        <div className="paper-card-steady flex flex-col justify-between p-8 lg:col-span-5">
          <div>
            <div className="text-[13px] font-medium uppercase tracking-[0.14em] text-[#5c4033]/60">
              当前观测摘要
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4">
              <div className="paper-inset p-4">
                <div className="text-[13px] text-[#7a6658]">已订阅地点</div>
                <div className="font-editorial mt-1 text-[40px] font-normal leading-none tabular-nums text-[#5c4033]">
                  {subscriptions.length}
                </div>
              </div>
              <div className="paper-inset p-4">
                <div className="text-[13px] text-[#7a6658]">高概率窗口</div>
                <div className="font-editorial mt-1 text-[40px] font-normal leading-none tabular-nums text-[#5c4033]">
                  {highProbCount}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-[#5c4033]/12 pt-5">
            {topSpot ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] tracking-[0.12em] text-[#5c4033]/58">
                    本期最值得出发
                  </div>
                  <div className="font-editorial mt-1 text-[22px] font-medium text-[#5c4033]">
                    {topSpot.loc.name}
                  </div>
                </div>
                <span className="blob-badge blob-badge-alt blob-terracotta">
                  <LandscapeIcon type={topSpot.snap.bestType} className="h-3.5 w-3.5" />
                  <span>
                    {LANDSCAPE_META[topSpot.snap.bestType].label} {topSpot.snap.bestProb}%
                  </span>
                </span>
              </div>
            ) : (
              <p className="text-[14px] text-[#5c4033]/65">正在汇集各观景点最新气象记录…</p>
            )}
            <div className="mt-4 flex items-center justify-between text-[13px] text-[#5c4033]/60">
              <span>预报模式</span>
              <span className="font-medium text-[#5c4033]">
                {activeModelMeta?.shortLabel ?? model}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Subscriptions Section — Generous 112px rhythm */}
      <section className="mt-20 lg:mt-28">
        <div className="flex flex-wrap items-end justify-between gap-5 border-b border-[#5c4033]/12 pb-6">
          <div>
            <div className="text-[13px] font-medium uppercase tracking-[0.14em] text-[#8b9d77]">
              Observations
            </div>
            <h2 className="font-editorial mt-1 text-[32px] font-normal leading-[1.2] text-[#5c4033] sm:text-[40px]">
              我的观景台列表
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1 rounded-full border border-[#e9e0d4] bg-[#ffffff] p-1">
              {(
                [
                  { id: 'today', label: '今日' },
                  { id: 'tomorrow', label: '明日' },
                  { id: 'peak3d', label: '未来3天峰值' },
                ] as Array<{ id: HorizonMode; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setHorizon(item.id)}
                  className={`organic-pill cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
                    horizon === item.id
                      ? 'bg-[#5c4033] text-[#faf6f1]'
                      : 'text-[#5c4033]/75 hover:bg-[#8b9d77]/20 hover:text-[#5c4033]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortBy('best')}
                className={`organic-pill cursor-pointer rounded-full px-3 py-1 text-[13px] font-medium ${
                  sortBy === 'best'
                    ? 'bg-[#8b9d77]/28 text-[#5c4033]'
                    : 'bg-[#e9e0d4]/70 text-[#5c4033]/70 hover:bg-[#8b9d77]/18'
                }`}
              >
                综合
              </button>
              {LANDSCAPE_ORDER.map((type) => {
                const meta = LANDSCAPE_META[type];
                const active = sortBy === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSortBy(type)}
                    className={`organic-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[13px] font-medium ${
                      active
                        ? `${meta.bgClass} text-[#5c4033]`
                        : 'bg-[#e9e0d4]/70 text-[#5c4033]/70 hover:bg-[#8b9d77]/18'
                    }`}
                  >
                    <LandscapeIcon type={type} className="h-3.5 w-3.5" />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Asymmetric 7:5 & 5:7 Cards Grid */}
        {!hydrated ? (
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {[0, 1].map((k) => (
              <div
                key={k}
                className={`paper-card-steady h-64 animate-pulse ${
                  k === 0 ? 'lg:col-span-7' : 'lg:col-span-5'
                }`}
              />
            ))}
          </div>
        ) : subscriptions.length === 0 ? (
          <div className="paper-card-steady mt-10 flex flex-col items-center justify-center px-8 py-20 text-center">
            <div className="blob-icon flex h-16 w-16 items-center justify-center bg-[#8b9d77]/22 text-[#5c4033]">
              <Compass className="h-7 w-7" />
            </div>
            <h3 className="font-editorial mt-5 text-[28px] font-medium text-[#5c4033]">
              还没有收藏任何观景台
            </h3>
            <p className="mt-2.5 max-w-md text-[15px] leading-[1.7] text-[#5c4033]/72">
              前往互动地图轻点任意山峰、湖泊或小城，即可测算天象概率并收藏到当前浏览器中。
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link href="/map" className="handmade-btn">
                <Compass className="h-4 w-4" />
                <span>打开地图选点</span>
              </Link>
              <button
                type="button"
                onClick={restoreDefaults}
                className="handmade-btn-secondary"
              >
                <RotateCcw className="h-4 w-4" />
                <span>恢复默认推荐地标</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {sortedLocations.map((loc, idx) => {
              const colSpan = getColSpan(idx);
              return (
                <div key={loc.id} className={colSpan}>
                  <LocationSummaryCard
                    location={loc}
                    summary={summaries[loc.id]}
                    loading={loading}
                    error={errors[loc.id]}
                    horizon={horizon}
                    wide={colSpan === 'lg:col-span-7'}
                    onRemove={removeSubscription}
                    onUpdate={updateSubscription}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Footer note with official showcase tri-tone accent bar */}
      <footer className="mt-24 border-t border-[#e9e0d4] pt-8">
        <div className="mx-auto mb-6 flex justify-center">
          <div className="tri-tone-rule" />
        </div>
        <div className="flex flex-col items-center justify-between gap-5 lg:flex-row">
          <div className="space-y-2 text-[13px] leading-relaxed text-[#7a6658]">
            <p>订阅保存在当前浏览器，无需登录。可在右上角导出或导入 JSON 备份。</p>
            <p>气象：Open-Meteo (CC BY 4.0) · 地理编码：Open-Meteo &amp; OSM · 云图协同：Windy</p>
          </div>
          <GitHubLink />
        </div>
      </footer>
    </div>
  );
}
