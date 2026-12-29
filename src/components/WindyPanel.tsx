'use client';

import {
  WINDY_EMBED_OVERLAYS,
  buildWindyDeepLinks,
  buildWindyEmbedUrl,
} from '@/lib/presets';
import type { WindyOverlay } from '@/types/weather';
import { ExternalLink, Layers, Sparkles, Wind } from 'lucide-react';
import React, { useMemo, useState } from 'react';

export function WindyPanel({
  lat,
  lon,
  locationName,
}: {
  lat: number;
  lon: number;
  locationName: string;
}) {
  const [overlay, setOverlay] = useState<WindyOverlay>('clouds');
  const embedUrl = useMemo(() => buildWindyEmbedUrl(lat, lon, overlay, 8), [lat, lon, overlay]);
  const deepLinks = useMemo(() => buildWindyDeepLinks(lat, lon, 9), [lat, lon]);

  return (
    <section className="glass-card overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25">
            <Wind className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 sm:text-base">
              Windy 云图协同与会员深链
            </h3>
            <p className="text-xs text-slate-400">
              内嵌免费图层快速核验；点击下方专业图层直达 Windy 官网复用浏览器 Premium 会员
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/70 p-1">
          <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400" />
          {WINDY_EMBED_OVERLAYS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOverlay(item.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                overlay === item.id
                  ? 'bg-rose-500/22 text-rose-200 ring-1 ring-rose-400/35'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-[380px] w-full bg-slate-950 sm:h-[440px]">
        <iframe
          key={`${lat.toFixed(3)}-${lon.toFixed(3)}-${overlay}`}
          title={`Windy ${locationName} ${overlay} 云图`}
          src={embedUrl}
          className="h-full w-full border-0"
          loading="lazy"
          allowFullScreen
        />
      </div>

      <div className="border-t border-slate-800/80 bg-slate-950/50 p-4">
        <div className="mb-3 flex items-center gap-1.5 text-xs text-amber-200/90">
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          <span>
            Windy Premium 会员专属推荐（新标签直达当前坐标，自动复用 1h 步长 / ECMWF / 探空图）：
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {deepLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-slate-800/90 bg-slate-900/65 p-3 transition hover:border-cyan-400/40 hover:bg-slate-800/75"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 group-hover:text-cyan-200">
                  {link.label}
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500 transition group-hover:text-cyan-300" />
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{link.desc}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
