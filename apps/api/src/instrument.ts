// Báo lỗi về GlitchTip (loi.tanninh.id.vn, tương thích Sentry). Phải import đầu tiên trong main.ts.
// Không có SENTRY_DSN (máy dev, test) thì không gửi gì.
import * as Sentry from '@sentry/node';

export const sentryOn = !!process.env.SENTRY_DSN;

if (sentryOn) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENV || process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: 0,
    beforeSend(event) {
      // Không gửi mật khẩu, token, cookie
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        if (event.request.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }
      }
      return event;
    },
  });
}

export { Sentry };
