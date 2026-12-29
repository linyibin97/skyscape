import { scoreToLevel } from '@/lib/presets';
import type { LandscapeScore, PredictionFactor } from '@/types/weather';
import {
  clamp,
  round1,
  shiftIsoMinutes,
  statusFromRatio,
  trapezoidRatio,
} from './helpers';

export interface GlowCloudSample {
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
}

export interface GlowEvaluationInput {
  type: 'sunrise' | 'sunset';
  eventIso: string; // e.g., "2026-12-29T06:58"
  azimuthDeg: number;
  local: GlowCloudSample;
  horizon120: GlowCloudSample | null;
  horizon240: GlowCloudSample | null;
  aod: number | null;
  visibilityM: number;
  relativeHumidity: number;
  precipitationMm: number;
  prev3hPrecipMm: number;
}

export function evaluateGlow(input: GlowEvaluationInput): LandscapeScore {
  const label = input.type === 'sunrise' ? '朝霞' : '晚霞';
  const { local, horizon120, horizon240 } = input;

  // 1. Local cloud canvas (35 pts)
  // High & mid clouds reflect red/orange rays best; thick local low clouds obscure the view.
  const effectiveCanvas = clamp(local.cloudHigh * 0.78 + local.cloudMid * 0.92, 0, 100);
  const canvasBase = trapezoidRatio(effectiveCanvas, 5, 30, 75, 100);
  const lowPenalty = clamp((local.cloudLow - 42) / 55, 0, 0.78);
  const canvasRatio = clamp(canvasBase * (1 - lowPenalty), 0, 1);
  const canvasScore = round1(canvasRatio * 35);

  let canvasNote = '';
  if (local.cloudLow >= 65) {
    canvasNote = `本地低云偏厚 (${Math.round(local.cloudLow)}%)，可能遮挡中高云层受光`;
  } else if (effectiveCanvas < 15) {
    canvasNote = '天空过于晴朗万里无云，缺乏反射霞光的云层画布';
  } else if (effectiveCanvas >= 30 && effectiveCanvas <= 75) {
    canvasNote = '中高云分布恰到好处，是最易染红的黄金火烧云画布';
  } else if (effectiveCanvas > 75) {
    canvasNote = '中高云偏满，需光路极佳才能透出层次感';
  } else {
    canvasNote = '存在薄云画布，可能出现局部柔和彩云';
  }

  // 2. Upstream solar light-path transparency (35 pts + occlusion multiplier)
  let pathRatio = 0.65;
  let horizonBlock = local.cloudLow * 0.6 + local.cloudMid * 0.25;
  let pathValueText = '光路采样不可用（参考本地）';
  let pathNote = '未获取到远端光路数据，基于本地低中云估算';
  let occlusionMultiplier = 1;

  if (horizon120 || horizon240) {
    const block120 = horizon120
      ? clamp(horizon120.cloudLow * 0.78 + horizon120.cloudMid * 0.28, 0, 100)
      : null;
    const block240 = horizon240
      ? clamp(horizon240.cloudLow * 0.78 + horizon240.cloudMid * 0.28, 0, 100)
      : null;

    if (block120 !== null && block240 !== null) {
      horizonBlock = 0.55 * block120 + 0.45 * block240;
      pathValueText = `120km ${Math.round(block120)}% · 240km ${Math.round(block240)}%`;
    } else {
      horizonBlock = (block120 ?? block240) as number;
      pathValueText = `远端遮挡 ${Math.round(horizonBlock)}%`;
    }

    pathRatio = clamp(1 - Math.max(0, horizonBlock - 15) / 70, 0, 1);

    if (horizonBlock <= 25) {
      pathNote = '太阳方向地平线通透，低角度红光可直抵本地云底';
    } else if (horizonBlock <= 55) {
      pathNote = '远方光路有零散云团，可能形成丁达尔光柱与间歇红霞';
    } else if (horizonBlock <= 75) {
      pathNote = '远方光路低中云偏多，阳光可能被削弱';
      occlusionMultiplier = 0.78;
    } else {
      pathNote = '太阳方位 120–240km 存在厚云墙，低角度阳光大概率被遮挡';
      occlusionMultiplier = clamp(1 - (horizonBlock - 60) / 52, 0.28, 0.65);
    }
  } else {
    pathRatio = clamp(1 - Math.max(0, horizonBlock - 20) / 75, 0.2, 1);
  }
  const pathScore = round1(pathRatio * 35);

  // 3. Atmospheric clarity & aerosol optical depth (15 pts)
  const visKm = input.visibilityM / 1000;
  const visRatio = trapezoidRatio(visKm, 1, 14, 60, 100);
  const rhRatio = clamp(1 - Math.max(0, input.relativeHumidity - 68) / 36, 0.15, 1);

  let clarityRatio = 0.65 * visRatio + 0.35 * rhRatio;
  let clarityValueText = `能见度 ${visKm.toFixed(1)}km · 湿度 ${Math.round(input.relativeHumidity)}%`;
  let clarityNote = '空气越通透，霞光色泽越纯净饱满';

  if (input.aod !== null && Number.isFinite(input.aod)) {
    // Sweet spot AOD 0.05-0.30 gives crisp golden-crimson scatter; >0.8 is hazy dull gray
    const aodRatio = trapezoidRatio(input.aod, -0.01, 0.04, 0.32, 0.95);
    clarityRatio = 0.55 * aodRatio + 0.30 * visRatio + 0.15 * rhRatio;
    clarityValueText = `AOD ${input.aod.toFixed(2)} · 能见度 ${visKm.toFixed(0)}km`;
    if (input.aod <= 0.32) {
      clarityNote = '气溶胶浓度理想，利好纯净高饱和火烧云散射';
    } else if (input.aod <= 0.55) {
      clarityNote = '存在轻度霾或水汽散射，色彩偏暖橙/粉紫';
    } else {
      clarityNote = '气溶胶偏高，空气较浑浊，霞光通透度下降';
    }
  }
  const clarityScore = round1(clamp(clarityRatio, 0, 1) * 15);

  // 4. Precipitation suppression & post-rain clearing bonus (15 pts + up to +8 bonus)
  let precipRatio = 1;
  let rainMultiplier = 1;
  let postRainBonus = 0;
  let precipValueText = `窗口降水 ${input.precipitationMm.toFixed(1)}mm`;
  let precipNote = '无降水干扰，利于云底受光';

  if (input.precipitationMm >= 1.5) {
    precipRatio = 0.05;
    rainMultiplier = 0.38;
    precipNote = '窗口期降水明显，云层厚重难现霞光';
  } else if (input.precipitationMm >= 0.3) {
    precipRatio = 0.45;
    rainMultiplier = 0.72;
    precipNote = '有零星阵雨，仅在局部缝隙可能短时透光';
  } else if (input.prev3hPrecipMm >= 0.5 && horizonBlock < 55) {
    postRainBonus = 8;
    precipValueText = `前3h降水 ${input.prev3hPrecipMm.toFixed(1)}mm → 转晴`;
    precipNote = '命中「雨后放晴」加成！空气被雨水洗净，火烧云爆发力强';
  }

  const precipScore = round1(precipRatio * 15);

  const rawTotal = canvasScore + pathScore + clarityScore + precipScore + postRainBonus;
  const finalProb = Math.round(clamp(rawTotal * occlusionMultiplier * rainMultiplier, 0, 100));
  const level = scoreToLevel(finalProb);

  const factors: PredictionFactor[] = [
    {
      id: 'canvas',
      label: '本地云层画布',
      score: canvasScore,
      maxScore: 35,
      valueText: `高 ${Math.round(local.cloudHigh)}% · 中 ${Math.round(local.cloudMid)}% · 低 ${Math.round(local.cloudLow)}%`,
      status: statusFromRatio(canvasRatio),
      explanation: canvasNote,
    },
    {
      id: 'light-path',
      label: '太阳光路通透度',
      score: pathScore,
      maxScore: 35,
      valueText: pathValueText,
      status: statusFromRatio(pathRatio),
      explanation: pathNote,
    },
    {
      id: 'clarity',
      label: '大气通透度与 AOD',
      score: clarityScore,
      maxScore: 15,
      valueText: clarityValueText,
      status: statusFromRatio(clarityRatio),
      explanation: clarityNote,
    },
    {
      id: 'precip',
      label: postRainBonus > 0 ? '雨后放晴红利' : '降水干扰控制',
      score: Math.min(15, round1(precipScore + postRainBonus)),
      maxScore: 15,
      valueText: precipValueText,
      status: postRainBonus > 0 ? 'good' : statusFromRatio(precipRatio),
      explanation: precipNote,
    },
  ];

  const start =
    input.type === 'sunrise'
      ? shiftIsoMinutes(input.eventIso, -25)
      : shiftIsoMinutes(input.eventIso, -15);
  const end =
    input.type === 'sunrise'
      ? shiftIsoMinutes(input.eventIso, 15)
      : shiftIsoMinutes(input.eventIso, 30);
  const peakTime =
    input.type === 'sunrise'
      ? shiftIsoMinutes(input.eventIso, -10)
      : shiftIsoMinutes(input.eventIso, 12);

  let summary = '';
  if (finalProb >= 80) {
    summary = `极高概率出现绚丽${label}，强烈建议提前守候`;
  } else if (finalProb >= 65) {
    summary = `条件优良，较大概率迎来成片${label}`;
  } else if (finalProb >= 45) {
    summary = `有一定${label}机会，可留意局部彩云变化`;
  } else if (horizonBlock > 75) {
    summary = `远端太阳方向云墙偏厚，${label}光路受阻`;
  } else if (effectiveCanvas < 15) {
    summary = `云量稀少偏晴朗，预计仅呈现干净金黄渐变`;
  } else {
    summary = `${label}条件偏弱，建议结合 Windy 云图临场确认`;
  }

  return {
    type: input.type,
    probability: finalProb,
    level,
    bestWindow: { start, end, peakTime },
    summary,
    azimuthDeg: Math.round(input.azimuthDeg),
    factors,
  };
}
