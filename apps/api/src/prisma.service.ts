import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';

export type Tx = Prisma.TransactionClient;

/**
 * Hai kết nối:
 *  - sys: role chủ hệ thống (bỏ qua RLS) — CHỈ dùng cho bảng hệ thống (tenants, platform_users) và đăng nhập.
 *  - app: role chamcong_app (bị RLS) — mọi dữ liệu của công ty đi qua `tenant(tid, fn)`.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly sys = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  readonly app = new PrismaClient({ datasources: { db: { url: process.env.APP_DATABASE_URL } } });

  /** Chạy fn trong transaction đã gắn app.tenant_id → database tự chặn dữ liệu công ty khác. */
  async tenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new Error('tenantId không hợp lệ');
    return this.app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return fn(tx);
    }, { timeout: 30000, maxWait: 10000 });
  }

  async onModuleDestroy() { await Promise.all([this.sys.$disconnect(), this.app.$disconnect()]); }
}
