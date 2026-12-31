'use client';

import { useSearchParams } from 'next/navigation';
import { DashboardView } from './DashboardView';
import { GoldenBoardView } from './GoldenBoardView';

export function HomeView() {
  const golden = useSearchParams().get('tab') === 'golden-mountain';
  return golden ? <GoldenBoardView /> : <DashboardView />;
}
