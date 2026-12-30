import type { OpenMeteoBundle } from '@/lib/open-meteo/client';
import type { PressureLevelPoint } from '@/types/weather';
import { describe, expect, it } from 'vitest';
import { evaluateSeaOfCloudsHourly, isGroundFogProxy } from './cloud-sea';
import { evaluateGlow, scoreGlow, type CloudLayersFraction } from './glow';
import { buildLocationForecast } from './index';
import { evaluateRimeHourly } from './rime';

const uniformSection = (layers: CloudLayersFraction): CloudLayersFraction[] =>
  Array.from({ length: 8 }, () => ({ ...layers }));

const nullAod = (): Array<number | null> => Array(8).fill(null);

describe('twilit glow algorithm (MIT port)', () => {
  it('scores ideal sunset glow high (epic >= 75%)', () => {
    const section = uniformSection({ low: 0, mid: 0.45, high: 0.3 });
    // Clear upstream path (100..400 km) so sunlight hits local mid/high canvas
    for (let i = 3; i < 8; i++) {
      section[i] = { low: 0, mid: 0, high: 0.1 };
    }
    const res = evaluateGlow({
      type: 'sunset',
      eventIso: '2026-12-30T17:16',
      azimuthDeg: 243,
      section,
      aod: Array(8).fill(0.1),
      precipitationMm: 0,
      hasRemotePath: true,
    });
    expect(res.probability).toBeGreaterThanOrEqual(75);
    expect(res.summary).toContain('超级大烧');
    expect(res.factors).toHaveLength(4);
  });

  it('drops to near zero when local sky is 100% low-cloud overcast even if distant path is clear', () => {
    const section = uniformSection({ low: 0, mid: 0.2, high: 0 });
    section[0] = { low: 1, mid: 0.2, high: 0 }; // 0 km overcast low cloud
    section[1] = { low: 1, mid: 0.2, high: 0 }; // 25 km overcast low cloud
    const res = evaluateGlow({
      type: 'sunrise',
      eventIso: '2026-12-30T07:02',
      azimuthDeg: 116,
      section,
      aod: Array(8).fill(0.1),
      precipitationMm: 0,
      hasRemotePath: true,
    });
    expect(res.probability).toBeLessThanOrEqual(5);
  });

  it('drops to 0% when a solid 100% mid-cloud overcast deck spans the entire sun path', () => {
    const section = uniformSection({ low: 0, mid: 1, high: 0 });
    const res = scoreGlow({ section, aod: nullAod(), precipitation: 0 });
    expect(res.score).toBe(0);
    expect(res.factors.transmission).toBe(0);
  });

  it('drops sharply when distant 50-400 km horizon is blocked by low clouds', () => {
    const section = uniformSection({ low: 0.9, mid: 0.1, high: 0.1 });
    section[0] = { low: 0, mid: 0.4, high: 0.3 };
    section[1] = { low: 0, mid: 0.4, high: 0.3 };
    const res = evaluateGlow({
      type: 'sunrise',
      eventIso: '2026-12-30T07:02',
      azimuthDeg: 116,
      section,
      aod: Array(8).fill(0.12),
      precipitationMm: 0,
      hasRemotePath: true,
    });
    expect(res.probability).toBeLessThanOrEqual(15);
  });

  it('returns 0% on a completely cloudless sky', () => {
    const res = scoreGlow({
      section: uniformSection({ low: 0, mid: 0, high: 0 }),
      aod: Array(8).fill(0.08),
      precipitation: 0,
    });
    expect(res.score).toBe(0);
  });
});

describe('yunhai sea of clouds algorithm (MIT port)', () => {
  it('scores textbook alpine inversion with 48h rain and dry 700hPa cap high', () => {
    const profile: PressureLevelPoint[] = [
      { pressureHpa: 925, altitudeM: 800, temperatureC: 2.0, relativeHumidity: 95, cloudCover: 90 },
      { pressureHpa: 850, altitudeM: 1480, temperatureC: 5.5, relativeHumidity: 92, cloudCover: 85 },
      { pressureHpa: 700, altitudeM: 3020, temperatureC: -2.0, relativeHumidity: 35, cloudCover: 10 },
      { pressureHpa: 600, altitudeM: 4200, temperatureC: -10.0, relativeHumidity: 25, cloudCover: 5 },
      { pressureHpa: 500, altitudeM: 5580, temperatureC: -20.0, relativeHumidity: 20, cloudCover: 0 },
    ];
    const res = evaluateSeaOfCloudsHourly(
      {
        time: '2026-12-30T06:00',
        month: 12,
        temperatureC: 5.0,
        dewPointC: 4.0,
        relativeHumidity: 78,
        cloudLow: 55,
        cloudMid: 30,
        visibilityM: 15000,
        precipitationMm: 0,
        precipRecent48hMm: 8.5,
        windSpeedKmh: 9,
        pressureProfile: profile,
      },
      {
        effectiveElevationM: 1860,
        valleyElevationM: 520,
        prominenceM: 1340,
      }
    );
    expect(res.probability).toBeGreaterThanOrEqual(75);
  });

  it('detects ground fog proxy and caps cloud sea probability <= 25%', () => {
    expect(isGroundFogProxy({ cloudLow: 2, visibilityM: 300, rh: 92 })).toBe(true);
    const profile: PressureLevelPoint[] = [
      { pressureHpa: 925, altitudeM: 800, temperatureC: 6, relativeHumidity: 90, cloudCover: 10 },
      { pressureHpa: 850, altitudeM: 1480, temperatureC: 4, relativeHumidity: 80, cloudCover: 10 },
      { pressureHpa: 700, altitudeM: 3020, temperatureC: -5, relativeHumidity: 35, cloudCover: 5 },
      { pressureHpa: 600, altitudeM: 4200, temperatureC: -12, relativeHumidity: 25, cloudCover: 0 },
      { pressureHpa: 500, altitudeM: 5580, temperatureC: -20, relativeHumidity: 20, cloudCover: 0 },
    ];
    const res = evaluateSeaOfCloudsHourly(
      {
        time: '2026-12-30T06:00',
        month: 12,
        temperatureC: 6,
        dewPointC: 5.5,
        relativeHumidity: 92,
        cloudLow: 2,
        cloudMid: 10,
        visibilityM: 300,
        precipitationMm: 0,
        precipRecent48hMm: 1,
        windSpeedKmh: 4,
        pressureProfile: profile,
      },
      {
        effectiveElevationM: 700,
        valleyElevationM: 200,
        prominenceM: 500,
      }
    );
    expect(res.archetype).toBe('fog_exclude');
    expect(res.probability).toBeLessThanOrEqual(25);
  });

  it('caps sea of clouds probability <= 28% on flat plains', () => {
    const profile: PressureLevelPoint[] = [
      { pressureHpa: 925, altitudeM: 800, temperatureC: 8, relativeHumidity: 90, cloudCover: 70 },
      { pressureHpa: 850, altitudeM: 1480, temperatureC: 4, relativeHumidity: 55, cloudCover: 15 },
      { pressureHpa: 700, altitudeM: 3020, temperatureC: -5, relativeHumidity: 35, cloudCover: 5 },
      { pressureHpa: 600, altitudeM: 4200, temperatureC: -12, relativeHumidity: 25, cloudCover: 0 },
      { pressureHpa: 500, altitudeM: 5580, temperatureC: -20, relativeHumidity: 20, cloudCover: 0 },
    ];
    const res = evaluateSeaOfCloudsHourly(
      {
        time: '2026-12-30T06:00',
        month: 12,
        temperatureC: 10,
        dewPointC: 9.2,
        relativeHumidity: 95,
        cloudLow: 85,
        cloudMid: 20,
        visibilityM: 1200,
        precipitationMm: 0,
        precipRecent48hMm: 2,
        windSpeedKmh: 7,
        pressureProfile: profile,
      },
      {
        effectiveElevationM: 35,
        valleyElevationM: 20,
        prominenceM: 15,
      }
    );
    expect(res.probability).toBeLessThanOrEqual(28);
  });

  it('gates sea of clouds low when sub-summit air is dry despite alpine prominence', () => {
    const profile: PressureLevelPoint[] = [
      { pressureHpa: 925, altitudeM: 800, temperatureC: 2.0, relativeHumidity: 35, cloudCover: 0 },
      { pressureHpa: 850, altitudeM: 1480, temperatureC: 1.5, relativeHumidity: 32, cloudCover: 0 },
      { pressureHpa: 700, altitudeM: 3020, temperatureC: 3.0, relativeHumidity: 20, cloudCover: 0 },
      { pressureHpa: 600, altitudeM: 4200, temperatureC: -6.0, relativeHumidity: 15, cloudCover: 0 },
      { pressureHpa: 500, altitudeM: 5580, temperatureC: -16.0, relativeHumidity: 10, cloudCover: 0 },
    ];
    const res = evaluateSeaOfCloudsHourly(
      {
        time: '2026-12-30T06:00',
        month: 12,
        temperatureC: -3.0,
        dewPointC: -14.0,
        relativeHumidity: 42,
        cloudLow: 0,
        cloudMid: 0,
        visibilityM: 28000,
        precipitationMm: 0,
        precipRecent48hMm: 0,
        windSpeedKmh: 8,
        pressureProfile: profile,
      },
      {
        effectiveElevationM: 1860,
        valleyElevationM: 400,
        prominenceM: 1460,
      }
    );
    expect(res.probability).toBeLessThanOrEqual(28);
  });
});

describe('rime ice & full bundle compatibility', () => {
  it('scores textbook Wusong Island rime ice >= 80%', () => {
    const res = evaluateRimeHourly(
      {
        time: '2026-12-30T06:00',
        temperatureC: -7.5,
        dewPointC: -8.0,
        relativeHumidity: 96,
        visibilityM: 1200,
        weatherCode: 48,
        windSpeedKmh: 10,
        precipitationMm: 0,
      },
      6
    );
    expect(res.probability).toBeGreaterThanOrEqual(80);
  });

  it('gates rime ice probability <= 5% above freezing (+2°C)', () => {
    const res = evaluateRimeHourly(
      {
        time: '2026-12-30T06:00',
        temperatureC: 2.0,
        dewPointC: 1.8,
        relativeHumidity: 98,
        visibilityM: 800,
        weatherCode: 45,
        windSpeedKmh: 8,
        precipitationMm: 0,
      },
      0
    );
    expect(res.probability).toBeLessThanOrEqual(5);
  });

  it('gates rime ice probability low in dry freezing air', () => {
    const res = evaluateRimeHourly(
      {
        time: '2026-12-30T20:00',
        temperatureC: -6.5,
        dewPointC: -18.0,
        relativeHumidity: 38,
        visibilityM: 25000,
        weatherCode: 0,
        windSpeedKmh: 10,
        precipitationMm: 0,
      },
      0
    );
    expect(res.probability).toBeLessThanOrEqual(15);
  });

  it('handles ecmwf_ifs025 null fields and missing remote paths without NaN', () => {
    const hours = Array.from({ length: 48 }, (_, i) => {
      const day = i < 24 ? '2026-12-30' : '2026-12-31';
      const hh = String(i % 24).padStart(2, '0');
      return `${day}T${hh}:00`;
    });
    const zeros = Array<number>(48).fill(0);
    const nulls = Array<null>(48).fill(null);

    const mockBundle: OpenMeteoBundle = {
      forecast: {
        latitude: 30.13,
        longitude: 118.17,
        elevation: 1466,
        timezone: 'Asia/Shanghai',
        utc_offset_seconds: 28800,
        hourly: {
          time: hours,
          temperature_2m: Array(48).fill(-3.5),
          relative_humidity_2m: Array(48).fill(88),
          dew_point_2m: Array(48).fill(-5.0),
          precipitation: zeros,
          weather_code: Array(48).fill(2),
          cloud_cover: Array(48).fill(50),
          cloud_cover_low: Array(48).fill(25),
          cloud_cover_mid: Array(48).fill(30),
          cloud_cover_high: Array(48).fill(25),
          visibility: nulls,
          wind_speed_10m: Array(48).fill(9),
          wind_direction_10m: Array(48).fill(120),
          freezing_level_height: nulls,
          boundary_layer_height: nulls,
          temperature_925hPa: Array(48).fill(4),
          relative_humidity_925hPa: Array(48).fill(92),
          geopotential_height_925hPa: Array(48).fill(810),
          cloud_cover_925hPa: Array(48).fill(78),
          temperature_850hPa: Array(48).fill(3),
          relative_humidity_850hPa: Array(48).fill(85),
          geopotential_height_850hPa: Array(48).fill(1490),
          cloud_cover_850hPa: Array(48).fill(60),
          temperature_700hPa: Array(48).fill(-4),
          relative_humidity_700hPa: Array(48).fill(40),
          geopotential_height_700hPa: Array(48).fill(3020),
          cloud_cover_700hPa: Array(48).fill(10),
          temperature_600hPa: Array(48).fill(-11),
          relative_humidity_600hPa: Array(48).fill(30),
          geopotential_height_600hPa: Array(48).fill(4200),
          cloud_cover_600hPa: Array(48).fill(5),
          temperature_500hPa: Array(48).fill(-20),
          relative_humidity_500hPa: Array(48).fill(20),
          geopotential_height_500hPa: Array(48).fill(5580),
          cloud_cover_500hPa: Array(48).fill(0),
        },
        daily: {
          time: ['2026-12-30', '2026-12-31'],
          sunrise: ['2026-12-30T07:02', '2026-12-31T07:02'],
          sunset: ['2026-12-30T17:16', '2026-12-31T17:16'],
          temperature_2m_max: [-1, 0],
          temperature_2m_min: [-6, -5],
          weather_code: [2, 3],
        },
      },
      sunriseHorizon: { cloudPoints: Array(7).fill(null), aodByDistanceKm: {}, azimuthDeg: 116 },
      sunsetHorizon: { cloudPoints: Array(7).fill(null), aodByDistanceKm: {}, azimuthDeg: 244 },
      airQuality: null,
      terrain: {
        demElevationM: 1466,
        valleyElevationM: 420,
        effectiveElevationM: 1860,
        prominenceM: 1440,
        isCustomElevation: true,
      },
      dataNotes: [],
      fetchedAt: '2026-12-30T07:00:00.000Z',
    };

    const result = buildLocationForecast(mockBundle, 'ecmwf_ifs025');
    expect(result.days).toHaveLength(2);
    expect(Number.isFinite(result.current.visibility)).toBe(true);
    for (const day of result.days) {
      for (const score of Object.values(day.scores)) {
        expect(Number.isFinite(score.probability)).toBe(true);
        expect(score.probability).toBeGreaterThanOrEqual(0);
        expect(score.probability).toBeLessThanOrEqual(100);
      }
    }
  });
});
