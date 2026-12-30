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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#5c4033]/12 px-6 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="blob-icon flex h-10 w-10 items-center justify-center bg-[#d4a373]/28 text-[#5c4033]">
            <Wind className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="font-editorial text-[24px] font-medium leading-[1.2] text-[#5c4033]">
              Windy 云图协同与会员深链
            </h3>
            <p className="mt-1 text-[14px] text-[#5c4033]/68">
              内嵌免费图层快速核验；点击下方链接直达 Windy 官网复用浏览器 Premium 会员
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full bg-[#faf6f1]/80 p-1">
          <Layers className="ml-2 mr-0.5 h-3.5 w-3.5 text-[#8b9d77]" />
          {WINDY_EMBED_OVERLAYS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOverlay(item.id)}
              className={`organic-pill cursor-pointer rounded-full px-3 py-1 text-[13px] font-medium ${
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

      <div className="relative h-[380px] w-full bg-[#e9e0d4] sm:h-[440px]">
        <iframe
          key={`${lat.toFixed(3)}-${lon.toFixed(3)}-${overlay}`}
          title={`Windy ${locationName} ${overlay} 云图`}
          src={embedUrl}
          className="h-full w-full border-0"
          loading="lazy"
          allowFullScreen
        />
      </div>

      <div className="border-t border-[#5c4033]/12 bg-[#faf6f1]/55 p-6 sm:p-8">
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
              className="organic-pill flex flex-col justify-between rounded-[24px] bg-[#e9e0d4] p-4 hover:bg-[#dde1d6]"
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
