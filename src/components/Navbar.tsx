'use client';

import { useSubscriptions } from '@/hooks/useSubscriptions';
import { WEATHER_MODELS } from '@/lib/presets';
import type { WeatherModel } from '@/types/weather';
import {
  Compass,
  Download,
  LayoutGrid,
  Sparkles,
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
    setNotice({ type: 'ok', text: `已导出 ${subscriptions.length} 个订阅地点` });
    setTimeout(() => setNotice(null), 3000);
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
    { href: '/', label: '订阅看板', icon: LayoutGrid },
    { href: '/map', label: '地图选点', icon: Compass },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070b14]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/90 via-rose-500/85 to-cyan-400/90 p-[1px] shadow-[0_0_20px_rgba(34,211,238,0.22)]">
              <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#091020]">
                <Sparkles className="h-4.5 w-4.5 text-amber-300 transition-transform group-hover:scale-110" />
              </div>
            </div>
            <div className="leading-tight">
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold tracking-tight text-slate-50">
                  SkyScape
                </span>
                <span className="text-xs font-medium text-cyan-300/90">天景</span>
              </div>
              <p className="hidden text-[10px] tracking-wide text-slate-400 sm:block">
                朝霞 · 晚霞 · 云海 · 雾凇
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/60 p-1">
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
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all sm:text-sm ${
                    active
                      ? 'bg-cyan-500/18 text-cyan-200 shadow-inner ring-1 ring-cyan-400/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5 md:flex">
            <span className="text-[11px] text-slate-400">模式</span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as WeatherModel)}
              aria-label="选择气象预报模式"
              className="bg-transparent text-xs font-medium text-slate-100 outline-none cursor-pointer"
            >
              {WEATHER_MODELS.map((m) => (
                <option key={m.id} value={m.id} className="bg-slate-900 text-slate-100">
                  {m.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExport}
            title="导出订阅地点 JSON 备份"
            className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-slate-800/80 bg-slate-900/60 text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            title="导入订阅地点 JSON 备份"
            className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-slate-800/80 bg-slate-900/60 text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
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
      <div className="flex items-center justify-between border-t border-slate-800/60 px-4 py-1.5 md:hidden">
        <span className="text-[11px] text-slate-400">气象模式</span>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value as WeatherModel)}
          aria-label="选择气象预报模式"
          className="rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-xs text-slate-100 outline-none"
        >
          {WEATHER_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.shortLabel}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <div
          className={`fixed right-4 top-20 z-50 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-xl backdrop-blur-md ${
            notice.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-950/90 text-emerald-200'
              : 'border-rose-400/35 bg-rose-950/90 text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </header>
  );
}
