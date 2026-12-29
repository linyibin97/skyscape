import { fetchOpenMeteoBundle } from '@/lib/open-meteo/client';
import { buildLocationForecast, summarizeForecast } from '@/lib/prediction';
import type { LocationSummaryItem, WeatherModel } from '@/types/weather';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const BatchSchema = z.object({
  model: z.enum(['best_match', 'ecmwf_ifs025', 'gfs_seamless']).default('best_match'),
  locations: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        elevation: z.number().min(-500).max(9000).optional(),
      })
    )
    .max(20),
});

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '无效的 JSON 请求体' }, { status: 400 });
  }

  const parsed = BatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: '批量请求参数无效', details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { locations, model } = parsed.data;
  const summaries: Record<string, LocationSummaryItem> = {};
  const errors: Record<string, string> = {};

  await runWithConcurrency(locations, 4, async (loc) => {
    try {
      const bundle = await fetchOpenMeteoBundle(
        loc.lat,
        loc.lon,
        model as WeatherModel,
        loc.elevation
      );
      const forecast = buildLocationForecast(bundle, model as WeatherModel);
      summaries[loc.id] = summarizeForecast(loc.id, forecast);
    } catch (err) {
      errors[loc.id] = err instanceof Error ? err.message : '数据获取失败';
    }
  });

  return NextResponse.json({ summaries, errors });
}
