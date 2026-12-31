'use client';

import { useEffect, useState } from 'react';
import { chinaTime, type GoldenBoard, type SiteForecast } from '@/lib/golden-mountain/catalog';

export function useBeijingClock() {
  const [now, setNow] = useState('');
  useEffect(() => {
    const update = () => setNow(chinaTime(Date.now()));
    update();
    const timer = setInterval(update, 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// A board response already includes the eight site forecasts. Reuse that same
// snapshot on navigation even when another serverless instance serves detail.
const snapshot = new Map<string, { until: number; data: GoldenBoard | SiteForecast }>();
const BOARD = '/api/golden-mountain';
const FIVE_MINUTES = 300000;
async function loadSnapshot(path: string, signal: AbortSignal, force: boolean) {
  const cached = snapshot.get(path);
  if (!force && cached && cached.until > Date.now()) return cached.data;
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data: GoldenBoard | SiteForecast = await res.json();
  const now = Date.now();
  const midnight = Date.parse(chinaTime(now).slice(0, 10) + 'T00:00:00+08:00') + 86400000;
  const until = Math.min(now + FIVE_MINUTES, midnight);
  if ('mountains' in data) {
    for (const group of data.mountains)
      for (const item of group.forecasts)
        snapshot.set(BOARD + '/' + item.site.id, { until, data: item });
  } else if (force) snapshot.delete(BOARD);
  snapshot.set(path, { until, data });
  return data;
}

export function useGoldenForecast<T>(
  url: string | null,
  refresh = 0,
): { data?: T; error?: string } {
  const [result, setResult] = useState<{ url: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load(path: string, force = false) {
      try {
        const data = (await loadSnapshot(path, controller.signal, force)) as T;
        if (!controller.signal.aborted) setResult({ url: path, data });
      } catch {
        if (!controller.signal.aborted)
          setResult({ url: path, error: '金山预报暂时不可用，请稍后重试' });
      }
    }
    load(url, refresh > 0);
    const timer = setInterval(() => load(url, true), FIVE_MINUTES);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [url, refresh]);
  return result && result.url === url ? result : {};
}
