import { mountainOf, SITES } from '@/lib/golden-mountain/catalog';
import { mountainForecast, responseHeaders } from '@/lib/golden-mountain/service';

export async function GET(_request: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  const site = SITES.find((s) => s.id === siteId);
  if (!site) return Response.json({ error: '未收录该机位' }, { status: 404 });
  const forecast = (await mountainForecast(mountainOf(site))).find((f) => f.site.id === siteId);
  return Response.json(forecast, { headers: responseHeaders([mountainOf(site)]) });
}
