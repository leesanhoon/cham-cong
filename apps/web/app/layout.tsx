import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { ConfirmProvider, ToastProvider } from '@/lib/ui';
import { SentryInit } from '@/lib/sentry';

export const metadata: Metadata = {
  title: 'Chấm Công · Web quản trị',
  icons: { icon: '/icon.svg' },
  description: 'Phần mềm chấm công nhiều công ty: nhân viên, ca, duyệt chấm công, bảng công, xuất Excel.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link rel="preload" href="/fonts/be-vietnam-pro-vietnamese-400-normal.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>
        <SentryInit />
        <ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider>
      </body>
    </html>
  );
}
