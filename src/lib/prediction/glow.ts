/**
 * Sunrise / Sunset glow scoring algorithm ported directly from:
 * kirklin/twilit (https://github.com/kirklin/twilit) — MIT License.
 *
 * Uses an 8-point cross-section along the sun's azimuth (0..400 km)
 * with pure multiplicative physics:
 *   score = canvas * transmission * view * aerosol * rain
 *
 * This naturally eliminates additive overcast loopholes:
 * - 100% local low cloud -> view drops to 0.05 (<= 5%)
 * - Solid 100% mid-cloud deck along path -> transmission drops to 0 (0%)
 * - Zero clouds overhead -> canvas = 0 (0%)
 */
import { PATH_DISTANCES_KM } from '@/lib/open-meteo/client';
import { scoreToLevel } from '@/lib/presets';
import type { LandscapeScore, PredictionFactor } from '@/types/weather';
import { clamp, round1, shiftIsoMinutes, statusFromRatio } from './helpers';

export interface CloudLayersFraction {
  /** Cloud cover fractions, 0–1: low < ~3 km, mid 3–8 km, high > 8 km. */
  low: number;
  mid: number;
  high: number;
}

export interface TwilitGlowInput {
  /** Cloud layers at each of PATH_DISTANCES_KM (0, 25, 50, 100, 150, 200, 300, 400 km). */
  section: CloudLayersFraction[];
  /** Aerosol optical depth at each of PATH_DISTANCES_KM; null where CAMS has no data. */
  aod: Array<number | null>;
  /** Precipitation at the observer, mm per hour. */
  precipitation: number;
}

export interface TwilitGlowFactors {
  canvasCover: number;
  canvas: number;
  lowBlock: number;
  midBlock: number;
  transmission: number;
  localLow: number;
  view: number;
  aod: number | null;
  aerosol: number;
  rain: number;
}

export interface TwilitGlowResult {
  score: number;
  factors: TwilitGlowFactors;
}

// Exact weights from kirklin/twilit src/lib/forecast/glow.ts
const CANVAS_WEIGHTS: Record<number, number> = { 0: 0.4, 25: 0.25, 50: 0.2, 100: 0.15 };
const LOW_PATH_WEIGHTS: Record<number, number> = {
  50: 0.1,
  100: 0.15,
  150: 0.2,
  200: 0.2,
  300: 0.2,
  400: 0.15,
};
const MID_PATH_WEIGHTS: Record<number, number> = {
  150: 0.3,
  200: 0.3,
  300: 0.25,
  400: 0.15,
};
const VIEW_WEIGHTS: Record<number, number> = { 0: 0.6, 25: 0.4 };
const AOD_DISTANCES = [0, 50, 100, 150, 200, 300] as const;

export const TWILIT_GLOW_LEVELS = [
  { level: '不烧', min: 0 },
  { level: '微烧', min: 0.08 },
  { level: '小烧', min: 0.2 },
  { level: '中烧', min: 0.35 },
  { level: '大烧', min: 0.55 },
  { level: '超级大烧', min: 0.75 },
] as const;

export function getTwilitGlowLabel(score: number): string {
  let label: string = TWILIT_GLOW_LEVELS[0].level;
  for (const entry of TWILIT_GLOW_LEVELS) {
    if (score >= entry.min) label = entry.level;
  }
  return label;
}

function indexOfDistance(distance: number): number {
  const index = PATH_DISTANCES_KM.indexOf(distance as (typeof PATH_DISTANCES_KM)[number]);
  if (index === -1) {
    throw new Error(`${distance} km is not a sampled path distance`);
  }
  return index;
}

function weighted(
  section: CloudLayersFraction[],
  weights: Record<number, number>,
  pick: (layers: CloudLayersFraction) => number
): number {
  return Object.entries(weights).reduce(
    (sum, [distance, weight]) => sum + weight * pick(section[indexOfDistance(Number(distance))]),
    0
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

const upperCover = (layers: CloudLayersFraction) => 1 - (1 - layers.mid) * (1 - layers.high);

export function localLowCover(section: CloudLayersFraction[]): number {
  return weighted(section, VIEW_WEIGHTS, (layers) => layers.low);
}

/**
 * Pure twilit scoring function (returns 0..1 score and physical multiplicative factors).
 */
export function scoreGlow(input: TwilitGlowInput): TwilitGlowResult {
  if (
    input.section.length !== PATH_DISTANCES_KM.length ||
    input.aod.length !== PATH_DISTANCES_KM.length
  ) {
    throw new Error('Glow input must cover every sampled path distance');
  }

  const canvasCover = weighted(input.section, CANVAS_WEIGHTS, upperCover);
  // Saturating response: a quarter of the sky in mid/high cloud already makes a good canvas;
  // an unbroken sheet loses texture.
  const canvas =
    Math.min(1, (1 - Math.exp(-canvasCover / 0.25)) / (1 - Math.exp(-4))) *
    (1 - 0.25 * smoothstep(0.85, 1, canvasCover));

  const lowBlock = weighted(input.section, LOW_PATH_WEIGHTS, (layers) => layers.low);
  const midBlock = weighted(input.section, MID_PATH_WEIGHTS, (layers) => layers.mid);
  const transmission = (1 - lowBlock) ** 1.5 * (1 - midBlock) ** 1.2;

  const localLow = localLowCover(input.section);
  const view = 1 - 0.95 * localLow ** 1.3;

  const aods = AOD_DISTANCES.map((d) => input.aod[indexOfDistance(d)]).filter(
    (v): v is number => v !== null && Number.isFinite(v)
  );
  const aod = aods.length > 0 ? aods.reduce((s, v) => s + v, 0) / aods.length : null;
  const aerosol = aod === null ? 1 : Math.exp(-1.1 * Math.max(0, aod - 0.12));

  const rain = Math.exp(-0.8 * Math.max(0, input.precipitation));

  return {
    score: clamp(canvas * transmission * view * aerosol * rain, 0, 1),
    factors: { canvasCover, canvas, lowBlock, midBlock, transmission, localLow, view, aod, aerosol, rain },
  };
}

export interface GlowEvaluationInput {
  type: 'sunrise' | 'sunset';
  eventIso: string; // e.g., "2026-12-30T17:16"
  azimuthDeg: number;
  section: CloudLayersFraction[];
  aod: Array<number | null>;
  precipitationMm: number;
  hasRemotePath: boolean;
}

export function evaluateGlow(input: GlowEvaluationInput): LandscapeScore {
  const label = input.type === 'sunrise' ? '朝霞' : '晚霞';
  const result = scoreGlow({
    section: input.section,
    aod: input.aod,
    precipitation: input.precipitationMm,
  });

  const { factors: f } = result;
  const finalProb = Math.round(result.score * 100);
  const twilitTag = getTwilitGlowLabel(result.score);

  const canvasPct = Math.round(f.canvasCover * 100);
  const lowPathPct = Math.round(f.lowBlock * 100);
  const midPathPct = Math.round(f.midBlock * 100);
  const localLowPct = Math.round(f.localLow * 100);

  let canvasNote = '';
  if (f.canvasCover < 0.08) {
    canvasNote = '0–100km 内中高云稀少，缺乏反射霞光的云层画布';
  } else if (f.canvasCover >= 0.85) {
    canvasNote = '中高云近乎铺满天空，云层缺乏层次且易显得阴沉';
  } else {
    canvasNote = `0–100km 内中高云画布覆盖约 ${canvasPct}%，适合承接低角度斜射红光`;
  }

  let pathNote = '';
  if (!input.hasRemotePath) {
    pathNote = '远端光路暂不可用，当前基于本地云量近似估算';
  } else if (f.transmission >= 0.65) {
    pathNote = '太阳方向 50–400km 光路通透，低角度阳光可顺利照亮本地云底';
  } else if (f.transmission >= 0.35) {
    pathNote = '远端光路存在部分低/中云团遮挡，可能出现局部透光或间歇霞光';
  } else if (midPathPct >= 65) {
    pathNote = `远端 150–400km 中云厚达 ${midPathPct}%，阴云边缘大概率阻断斜射光`;
  } else {
    pathNote = `太阳方位 50–400km 低云遮挡约 ${lowPathPct}%，地平线阳光受阻`;
  }

  let viewNote = '';
  if (localLowPct >= 70) {
    viewNote = `观景点及 25km 内低云覆盖 ${localLowPct}%（阴天遮顶），大幅压制观赏视野`;
  } else if (localLowPct >= 35) {
    viewNote = `近处存在一定低云 (${localLowPct}%)，可能部分遮蔽天际线`;
  } else {
    viewNote = '观景点附近低云稀少，仰视视野开阔';
  }

  const aodText =
    f.aod === null ? '无 CAMS 数据（中性 1.00）' : `AOD ${f.aod.toFixed(2)}（coeff ${f.aerosol.toFixed(2)}）`;
  const aodNote =
    f.aod === null
      ? '超出 CAMS 气溶胶预报时效，暂不扣减通透度分'
      : f.aod <= 0.2
        ? '空气洁净清透，霞光色泽纯净明亮'
        : f.aod <= 0.4
          ? '轻度气溶胶散射，利于暖金与柔粉层次'
          : '气溶胶偏高，空气较浑浊，霞光鲜艳度下降';

  const factors: PredictionFactor[] = [
    {
      id: 'canvas',
      label: '中高云画布 (0–100km)',
      score: round1(f.canvas * 100),
      maxScore: 100,
      valueText: `画布 ${canvasPct}% · 系数 ×${f.canvas.toFixed(2)}`,
      status: statusFromRatio(f.canvas),
      explanation: canvasNote,
    },
    {
      id: 'transmission',
      label: '光路透光率 (50–400km)',
      score: round1(f.transmission * 100),
      maxScore: 100,
      valueText: `低云阻 ${lowPathPct}% · 中云阻 ${midPathPct}% · ×${f.transmission.toFixed(2)}`,
      status: statusFromRatio(f.transmission),
      explanation: pathNote,
    },
    {
      id: 'view',
      label: '本地低云视野 (0–25km)',
      score: round1(f.view * 100),
      maxScore: 100,
      valueText: `低云 ${localLowPct}% · 系数 ×${f.view.toFixed(2)}`,
      status: statusFromRatio(f.view),
      explanation: viewNote,
    },
    {
      id: 'aerosol',
      label: 'CAMS 气溶胶与降水',
      score: round1(f.aerosol * f.rain * 100),
      maxScore: 100,
      valueText: `${aodText} · 降水 ${input.precipitationMm.toFixed(1)}mm/h`,
      status: statusFromRatio(f.aerosol * f.rain),
      explanation:
        input.precipitationMm >= 0.4
          ? `存在降水干扰 (×${f.rain.toFixed(2)})，显著降低霞光概率；${aodNote}`
          : aodNote,
    },
  ];

  // twilit peaks around 10 minutes before sunrise / after sunset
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
      : shiftIsoMinutes(input.eventIso, 10);

  let summary = '';
  if (localLowPct >= 75) {
    summary = `twilit 评级「${twilitTag}」：本地厚低云遮顶 (${localLowPct}%)，难现${label}`;
  } else if (f.transmission < 0.25) {
    summary = `twilit 评级「${twilitTag}」：太阳方向 50–400km 云墙阻断斜射光`;
  } else if (f.canvasCover < 0.08) {
    summary = `twilit 评级「${twilitTag}」：天气过于晴朗少云，缺乏火烧云画布`;
  } else if (result.score >= 0.55) {
    summary = `twilit 评级「${twilitTag}」：画布与光路俱佳，非常值得守候${label}`;
  } else if (result.score >= 0.2) {
    summary = `twilit 评级「${twilitTag}」：有望出现局部彩云或柔和${label}`;
  } else {
    summary = `twilit 评级「${twilitTag}」：${label}条件偏弱，建议结合 Windy 云图确认`;
  }

  return {
    type: input.type,
    probability: finalProb,
    level: scoreToLevel(finalProb),
    bestWindow: { start, end, peakTime },
    summary,
    azimuthDeg: Math.round(input.azimuthDeg),
    factors,
  };
}
