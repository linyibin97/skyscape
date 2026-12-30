'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import { WEATHER_MODELS } from '@/lib/presets';
import type { WeatherModel } from '@/types/weather';
import {
  Compass,
  Download,
  LayoutGrid,
  Leaf,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useRef, useState } from 'react';

export function Navbar() {
  const pathname = usePathname();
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
    { href: '/', label: '观测看板', icon: LayoutGrid },
    { href: '/map', label: '地图选点', icon: Compass },
  ];

  const containerWidth = pathname.startsWith('/map') ? 'max-w-[1440px]' : 'max-w-[1180px]';

  return (
    <header className="sticky top-0 z-40 border-b border-[#e9e0d4] bg-[#faf6f1]/92 backdrop-blur-md">
      <div
        className={`mx-auto flex h-[60px] ${containerWidth} items-center justify-between gap-1.5 px-3 sm:h-[76px] sm:gap-3 sm:px-8`}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          <Link href="/" className="group flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#e9e0d4] py-1 pl-1 pr-2.5 transition-colors duration-500 ease-in-out hover:bg-[#e1d6c6] sm:gap-2.5 sm:py-1.5 sm:pl-2 sm:pr-4">
            <div className="blob-icon flex h-6 w-6 shrink-0 items-center justify-center bg-[#5c4033] text-[#faf6f1] sm:h-7 sm:w-7">
              <Leaf className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </div>
            <div className="flex items-baseline gap-1.5 leading-none">
              <span className="font-editorial text-[15px] font-medium tracking-[-0.01em] text-[#5c4033] sm:text-[19px]">
                SkyScape
              </span>
              <span className="hidden text-[11px] font-medium tracking-[0.12em] text-[#4a5e38] sm:inline">
                天景志
              </span>
            </div>
          </Link>

          <nav className="flex shrink-0 items-center gap-0.5 rounded-full border border-[#e9e0d4] bg-[#ffffff] p-0.5 sm:gap-1 sm:p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.href);
              const shortLabel = item.href === '/' ? '看板' : '地图';
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`organic-pill flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-medium sm:gap-1.5 sm:px-4 sm:text-[14px] ${
                    active
                      ? 'bg-[#5c4033] text-[#faf6f1]'
                      : 'text-[#5c4033]/75 hover:bg-[#8b9d77]/18 hover:text-[#5c4033]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <div className="rounded-input-compact hidden items-center gap-2 md:flex">
            <span className="text-[12px] font-medium tracking-[0.1em] text-[#5c4033]/60">
              模式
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
      </div>

      {/* Mobile model bar */}
      <div className="flex items-center justify-between border-t border-[#5c4033]/10 px-3 py-2 sm:px-6 md:hidden">
        <span className="text-[12px] font-medium tracking-[0.14em] text-[#5c4033]/65">
          气象模式
        </span>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value as WeatherModel)}
          aria-label="选择气象预报模式"
          className="rounded-input-compact py-1 text-[13px]"
        >
          {WEATHER_MODELS.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#faf6f1] text-[#5c4033]">
              {m.shortLabel}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <div
          className={`fixed right-6 top-24 z-50 flex items-center gap-2.5 rounded-full px-5 py-2.5 text-[14px] font-medium text-[#5c4033] ${
            notice.type === 'ok'
              ? 'bg-[#dfe6d6]'
              : 'bg-[#ead2bf]'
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
