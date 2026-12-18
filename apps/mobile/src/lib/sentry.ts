// Báo lỗi app nhân viên (Android/iPhone/web /app) về GlitchTip (loi.tanninh.id.vn, tương thích Sentry).
// DSN là khoá công khai, chỉ dùng để gửi lỗi. Không có DSN hoặc đang chạy dev thì không gửi.
import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const sentryOn = !!DSN && !__DEV__;

if (sentryOn) {
  Sentry.init({
    dsn: DSN,
    environment: 'demo',
    release: `cham-cong@${Constants.expoConfig?.version ?? '0'}`,
    tracesSampleRate: 0,
    sendDefaultPii: false,
    ignoreErrors: ['Network request failed', 'Failed to fetch', 'NetworkError', 'Load failed', 'ResizeObserver loop'],
  });
}

export function setSentryUser(id: string | null, tenant?: string) {
  if (!sentryOn) return;
  Sentry.setUser(id ? { id } : null);
  Sentry.setTag('tenant', tenant ?? '-');
}

export { Sentry };
