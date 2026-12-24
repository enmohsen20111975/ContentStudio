import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'ContentStudio — استوديو المحتوى المحلي متعدد البراندات',
  description:
    'استوديو إنتاج إعلانات ومحتوى علمي وهندسي وتعليمي ومالي بالكامل محلياً — عصا VRAM + Habibi-TTS + Remotion. بدون تسجيل دخول.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className="dark">
      <head>
        {/* خط Cairo عبر CDN — ينحدر بأمان إلى خطوط النظام إن غاب الاتصال */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="ad-studio-bg min-h-screen antialiased">
        {children}
        <Toaster theme="dark" position="bottom-left" dir="rtl" richColors />
      </body>
    </html>
  );
}
