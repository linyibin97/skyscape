import { fetchOpenMeteoBundle } from '@/lib/open-meteo/client';
import { buildLocationForecast } from '@/lib/prediction';
import type { WeatherModel } from '@/types/weather';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const QuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  model: z.enum(['best_match', 'ecmwf_ifs025', 'gfs_seamless']).default('best_match'),
  elevation: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().min(-500).max(9000).optional()
  ),
});

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({
    lat: sp.get('lat'),
    lon: sp.get('lon'),
    model: sp.get('model') ?? 'best_match',
    elevation: sp.get('elevation'),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: '请求参数无效', details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { lat, lon, model, elevation } = parsed.data;

  try {
    const bundle = await fetchOpenMeteoBundle(lat, lon, model as WeatherModel, elevation);
    const forecast = buildLocationForecast(bundle, model as WeatherModel);
    return NextResponse.json(forecast, {
      headers: {
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=900',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知错误';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
