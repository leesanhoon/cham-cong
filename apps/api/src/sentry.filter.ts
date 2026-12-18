import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Sentry, sentryOn } from './instrument';

/** Gửi lỗi 5xx (lỗi thật của máy chủ) lên GlitchTip; lỗi 4xx (sai dữ liệu, chưa đăng nhập…) thì bỏ qua. */
@Catch()
export class SentryFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (sentryOn && status >= 500) {
      const req = host.getType() === 'http' ? host.switchToHttp().getRequest() : undefined;
      Sentry.withScope((scope) => {
        if (req) {
          scope.setTag('route', `${req.method} ${req.route?.path ?? req.path}`);
          const u = req.user as { kind?: string; sub?: string; tid?: string; role?: string } | undefined;
          if (u) { scope.setUser({ id: u.sub }); scope.setTag('tenant', u.tid ?? '-'); scope.setTag('role', u.kind === 'owner' ? 'owner' : u.role ?? '-'); }
        }
        Sentry.captureException(exception);
      });
    }
    super.catch(exception, host);
  }
}
