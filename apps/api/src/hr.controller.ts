/* Hồ sơ nhân sự: giấy tờ (file scan), hợp đồng lao động, người phụ thuộc, cảnh báo hết hạn. Chỉ admin công ty. */
import { ArgumentsHost, BadRequestException, Body, Catch, Controller, Delete, ExceptionFilter, ForbiddenException, Get, HttpException, NotFoundException, Param, ParseUUIDPipe, Patch, PayloadTooLargeException, Post, Query, Res, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { promises as fs } from 'fs';
import * as path from 'path';
import { addDays, contractSchema, dependentSchema, documentSchema, localDate } from '@cc/shared';
import { PrismaService, Tx } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit, diff } from './audit';
import { DATA_DIR } from './attendance.controller';

export const MAX_DOC_BYTES = 10 * 1024 * 1024;
const DOCS_DIR = () => path.join(DATA_DIR, 'docs');

/** Nhận diện loại file theo "magic bytes" (không tin mime/đuôi file trình duyệt gửi) */
export function sniff(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}
const ALLOWED_EXT = /\.(pdf|jpe?g|png|webp)$/i;

/** Lỗi multer "File too large" → thông báo tiếng Việt */
@Catch(PayloadTooLargeException)
class TooLargeFilter implements ExceptionFilter {
  catch(_e: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(413).json({ statusCode: 413, message: 'File quá lớn (tối đa 10 MB)' });
  }
}

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null | undefined) => (s === undefined ? undefined : s ? new Date(s + 'T00:00:00Z') : null);
const today = () => localDate(new Date());
/** Tên file gốc: multer đọc latin1 → đổi về UTF-8 để giữ tiếng Việt */
const fixName = (n: string) => { try { const u = Buffer.from(n, 'latin1').toString('utf8'); return u.includes('\ufffd') ? n : u; } catch { return n; } };

const pubDoc = (d: any) => ({ id: d.id, employeeId: d.employeeId, type: d.type, title: d.title, number: d.number, issuedAt: ymd(d.issuedAt), expiresAt: ymd(d.expiresAt), note: d.note,
  hasFile: !!d.filePath, mime: d.mime, size: d.size, originalName: d.originalName, createdAt: d.createdAt });
const pubContract = (c: any) => ({ id: c.id, employeeId: c.employeeId, type: c.type, number: c.number, startDate: ymd(c.startDate), endDate: ymd(c.endDate), note: c.note, documentId: c.documentId, createdAt: c.createdAt });
const pubDep = (d: any) => ({ id: d.id, employeeId: d.employeeId, name: d.name, relation: d.relation, dob: ymd(d.dob), taxCode: d.taxCode, idNumber: d.idNumber, fromMonth: d.fromMonth, toMonth: d.toMonth, note: d.note, documentId: d.documentId, createdAt: d.createdAt });

@Controller()
@Allow('admin')
@UseFilters(TooLargeFilter)
export class HrController {
  constructor(private db: PrismaService) {}

  private async emp(tx: Tx, id: string) {
    const e = await tx.employee.findUnique({ where: { id }, select: { id: true, name: true, code: true } });
    if (!e) throw new NotFoundException('Không tìm thấy nhân viên');
    return e;
  }
  private async checkDoc(tx: Tx, employeeId: string, documentId?: string | null) {
    if (!documentId) return;
    const d = await tx.employeeDocument.findUnique({ where: { id: documentId } });
    if (!d || d.employeeId !== employeeId) throw new BadRequestException('Giấy tờ đính kèm không thuộc nhân viên này');
  }
  private fileOf(tenantId: string, rel: string) {
    const root = path.join(DOCS_DIR(), tenantId) + path.sep; const file = path.resolve(DOCS_DIR(), rel);
    if (!file.startsWith(root)) throw new ForbiddenException();
    return file;
  }

  // ================= GIẤY TỜ =================
  @Get('employees/:id/documents')
  listDocs(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => { await this.emp(tx, id); return (await tx.employeeDocument.findMany({ where: { employeeId: id }, orderBy: [{ createdAt: 'desc' }] })).map(pubDoc); });
  }

  /** multipart: các trường của documentSchema (type, title, number, issuedAt, expiresAt, note) + file "file" (pdf/jpg/png/webp ≤ 10 MB, không bắt buộc) */
  @Post('employees/:id/documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOC_BYTES, files: 1 } }))
  async createDoc(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>, @UploadedFile() file?: Express.Multer.File) {
    const b = parse(documentSchema, body);
    let kind: ReturnType<typeof sniff> = null; let original: string | null = null;
    if (file) {
      original = fixName(file.originalname || 'file').slice(0, 200);
      kind = sniff(file.buffer);
      if (!kind || !ALLOWED_EXT.test(original)) throw new BadRequestException('Chỉ nhận file PDF, JPG, PNG hoặc WEBP');
      if (file.size > MAX_DOC_BYTES) throw new PayloadTooLargeException();
    }
    const t = tid(p); let written: string | null = null;
    try {
      return await this.db.tenant(t, async (tx) => {
        const e = await this.emp(tx, id);
        let d = await tx.employeeDocument.create({ data: { tenantId: t, employeeId: id, type: b.type, title: b.title, number: b.number ?? null, issuedAt: toDate(b.issuedAt), expiresAt: toDate(b.expiresAt), note: b.note, uploadedBy: p.sub } });
        if (file && kind) {
          const rel = path.join(t, id, d.id + '.' + kind.ext); const abs = this.fileOf(t, rel);
          await fs.mkdir(path.dirname(abs), { recursive: true }); await fs.writeFile(abs, file.buffer); written = abs;
          d = await tx.employeeDocument.update({ where: { id: d.id }, data: { filePath: rel, mime: kind.mime, size: file.size, originalName: original } });
        }
        await audit(tx, p, 'document.create', { employee: e.name, code: e.code, type: d.type, title: d.title, file: original });
        return pubDoc(d);
      });
    } catch (err) { if (written) await fs.rm(written, { force: true }); throw err; }
  }

  @Patch('documents/:id')
  updateDoc(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.employeeDocument.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const old = pubDoc(o); const b = parse(documentSchema, { ...old, ...body });
      const d = await tx.employeeDocument.update({ where: { id }, data: { type: b.type, title: b.title, number: b.number ?? null, issuedAt: toDate(b.issuedAt), expiresAt: toDate(b.expiresAt), note: b.note } });
      const e = await this.emp(tx, o.employeeId);
      await audit(tx, p, 'document.update', { employee: e.name, title: d.title, changes: diff(old, pubDoc(d)) });
      return pubDoc(d);
    });
  }

  @Delete('documents/:id')
  async deleteDoc(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    const t = tid(p);
    const rel = await this.db.tenant(t, async (tx) => {
      const o = await tx.employeeDocument.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const e = await this.emp(tx, o.employeeId);
      await tx.employeeDocument.delete({ where: { id } });   // hợp đồng / người phụ thuộc đang gắn → tự bỏ liên kết (FK SET NULL)
      await audit(tx, p, 'document.delete', { employee: e.name, code: e.code, type: o.type, title: o.title, file: o.originalName });
      return o.filePath;
    });
    if (rel) await fs.rm(this.fileOf(t, rel), { force: true });
    return { ok: true };
  }

  /** Xem/tải file giấy tờ (hỗ trợ ?token= để mở trong tab mới / <img>) */
  @Get('documents/:id/file')
  file(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Query('download') dl: string | undefined, @Res() res: Response) {
    const t = tid(p);
    return this.db.tenant(t, async (tx) => {
      const d = await tx.employeeDocument.findUnique({ where: { id } });
      if (!d || !d.filePath) throw new NotFoundException('Không có file');
      const abs = this.fileOf(t, d.filePath);
      const buf = await fs.readFile(abs).catch(() => { throw new NotFoundException('File không còn trên máy chủ'); });
      const name = d.originalName || d.id + path.extname(abs);
      const ascii = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').replace(/[^\w.\- ]/g, '_');
      res.setHeader('Content-Type', d.mime || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${dl ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.setHeader('Cache-Control', 'private, max-age=600'); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    });
  }

  // ================= HỢP ĐỒNG =================
  @Get('employees/:id/contracts')
  listContracts(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => { await this.emp(tx, id); return (await tx.contract.findMany({ where: { employeeId: id }, orderBy: { startDate: 'desc' } })).map(pubContract); });
  }
  @Post('employees/:id/contracts')
  createContract(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(contractSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.emp(tx, id); await this.checkDoc(tx, id, b.documentId);
      const c = await tx.contract.create({ data: { tenantId: p.tid!, employeeId: id, type: b.type, number: b.number, startDate: toDate(b.startDate)!, endDate: toDate(b.endDate), note: b.note, documentId: b.documentId || null } });
      await audit(tx, p, 'contract.create', { employee: e.name, code: e.code, type: c.type, number: c.number, startDate: b.startDate, endDate: b.endDate });
      return pubContract(c);
    });
  }
  @Patch('contracts/:id')
  updateContract(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.contract.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const old = pubContract(o); const b = parse(contractSchema, { ...old, ...body });
      await this.checkDoc(tx, o.employeeId, b.documentId);
      const c = await tx.contract.update({ where: { id }, data: { type: b.type, number: b.number, startDate: toDate(b.startDate)!, endDate: toDate(b.endDate), note: b.note, documentId: b.documentId || null } });
      const e = await this.emp(tx, o.employeeId);
      await audit(tx, p, 'contract.update', { employee: e.name, number: c.number, changes: diff(old, pubContract(c)) });
      return pubContract(c);
    });
  }
  @Delete('contracts/:id')
  deleteContract(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.contract.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const e = await this.emp(tx, o.employeeId);
      await tx.contract.delete({ where: { id } });
      await audit(tx, p, 'contract.delete', { employee: e.name, code: e.code, type: o.type, number: o.number, startDate: ymd(o.startDate) });
      return { ok: true };
    });
  }

  // ================= NGƯỜI PHỤ THUỘC =================
  @Get('employees/:id/dependents')
  listDeps(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => { await this.emp(tx, id); return (await tx.dependent.findMany({ where: { employeeId: id }, orderBy: { createdAt: 'asc' } })).map(pubDep); });
  }
  @Post('employees/:id/dependents')
  createDep(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(dependentSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.emp(tx, id); await this.checkDoc(tx, id, b.documentId);
      const d = await tx.dependent.create({ data: { tenantId: p.tid!, employeeId: id, name: b.name, relation: b.relation, dob: toDate(b.dob), taxCode: b.taxCode ?? null, idNumber: b.idNumber ?? null, fromMonth: b.fromMonth, toMonth: b.toMonth ?? null, note: b.note, documentId: b.documentId || null } });
      await audit(tx, p, 'dependent.create', { employee: e.name, code: e.code, name: d.name, relation: d.relation, fromMonth: d.fromMonth, toMonth: d.toMonth });
      return pubDep(d);
    });
  }
  @Patch('dependents/:id')
  updateDep(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.dependent.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const old = pubDep(o); const b = parse(dependentSchema, { ...old, ...body });
      await this.checkDoc(tx, o.employeeId, b.documentId);
      const d = await tx.dependent.update({ where: { id }, data: { name: b.name, relation: b.relation, dob: toDate(b.dob), taxCode: b.taxCode ?? null, idNumber: b.idNumber ?? null, fromMonth: b.fromMonth, toMonth: b.toMonth ?? null, note: b.note, documentId: b.documentId || null } });
      const e = await this.emp(tx, o.employeeId);
      await audit(tx, p, 'dependent.update', { employee: e.name, name: d.name, changes: diff(old, pubDep(d)) });
      return pubDep(d);
    });
  }
  @Delete('dependents/:id')
  deleteDep(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.dependent.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const e = await this.emp(tx, o.employeeId);
      await tx.dependent.delete({ where: { id } });
      await audit(tx, p, 'dependent.delete', { employee: e.name, code: e.code, name: o.name, relation: o.relation });
      return { ok: true };
    });
  }

  // ================= CẢNH BÁO HẾT HẠN =================
  /**
   * Hợp đồng sắp hết / đã hết hạn (chỉ hợp đồng mới nhất của mỗi nhân viên đang làm)
   * + giấy tờ sắp hết / đã hết hạn (mỗi loại giấy tờ xét bản có hạn xa nhất).
   */
  @Get('hr/expiring')
  expiring(@Me() p: Principal, @Query('days') daysQ?: string) {
    const days = Math.min(365, Math.max(1, Number(daysQ) || 30));
    const td = today(); const until = addDays(td, days);
    const left = (d: string) => Math.round((Date.parse(d) - Date.parse(td)) / 864e5);
    return this.db.tenant(tid(p), async (tx) => {
      const emps = await tx.employee.findMany({ where: { status: 'active' }, select: { id: true, code: true, name: true, color: true, departmentId: true, title: true } });
      const em = new Map(emps.map((e) => [e.id, e])); const ids = emps.map((e) => e.id);
      const [cs, ds] = await Promise.all([
        tx.contract.findMany({ where: { employeeId: { in: ids } }, orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }] }),
        tx.employeeDocument.findMany({ where: { employeeId: { in: ids } } }),
      ]);
      const latestC = new Map<string, (typeof cs)[number]>(); for (const c of cs) if (!latestC.has(c.employeeId)) latestC.set(c.employeeId, c);
      // mỗi loại giấy tờ: lấy bản có hạn xa nhất (không thời hạn = xa nhất) → đã có bản mới thay thế thì không cảnh báo bản cũ
      const far = (d: (typeof ds)[number]) => (d.expiresAt ? d.expiresAt.getTime() : Infinity);
      const latestD = new Map<string, (typeof ds)[number]>(); for (const d of ds) { const k = d.employeeId + '|' + d.type; const o = latestD.get(k); if (!o || far(d) > far(o)) latestD.set(k, d); }
      const contracts = [...latestC.values()].filter((c) => c.endDate && ymd(c.endDate)! <= until)
        .map((c) => ({ ...pubContract(c), employee: em.get(c.employeeId), daysLeft: left(ymd(c.endDate)!), expired: ymd(c.endDate)! < td }))
        .sort((a, b) => a.daysLeft - b.daysLeft);
      const documents = [...latestD.values()].filter((d) => d.expiresAt && ymd(d.expiresAt)! <= until)
        .map((d) => ({ ...pubDoc(d), employee: em.get(d.employeeId), daysLeft: left(ymd(d.expiresAt)!), expired: ymd(d.expiresAt)! < td }))
        .sort((a, b) => a.daysLeft - b.daysLeft);
      return { today: td, days, contracts, documents };
    });
  }
}
