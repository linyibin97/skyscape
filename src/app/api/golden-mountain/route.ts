import { connection } from 'next/server';
import { MOUNTAINS } from '@/lib/golden-mountain/catalog';
import { mountainForecast, responseHeaders } from '@/lib/golden-mountain/service';

export async function GET() {
  // Explicitly read the request so Cache Components never prerenders a dated forecast.
  await connection();
  const now = Date.now();
  const mountains = await Promise.all(
    MOUNTAINS.map(async (mountain) => ({
      mountain,
      forecasts: await mountainForecast(mountain, now).catch(() => []),
    })),
  );
  return Response.json({ mountains }, { headers: responseHeaders(MOUNTAINS) });
}
