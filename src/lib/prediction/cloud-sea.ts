/**
 * Sea of Clouds (云海) scoring engine adapted from:
 * TIMtechnology/yunhai (https://github.com/TIMtechnology/yunhai) — MIT License.
 *
 * Key meteorological rules preserved from yunhai `cloudsea_scorer.py`:
 * - Ground fog proxy exclusion (`isGroundFogProxy`: low cloud < 5%, vis <= 500m, RH >= 82%)
 * - Archetype classification (`type_a`, `type_b`, `type_c`, `fog_exclude`, `neutral`)
 * - Visibility proxy low-cloud compensation at elevation >= 500m
 * - 850 hPa moisture (`rangeScore 80..95`), 700 hPa upper-air dry cap, 925->850 hPa inversion (`bellScore 4.0, 4.5`)
 * - 48h recent rain + current wind (`bellScore 2.5 m/s, 4.0`)
 * - Cloud presence gate (`0.22 + 0.78 * presence`) and plausibility caps
 * - Terrain prominence adaptation (suppresses flat plains)
 */
import { scoreToLevel } from '@/lib/presets';
import type {
  LandscapeScore,
  PredictionFactor,
  PressureLevelPoint,
} from '@/types/weather';
import {
  bellScore,
  clamp,
  estimateCloudBaseM,
  formatHHMM,
  parseLocalMinutes,
  rangeScore,
  round1,
  statusFromRatio,
} from './helpers';

export interface CloudSeaTerrain {
  effectiveElevationM: number;
  valleyElevationM: number;
  prominenceM: number;
}

export interface CloudSeaHourInput {
  time: string;
  month: number;
  temperatureC: number;
  dewPointC: number;
  relativeHumidity: number;
  cloudLow: number;
  cloudMid: number;
  visibilityM: number;
  precipitationMm: number;
  precipRecent48hMm: number;
  windSpeedKmh: number;
  pressureProfile: PressureLevelPoint[];
}

export interface CloudSeaHourlyResult {
  time: string;
  probability: number;
  archetype: CloudSeaArchetype;
  factors: PredictionFactor[];
  summary: string;
}

export type CloudSeaArchetype = 'type_a' | 'type_b' | 'type_c' | 'fog_exclude' | 'neutral';

const GROUND_FOG_VIS_MAX_M = 500;
const GROUND_FOG_CLOUD_LOW_MAX = 5;
const GROUND_FOG_RH_MIN = 82;
const TYPE_A_SEASON_MONTHS = new Set([4, 5, 6, 9, 10, 11]);

export function isGroundFogProxy(params: {
  cloudLow: number;
  visibilityM: number;
  rh: number;
}): boolean {
  if (params.visibilityM > GROUND_FOG_VIS_MAX_M) return false;
  if (params.cloudLow >= GROUND_FOG_CLOUD_LOW_MAX) return false;
  return params.rh >= GROUND_FOG_RH_MIN;
}

function getLevel(profile: PressureLevelPoint[], hpa: number): PressureLevelPoint | null {
  return profile.find((p) => p.pressureHpa === hpa) ?? null;
}

function strongNegativeInversion(
  t850: number | null,
  t925: number | null,
  threshold = -2.5
): boolean {
  if (t850 === null || t925 === null) return false;
  return t850 - t925 <= threshold;
}

function classifyArchetype(params: {
  cloudLow: number;
  cloudMid: number;
  visibilityM: number;
  rh: number;
  rh850: number | null;
  t850: number | null;
  t925: number | null;
  precipRecent48hMm: number;
  viewingMode: 'peak_overlook' | 'valley_fill';
  viewerAboveCloud: boolean;
  month: number;
}): { archetype: CloudSeaArchetype; note: string } {
  const {
    cloudLow,
    cloudMid,
    visibilityM,
    rh,
    rh850,
    t850,
    t925,
    precipRecent48hMm,
    viewingMode,
    viewerAboveCloud,
    month,
  } = params;

  if (
    viewingMode === 'peak_overlook' &&
    rh850 !== null &&
    rh850 >= 72 &&
    cloudLow >= 35 &&
    viewerAboveCloud &&
    !strongNegativeInversion(t850, t925)
  ) {
    return { archetype: 'type_c', note: '峰顶逆温层·谷地云海（Type C）' };
  }

  if (cloudMid >= 40 && rh >= 90 && visibilityM <= 500) {
    return { archetype: 'fog_exclude', note: '中层云偏厚+近饱和，判为雨雾/层云' };
  }

  if (isGroundFogProxy({ cloudLow, visibilityM, rh })) {
    return { archetype: 'fog_exclude', note: 'NWP 低云≈0 + 低能见度，判为贴地雾/霾' };
  }

  if (rh >= 93 && visibilityM <= 500 && cloudMid <= 10 && cloudLow <= 15) {
    return { archetype: 'fog_exclude', note: '近地面饱和浓雾，非俯瞰云海' };
  }

  if (cloudLow >= 40 && rh >= 90) {
    const peakInversion =
      viewingMode === 'peak_overlook' &&
      rh850 !== null &&
      rh850 >= 68 &&
      (viewerAboveCloud || cloudLow >= 70);
    if (!peakInversion) {
      if (viewingMode === 'valley_fill' && visibilityM <= 800 && rh >= 95 && cloudMid <= 35) {
        return { archetype: 'type_b', note: '极湿谷地饱和云（Type B）' };
      }
      return { archetype: 'fog_exclude', note: '低云偏高+观景台近饱和，谨防身在云中' };
    }
  }

  const typeAMoisture =
    precipRecent48hMm >= 0.5 ||
    cloudLow >= 5 ||
    cloudMid >= 5 ||
    (TYPE_A_SEASON_MONTHS.has(month) && visibilityM >= 5000 && rh850 !== null && rh850 <= 55
      ? rh >= 50
      : rh >= 68);

  if (
    cloudMid <= 10 &&
    cloudLow <= 10 &&
    visibilityM >= 5000 &&
    rh850 !== null &&
    rh850 >= 42 &&
    rh850 <= 55 &&
    precipRecent48hMm <= 10 &&
    typeAMoisture &&
    !strongNegativeInversion(t850, t925)
  ) {
    return { archetype: 'type_a', note: '高能见度山谷云海型（Type A）' };
  }

  if (
    cloudMid <= 15 &&
    visibilityM <= 500 &&
    rh >= 60 &&
    rh <= 90 &&
    rh850 !== null &&
    rh850 <= 45
  ) {
    return { archetype: 'type_b', note: '低能见度层云型（Type B）' };
  }

  if (
    cloudMid <= 15 &&
    cloudLow <= 15 &&
    visibilityM <= 500 &&
    rh >= 78 &&
    rh <= 88 &&
    rh850 !== null &&
    rh850 <= 75
  ) {
    return { archetype: 'type_b', note: '高湿谷地雾型（Type B）' };
  }

  return { archetype: 'neutral', note: '' };
}

function inferEffectiveLowCloud(params: {
  cloudLow: number;
  visibilityM: number;
  elevationM: number;
  rh: number;
  archetype: CloudSeaArchetype;
}): { effectiveLow: number; note: string } {
  const { cloudLow, visibilityM, elevationM, rh, archetype } = params;
  if (archetype === 'type_a') {
    return { effectiveLow: Math.max(cloudLow, 30), note: '高能见度山谷型补偿局域层云' };
  }
  if (archetype === 'fog_exclude') {
    return { effectiveLow: cloudLow, note: '' };
  }
  if (elevationM < 500 || cloudLow >= 20) {
    return { effectiveLow: cloudLow, note: '' };
  }
  if (visibilityM <= 300) {
    return { effectiveLow: Math.max(cloudLow, 45), note: `能见度 ${Math.round(visibilityM)}m 推断层云` };
  }
  if (visibilityM <= 800) {
    return { effectiveLow: Math.max(cloudLow, 30), note: `能见度 ${Math.round(visibilityM)}m 推断云雾层` };
  }
  if (visibilityM <= 1500 && rh >= 85) {
    return { effectiveLow: Math.max(cloudLow, 20), note: `高湿低能见度补偿层云` };
  }
  return { effectiveLow: cloudLow, note: '' };
}

function scoreLowCloudDirect(cloudLow: number): number {
  if (cloudLow < 5) return clamp(cloudLow / 20, 0, 1);
  if (cloudLow < 20) return clamp(0.15 + (cloudLow - 5) / 40, 0, 1);
  return bellScore(cloudLow, 45, 35);
}

function scoreRh700UpperDry(rh700: number): number {
  if (rh700 <= 60) return clamp(0.55 + (60 - rh700) / 80, 0, 1);
  return clamp(0.55 - (rh700 - 60) / 80, 0, 1);
}

function scoreInversion(t850: number, t925: number): { score: number; desc: string } {
  const delta = t850 - t925;
  if (delta <= 0) {
    return {
      score: clamp(0.12 + delta / 10, 0, 1),
      desc: '无明显逆温，水汽易垂直扩散',
    };
  }
  return {
    score: bellScore(delta, 4.0, 4.5),
    desc: `925→850hPa 逆温 +${delta.toFixed(1)}°C，利于压制云顶`,
  };
}

export function evaluateSeaOfCloudsHourly(
  hour: CloudSeaHourInput,
  terrain: CloudSeaTerrain
): CloudSeaHourlyResult {
  const { effectiveElevationM, valleyElevationM, prominenceM } = terrain;
  const viewingMode: 'peak_overlook' | 'valley_fill' =
    prominenceM >= 350 && effectiveElevationM >= 600 ? 'peak_overlook' : 'valley_fill';
  const isPeak = viewingMode === 'peak_overlook';

  const lv925 = getLevel(hour.pressureProfile, 925);
  const lv850 = getLevel(hour.pressureProfile, 850);
  const lv700 = getLevel(hour.pressureProfile, 700);

  const rh850 = lv850?.relativeHumidity ?? null;
  const rh700 = lv700?.relativeHumidity ?? null;
  const t850 = lv850?.temperatureC ?? null;
  const t925 = lv925?.temperatureC ?? null;
  const hasPressure = rh850 !== null && rh700 !== null && t850 !== null && t925 !== null;

  // Estimate cloud base & cloud top ASL using yunhai LCL formula
  const cloudBaseAgl = estimateCloudBaseM(hour.temperatureC, hour.dewPointC);
  const cloudBaseAsl = valleyElevationM + cloudBaseAgl;
  const cloudTopAsl = cloudBaseAsl + (hour.cloudLow / 100) * 450 + (hour.cloudMid / 100) * 180;
  const viewerAboveCloud = effectiveElevationM > cloudTopAsl || (isPeak && cloudBaseAsl < effectiveElevationM - 120);

  const { archetype, note: archetypeNote } = classifyArchetype({
    cloudLow: hour.cloudLow,
    cloudMid: hour.cloudMid,
    visibilityM: hour.visibilityM,
    rh: hour.relativeHumidity,
    rh850,
    t850,
    t925,
    precipRecent48hMm: hour.precipRecent48hMm,
    viewingMode,
    viewerAboveCloud,
    month: hour.month,
  });

  const { effectiveLow, note: visProxyNote } = inferEffectiveLowCloud({
    cloudLow: hour.cloudLow,
    visibilityM: hour.visibilityM,
    elevationM: effectiveElevationM,
    rh: hour.relativeHumidity,
    archetype,
  });

  // Factor scores (0..1) and weights following yunhai
  const lowScore = scoreLowCloudDirect(effectiveLow);
  const rhScore = rangeScore(hour.relativeHumidity, 75, 95);
  const midScore = clamp((hour.relativeHumidity / 100) * 0.6 + bellScore(hour.cloudMid, 45, 35) * 0.4, 0, 1);
  const windMs = hour.windSpeedKmh / 3.6;
  const windScore = bellScore(windMs, 2.5, 4.0);
  const rainScore = clamp(hour.precipRecent48hMm / 8.0, 0, 1) * 0.5 + (hour.precipitationMm <= 0.2 ? 1.0 : 0.3) * 0.5;

  const rh850Score = hasPressure ? rangeScore(rh850, 80, 95) : rhScore;
  const rh700Score = hasPressure ? scoreRh700UpperDry(rh700) : 0.5;
  const invRes = hasPressure
    ? scoreInversion(t850, t925)
    : { score: clamp((hour.relativeHumidity - 70) / 25, 0, 1) * 0.7, desc: '缺少气压层，以湿度近似' };

  let elevScore = 0.25;
  let elevNote = '';
  if (isPeak) {
    if (effectiveElevationM < cloudBaseAsl) {
      elevScore = 0.15;
      elevNote = `估算云底 ${Math.round(cloudBaseAsl)}m 高于观景台，难俯瞰云海`;
    } else if (viewerAboveCloud && prominenceM >= 400) {
      elevScore = 0.92;
      elevNote = `观景台高出谷底 ${Math.round(prominenceM)}m，估算云底约 ${Math.round(cloudBaseAsl)}m`;
    } else {
      elevScore = 0.55;
      elevNote = `峰顶处于云缘过渡层，云底约 ${Math.round(cloudBaseAsl)}m`;
    }
  } else {
    elevScore = effectiveLow < 15 ? clamp(effectiveLow / 30, 0, 1) * 0.25 : bellScore(prominenceM, 300, 300);
    elevNote =
      effectiveElevationM < 450 && prominenceM < 150
        ? `平原/低丘地形 (落差仅 ${Math.round(prominenceM)}m)，不易形成高山俯瞰云海`
        : `谷底参考 ${Math.round(valleyElevationM)}m · 落差 ${Math.round(prominenceM)}m`;
  }

  let weighted =
    lowScore * 0.20 +
    rh850Score * 0.16 +
    rh700Score * 0.10 +
    invRes.score * 0.14 +
    rhScore * 0.08 +
    midScore * 0.08 +
    windScore * 0.06 +
    rainScore * 0.08 +
    elevScore * 0.10;

  // Presence hard gate (yunhai: 0.22 + 0.78 * presence)
  let presence = clamp(Math.max(effectiveLow, hour.cloudMid * 0.4) / 35, 0, 1);
  if (isPeak && rh850 !== null) {
    const peakMoisture = Math.max(
      rangeScore(rh850, 60, 90) * 0.55,
      rh700 !== null ? rangeScore(rh700, 55, 85) * 0.35 : 0
    );
    presence = Math.max(presence, peakMoisture);
  }
  if (archetype === 'type_a') presence = Math.max(presence, 0.55);
  if (archetype === 'type_c') presence = Math.max(presence, 0.52);

  weighted *= 0.22 + 0.78 * presence;

  // Archetype & plausibility caps (yunhai)
  if (archetype === 'fog_exclude') {
    weighted = Math.min(weighted, 0.25);
  } else if (archetype === 'type_a') {
    weighted = Math.max(weighted, 0.58);
  } else if (archetype === 'type_b') {
    weighted = Math.max(weighted, hour.relativeHumidity >= 95 && hour.visibilityM <= 500 ? 0.60 : 0.48);
  } else if (archetype === 'type_c') {
    weighted = Math.max(weighted, hour.cloudLow >= 50 && rh850 !== null && rh850 >= 72 ? 0.62 : 0.52);
  }

  // Conservative dry/neutral caps
  if (hour.cloudLow < 5 && hour.cloudMid < 5 && archetype === 'neutral') {
    weighted = Math.min(weighted, 0.32);
  }
  if (rh850 !== null && rh850 < 50 && t850 !== null && t925 !== null && t850 - t925 <= 0 && Math.max(hour.cloudLow, hour.cloudMid) < 8) {
    weighted = Math.min(weighted, 0.28);
  }
  if (isPeak && (hour.precipitationMm >= 0.3 || (hour.precipRecent48hMm >= 1.5 && hour.relativeHumidity >= 90))) {
    weighted = Math.min(weighted, 0.38);
  }
  // Flat plain suppression
  if (prominenceM < 150 && effectiveElevationM < 450) {
    weighted = Math.min(weighted, 0.28);
  }

  const finalProb = Math.round(clamp(weighted, 0, 1) * 100);

  const factors: PredictionFactor[] = [
    {
      id: 'low_cloud',
      label: '低云直接证据 (20%)',
      score: round1(lowScore * 20),
      maxScore: 20,
      valueText: visProxyNote
        ? `模式 ${Math.round(hour.cloudLow)}% → 有效 ${Math.round(effectiveLow)}%`
        : `低云 ${Math.round(hour.cloudLow)}% · 中云 ${Math.round(hour.cloudMid)}%`,
      status: statusFromRatio(lowScore),
      explanation:
        archetypeNote ||
        visProxyNote ||
        (effectiveLow >= 25
          ? '低云/层云信号充足，云海概率较高'
          : '模式低云量偏少，难以铺满山谷'),
    },
    {
      id: 'vertical',
      label: '925–850–700hPa 垂直场',
      score: round1((rh850Score * 0.16 + rh700Score * 0.10 + invRes.score * 0.14) * 100),
      maxScore: 40,
      valueText: hasPressure
        ? `850湿 ${Math.round(rh850)}% · 700湿 ${Math.round(rh700)}% · ΔT ${(t850 - t925 >= 0 ? '+' : '')}${(t850 - t925).toFixed(1)}°C`
        : `2m湿 ${Math.round(hour.relativeHumidity)}%（缺气压层）`,
      status: statusFromRatio((rh850Score * 0.16 + rh700Score * 0.10 + invRes.score * 0.14) / 0.40),
      explanation: invRes.desc,
    },
    {
      id: 'elevation_match',
      label: isPeak ? '峰顶俯瞰几何' : '地形落差与云底',
      score: round1(elevScore * 10),
      maxScore: 10,
      valueText: `海拔 ${Math.round(effectiveElevationM)}m · 落差 ${Math.round(prominenceM)}m`,
      status: statusFromRatio(elevScore),
      explanation: elevNote,
    },
    {
      id: 'rain_wind',
      label: '近48h雨后放晴与微风',
      score: round1((rainScore * 0.08 + windScore * 0.06 + rhScore * 0.08 + midScore * 0.08) * 100),
      maxScore: 30,
      valueText: `48h雨 ${hour.precipRecent48hMm.toFixed(1)}mm · 风 ${windMs.toFixed(1)}m/s`,
      status: statusFromRatio((rainScore * 0.08 + windScore * 0.06 + rhScore * 0.08 + midScore * 0.08) / 0.30),
      explanation:
        hour.precipRecent48hMm >= 2 && hour.precipitationMm <= 0.2
          ? '近 48 小时有降水且当下转停，山谷蒸发水汽充沛'
          : windMs > 8
            ? '风速偏大，不利于云海稳定铺陈'
            : '微风稳态条件适合云雾蓄积',
    },
  ];

  let summary = '';
  if (archetype === 'fog_exclude') {
    summary = `yunhai 规则判为「贴地雾/饱和云」，已限幅至 ${finalProb}%`;
  } else if (prominenceM < 150 && effectiveElevationM < 450) {
    summary = '平原/低丘地形缺少俯瞰落差，云海概率已保守限幅';
  } else if (finalProb >= 75) {
    summary = '云海条件极佳！低层湿润且层结稳定，建议守候日出前后';
  } else if (finalProb >= 55) {
    summary = '较高概率出现山谷云海或流云，建议结合 Windy 低云/云顶核验';
  } else if (finalProb >= 35) {
    summary = '存在一定水汽/云底机会，临近时段需复核低云厚度';
  } else {
    summary = '低云或逆温水汽支撑不足，出现成片云海的概率偏低';
  }

  return {
    time: hour.time,
    probability: finalProb,
    archetype,
    factors,
    summary,
  };
}

export function evaluateSeaOfCloudsDay(
  dayHours: Array<{ hour: CloudSeaHourInput; result: CloudSeaHourlyResult }>
): { score: LandscapeScore; peakProfile: PressureLevelPoint[] } {
  if (dayHours.length === 0) {
    return {
      score: {
        type: 'seaOfClouds',
        probability: 0,
        level: '极低',
        bestWindow: { start: '--:--', end: '--:--', peakTime: '--:--' },
        summary: '暂无逐小时气象数据',
        factors: [],
      },
      peakProfile: [],
    };
  }

  let bestEntry = dayHours[0];
  let bestWeighted = -1;

  for (const entry of dayHours) {
    const mins = parseLocalMinutes(entry.hour.time);
    const morningBoost = mins >= 240 && mins <= 540 ? 2 : 0;
    const weighted = entry.result.probability + morningBoost;
    if (weighted > bestWeighted) {
      bestWeighted = weighted;
      bestEntry = entry;
    }
  }

  const peakProb = bestEntry.result.probability;
  const threshold = Math.max(20, peakProb - 12);
  const peakIdx = dayHours.indexOf(bestEntry);

  let startIdx = peakIdx;
  let endIdx = peakIdx;
  while (startIdx > 0 && dayHours[startIdx - 1].result.probability >= threshold) {
    startIdx--;
  }
  while (endIdx < dayHours.length - 1 && dayHours[endIdx + 1].result.probability >= threshold) {
    endIdx++;
  }

  return {
    score: {
      type: 'seaOfClouds',
      probability: peakProb,
      level: scoreToLevel(peakProb),
      bestWindow: {
        start: formatHHMM(dayHours[startIdx].hour.time),
        end: formatHHMM(dayHours[endIdx].hour.time),
        peakTime: formatHHMM(bestEntry.hour.time),
      },
      summary: bestEntry.result.summary,
      factors: bestEntry.result.factors,
    },
    peakProfile: bestEntry.hour.pressureProfile,
  };
}
