'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import {
  LANDSCAPE_META,
  LANDSCAPE_ORDER,
  describeWeatherCode,
  formatCompassDirection,
  scoreToLevel,
} from '@/lib/presets';
import type {
  LandscapeType,
  LocationForecastResponse,
  PredictionFactor,
} from '@/types/weather';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Compass,
  Info,
  Loader2,
  MapPin,
  Mountain,
  RefreshCw,
  Trash2,
  Wind,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { ForecastCharts } from './ForecastCharts';
import { LandscapeIcon, levelBadgeClass } from './LandscapeBadge';
import { WindyPanel } from './WindyPanel';

function FactorStatusBadge({ status }: { status: PredictionFactor['status'] }) {
  if (status === 'good') {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
  }
  if (status === 'warn') {
    return <Info className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
  }
  return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />;
}

export function LocationDetailView() {
  const sp = useSearchParams();
  const { model, addSubscription, removeSubscription, findByCoord, updateSubscription } =
    useSubscriptions();

  const lat = Number(sp.get('lat') ?? 30.1328);
  const lon = Number(sp.get('lon') ?? 118.1695);
  const queryName = sp.get('name') ?? '';
  const queryElevRaw = sp.get('elevation');
  const queryElev =
    queryElevRaw !== null && queryElevRaw !== '' && Number.isFinite(Number(queryElevRaw))
      ? Math.round(Number(queryElevRaw))
      : undefined;

  const existingSub = findByCoord(lat, lon);
  const displayName = existingSub?.name || queryName || `观景点 (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;

  const [elevInput, setElevInput] = useState(
    queryElev !== undefined
      ? String(queryElev)
      : existingSub?.customElevation !== undefined
        ? String(existingSub.customElevation)
        : ''
  );
  const [appliedElev, setAppliedElev] = useState<number | undefined>(
    queryElev ?? existingSub?.customElevation
  );

  const [forecast, setForecast] = useState<LocationForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [activeLandscape, setActiveLandscape] = useState<LandscapeType>('sunrise');

  const loadForecast = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        lat: lat.toFixed(4),
        lon: lon.toFixed(4),
        model,
      });
      if (appliedElev !== undefined && Number.isFinite(appliedElev)) {
        params.set('elevation', String(Math.round(appliedElev)));
      }
      const res = await fetch(`/api/forecast?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const typed = data as LocationForecastResponse;
      setForecast(typed);

      // Auto-focus highest-probability landscape on day 0
      const d0 = typed.days[0];
      if (d0) {
        let best: LandscapeType = 'sunrise';
        for (const t of LANDSCAPE_ORDER) {
          if (d0.scores[t].probability > d0.scores[best].probability) best = t;
        }
        setActiveLandscape(best);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [lat, lon, model, appliedElev]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  const handleApplyElev = () => {
    const trimmed = elevInput.trim();
    if (trimmed === '') {
      setAppliedElev(undefined);
      if (existingSub) updateSubscription(existingSub.id, { customElevation: undefined });
      return;
    }
    const n = Number(trimmed);
    if (Number.isFinite(n) && n >= -500 && n <= 9000) {
      const rounded = Math.round(n);
      setAppliedElev(rounded);
      if (existingSub) updateSubscription(existingSub.id, { customElevation: rounded });
    }
  };

  const handleToggleSub = () => {
    if (existingSub) {
      removeSubscription(existingSub.id);
    } else {
      addSubscription({
        name: displayName,
        lat,
        lon,
        elevation: forecast?.location.demElevationM,
        customElevation: appliedElev,
      });
    }
  };

  const selectedDay = forecast?.days[selectedDayIdx];
  const activeScore = selectedDay?.scores[activeLandscape];
  const activeMeta = LANDSCAPE_META[activeLandscape];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Breadcrumb & Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs text-slate-400 transition hover:text-cyan-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回订阅看板</span>
          </Link>
          <h1 className="mt-2 flex flex-wrap items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
            <span>{displayName}</span>
            {forecast && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-0.5 text-xs font-normal text-slate-300 tabular-nums">
                <Mountain className="h-3.5 w-3.5 text-cyan-300" />
                {forecast.location.elevationM}m
                {forecast.location.isCustomElevation ? ' (已校准)' : ' (DEM)'}
              </span>
            )}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 tabular-nums">
            <span>
              坐标 {lat.toFixed(4)}°, {lon.toFixed(4)}°
            </span>
            {forecast && (
              <>
                <span>谷底参考 {forecast.location.valleyElevationM}m</span>
                <span>地形落差 {forecast.location.prominenceM}m</span>
                <span>时区 {forecast.location.timezone}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800/90 bg-slate-900/70 px-2.5 py-1.5">
            <span className="text-[11px] text-slate-400">海拔(m)</span>
            <input
              type="number"
              value={elevInput}
              onChange={(e) => setElevInput(e.target.value)}
              placeholder={forecast ? String(forecast.location.demElevationM) : '自动'}
              className="w-16 bg-transparent text-xs text-slate-100 outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={handleApplyElev}
              className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
            >
              校准
            </button>
          </div>

          <button
            type="button"
            onClick={loadForecast}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs text-slate-200 hover:border-slate-500 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>

          <Link
            href={`/map?lat=${lat}&lon=${lon}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/40 hover:text-cyan-200"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>地图查看</span>
          </Link>

          <button
            type="button"
            onClick={handleToggleSub}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              existingSub
                ? 'border border-rose-400/35 bg-rose-500/12 text-rose-200 hover:bg-rose-500/20'
                : 'bg-gradient-to-r from-cyan-500 to-sky-400 text-slate-950 hover:brightness-110'
            }`}
          >
            {existingSub ? (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                <span>取消订阅</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span>订阅地点</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Data notes (e.g. ECMWF fallback notices) */}
      {forecast && forecast.dataNotes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/8 px-3.5 py-2 text-xs text-amber-200/90">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>{forecast.dataNotes.join(' · ')}</span>
        </div>
      )}

      {loading && !forecast ? (
        <div className="glass-card flex h-72 flex-col items-center justify-center rounded-3xl">
          <Loader2 className="h-7 w-7 animate-spin text-cyan-300" />
          <p className="mt-3 text-xs text-slate-400">正在运行四大景观物理气象模型…</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-950/40 p-6 text-sm text-rose-200">
          预测加载失败：{error}
        </div>
      ) : forecast && selectedDay && activeScore ? (
        <>
          {/* Current Conditions Strip */}
          <section className="glass-card grid grid-cols-2 gap-4 rounded-2xl p-4 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <div className="text-[11px] text-slate-400">实时气温</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-50">
                {forecast.current.temperature.toFixed(1)}°C
              </div>
              <div className="text-[11px] text-slate-400">
                {describeWeatherCode(forecast.current.weatherCode)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">相对湿度</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums text-cyan-200">
                {forecast.current.relativeHumidity}%
              </div>
              <div className="text-[11px] text-slate-500">总云量 {forecast.current.cloudCover}%</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">10m 风速</div>
              <div className="mt-0.5 inline-flex items-baseline gap-1 text-xl font-bold tabular-nums text-slate-100">
                <Wind className="h-4 w-4 text-slate-400" />
                {forecast.current.windSpeed.toFixed(1)}
                <span className="text-xs font-normal text-slate-400">km/h</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">水平能见度</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-100">
                {(forecast.current.visibility / 1000).toFixed(1)}
                <span className="ml-0.5 text-xs font-normal text-slate-400">km</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-amber-300/80">当日日出 / 方位</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-amber-200">
                {selectedDay.sunrise}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {formatCompassDirection(selectedDay.sunriseAzimuthDeg)}偏{' '}
                {selectedDay.sunriseAzimuthDeg}°
              </div>
            </div>
            <div>
              <div className="text-[11px] text-rose-300/80">当日日落 / 方位</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-rose-200">
                {selectedDay.sunset}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {formatCompassDirection(selectedDay.sunsetAzimuthDeg)}偏{' '}
                {selectedDay.sunsetAzimuthDeg}°
              </div>
            </div>
          </section>

          {/* 7-Day Calendar Strip */}
          <section>
            <h2 className="mb-3 text-sm font-semibold text-slate-200">未来 7 日景观概率速览（点击切换当日拆解）</h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {forecast.days.map((day, idx) => {
                const selected = idx === selectedDayIdx;
                const dLabel = idx === 0 ? '今天' : idx === 1 ? '明天' : day.date.slice(5);
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/12 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                        : 'glass-card hover:border-slate-600/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-100">{dLabel}</span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {Math.round(day.tempMin)}°/{Math.round(day.tempMax)}°
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500 tabular-nums">
                      {day.date.slice(5)} · {describeWeatherCode(day.weatherCode)}
                    </div>
                    <div className="mt-2.5 space-y-1">
                      {LANDSCAPE_ORDER.map((t) => {
                        const prob = day.scores[t].probability;
                        const m = LANDSCAPE_META[t];
                        return (
                          <div key={t} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">{m.label}</span>
                            <span
                              className={`tabular-nums font-semibold ${
                                prob >= 65 ? m.textClass : 'text-slate-300'
                              }`}
                            >
                              {prob}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Explainable Factor Breakdown */}
          <section className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                {LANDSCAPE_ORDER.map((type) => {
                  const meta = LANDSCAPE_META[type];
                  const s = selectedDay.scores[type];
                  const isActive = type === activeLandscape;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveLandscape(type)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                        isActive
                          ? `${meta.bgClass} ${meta.borderClass} ${meta.textClass} ${meta.glowShadow}`
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <LandscapeIcon type={type} className="h-4 w-4" />
                      <span>{meta.label}</span>
                      <span className="tabular-nums">{s.probability}%</span>
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-slate-400 tabular-nums">
                {selectedDay.date} · 最佳窗口 {activeScore.bestWindow.start}–{activeScore.bestWindow.end}（峰值 {activeScore.bestWindow.peakTime}）
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Score Overview */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/55 p-5 lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-semibold ${activeMeta.textClass}`}>
                      {activeMeta.label} · {activeMeta.english}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${levelBadgeClass(
                        activeScore.probability
                      )}`}
                    >
                      {scoreToLevel(activeScore.probability)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className={`text-5xl font-bold tabular-nums ${activeMeta.textClass}`}>
                      {activeScore.probability}
                    </span>
                    <span className="text-lg text-slate-400">%</span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${activeMeta.barClass} transition-all duration-500`}
                      style={{ width: `${Math.max(3, activeScore.probability)}%` }}
                    />
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {activeScore.summary}
                  </p>
                </div>

                <div className="mt-5 space-y-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
                  {activeScore.azimuthDeg !== undefined && (
                    <div className="flex items-center gap-1.5 text-amber-200/90">
                      <Compass className="h-3.5 w-3.5 text-amber-300" />
                      <span className="tabular-nums">
                        太阳方位角 {activeScore.azimuthDeg}°（
                        {formatCompassDirection(activeScore.azimuthDeg)}方向），已采样前方 120km 与 240km 云量
                      </span>
                    </div>
                  )}
                  <p>{activeMeta.description}</p>
                </div>
              </div>

              {/* Factors Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
                {activeScore.factors.map((f) => {
                  const pct = Math.round((f.score / Math.max(1, f.maxScore)) * 100);
                  return (
                    <div
                      key={f.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <FactorStatusBadge status={f.status} />
                            <span className="text-xs font-semibold text-slate-100">{f.label}</span>
                          </div>
                          <span className="tabular-nums text-xs font-semibold text-slate-200">
                            {f.score} / {f.maxScore}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              f.status === 'good'
                                ? 'bg-emerald-400'
                                : f.status === 'warn'
                                  ? 'bg-amber-400'
                                  : 'bg-rose-400'
                            }`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                        <div className="mt-2 text-xs font-medium tabular-nums text-cyan-200/90">
                          {f.valueText}
                        </div>
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                        {f.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Interactive Recharts */}
          <ForecastCharts
            hourly72={forecast.hourly72}
            selectedDay={selectedDay}
            elevationM={forecast.location.elevationM}
          />

          {/* Windy Premium Synergy Panel */}
          <WindyPanel lat={lat} lon={lon} locationName={displayName} />
        </>
      ) : null}
    </div>
  );
}
