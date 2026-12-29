import { describe, expect, it } from 'vitest';
import {
  destinationPoint,
  getSolarDayInfo,
  getSurroundingPoints,
  haversineDistanceKm,
} from './solar';

describe('astronomy/solar', () => {
  it('computes easterly sunrise and westerly sunset azimuths for Huangshan', () => {
    const info = getSolarDayInfo(new Date('2026-12-29T12:00:00Z'), 30.1328, 118.1695, 480);
    expect(info.sunrise).not.toBeNull();
    expect(info.sunset).not.toBeNull();
    // Winter sunrise in northern hemisphere is ESE (~110°-125°)
    expect(info.sunriseAzimuthDeg).toBeGreaterThan(60);
    expect(info.sunriseAzimuthDeg).toBeLessThan(130);
    // Winter sunset in northern hemisphere is WSW (~235°-250°)
    expect(info.sunsetAzimuthDeg).toBeGreaterThan(230);
    expect(info.sunsetAzimuthDeg).toBeLessThan(300);
  });

  it('computes summer sunrise northeast and sunset northwest', () => {
    const info = getSolarDayInfo(new Date('2026-06-21T12:00:00Z'), 30.1328, 118.1695, 480);
    expect(info.sunriseAzimuthDeg).toBeGreaterThan(50);
    expect(info.sunriseAzimuthDeg).toBeLessThan(90);
    expect(info.sunsetAzimuthDeg).toBeGreaterThan(270);
    expect(info.sunsetAzimuthDeg).toBeLessThan(310);
  });

  it('calculates great-circle destination points within 1% accuracy for 120km and 240km', () => {
    const origin = { lat: 30.1328, lon: 118.1695 };
    const p120 = destinationPoint(origin.lat, origin.lon, 116.5, 120);
    const p240 = destinationPoint(origin.lat, origin.lon, 243.5, 240);

    const d120 = haversineDistanceKm(origin, p120);
    const d240 = haversineDistanceKm(origin, p240);

    expect(Math.abs(d120 - 120)).toBeLessThan(1.2);
    expect(Math.abs(d240 - 240)).toBeLessThan(2.4);
  });

  it('returns 8 surrounding terrain sampling points at ~8km radius', () => {
    const origin = { lat: 30.1328, lon: 118.1695 };
    const pts = getSurroundingPoints(origin.lat, origin.lon, 8);
    expect(pts).toHaveLength(8);
    for (const p of pts) {
      expect(Math.abs(haversineDistanceKm(origin, p) - 8)).toBeLessThan(0.1);
    }
  });
});
