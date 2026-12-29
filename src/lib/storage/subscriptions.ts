import { DEFAULT_LOCATIONS } from '@/lib/presets';
import type { SubscribedLocation, WeatherModel } from '@/types/weather';
import { z } from 'zod';

const SUBSCRIPTIONS_KEY = 'skyscape:subscriptions:v1';
const MODEL_KEY = 'skyscape:model:v1';

const SubscribedLocationSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(80),
  region: z.string().max(120).optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  elevation: z.number().min(-500).max(9000).optional(),
  customElevation: z.number().min(-500).max(9000).optional(),
  createdAt: z.string().min(1),
});

const ExportPayloadSchema = z.union([
  z.object({
    version: z.number().optional(),
    subscriptions: z.array(SubscribedLocationSchema),
  }),
  z.array(SubscribedLocationSchema),
]);

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function loadSubscriptions(): SubscribedLocation[] {
  if (!isBrowser()) return DEFAULT_LOCATIONS;
  try {
    const raw = window.localStorage.getItem(SUBSCRIPTIONS_KEY);
    if (raw === null) {
      // Seed default scenic landmarks only on very first visit
      saveSubscriptions(DEFAULT_LOCATIONS);
      return DEFAULT_LOCATIONS;
    }
    const parsed = JSON.parse(raw);
    const validated = z.array(SubscribedLocationSchema).safeParse(parsed);
    if (!validated.success) {
      return DEFAULT_LOCATIONS;
    }
    return validated.data;
  } catch {
    return DEFAULT_LOCATIONS;
  }
}

export function saveSubscriptions(list: SubscribedLocation[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(SUBSCRIPTIONS_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function loadPreferredModel(): WeatherModel {
  if (!isBrowser()) return 'best_match';
  try {
    const val = window.localStorage.getItem(MODEL_KEY);
    if (val === 'best_match' || val === 'ecmwf_ifs025' || val === 'gfs_seamless') {
      return val;
    }
    return 'best_match';
  } catch {
    return 'best_match';
  }
}

export function savePreferredModel(model: WeatherModel): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(MODEL_KEY, model);
  } catch {
    // Ignore storage errors
  }
}

export function makeLocationId(lat: number, lon: number): string {
  return `loc-${lat.toFixed(4)}-${lon.toFixed(4)}`;
}

export function isSameCoordinate(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
  eps = 0.008
): boolean {
  return Math.abs(a.lat - b.lat) < eps && Math.abs(a.lon - b.lon) < eps;
}

export function exportSubscriptionsJson(list: SubscribedLocation[]): string {
  return JSON.stringify(
    {
      app: 'SkyScape',
      version: 1,
      exportedAt: new Date().toISOString(),
      subscriptions: list,
    },
    null,
    2
  );
}

export function parseImportedSubscriptions(rawJson: string): SubscribedLocation[] {
  const data = JSON.parse(rawJson);
  const parsed = ExportPayloadSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('JSON 格式不符合 SkyScape 订阅备份规范');
  }
  const items = Array.isArray(parsed.data) ? parsed.data : parsed.data.subscriptions;
  const dedup = new Map<string, SubscribedLocation>();
  for (const item of items) {
    dedup.set(item.id, item);
  }
  return Array.from(dedup.values());
}
