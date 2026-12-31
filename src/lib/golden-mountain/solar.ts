import { getPosition, getTimes } from 'suncalc';
import { chinaTime, geometry, mountainOf, type Site, type Session, type Phase } from './catalog';
import terrain from './terrain.json';

const MINUTE = 60000;
const circle = Math.PI / 180;
const clock = (time: number) => chinaTime(time).slice(11);

export function lightWindow(site: Site, date: string, phase: Phase) {
  const peak = mountainOf(site);
  const noon = new Date(date + 'T12:00:00+08:00');
  const time = getTimes(noon, site.lat, site.lon, 0, 480)[phase]!;
  const { bearing, clearance } = geometry(site);
  const horizon: Record<string, number> = terrain[peak.id as keyof typeof terrain].horizon;
  const session: Session = {
    phase,
    date,
    solarTime: clock(time.getTime() + 30000),
    status: 'blocked',
    start: null,
    end: null,
    arrival: null,
    probability: null,
    models: [],
    factors: null,
  };
  if (clearance <= 0) return { session, sun: null };
  const visible: number[] = [];
  let illuminated = false;
  const center = Math.round(time.getTime() / MINUTE);
  for (let i = center - 50; i <= center + 50; i++) {
    const { altitude, azimuth } = getPosition(new Date(i * MINUTE), peak.lat, peak.lon);
    const a = Math.floor(azimuth);
    const ridge = horizon[a] + (horizon[a + 1] - horizon[a]) * (azimuth - a);
    // SunCalc already includes atmospheric refraction. Add only the solar radius.
    if (!Number.isFinite(ridge) || altitude > 4 || altitude + 0.266 < ridge) continue;
    illuminated = true;
    // Approximate the visible facet by a 45° slope facing the camera.
    const incidence =
      Math.cos((azimuth - bearing - 180) * circle) * Math.cos(altitude * circle) +
      Math.sin(altitude * circle);
    if (incidence > 0) visible.push(i * MINUTE);
  }
  if (!visible.length) {
    if (illuminated) session.status = 'backlit';
    return { session, sun: null };
  }
  const first = visible[0],
    last = visible[visible.length - 1];
  session.start = clock(first);
  session.end = clock(last);
  session.arrival = clock(first - 30 * MINUTE);
  session.status = 'missing';
  // Sample weather near the warmest low-angle part of the illuminated interval.
  const instant =
    phase === 'sunrise' ? Math.min(first + 5 * MINUTE, last) : Math.max(last - 5 * MINUTE, first);
  const sun = { ...getPosition(new Date(instant), peak.lat, peak.lon), instant };
  return { session, sun };
}
