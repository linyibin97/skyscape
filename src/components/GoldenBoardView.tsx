'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, MountainSnow, Sunrise, Sunset, Clock3 } from 'lucide-react';
import { useState } from 'react';
import { useGoldenForecast, useBeijingClock } from '@/hooks/useGoldenForecast';
import {
  bestSession,
  boardUrl,
  expired,
  filters,
  geometry,
  horizonDays,
  horizons,
  label,
  listedSessions,
  MOUNTAINS,
  mountainOf,
  periods,
  PHASE_NAME,
  siteUrl,
  type GoldenBoard,
  type Session,
} from '@/lib/golden-mountain/catalog';
import { levelBadgeClass } from './LandscapeBadge';
import { LANDSCAPE_META, scoreToLevel } from '@/lib/presets';
import { GitHubLink } from './GitHubLink';

function WindowRow({ s, now }: { s: Session; now: string }) {
  const Icon = s.phase === 'sunrise' ? Sunrise : Sunset;
  const ended = expired(s, now);
  const single = s.models.filter((m) => m.probability !== null).length === 1;
  return (
    <div
      className={
        'flex flex-wrap items-center gap-1 text-[12px] sm:gap-2 sm:text-[13px] ' +
        (ended || !s.start ? 'text-[#7a6658]' : 'text-[#5c4033]')
      }
    >
      <Icon size={16} aria-hidden="true" />
      {PHASE_NAME[s.phase]}
      <span className="tabular-nums">{s.start && s.start + '–' + s.end}</span>
      <span className="ml-auto">{ended ? '已结束' : s.start ? s.date.slice(5) : ''}</span>
      <strong className="min-w-10 text-right tabular-nums">
        {label(s)}
        {single && <small className="ml-1 font-normal">单模式</small>}
      </strong>
    </div>
  );
}

export function GoldenBoardView() {
  const f = filters(useSearchParams());
  const [retry, setRetry] = useState(0);
  const { data, error } = useGoldenForecast<GoldenBoard>('/api/golden-mountain', retry);
  const now = useBeijingClock();
  const groups = MOUNTAINS.map((mountain) => {
    const forecasts = data?.mountains.find((g) => g.mountain.id === mountain.id)?.forecasts;
    const rows = mountain.sites
      .map((site) => {
        const days = forecasts?.find((entry) => entry.site.id === site.id)?.days;
        const sessions = days?.length ? listedSessions(days, f, now) : [];
        const best = bestSession(sessions, now);
        const score = best && !expired(best, now) ? (best.probability ?? -1) : -1;
        return { site, sessions, best, score, days };
      })
      .sort((a, b) => b.score - a.score);
    return { mountain, rows };
  }).sort((a, b) => b.rows[0].score - a.rows[0].score);
  const all = groups.flatMap((g) => g.rows);
  const top = all.find((r) => r.score > 0);
  const next = all
    .flatMap((row) =>
      horizonDays(row.days ?? [], f).flatMap((day) =>
        [day.sunrise, day.sunset]
          .filter(
            (s) =>
              s.start &&
              s.probability !== null &&
              s.probability > 0 &&
              s.date + 'T' + s.start >= now &&
              (f.period === 'all' || f.period === s.phase),
          )
          .map((s) => ({ s, site: row.site })),
      ),
    )
    .sort((a, b) => (a.s.date + a.s.start).localeCompare(b.s.date + b.s.start))[0];
  const rateLimited = data?.mountains.some((m) => m.forecasts.some((s) => s.rateLimited));
  const missing = all.some((r) => !r.days || r.sessions.some((s) => s.status === 'missing'));
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-8 sm:px-8 sm:py-12">
      <section className="grid items-center gap-7 lg:grid-cols-2">
        <div>
          <span className="blob-badge blob-sage">
            <MountainSnow size={16} /> 4 座雪山 · 8 个固定机位
          </span>
          <h1 className="mt-4 text-[34px] leading-tight sm:text-[48px]">
            追逐雪山之巅的
            <br />
            第一缕金光
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-7 text-[#7a6658]">
            从晨光到夕照，比较不同机位的峰顶受光时间、山前云雾和远处云层，选好出发时机。
          </p>
        </div>
        <div className="paper-card-steady p-6 sm:p-8">
          <div className="flex justify-between text-[13px] text-[#7a6658]">
            <span>{horizons[f.horizon]} · 推荐机位</span>
            <span>
              高概率机位{' '}
              {all.some((r) => r.score >= 0) ? all.filter((row) => row.score >= 65).length : '—'} /{' '}
              {all.length}
            </span>
          </div>
          {top && top.best ? (
            <Link
              href={siteUrl(top.site, f, top.best.date, top.best.phase)}
              className="my-5 flex items-center justify-between gap-2"
            >
              <div>
                <h2 className="text-[20px] sm:text-[28px]">
                  {mountainOf(top.site).name} · {top.site.name}
                </h2>
                <p className="mt-1 text-sm">
                  {top.best.date.slice(5)} · {PHASE_NAME[top.best.phase]}金山 {top.best.start}–
                  {top.best.end}
                </p>
              </div>
              <span className="shrink-0 font-editorial text-4xl text-[#5c4033] sm:text-5xl">
                {top.score}%
                {top.best.models.filter((m) => m.probability !== null).length === 1 && (
                  <small className="mt-1 block text-right text-xs">单模式</small>
                )}
              </span>
            </Link>
          ) : (
            <p className="my-6 text-lg">
              {error || (!data ? '正在汇集晨昏预报…' : '所选时段暂无可推荐的机位')}
            </p>
          )}
          <div className="flex items-center gap-2 border-t border-[#5c4033]/12 pt-4 text-[13px]">
            <Clock3 size={15} />
            {next
              ? '下一窗口 · ' + next.site.name + ' ' + next.s.date.slice(5) + ' ' + next.s.start
              : '所选时段暂无后续有效预报'}
          </div>
        </div>
      </section>
      <div className="my-7 flex flex-wrap justify-between gap-3 sm:mt-12">
        {(['horizon', 'period'] as const).map((k) => (
          <nav
            aria-label={k === 'horizon' ? '日期范围' : '观赏时段'}
            key={k}
            className="flex items-center rounded-full border border-[#e9e0d4] bg-white p-1"
          >
            {Object.entries(k === 'horizon' ? horizons : periods).map(([value, text]) => (
              <Link
                key={value}
                replace
                scroll={false}
                href={boardUrl({ ...f, [k]: value })}
                aria-current={f[k] === value ? 'true' : undefined}
                className={
                  'organic-pill rounded-full px-3 py-2 text-[13px] sm:px-5 ' +
                  (f[k] === value
                    ? 'bg-[#5c4033] text-[#faf6f1]'
                    : 'text-[#5c4033]/75 hover:bg-[#8b9d77]/20 hover:text-[#5c4033]')
                }
              >
                {text}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      {rateLimited && (
        <p role="status" className="mb-5 rounded-2xl bg-[#e9e0d4] px-4 py-3 text-sm text-[#5c4033]">
          气象服务暂时限流。缺报的机位仍显示受光时间，预报恢复后会自动更新。
        </p>
      )}
      {error && (
        <button className="handmade-btn-secondary mb-4" onClick={() => setRetry((v) => v + 1)}>
          重新加载
        </button>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        {groups.map(({ mountain, rows }) => (
          <article key={mountain.id} className="paper-card-steady p-5 sm:p-7">
            <div className="mb-5 flex items-center gap-3">
              <span className="blob-icon flex h-11 w-11 items-center justify-center bg-[#8b9d77]/18 text-[#4a5e38]">
                <MountainSnow />
              </span>
              <div>
                <h2 className="text-[25px]">{mountain.name}</h2>
                <p className="mt-0.5 text-[13px] text-[#7a6658]">
                  {mountain.region} · {mountain.peak} {mountain.elevation} m
                </p>
              </div>
            </div>
            {rows.map(({ site, best, score, sessions }) => (
              <Link
                key={site.id}
                href={siteUrl(
                  site,
                  f,
                  best?.date ?? '',
                  best?.phase ?? (f.period === 'all' ? undefined : f.period),
                )}
                prefetch={false}
                className="organic-pill mt-3 block space-y-2 rounded-[22px] border border-[#e9e0d4] bg-[#faf6f1] p-4 hover:border-[#c4b5a5] hover:bg-[#fffdfa]"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg">{site.name}</h3>
                  <ArrowUpRight size={17} className="text-[#7a6658]" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-[#7a6658]">
                  海拔 {site.elevation} m · 距主峰 {geometry(site).distance} km
                  {score >= 0 && (
                    <span className={`blob-badge ${levelBadgeClass(score)}`}>
                      {scoreToLevel(score)}
                    </span>
                  )}
                </div>
                {sessions.map((s) => (
                  <WindowRow key={s.phase} s={s} now={now} />
                ))}
                {!sessions.length && (
                  <p className="text-sm">{error || (data ? '预报暂缺' : '正在计算…')}</p>
                )}
                {best && score >= 0 && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#e9e0d4]">
                    <div
                      className={`organic-bar h-full rounded-full bg-gradient-to-r ${LANDSCAPE_META[best.phase].barClass}`}
                      style={{ width: score + '%' }}
                    />
                  </div>
                )}
              </Link>
            ))}
          </article>
        ))}
      </div>
      <footer className="mt-8 flex flex-wrap items-center justify-between gap-5 border-t border-[#e9e0d4] pt-6 text-[13px] leading-relaxed text-[#7a6658]">
        <p className="max-w-2xl">
          北京时间 · 高概率指参考概率 ≥ 65%。ECMWF ENS 与 GFS GEFS
          集合成员满足观赏条件的比例仅供参考，尚未经长期实拍校准。
          {data && missing && '部分时段资料不足，已保留受光时间。'}
          <br />
          数据来自 Open-Meteo、Mapzen Terrain Tiles 和 © OpenStreetMap contributors。
        </p>
        <GitHubLink />
      </footer>
    </div>
  );
}
