'use client';

import {
  WINDY_EMBED_OVERLAYS,
  buildWindyDeepLinks,
  buildWindyEmbedUrl,
} from '@/lib/presets';
import type { WindyOverlay } from '@/types/weather';
import { ExternalLink, Layers, Leaf, Wind } from 'lucide-react';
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
    <section className="paper-card-steady overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[#e9e0d4] px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-7 sm:py-5">
        <div className="flex items-center gap-3">
          <div className="blob-icon flex h-10 w-10 shrink-0 items-center justify-center bg-[#d4a373]/28 text-[#5c4033]">
            <Wind className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-editorial text-[20px] font-medium leading-[1.25] text-[#5c4033] sm:text-[24px]">
              Windy 云图协同与会员深链
            </h3>
            <p className="mt-1 text-[13px] text-[#5c4033]/68 sm:text-[14px]">
              内嵌免费图层快速核验；点击下方链接直达 Windy 官网复用浏览器 Premium 会员
            </p>
          </div>
        </div>

        <div className="flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[#e9e0d4] bg-[#faf6f1] p-1 sm:gap-1">
          <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 shrink-0 text-[#8b9d77] sm:ml-2" />
          {WINDY_EMBED_OVERLAYS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOverlay(item.id)}
              className={`organic-pill shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium sm:px-3 sm:text-[13px] ${
                overlay === item.id
                  ? 'bg-[#5c4033] text-[#faf6f1]'
                  : 'text-[#5c4033]/72 hover:bg-[#8b9d77]/20 hover:text-[#5c4033]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-[300px] w-full bg-[#e9e0d4] sm:h-[420px]">
        <iframe
          key={`${lat.toFixed(3)}-${lon.toFixed(3)}-${overlay}`}
          title={`Windy ${locationName} ${overlay} 云图`}
          src={embedUrl}
          className="h-full w-full border-0"
          loading="lazy"
          allowFullScreen
        />
      </div>

      <div className="border-t border-[#e9e0d4] bg-[#faf6f1] p-4 sm:p-7">
        <div className="mb-4 flex items-center gap-2 text-[14px] font-medium text-[#5c4033]/80">
          <Leaf className="h-4 w-4 text-[#8b9d77]" />
          <span>
            Windy Premium 会员专属深链（新标签打开当前坐标，复用 1h 步长 / ECMWF / 探空图）：
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {deepLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="organic-pill flex flex-col justify-between rounded-[24px] border border-[#e9e0d4] bg-[#ffffff] p-4 hover:border-[#c4b5a5] hover:bg-[#fffdfa]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-editorial text-[16px] font-medium text-[#5c4033]">
                  {link.label}
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#8b9d77]" />
              </div>
              <p className="mt-2 text-[13px] leading-[1.6] text-[#5c4033]/70">{link.desc}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
