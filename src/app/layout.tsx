import { Navbar } from '@/components/Navbar';
import { SkyScapeProvider } from '@/hooks/useSubscriptions';
import type { Metadata } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import { Suspense } from 'react';
import './globals.css';

const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  weight: ['400', '500'],
  style: ['normal', 'italic'],
  display: 'swap',
});

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SkyScape · 天景 — 朝霞·晚霞·云海·雾凇·日照金山景观气象志',
  description:
    '基于 Open-Meteo 多模式气压层与双光路大气模型的自然景观概率预测平台，提供四座雪山的日照金山集合预报，支持地图选点、海拔校准、多地点订阅与 Windy 会员协同预览。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={`${fraunces.variable} ${inter.variable}`}>
      <body className="antialiased selection:bg-[#8b9d77]/28 selection:text-[#5c4033]">
        <SkyScapeProvider>
          <div className="flex min-h-screen flex-col overflow-x-clip">
            <Suspense fallback={<div className="h-[60px] sm:h-[76px]" />}>
              <Navbar />
            </Suspense>
            <main className="flex-1">{children}</main>
          </div>
        </SkyScapeProvider>
      </body>
    </html>
  );
}
