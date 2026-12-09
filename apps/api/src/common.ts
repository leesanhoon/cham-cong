import { BadRequestException, CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { ZodSchema } from 'zod';
import { PrismaService } from './prisma.service';

export interface Principal { kind: 'owner' | 'emp'; sub: string; tid?: string; role?: 'admin' | 'manager' | 'staff'; name: string }

export const PUBLIC = 'public';
export const Public = () => SetMetadata(PUBLIC, true);
export const KIND = 'kind';
/** Ai được gọi: 'owner' | 'admin' | 'manager' | 'staff' */
export const Allow = (...who: string[]) => SetMetadata(KIND, who);
export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => ctx.switchToHttp().getRequest().user);

const SECRET = () => process.env.JWT_SECRET as string;
export const signToken = (p: Principal, days = 30) => jwt.sign(p, SECRET(), { expiresIn: `${days}d` });

/** Cache ngắn trạng thái công ty/nhân viên để khoá có hiệu lực gần như ngay. */
const statusCache = new Map<string, { ok: boolean; at: number }>();
export const clearStatusCache = () => statusCache.clear();

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private db: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const h: string = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query?.token as string | undefined);
    if (!token) throw new UnauthorizedException('Chưa đăng nhập');
    let p: Principal;
    try { p = jwt.verify(token, SECRET()) as Principal; } catch { throw new UnauthorizedException('Phiên đăng nhập hết hạn'); }
    if (p.kind === 'emp') {
      const key = p.tid + '|' + p.sub; const c = statusCache.get(key);
      let ok = c && Date.now() - c.at < 30000 ? c.ok : undefined;
      if (ok === undefined) {
        const t = await this.db.sys.tenant.findUnique({ where: { id: p.tid! }, select: { status: true } });
        const e = t ? await this.db.tenant(p.tid!, (tx) => tx.employee.findUnique({ where: { id: p.sub }, select: { status: true, role: true } })) : null;
        ok = !!t && t.status === 'active' && !!e && e.status === 'active';
        if (e && ok) p.role = e.role as Principal['role'];   // quyền mới nhất, không tin token cũ
        statusCache.set(key, { ok, at: Date.now() });
      }
      if (!ok) throw new UnauthorizedException('Tài khoản hoặc công ty đã bị khoá');
    }
    req.user = p;
    const who = this.reflector.getAllAndOverride<string[]>(KIND, [ctx.getHandler(), ctx.getClass()]);
    if (who && who.length) {
      const mine = p.kind === 'owner' ? 'owner' : p.role!;
      // admin làm được mọi việc của manager; manager làm được việc của staff
      const rank: Record<string, number> = { staff: 1, manager: 2, admin: 3 };
      const allowed = who.some((w) => w === mine || (p.kind === 'emp' && rank[w] && rank[mine] >= rank[w]));
      if (!allowed) throw new ForbiddenException('Bạn không có quyền làm việc này');
    }
    return true;
  }
}

export function parse<T>(schema: ZodSchema<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new BadRequestException({ message: r.error.issues.map((i) => (i.path.length ? i.path.join('.') + ': ' : '') + i.message).join('; '), issues: r.error.issues });
  return r.data;
}
export const tid = (p: Principal) => { if (!p.tid) throw new ForbiddenException('Không thuộc công ty nào'); return p.tid; };
