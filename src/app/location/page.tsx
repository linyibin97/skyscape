import { LocationDetailView } from '@/components/LocationDetailView';
import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';

export default function LocationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-96 items-center justify-center text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-300" />
          <span>加载地点预测详情…</span>
        </div>
      }
    >
      <LocationDetailView />
    </Suspense>
  );
}
