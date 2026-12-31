import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bestSession,
  chinaTime,
  expired,
  filters,
  geometry,
  listedSessions,
  mountainOf,
  PHASES,
  SITES,
  siteUrl,
} from './catalog';
import { combine, evaluateModel, type Grid, type Track, PRESSURES } from './ensemble';
import { lightWindow } from './solar';
import { mountainForecast } from './service';

const date = '2026-12-31';
const time = Date.parse(date + 'T08:30:00+08:00');
const site = SITES[0];
const morning = lightWindow(site, date, 'sunrise').session;
const evening = lightWindow(site, date, 'sunset').session;

describe('fixed observation sites', () => {
  it('validates the eight surveyed sight lines and distinct stable URLs', () => {
    expect(new Set(SITES.map((s) => s.id)).size).toBe(8);
    expect(new Set(SITES.map((s) => mountainOf(s).id)).size).toBe(4);
    for (const s of SITES) {
      expect(geometry(s).clearance).toBeGreaterThan(0);
      expect(geometry(s).distance).toBeGreaterThan(5);
      expect(mountainOf(s).elevation).toBeGreaterThan(s.elevation);
      const url = siteUrl(s, { horizon: 'peak3d', period: 'sunset' }, date, 'sunset');
      const params = new URL(url, 'http://localhost').searchParams;
      expect(params.get('site')).toBe(s.id);
      expect(filters(params)).toEqual({ horizon: 'peak3d', period: 'sunset' });
    }
  });

  it('keeps local sunrise separate from first light, and rejects backlighting', () => {
    expect(morning.start! < morning.solarTime).toBe(true);
    expect(morning.end! > morning.start!).toBe(true);
    expect(morning.start).toMatch(/^08:0[0-9]|^08:1[0-5]/);
    expect(evening.status).toBe('backlit');
    expect(evening.probability).toBeNull();
    expect(
      Date.parse(date + 'T' + morning.start + ':00Z') -
        Date.parse(date + 'T' + morning.arrival + ':00Z'),
    ).toBe(1800000);
  });

  it.each(['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-21'])(
    'checks seasonal illumination %s',
    (d) => {
      for (const s of SITES) {
        const phases = PHASES.map((p) => lightWindow(s, d, p).session);
        if (s.id.endsWith('heilongtan')) {
          // Looking almost north: both low-angle sun paths are behind the south face at summer solstice.
          expect(phases.every((s) => s.status === 'backlit')).toBe(d === '2026-06-21');
          continue;
        }
        expect(
          phases.some((w) => w.start),
          s.id,
        ).toBe(true);
        const west = s.id.endsWith('zimei') || s.id.startsWith('namcha-');
        expect(phases[west ? 0 : 1].status).toBe('backlit');
        expect(phases[west ? 1 : 0].status).toBe('missing');
      }
    },
  );

  it('keeps actual zero, expired and absent separate in three-day ranking', () => {
    const days = [91, 0, 57].map((probability, i) => {
      const day = chinaTime(time + i * 86400000).slice(0, 10);
      return {
        date: day,
        sunrise: { ...morning, date: day, probability },
        sunset: { ...evening, date: day },
      };
    });
    const now = date + 'T12:00';
    expect(expired(days[0].sunrise, now)).toBe(true);
    expect(bestSession([evening, days[1].sunrise], now)?.probability).toBe(0);
    expect(listedSessions(days, { horizon: 'peak3d', period: 'sunrise' }, now)[0].probability).toBe(
      57,
    );
    expect(listedSessions(days, { horizon: 'tomorrow', period: 'all' }, now)[0].date).toBe(
      '2027-01-01',
    );
  });
});

function grid(count = 51): Grid {
  const hourly: Grid['hourly'] = { time: [date + 'T08:00', date + 'T09:00'] };
  for (let i = 0; i < count; i++) {
    const suffix = i ? '_member' + String(i).padStart(2, '0') : '';
    const put = (key: string, n: number) => {
      hourly[key + suffix] = [n, n];
    };
    for (const key of [
      'cloud_cover',
      'cloud_cover_low',
      'cloud_cover_mid',
      'cloud_cover_high',
      'precipitation',
    ])
      put(key, 0);
    put('visibility', 20000);
    PRESSURES.forEach((p, j) => {
      put('geopotential_height_' + p + 'hPa', [3000, 4300, 5500, 7400, 9400][j]);
      put('relative_humidity_' + p + 'hPa', 50);
    });
  }
  return { hourly };
}
function clearTrack(count = 51): Track {
  return {
    peak: grid(count),
    observer: grid(count),
    midpoint: grid(count),
    ray: [grid(count), grid(count)],
  };
}
const evaluate = (track: Track) => evaluateModel('ecmwf_ifs025', track, time, 6740, 3433, -1);

describe('ensemble tests', () => {
  it('counts control and members, interpolates hourly humidity around the summit', () => {
    const t = clearTrack();
    expect(evaluate(t).result.probability).toBe(100);
    t.peak.hourly.relative_humidity_400hPa = [100, 100];
    t.peak.hourly.relative_humidity_500hPa = [70, 90];
    expect(evaluate(t).result.passed).toBe(50);
  });
  it('separates blocked peak, ray, fog, precipitation and missing samples', () => {
    const t = clearTrack();
    t.peak.hourly.cloud_cover_high = [85, 85];
    // At -1 degree the ray 80 km away is below 6 km, crossing the middle layer.
    t.ray[1].hourly.cloud_cover_mid_member01 = [85, 85];
    t.observer.hourly.cloud_cover_low_member02 = [85, 85];
    t.midpoint.hourly.cloud_cover_mid_member03 = [85, 85];
    t.peak.hourly.precipitation_member04 = [0, 0.2];
    t.observer.hourly.precipitation_member05 = [0, null];
    const { result, factors } = evaluate(t);
    expect(result).toMatchObject({ valid: 50, passed: 45, probability: 90 });
    expect(factors).toEqual({ summit: 49, ray: 49, sight: 48, dry: 49 });
  });
  it('weights models equally, applies the 80% threshold and preserves astronomy on outage', () => {
    const ec = evaluate(clearTrack(41));
    const invalid = evaluate(clearTrack(40));
    const t = clearTrack(25);
    for (const k in t.observer.hourly)
      if (k.startsWith('visibility')) t.observer.hourly[k] = [0, 0];
    const gfs = evaluateModel('gfs_seamless', t, time, 6740, 3400, -1);
    expect(combine(morning, [ec, gfs]).probability).toBe(50);
    expect(combine(morning, [invalid, gfs]).probability).toBe(0);
    expect(combine(morning, [invalid]).start).toBe(morning.start);
    expect(combine(morning, [invalid]).probability).toBeNull();
    expect(combine(evening, [ec]).status).toBe('backlit');
  });
});

describe('request handling', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('batches both sites, deduplicates requests and retains windows if both models fail', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('timeout'));
    vi.stubGlobal('fetch', fetcher);
    const [a, b] = await Promise.all([
      mountainForecast(mountainOf(site), time),
      mountainForecast(mountainOf(site), time),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(a).toBe(b);
    expect(a).toHaveLength(2);
    expect(a[0].days).toHaveLength(7);
    expect(a[0].days[0].sunrise).toMatchObject({
      start: morning.start,
      status: 'missing',
      probability: null,
    });
  });
});

describe('golden-mountain API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  it('shares the list and detail computations and bounds outgoing concurrency', async () => {
    const now = Date.parse('2027-01-02T00:00:00+08:00');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const hourly = grid().hourly;
    for (const field of Object.keys(hourly)) {
      if (field === 'time')
        hourly.time = Array.from({ length: 168 }, (_, i) => chinaTime(now + i * 3600000));
      else hourly[field] = Array(168).fill(hourly[field][0]);
    }
    let active = 0,
      maximum = 0;
    const fetcher = vi.fn(async (url: string) => {
      maximum = Math.max(maximum, ++active);
      const points = new URL(url).searchParams.get('latitude')!.split(',');
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return { ok: true, json: async () => points.map(() => ({ hourly })) };
    });
    vi.stubGlobal('fetch', fetcher);
    const { GET } = await import('@/app/api/golden-mountain/[siteId]/route');
    const call = (siteId: string) =>
      GET(new Request('https://example.org'), { params: Promise.resolve({ siteId }) });
    expect((await call('unknown')).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    const all = await Promise.all(SITES.map((s) => mountainForecast(mountainOf(s))));
    const res = await call('meili-feilaisi');
    const detail = await res.json();
    expect(detail).toEqual(all[0][0]);
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600');
    expect(detail.days[0].sunrise.probability).toBe(100);
    expect(detail.days[6].sunrise.probability).toBe(100);
    expect(fetcher).toHaveBeenCalledTimes(8);
    expect(maximum).toBeLessThanOrEqual(4);
  });
  it('holds requests during an hourly quota failure while preserving time windows', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-02T06:15:00+08:00'));
    vi.stubGlobal('skyQuotaReset', 0);
    const fetcher = vi.fn(async () =>
      Response.json({ reason: 'Hourly API request limit exceeded' }, { status: 429 }),
    );
    vi.stubGlobal('fetch', fetcher);
    const results = await mountainForecast(mountainOf(site));
    expect(results[0].rateLimited).toBe(true);
    expect(results[0].days[0].sunrise.status).toBe('missing');
    expect(results[0].days[0].sunrise.start).toBeTruthy();
    await mountainForecast(mountainOf(SITES[3]));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
