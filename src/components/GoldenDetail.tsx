'use client';

import { useState } from 'react';
import { Sunrise, Sunset } from 'lucide-react';
import {
  bestSession,
  expired,
  label,
  MODELS,
  PHASE_NAME,
  PHASES,
  type Phase,
  type SiteForecast,
  type GoldenDay,
} from '@/lib/golden-mountain/catalog';
import { LANDSCAPE_META } from '@/lib/presets';
import { useBeijingClock } from '@/hooks/useGoldenForecast';

export function dayLabel(day?: GoldenDay) {
  if (!day) return '—';
  const sessions = PHASES.map((p) => day[p]);
  return label(bestSession(sessions)!);
}

const FACTORS = {
  summit: ['峰顶晴朗', '主峰高度的湿度和云量'],
  ray: ['阳光路径通透', '来光方向 35、80 km 处的云层'],
  sight: ['机位视线通畅', '观景台云雾及山前遮挡'],
  dry: ['降水较少', '机位与峰顶每小时降水均低于 0.2 mm'],
};

export function GoldenDetail({
  forecast,
  day,
  initialPhase,
  onSelectDay,
}: {
  forecast: SiteForecast;
  day: GoldenDay;
  initialPhase: Phase;
  onSelectDay: (date: string) => void;
}) {
  const now = useBeijingClock();
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const s = day[phase];
  const valid = s.models.filter((m) => m.probability !== null);
  const delta = valid.length === 2 ? Math.abs(valid[0].probability! - valid[1].probability!) : null;
  const event = phase === 'sunrise' ? '首照' : '末照';
  return (
    <div className="space-y-5 pt-5 text-sm text-[#5c4033]">
      <div className="grid gap-3 sm:grid-cols-2">
        {PHASES.map((p) => {
          const item = day[p];
          const Icon = p === 'sunrise' ? Sunrise : Sunset;
          return (
            <button
              type="button"
              key={p}
              onClick={() => setPhase(p)}
              aria-pressed={phase === p}
              className={
                'organic-pill flex cursor-pointer items-center justify-between rounded-[22px] border p-4 text-left sm:p-5 ' +
                (p === phase
                  ? 'border-[#5c4033] bg-[#5c4033] text-[#faf6f1]'
                  : 'border-[#e9e0d4] bg-[#faf6f1] hover:border-[#c4b5a5]')
              }
            >
              <span>
                <span className="flex items-center gap-2 font-medium">
                  <Icon size={19} />
                  {PHASE_NAME[p]}金山
                </span>
                <span className="mt-2 block text-[13px]">
                  {item.start ? item.start + '–' + item.end : '无直射光窗口'}{' '}
                  {expired(item, now) ? '· 已结束' : ''}
                </span>
              </span>
              <strong className="font-editorial text-2xl font-medium sm:text-3xl">
                {label(item)}
              </strong>
            </button>
          );
        })}
      </div>
      {forecast.rateLimited && <p role="status">气象服务限流，部分集合预报暂缺。</p>}
      {s.start ? (
        <>
          <dl className="grid grid-cols-2 gap-4 rounded-[20px] bg-[#faf6f1] p-5 sm:grid-cols-4">
            {[
              ['建议到达', s.arrival],
              ['峰顶' + event, phase === 'sunrise' ? s.start : s.end],
              ['当地' + PHASE_NAME[phase], s.solarTime],
              ['观赏窗口', s.start + '–' + s.end],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs text-[#7a6658]">{name}</dt>
                <dd className="mt-1 font-editorial text-lg">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs leading-5">
            北京时间 · 建议提前 30
            分钟到达。当地日出日落以水平地平线为准，峰顶受光时间另计山脊遮挡。请核实景区开放时间与通行条件。
          </p>
          {s.factors && (
            <div>
              <h3 className="text-xl">观赏条件</h3>
              <p className="mb-4 mt-1 text-xs">
                各条件达标的集合成员比例，越高越有利。总概率要求同一成员同时满足全部条件。
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {(Object.keys(FACTORS) as (keyof typeof FACTORS)[]).map((k) => (
                  <div key={k} className="rounded-[20px] border border-[#e9e0d4] p-4">
                    <div className="flex justify-between">
                      <span>{FACTORS[k][0]}</span>
                      <span>{s.factors![k]}%</span>
                    </div>
                    <div className="my-2 h-2 overflow-hidden rounded-full bg-[#e9e0d4]">
                      <div
                        className="organic-bar h-full rounded-full bg-[#8b9d77]"
                        style={{ width: s.factors![k] + '%' }}
                      />
                    </div>
                    <p className="text-xs text-[#7a6658]">{FACTORS[k][1]}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-[20px] bg-[#faf6f1] p-4 leading-6">
            {s.models.map((m) => (
              <p key={m.model} className="flex flex-wrap justify-between gap-x-3">
                <strong>
                  {m.model === 'ecmwf_ifs025' ? 'ECMWF ENS' : 'GFS GEFS'} ·{' '}
                  {m.probability === null ? '缺报' : m.probability + '%'}
                </strong>
                <span>
                  达标 {m.passed} · 有效 {m.valid}/{MODELS[m.model]}
                </span>
              </p>
            ))}
            <p className="mt-2 text-[13px]">
              {delta !== null
                ? '两模式等权平均，相差 ' + delta + ' 个百分点。'
                : valid.length
                  ? '仅一个模式有效，按单模式估算。'
                  : '有效成员不足，仅展示天文窗口。'}
              集合预报参考概率尚未经长期实拍校准，相邻机位可能共用同一气象网格。
            </p>
          </div>
        </>
      ) : (
        <p className="rounded-[20px] bg-[#faf6f1] p-5 leading-6">
          {s.status === 'backlit'
            ? '该时段阳光从山体另一侧照来，机位所见坡面处于背光方向。'
            : '地形遮挡，未找到可用的低角度直射光窗口。'}
          当地{PHASE_NAME[phase]} {s.solarTime}。
        </p>
      )}
      <h3 className="text-xl">未来 7 天 · 晨昏趋势</h3>
      <div className="grid grid-cols-7 gap-0.5 text-center tabular-nums sm:gap-2">
        {forecast.days.map((d) => (
          <button
            type="button"
            key={d.date}
            aria-label={d.date + ' 观测趋势'}
            aria-pressed={d.date === day.date}
            onClick={() => onSelectDay(d.date)}
            className={
              'cursor-pointer rounded-xl py-2 text-[11px] sm:text-sm ' +
              (d.date === day.date ? 'bg-[#e9e0d4]' : 'hover:bg-[#faf6f1]')
            }
          >
            <span className="flex h-24 items-end justify-center gap-1 border-b border-[#e9e0d4]">
              {PHASES.map((p) => (
                <span
                  key={p}
                  className="w-2 rounded-t sm:w-4"
                  style={{
                    backgroundColor: LANDSCAPE_META[p].color,
                    height: (d[p].probability ?? 0) + '%',
                  }}
                />
              ))}
            </span>
            <span className="my-1 block">{d.date.slice(5)}</span>
            {PHASES.map((p) => (
              <span
                key={p}
                title={PHASE_NAME[p] + label(d[p])}
                className={'block ' + LANDSCAPE_META[p].textClass}
              >
                {d[p].probability === null ? '—' : label(d[p])}
              </span>
            ))}
          </button>
        ))}
      </div>
      <p className="flex flex-wrap items-center justify-center gap-3 text-xs">
        {PHASES.map((p) => (
          <span key={p} className={LANDSCAPE_META[p].textClass}>
            <span style={{ color: LANDSCAPE_META[p].color }}>●</span> {PHASE_NAME[p]}（
            {p === 'sunrise' ? '上行' : '下行'}）
          </span>
        ))}
        <span>— 无窗口或缺报</span>
      </p>
    </div>
  );
}
