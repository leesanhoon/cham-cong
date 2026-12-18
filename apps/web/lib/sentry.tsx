'use client';
// Báo lỗi trình duyệt của web quản trị về GlitchTip (loi.tanninh.id.vn). DSN là khoá công khai, chỉ dùng để gửi lỗi.
import { useEffect } from 'react';
import * as Sentry from '@sentry/browser';

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
let started = false;

export function SentryInit() {
  useEffect(() => {
    if (started || !DSN || location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
    started = true;
    Sentry.init({
      dsn: DSN,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENV || 'demo',
      tracesSampleRate: 0,
      // Lỗi do tiện ích trình duyệt / mạng chập chờn: không cần báo
      ignoreErrors: ['ResizeObserver loop', 'Failed to fetch', 'NetworkError', 'Load failed'],
      denyUrls: [/extensions\//i, /^chrome:\/\//i, /^moz-extension:\/\//i],
    });
  }, []);
  return null;
}
