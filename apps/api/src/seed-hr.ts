/* Dữ liệu mẫu hồ sơ nhân sự: hợp đồng, CCCD (ảnh "MẪU"), giấy khám sức khoẻ, người phụ thuộc, MST/BHXH/ngân hàng.
   - Dùng trong seed.ts (sau khi tạo nhân viên) và chạy riêng cho DB đang chạy:
       DATA_DIR=apps/api/data node dist/seed-hr.js
   - Idempotent: chỉ THÊM cho nhân viên chưa có, chỉ điền cột đang trống; không xoá / sửa dữ liệu có sẵn. */
import { PrismaClient } from '@prisma/client';
import { promises as fs } from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { addDays, localDate } from '@cc/shared';
import { DATA_DIR } from './attendance.controller';

function rng(seed: string) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; s = s || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pad = (n: number) => String(n).padStart(2, '0');
const digits = (r: () => number, n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const D = (s: string) => new Date(s + 'T00:00:00Z');
/** Cộng n tháng (giữ ngày, kẹp cuối tháng) */
function addMonths(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
}
const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
const BANKS = ['Vietcombank', 'Techcombank', 'BIDV', 'VietinBank', 'ACB', 'MB Bank', 'VPBank', 'Sacombank', 'Agribank', 'TPBank'];
const PROVINCE = ['079', '001', '048', '075', '074', '080', '082', '052', '038', '040'];
const CHILD = { Nam: ['Minh Khang', 'Gia Bảo', 'Đức Anh', 'Hoàng Nam', 'Quốc Huy'], Nữ: ['Bảo Ngọc', 'Khánh Linh', 'Minh Thư', 'Gia Hân', 'Ngọc Diệp'] };

/** Ảnh CCCD giả, ghi rõ "MẪU" — chỉ minh hoạ dữ liệu demo */
export async function drawIdCard(o: { name: string; idNumber: string; dob: string; gender: string; issued: string; expires: string; seed: string }) {
  const r = rng(o.seed); const W = 856, H = 540; const vn = (d: string) => d.split('-').reverse().join('/');
  const hue = Math.floor(r() * 30) + 190;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,92%)"/><stop offset="1" stop-color="hsl(${hue + 20},40%,84%)"/></linearGradient></defs>
    <rect width="${W}" height="${H}" rx="28" fill="url(#bg)" stroke="#94a3b8" stroke-width="3"/>
    ${Array.from({ length: 14 }, (_, i) => `<path d="M0 ${40 + i * 38} Q ${W / 2} ${10 + i * 38 + r() * 30} ${W} ${40 + i * 38}" stroke="hsl(${hue},40%,80%)" stroke-width="1.5" fill="none"/>`).join('')}
    <circle cx="80" cy="78" r="42" fill="#dc2626"/><text x="80" y="92" font-family="DejaVu Sans" font-size="40" fill="#facc15" text-anchor="middle">★</text>
    <text x="${W / 2 + 40}" y="62" font-family="DejaVu Sans" font-size="21" font-weight="bold" fill="#1e3a8a" text-anchor="middle">CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
    <text x="${W / 2 + 40}" y="90" font-family="DejaVu Sans" font-size="16" fill="#1e3a8a" text-anchor="middle">Độc lập – Tự do – Hạnh phúc</text>
    <text x="${W / 2 + 40}" y="128" font-family="DejaVu Sans" font-size="27" font-weight="bold" fill="#b91c1c" text-anchor="middle">CĂN CƯỚC CÔNG DÂN</text>
    <rect x="44" y="160" width="190" height="240" rx="10" fill="#e2e8f0" stroke="#64748b" stroke-width="2"/>
    <circle cx="139" cy="245" r="48" fill="#94a3b8"/><path d="M60 395 Q139 300 218 395 Z" fill="#94a3b8"/>
    <text x="264" y="185" font-family="DejaVu Sans" font-size="17" fill="#334155">Số / No.:</text>
    <text x="370" y="187" font-family="DejaVu Sans Mono" font-size="30" font-weight="bold" fill="#0f172a">${esc(o.idNumber)}</text>
    <text x="264" y="232" font-family="DejaVu Sans" font-size="16" fill="#334155">Họ và tên / Full name:</text>
    <text x="264" y="264" font-family="DejaVu Sans" font-size="27" font-weight="bold" fill="#0f172a">${esc(o.name.toUpperCase())}</text>
    <text x="264" y="304" font-family="DejaVu Sans" font-size="17" fill="#334155">Ngày sinh: <tspan font-weight="bold" fill="#0f172a">${vn(o.dob)}</tspan>    Giới tính: <tspan font-weight="bold" fill="#0f172a">${esc(o.gender)}</tspan></text>
    <text x="264" y="338" font-family="DejaVu Sans" font-size="17" fill="#334155">Quốc tịch: <tspan font-weight="bold" fill="#0f172a">Việt Nam</tspan></text>
    <text x="264" y="372" font-family="DejaVu Sans" font-size="17" fill="#334155">Ngày cấp: <tspan font-weight="bold" fill="#0f172a">${vn(o.issued)}</tspan>   Có giá trị đến: <tspan font-weight="bold" fill="#0f172a">${o.expires ? vn(o.expires) : 'Không thời hạn'}</tspan></text>
    <text x="${W / 2}" y="350" font-family="DejaVu Sans" font-size="200" font-weight="bold" fill="#dc2626" fill-opacity=".22" text-anchor="middle" transform="rotate(-18 ${W / 2} ${H / 2})">MẪU</text>
    <rect x="0" y="${H - 86}" width="${W}" height="58" fill="#dc2626" fill-opacity=".9"/>
    <text x="${W / 2}" y="${H - 48}" font-family="DejaVu Sans" font-size="21" font-weight="bold" fill="#fff" text-anchor="middle">ẢNH MẪU – DỮ LIỆU DEMO – KHÔNG CÓ GIÁ TRỊ PHÁP LÝ</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
}

/** Hạn CCCD: đến sinh nhật tuổi 25 / 40 / 60 (sau 60 tuổi: không thời hạn) */
function cccdExpiry(dob: string, issued: string): string | null {
  for (const age of [25, 40, 60]) { const d = `${Number(dob.slice(0, 4)) + age}${dob.slice(4)}`; if (d > addDays(issued, 2 * 365)) return d; }
  return null;
}

export async function seedHr(db: PrismaClient, tenantId: string, opts: { files?: boolean } = {}) {
  const files = opts.files !== false;
  const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const today = localDate(new Date());
  const emps = await db.employee.findMany({ where: { tenantId }, orderBy: { code: 'asc' } });
  const [hasC, hasCccd, hasHealth, hasDep] = await Promise.all([
    db.contract.findMany({ where: { tenantId }, select: { employeeId: true }, distinct: ['employeeId'] }),
    db.employeeDocument.findMany({ where: { tenantId, type: 'cccd' }, select: { employeeId: true }, distinct: ['employeeId'] }),
    db.employeeDocument.findMany({ where: { tenantId, type: 'suc_khoe' }, select: { employeeId: true }, distinct: ['employeeId'] }),
    db.dependent.findMany({ where: { tenantId }, select: { employeeId: true }, distinct: ['employeeId'] }),
  ]).then((xs) => xs.map((x) => new Set(x.map((y) => y.employeeId))));
  const n = { contracts: 0, documents: 0, dependents: 0, filled: 0 };
  let seq = 0; let activeIdx = 0;
  for (const e of emps) {
    // mỗi phần một chuỗi ngẫu nhiên riêng → chạy lại (bỏ qua phần đã có) vẫn ra cùng quyết định → không tạo trùng
    const key = tenant.code + e.code; let r = rng('hr-info-' + key);
    const active = e.status === 'active'; const k = active ? activeIdx++ : -1;
    const dob = e.dob || '1990-01-01';
    // ---- MST / BHXH / CCCD / ngân hàng (chỉ điền ô trống) ----
    const idNumber = PROVINCE[Math.floor(r() * PROVINCE.length)] + (e.gender === 'Nữ' ? '1' : '0') + dob.slice(2, 4) + digits(r, 6);
    if (r() < 0.88) {
      const holder = ascii(e.name).toUpperCase();
      const fill: Record<string, string> = { idNumber, taxCode: '8' + digits(r, 9), siNumber: '79' + digits(r, 8), bankName: BANKS[Math.floor(r() * BANKS.length)], bankAccount: digits(r, 10 + Math.floor(r() * 4)), bankHolder: holder };
      const data = Object.fromEntries(Object.entries(fill).filter(([key]) => (e as any)[key] == null));
      if (Object.keys(data).length) { await db.employee.update({ where: { id: e.id }, data }); n.filled++; }
    }
    // ---- Hợp đồng ----
    r = rng('hr-contract-' + key);
    if (!hasC.has(e.id)) {
      const joined = e.joinedAt || addMonths(today, -6);
      const rows: { type: string; start: string; end: string | null }[] = [];
      const forceSoon = active && k > 0 && k % 11 === 4;              // vài người hết hạn trong 30 ngày tới
      const forceExpired = active && (tenant.code === 'ANPHAT' ? k === 9 || k === 23 : k === 6);  // 1–2 người đã quá hạn chưa gia hạn
      if (forceSoon || forceExpired) {
        const end = forceSoon ? addDays(today, 3 + Math.floor(r() * 26)) : addDays(today, -(4 + Math.floor(r() * 20)));
        const months = r() < 0.5 ? 12 : 36; const start = addDays(addMonths(end, -months), 1);
        const tvStart = addMonths(start, -2) < joined ? joined : addMonths(start, -2);
        if (tvStart < start) rows.push({ type: 'thu_viec', start: tvStart, end: addDays(start, -1) });
        rows.push({ type: 'xac_dinh', start, end });
      } else if (addMonths(joined, 2) > today) {
        rows.push({ type: 'thu_viec', start: joined, end: addDays(addMonths(joined, 2), -1) });   // đang thử việc
      } else {
        let start = joined;
        rows.push({ type: 'thu_viec', start, end: addDays(addMonths(start, 2), -1) }); start = addMonths(start, 2);
        rows.push({ type: 'xac_dinh', start, end: addDays(addMonths(start, 12), -1) }); start = addMonths(start, 12);
        if (start <= today) {
          if (r() < 0.55) rows.push({ type: 'khong_xac_dinh', start, end: null });
          else { let end = addDays(addMonths(start, 36), -1); if (end < today) { rows.push({ type: 'xac_dinh', start, end }); start = addMonths(start, 36); rows.push({ type: 'khong_xac_dinh', start, end: null }); } else rows.push({ type: 'xac_dinh', start, end }); }
        }
      }
      if (!active && rows.length) { const last = rows[rows.length - 1]; if (!last.end || last.end > today) last.end = addDays(today, -(10 + Math.floor(r() * 60))); if (last.end < last.start) last.end = last.start; }
      for (const c of rows) {
        seq++;
        await db.contract.create({ data: { tenantId, employeeId: e.id, type: c.type, number: `${String(seq).padStart(3, '0')}/${c.start.slice(0, 4)}/HĐLĐ-${tenant.code}`, startDate: D(c.start), endDate: c.end ? D(c.end) : null, note: c.type === 'thu_viec' ? 'Lương thử việc 85%' : '' } });
        n.contracts++;
      }
    }
    // ---- CCCD (có ảnh mẫu) ----
    r = rng('hr-cccd-' + key);
    if (!hasCccd.has(e.id)) {
      const emp = await db.employee.findUniqueOrThrow({ where: { id: e.id } });
      const num = emp.idNumber || idNumber;
      let issued = `${2021 + Math.floor(r() * 4)}-${pad(1 + Math.floor(r() * 12))}-${pad(1 + Math.floor(r() * 28))}`;
      // đã qua mốc tuổi 25/40 thì phải đổi thẻ → ngày cấp sau mốc gần nhất (thẻ còn hạn, như người thật)
      for (const age of [25, 40, 60]) { const m = `${Number(dob.slice(0, 4)) + age}${dob.slice(4)}`; if (m <= today && issued < m) issued = addDays(m, 20 + Math.floor(r() * 150)); }
      if (issued > today) issued = addDays(today, -15);
      const exp = cccdExpiry(dob, issued);
      const doc = await db.employeeDocument.create({ data: { tenantId, employeeId: e.id, type: 'cccd', title: 'Căn cước công dân', number: num, issuedAt: D(issued), expiresAt: exp ? D(exp) : null, note: 'Ảnh mẫu (demo)' } });
      if (files) {
        const buf = await drawIdCard({ name: e.name, idNumber: num, dob, gender: e.gender, issued, expires: exp || '', seed: e.id });
        const rel = path.join(tenantId, e.id, doc.id + '.jpg'); const abs = path.join(DATA_DIR, 'docs', rel);
        await fs.mkdir(path.dirname(abs), { recursive: true }); await fs.writeFile(abs, buf);
        await db.employeeDocument.update({ where: { id: doc.id }, data: { filePath: rel, mime: 'image/jpeg', size: buf.length, originalName: `CCCD-${ascii(e.name).replace(/\s+/g, '-')}.jpg` } });
      }
      n.documents++;
    }
    // ---- Giấy khám sức khoẻ (hạn 12 tháng; vài cái sắp/đã hết hạn) ----
    r = rng('hr-health-' + key);
    if (active && !hasHealth.size && r() < 0.3) {   // phần ngẫu nhiên: chỉ tạo khi công ty chưa có
      const issued = addDays(today, -(200 + Math.floor(r() * 200)));
      await db.employeeDocument.create({ data: { tenantId, employeeId: e.id, type: 'suc_khoe', title: 'Giấy khám sức khoẻ định kỳ', number: 'KSK-' + digits(r, 5), issuedAt: D(issued), expiresAt: D(addDays(addMonths(issued, 12), -1)), note: '' } });
      n.documents++;
    }
    // ---- Người phụ thuộc (~30% nhân viên, 1–2 người) ----
    r = rng('hr-dep-' + key);
    if (!hasDep.size && r() < 0.3) {
      const cnt = 1 + (r() < 0.4 ? 1 : 0); const last = e.name.split(' ')[0];
      for (let i = 0; i < cnt; i++) {
        const isChild = i === 0 ? r() < 0.75 : r() < 0.5;
        const g = r() < 0.5 ? 'Nam' : 'Nữ';
        const by = isChild ? 2008 + Math.floor(r() * 16) : 1950 + Math.floor(r() * 15);
        const cdob = `${by}-${pad(1 + Math.floor(r() * 12))}-${pad(1 + Math.floor(r() * 28))}`;
        const from = cdob.slice(0, 7) > '2022-01' ? cdob.slice(0, 7) : `${2022 + Math.floor(r() * 3)}-${pad(1 + Math.floor(r() * 12))}`;
        const name = isChild ? `${last} ${CHILD[g as 'Nam' | 'Nữ'][Math.floor(r() * 5)]}` : `${['Nguyễn', 'Trần', 'Lê', 'Phạm'][Math.floor(r() * 4)]} ${g === 'Nam' ? 'Văn Tư' : 'Thị Hoa'}`;
        // con đủ 18 tuổi → hết giảm trừ (tháng sinh nhật 18)
        const to = isChild && by + 18 <= Number(today.slice(0, 4)) ? `${by + 18}${cdob.slice(4, 7)}` : null;
        await db.dependent.create({ data: { tenantId, employeeId: e.id, name, relation: isChild ? 'con' : 'cha_me', dob: D(cdob), taxCode: r() < 0.7 ? '8' + digits(r, 9) : null, idNumber: isChild && by > 2012 ? null : PROVINCE[0] + digits(r, 9), fromMonth: from, toMonth: to && to >= from ? to : null, note: '' } });
        n.dependents++;
      }
    }
  }
  if (n.contracts + n.documents + n.dependents + n.filled) await db.auditLog.create({ data: { tenantId, actorName: 'Hệ thống', action: 'seed.hr', detail: n } });
  return n;
}

if (require.main === module) {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  (async () => {
    for (const code of ['ANPHAT', 'MOCLAN', 'HOABINH']) {
      const t = await db.tenant.findUnique({ where: { code } }); if (!t) { console.log(code + ': không có'); continue; }
      console.log(code + ':', JSON.stringify(await seedHr(db, t.id)));
    }
  })().finally(() => db.$disconnect());
}
