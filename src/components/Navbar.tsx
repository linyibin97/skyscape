'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import { WEATHER_MODELS } from '@/lib/presets';
import type { WeatherModel } from '@/types/weather';
import { Compass, Download, LayoutGrid, Leaf, MountainSnow, Upload, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import React, { useRef, useState } from 'react';

export function Navbar() {
  const pathname = usePathname();
  const query = useSearchParams();
  const golden =
    (pathname === '/' && query.get('tab') === 'golden-mountain') ||
    (pathname === '/location' && query.has('site'));
  const { model, setModel, exportJson, importJson, subscriptions } = useSubscriptions();
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleExport = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skyscape-subscriptions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ type: 'ok', text: `已导出 ${subscriptions.length} 个观景笔记` });
    setTimeout(() => setNotice(null), 3200);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = importJson(text, 'merge');
      setNotice({ type: 'ok', text: `导入成功，当前共 ${count} 个订阅地点` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '导入失败',
      });
    } finally {
      e.target.value = '';
      setTimeout(() => setNotice(null), 4000);
    }
  };

  const navItems = [
    {
      href: '/',
      label: '观测看板',
      shortLabel: '看板',
      icon: LayoutGrid,
      active: !golden && (pathname === '/' || pathname === '/location'),
    },
    {
      href: '/map',
      label: '地图选点',
      shortLabel: '地图',
      icon: Compass,
      active: pathname === '/map',
    },
    {
      href: '/?tab=golden-mountain',
      label: '日照金山',
      shortLabel: '日照金山',
      icon: MountainSnow,
      active: golden,
    },
  ];

  const containerWidth = pathname.startsWith('/map') ? 'max-w-[1440px]' : 'max-w-[1180px]';

  return (
    <header className="sticky top-0 z-40 border-b border-[#e9e0d4] bg-[#faf6f1]/92 backdrop-blur-md">
      <div
        className={`mx-auto flex flex-col ${containerWidth} md:flex-row md:items-center md:justify-between md:gap-3 md:px-3 lg:px-8`}
      >
        <div className="flex h-[60px] items-center justify-between gap-2 px-3 sm:h-[76px] sm:px-6 md:px-0 lg:gap-5">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#e9e0d4] py-1 pl-1 pr-2.5 transition-colors duration-500 ease-in-out hover:bg-[#e1d6c6] sm:gap-2.5 sm:py-1.5 sm:pl-2 sm:pr-4"
          >
            <div className="blob-icon flex h-6 w-6 shrink-0 items-center justify-center bg-[#5c4033] text-[#faf6f1] sm:h-7 sm:w-7">
              <Leaf className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </div>
            <span className="font-editorial text-[15px] font-medium leading-none tracking-[-0.01em] text-[#5c4033] sm:text-[19px]">
              SkyScape
            </span>
          </Link>

          <nav
            aria-label="主导航"
            className="flex shrink-0 items-center gap-0.5 rounded-full border border-[#e9e0d4] bg-[#ffffff] p-0.5 sm:gap-1 sm:p-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-label={item.label}
                  aria-current={item.active ? 'page' : undefined}
                  className={`organic-pill flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[12px] font-medium sm:gap-1.5 sm:px-2.5 sm:text-[14px] lg:px-4 ${
                    item.active
                      ? 'bg-[#5c4033] text-[#faf6f1]'
                      : 'text-[#5c4033]/75 hover:bg-[#8b9d77]/18 hover:text-[#5c4033]'
                  }`}
                >
                  <Icon className="hidden h-3.5 w-3.5 shrink-0 min-[360px]:block" />
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {golden ? (
          <span className="hidden text-[13px] text-[#7a6658] md:inline">ECMWF ENS · GFS GEFS</span>
        ) : (
          <div className="flex shrink-0 items-center gap-2 border-t border-[#5c4033]/10 px-3 py-2 sm:px-6 md:border-0 md:p-0">
            <div className="rounded-input-compact mr-auto flex items-center gap-2">
              <span className="text-[12px] font-medium tracking-[0.1em] text-[#5c4033]/60">
                <span className="md:hidden">气象</span>模式
              </span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as WeatherModel)}
                aria-label="选择气象预报模式"
                className="cursor-pointer bg-transparent text-[14px] font-medium text-[#5c4033] outline-none"
              >
                {WEATHER_MODELS.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#faf6f1] text-[#5c4033]">
                    {m.shortLabel}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExport}
              title="导出订阅地点 JSON 备份"
              aria-label="导出订阅地点 JSON 备份"
              className="organic-pill flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#e9e0d4] text-[#5c4033] hover:bg-[#8b9d77]/28 sm:h-9 sm:w-9"
            >
              <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="导入订阅地点 JSON 备份"
              aria-label="导入订阅地点 JSON 备份"
              className="organic-pill flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#e9e0d4] text-[#5c4033] hover:bg-[#8b9d77]/28 sm:h-9 sm:w-9"
            >
              <Upload className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`fixed right-6 top-24 z-50 flex items-center gap-2.5 rounded-full px-5 py-2.5 text-[14px] font-medium text-[#5c4033] ${
            notice.type === 'ok' ? 'bg-[#dfe6d6]' : 'bg-[#ead2bf]'
          }`}
          style={{ boxShadow: '0 8px 24px rgba(92, 64, 51, 0.12)' }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer text-[#5c4033]/70 hover:text-[#5c4033]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </header>
  );
}
