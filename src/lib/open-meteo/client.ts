import { destinationPoint, getSolarDayInfo, getSurroundingPoints } from '@/lib/astronomy/solar';
import type {
  GeocodingResult,
  PressureLevelHpa,
  WeatherModel,
} from '@/types/weather';

export const PRESSURE_LEVELS: PressureLevelHpa[] = [925, 850, 700, 600, 500];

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
    pm2_5: Array<number | null>;
    dust: Array<number | null>;
    aerosol_optical_depth: Array<number | null>;
  };
}

export interface OpenMeteoBundle {
  forecast: OpenMeteoForecastRaw;
  sunriseHorizon: {
    near120: OpenMeteoHorizonPointRaw | null;
    far240: OpenMeteoHorizonPointRaw | null;
    azimuthDeg: number;
  };
  sunsetHorizon: {
    near120: OpenMeteoHorizonPointRaw | null;
    far240: OpenMeteoHorizonPointRaw | null;
    azimuthDeg: number;
  };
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

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 12000): Promise<T> {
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

  // Approximate reference azimuths using tomorrow's solar day (shifted slightly for local longitude)
  const approxOffsetMin = Math.round(lon / 15) * 60;
  const refDate = new Date(Date.now() + 12 * 3600 * 1000);
  const solarRef = getSolarDayInfo(refDate, lat, lon, approxOffsetMin);

  const sr120 = destinationPoint(lat, lon, solarRef.sunriseAzimuthDeg, 120);
  const sr240 = destinationPoint(lat, lon, solarRef.sunriseAzimuthDeg, 240);
  const ss120 = destinationPoint(lat, lon, solarRef.sunsetAzimuthDeg, 120);
  const ss240 = destinationPoint(lat, lon, solarRef.sunsetAzimuthDeg, 240);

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
    latitude: [sr120, sr240, ss120, ss240].map((p) => p.lat.toFixed(3)).join(','),
    longitude: [sr120, sr240, ss120, ss240].map((p) => p.lon.toFixed(3)).join(','),
    hourly: HORIZON_HOURLY_VARS,
    timezone: 'auto',
    forecast_days: '7',
    models: model,
  });

  const aqParams = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: 'pm2_5,dust,aerosol_optical_depth',
    timezone: 'auto',
    forecast_days: '5',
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
    fetchJsonWithTimeout<OpenMeteoAirQualityRaw>(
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
  const dataNotes: string[] = [];

  if (model === 'ecmwf_ifs025') {
    dataNotes.push('ECMWF IFS 0.25° 缺少地表能见度/0°C层字段，已启用气压层与温露差物理推算');
  }

  let srNear: OpenMeteoHorizonPointRaw | null = null;
  let srFar: OpenMeteoHorizonPointRaw | null = null;
  let ssNear: OpenMeteoHorizonPointRaw | null = null;
  let ssFar: OpenMeteoHorizonPointRaw | null = null;

  if (horizonRes.status === 'fulfilled') {
    const arr = Array.isArray(horizonRes.value)
      ? horizonRes.value
      : [horizonRes.value];
    srNear = arr[0] ?? null;
    srFar = arr[1] ?? null;
    ssNear = arr[2] ?? null;
    ssFar = arr[3] ?? null;
  } else {
    dataNotes.push('远端 120/240km 光路采样暂不可用，朝晚霞已回退至本地云层评估');
  }

  const airQuality = aqRes.status === 'fulfilled' ? aqRes.value : null;
  if (!airQuality) {
    dataNotes.push('空气质量 AOD 接口暂不可用，通透度将基于能见度与相对湿度估算');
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
      near120: srNear,
      far240: srFar,
      azimuthDeg: solarRef.sunriseAzimuthDeg,
    },
    sunsetHorizon: {
      near120: ssNear,
      far240: ssFar,
      azimuthDeg: solarRef.sunsetAzimuthDeg,
    },
    airQuality,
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
