import { Body, Controller, Get, HttpException, Post, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { activateSchema, changePasswordSchema, loginAdminSchema, loginAppSchema, loginOwnerSchema } from '@cc/shared';
import { PrismaService } from './prisma.service';
import { Me, parse, Principal, Public, signToken } from './common';
import { audit } from './audit';

// Chặn dò mật khẩu: tối đa 10 lần sai / 15 phút cho mỗi (công ty + tài khoản)
const fails = new Map<string, { n: number; at: number }>();
function guardRate(key: string) {
  const f = fails.get(key);
  if (f && Date.now() - f.at < 15 * 60000 && f.n >= 10) throw new HttpException('Sai quá nhiều lần, thử lại sau 15 phút', 429);
}
function fail(key: string): never {
  const f = fails.get(key); const fresh = !f || Date.now() - f.at > 15 * 60000;
  fails.set(key, { n: fresh ? 1 : f!.n + 1, at: fresh ? Date.now() : f!.at });
  throw new UnauthorizedException('Sai thông tin đăng nhập');
}

@Controller('auth')
export class AuthController {
  constructor(private db: PrismaService) {}

  private async findTenant(code: string) {
    const t = await this.db.sys.tenant.findUnique({ where: { code } });
    if (!t) throw new UnauthorizedException('Không tìm thấy mã công ty');
    if (t.status !== 'active') throw new UnauthorizedException('Công ty đang tạm khoá, liên hệ nhà cung cấp');
    return t;
  }
  private out(t: { id: string; code: string; name: string }, e: { id: string; name: string; role: string; code: string }) {
    const p: Principal = { kind: 'emp', sub: e.id, tid: t.id, role: e.role as Principal['role'], name: e.name };
    return { token: signToken(p), user: { id: e.id, name: e.name, role: e.role, code: e.code }, tenant: { id: t.id, code: t.code, name: t.name } };
  }

  /** Web quản trị: mã công ty + SĐT/email/mã NV + mật khẩu (chỉ admin/manager) */
  @Public() @Post('admin/login')
  async adminLogin(@Body() body: unknown) {
    const b = parse(loginAdminSchema, body); const key = b.tenantCode + '|' + b.login.toLowerCase(); guardRate(key);
    const t = await this.findTenant(b.tenantCode);
    const digits = b.login.replace(/\D/g, '');
    const e = await this.db.tenant(t.id, (tx) => tx.employee.findFirst({ where: { status: 'active', role: { in: ['admin', 'manager'] }, OR: [{ email: { equals: b.login, mode: 'insensitive' } }, { code: b.login.toUpperCase() }, ...(digits.length >= 9 ? [{ phone: digits.length === 9 ? '0' + digits : digits }] : [])] } }));
    if (!e || !e.passwordHash || !(await bcrypt.compare(b.password, e.passwordHash))) fail(key);
    fails.delete(key);
    return this.out(t, e);
  }

  /** App: kích hoạt lần đầu bằng mã 6 số do HR cấp, đặt mật khẩu */
  @Public() @Post('app/activate')
  async activate(@Body() body: unknown) {
    const b = parse(activateSchema, body); const key = 'act|' + b.tenantCode + '|' + b.phone; guardRate(key);
    const t = await this.findTenant(b.tenantCode);
    const res = await this.db.tenant(t.id, async (tx) => {
      const e = await tx.employee.findFirst({ where: { phone: b.phone, status: 'active' } });
      if (!e || !e.activationCode || e.activationCode !== b.activationCode) return null;
      const upd = await tx.employee.update({ where: { id: e.id }, data: { passwordHash: await bcrypt.hash(b.newPassword, 10), activationCode: null, appActivatedAt: new Date() } });
      await audit(tx, { kind: 'emp', sub: e.id, tid: t.id, name: e.name, role: e.role as Principal['role'] }, 'app.activate', {});
      return upd;
    });
    if (!res) fail(key);
    fails.delete(key);
    return this.out(t, res);
  }

  @Public() @Post('app/login')
  async appLogin(@Body() body: unknown) {
    const b = parse(loginAppSchema, body); const key = 'app|' + b.tenantCode + '|' + b.phone; guardRate(key);
    const t = await this.findTenant(b.tenantCode);
    const e = await this.db.tenant(t.id, (tx) => tx.employee.findFirst({ where: { phone: b.phone, status: 'active' } }));
    if (!e || !e.passwordHash || !(await bcrypt.compare(b.password, e.passwordHash))) fail(key);
    fails.delete(key);
    return this.out(t, e);
  }

  @Public() @Post('owner/login')
  async ownerLogin(@Body() body: unknown) {
    const b = parse(loginOwnerSchema, body); const key = 'owner|' + b.email.toLowerCase(); guardRate(key);
    const u = await this.db.sys.platformUser.findUnique({ where: { email: b.email.toLowerCase() } });
    if (!u || !(await bcrypt.compare(b.password, u.passwordHash))) fail(key);
    fails.delete(key);
    return { token: signToken({ kind: 'owner', sub: u.id, name: u.name }, 7), user: { id: u.id, name: u.name, email: u.email } };
  }

  @Get('me')
  async me(@Me() p: Principal) {
    if (p.kind === 'owner') return { kind: 'owner', name: p.name };
    const t = await this.db.sys.tenant.findUnique({ where: { id: p.tid! }, select: { id: true, code: true, name: true, plan: true } });
    const e = await this.db.tenant(p.tid!, (tx) => tx.employee.findUnique({ where: { id: p.sub }, select: { id: true, code: true, name: true, role: true, title: true, departmentId: true, branchId: true, color: true } }));
    return { kind: 'emp', tenant: t, user: e };
  }

  @Post('password')
  async changePassword(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(changePasswordSchema, body);
    if (p.kind === 'owner') {
      const u = await this.db.sys.platformUser.findUnique({ where: { id: p.sub } });
      if (!u || !(await bcrypt.compare(b.oldPassword, u.passwordHash))) throw new UnauthorizedException('Mật khẩu cũ không đúng');
      await this.db.sys.platformUser.update({ where: { id: p.sub }, data: { passwordHash: await bcrypt.hash(b.newPassword, 10) } });
      return { ok: true };
    }
    return this.db.tenant(p.tid!, async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: p.sub } });
      if (!e?.passwordHash || !(await bcrypt.compare(b.oldPassword, e.passwordHash))) throw new UnauthorizedException('Mật khẩu cũ không đúng');
      await tx.employee.update({ where: { id: p.sub }, data: { passwordHash: await bcrypt.hash(b.newPassword, 10) } });
      await audit(tx, p, 'password.change');
      return { ok: true };
    });
  }
}
