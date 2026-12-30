import { getSolarDayInfo } from '@/lib/astronomy/solar';
import {
  AOD_PATH_DISTANCES_KM,
  PATH_DISTANCES_KM,
  PRESSURE_LEVELS,
  type OpenMeteoBundle,
  type SolarPathBundle,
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
import { evaluateGlow, type CloudLayersFraction } from './glow';
import {
  clamp,
  estimateFreezingLevelM,
  estimateVisibilityM,
  formatHHMM,
  interpolateIsoHourly,
  shiftIsoMinutes,
} from './helpers';
import { evaluateRimeDay, evaluateRimeHourly, isRimeWetSubZero } from './rime';

/** Exact peak offset from kirklin/twilit: glow peaks ~10 min before sunrise / after sunset. */
const GLOW_PEAK_OFFSET_MINUTES = 10;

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

function shiftIsoDateTime(isoLocal: string, deltaMinutes: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(isoLocal);
  if (!m) return isoLocal;
  const ms =
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) +
    deltaMinutes * 60000;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function sampleGlowSection(params: {
  localTimes: string[];
  localLow: Array<number | null>;
  localMid: Array<number | null>;
  localHigh: Array<number | null>;
  localAod: { times: string[]; values: Array<number | null> } | null;
  path: SolarPathBundle;
  targetIso: string;
}): { section: CloudLayersFraction[]; aod: Array<number | null>; hasRemotePath: boolean } {
  const { localTimes, localLow, localMid, localHigh, localAod, path, targetIso } = params;

  const localSample: CloudLayersFraction = {
    low: clamp((interpolateIsoHourly(localTimes, localLow, targetIso) ?? 0) / 100, 0, 1),
    mid: clamp((interpolateIsoHourly(localTimes, localMid, targetIso) ?? 0) / 100, 0, 1),
    high: clamp((interpolateIsoHourly(localTimes, localHigh, targetIso) ?? 0) / 100, 0, 1),
  };

  let hasRemotePath = false;
  const section: CloudLayersFraction[] = [localSample];

  for (let i = 0; i < PATH_DISTANCES_KM.length - 1; i++) {
    const pt = path.cloudPoints[i];
    if (pt && pt.hourly?.time?.length) {
      hasRemotePath = true;
      section.push({
        low: clamp((interpolateIsoHourly(pt.hourly.time, pt.hourly.cloud_cover_low, targetIso) ?? 0) / 100, 0, 1),
        mid: clamp((interpolateIsoHourly(pt.hourly.time, pt.hourly.cloud_cover_mid, targetIso) ?? 0) / 100, 0, 1),
        high: clamp((interpolateIsoHourly(pt.hourly.time, pt.hourly.cloud_cover_high, targetIso) ?? 0) / 100, 0, 1),
      });
    } else {
      // Fallback to local cloud layers if remote ray point unavailable
      section.push(localSample);
    }
  }

  const aod: Array<number | null> = PATH_DISTANCES_KM.map((dist) => {
    if (dist === 0) {
      return localAod ? interpolateIsoHourly(localAod.times, localAod.values, targetIso) : null;
    }
    if ((AOD_PATH_DISTANCES_KM as readonly number[]).includes(dist)) {
      const aq = path.aodByDistanceKm[dist];
      if (aq && aq.hourly?.time?.length) {
        return interpolateIsoHourly(aq.hourly.time, aq.hourly.aerosol_optical_depth, targetIso);
      }
    }
    return null;
  });

  return { section, aod, hasRemotePath };
}

export function buildLocationForecast(
  bundle: OpenMeteoBundle,
  model: WeatherModel
): LocationForecastResponse {
  const { forecast, sunriseHorizon, sunsetHorizon, airQuality, terrain } = bundle;
  const h = forecast.hourly;
  const times = h.time ?? [];

  const localLowArr = (h.cloud_cover_low ?? []) as Array<number | null>;
  const localMidArr = (h.cloud_cover_mid ?? []) as Array<number | null>;
  const localHighArr = (h.cloud_cover_high ?? []) as Array<number | null>;
  const localPrecipArr = (h.precipitation ?? []) as Array<number | null>;

  const localAodSeries =
    airQuality?.hourly?.time?.length
      ? {
          times: airQuality.hourly.time,
          values: airQuality.hourly.aerosol_optical_depth,
        }
      : null;

  const aqMap = new Map<string, number>();
  if (localAodSeries) {
    localAodSeries.times.forEach((t, idx) => aqMap.set(t, idx));
  }

  // Rolling 48h precipitation prefix sum for yunhai Cloud Sea model
  const precipAll = times.map((_, idx) => numAt(localPrecipArr, idx, 0));
  const precipPrefix: number[] = [0];
  for (let i = 0; i < precipAll.length; i++) {
    precipPrefix.push(precipPrefix[i] + precipAll[i]);
  }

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
    const month = Number(time.slice(5, 7)) || 1;
    const temperature = numAt(h.temperature_2m, i, 0);
    const relativeHumidity = numAt(h.relative_humidity_2m, i, 60);
    const dewPoint = numAt(h.dew_point_2m, i, temperature - 4);
    const precipitation = precipAll[i];
    const precipRecent48hMm = precipPrefix[i] - precipPrefix[Math.max(0, i - 48)];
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
      month,
      temperatureC: temperature,
      dewPointC: dewPoint,
      relativeHumidity,
      cloudLow,
      cloudMid,
      visibilityM: visibility,
      precipitationMm: precipitation,
      precipRecent48hMm,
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

  const dayIndicesMap = new Map<string, number[]>();
  times.forEach((t, idx) => {
    const d = t.slice(0, 10);
    const list = dayIndicesMap.get(d);
    if (list) list.push(idx);
    else dayIndicesMap.set(d, [idx]);
  });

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

    // Evaluate twilit glow at exact peak moment (sunrise - 10m, sunset + 10m) using linear interpolation
    const srTargetIso = shiftIsoDateTime(sunriseIso, -GLOW_PEAK_OFFSET_MINUTES);
    const srSample = sampleGlowSection({
      localTimes: times,
      localLow: localLowArr,
      localMid: localMidArr,
      localHigh: localHighArr,
      localAod: localAodSeries,
      path: sunriseHorizon,
      targetIso: srTargetIso,
    });
    const srPrecip = interpolateIsoHourly(times, localPrecipArr, srTargetIso) ?? 0;

    const sunriseScore = evaluateGlow({
      type: 'sunrise',
      eventIso: sunriseIso,
      azimuthDeg: solarDay.sunriseAzimuthDeg || sunriseHorizon.azimuthDeg,
      section: srSample.section,
      aod: srSample.aod,
      precipitationMm: srPrecip,
      hasRemotePath: srSample.hasRemotePath,
    });
    // Ensure bestWindow reflects exact formatted HH:MM peak
    sunriseScore.bestWindow.peakTime = shiftIsoMinutes(sunriseIso, -GLOW_PEAK_OFFSET_MINUTES);

    const ssTargetIso = shiftIsoDateTime(sunsetIso, GLOW_PEAK_OFFSET_MINUTES);
    const ssSample = sampleGlowSection({
      localTimes: times,
      localLow: localLowArr,
      localMid: localMidArr,
      localHigh: localHighArr,
      localAod: localAodSeries,
      path: sunsetHorizon,
      targetIso: ssTargetIso,
    });
    const ssPrecip = interpolateIsoHourly(times, localPrecipArr, ssTargetIso) ?? 0;

    const sunsetScore = evaluateGlow({
      type: 'sunset',
      eventIso: sunsetIso,
      azimuthDeg: solarDay.sunsetAzimuthDeg || sunsetHorizon.azimuthDeg,
      section: ssSample.section,
      aod: ssSample.aod,
      precipitationMm: ssPrecip,
      hasRemotePath: ssSample.hasRemotePath,
    });
    sunsetScore.bestWindow.peakTime = shiftIsoMinutes(sunsetIso, GLOW_PEAK_OFFSET_MINUTES);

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
        peakProfile.length > 0 ? peakProfile : hourlyAll[idxs[0] ?? 0]?.pressureProfile ?? [],
    });
  }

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
