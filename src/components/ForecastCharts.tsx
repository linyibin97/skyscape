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
  // "2026-12-29T06:00" -> "12/29 06h"
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[2]}/${m[3]} ${m[4]}h`;
}

const tooltipStyle = {
  backgroundColor: 'rgba(11, 18, 34, 0.94)',
  border: '1px solid rgba(148, 163, 184, 0.25)',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#e2e8f0',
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

  // Reference lines for sunrise/sunset within next 72h
  const solarMarkers = useMemo(() => {
    const markers: Array<{ label: string; tag: string; color: string }> = [];
    if (!selectedDay) return markers;
    const srTarget = `${selectedDay.date}T${selectedDay.sunrise.slice(0, 2)}`;
    const ssTarget = `${selectedDay.date}T${selectedDay.sunset.slice(0, 2)}`;
    const srHit = chartData.find((d) => d.time.startsWith(srTarget));
    const ssHit = chartData.find((d) => d.time.startsWith(ssTarget));
    if (srHit) markers.push({ label: srHit.label, tag: '日出', color: '#f59e0b' });
    if (ssHit) markers.push({ label: ssHit.label, tag: '日落', color: '#f43f5e' });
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
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {/* 1. 72h Cloud Sea & Rime Probability */}
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-100">
              未来 72 小时 · 云海 & 雾凇概率曲线
            </h4>
            <p className="text-[11px] text-slate-400">
              识别连续高概率窗口与清晨结凇/锁云峰值
            </p>
          </div>
        </div>
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="cloudSeaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="rimeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7dd3fc" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#7dd3fc" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                interval={11}
                stroke="rgba(148,163,184,0.2)"
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                stroke="rgba(148,163,184,0.2)"
                unit="%"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#cbd5e1' }} />
              {solarMarkers.map((m) => (
                <ReferenceLine
                  key={m.tag}
                  x={m.label}
                  stroke={m.color}
                  strokeDasharray="4 4"
                  label={{ value: m.tag, fill: m.color, fontSize: 10, position: 'insideTopLeft' }}
                />
              ))}
              <Area
                type="monotone"
                dataKey="seaOfCloudsProb"
                name="云海概率 (%)"
                stroke="#22d3ee"
                strokeWidth={2}
                fill="url(#cloudSeaGrad)"
              />
              <Area
                type="monotone"
                dataKey="rimeProb"
                name="雾凇概率 (%)"
                stroke="#7dd3fc"
                strokeWidth={2}
                fill="url(#rimeGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. 72h Cloud Layers */}
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3">
          <h4 className="text-sm font-semibold text-slate-100">
            未来 72 小时 · 高 / 中 / 低三层云量分布
          </h4>
          <p className="text-[11px] text-slate-400">
            中高云适中利好火烧云画布，低云充沛且低于山顶利好云海
          </p>
        </div>
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                interval={11}
                stroke="rgba(148,163,184,0.2)"
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                stroke="rgba(148,163,184,0.2)"
                unit="%"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#cbd5e1' }} />
              {solarMarkers.map((m) => (
                <ReferenceLine
                  key={m.tag}
                  x={m.label}
                  stroke={m.color}
                  strokeDasharray="4 4"
                  label={{ value: m.tag, fill: m.color, fontSize: 10, position: 'insideTopLeft' }}
                />
              ))}
              <Area
                type="monotone"
                dataKey="cloudLow"
                name="低云 (%)"
                stroke="#22d3ee"
                fill="rgba(34,211,238,0.28)"
                strokeWidth={1.8}
              />
              <Area
                type="monotone"
                dataKey="cloudMid"
                name="中云 (%)"
                stroke="#f59e0b"
                fill="rgba(245,158,11,0.22)"
                strokeWidth={1.8}
              />
              <Area
                type="monotone"
                dataKey="cloudHigh"
                name="高云 (%)"
                stroke="#f43f5e"
                fill="rgba(244,63,94,0.18)"
                strokeWidth={1.8}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Temperature, Dew Point, Freezing Line & Precip */}
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3">
          <h4 className="text-sm font-semibold text-slate-100">
            气温 / 露点 / 0°C 冰点线与降水
          </h4>
          <p className="text-[11px] text-slate-400">
            气温 ≤ 0°C 且与露点贴近（温露差小）预示过冷雾凇或起雾
          </p>
        </div>
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                interval={11}
                stroke="rgba(148,163,184,0.2)"
              />
              <YAxis
                yAxisId="temp"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                stroke="rgba(148,163,184,0.2)"
                unit="°"
              />
              <YAxis
                yAxisId="rain"
                orientation="right"
                tick={{ fill: '#64748b', fontSize: 10 }}
                stroke="rgba(148,163,184,0.12)"
                unit="mm"
                width={38}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#cbd5e1' }} />
              <ReferenceLine
                yAxisId="temp"
                y={0}
                stroke="#7dd3fc"
                strokeDasharray="4 4"
                label={{ value: '0°C 冰点', fill: '#7dd3fc', fontSize: 10, position: 'insideBottomRight' }}
              />
              <Bar
                yAxisId="rain"
                dataKey="precipitation"
                name="降水 (mm)"
                fill="rgba(56,189,248,0.35)"
                radius={[2, 2, 0, 0]}
              />
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="temperature"
                name="气温 (°C)"
                stroke="#fb923c"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="dewPoint"
                name="露点 (°C)"
                stroke="#38bdf8"
                strokeWidth={1.8}
                strokeDasharray="4 2"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 4. Vertical Atmospheric Profile vs Summit Elevation */}
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-100">
              云海峰值时刻 · 垂直大气剖面 (925–500hPa)
            </h4>
            <p className="text-[11px] text-slate-400">
              对比观景台海拔 ({Math.round(elevationM)}m) 与各气压层湿度/气温，直观判断是否身处云海之上
            </p>
          </div>
          {selectedDay && (
            <span className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-200 tabular-nums">
              {selectedDay.date} · 峰值 {selectedDay.scores.seaOfClouds.bestWindow.peakTime}
            </span>
          )}
        </div>
        <div className="h-[240px] w-full">
          {profileData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={profileData}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis
                  xAxisId="rh"
                  type="number"
                  domain={[0, 100]}
                  tick={{ fill: '#22d3ee', fontSize: 10 }}
                  unit="%"
                />
                <XAxis
                  xAxisId="temp"
                  type="number"
                  orientation="top"
                  tick={{ fill: '#fb923c', fontSize: 10 }}
                  unit="°C"
                />
                <YAxis
                  dataKey="altLabel"
                  type="category"
                  width={108}
                  tick={{ fill: '#cbd5e1', fontSize: 10 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11, color: '#cbd5e1' }} />
                {summitAltNearest && (
                  <ReferenceLine
                    xAxisId="rh"
                    y={summitAltNearest.altLabel}
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    label={{
                      value: `观景台 ${Math.round(elevationM)}m`,
                      fill: '#fbbf24',
                      fontSize: 10,
                      position: 'insideTopRight',
                    }}
                  />
                )}
                <Bar
                  xAxisId="rh"
                  dataKey="rh"
                  name="相对湿度 (%)"
                  fill="rgba(34,211,238,0.38)"
                  barSize={16}
                  radius={[0, 4, 4, 0]}
                />
                <Bar
                  xAxisId="rh"
                  dataKey="cloud"
                  name="层云量 (%)"
                  fill="rgba(148,163,184,0.28)"
                  barSize={10}
                  radius={[0, 4, 4, 0]}
                />
                <Line
                  xAxisId="temp"
                  type="monotone"
                  dataKey="temp"
                  name="气温 (°C)"
                  stroke="#fb923c"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#fb923c' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              暂无垂直气压剖面数据
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
