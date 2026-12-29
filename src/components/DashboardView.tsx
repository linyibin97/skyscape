'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import { LANDSCAPE_META, LANDSCAPE_ORDER, WEATHER_MODELS } from '@/lib/presets';
import type { LandscapeType, LocationSummaryItem } from '@/types/weather';
import {
  Compass,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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

  const activeModelMeta = WEATHER_MODELS.find((m) => m.id === model);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero header */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 text-[11px] font-medium text-cyan-200">
              <Sparkles className="h-3 w-3" />
              <span>双光路火烧云 + 气压层逆温云海 + 过冷雾凇引擎</span>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
              多地点天象景观观测看板
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-400 sm:text-sm">
              当前订阅 <span className="font-semibold text-slate-200 tabular-nums">{subscriptions.length}</span> 个观测点，
              {highProbCount > 0 ? (
                <>
                  发现 <span className="font-semibold text-emerald-300 tabular-nums">{highProbCount}</span> 个地点出现 ≥65% 高概率景观窗口。
                </>
              ) : (
                '暂未出现 ≥65% 的极高概率窗口，可切换查看「未来3天峰值」或在地图探索新点位。'
              )}{' '}
              数据引擎：{activeModelMeta?.shortLabel ?? model}。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新预报</span>
            </button>
            <Link
              href="/map"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.28)] transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              <span>地图选点订阅</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Filter & sort bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/65 p-1">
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
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                horizon === item.id
                  ? 'bg-slate-800 text-cyan-200 ring-1 ring-cyan-400/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] text-slate-500">按概率排序</span>
          <button
            type="button"
            onClick={() => setSortBy('best')}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              sortBy === 'best'
                ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            综合最高
          </button>
          {LANDSCAPE_ORDER.map((type) => {
            const meta = LANDSCAPE_META[type];
            const active = sortBy === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setSortBy(type)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  active
                    ? `${meta.borderClass} ${meta.bgClass} ${meta.textClass}`
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                <LandscapeIcon type={type} className="h-3 w-3" />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards grid */}
      {!hydrated ? (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-64 animate-pulse rounded-2xl bg-slate-900/60 border border-slate-800/70" />
          ))}
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="glass-card mt-8 flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/12 text-cyan-300 ring-1 ring-cyan-400/25">
            <Compass className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-100">还没有订阅任何观景点</h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400 sm:text-sm">
            前往互动地图点击任意山峰、湖泊或城市即可探测景观概率并一键订阅，数据自动保存在浏览器本地。
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/map"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Compass className="h-4 w-4" />
              <span>打开地图选点</span>
            </Link>
            <button
              type="button"
              onClick={restoreDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>恢复默认推荐地标</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedLocations.map((loc) => (
            <LocationSummaryCard
              key={loc.id}
              location={loc}
              summary={summaries[loc.id]}
              loading={loading}
              error={errors[loc.id]}
              horizon={horizon}
              onRemove={removeSubscription}
              onUpdate={updateSubscription}
            />
          ))}
        </div>
      )}

      {/* Footer note */}
      <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-5 text-[11px] text-slate-500">
        <span>
          订阅数据存储于当前浏览器 LocalStorage，无需登录；可在右上角随时导出 / 导入 JSON 备份。
        </span>
        <span>
          气象数据：Open-Meteo (CC BY 4.0) · 地理编码：Open-Meteo & OpenStreetMap · 云图协同：Windy
        </span>
      </footer>
    </div>
  );
}
