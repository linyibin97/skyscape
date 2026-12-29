import { Navbar } from '@/components/Navbar';
import { SkyScapeProvider } from '@/hooks/useSubscriptions';
import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'SkyScape · 天景 — 朝霞·晚霞·云海·雾凇景观气象预测',
  description:
    '基于 Open-Meteo 多模式气压层与双光路大气模型的自然景观概率预测平台，支持地图选点、海拔校准、多地点订阅与 Windy 会员协同预览。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={`${geistSans.variable} ${geistMono.variable} dark`}>
      <body className="antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        <SkyScapeProvider>
          <div className="flex min-h-screen flex-col">
            <Navbar />
            <main className="flex-1">{children}</main>
          </div>
        </SkyScapeProvider>
      </body>
    </html>
  );
}
