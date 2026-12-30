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
    <header className="sticky top-0 z-40 border-b border-[#5c4033]/12 bg-[#faf6f1]/92 backdrop-blur-md">
      <div
        className={`mx-auto flex h-[76px] ${containerWidth} items-center justify-between gap-3 px-6 sm:px-8`}
      >
        <div className="flex items-center gap-6">
          <Link href="/" className="group flex items-center gap-3">
            <div className="blob-icon flex h-10 w-10 items-center justify-center bg-[#8b9d77]/22 text-[#5c4033] transition-colors duration-300 ease-out group-hover:bg-[#8b9d77]/35">
              <Leaf className="h-4.5 w-4.5 text-[#5c4033]" />
            </div>
            <div className="leading-none">
              <div className="flex items-baseline gap-2">
                <span className="font-editorial text-[23px] font-medium tracking-[-0.01em] text-[#5c4033]">
                  SkyScape
                </span>
                <span className="text-[12px] font-medium tracking-[0.14em] text-[#8b9d77]">
                  天景志
                </span>
              </div>
              <p className="mt-1 hidden text-[11px] tracking-[0.12em] text-[#5c4033]/60 sm:block">
                朝霞 · 晚霞 · 云海 · 雾凇
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-1 rounded-full bg-[#e9e0d4]/80 p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`organic-pill flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[14px] font-medium ${
                    active
                      ? 'bg-[#5c4033] text-[#faf6f1]'
                      : 'text-[#5c4033]/75 hover:bg-[#8b9d77]/18 hover:text-[#5c4033]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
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
            className="organic-pill flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#e9e0d4] text-[#5c4033] hover:bg-[#8b9d77]/28"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            title="导入订阅地点 JSON 备份"
            aria-label="导入订阅地点 JSON 备份"
            className="organic-pill flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#e9e0d4] text-[#5c4033] hover:bg-[#8b9d77]/28"
          >
            <Upload className="h-4 w-4" />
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
      <div className="flex items-center justify-between border-t border-[#5c4033]/10 px-6 py-2 md:hidden">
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
