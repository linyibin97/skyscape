import { destinationPoint } from '@/lib/astronomy/solar';
import {
  chinaTime,
  geometry,
  MODELS,
  PHASES,
  type Model,
  type Mountain,
  type Phase,
  type SiteForecast,
} from './catalog';
import { lightWindow } from './solar';
import { PRESSURES, RAY_KM, combine, evaluateModel, type Grid } from './ensemble';

const models = Object.keys(MODELS) as Model[];
const DAY = 86400000;
const HOUR = 3600000;
const pointsAt = (mountain: Mountain, azimuth: number) =>
  RAY_KM.map((d) => destinationPoint(mountain.lat, mountain.lon, azimuth, d));

// Open-Meteo may return HTTP 429 when all four mountains request both models together.
let active = 0;
const waiting: (() => void)[] = [];
async function request(points: { lat: number; lon: number }[], model: Model) {
  if (active >= 4) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    if (Date.now() < (shared.skyQuotaReset ?? 0)) throw new Error('Open-Meteo quota exhausted');
    return await fetchGrids(points, model);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

async function fetchGrids(points: { lat: number; lon: number }[], model: Model) {
  const vars = [
    'precipitation',
    ...PRESSURES.flatMap((p) => [
      'relative_humidity_' + p + 'hPa',
      'geopotential_height_' + p + 'hPa',
    ]),
    ...(model === 'gfs_seamless'
      ? ['cloud_cover', 'visibility']
      : ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high']),
  ];
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(5)).join(','),
    longitude: points.map((p) => p.lon.toFixed(5)).join(','),
    timezone: 'Asia/Shanghai',
    hourly: vars.join(','),
    models: model,
    forecast_days: '7',
  });
  const res = await fetch('https://ensemble-api.open-meteo.com/v1/ensemble?' + params, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    if (res.status === 429) {
      const { reason } = await res.json().catch(() => ({}));
      const interval = /hourly/i.test(reason) ? HOUR : /daily/i.test(reason) ? DAY : 0;
      if (interval) shared.skyQuotaReset = (Math.floor(Date.now() / interval) + 1) * interval;
    }
    throw new Error('Open-Meteo ensemble HTTP ' + res.status);
  }
  const data: Grid[] = await res.json();
  if (!Array.isArray(data) || data.length !== points.length)
    throw new Error('Unexpected ensemble response');
  return data;
}

async function calculate(mountain: Mountain, today: string): Promise<SiteForecast[]> {
  const dates = Array.from({ length: 7 }, (_, i) =>
    chinaTime(Date.parse(today + 'T00:00:00+08:00') + i * DAY).slice(0, 10),
  );
  const plans = mountain.sites.map((site) => ({
    site,
    days: dates.map((date) => ({
      date,
      sunrise: lightWindow(site, date, 'sunrise'),
      sunset: lightWindow(site, date, 'sunset'),
    })),
  }));
  // A single multi-coordinate request per mountain and model shares the peak and sun rays.
  const points = [
    mountain,
    ...mountain.sites.flatMap((site) => {
      const { bearing, distance } = geometry(site);
      return [site, destinationPoint(site.lat, site.lon, bearing, distance / 2)];
    }),
  ];
  const rays: Partial<Record<Phase, number>> = {};
  for (const phase of PHASES) {
    const suns = plans
      .flatMap((plan) => plan.days.map((d) => d[phase].sun))
      .filter((s) => s !== null);
    if (!suns.length) continue;
    rays[phase] = points.length;
    points.push(...pointsAt(mountain, suns.reduce((sum, s) => sum + s.azimuth, 0) / suns.length));
  }
  const results = await Promise.allSettled(models.map((model) => request(points, model)));
  results.forEach((r, i) => {
    if (r.status === 'rejected')
      console.warn(
        mountain.id,
        models[i],
        r.reason instanceof Error ? r.reason.message : 'unavailable',
      );
  });
  const rateLimited = results.some(
    (r) => r.status === 'rejected' && /429|quota/.test(r.reason?.message),
  );
  return plans.map(({ site, days }, i) => ({
    site,
    rateLimited,
    fetchedAt: new Date().toISOString(),
    days: days.map((day) => {
      function score(phase: Phase) {
        const { session, sun } = day[phase];
        if (!sun) return session;
        const offset = rays[phase]!;
        const values = results.map((response, j) => {
          const grids = response.status === 'fulfilled' ? response.value : [];
          const ray = grids.slice(offset, offset + RAY_KM.length);
          const track = {
            peak: grids[0],
            observer: grids[1 + 2 * i],
            midpoint: grids[2 + 2 * i],
            ray,
          };
          const ready =
            ray.length === RAY_KM.length &&
            [track.peak, track.observer, track.midpoint, ...ray].every(
              (g) => g?.hourly?.time?.[0] === today + 'T00:00',
            );
          return evaluateModel(
            models[j],
            ready ? track : undefined,
            sun.instant,
            mountain.elevation,
            site.elevation,
            sun.altitude,
          );
        });
        return combine(session, values);
      }
      return { date: day.date, sunrise: score('sunrise'), sunset: score('sunset') };
    }),
  }));
}

type Cached = { date: string; expires: number; pending: Promise<SiteForecast[]> };
const shared = globalThis as typeof globalThis & {
  skyMountainCache?: Map<string, Cached>;
  skyQuotaReset?: number;
};
const cache: Map<string, Cached> = (shared.skyMountainCache ??= new Map<string, Cached>());

// Cache only calculated summaries, never the large raw ensemble arrays.
export function mountainForecast(mountain: Mountain, now = Date.now()) {
  const today = chinaTime(now).slice(0, 10);
  const hit = cache.get(mountain.id);
  if (hit && hit.expires > now && hit.date === today) return hit.pending;
  const pending = calculate(mountain, today);
  const entry = { date: today, expires: now + HOUR, pending };
  cache.set(mountain.id, entry);
  pending.then(
    (sites) => {
      if (
        sites.some((s) =>
          s.days.some((d) => PHASES.some((p) => d[p].models.some((m) => m.probability === null))),
        )
      )
        entry.expires = Math.max(now + 5 * 60000, shared.skyQuotaReset ?? 0);
    },
    () => {
      if (cache.get(mountain.id) === entry) cache.delete(mountain.id);
    },
  );
  return pending;
}

// Do not let a shared cache serve yesterday's first day or outlive the in-process entry.
export function responseHeaders(mountains: Mountain[]) {
  const now = Date.now();
  const tomorrow = Date.parse(chinaTime(now).slice(0, 10) + 'T00:00:00+08:00') + DAY;
  const expires = Math.min(tomorrow, ...mountains.map((m) => cache.get(m.id)?.expires ?? now));
  return {
    'Cache-Control':
      'public, max-age=0, s-maxage=' + Math.max(0, Math.floor((expires - now) / 1000)),
  };
}
