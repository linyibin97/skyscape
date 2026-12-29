import { scoreToLevel } from '@/lib/presets';
import type {
  LandscapeScore,
  PredictionFactor,
  PressureLevelPoint,
} from '@/types/weather';
import {
  clamp,
  formatHHMM,
  interpolateProfileAtAltitude,
  parseLocalMinutes,
  round1,
  statusFromRatio,
  trapezoidRatio,
} from './helpers';

export interface CloudSeaTerrain {
  effectiveElevationM: number;
  valleyElevationM: number;
  prominenceM: number;
}

export interface CloudSeaHourInput {
  time: string;
  temperatureC: number;
  dewPointC: number;
  relativeHumidity: number;
  cloudLow: number;
  precipitationMm: number;
  windSpeedKmh: number;
  pressureProfile: PressureLevelPoint[];
}

export interface CloudSeaHourlyResult {
  time: string;
  probability: number;
  factors: PredictionFactor[];
  summary: string;
}

export function evaluateSeaOfCloudsHourly(
  hour: CloudSeaHourInput,
  terrain: CloudSeaTerrain
): CloudSeaHourlyResult {
  const { effectiveElevationM, valleyElevationM, prominenceM } = terrain;

  // 1. Terrain prominence fit (15 pts + plain cap)
  let terrainRatio = clamp(prominenceM / 420, 0, 1);
  let plainMultiplier = 1;
  let terrainNote = '';
  if (prominenceM >= 400) {
    terrainNote = `相对周边谷底高差约 ${prominenceM}m，极利于俯瞰云海`;
  } else if (prominenceM >= 150) {
    terrainNote = `地形落差 ${prominenceM}m，需云顶压低至山腰以下方可见云海`;
  } else if (effectiveElevationM < 450) {
    terrainRatio = Math.min(terrainRatio, 0.25);
    plainMultiplier = 0.34;
    terrainNote = `平原/低丘地形 (落差仅 ${prominenceM}m)，缺少俯瞰视差；若为山峰请校准观景台海拔`;
  } else {
    terrainRatio = 0.45;
    plainMultiplier = 0.72;
    terrainNote = `高原台地周边落差偏小 (${prominenceM}m)，云海多呈贴地平流雾形态`;
  }
  const terrainScore = round1(terrainRatio * 15);

  // 2. Sub-summit moisture & low cloud deck accumulation (35 pts)
  const belowLevels = hour.pressureProfile
    .filter((p) => p.altitudeM < effectiveElevationM - 100)
    .sort((a, b) => b.altitudeM - a.altitudeM);

  const lclM = valleyElevationM + 125 * Math.max(0, hour.temperatureC - hour.dewPointC);
  const lclFits =
    lclM >= valleyElevationM - 50 && lclM <= effectiveElevationM - 100
      ? 1
      : lclM <= effectiveElevationM + 50
        ? 0.55
        : 0.2;

  let belowRhMax = hour.relativeHumidity;
  let belowCloudMax = hour.cloudLow;
  let moistureSource = `低云 ${Math.round(hour.cloudLow)}%`;

  if (belowLevels.length > 0) {
    belowRhMax = Math.max(...belowLevels.map((l) => l.relativeHumidity));
    belowCloudMax = Math.max(...belowLevels.map((l) => l.cloudCover), hour.cloudLow * 0.85);
    const wettest = belowLevels.reduce((best, cur) =>
      cur.relativeHumidity > best.relativeHumidity ? cur : best
    );
    moistureSource = `${wettest.pressureHpa}hPa(${Math.round(wettest.altitudeM)}m) 湿${Math.round(wettest.relativeHumidity)}% · 低云${Math.round(hour.cloudLow)}%`;
  }

  const rhAccumRatio = trapezoidRatio(belowRhMax, 52, 82, 100, 105);
  const cloudAccumRatio = trapezoidRatio(belowCloudMax, 12, 48, 100, 105);
  const moistureRatio = clamp(
    0.45 * rhAccumRatio + 0.35 * cloudAccumRatio + 0.20 * lclFits,
    0,
    1
  );
  const moistureScore = round1(moistureRatio * 35);

  let moistureNote = '';
  if (moistureRatio >= 0.72) {
    moistureNote = '山顶下方水汽充沛且凝结高度合适，利于形成厚实平整云海';
  } else if (moistureRatio >= 0.42) {
    moistureNote = '谷底有一定水汽蓄积，可能出现局部碎云或流云';
  } else {
    moistureNote = '下层空气偏干或低云不足，难以托起大面积云海';
  }

  // 3. Summit clearance above clouds (25 pts)
  // Avoid being trapped inside whiteout fog at the viewpoint itself.
  const summitInterp = interpolateProfileAtAltitude(
    hour.pressureProfile,
    effectiveElevationM,
    hour.temperatureC,
    hour.relativeHumidity
  );
  const aboveLevel = hour.pressureProfile
    .filter((p) => p.altitudeM >= effectiveElevationM + 100)
    .sort((a, b) => a.altitudeM - b.altitudeM)[0];

  const summitRh = summitInterp.inRange ? summitInterp.relativeHumidity : hour.relativeHumidity;
  const aboveRh = aboveLevel ? aboveLevel.relativeHumidity : summitRh * 0.85;
  const effectiveSummitRh = belowLevels.length > 0 ? 0.55 * summitRh + 0.45 * aboveRh : hour.relativeHumidity;

  let clarityRatio = trapezoidRatio(effectiveSummitRh, 20, 35, 76, 98);
  let precipMult = 1;
  let summitNote = '';

  if (hour.precipitationMm >= 1.0) {
    clarityRatio *= 0.2;
    precipMult = 0.4;
    summitNote = `降水明显 (${hour.precipitationMm.toFixed(1)}mm)，观景台易被雨雾笼罩`;
  } else if (effectiveSummitRh >= 93) {
    clarityRatio = Math.min(clarityRatio, 0.25);
    summitNote = `山顶高度湿度极高 (${Math.round(effectiveSummitRh)}%)，谨防“身在云中白茫茫”`;
  } else if (effectiveSummitRh <= 76) {
    summitNote = `山顶空气干爽 (${Math.round(effectiveSummitRh)}%)，大概率立于云海之上`;
  } else {
    summitNote = '观景台处于云顶过渡带，云海可能时而漫过山头';
  }
  const summitScore = round1(clamp(clarityRatio, 0, 1) * 25);

  // 4. Thermal inversion & gentle wind stability (25 pts)
  let bestLapseRate = 0.65; // °C per 100m (standard atmosphere)
  let inversionLabel = '常规递减';
  const sortedLevels = [...hour.pressureProfile].sort((a, b) => a.altitudeM - b.altitudeM);

  for (let i = 0; i < sortedLevels.length - 1; i++) {
    const lo = sortedLevels[i];
    const hi = sortedLevels[i + 1];
    // Inspect layer below or straddling summit (skip very high stratosphere levels)
    if (lo.altitudeM > effectiveElevationM + 1000) continue;
    const dz = hi.altitudeM - lo.altitudeM;
    if (dz < 150) continue;
    // positive lapseRate = cooling with altitude; negative = temperature inversion!
    const lapsePer100m = ((lo.temperatureC - hi.temperatureC) / dz) * 100;
    if (lapsePer100m < bestLapseRate) {
      bestLapseRate = lapsePer100m;
      if (lapsePer100m <= 0) {
        inversionLabel = `强逆温 (${lo.pressureHpa}→${hi.pressureHpa}hPa)`;
      } else if (lapsePer100m <= 0.35) {
        inversionLabel = `弱稳定层结 (${lapsePer100m.toFixed(2)}°C/100m)`;
      } else {
        inversionLabel = `递减 ${lapsePer100m.toFixed(2)}°C/100m`;
      }
    }
  }

  // Inversion ratio (15 pts max)
  const inversionRatio = clamp((0.68 - bestLapseRate) / 0.72, 0.1, 1);
  const inversionScore = round1(inversionRatio * 15);

  // Gentle wind stability (10 pts max)
  const windRatio = trapezoidRatio(hour.windSpeedKmh, -1, 3, 18, 42);
  const windScore = round1(windRatio * 10);
  const stabilityScore = round1(inversionScore + windScore);
  const stabilityRatio = stabilityScore / 25;

  let stabilityNote = '';
  if (bestLapseRate <= 0) {
    stabilityNote = '检测到典型逆温层结，云顶被死死压制在山谷下方';
  } else if (hour.windSpeedKmh > 32) {
    stabilityNote = `阵风偏强 (${Math.round(hour.windSpeedKmh)}km/h)，易吹散或撕裂云海结构`;
  } else if (bestLapseRate <= 0.35 && hour.windSpeedKmh <= 20) {
    stabilityNote = '大气层结较稳定且风速温和，利于云海保持平静';
  } else {
    stabilityNote = '未见明显逆温层，云海层次偏弱或变化较快';
  }

  const rawTotal = terrainScore + moistureScore + summitScore + stabilityScore;
  // Without adequate sub-summit moisture or low cloud deck, inversion alone cannot yield a sea of clouds.
  const dryValleyGate = moistureRatio < 0.38 ? clamp(moistureRatio / 0.38, 0.18, 1) : 1;
  const finalProb = Math.round(
    clamp(rawTotal * plainMultiplier * precipMult * dryValleyGate, 0, 100)
  );

  const factors: PredictionFactor[] = [
    {
      id: 'terrain',
      label: '地形落差适配',
      score: terrainScore,
      maxScore: 15,
      valueText: `海拔 ${Math.round(effectiveElevationM)}m · 落差 ${Math.round(prominenceM)}m`,
      status: statusFromRatio(terrainRatio),
      explanation: terrainNote,
    },
    {
      id: 'moisture',
      label: '下层水汽与低云',
      score: moistureScore,
      maxScore: 35,
      valueText: moistureSource,
      status: statusFromRatio(moistureRatio),
      explanation: moistureNote,
    },
    {
      id: 'clearance',
      label: '山顶脱云视野',
      score: summitScore,
      maxScore: 25,
      valueText: `山顶估计湿度 ${Math.round(effectiveSummitRh)}%`,
      status: statusFromRatio(clarityRatio),
      explanation: summitNote,
    },
    {
      id: 'stability',
      label: '逆温层与稳态微风',
      score: stabilityScore,
      maxScore: 25,
      valueText: `${inversionLabel} · 风 ${Math.round(hour.windSpeedKmh)}km/h`,
      status: statusFromRatio(stabilityRatio),
      explanation: stabilityNote,
    },
  ];

  let summary = '';
  if (prominenceM < 150 && effectiveElevationM < 450) {
    summary = '当前为平原/低丘地形，不易形成高山俯瞰式云海';
  } else if (finalProb >= 80) {
    summary = '极佳云海窗口！逆温锁云且山顶视野通透';
  } else if (finalProb >= 65) {
    summary = '高概率出现壮观云海，建议关注日出前后的波澜形态';
  } else if (finalProb >= 45) {
    summary = '存在局部山谷流云或云雾机会，临近时段需复核低云高度';
  } else if (effectiveSummitRh >= 93) {
    summary = '观景台湿度偏饱和，大概率陷入云雾内部而非俯瞰云海';
  } else {
    summary = '云海条件偏弱，水汽或逆温支撑不足';
  }

  return {
    time: hour.time,
    probability: finalProb,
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

  // Slight tie-breaker preference for classic dawn/morning cloud sea (04:00-09:00)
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
