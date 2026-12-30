import type { FactorStatus, PressureLevelPoint } from '@/types/weather';

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Smooth trapezoidal response curve:
 * - returns 1.0 within [idealMin, idealMax]
 * - linearly decays to 0.0 between zeroMin..idealMin and idealMax..zeroMax
 * - returns 0.0 outside [zeroMin, zeroMax]
 */
export function trapezoidRatio(
  val: number,
  zeroMin: number,
  idealMin: number,
  idealMax: number,
  zeroMax: number
): number {
  if (!Number.isFinite(val)) return 0;
  if (val >= idealMin && val <= idealMax) return 1;
  if (val <= zeroMin || val >= zeroMax) return 0;
  if (val < idealMin) {
    return (val - zeroMin) / Math.max(1e-6, idealMin - zeroMin);
  }
  return (zeroMax - val) / Math.max(1e-6, zeroMax - idealMax);
}

/**
 * Bell scoring helper adapted from TIMtechnology/yunhai (MIT).
 */
export function bellScore(value: number, ideal: number, width: number): number {
  const distance = Math.abs(value - ideal);
  return clamp(1.0 - distance / Math.max(1e-6, width), 0, 1);
}

/**
 * Range scoring helper adapted from TIMtechnology/yunhai (MIT).
 */
export function rangeScore(value: number, low: number, high: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value >= low && value <= high) return 1.0;
  if (value < low) return clamp(1.0 - (low - value) / Math.max(low, 1), 0, 1);
  return clamp(1.0 - (value - high) / Math.max(100 - high, 1), 0, 1);
}

/**
 * Lifting condensation level (cloud base height AGL in meters),
 * adapted from TIMtechnology/yunhai (MIT).
 */
export function estimateCloudBaseM(tempC: number, dewPointC: number): number {
  const spread = Math.max(tempC - dewPointC, 0.1);
  return spread * 125.0;
}

/**
 * Linear interpolation of a local ISO hourly series at `targetIso`,
 * adapted from kirklin/twilit `valueAt` (MIT).
 */
export function interpolateIsoHourly(
  times: readonly string[],
  values: readonly (number | null | undefined)[],
  targetIso: string
): number | null {
  if (times.length === 0) return null;
  const toMinutes = (iso: string): number => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
    if (!m) return Number.NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) / 60000;
  };
  const target = toMinutes(targetIso);
  if (!Number.isFinite(target)) return null;

  const first = toMinutes(times[0]);
  const last = toMinutes(times[times.length - 1]);
  if (target < first || target > last) return null;

  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (toMinutes(times[mid]) <= target) lo = mid;
    else hi = mid;
  }

  const tLo = toMinutes(times[lo]);
  const tHi = toMinutes(times[hi]);
  const vLo = values[lo] ?? null;
  const vHi = values[hi] ?? null;
  if (target === tLo) return typeof vLo === 'number' && Number.isFinite(vLo) ? vLo : null;
  if (target === tHi) return typeof vHi === 'number' && Number.isFinite(vHi) ? vHi : null;
  if (vLo === null || vHi === null || !Number.isFinite(vLo) || !Number.isFinite(vHi)) {
    return typeof vLo === 'number' && Number.isFinite(vLo)
      ? vLo
      : typeof vHi === 'number' && Number.isFinite(vHi)
        ? vHi
        : null;
  }
  return vLo + ((vHi - vLo) * (target - tLo)) / Math.max(1e-6, tHi - tLo);
}

export function statusFromRatio(ratio: number): FactorStatus {
  if (ratio >= 0.68) return 'good';
  if (ratio >= 0.38) return 'warn';
  return 'bad';
}

export function formatHHMM(isoLocal: string): string {
  // Open-Meteo returns local ISO strings like "2026-12-29T06:58"
  const parts = isoLocal.split('T');
  if (parts.length < 2) return isoLocal;
  return parts[1].slice(0, 5);
}

export function shiftIsoMinutes(isoLocal: string, deltaMinutes: number): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(isoLocal);
  if (!m) return formatHHMM(isoLocal);
  const hour = Number(m[2]);
  const minute = Number(m[3]);
  const total = ((hour * 60 + minute + deltaMinutes) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseLocalMinutes(isoLocal: string): number {
  const m = /T(\d{2}):(\d{2})/.exec(isoLocal);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function findClosestHourIndex(times: string[], targetIso: string): number {
  if (times.length === 0) return -1;
  const targetDate = targetIso.slice(0, 10);
  const targetMin = parseLocalMinutes(targetIso);

  let bestIdx = 0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t.slice(0, 10) !== targetDate) continue;
    const diff = Math.abs(parseLocalMinutes(t) - targetMin);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  if (bestDiff === Number.POSITIVE_INFINITY) {
    // Fallback global string comparison
    const targetMs = Date.parse(targetIso);
    for (let i = 0; i < times.length; i++) {
      const diff = Math.abs(Date.parse(times[i]) - targetMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
  }

  return bestIdx;
}

/**
 * Null-safe visibility estimator for models like ecmwf_ifs025 that return null for visibility.
 */
export function estimateVisibilityM(
  rawVisibility: number | null | undefined,
  rh: number,
  tempC: number,
  dewPointC: number,
  weatherCode: number
): number {
  if (typeof rawVisibility === 'number' && Number.isFinite(rawVisibility) && rawVisibility >= 0) {
    return rawVisibility;
  }
  if (weatherCode === 45 || weatherCode === 48) return 450;
  const spread = Math.max(0, tempC - dewPointC);
  if (rh >= 98 && spread <= 0.4) return 800;
  if (rh >= 95 && spread <= 1.0) return 2200;
  if (rh >= 90 && spread <= 2.0) return 6000;
  if (rh >= 80) return 12000;
  return 22000;
}

/**
 * Null-safe 0°C freezing level estimator by linearly interpolating pressure levels.
 */
export function estimateFreezingLevelM(
  rawFreezingLevel: number | null | undefined,
  profile: PressureLevelPoint[],
  surfaceTempC: number,
  surfaceElevationM: number
): number | null {
  if (typeof rawFreezingLevel === 'number' && Number.isFinite(rawFreezingLevel)) {
    return Math.round(rawFreezingLevel);
  }
  const sorted = [...profile].sort((a, b) => a.altitudeM - b.altitudeM);
  for (let i = 0; i < sorted.length - 1; i++) {
    const lo = sorted[i];
    const hi = sorted[i + 1];
    if (lo.temperatureC >= 0 && hi.temperatureC <= 0 && lo.temperatureC !== hi.temperatureC) {
      const t = lo.temperatureC / (lo.temperatureC - hi.temperatureC);
      return Math.round(lo.altitudeM + t * (hi.altitudeM - lo.altitudeM));
    }
  }
  if (surfaceTempC <= 0) {
    return Math.max(0, Math.round(surfaceElevationM + surfaceTempC * 155));
  }
  return Math.round(surfaceElevationM + surfaceTempC * 155);
}

/**
 * Interpolate a pressure-level variable (RH or temperature) at a target altitude in meters.
 */
export function interpolateProfileAtAltitude(
  profile: PressureLevelPoint[],
  altitudeM: number,
  fallbackTempC: number,
  fallbackRh: number
): { temperatureC: number; relativeHumidity: number; inRange: boolean } {
  const sorted = [...profile].sort((a, b) => a.altitudeM - b.altitudeM);
  if (sorted.length === 0) {
    return { temperatureC: fallbackTempC, relativeHumidity: fallbackRh, inRange: false };
  }
  if (altitudeM <= sorted[0].altitudeM) {
    return {
      temperatureC: sorted[0].temperatureC,
      relativeHumidity: sorted[0].relativeHumidity,
      inRange: false,
    };
  }
  if (altitudeM >= sorted[sorted.length - 1].altitudeM) {
    const top = sorted[sorted.length - 1];
    return {
      temperatureC: top.temperatureC,
      relativeHumidity: top.relativeHumidity,
      inRange: false,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const lo = sorted[i];
    const hi = sorted[i + 1];
    if (altitudeM >= lo.altitudeM && altitudeM <= hi.altitudeM) {
      const span = Math.max(1, hi.altitudeM - lo.altitudeM);
      const frac = (altitudeM - lo.altitudeM) / span;
      return {
        temperatureC: lo.temperatureC + (hi.temperatureC - lo.temperatureC) * frac,
        relativeHumidity: lo.relativeHumidity + (hi.relativeHumidity - lo.relativeHumidity) * frac,
        inRange: true,
      };
    }
  }
  return { temperatureC: fallbackTempC, relativeHumidity: fallbackRh, inRange: false };
}
