import { Suspense } from 'react';
import { HomeView } from '@/components/HomeView';

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-10 text-center">正在打开观测看板…</div>}>
      <HomeView />
    </Suspense>
  );
}
