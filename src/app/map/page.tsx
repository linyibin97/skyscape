import { MapExplorer } from '@/components/MapExplorer';
import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';

export default function MapPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-300" />
          <span>加载地图选点页面…</span>
        </div>
      }
    >
      <MapExplorer />
    </Suspense>
  );
}
