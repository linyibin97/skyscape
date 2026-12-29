import { scoreToLevel } from '@/lib/presets';
import type { LandscapeScore, PredictionFactor } from '@/types/weather';
import {
  clamp,
  formatHHMM,
  round1,
  statusFromRatio,
  trapezoidRatio,
} from './helpers';

export interface RimeHourInput {
  time: string;
  temperatureC: number;
  dewPointC: number;
  relativeHumidity: number;
  visibilityM: number;
  weatherCode: number;
  windSpeedKmh: number;
  precipitationMm: number;
}

export interface RimeHourlyResult {
  time: string;
  probability: number;
  isWetSubZero: boolean;
  factors: PredictionFactor[];
  summary: string;
}

export function isRimeWetSubZero(hour: RimeHourInput): boolean {
  const spread = hour.temperatureC - hour.dewPointC;
  return hour.temperatureC <= 0 && (hour.relativeHumidity >= 85 || spread <= 2.2);
}

export function evaluateRimeHourly(
  hour: RimeHourInput,
  consecutiveWetSubZeroHours: number
): RimeHourlyResult {
  const spread = Math.max(0, hour.temperatureC - hour.dewPointC);
  const isFogCode = hour.weatherCode === 45 || hour.weatherCode === 48;

  // 1. Sub-zero temperature window (35 pts + hard above-freezing gate)
  let tempRatio = 0;
  let freezeGate = 1;
  let tempNote = '';

  if (hour.temperatureC > 2.0) {
    freezeGate = 0;
    tempNote = `气温 ${hour.temperatureC.toFixed(1)}°C 明显高于冰点，无法形成雾凇`;
  } else if (hour.temperatureC > 0.5) {
    freezeGate = 0.06;
    tempNote = `气温 ${hour.temperatureC.toFixed(1)}°C 高于 0.5°C，过冷水滴难以冻结`;
  } else if (hour.temperatureC > -2.0) {
    tempRatio = 0.58 + ((0.5 - hour.temperatureC) / 2.5) * 0.42;
    tempNote = '接近冰点弱过冷区间，需高湿持续配合';
  } else if (hour.temperatureC >= -12.0) {
    tempRatio = 1.0;
    tempNote = `黄金结凇温度 (${hour.temperatureC.toFixed(1)}°C)，最易形成洁白蓬松雾凇`;
  } else if (hour.temperatureC >= -22.0) {
    tempRatio = trapezoidRatio(hour.temperatureC, -32, -12, -2, 0.5);
    tempNote = '深冷区间，若水汽充足仍易形成紧实晶体雾凇';
  } else {
    tempRatio = trapezoidRatio(hour.temperatureC, -35, -12, -2, 0.5);
    tempNote = '气温过低，空气水汽含量骤降，雾凇增厚放缓';
  }
  const tempScore = round1(clamp(tempRatio, 0, 1) * 35);

  // 2. Supercooled moisture & fog persistence (35 pts)
  const rhRatio = trapezoidRatio(hour.relativeHumidity, 60, 92, 100, 105);
  const spreadRatio = trapezoidRatio(spread, -1, 0, 1.1, 4.5);
  const fogBonus = isFogCode || hour.visibilityM < 2500 ? 0.14 : hour.visibilityM < 6000 ? 0.06 : 0;
  const accumBonus =
    consecutiveWetSubZeroHours >= 6
      ? 0.18
      : consecutiveWetSubZeroHours >= 4
        ? 0.12
        : consecutiveWetSubZeroHours >= 2
          ? 0.06
          : 0;

  const moistureRatio = clamp(0.50 * rhRatio + 0.35 * spreadRatio + fogBonus + accumBonus, 0, 1);
  const moistureScore = round1(moistureRatio * 35);

  let moistureNote = '';
  if (hour.relativeHumidity >= 90 && consecutiveWetSubZeroHours >= 4) {
    moistureNote = `已连续 ${consecutiveWetSubZeroHours}h 零下高湿，极利于过冷水滴持续结凇挂枝`;
  } else if (hour.relativeHumidity >= 86 || isFogCode) {
    moistureNote = isFogCode
      ? '预报出现雾/冻雾天气码，水汽条件极佳'
      : `相对湿度 ${Math.round(hour.relativeHumidity)}%、温露差 ${spread.toFixed(1)}°C，接近饱和`;
  } else {
    moistureNote = `湿度偏干 (${Math.round(hour.relativeHumidity)}%)，缺少过冷水雾来源`;
  }

  // 3. Gentle wind attachment dynamics (15 pts)
  let windRatio = 0;
  let windNote = '';
  if (hour.windSpeedKmh >= 5 && hour.windSpeedKmh <= 18) {
    windRatio = 1.0;
    windNote = '微风最利于过冷水滴持续吹附树枝迎风面';
  } else if (hour.windSpeedKmh < 5) {
    windRatio = 0.62 + (hour.windSpeedKmh / 5) * 0.25;
    windNote = '风速较静，雾凇仍可缓慢凝结但厚度一般';
  } else if (hour.windSpeedKmh <= 28) {
    windRatio = 1.0 - ((hour.windSpeedKmh - 18) / 10) * 0.65;
    windNote = '风力偏大，可能导致脆弱晶花局部脱落';
  } else {
    windRatio = 0.15;
    windNote = `强风 (${Math.round(hour.windSpeedKmh)}km/h)，易吹散或折落已挂枝的雾凇`;
  }
  const windScore = round1(clamp(windRatio, 0, 1) * 15);

  // 4. Precipitation interference (15 pts)
  let precipRatio = 1.0;
  let precipNote = '无明显降水覆盖，利于纯净晶状雾凇生长';
  if (hour.precipitationMm > 2.0) {
    precipRatio = 0.15;
    precipNote = `降水/降雪偏强 (${hour.precipitationMm.toFixed(1)}mm)，易形成积雪或雨凇而非蓬松雾凇`;
  } else if (hour.precipitationMm > 0.5) {
    precipRatio = 0.55;
    precipNote = `有轻度降水/小雪 (${hour.precipitationMm.toFixed(1)}mm)，可能混杂少量冰粒或积雪`;
  } else if (hour.precipitationMm > 0) {
    precipRatio = 0.85;
    precipNote = '微量飘雪或凝露，对雾凇影响不大';
  }
  const precipScore = round1(precipRatio * 15);

  const rawTotal = tempScore + moistureScore + windScore + precipScore;
  // Without sufficient supercooled moisture/fog, freezing temperatures alone cannot form rime ice.
  const dryAirGate = moistureRatio < 0.35 ? clamp(moistureRatio / 0.35, 0.1, 1) : 1;
  const finalProb = Math.round(clamp(rawTotal * freezeGate * dryAirGate, 0, 100));

  const factors: PredictionFactor[] = [
    {
      id: 'temp',
      label: '冰点温度窗口',
      score: tempScore,
      maxScore: 35,
      valueText: `${hour.temperatureC.toFixed(1)}°C`,
      status: hour.temperatureC > 0.5 ? 'bad' : statusFromRatio(tempRatio),
      explanation: tempNote,
    },
    {
      id: 'moisture',
      label: '过冷水汽与累积',
      score: moistureScore,
      maxScore: 35,
      valueText: `湿${Math.round(hour.relativeHumidity)}% · ΔT ${spread.toFixed(1)}°C · 连续${consecutiveWetSubZeroHours}h`,
      status: statusFromRatio(moistureRatio),
      explanation: moistureNote,
    },
    {
      id: 'wind',
      label: '微风附着动力学',
      score: windScore,
      maxScore: 15,
      valueText: `${Math.round(hour.windSpeedKmh)} km/h`,
      status: statusFromRatio(windRatio),
      explanation: windNote,
    },
    {
      id: 'precip',
      label: '降水干扰控制',
      score: precipScore,
      maxScore: 15,
      valueText: `${hour.precipitationMm.toFixed(1)} mm`,
      status: statusFromRatio(precipRatio),
      explanation: precipNote,
    },
  ];

  let summary = '';
  if (hour.temperatureC > 0.5) {
    summary = '当前气温高于冰点，不具备雾凇形成条件';
  } else if (finalProb >= 80) {
    summary = '极佳雾凇天气！清晨日出前至上午 10 点前观赏最佳';
  } else if (finalProb >= 65) {
    summary = '较高概率出现洁白雾凇，建议清晨趁气温回升前前往';
  } else if (finalProb >= 45) {
    summary = '有一定结凇迹象，背阴高处或河畔更易挂霜';
  } else {
    summary = '低温或水汽条件不足，预计难以形成明显雾凇';
  }

  return {
    time: hour.time,
    probability: finalProb,
    isWetSubZero: isRimeWetSubZero(hour),
    factors,
    summary,
  };
}

export function evaluateRimeDay(
  dayHours: Array<{ hour: RimeHourInput; result: RimeHourlyResult }>
): LandscapeScore {
  if (dayHours.length === 0) {
    return {
      type: 'rime',
      probability: 0,
      level: '极低',
      bestWindow: { start: '--:--', end: '--:--', peakTime: '--:--' },
      summary: '暂无逐小时气象数据',
      factors: [],
    };
  }

  let bestEntry = dayHours[0];
  for (const entry of dayHours) {
    if (entry.result.probability > bestEntry.result.probability) {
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
    type: 'rime',
    probability: peakProb,
    level: scoreToLevel(peakProb),
    bestWindow: {
      start: formatHHMM(dayHours[startIdx].hour.time),
      end: formatHHMM(dayHours[endIdx].hour.time),
      peakTime: formatHHMM(bestEntry.hour.time),
    },
    summary: bestEntry.result.summary,
    factors: bestEntry.result.factors,
  };
}
