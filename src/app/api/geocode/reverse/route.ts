import { reverseGeocode } from '@/lib/open-meteo/client';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const QuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({
    lat: sp.get('lat'),
    lon: sp.get('lon'),
  });

  if (!parsed.success) {
    return NextResponse.json({ error: '坐标参数无效' }, { status: 400 });
  }

  const place = await reverseGeocode(parsed.data.lat, parsed.data.lon);
  return NextResponse.json(place, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
