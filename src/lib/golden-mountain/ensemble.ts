import { MODELS, type Model, type Factors, type ModelResult, type Session } from './catalog';

export const LIMITS = { humidity: 90, cloud: 60, precipitation: 0.2, coverage: 0.8 };
export const PRESSURES = [700, 600, 500, 400, 300];
export interface Grid {
  hourly: { time: string[] } & Record<string, (number | null)[] | string[]>;
}
export interface Track {
  peak: Grid;
  observer: Grid;
  midpoint: Grid;
  ray: Grid[];
}
type Sample = (grid: Grid, field: string) => number | null;

function memberSample(hour: number, member: number): Sample {
  const suffix = member ? '_member' + String(member).padStart(2, '0') : '';
  return (grid, field) => {
    const series = grid.hourly[field + suffix];
    // Open-Meteo precipitation describes the preceding hour.
    const i = field === 'precipitation' ? Math.ceil(hour) : Math.floor(hour);
    const a = series?.[i],
      b = series?.[Math.ceil(hour)];
    if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a + b)) return null;
    return a + (b - a) * (hour - i);
  };
}

function humidityAt(read: Sample, grid: Grid, height: number) {
  let prev: { z: number; rh: number } | null = null;
  for (const p of PRESSURES) {
    const z = read(grid, 'geopotential_height_' + p + 'hPa');
    const rh = read(grid, 'relative_humidity_' + p + 'hPa');
    if (z === null || rh === null) return null;
    if (height <= z) {
      if (!prev) return rh; // nearest level for a low ray or lower valley
      return prev.rh + ((rh - prev.rh) * (height - prev.z)) / (z - prev.z);
    }
    prev = { z, rh };
  }
  return null;
}

function clearAt(read: Sample, grid: Grid, height: number, model: Model) {
  const rh = humidityAt(read, grid, height);
  const cloud = read(
    grid,
    model === 'gfs_seamless'
      ? 'cloud_cover'
      : height >= 6000
        ? 'cloud_cover_high'
        : 'cloud_cover_mid',
  );
  if (rh === null || cloud === null) return null;
  return rh < LIMITS.humidity && cloud < LIMITS.cloud;
}

export const RAY_KM = [35, 80];
export function evaluateModel(
  model: Model,
  track: Track | undefined,
  time: number,
  elevation: number,
  observerHeight: number,
  altitude: number,
) {
  const result: ModelResult = { model, valid: 0, passed: 0, probability: null };
  const factors: Factors = { summit: 0, ray: 0, sight: 0, dry: 0 };
  if (!track || track.ray.length !== RAY_KM.length) return { result, factors };
  const start = Date.parse(track.peak.hourly.time[0] + '+08:00');
  const hour = (time - start) / 3600000;
  if (!Number.isFinite(hour) || hour < 0) return { result, factors };
  for (let i = 0; i < MODELS[model]; i++) {
    const read = memberSample(hour, i);
    const summit = clearAt(read, track.peak, elevation, model);
    const middle = clearAt(read, track.midpoint, (elevation + observerHeight) / 2, model);
    const nearCloud = read(
      track.observer,
      model === 'gfs_seamless' ? 'cloud_cover' : 'cloud_cover_low',
    );
    const visibility = model === 'gfs_seamless' ? read(track.observer, 'visibility') : undefined;
    const path = track.ray.map((point, j) => {
      const d = RAY_KM[j] * 1000;
      const height = elevation + d * Math.tan((altitude * Math.PI) / 180) + (d * d) / (2 * 6371000);
      return clearAt(read, point, height, model);
    });
    const precip = [track.peak, track.observer].map((g) => read(g, 'precipitation'));
    if (
      summit === null ||
      middle === null ||
      nearCloud === null ||
      visibility === null ||
      path.includes(null) ||
      precip.includes(null)
    )
      continue;
    const sight =
      middle && nearCloud < LIMITS.cloud && (visibility === undefined || visibility >= 5000);
    const ray = path.every(Boolean);
    const dry = precip.every((p) => p! < LIMITS.precipitation);
    result.valid++;
    if (summit) factors.summit++;
    if (sight) factors.sight++;
    if (ray) factors.ray++;
    if (dry) factors.dry++;
    if (summit && sight && ray && dry) result.passed++;
  }
  if (result.valid >= MODELS[model] * LIMITS.coverage) {
    result.probability = Math.round((100 * result.passed) / result.valid);
  }
  return { result, factors };
}

export function combine(session: Session, values: ReturnType<typeof evaluateModel>[]): Session {
  if (!session.start) return session;
  const models = values.map((v) => v.result);
  const valid = values.filter((v) => v.result.probability !== null);
  if (!valid.length) return { ...session, models };
  const fraction = (key?: keyof Factors) =>
    Math.round(
      (100 *
        valid.reduce(
          (sum, v) => sum + (key ? v.factors[key] : v.result.passed) / v.result.valid,
          0,
        )) /
        valid.length,
    );
  return {
    ...session,
    status: 'available',
    models,
    probability: fraction(),
    factors: {
      summit: fraction('summit'),
      ray: fraction('ray'),
      sight: fraction('sight'),
      dry: fraction('dry'),
    },
  };
}
