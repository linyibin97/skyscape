import { MapExplorer } from '@/components/MapExplorer';
import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';

export default function MapPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-4.75rem)] items-center justify-center text-[15px] text-[#5c4033]/72">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#8b9d77]" />
          <span>正在加载互动地形图…</span>
        </div>
      }
    >
      <MapExplorer />
    </Suspense>
  );
}
