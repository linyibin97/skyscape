import { getSolarDayInfo } from '@/lib/astronomy/solar';
import {
  PRESSURE_LEVELS,
  type OpenMeteoBundle,
  type OpenMeteoHorizonPointRaw,
} from '@/lib/open-meteo/client';
import { LANDSCAPE_ORDER } from '@/lib/presets';
import type {
  DailyLandscapeForecast,
  HorizonProbSnapshot,
  HourlySeriesPoint,
  LandscapeType,
  LocationForecastResponse,
  LocationSummaryItem,
  PressureLevelPoint,
  WeatherModel,
} from '@/types/weather';
import { evaluateSeaOfCloudsDay, evaluateSeaOfCloudsHourly } from './cloud-sea';
import { evaluateGlow, type GlowCloudSample } from './glow';
import {
  estimateFreezingLevelM,
  estimateVisibilityM,
  findClosestHourIndex,
  formatHHMM,
} from './helpers';
import { evaluateRimeDay, evaluateRimeHourly, isRimeWetSubZero } from './rime';

function numAt(arr: Array<number | null> | string[] | undefined, idx: number, fallback = 0): number {
  if (!arr || idx < 0 || idx >= arr.length) return fallback;
  const v = arr[idx];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function nullableNumAt(arr: Array<number | null> | string[] | undefined, idx: number): number | null {
  if (!arr || idx < 0 || idx >= arr.length) return null;
  const v = arr[idx];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function sampleHorizonCloud(
  point: OpenMeteoHorizonPointRaw | null,
  targetIso: string
): GlowCloudSample | null {
  if (!point || !point.hourly?.time?.length) return null;
  const idx = findClosestHourIndex(point.hourly.time, targetIso);
  return {
    cloudLow: numAt(point.hourly.cloud_cover_low, idx, 0),
    cloudMid: numAt(point.hourly.cloud_cover_mid, idx, 0),
    cloudHigh: numAt(point.hourly.cloud_cover_high, idx, 0),
  };
}

export function buildLocationForecast(
  bundle: OpenMeteoBundle,
  model: WeatherModel
): LocationForecastResponse {
  const { forecast, sunriseHorizon, sunsetHorizon, airQuality, terrain } = bundle;
  const h = forecast.hourly;
  const times = h.time ?? [];

  // Map AQ timestamps for quick lookup (AQ covers 5 days, forecast covers 7 days)
  const aqMap = new Map<string, number>();
  if (airQuality?.hourly?.time) {
    airQuality.hourly.time.forEach((t, idx) => aqMap.set(t, idx));
  }

  // First pass: construct hourly base points and compute hourly Cloud Sea & Rime scores
  const hourlyAll: HourlySeriesPoint[] = [];
  const cloudSeaByIdx: Array<{
    hour: Parameters<typeof evaluateSeaOfCloudsHourly>[0];
    result: ReturnType<typeof evaluateSeaOfCloudsHourly>;
  }> = [];
  const rimeByIdx: Array<{
    hour: Parameters<typeof evaluateRimeHourly>[0];
    result: ReturnType<typeof evaluateRimeHourly>;
  }> = [];

  let consecutiveWetSubZero = 0;

  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    const temperature = numAt(h.temperature_2m, i, 0);
    const relativeHumidity = numAt(h.relative_humidity_2m, i, 60);
    const dewPoint = numAt(h.dew_point_2m, i, temperature - 4);
    const precipitation = numAt(h.precipitation, i, 0);
    const weatherCode = numAt(h.weather_code, i, 0);
    const cloudCover = numAt(h.cloud_cover, i, 0);
    const cloudLow = numAt(h.cloud_cover_low, i, 0);
    const cloudMid = numAt(h.cloud_cover_mid, i, 0);
    const cloudHigh = numAt(h.cloud_cover_high, i, 0);
    const windSpeed = numAt(h.wind_speed_10m, i, 0);
    const windDirection = numAt(h.wind_direction_10m, i, 0);
    const visibility = estimateVisibilityM(
      nullableNumAt(h.visibility, i),
      relativeHumidity,
      temperature,
      dewPoint,
      weatherCode
    );

    const pressureProfile: PressureLevelPoint[] = [];
    for (const p of PRESSURE_LEVELS) {
      const alt = nullableNumAt(h[`geopotential_height_${p}hPa`], i);
      const t = nullableNumAt(h[`temperature_${p}hPa`], i);
      const rh = nullableNumAt(h[`relative_humidity_${p}hPa`], i);
      const cc = nullableNumAt(h[`cloud_cover_${p}hPa`], i);
      if (alt !== null && t !== null && rh !== null) {
        pressureProfile.push({
          pressureHpa: p,
          altitudeM: Math.round(alt),
          temperatureC: Number(t.toFixed(1)),
          relativeHumidity: Math.round(rh),
          cloudCover: Math.round(cc ?? 0),
        });
      }
    }

    const freezingLevelM = estimateFreezingLevelM(
      nullableNumAt(h.freezing_level_height, i),
      pressureProfile,
      temperature,
      terrain.effectiveElevationM
    );

    const aqIdx = aqMap.get(time);
    const aod =
      aqIdx !== undefined && airQuality
        ? nullableNumAt(airQuality.hourly.aerosol_optical_depth, aqIdx)
        : null;

    const csHour = {
      time,
      temperatureC: temperature,
      dewPointC: dewPoint,
      relativeHumidity,
      cloudLow,
      precipitationMm: precipitation,
      windSpeedKmh: windSpeed,
      pressureProfile,
    };
    const csRes = evaluateSeaOfCloudsHourly(csHour, {
      effectiveElevationM: terrain.effectiveElevationM,
      valleyElevationM: terrain.valleyElevationM,
      prominenceM: terrain.prominenceM,
    });
    cloudSeaByIdx.push({ hour: csHour, result: csRes });

    const rHour = {
      time,
      temperatureC: temperature,
      dewPointC: dewPoint,
      relativeHumidity,
      visibilityM: visibility,
      weatherCode,
      windSpeedKmh: windSpeed,
      precipitationMm: precipitation,
    };
    if (isRimeWetSubZero(rHour)) {
      consecutiveWetSubZero += 1;
    } else {
      consecutiveWetSubZero = 0;
    }
    const rRes = evaluateRimeHourly(rHour, consecutiveWetSubZero);
    rimeByIdx.push({ hour: rHour, result: rRes });

    hourlyAll.push({
      time,
      temperature: Number(temperature.toFixed(1)),
      dewPoint: Number(dewPoint.toFixed(1)),
      relativeHumidity: Math.round(relativeHumidity),
      precipitation: Number(precipitation.toFixed(2)),
      weatherCode,
      cloudCover: Math.round(cloudCover),
      cloudLow: Math.round(cloudLow),
      cloudMid: Math.round(cloudMid),
      cloudHigh: Math.round(cloudHigh),
      visibility: Math.round(visibility),
      windSpeed: Number(windSpeed.toFixed(1)),
      windDirection: Math.round(windDirection),
      aod: aod !== null ? Number(aod.toFixed(3)) : null,
      seaOfCloudsProb: csRes.probability,
      rimeProb: rRes.probability,
      pressureProfile,
      freezingLevelM,
    });
  }

  // Group indices by date string (YYYY-MM-DD)
  const dayIndicesMap = new Map<string, number[]>();
  times.forEach((t, idx) => {
    const d = t.slice(0, 10);
    const list = dayIndicesMap.get(d);
    if (list) list.push(idx);
    else dayIndicesMap.set(d, [idx]);
  });

  // Build daily forecasts
  const utcOffsetMin = Math.round((forecast.utc_offset_seconds ?? 0) / 60);
  const daily = forecast.daily;
  const days: DailyLandscapeForecast[] = [];

  for (let dIdx = 0; dIdx < daily.time.length; dIdx++) {
    const dateStr = daily.time[dIdx];
    const sunriseIso = daily.sunrise[dIdx] ?? `${dateStr}T06:30`;
    const sunsetIso = daily.sunset[dIdx] ?? `${dateStr}T17:30`;
    const tempMin = Number(numAt(daily.temperature_2m_min, dIdx, 0).toFixed(1));
    const tempMax = Number(numAt(daily.temperature_2m_max, dIdx, 0).toFixed(1));
    const weatherCode = numAt(daily.weather_code, dIdx, 0);

    const solarDay = getSolarDayInfo(
      new Date(`${dateStr}T12:00:00Z`),
      forecast.latitude,
      forecast.longitude,
      utcOffsetMin
    );

    const srIdx = findClosestHourIndex(times, sunriseIso);
    const ssIdx = findClosestHourIndex(times, sunsetIso);

    const prev3hSum = (centerIdx: number) => {
      let sum = 0;
      for (let k = Math.max(0, centerIdx - 3); k < centerIdx; k++) {
        sum += hourlyAll[k]?.precipitation ?? 0;
      }
      return sum;
    };

    const srPoint = hourlyAll[srIdx] ?? hourlyAll[0];
    const sunriseScore = evaluateGlow({
      type: 'sunrise',
      eventIso: sunriseIso,
      azimuthDeg: solarDay.sunriseAzimuthDeg || sunriseHorizon.azimuthDeg,
      local: {
        cloudLow: srPoint.cloudLow,
        cloudMid: srPoint.cloudMid,
        cloudHigh: srPoint.cloudHigh,
      },
      horizon120: sampleHorizonCloud(sunriseHorizon.near120, sunriseIso),
      horizon240: sampleHorizonCloud(sunriseHorizon.far240, sunriseIso),
      aod: srPoint.aod,
      visibilityM: srPoint.visibility,
      relativeHumidity: srPoint.relativeHumidity,
      precipitationMm: srPoint.precipitation,
      prev3hPrecipMm: prev3hSum(srIdx),
    });

    const ssPoint = hourlyAll[ssIdx] ?? hourlyAll[0];
    const sunsetScore = evaluateGlow({
      type: 'sunset',
      eventIso: sunsetIso,
      azimuthDeg: solarDay.sunsetAzimuthDeg || sunsetHorizon.azimuthDeg,
      local: {
        cloudLow: ssPoint.cloudLow,
        cloudMid: ssPoint.cloudMid,
        cloudHigh: ssPoint.cloudHigh,
      },
      horizon120: sampleHorizonCloud(sunsetHorizon.near120, sunsetIso),
      horizon240: sampleHorizonCloud(sunsetHorizon.far240, sunsetIso),
      aod: ssPoint.aod,
      visibilityM: ssPoint.visibility,
      relativeHumidity: ssPoint.relativeHumidity,
      precipitationMm: ssPoint.precipitation,
      prev3hPrecipMm: prev3hSum(ssIdx),
    });

    const idxs = dayIndicesMap.get(dateStr) ?? [];
    const { score: seaOfCloudsScore, peakProfile } = evaluateSeaOfCloudsDay(
      idxs.map((i) => cloudSeaByIdx[i])
    );
    const rimeScore = evaluateRimeDay(idxs.map((i) => rimeByIdx[i]));

    days.push({
      date: dateStr,
      sunrise: formatHHMM(sunriseIso),
      sunset: formatHHMM(sunsetIso),
      sunriseAzimuthDeg: Math.round(solarDay.sunriseAzimuthDeg),
      sunsetAzimuthDeg: Math.round(solarDay.sunsetAzimuthDeg),
      tempMin,
      tempMax,
      weatherCode,
      scores: {
        sunrise: sunriseScore,
        sunset: sunsetScore,
        seaOfClouds: seaOfCloudsScore,
        rime: rimeScore,
      },
      peakPressureProfile:
        peakProfile.length > 0 ? peakProfile : srPoint?.pressureProfile ?? [],
    });
  }

  // Pick current hour closest to now in target timezone
  const currentIdx = findCurrentLocalHourIndex(times, forecast.utc_offset_seconds ?? 0);
  const curPoint = hourlyAll[currentIdx] ?? hourlyAll[0];
  const hourly72 = hourlyAll.slice(currentIdx, currentIdx + 72);

  return {
    location: {
      lat: forecast.latitude,
      lon: forecast.longitude,
      elevationM: terrain.effectiveElevationM,
      demElevationM: terrain.demElevationM,
      valleyElevationM: terrain.valleyElevationM,
      prominenceM: terrain.prominenceM,
      timezone: forecast.timezone,
      isCustomElevation: terrain.isCustomElevation,
    },
    model,
    fetchedAt: bundle.fetchedAt,
    dataNotes: bundle.dataNotes,
    current: {
      time: curPoint.time,
      temperature: curPoint.temperature,
      relativeHumidity: curPoint.relativeHumidity,
      windSpeed: curPoint.windSpeed,
      cloudCover: curPoint.cloudCover,
      weatherCode: curPoint.weatherCode,
      visibility: curPoint.visibility,
    },
    days,
    hourly72: hourly72.length >= 24 ? hourly72 : hourlyAll.slice(0, 72),
  };
}

function findCurrentLocalHourIndex(times: string[], utcOffsetSeconds: number): number {
  if (times.length === 0) return 0;
  const localNow = new Date(Date.now() + utcOffsetSeconds * 1000);
  const y = localNow.getUTCFullYear();
  const m = String(localNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(localNow.getUTCDate()).padStart(2, '0');
  const hh = String(localNow.getUTCHours()).padStart(2, '0');
  const targetPrefix = `${y}-${m}-${d}T${hh}`;
  const exactIdx = times.findIndex((t) => t.startsWith(targetPrefix));
  return exactIdx >= 0 ? exactIdx : 0;
}

function snapshotFromDay(day: DailyLandscapeForecast): HorizonProbSnapshot {
  let bestType: LandscapeType = 'sunrise';
  let bestProb = -1;
  for (const type of LANDSCAPE_ORDER) {
    const p = day.scores[type].probability;
    if (p > bestProb) {
      bestProb = p;
      bestType = type;
    }
  }
  const bestScore = day.scores[bestType];
  return {
    sunrise: day.scores.sunrise.probability,
    sunset: day.scores.sunset.probability,
    seaOfClouds: day.scores.seaOfClouds.probability,
    rime: day.scores.rime.probability,
    bestType,
    bestProb,
    bestDate: day.date,
    bestWindowLabel: `${bestScore.bestWindow.start}–${bestScore.bestWindow.end}`,
  };
}

function snapshotPeak3d(days: DailyLandscapeForecast[]): HorizonProbSnapshot {
  const slice = days.slice(0, 3);
  const maxByType: Record<LandscapeType, { prob: number; date: string; windowLabel: string }> = {
    sunrise: { prob: 0, date: '', windowLabel: '' },
    sunset: { prob: 0, date: '', windowLabel: '' },
    seaOfClouds: { prob: 0, date: '', windowLabel: '' },
    rime: { prob: 0, date: '', windowLabel: '' },
  };
  for (const day of slice) {
    for (const type of LANDSCAPE_ORDER) {
      const s = day.scores[type];
      if (s.probability >= maxByType[type].prob) {
        maxByType[type] = {
          prob: s.probability,
          date: day.date,
          windowLabel: `${s.bestWindow.start}–${s.bestWindow.end}`,
        };
      }
    }
  }
  let bestType: LandscapeType = 'sunrise';
  let bestProb = -1;
  for (const type of LANDSCAPE_ORDER) {
    if (maxByType[type].prob > bestProb) {
      bestProb = maxByType[type].prob;
      bestType = type;
    }
  }
  return {
    sunrise: maxByType.sunrise.prob,
    sunset: maxByType.sunset.prob,
    seaOfClouds: maxByType.seaOfClouds.prob,
    rime: maxByType.rime.prob,
    bestType,
    bestProb,
    bestDate: maxByType[bestType].date,
    bestWindowLabel: maxByType[bestType].windowLabel,
  };
}

export function summarizeForecast(
  id: string,
  forecast: LocationForecastResponse
): LocationSummaryItem {
  const today = forecast.days[0] ? snapshotFromDay(forecast.days[0]) : snapshotPeak3d(forecast.days);
  const tomorrow = forecast.days[1] ? snapshotFromDay(forecast.days[1]) : today;
  const peak3d = snapshotPeak3d(forecast.days);

  return {
    id,
    lat: forecast.location.lat,
    lon: forecast.location.lon,
    elevationM: forecast.location.elevationM,
    prominenceM: forecast.location.prominenceM,
    model: forecast.model,
    fetchedAt: forecast.fetchedAt,
    current: forecast.current,
    today,
    tomorrow,
    peak3d,
    bestAlert:
      peak3d.bestProb >= 65
        ? {
            type: peak3d.bestType,
            probability: peak3d.bestProb,
            date: peak3d.bestDate,
            windowLabel: peak3d.bestWindowLabel,
          }
        : null,
  };
}
