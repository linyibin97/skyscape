import mountains from './mountains.json';
import terrain from './terrain.json';

export type Mountain = (typeof mountains)[number];
export type Site = Mountain['sites'][number];
export const MOUNTAINS = mountains;
export const SITES = mountains.flatMap((m) => m.sites);
export const PHASES = ['sunrise', 'sunset'] as const;
export type Phase = (typeof PHASES)[number];
export const PHASE_NAME = { sunrise: '日出', sunset: '日落' };
export const MODELS = { ecmwf_ifs025: 51, gfs_seamless: 31 };
export type Model = keyof typeof MODELS;

export function mountainOf(site: Site) {
  return mountains.find((m) => m.sites.some((s) => s.id === site.id))!;
}

export function geometry(site: Site) {
  const group = terrain[mountainOf(site).id as keyof typeof terrain];
  return (group.sites as Record<string, { distance: number; bearing: number; clearance: number }>)[
    site.id
  ];
}

export type ModelResult = {
  model: Model;
  valid: number;
  passed: number;
  probability: number | null;
};
export type Factors = { summit: number; ray: number; sight: number; dry: number };
export interface Session {
  phase: Phase;
  date: string;
  solarTime: string;
  status: 'backlit' | 'blocked' | 'missing' | 'available';
  start: string | null;
  end: string | null;
  arrival: string | null;
  probability: number | null;
  models: ModelResult[];
  factors: Factors | null;
}
export type GoldenDay = Record<Phase, Session> & { date: string };
export type SiteForecast = {
  site: Site;
  rateLimited: boolean;
  fetchedAt: string;
  days: GoldenDay[];
};
export type GoldenBoard = { mountains: { mountain: Mountain; forecasts: SiteForecast[] }[] };

export function chinaTime(time: number) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 16);
}

export function expired(s: Session, now: string) {
  return s.end !== null && s.date + 'T' + s.end < now;
}

export function label(s: Session) {
  if (s.status === 'backlit') return '背光';
  if (s.status === 'blocked') return '地形遮挡';
  return s.probability === null ? '数据不足' : s.probability + '%';
}

// A valid zero is a forecast. A missing value must never compete with a valid window.
export function bestSession(sessions: Session[], now = '') {
  const rank = (s: Session) => (expired(s, now) ? -2 : (s.probability ?? (s.start ? -1 : -3)));
  return sessions.reduce<Session | undefined>(
    (best, s) => (!best || rank(s) > rank(best) ? s : best),
    undefined,
  );
}

export const horizons = { today: '今日', tomorrow: '明日', peak3d: '未来 3 天峰值' };
export const periods = { all: '全部', sunrise: '日出金山', sunset: '日落金山' };
export function filters(sp: Pick<URLSearchParams, 'get'>) {
  const horizon = sp.get('horizon');
  const period = sp.get('period');
  return {
    horizon: (horizon === 'tomorrow' || horizon === 'peak3d'
      ? horizon
      : 'today') as keyof typeof horizons,
    period: (period === 'sunrise' || period === 'sunset' ? period : 'all') as keyof typeof periods,
  };
}
export type Filters = ReturnType<typeof filters>;
export function boardUrl(f: Filters) {
  return '/?tab=golden-mountain&' + new URLSearchParams(f);
}
export function siteUrl(site: Site, f: Filters, date: string, phase?: Phase) {
  return (
    '/location?' + new URLSearchParams({ site: site.id, ...f, date, ...(phase ? { phase } : {}) })
  );
}

export function horizonDays(days: GoldenDay[], f: Filters) {
  return f.horizon === 'peak3d'
    ? days.slice(0, 3)
    : f.horizon === 'tomorrow'
      ? days.slice(1, 2)
      : days.slice(0, 1);
}
export function listedSessions(days: GoldenDay[], f: Filters, now: string) {
  const slice = horizonDays(days, f);
  return PHASES.filter((p) => f.period === 'all' || p === f.period).map(
    (p) =>
      bestSession(
        slice.map((day) => day[p]),
        now,
      )!,
  );
}
