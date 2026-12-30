'use client';

import type { DailyLandscapeForecast, HourlySeriesPoint, PressureLevelPoint } from '@/types/weather';
import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatTickLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[2]}/${m[3]} ${m[4]}h`;
}

const tooltipStyle: React.CSSProperties = {
  backgroundColor: '#faf6f1',
  border: '1px solid rgba(92, 64, 51, 0.18)',
  borderRadius: '20px',
  fontSize: '13px',
  color: '#5c4033',
  boxShadow: '0 8px 24px rgba(92, 64, 51, 0.10)',
  fontFamily: 'var(--font-sans)',
};

export function ForecastCharts({
  hourly72,
  selectedDay,
  elevationM,
}: {
  hourly72: HourlySeriesPoint[];
  selectedDay: DailyLandscapeForecast | undefined;
  elevationM: number;
}) {
  const chartData = useMemo(
    () =>
      hourly72.map((h) => ({
        time: h.time,
        label: formatTickLabel(h.time),
        seaOfCloudsProb: h.seaOfCloudsProb,
        rimeProb: h.rimeProb,
        cloudLow: h.cloudLow,
        cloudMid: h.cloudMid,
        cloudHigh: h.cloudHigh,
        temperature: h.temperature,
        dewPoint: h.dewPoint,
        precipitation: h.precipitation,
        windSpeed: h.windSpeed,
      })),
    [hourly72]
  );

  const solarMarkers = useMemo(() => {
    const markers: Array<{ label: string; tag: string; color: string }> = [];
    if (!selectedDay) return markers;
    const srTarget = `${selectedDay.date}T${selectedDay.sunrise.slice(0, 2)}`;
    const ssTarget = `${selectedDay.date}T${selectedDay.sunset.slice(0, 2)}`;
    const srHit = chartData.find((d) => d.time.startsWith(srTarget));
    const ssHit = chartData.find((d) => d.time.startsWith(ssTarget));
    if (srHit) markers.push({ label: srHit.label, tag: '日出', color: '#b87f4d' });
    if (ssHit) markers.push({ label: ssHit.label, tag: '日落', color: '#9c624d' });
    return markers;
  }, [chartData, selectedDay]);

  const profileData = useMemo(() => {
    const raw: PressureLevelPoint[] = selectedDay?.peakPressureProfile ?? [];
    return [...raw]
      .sort((a, b) => a.altitudeM - b.altitudeM)
      .map((p) => ({
        altitudeM: p.altitudeM,
        altLabel: `${p.altitudeM}m (${p.pressureHpa}hPa)`,
        rh: p.relativeHumidity,
        temp: p.temperatureC,
        cloud: p.cloudCover,
      }));
  }, [selectedDay]);

  const summitAltNearest = useMemo(() => {
    if (profileData.length === 0) return null;
    return profileData.reduce((best, cur) =>
      Math.abs(cur.altitudeM - elevationM) < Math.abs(best.altitudeM - elevationM) ? cur : best
    );
  }, [profileData, elevationM]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* 1. 72h Cloud Sea & Rime Probability (7-col) */}
      <div className="paper-card-steady p-4 sm:p-7 lg:col-span-7">
        <div className="mb-3 sm:mb-4">
          <h4 className="font-editorial text-[20px] font-medium text-[#5c4033] sm:text-[24px]">
            未来 72 小时 · 云海 &amp; 雾凇概率
          </h4>
          <p className="mt-0.5 text-[13px] text-[#7a6658] sm:text-[14px]">
            识别连续高概率窗口与清晨结凇 / 锁云峰值
          </p>
        </div>
        <div className="h-[210px] w-full sm:h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="cloudSeaOrg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b9d77" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="#8b9d77" stopOpacity={0.04} />
                </linearGradient>
                <linearGradient id="rimeOrg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#75a191" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="#75a191" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 4" stroke="rgba(92,64,51,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#5c4033', fontSize: 11, opacity: 0.72 }}
                interval={11}
                stroke="rgba(92,64,51,0.20)"
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#5c4033', fontSize: 11, opacity: 0.72 }}
                stroke="rgba(92,64,51,0.20)"
                unit="%"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#5c4033' }} />
              {solarMarkers.map((m) => (
                <ReferenceLine
                  key={m.tag}
                  x={m.label}
                  stroke={m.color}
                  strokeDasharray="4 4"
                  label={{ value: m.tag, fill: m.color, fontSize: 11, position: 'insideTopLeft' }}
                />
              ))}
              <Area
                type="monotone"
                dataKey="seaOfCloudsProb"
                name="云海概率 (%)"
                stroke="#6b8056"
                strokeWidth={2}
                fill="url(#cloudSeaOrg)"
              />
              <Area
                type="monotone"
                dataKey="rimeProb"
                name="雾凇概率 (%)"
                stroke="#75a191"
                strokeWidth={2}
                fill="url(#rimeOrg)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. 72h Cloud Layers (5-col) */}
      <div className="paper-card-steady p-4 sm:p-7 lg:col-span-5">
        <div className="mb-3 sm:mb-4">
          <h4 className="font-editorial text-[20px] font-medium text-[#5c4033] sm:text-[24px]">
            三层云量分布
          </h4>
          <p className="mt-0.5 text-[13px] text-[#7a6658] sm:text-[14px]">
            中高云适中利好火烧云，低云充沛利好云海
          </p>
        </div>
        <div className="h-[210px] w-full sm:h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 4" stroke="rgba(92,64,51,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#5c4033', fontSize: 10, opacity: 0.72 }}
                interval={17}
                stroke="rgba(92,64,51,0.20)"
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#5c4033', fontSize: 11, opacity: 0.72 }}
                stroke="rgba(92,64,51,0.20)"
                unit="%"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#5c4033' }} />
              <Area
                type="monotone"
                dataKey="cloudLow"
                name="低云 (%)"
                stroke="#8b9d77"
                fill="rgba(139,157,119,0.28)"
                strokeWidth={1.8}
              />
              <Area
                type="monotone"
                dataKey="cloudMid"
                name="中云 (%)"
                stroke="#d4a373"
                fill="rgba(212,163,115,0.26)"
                strokeWidth={1.8}
              />
              <Area
                type="monotone"
                dataKey="cloudHigh"
                name="高云 (%)"
                stroke="#b07660"
                fill="rgba(184,132,111,0.20)"
                strokeWidth={1.8}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Temperature, Dew Point & Freezing Line (5-col) */}
      <div className="paper-card-steady p-4 sm:p-7 lg:col-span-5">
        <div className="mb-3 sm:mb-4">
          <h4 className="font-editorial text-[20px] font-medium text-[#5c4033] sm:text-[24px]">
            气温 / 露点与冰点线
          </h4>
          <p className="mt-0.5 text-[13px] text-[#7a6658] sm:text-[14px]">
            气温 ≤ 0°C 且温露差小预示过冷雾凇
          </p>
        </div>
        <div className="h-[210px] w-full sm:h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 4" stroke="rgba(92,64,51,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#5c4033', fontSize: 10, opacity: 0.72 }}
                interval={17}
                stroke="rgba(92,64,51,0.20)"
              />
              <YAxis
                yAxisId="temp"
                tick={{ fill: '#5c4033', fontSize: 11, opacity: 0.72 }}
                stroke="rgba(92,64,51,0.20)"
                unit="°"
              />
              <YAxis
                yAxisId="rain"
                orientation="right"
                tick={{ fill: '#75a191', fontSize: 10 }}
                stroke="rgba(117,161,145,0.35)"
                tickFormatter={(v) => `${Number(v).toFixed(1)}mm`}
                width={52}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#5c4033' }} />
              <ReferenceLine
                yAxisId="temp"
                y={0}
                stroke="#75a191"
                strokeDasharray="4 4"
                label={{ value: '0°C 冰点', fill: '#4e7869', fontSize: 11, position: 'insideBottomRight' }}
              />
              <Bar
                yAxisId="rain"
                dataKey="precipitation"
                name="降水 (mm)"
                fill="rgba(117,161,145,0.36)"
                radius={[4, 4, 0, 0]}
              />
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="temperature"
                name="气温 (°C)"
                stroke="#5c4033"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="dewPoint"
                name="露点 (°C)"
                stroke="#c28c5c"
                strokeWidth={1.8}
                strokeDasharray="4 2"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 4. Vertical Atmospheric Profile vs Summit Elevation (7-col) */}
      <div className="paper-card-steady p-4 sm:p-7 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
          <div>
            <h4 className="font-editorial text-[20px] font-medium text-[#5c4033] sm:text-[24px]">
              云海峰值时刻 · 垂直大气剖面
            </h4>
            <p className="mt-0.5 text-[13px] text-[#7a6658] sm:text-[14px]">
              对比观景台 ({Math.round(elevationM)}m) 与 925–500hPa 湿度/气温
            </p>
          </div>
          {selectedDay && (
            <span className="blob-badge blob-sage tabular-nums">
              {selectedDay.date} · 峰值 {selectedDay.scores.seaOfClouds.bestWindow.peakTime}
            </span>
          )}
        </div>
        <div className="h-[220px] w-full sm:h-[250px]">
          {profileData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={profileData}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 4" stroke="rgba(92,64,51,0.12)" />
                <XAxis
                  xAxisId="rh"
                  type="number"
                  domain={[0, 100]}
                  tick={{ fill: '#5c4033', fontSize: 11, opacity: 0.72 }}
                  unit="%"
                />
                <XAxis
                  xAxisId="temp"
                  type="number"
                  orientation="top"
                  tick={{ fill: '#8c5a32', fontSize: 11 }}
                  unit="°C"
                />
                <YAxis
                  dataKey="altLabel"
                  type="category"
                  width={114}
                  tick={{ fill: '#5c4033', fontSize: 11 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#5c4033' }} />
                {summitAltNearest && (
                  <ReferenceLine
                    xAxisId="rh"
                    y={summitAltNearest.altLabel}
                    stroke="#5c4033"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    label={{
                      value: `观景台 ${Math.round(elevationM)}m`,
                      fill: '#5c4033',
                      fontSize: 10,
                      fontWeight: 600,
                      position: 'insideBottomRight',
                      dy: -2,
                      style: { paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 },
                    }}
                  />
                )}
                <Bar
                  xAxisId="rh"
                  dataKey="rh"
                  name="相对湿度 (%)"
                  fill="rgba(139,157,119,0.55)"
                  barSize={16}
                  radius={[0, 6, 6, 0]}
                />
                <Bar
                  xAxisId="rh"
                  dataKey="cloud"
                  name="层云量 (%)"
                  fill="rgba(92,64,51,0.22)"
                  barSize={10}
                  radius={[0, 6, 6, 0]}
                />
                <Line
                  xAxisId="temp"
                  type="monotone"
                  dataKey="temp"
                  name="气温 (°C)"
                  stroke="#b57a49"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#b57a49', stroke: '#faf6f1', strokeWidth: 1.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-[14px] text-[#5c4033]/58">
              暂无垂直气压剖面数据
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
