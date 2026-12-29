import { getPosition, getTimes } from 'suncalc';

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface SolarDayInfo {
  sunrise: Date | null;
  sunset: Date | null;
  sunriseAzimuthDeg: number;
  sunsetAzimuthDeg: number;
  goldenHourMorningEnd: Date | null;
  goldenHourEveningStart: Date | null;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Compute sunrise/sunset times and standard compass azimuths (0=N, 90=E, 180=S, 270=W)
 * using SunCalc v2 (which natively outputs north-based clockwise degrees).
 */
export function getSolarDayInfo(
  date: Date,
  lat: number,
  lon: number,
  utcOffsetMinutes?: number
): SolarDayInfo {
  const times = getTimes(date, lat, lon, 0, utcOffsetMinutes);
  const sunrisePos = times.sunrise ? getPosition(times.sunrise, lat, lon) : null;
  const sunsetPos = times.sunset ? getPosition(times.sunset, lat, lon) : null;

  return {
    sunrise: times.sunrise,
    sunset: times.sunset,
    sunriseAzimuthDeg: sunrisePos ? normalizeDeg(sunrisePos.azimuth) : 90,
    sunsetAzimuthDeg: sunsetPos ? normalizeDeg(sunsetPos.azimuth) : 270,
    goldenHourMorningEnd: times.goldenHourEnd,
    goldenHourEveningStart: times.goldenHour,
  };
}

/**
 * Spherical Earth destination point given start coordinates, bearing (degrees clockwise from north),
 * and great-circle distance in kilometers.
 */
export function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceKm: number
): GeoPoint {
  const phi1 = lat * DEG_TO_RAD;
  const lambda1 = lon * DEG_TO_RAD;
  const theta = bearingDeg * DEG_TO_RAD;
  const delta = distanceKm / EARTH_RADIUS_KM;

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const sinDelta = Math.sin(delta);
  const cosDelta = Math.cos(delta);

  const sinPhi2 = sinPhi1 * cosDelta + cosPhi1 * sinDelta * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));

  const y = Math.sin(theta) * sinDelta * cosPhi1;
  const x = cosDelta - sinPhi1 * sinPhi2;
  const lambda2 = lambda1 + Math.atan2(y, x);

  const outLon = ((lambda2 * RAD_TO_DEG + 540) % 360) - 180;
  return {
    lat: phi2 * RAD_TO_DEG,
    lon: outLon,
  };
}

/**
 * Haversine distance in kilometers between two coordinates (used in tests and helpers).
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Sample 8 compass bearings around a coordinate at radiusKm for terrain prominence calculation.
 */
export function getSurroundingPoints(
  lat: number,
  lon: number,
  radiusKm = 8
): GeoPoint[] {
  const bearings = [0, 45, 90, 135, 180, 225, 270, 315];
  return bearings.map((b) => destinationPoint(lat, lon, b, radiusKm));
}
