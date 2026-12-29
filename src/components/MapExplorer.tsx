'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import {
  BASEMAP_OPTIONS,
  LANDSCAPE_ORDER,
  describeWeatherCode,
  formatLocationDetailUrl,
} from '@/lib/presets';
import type {
  BasemapId,
  GeocodingResult,
  LocationForecastResponse,
  SubscribedLocation,
} from '@/types/weather';
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LandscapeMeter } from './LandscapeBadge';

const LeafletMapClient = dynamic(() => import('./LeafletMapClient'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#0a101d] text-xs text-slate-400">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-300" />
      <span>正在加载互动地图引擎…</span>
    </div>
  ),
});

export function MapExplorer() {
  const sp = useSearchParams();
  const {
    subscriptions,
    model,
    addSubscription,
    removeSubscription,
    findByCoord,
    updateSubscription,
  } = useSubscriptions();

  const initLat = Number(sp.get('lat'));
  const initLon = Number(sp.get('lon'));
  const hasInitCoord = Number.isFinite(initLat) && Number.isFinite(initLon) && sp.get('lat') !== null;

  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number }>({
    lat: hasInitCoord ? initLat : 30.1328,
    lon: hasInitCoord ? initLon : 118.1695,
  });
  const [mapZoom, setMapZoom] = useState(hasInitCoord ? 10 : 5);
  const [basemap, setBasemap] = useState<BasemapId>('topo');

  const [probeCoord, setProbeCoord] = useState<{ lat: number; lon: number } | null>(
    hasInitCoord ? { lat: initLat, lon: initLon } : { lat: 30.1328, lon: 118.1695 }
  );
  const [placeName, setPlaceName] = useState('黄山光明顶');
  const [placeRegion, setPlaceRegion] = useState('安徽省黄山市');
  const [customElevInput, setCustomElevInput] = useState<string>('');
  const [appliedElevation, setAppliedElevation] = useState<number | undefined>(undefined);

  const [forecast, setForecast] = useState<LocationForecastResponse | null>(null);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [dayTab, setDayTab] = useState<0 | 1>(0);

  // Search autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const existingSub = probeCoord ? findByCoord(probeCoord.lat, probeCoord.lon) : undefined;

  // Fetch forecast for probeCoord
  const fetchProbeForecast = useCallback(
    async (lat: number, lon: number, elevation?: number) => {
      setProbeLoading(true);
      setProbeError(null);
      try {
        const params = new URLSearchParams({
          lat: lat.toFixed(4),
          lon: lon.toFixed(4),
          model,
        });
        if (elevation !== undefined && Number.isFinite(elevation)) {
          params.set('elevation', String(Math.round(elevation)));
        }
        const res = await fetch(`/api/forecast?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setForecast(data as LocationForecastResponse);
      } catch (err) {
        setProbeError(err instanceof Error ? err.message : '预测数据获取失败');
        setForecast(null);
      } finally {
        setProbeLoading(false);
      }
    },
    [model]
  );

  // When probeCoord or appliedElevation or model changes
  useEffect(() => {
    if (!probeCoord) return;
    fetchProbeForecast(probeCoord.lat, probeCoord.lon, appliedElevation);
  }, [probeCoord, appliedElevation, fetchProbeForecast]);

  // Reverse geocode clicked coordinates
  const handleSelectCoord = useCallback(async (lat: number, lon: number) => {
    setProbeCoord({ lat, lon });
    setCustomElevInput('');
    setAppliedElevation(undefined);
    setDayTab(0);
    setPlaceName(`探测点 (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`);
    setPlaceRegion('正在解析地名…');
    try {
      const res = await fetch(
        `/api/geocode/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`
      );
      if (res.ok) {
        const place = (await res.json()) as { name: string; region: string };
        setPlaceName(place.name);
        setPlaceRegion(place.region);
      }
    } catch {
      setPlaceRegion('自定义坐标');
    }
  }, []);

  const handleSelectSubscription = useCallback((loc: SubscribedLocation) => {
    setProbeCoord({ lat: loc.lat, lon: loc.lon });
    setMapCenter({ lat: loc.lat, lon: loc.lon });
    setMapZoom(10);
    setPlaceName(loc.name);
    setPlaceRegion(loc.region ?? '已订阅观景点');
    setCustomElevInput(loc.customElevation !== undefined ? String(loc.customElevation) : '');
    setAppliedElevation(loc.customElevation);
    setDayTab(0);
  }, []);

  // Sync initial place name if matched with an existing subscription
  useEffect(() => {
    if (existingSub && probeCoord) {
      setPlaceName(existingSub.name);
      setPlaceRegion(existingSub.region ?? '已订阅观景点');
      if (existingSub.customElevation !== undefined && appliedElevation === undefined) {
        setCustomElevInput(String(existingSub.customElevation));
        setAppliedElevation(existingSub.customElevation);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasInitCoord]);

  // Debounced search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 1) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as { results: GeocodingResult[] };
          setSearchResults(data.results ?? []);
          setShowDropdown(true);
        }
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handlePickSearchResult = (item: GeocodingResult) => {
    setShowDropdown(false);
    setSearchQuery(item.name);
    setMapCenter({ lat: item.lat, lon: item.lon });
    setMapZoom(10);
    setProbeCoord({ lat: item.lat, lon: item.lon });
    setPlaceName(item.name);
    setPlaceRegion([item.region, item.country].filter(Boolean).join(' · '));
    if (item.elevation !== undefined && Number.isFinite(item.elevation)) {
      setCustomElevInput(String(Math.round(item.elevation)));
      setAppliedElevation(Math.round(item.elevation));
    } else {
      setCustomElevInput('');
      setAppliedElevation(undefined);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setMapCenter({ lat: latitude, lon: longitude });
        setMapZoom(11);
        handleSelectCoord(latitude, longitude);
      },
      () => {
        // Ignore denied permission silently
      },
      { timeout: 8000 }
    );
  };

  const handleApplyElevation = () => {
    const val = customElevInput.trim();
    if (val === '') {
      setAppliedElevation(undefined);
      if (existingSub) updateSubscription(existingSub.id, { customElevation: undefined });
      return;
    }
    const num = Number(val);
    if (Number.isFinite(num) && num >= -500 && num <= 9000) {
      const rounded = Math.round(num);
      setAppliedElevation(rounded);
      if (existingSub) updateSubscription(existingSub.id, { customElevation: rounded });
    }
  };

  const handleToggleSubscribe = () => {
    if (!probeCoord) return;
    if (existingSub) {
      removeSubscription(existingSub.id);
    } else {
      addSubscription({
        name: placeName,
        region: placeRegion,
        lat: probeCoord.lat,
        lon: probeCoord.lon,
        elevation: forecast?.location.demElevationM,
        customElevation: appliedElevation,
      });
    }
  };

  const selectedDay = forecast?.days[dayTab];

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col lg:flex-row">
      {/* Left: Interactive Map */}
      <div className="relative h-[52vh] min-h-[340px] flex-1 lg:h-full">
        <LeafletMapClient
          center={mapCenter}
          zoom={mapZoom}
          basemap={basemap}
          subscriptions={subscriptions}
          probeCoord={probeCoord}
          onSelectCoord={handleSelectCoord}
          onSelectSubscription={handleSelectSubscription}
        />

        {/* Top floating search bar */}
        <div
          ref={searchBoxRef}
          className="absolute left-3 right-3 top-3 z-[400] max-w-md sm:left-4 sm:top-4"
        >
          <div className="glass-card-strong flex items-center gap-2 rounded-2xl px-3.5 py-2 shadow-2xl">
            <Search className="h-4 w-4 shrink-0 text-cyan-300" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索山峰、城市或观景点（如：泰山、玉龙雪山）"
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-400 outline-none sm:text-sm"
            />
            {searching ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
            ) : searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setShowDropdown(false);
                }}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleLocateMe}
              title="定位我的当前位置"
              className="ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800/80 text-slate-300 hover:bg-cyan-500/20 hover:text-cyan-200 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>

          {showDropdown && searchResults.length > 0 && (
            <div className="glass-card-strong mt-1.5 max-h-72 overflow-y-auto rounded-2xl py-1.5 shadow-2xl">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickSearchResult(item)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition hover:bg-slate-800/80 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-100 sm:text-sm">
                      {item.name}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {[item.region, item.country].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[10px] text-slate-500 tabular-nums">
                    {item.elevation !== undefined && <div>{Math.round(item.elevation)}m</div>}
                    <div>
                      {item.lat.toFixed(2)}°, {item.lon.toFixed(2)}°
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Bottom-right basemap switcher */}
        <div className="glass-card-strong absolute bottom-4 right-3 z-[400] flex items-center gap-1 rounded-xl p-1 shadow-xl sm:right-4">
          <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400" />
          {BASEMAP_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setBasemap(opt.id)}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                basemap === opt.id
                  ? 'bg-cyan-500/22 text-cyan-200 ring-1 ring-cyan-400/35'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Hint pill */}
        <div className="pointer-events-none absolute bottom-4 left-14 z-[400] hidden rounded-lg border border-slate-700/60 bg-slate-950/75 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur sm:block">
          点击地图任意位置即可实时测算景观概率 · 金色标点为已订阅地点
        </div>
      </div>

      {/* Right: Live Probe & Subscription Drawer */}
      <aside className="flex w-full shrink-0 flex-col overflow-y-auto border-t border-slate-800/80 bg-[#080d18]/95 lg:h-full lg:w-[400px] lg:border-l lg:border-t-0">
        {!probeCoord ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <MapPin className="h-10 w-10 text-cyan-300/60" />
            <p className="mt-3 text-sm font-medium text-slate-200">点击左侧地图开始探测</p>
            <p className="mt-1 text-xs text-slate-400">
              支持全球任意坐标的朝霞、晚霞、云海、雾凇预测与订阅
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            {/* Location Title + Edit */}
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] text-cyan-300">
                    <Sparkles className="h-3 w-3" />
                    <span>{existingSub ? '已订阅观测点' : '地图实时探测点'}</span>
                  </div>
                  <input
                    type="text"
                    value={placeName}
                    onChange={(e) => {
                      setPlaceName(e.target.value);
                      if (existingSub) {
                        updateSubscription(existingSub.id, { name: e.target.value });
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-0 text-lg font-bold text-slate-50 outline-none focus:border-slate-700 focus:bg-slate-900/60 focus:px-2"
                  />
                  <p className="text-xs text-slate-400">
                    {placeRegion} ·{' '}
                    <span className="tabular-nums text-slate-500">
                      {probeCoord.lat.toFixed(4)}°, {probeCoord.lon.toFixed(4)}°
                    </span>
                  </p>
                </div>
              </div>

              {/* Subscribe button */}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={handleToggleSubscribe}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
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
                      <span>订阅此地点</span>
                    </>
                  )}
                </button>
                <Link
                  href={formatLocationDetailUrl({
                    lat: probeCoord.lat,
                    lon: probeCoord.lon,
                    name: placeName,
                    elevation: appliedElevation,
                    id: existingSub?.id,
                  })}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:border-cyan-400/40 hover:text-cyan-200"
                >
                  <span>7日深度分析</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Elevation Calibration Box */}
            <div className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                  <Mountain className="h-3.5 w-3.5 text-cyan-300" />
                  观景台海拔校准
                </span>
                {forecast && (
                  <span className="tabular-nums text-[11px] text-slate-400">
                    DEM {forecast.location.demElevationM}m · 落差 {forecast.location.prominenceM}m
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  value={customElevInput}
                  onChange={(e) => setCustomElevInput(e.target.value)}
                  placeholder={
                    forecast
                      ? `默认 ${forecast.location.demElevationM}m（陡峰建议手动输入）`
                      : '可选：输入真实峰顶海拔 (m)'
                  }
                  className="flex-1 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={handleApplyElevation}
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20 cursor-pointer"
                >
                  应用
                </button>
              </div>
            </div>

            {/* Forecast summary */}
            {probeLoading ? (
              <div className="space-y-3 py-6 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-cyan-300" />
                <p className="text-xs text-slate-400">
                  正在并发拉取 Open-Meteo 气压层与远端光路云量…
                </p>
              </div>
            ) : probeError ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/35 p-3 text-xs text-rose-200">
                {probeError}
              </div>
            ) : forecast && selectedDay ? (
              <>
                <div className="flex items-center justify-between rounded-xl bg-slate-900/65 px-3 py-2.5 text-xs">
                  <div>
                    <span className="text-base font-semibold tabular-nums text-slate-50">
                      {forecast.current.temperature.toFixed(1)}°C
                    </span>
                    <span className="ml-2 text-slate-400">
                      {describeWeatherCode(forecast.current.weatherCode)}
                    </span>
                  </div>
                  <div className="tabular-nums text-[11px] text-slate-400">
                    湿 {forecast.current.relativeHumidity}% · 风 {forecast.current.windSpeed.toFixed(0)}km/h
                  </div>
                </div>

                {/* Day toggle */}
                <div className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/60 p-1">
                  {([0, 1] as Array<0 | 1>).map((idx) => {
                    const d = forecast.days[idx];
                    if (!d) return null;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setDayTab(idx)}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                          dayTab === idx
                            ? 'bg-slate-800 text-cyan-200 ring-1 ring-cyan-400/30'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {idx === 0 ? '今日' : '明日'} ({d.date.slice(5)})
                      </button>
                    );
                  })}
                </div>

                {/* 4 Landscape cards */}
                <div className="grid grid-cols-1 gap-2.5">
                  {LANDSCAPE_ORDER.map((type) => {
                    const s = selectedDay.scores[type];
                    return (
                      <LandscapeMeter
                        key={type}
                        type={type}
                        probability={s.probability}
                        subtitle={`最佳 ${s.bestWindow.start}–${s.bestWindow.end} · ${s.summary}`}
                      />
                    );
                  })}
                </div>
              </>
            ) : null}

            {/* Quick subscribed list */}
            {subscriptions.length > 0 && (
              <div className="border-t border-slate-800/80 pt-3">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <BookmarkCheck className="h-3.5 w-3.5 text-amber-300" />
                  <span>快速跳转已订阅 ({subscriptions.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {subscriptions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handleSelectSubscription(loc)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] transition cursor-pointer ${
                        existingSub?.id === loc.id
                          ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {loc.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
