import { destinationPoint, getSolarDayInfo, getSurroundingPoints } from '@/lib/astronomy/solar';
import type {
  GeocodingResult,
  PressureLevelHpa,
  WeatherModel,
} from '@/types/weather';

export const PRESSURE_LEVELS: PressureLevelHpa[] = [925, 850, 700, 600, 500];

/**
 * Sampled distances along the sun's azimuth (km), following kirklin/twilit (MIT).
 * Index 0 is always the observer location itself.
 */
export const PATH_DISTANCES_KM = [0, 25, 50, 100, 150, 200, 300, 400] as const;
export const AOD_PATH_DISTANCES_KM = [0, 50, 100, 150, 200, 300] as const;

const SURFACE_HOURLY_VARS = [
  'temperature_2m',
  'relative_humidity_2m',
  'dew_point_2m',
  'precipitation',
  'weather_code',
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'visibility',
  'wind_speed_10m',
  'wind_direction_10m',
  'freezing_level_height',
  'boundary_layer_height',
].join(',');

const PRESSURE_HOURLY_VARS = PRESSURE_LEVELS.flatMap((p) => [
  `temperature_${p}hPa`,
  `relative_humidity_${p}hPa`,
  `geopotential_height_${p}hPa`,
  `cloud_cover_${p}hPa`,
]).join(',');

const HORIZON_HOURLY_VARS = [
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
].join(',');

const DAILY_VARS = [
  'sunrise',
  'sunset',
  'temperature_2m_max',
  'temperature_2m_min',
  'weather_code',
].join(',');

export interface OpenMeteoHourlyRaw {
  time: string[];
  [key: string]: Array<number | null> | string[];
}

export interface OpenMeteoDailyRaw {
  time: string[];
  sunrise: string[];
  sunset: string[];
  temperature_2m_max: Array<number | null>;
  temperature_2m_min: Array<number | null>;
  weather_code: Array<number | null>;
}

export interface OpenMeteoForecastRaw {
  latitude: number;
  longitude: number;
  elevation: number;
  timezone: string;
  utc_offset_seconds: number;
  hourly: OpenMeteoHourlyRaw;
  daily: OpenMeteoDailyRaw;
}

export interface OpenMeteoHorizonPointRaw {
  hourly: {
    time: string[];
    cloud_cover: Array<number | null>;
    cloud_cover_low: Array<number | null>;
    cloud_cover_mid: Array<number | null>;
    cloud_cover_high: Array<number | null>;
  };
}

export interface OpenMeteoAirQualityRaw {
  hourly: {
    time: string[];
    pm2_5?: Array<number | null>;
    dust?: Array<number | null>;
    aerosol_optical_depth: Array<number | null>;
  };
}

export interface SolarPathBundle {
  /** Points corresponding to PATH_DISTANCES_KM.slice(1) (25..400 km). */
  cloudPoints: Array<OpenMeteoHorizonPointRaw | null>;
  /** Map from distance km (e.g., 50, 100, 150, 200, 300) to AQ series. */
  aodByDistanceKm: Record<number, OpenMeteoAirQualityRaw | null>;
  azimuthDeg: number;
}

export interface OpenMeteoBundle {
  forecast: OpenMeteoForecastRaw;
  sunriseHorizon: SolarPathBundle;
  sunsetHorizon: SolarPathBundle;
  /** Local air quality series at distance 0 km. */
  airQuality: OpenMeteoAirQualityRaw | null;
  terrain: {
    demElevationM: number;
    valleyElevationM: number;
    effectiveElevationM: number;
    prominenceM: number;
    isCustomElevation: boolean;
  };
  dataNotes: string[];
  fetchedAt: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const bundleCache = new Map<string, CacheEntry<OpenMeteoBundle>>();
const reverseCache = new Map<string, CacheEntry<{ name: string; region: string }>>();

function setCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs = CACHE_TTL_MS) {
  if (map.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 14000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export async function fetchOpenMeteoBundle(
  lat: number,
  lon: number,
  model: WeatherModel = 'best_match',
  customElevation?: number
): Promise<OpenMeteoBundle> {
  const roundedElev =
    customElevation !== undefined && Number.isFinite(customElevation)
      ? Math.round(customElevation)
      : 'auto';
  const cacheKey = `${lat.toFixed(3)}:${lon.toFixed(3)}:${model}:${roundedElev}`;
  const cached = getCache(bundleCache, cacheKey);
  if (cached) return cached;

  const approxOffsetMin = Math.round(lon / 15) * 60;
  const refDate = new Date(Date.now() + 12 * 3600 * 1000);
  const solarRef = getSolarDayInfo(refDate, lat, lon, approxOffsetMin);

  // Build 7 non-origin ray points each for sunrise and sunset (25..400 km, following kirklin/twilit)
  const pathDistances = PATH_DISTANCES_KM.slice(1);
  const srPoints = pathDistances.map((d) => destinationPoint(lat, lon, solarRef.sunriseAzimuthDeg, d));
  const ssPoints = pathDistances.map((d) => destinationPoint(lat, lon, solarRef.sunsetAzimuthDeg, d));
  const allHorizonPoints = [...srPoints, ...ssPoints]; // 14 points in 1 batched request

  // Build AQ batch: index 0 = origin, followed by AOD_PATH_DISTANCES_KM.slice(1) (50..300 km) for sr & ss
  const aodFarDistances = AOD_PATH_DISTANCES_KM.slice(1);
  const srAodPoints = aodFarDistances.map((d) => destinationPoint(lat, lon, solarRef.sunriseAzimuthDeg, d));
  const ssAodPoints = aodFarDistances.map((d) => destinationPoint(lat, lon, solarRef.sunsetAzimuthDeg, d));
  const allAqPoints = [{ lat, lon }, ...srAodPoints, ...ssAodPoints]; // 11 points in 1 batched request

  const surrounding = getSurroundingPoints(lat, lon, 8);
  const elevCoords = [{ lat, lon }, ...surrounding];

  const forecastParams = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: `${SURFACE_HOURLY_VARS},${PRESSURE_HOURLY_VARS}`,
    daily: DAILY_VARS,
    timezone: 'auto',
    forecast_days: '7',
    models: model,
  });
  if (typeof roundedElev === 'number') {
    forecastParams.set('elevation', String(roundedElev));
  }

  const horizonParams = new URLSearchParams({
    latitude: allHorizonPoints.map((p) => p.lat.toFixed(2)).join(','),
    longitude: allHorizonPoints.map((p) => p.lon.toFixed(2)).join(','),
    hourly: HORIZON_HOURLY_VARS,
    timezone: 'auto',
    forecast_days: '7',
    models: model,
  });

  const aqParams = new URLSearchParams({
    latitude: allAqPoints.map((p) => p.lat.toFixed(2)).join(','),
    longitude: allAqPoints.map((p) => p.lon.toFixed(2)).join(','),
    hourly: 'aerosol_optical_depth',
    domains: 'cams_global',
    timezone: 'auto',
    forecast_days: '7',
  });

  const elevParams = new URLSearchParams({
    latitude: elevCoords.map((p) => p.lat.toFixed(4)).join(','),
    longitude: elevCoords.map((p) => p.lon.toFixed(4)).join(','),
  });

  const [forecastRes, horizonRes, aqRes, elevRes] = await Promise.allSettled([
    fetchJsonWithTimeout<OpenMeteoForecastRaw>(
      `https://api.open-meteo.com/v1/forecast?${forecastParams.toString()}`
    ),
    fetchJsonWithTimeout<OpenMeteoHorizonPointRaw | OpenMeteoHorizonPointRaw[]>(
      `https://api.open-meteo.com/v1/forecast?${horizonParams.toString()}`
    ),
    fetchJsonWithTimeout<OpenMeteoAirQualityRaw | OpenMeteoAirQualityRaw[]>(
      `https://air-quality-api.open-meteo.com/v1/air-quality?${aqParams.toString()}`
    ),
    fetchJsonWithTimeout<{ elevation: number[] }>(
      `https://api.open-meteo.com/v1/elevation?${elevParams.toString()}`
    ),
  ]);

  if (forecastRes.status !== 'fulfilled') {
    throw new Error(
      `Open-Meteo 气象数据拉取失败: ${forecastRes.reason instanceof Error ? forecastRes.reason.message : String(forecastRes.reason)}`
    );
  }

  const forecast = forecastRes.value;
  const dataNotes: string[] = [
    '朝晚霞采用 kirklin/twilit (MIT) 8 点太阳光路模型 (0–400km)',
    '云海采用 TIMtechnology/yunhai (MIT) 垂直场/逆温/形态分类规则',
  ];

  if (model === 'ecmwf_ifs025') {
    dataNotes.push('ECMWF IFS 0.25° 缺少地表能见度/0°C层字段，已启用物理推算');
  }

  let srCloudPoints: Array<OpenMeteoHorizonPointRaw | null> = Array(pathDistances.length).fill(null);
  let ssCloudPoints: Array<OpenMeteoHorizonPointRaw | null> = Array(pathDistances.length).fill(null);

  if (horizonRes.status === 'fulfilled') {
    const arr = Array.isArray(horizonRes.value) ? horizonRes.value : [horizonRes.value];
    srCloudPoints = pathDistances.map((_, i) => arr[i] ?? null);
    ssCloudPoints = pathDistances.map((_, i) => arr[pathDistances.length + i] ?? null);
  } else {
    dataNotes.push('远端 25–400km 光路采样暂不可用，朝晚霞已回退至本地云层估算');
  }

  let localAq: OpenMeteoAirQualityRaw | null = null;
  const srAodByDist: Record<number, OpenMeteoAirQualityRaw | null> = {};
  const ssAodByDist: Record<number, OpenMeteoAirQualityRaw | null> = {};

  if (aqRes.status === 'fulfilled') {
    const arr = Array.isArray(aqRes.value) ? aqRes.value : [aqRes.value];
    localAq = arr[0] ?? null;
    aodFarDistances.forEach((dist, i) => {
      srAodByDist[dist] = arr[1 + i] ?? null;
      ssAodByDist[dist] = arr[1 + aodFarDistances.length + i] ?? null;
    });
  } else {
    dataNotes.push('CAMS 气溶胶 AOD 接口暂不可用，按中性通透度处理');
  }

  let demElevationM = Math.round(forecast.elevation ?? 0);
  let valleyElevationM = Math.max(0, demElevationM - 100);

  if (elevRes.status === 'fulfilled' && Array.isArray(elevRes.value.elevation) && elevRes.value.elevation.length > 0) {
    const [centerElev, ...surroundElevs] = elevRes.value.elevation;
    if (typeof centerElev === 'number' && Number.isFinite(centerElev)) {
      demElevationM = Math.round(centerElev);
    }
    const validSurround = surroundElevs.filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    if (validSurround.length > 0) {
      valleyElevationM = Math.round(percentile(validSurround, 0.25));
    }
  } else {
    dataNotes.push('周边 8km 高程采样暂不可用，云海地形落差使用默认值估算');
  }

  const isCustomElevation = typeof roundedElev === 'number';
  const effectiveElevationM = isCustomElevation ? roundedElev : demElevationM;
  const prominenceM = Math.max(0, Math.round(effectiveElevationM - valleyElevationM));

  const bundle: OpenMeteoBundle = {
    forecast,
    sunriseHorizon: {
      cloudPoints: srCloudPoints,
      aodByDistanceKm: srAodByDist,
      azimuthDeg: solarRef.sunriseAzimuthDeg,
    },
    sunsetHorizon: {
      cloudPoints: ssCloudPoints,
      aodByDistanceKm: ssAodByDist,
      azimuthDeg: solarRef.sunsetAzimuthDeg,
    },
    airQuality: localAq,
    terrain: {
      demElevationM,
      valleyElevationM,
      effectiveElevationM,
      prominenceM,
      isCustomElevation,
    },
    dataNotes,
    fetchedAt: new Date().toISOString(),
  };

  setCache(bundleCache, cacheKey, bundle);
  return bundle;
}

export async function searchLocations(query: string): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    name: trimmed,
    count: '8',
    language: 'zh',
    format: 'json',
  });

  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      id: number;
      name: string;
      latitude: number;
      longitude: number;
      elevation?: number;
      admin1?: string;
      admin2?: string;
      country?: string;
    }>;
  }>(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`, undefined, 8000);

  if (!data.results || data.results.length === 0) return [];

  return data.results.map((item) => ({
    id: `geo-${item.id}`,
    name: item.name,
    region: [item.admin1, item.admin2].filter(Boolean).join(' · '),
    country: item.country ?? '',
    lat: item.latitude,
    lon: item.longitude,
    elevation: item.elevation,
  }));
}

export async function reverseGeocode(
  lat: number,
  lon: number
): Promise<{ name: string; region: string }> {
  const cacheKey = `${lat.toFixed(3)}:${lon.toFixed(3)}`;
  const cached = getCache(reverseCache, cacheKey);
  if (cached) return cached;

  const fallback = {
    name: `选点 (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
    region: '自定义坐标',
  };

  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: lat.toFixed(5),
      lon: lon.toFixed(5),
      zoom: '13',
      'accept-language': 'zh-CN',
    });
    const data = await fetchJsonWithTimeout<{
      name?: string;
      display_name?: string;
      address?: Record<string, string>;
    }>(
      `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
      {
        headers: {
          'User-Agent': 'SkyScape-WeatherApp/1.0 (https://github.com/linyibin97/skyscape)',
        },
      },
      6000
    );

    const addr = data.address ?? {};
    const primaryName =
      data.name ||
      addr.tourism ||
      addr.natural ||
      addr.peak ||
      addr.village ||
      addr.town ||
      addr.suburb ||
      addr.county ||
      addr.city ||
      data.display_name?.split(',')[0] ||
      fallback.name;

    const regionParts = [addr.state || addr.province, addr.city || addr.county]
      .filter(Boolean)
      .filter((part, idx, arr) => arr.indexOf(part) === idx && part !== primaryName);

    const result = {
      name: primaryName,
      region: regionParts.join(' · ') || addr.country || '未知区域',
    };
    setCache(reverseCache, cacheKey, result, 60 * 60 * 1000);
    return result;
  } catch {
    return fallback;
  }
}
