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
  Leaf,
  Loader2,
  MapPin,
  Mountain,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GitHubLink } from './GitHubLink';
import { LandscapeMeter } from './LandscapeBadge';

const LeafletMapClient = dynamic(() => import('./LeafletMapClient'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#e9e0d4] text-[15px] text-[#5c4033]/72">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#8b9d77]" />
      <span>正在加载互动地形图…</span>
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

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const existingSub = probeCoord ? findByCoord(probeCoord.lat, probeCoord.lon) : undefined;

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

  useEffect(() => {
    if (!probeCoord) return;
    fetchProbeForecast(probeCoord.lat, probeCoord.lon, appliedElevation);
  }, [probeCoord, appliedElevation, fetchProbeForecast]);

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
      () => {},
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
    <div className="flex flex-col md:h-[calc(100vh-77px)] md:flex-row md:overflow-hidden">
      {/* Left: Interactive Map */}
      <div className="relative h-[50vh] min-h-[340px] md:h-full md:flex-1">
        <LeafletMapClient
          center={mapCenter}
          zoom={mapZoom}
          basemap={basemap}
          subscriptions={subscriptions}
          probeCoord={probeCoord}
          onSelectCoord={handleSelectCoord}
          onSelectSubscription={handleSelectSubscription}
        />

        {/* Top floating Rounded Input search bar */}
        <div
          ref={searchBoxRef}
          className="absolute left-3 right-3 top-4 z-[400] max-w-md sm:left-5"
        >
          <div
            className="rounded-input flex items-center gap-2.5 bg-[#faf6f1]/94 px-4 py-2.5 backdrop-blur-md"
            style={{ boxShadow: '0 8px 24px rgba(92, 64, 51, 0.10)' }}
          >
            <Search className="h-4 w-4 shrink-0 text-[#8b9d77]" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索山峰、城市或观景点（如：泰山、玉龙雪山）"
              className="w-full bg-transparent text-[15px] text-[#5c4033] placeholder:text-[#5c4033]/48 outline-none"
            />
            {searching ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#8b9d77]" />
            ) : searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setShowDropdown(false);
                }}
                aria-label="清空搜索"
                className="cursor-pointer text-[#5c4033]/55 hover:text-[#5c4033]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleLocateMe}
              title="定位我的当前位置"
              aria-label="定位我的当前位置"
              className="organic-pill flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#e9e0d4] text-[#5c4033] hover:bg-[#8b9d77]/28"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>

          {showDropdown && searchResults.length > 0 && (
            <div
              className="mt-2 max-h-72 overflow-y-auto rounded-[24px] bg-[#faf6f1]/96 py-2 backdrop-blur-md"
              style={{ boxShadow: '0 8px 24px rgba(92, 64, 51, 0.12)' }}
            >
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickSearchResult(item)}
                  className="organic-pill flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-[#e9e0d4]/80"
                >
                  <div className="min-w-0">
                    <div className="truncate font-editorial text-[16px] font-medium text-[#5c4033]">
                      {item.name}
                    </div>
                    <div className="truncate text-[12px] text-[#5c4033]/62">
                      {[item.region, item.country].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[12px] tabular-nums text-[#5c4033]/65">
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
        <div
          className="absolute bottom-5 right-3 z-[400] flex items-center gap-1 rounded-full bg-[#faf6f1]/94 p-1.5 backdrop-blur-md sm:right-5"
          style={{ boxShadow: '0 8px 24px rgba(92, 64, 51, 0.10)' }}
        >
          <Layers className="ml-2 mr-1 h-3.5 w-3.5 text-[#8b9d77]" />
          {BASEMAP_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setBasemap(opt.id)}
              className={`organic-pill cursor-pointer rounded-full px-3 py-1 text-[13px] font-medium ${
                basemap === opt.id
                  ? 'bg-[#5c4033] text-[#faf6f1]'
                  : 'text-[#5c4033]/72 hover:bg-[#e9e0d4] hover:text-[#5c4033]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Compact hint pill (shown on wide screens to avoid overlapping markers) */}
        <div
          className="pointer-events-none absolute bottom-5 left-14 z-[400] hidden rounded-full bg-[#faf6f1]/90 px-3.5 py-1.5 text-[12px] text-[#5c4033]/75 backdrop-blur xl:block"
          style={{ boxShadow: '0 4px 16px rgba(92, 64, 51, 0.08)' }}
        >
          点击地图任意处探测 · 陶土色标点为已订阅
        </div>
      </div>

      {/* Right: Crisp Warm Cream / White Layered Probe Drawer */}
      <aside className="flex w-full shrink-0 flex-col overflow-y-auto border-t border-[#e9e0d4] bg-[#faf6f1] md:h-full md:w-[390px] md:border-l md:border-t-0 lg:w-[410px]">
        {!probeCoord ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <MapPin className="h-9 w-9 text-[#8b9d77]" />
            <p className="font-editorial mt-4 text-[22px] text-[#5c4033]">
              点击左侧地图开始探测
            </p>
            <p className="mt-2 text-[14px] leading-[1.7] text-[#5c4033]/68">
              支持全球任意坐标的朝霞、晚霞、云海、雾凇预测与订阅
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5 p-6">
            <div>
              <span className={`blob-badge ${existingSub ? 'blob-sage' : 'blob-terracotta'}`}>
                <Leaf className="h-3 w-3" />
                <span>{existingSub ? '已订阅观测点' : '地图实时探测点'}</span>
              </span>

              <input
                type="text"
                value={placeName}
                onChange={(e) => {
                  setPlaceName(e.target.value);
                  if (existingSub) {
                    updateSubscription(existingSub.id, { name: e.target.value });
                  }
                }}
                aria-label="观景点名称"
                className="font-editorial mt-2.5 w-full rounded-[16px] border border-transparent bg-transparent px-0 text-[28px] font-medium leading-[1.2] text-[#5c4033] outline-none transition-colors duration-300 focus:border-[#8b9d77] focus:bg-[#faf6f1]/80 focus:px-3"
              />
              <p className="mt-1 text-[13px] text-[#5c4033]/65">
                {placeRegion} ·{' '}
                <span className="tabular-nums">
                  {probeCoord.lat.toFixed(4)}°, {probeCoord.lon.toFixed(4)}°
                </span>
              </p>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleSubscribe}
                  className={
                    existingSub
                      ? 'handmade-btn-clay handmade-btn-sm flex-1'
                      : 'handmade-btn handmade-btn-sm flex-1'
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
                  className="handmade-btn-secondary handmade-btn-sm"
                >
                  <span>7日深度分析</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Elevation Calibration */}
            <div className="rounded-[24px] border border-[#e9e0d4] bg-[#ffffff] p-4">
              <div className="flex items-center justify-between text-[13px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#5c4033]">
                  <Mountain className="h-3.5 w-3.5 text-[#8b9d77]" />
                  观景台海拔校准
                </span>
                {forecast && (
                  <span className="tabular-nums text-[12px] text-[#5c4033]/62">
                    DEM {forecast.location.demElevationM}m · 落差 {forecast.location.prominenceM}m
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="number"
                  value={customElevInput}
                  onChange={(e) => setCustomElevInput(e.target.value)}
                  placeholder={
                    forecast
                      ? `默认 ${forecast.location.demElevationM}m`
                      : '可选：峰顶海拔 (m)'
                  }
                  className="rounded-input-compact flex-1 tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleApplyElevation}
                  className="handmade-btn-secondary handmade-btn-sm"
                >
                  应用
                </button>
              </div>
            </div>

            {/* Forecast summary */}
            {probeLoading ? (
              <div className="space-y-3 py-8 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#8b9d77]" />
                <p className="text-[14px] text-[#5c4033]/68">
                  正在并发拉取气压层与远端光路云量…
                </p>
              </div>
            ) : probeError ? (
              <div className="rounded-[22px] bg-[#d4a373]/22 p-4 text-[14px] text-[#5c4033]">
                {probeError}
              </div>
            ) : forecast && selectedDay ? (
              <>
                <div className="flex items-center justify-between rounded-[22px] border border-[#e9e0d4] bg-[#ffffff] px-4 py-3">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-editorial text-[26px] font-medium tabular-nums text-[#5c4033]">
                      {forecast.current.temperature.toFixed(1)}°C
                    </span>
                    <span className="text-[14px] text-[#5c4033]/72">
                      {describeWeatherCode(forecast.current.weatherCode)}
                    </span>
                  </div>
                  <div className="tabular-nums text-[13px] text-[#5c4033]/68">
                    湿 {forecast.current.relativeHumidity}% · 风{' '}
                    {forecast.current.windSpeed.toFixed(0)} km/h
                  </div>
                </div>

                {/* Day toggle */}
                <div className="flex items-center gap-1 rounded-full border border-[#e9e0d4] bg-[#ffffff] p-1">
                  {([0, 1] as Array<0 | 1>).map((idx) => {
                    const d = forecast.days[idx];
                    if (!d) return null;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setDayTab(idx)}
                        className={`organic-pill flex-1 cursor-pointer rounded-full py-1.5 text-[13px] font-medium ${
                          dayTab === idx
                            ? 'bg-[#5c4033] text-[#faf6f1]'
                            : 'text-[#5c4033]/72 hover:bg-[#8b9d77]/20 hover:text-[#5c4033]'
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
              <div className="border-t border-[#5c4033]/12 pt-4">
                <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-medium text-[#5c4033]/72">
                  <BookmarkCheck className="h-3.5 w-3.5 text-[#8b9d77]" />
                  <span>快速跳转已订阅 ({subscriptions.length})</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {subscriptions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handleSelectSubscription(loc)}
                      className={`organic-pill cursor-pointer rounded-full px-3 py-1 text-[13px] font-medium ${
                        existingSub?.id === loc.id
                          ? 'bg-[#5c4033] text-[#faf6f1]'
                          : 'bg-[#faf6f1]/80 text-[#5c4033] hover:bg-[#8b9d77]/22'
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
        <footer className="mt-auto flex shrink-0 justify-center px-6 pb-6">
          <GitHubLink />
        </footer>
      </aside>
    </div>
  );
}
