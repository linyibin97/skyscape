'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import {
  LANDSCAPE_META,
  LANDSCAPE_ORDER,
  describeWeatherCode,
  formatCompassDirection,
  scoreToLevel,
} from '@/lib/presets';
import type { LandscapeType, LocationForecastResponse, PredictionFactor } from '@/types/weather';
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
  MountainSnow,
  RefreshCw,
  Trash2,
  Wind,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { GoldenDetail, dayLabel } from './GoldenDetail';
import { useGoldenForecast } from '@/hooks/useGoldenForecast';
import {
  bestSession,
  boardUrl,
  filters,
  geometry,
  mountainOf,
  SITES,
  siteUrl,
  type Site,
  type SiteForecast,
} from '@/lib/golden-mountain/catalog';
import { ForecastCharts } from './ForecastCharts';
import { GitHubLink } from './GitHubLink';
import { LandscapeIcon, levelBadgeClass } from './LandscapeBadge';
import { WindyPanel } from './WindyPanel';

function forecastTabClass(active: boolean) {
  const colors = active
    ? 'border-[#5c4033] bg-[#5c4033] text-[#faf6f1]'
    : 'border-[#e9e0d4] bg-[#faf6f1] text-[#5c4033] hover:border-[#c4b5a5]';
  return `organic-pill inline-flex cursor-pointer items-center justify-between gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-medium sm:justify-start sm:px-4 sm:text-[14px] ${colors}`;
}

function FactorStatusBadge({ status }: { status: PredictionFactor['status'] }) {
  if (status === 'good') {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4a5e38]" />;
  }
  if (status === 'warn') {
    return <Info className="h-4 w-4 shrink-0 text-[#8a6030]" />;
  }
  return <AlertCircle className="h-4 w-4 shrink-0 text-[#a56651]" />;
}

export function LocationDetailView() {
  const sp = useSearchParams();
  const id = sp.get('site');
  const site = SITES.find((s) => s.id === id);
  if (id !== null && !site)
    return (
      <div className="p-12 text-center">
        未收录该机位。
        <Link className="underline" href="/?tab=golden-mountain">
          返回日照金山
        </Link>
      </div>
    );
  return <Detail key={site?.id ?? sp.toString()} site={site} />;
}

function Detail({ site }: { site?: Site }) {
  const sp = useSearchParams();
  const f = filters(sp);
  const mountain = site && mountainOf(site);
  const [refresh, setRefresh] = useState(0);
  const gold = useGoldenForecast<SiteForecast>(
    site ? '/api/golden-mountain/' + site.id : null,
    refresh,
  );
  const [date, setDate] = useState(sp.get('date') ?? '');
  const [goldTab, setGoldTab] = useState(!!site);
  const {
    model: preferredModel,
    addSubscription,
    removeSubscription,
    findByCoord,
    updateSubscription,
  } = useSubscriptions();

  const model = site ? 'best_match' : preferredModel;
  const lat = site?.lat ?? Number(sp.get('lat') ?? 30.1328);
  const lon = site?.lon ?? Number(sp.get('lon') ?? 118.1695);
  const queryName = sp.get('name') ?? '';
  const queryElevRaw = sp.get('elevation');
  const queryElev =
    site?.elevation ??
    (queryElevRaw !== null && queryElevRaw !== '' && Number.isFinite(Number(queryElevRaw))
      ? Math.round(Number(queryElevRaw))
      : undefined);

  const existingSub = site ? undefined : findByCoord(lat, lon);
  const displayName =
    (mountain && site ? mountain.name + ' · ' + site.name : existingSub?.name) ||
    queryName ||
    `观景点 (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;

  const [elevInput, setElevInput] = useState(
    queryElev !== undefined
      ? String(queryElev)
      : existingSub?.customElevation !== undefined
        ? String(existingSub.customElevation)
        : '',
  );
  const [appliedElev, setAppliedElev] = useState<number | undefined>(
    queryElev ?? existingSub?.customElevation,
  );

  const [forecast, setForecast] = useState<LocationForecastResponse | null>(null);
  const [response, setResponse] = useState<{ key: string; error?: string }>();
  const [activeLandscape, setActiveLandscape] = useState<LandscapeType>('sunrise');
  const params = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), model });
  if (appliedElev !== undefined && Number.isFinite(appliedElev)) {
    params.set('elevation', String(Math.round(appliedElev)));
  }
  const query = params.toString();
  const key = query + '#' + refresh;
  const loading = response?.key !== key;
  const error = response?.key === key ? response.error : undefined;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch('/api/forecast?' + query, { signal: controller.signal });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
        const typed = data as LocationForecastResponse;
        setForecast(typed);
        const d0 = typed.days[0];
        if (d0) {
          const best = LANDSCAPE_ORDER.reduce((winner, t) =>
            d0.scores[t].probability > d0.scores[winner].probability ? t : winner,
          );
          setActiveLandscape(best);
        }
        setResponse({ key });
      } catch (err) {
        if (!controller.signal.aborted)
          setResponse({ key, error: err instanceof Error ? err.message : '加载失败' });
      }
    }
    load();
    return () => controller.abort();
  }, [query, key]);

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

  const selectedDayIdx = Math.max(0, forecast?.days.findIndex((d) => d.date === date) ?? 0);
  const selectedDay = forecast?.days[selectedDayIdx];
  const goldDay =
    gold.data?.days.find((d) => d.date === (selectedDay?.date ?? date)) ??
    (selectedDay ? undefined : gold.data?.days[0]);
  const phaseParam = sp.get('phase');
  const initialPhase =
    phaseParam === 'sunrise' || phaseParam === 'sunset'
      ? phaseParam
      : goldDay
        ? bestSession([goldDay.sunrise, goldDay.sunset])!.phase
        : 'sunrise';
  const goldPanel =
    site && gold.data && goldDay ? (
      <GoldenDetail
        key={goldDay.date}
        forecast={gold.data}
        day={goldDay}
        initialPhase={initialPhase}
        onSelectDay={setDate}
      />
    ) : (
      <div className="py-8 text-center text-sm">
        {gold.error ||
          (gold.data ? '该日期暂无资料，请刷新预报' : '正在计算峰顶受光时间与集合预报…')}
      </div>
    );
  const activeScore = selectedDay?.scores[activeLandscape];
  const activeMeta = LANDSCAPE_META[activeLandscape];

  return (
    <div className="mx-auto max-w-[1180px] space-y-8 px-4 py-6 sm:space-y-10 sm:px-8 sm:py-10">
      {/* Unified 7:5 Header + Live Snapshot Card */}
      <section className="paper-card-steady grid grid-cols-1 gap-6 p-5 sm:p-8 lg:grid-cols-12 lg:items-center lg:gap-8">
        <div className="min-w-0 lg:col-span-7">
          <Link
            href={site ? boardUrl(f) : '/'}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#7a6658] transition-colors duration-300 hover:text-[#5c4033]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{site ? '返回日照金山' : '返回观测看板'}</span>
          </Link>

          <div className="mt-3 flex flex-wrap items-center gap-2.5 sm:gap-3.5">
            <h1 className="font-editorial text-[32px] font-normal leading-[1.15] tracking-[-0.01em] text-[#5c4033] sm:text-[46px]">
              {displayName}
            </h1>
            {forecast && (
              <span className="blob-badge blob-sage tabular-nums">
                <Mountain className="h-3.5 w-3.5" />
                {forecast.location.elevationM}m
                {site
                  ? ' · 固定机位'
                  : forecast.location.isCustomElevation
                    ? ' · 已校准'
                    : ' · DEM'}
              </span>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] tabular-nums text-[#7a6658] sm:text-[14px]">
            <span>
              {lat.toFixed(4)}°, {lon.toFixed(4)}°
            </span>
            {forecast && (
              <>
                <span>谷底 {forecast.location.valleyElevationM}m</span>
                <span>落差 {forecast.location.prominenceM}m</span>
                <span>{forecast.location.timezone}</span>
              </>
            )}
          </div>

          {site && mountain && (
            <div className="mt-4 space-y-3 text-sm">
              <p>
                目标 · {mountain.peak} {mountain.elevation} m　
                {formatCompassDirection(geometry(site).bearing)} {geometry(site).bearing}° ·{' '}
                {geometry(site).distance} km
              </p>
              <div className="flex flex-wrap gap-2">
                {mountain.sites.map((other) => (
                  <Link
                    key={other.id}
                    replace
                    scroll={false}
                    aria-current={other.id === site.id ? 'page' : undefined}
                    href={siteUrl(other, f, selectedDay?.date ?? goldDay?.date ?? date)}
                    className={forecastTabClass(other.id === site.id)}
                  >
                    {other.name}
                  </Link>
                ))}
              </div>
              <p className="text-xs text-[#7a6658]">金山采用集合预报 · 常规天气采用 Best Match</p>
            </div>
          )}

          {/* Action Toolbar — clean wrapping on narrow mobile */}
          <div className="mt-5 flex flex-wrap items-center gap-2 sm:gap-2.5">
            {!site && (
              <div className="rounded-input-compact flex items-center gap-1.5 py-1.5">
                <span className="text-[12px] font-medium text-[#7a6658]">海拔</span>
                <input
                  type="number"
                  value={elevInput}
                  onChange={(e) => setElevInput(e.target.value)}
                  placeholder={forecast ? String(forecast.location.demElevationM) : '自动'}
                  className="w-16 bg-transparent text-[13px] tabular-nums text-[#5c4033] outline-none sm:text-[14px]"
                />
                <span className="text-[11px] text-[#7a6658]">m</span>
                <button
                  type="button"
                  onClick={handleApplyElev}
                  className="organic-pill cursor-pointer rounded-full bg-[#e9e0d4] px-2.5 py-0.5 text-[12px] font-medium text-[#5c4033] hover:bg-[#8b9d77]/28"
                >
                  校准
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setRefresh((v) => v + 1)}
              disabled={loading}
              className="handmade-btn-secondary handmade-btn-sm"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新</span>
            </button>

            <Link
              href={`/map?lat=${lat}&lon=${lon}`}
              className="handmade-btn-secondary handmade-btn-sm"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>地图</span>
            </Link>

            {!site && (
              <button
                type="button"
                onClick={handleToggleSub}
                className={
                  existingSub ? 'handmade-btn-clay handmade-btn-sm' : 'handmade-btn handmade-btn-sm'
                }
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
            )}
          </div>
        </div>

        {/* Right 5-col Live Conditions Inset */}
        {forecast && selectedDay && (
          <div className="paper-inset grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-2">
            <div>
              <div className="text-[11px] font-medium tracking-[0.08em] text-[#7a6658]">
                实时气温
              </div>
              <div className="font-editorial mt-0.5 text-[24px] font-normal leading-tight tabular-nums text-[#5c4033]">
                {forecast.current.temperature.toFixed(1)}°C
              </div>
              <div className="text-[12px] text-[#7a6658]">
                {describeWeatherCode(forecast.current.weatherCode)}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium tracking-[0.08em] text-[#7a6658]">
                湿度 / 云量
              </div>
              <div className="font-editorial mt-0.5 text-[24px] font-normal leading-tight tabular-nums text-[#4a5e38]">
                {forecast.current.relativeHumidity}%
              </div>
              <div className="text-[12px] tabular-nums text-[#7a6658]">
                总云量 {forecast.current.cloudCover}%
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium tracking-[0.08em] text-[#7a6658]">
                风速 / 能见度
              </div>
              <div className="font-editorial mt-0.5 inline-flex items-baseline gap-1 text-[20px] font-normal leading-tight tabular-nums text-[#5c4033]">
                <Wind className="h-3.5 w-3.5 text-[#8b9d77]" />
                {forecast.current.windSpeed.toFixed(1)}
                <span className="font-sans text-[11px] text-[#7a6658]">km/h</span>
              </div>
              <div className="text-[12px] tabular-nums text-[#7a6658]">
                视距 {(forecast.current.visibility / 1000).toFixed(1)} km
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium tracking-[0.08em] text-[#8a6030]">
                日出 / 日落
              </div>
              <div className="font-editorial mt-0.5 text-[18px] font-normal leading-tight tabular-nums text-[#5c4033]">
                {selectedDay.sunrise} / {selectedDay.sunset}
              </div>
              <div className="text-[12px] tabular-nums text-[#7a6658]">
                {formatCompassDirection(selectedDay.sunriseAzimuthDeg)}{' '}
                {selectedDay.sunriseAzimuthDeg}° ·{' '}
                {formatCompassDirection(selectedDay.sunsetAzimuthDeg)}{' '}
                {selectedDay.sunsetAzimuthDeg}°
              </div>
            </div>
          </div>
        )}
      </section>

      {site && (!forecast || error) && (
        <section className="paper-card-steady p-5">
          <h2 className="text-2xl">日照金山 · {goldDay?.date}</h2>
          {goldPanel}
        </section>
      )}
      {loading && !forecast ? (
        <div className="paper-card-steady flex h-64 flex-col items-center justify-center p-6">
          <Loader2 className="h-7 w-7 animate-spin text-[#8b9d77]" />
          <p className="mt-3 text-[14px] text-[#7a6658]">正在演算四大景观气象指标…</p>
        </div>
      ) : error ? (
        <div className="paper-card-steady p-6 text-[15px] text-[#5c4033]">
          预测加载失败：{error}
        </div>
      ) : forecast && selectedDay && activeScore ? (
        <>
          {/* 7-Day Selector — horizontal swipe carousel on mobile, 7-col grid on desktop */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-[#8b9d77]">
                  Seven Days
                </div>
                <h2 className="font-editorial mt-0.5 text-[24px] font-normal text-[#5c4033] sm:text-[32px]">
                  未来 7 日景观速览
                </h2>
              </div>
              <span className="text-[12px] text-[#7a6658]">
                <span className="lg:hidden">左右滑动选择日期</span>
                <span className="hidden lg:inline">轻点任意日期切换当日因子拆解</span>
              </span>
            </div>

            <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-2 lg:grid lg:grid-cols-7 lg:gap-3 lg:overflow-visible lg:pb-0">
              {forecast.days.map((day, idx) => {
                const selected = idx === selectedDayIdx;
                const dLabel = idx === 0 ? '今天' : idx === 1 ? '明天' : day.date.slice(5);
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setDate(day.date)}
                    className={`organic-pill min-w-[132px] shrink-0 snap-start cursor-pointer rounded-[24px] border p-3.5 text-left lg:min-w-0 ${
                      selected
                        ? 'border-[#5c4033] bg-[#5c4033] text-[#faf6f1]'
                        : 'border-[#e9e0d4] bg-[#ffffff] text-[#5c4033] hover:border-[#c4b5a5] hover:bg-[#fffdfa]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-editorial text-[15px] font-medium">{dLabel}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          selected ? 'text-[#faf6f1]/82' : 'text-[#7a6658]'
                        }`}
                      >
                        {Math.round(day.tempMin)}°/{Math.round(day.tempMax)}°
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] tabular-nums ${
                        selected ? 'text-[#faf6f1]/80' : 'text-[#7a6658]'
                      }`}
                    >
                      {day.date.slice(5)} · {describeWeatherCode(day.weatherCode)}
                    </div>
                    <div className="mt-2.5 space-y-1">
                      {site && (
                        <div className="flex items-center justify-between text-xs">
                          <span className={selected ? 'text-[#faf6f1]/82' : 'text-[#7a6658]'}>
                            金山
                          </span>
                          <span className="font-medium tabular-nums">
                            {dayLabel(gold.data?.days.find((d) => d.date === day.date))}
                          </span>
                        </div>
                      )}
                      {LANDSCAPE_ORDER.map((t) => {
                        const prob = day.scores[t].probability;
                        const m = LANDSCAPE_META[t];
                        return (
                          <div key={t} className="flex items-center justify-between text-[12px]">
                            <span className={selected ? 'text-[#faf6f1]/82' : 'text-[#7a6658]'}>
                              {m.label}
                            </span>
                            <span
                              className={`tabular-nums font-medium ${
                                selected
                                  ? prob >= 65
                                    ? 'text-[#d4a373]'
                                    : 'text-[#faf6f1]'
                                  : prob >= 65
                                    ? m.textClass
                                    : 'text-[#5c4033]'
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

          {/* Explainable Factor Breakdown (coupled tightly below 7-day strip) */}
          <section className="paper-card-steady p-4 sm:p-7">
            <div className="flex flex-col gap-3 border-b border-[#e9e0d4] pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                {site && (
                  <button
                    type="button"
                    aria-pressed={goldTab}
                    onClick={() => setGoldTab(true)}
                    className={`col-span-2 ${forecastTabClass(goldTab)}`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <MountainSnow className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      日照金山
                    </span>
                    <span className="tabular-nums">{dayLabel(goldDay)}</span>
                  </button>
                )}
                {LANDSCAPE_ORDER.map((type) => {
                  const meta = LANDSCAPE_META[type];
                  const s = selectedDay.scores[type];
                  const isActive = !goldTab && type === activeLandscape;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setGoldTab(false);
                        setActiveLandscape(type);
                      }}
                      aria-pressed={isActive}
                      className={forecastTabClass(isActive)}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <LandscapeIcon type={type} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span>{meta.label}</span>
                      </span>
                      <span className="tabular-nums">{s.probability}%</span>
                    </button>
                  );
                })}
              </div>

              {!goldTab && (
                <span className="text-[12px] tabular-nums text-[#7a6658] sm:text-[13px]">
                  {selectedDay.date} · 窗口 {activeScore.bestWindow.start}–
                  {activeScore.bestWindow.end}（峰值 {activeScore.bestWindow.peakTime}）
                </span>
              )}
            </div>

            {goldTab ? (
              goldPanel
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
                {/* Score Overview (5-col) */}
                <div className="paper-inset flex flex-col justify-between p-5 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-editorial text-[17px] font-medium ${activeMeta.textClass}`}
                      >
                        {activeMeta.label} · {activeMeta.english}
                      </span>
                      <span className={`blob-badge ${levelBadgeClass(activeScore.probability)}`}>
                        {scoreToLevel(activeScore.probability)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="font-editorial text-[48px] font-normal leading-none tabular-nums text-[#5c4033] sm:text-[56px]">
                        {activeScore.probability}
                      </span>
                      <span className="text-[18px] text-[#7a6658]">%</span>
                    </div>
                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#e9e0d4]">
                      <div
                        className={`organic-bar h-full rounded-full bg-gradient-to-r ${activeMeta.barClass}`}
                        style={{ width: `${Math.max(4, activeScore.probability)}%` }}
                      />
                    </div>
                    <p className="mt-4 text-[14px] leading-[1.7] text-[#5c4033] sm:text-[15px]">
                      {activeScore.summary}
                    </p>
                  </div>

                  <div className="mt-5 space-y-2 border-t border-[#e9e0d4] pt-3.5 text-[12px] text-[#7a6658] sm:text-[13px]">
                    {activeScore.azimuthDeg !== undefined && (
                      <div className="flex items-start gap-1.5 text-[#5c4033]">
                        <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8b9d77]" />
                        <span className="tabular-nums">
                          太阳方位角 {activeScore.azimuthDeg}°（
                          {formatCompassDirection(activeScore.azimuthDeg)}），采样前方 0–400km 8
                          点光路云量与 CAMS AOD
                        </span>
                      </div>
                    )}
                    <p>{activeMeta.description}</p>
                  </div>
                </div>

                {/* Factors Grid (7-col) */}
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
                  {activeScore.factors.map((f) => {
                    const pct = Math.round((f.score / Math.max(1, f.maxScore)) * 100);
                    return (
                      <div
                        key={f.id}
                        className="paper-inset flex flex-col justify-between p-4 sm:p-5"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <FactorStatusBadge status={f.status} />
                              <span className="text-[14px] font-medium text-[#5c4033] break-keep">
                                {f.label}
                              </span>
                            </div>
                            <span className="font-editorial shrink-0 text-[15px] font-medium tabular-nums text-[#5c4033]">
                              {f.score}/{f.maxScore}
                            </span>
                          </div>
                          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#e9e0d4]">
                            <div
                              className={`organic-bar h-full rounded-full ${
                                f.status === 'good'
                                  ? 'bg-[#8b9d77]'
                                  : f.status === 'warn'
                                    ? 'bg-[#d4a373]'
                                    : 'bg-[#b8846f]'
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                          <div className="mt-2.5 text-[13px] font-medium tabular-nums text-[#5c4033]">
                            {f.valueText}
                          </div>
                        </div>
                        <p className="mt-2 text-[12px] leading-[1.65] text-[#7a6658] sm:text-[13px]">
                          {f.explanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Interactive Recharts (asymmetric 7:5 & 5:7 on desktop, stacked on mobile) */}
          <ForecastCharts
            hourly72={forecast.hourly72}
            selectedDay={selectedDay}
            elevationM={forecast.location.elevationM}
          />

          {/* Windy Premium Synergy Panel */}
          <WindyPanel lat={lat} lon={lon} locationName={displayName} />
        </>
      ) : null}

      <footer className="flex flex-col items-center gap-5 lg:flex-row">
        {forecast && forecast.dataNotes.length > 0 && (
          <div className="flex items-start gap-2 rounded-[20px] border border-[#e9e0d4] bg-[#faf6f1] px-4 py-3 text-[12px] leading-[1.6] text-[#7a6658] sm:items-center sm:px-5 sm:text-[13px] lg:flex-1">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8b9d77] sm:mt-0" />
            <span>{forecast.dataNotes.join(' · ')}</span>
          </div>
        )}
        <GitHubLink />
      </footer>
    </div>
  );
}
