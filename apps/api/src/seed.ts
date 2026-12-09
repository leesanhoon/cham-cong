/* Tạo dữ liệu mẫu: chủ hệ thống + 3 công ty khách + ~5 tuần chấm công. Chạy lại = xoá & tạo lại các công ty mẫu. */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { promises as fs } from 'fs';
import * as path from 'path';
import { addDays, localDate, toMin, weekday } from '@cc/shared';
import { DATA_DIR } from './attendance.controller';
import { fillDemoPhotos } from './demo-photos';
import { seedHr } from './seed-hr';
import { seedPayroll } from './seed-payroll';
import { seedLeave } from './seed-leave';

const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
function rng(seed: string) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; s = s || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const DEM = { Nam: ['Văn', 'Minh', 'Quốc', 'Đức', 'Hữu', 'Thanh', 'Gia', 'Công'], Nữ: ['Thị', 'Ngọc', 'Thu', 'Mỹ', 'Thanh', 'Kim', 'Phương', 'Bảo'] };
const TEN = { Nam: ['Hùng', 'Dũng', 'Tuấn', 'Khoa', 'Phúc', 'Long', 'Nam', 'Huy', 'Thắng', 'Sơn', 'Tài', 'Vinh', 'Khánh', 'Bình', 'Trung', 'Đạt', 'Quân', 'Hiếu'], Nữ: ['Lan', 'Hương', 'Trang', 'Linh', 'Ngân', 'Thảo', 'Vy', 'Hằng', 'Mai', 'Yến', 'Hà', 'Nhung', 'Thủy', 'Trâm', 'Như', 'Hạnh', 'Uyên', 'Giang'] };
const COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#b45309', '#4f46e5', '#be123c'];
const PREFIX = ['090', '091', '093', '094', '097', '098', '086', '088', '070', '079', '077', '035', '038'];
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'demo1234';

type Spec = { code: string; name: string; plan: string; status: string; n: number; contact: string; phone: string;
  branches: { key: string; name: string; address: string; lat: number; lng: number; radiusM: number; wifi: { ssid: string; bssid: string }[] }[];
  depts: { key: string; name: string; parent?: string }[];
  shifts: { key: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; color: string }[];
  titles: Record<string, string[]>;
  assign: (i: number, r: () => number, deptKeys: string[]) => { dept: string; branch: string; shift: string; daysOff: number[]; rotate?: string[] } };

const SPECS: Spec[] = [
  { code: 'ANPHAT', name: 'Công ty TNHH Thương mại An Phát', plan: 'business', status: 'active', n: 46, contact: 'Phòng HCNS', phone: '02838224417',
    branches: [{ key: 'q3', name: 'Văn phòng Quận 3', address: '214 Nam Kỳ Khởi Nghĩa, P. Võ Thị Sáu, Q.3, TP.HCM', lat: 10.78421, lng: 106.68988, radiusM: 100, wifi: [{ ssid: 'ANPHAT-Office', bssid: 'a4:2b:b0:1c:3e:10' }, { ssid: 'ANPHAT-Guest', bssid: 'a4:2b:b0:1c:3e:11' }] },
      { key: 'kho', name: 'Kho Thủ Đức', address: 'Lô C12 KCN Bình Chiểu, TP. Thủ Đức', lat: 10.88355, lng: 106.72744, radiusM: 200, wifi: [{ ssid: 'ANPHAT-Kho', bssid: 'c0:25:e9:88:41:02' }] }],
    depts: [{ key: 'bgd', name: 'Ban Giám đốc' }, { key: 'hcns', name: 'Hành chính – Nhân sự', parent: 'bgd' }, { key: 'kt', name: 'Kế toán', parent: 'bgd' }, { key: 'kd', name: 'Kinh doanh', parent: 'bgd' },
      { key: 'kdmn', name: 'Kinh doanh miền Nam', parent: 'kd' }, { key: 'cskh', name: 'Chăm sóc khách hàng', parent: 'kd' }, { key: 'kho', name: 'Kho vận', parent: 'bgd' }],
    shifts: [{ key: 'hc', code: 'HC', name: 'Hành chính', start: '08:00', end: '17:00', breakMin: 60, graceMin: 5, color: '#0f766e' },
      { key: 't7', code: 'T7', name: 'Sáng thứ 7', start: '08:00', end: '12:00', breakMin: 0, graceMin: 5, color: '#2563eb' },
      { key: 'sa', code: 'SA', name: 'Ca sáng kho', start: '06:00', end: '14:00', breakMin: 30, graceMin: 10, color: '#d97706' },
      { key: 'ch', code: 'CH', name: 'Ca chiều kho', start: '14:00', end: '22:00', breakMin: 30, graceMin: 10, color: '#7c3aed' },
      { key: 'dem', code: 'DEM', name: 'Ca đêm kho', start: '22:00', end: '06:00', breakMin: 30, graceMin: 10, color: '#334155' }],
    titles: { bgd: ['Giám đốc', 'Phó Giám đốc'], hcns: ['Trưởng phòng HCNS', 'Chuyên viên nhân sự', 'Lễ tân'], kt: ['Kế toán trưởng', 'Kế toán viên', 'Thủ quỹ'], kd: ['Trưởng phòng Kinh doanh'], kdmn: ['Trưởng nhóm KD', 'Nhân viên kinh doanh'], cskh: ['Nhân viên CSKH'], kho: ['Quản lý kho', 'Thủ kho', 'Nhân viên kho', 'Tài xế giao hàng'] },
    assign: (i, r, keys) => { const dept = i === 0 ? 'bgd' : i > 2 && r() < 0.35 ? 'kho' : keys[1 + Math.floor(r() * (keys.length - 1))];
      return dept === 'kho' ? { dept, branch: 'kho', shift: 'sa', daysOff: [0], rotate: ['sa', 'ch', 'dem'] } : { dept, branch: 'q3', shift: 'hc', daysOff: [0], rotate: undefined }; } },
  { code: 'MOCLAN', name: 'Chuỗi cà phê Mộc Lan', plan: 'standard', status: 'active', n: 24, contact: 'Quản lý chuỗi', phone: '0906512388',
    branches: [{ key: 'pn', name: 'Mộc Lan Phú Nhuận', address: '88 Phan Xích Long, Phú Nhuận', lat: 10.79926, lng: 106.68655, radiusM: 60, wifi: [{ ssid: 'MocLan_PXL', bssid: '18:e8:29:5d:aa:01' }] },
      { key: 'bt', name: 'Mộc Lan Bình Thạnh', address: '12 D2, P.25, Bình Thạnh', lat: 10.80586, lng: 106.71493, radiusM: 60, wifi: [{ ssid: 'MocLan_D2', bssid: '18:e8:29:5d:bb:02' }] },
      { key: 'q7', name: 'Mộc Lan Quận 7', address: '45 Nguyễn Thị Thập, Q.7', lat: 10.73862, lng: 106.70432, radiusM: 60, wifi: [{ ssid: 'MocLan_Q7', bssid: '18:e8:29:5d:cc:03' }] }],
    depts: [{ key: 'ql', name: 'Quản lý chuỗi' }, { key: 'pc', name: 'Pha chế', parent: 'ql' }, { key: 'pv', name: 'Phục vụ', parent: 'ql' }, { key: 'tn', name: 'Thu ngân', parent: 'ql' }],
    shifts: [{ key: 's', code: 'S', name: 'Ca sáng', start: '06:30', end: '14:30', breakMin: 30, graceMin: 5, color: '#d97706' },
      { key: 'c', code: 'C', name: 'Ca chiều', start: '14:30', end: '22:30', breakMin: 30, graceMin: 5, color: '#7c3aed' },
      { key: 'hc', code: 'HC', name: 'Hành chính', start: '09:00', end: '18:00', breakMin: 60, graceMin: 10, color: '#0f766e' }],
    titles: { ql: ['Quản lý chuỗi', 'Quản lý cửa hàng'], pc: ['Barista trưởng', 'Barista'], pv: ['Phục vụ'], tn: ['Thu ngân'] },
    assign: (i, r, keys) => { const dept = i === 0 ? 'ql' : keys[1 + Math.floor(r() * (keys.length - 1))];
      return dept === 'ql' ? { dept, branch: 'pn', shift: 'hc', daysOff: [0] } : { dept, branch: ['pn', 'bt', 'q7'][i % 3], shift: 's', daysOff: [i % 7], rotate: ['s', 'c'] }; } },
  { code: 'HOABINH', name: 'Xưởng in bao bì Hoà Bình', plan: 'trial', status: 'active', n: 15, contact: 'Chủ xưởng', phone: '0974230615',
    branches: [{ key: 'x', name: 'Xưởng Bình Tân', address: 'Lô 7 đường số 3, KCN Tân Tạo, Bình Tân', lat: 10.75235, lng: 106.59312, radiusM: 150, wifi: [{ ssid: 'HoaBinh-Xuong', bssid: '50:c7:bf:02:19:7a' }] }],
    depts: [{ key: 'vp', name: 'Văn phòng xưởng' }, { key: 'in', name: 'Tổ in', parent: 'vp' }, { key: 'tp', name: 'Tổ thành phẩm', parent: 'vp' }],
    shifts: [{ key: 'x1', code: 'X1', name: 'Ca 1', start: '07:00', end: '15:00', breakMin: 30, graceMin: 5, color: '#0f766e' }, { key: 'x2', code: 'X2', name: 'Ca 2', start: '15:00', end: '23:00', breakMin: 30, graceMin: 5, color: '#7c3aed' }],
    titles: { vp: ['Chủ xưởng', 'Kế toán'], in: ['Tổ trưởng in', 'Thợ in'], tp: ['Công nhân thành phẩm'] },
    assign: (i, r, keys) => ({ dept: i === 0 ? 'vp' : keys[1 + Math.floor(r() * (keys.length - 1))], branch: 'x', shift: 'x1', daysOff: [0], rotate: i === 0 ? undefined : ['x1', 'x2'] }) },
];


async function main() {
  // Chủ hệ thống
  const ownerEmail = (process.env.OWNER_EMAIL || 'owner@chamcong.vn').toLowerCase();
  const ownerPw = process.env.OWNER_PASSWORD || DEMO_PASSWORD;
  await db.platformUser.upsert({ where: { email: ownerEmail }, create: { email: ownerEmail, name: 'Chủ hệ thống', passwordHash: await bcrypt.hash(ownerPw, 10) }, update: {} });

  const today = localDate(new Date());
  const start = addDays(today.slice(0, 8) + '01', -7);
  const nowMs = Date.now();
  const logins: string[] = [];

  for (const sp of SPECS) {
    const old = await db.tenant.findUnique({ where: { code: sp.code } });
    if (old) { await fs.rm(path.join(DATA_DIR, 'photos', old.id), { recursive: true, force: true }); await fs.rm(path.join(DATA_DIR, 'docs', old.id), { recursive: true, force: true }); await db.tenant.delete({ where: { id: old.id } }); }
    const t = await db.tenant.create({ data: { code: sp.code, name: sp.name, plan: sp.plan, status: sp.status, contactName: sp.contact, contactPhone: sp.phone, createdAt: new Date(Date.now() - 30 * 864e5) } });
    const B: Record<string, any> = {}, D: Record<string, any> = {}, S: Record<string, any> = {};
    for (const b of sp.branches) B[b.key] = await db.branch.create({ data: { tenantId: t.id, name: b.name, address: b.address, lat: b.lat, lng: b.lng, radiusM: b.radiusM, wifi: b.wifi } });
    let order = 0; for (const d of sp.depts) D[d.key] = await db.department.create({ data: { tenantId: t.id, name: d.name, parentId: d.parent ? D[d.parent].id : null, sortOrder: order++ } });
    for (const s of sp.shifts) S[s.key] = await db.shift.create({ data: { tenantId: t.id, code: s.code, name: s.name, start: s.start, end: s.end, breakMin: s.breakMin, graceMin: s.graceMin, color: s.color, overnight: toMin(s.end) <= toMin(s.start) } });
    const r = rng('emp-' + sp.code); const used = new Set<string>(); const keys = sp.depts.map((d) => d.key);
    const emps: any[] = [];
    const pwHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    for (let i = 0; i < sp.n; i++) {
      const g = r() < 0.48 ? 'Nữ' : 'Nam'; let name: string;
      do { name = HO[Math.floor(r() * HO.length)] + ' ' + DEM[g][Math.floor(r() * 8)] + ' ' + TEN[g][Math.floor(r() * 18)]; } while (used.has(name)); used.add(name);
      const a = sp.assign(i, r, keys); const titles = sp.titles[a.dept];
      const title = i === 0 ? titles[0] : titles[Math.min(titles.length - 1, Math.floor(r() * titles.length * 1.4))];
      const isMgr = i > 0 && /Trưởng|Quản lý|trưởng/.test(title) && !emps.some((e) => e.departmentId === D[a.dept].id && e.role === 'manager');
      const role = i === 0 ? 'admin' : isMgr ? 'manager' : 'staff';
      const code = sp.code.slice(0, 2) + String(i + 1).padStart(4, '0');
      const ascii = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().split(' ');
      const y = 1975 + Math.floor(r() * 28), jy = 2016 + Math.floor(r() * 10);
      const rndPhone = PREFIX[Math.floor(r() * PREFIX.length)] + String(Math.floor(r() * 1e7)).padStart(7, '0');
      // SĐT đăng nhập demo của admin An Phát do Hoon chọn (giữ nguyên số lần gọi r() để dữ liệu còn lại không đổi)
      const phone = sp.code === 'ANPHAT' && i === 0 ? '0966622483' : rndPhone;
      const e = await db.employee.create({ data: { tenantId: t.id, code, name, gender: g, phone,
        email: ascii[ascii.length - 1] + '.' + ascii[0] + code.slice(-3) + '@' + sp.code.toLowerCase() + '.vn', dob: `${y}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`,
        departmentId: D[a.dept].id, branchId: B[a.branch].id, title, joinedAt: `${jy}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`,
        status: i > 5 && r() < 0.04 ? 'off' : 'active', role, color: COLORS[Math.floor(r() * COLORS.length)], defaultShiftId: S[a.shift].id, daysOff: a.daysOff,
        passwordHash: role !== 'staff' || r() < 0.85 ? pwHash : null, appActivatedAt: role !== 'staff' || r() < 0.85 ? new Date() : null, activationCode: String(100000 + Math.floor(r() * 899999)) } });
      emps.push({ ...e, rotate: a.rotate, rot: Math.floor(r() * 3), wd: a.daysOff, sat: sp.code === 'ANPHAT' && a.branch === 'q3' });
      if (role !== 'staff' && i < 3 || role === 'manager' && logins.filter((l) => l.startsWith(sp.code)).length < 2) logins.push(`${sp.code} | ${role} | ${name} | ${e.phone}`);
    }
    for (const d of sp.depts) { const head = emps.find((e) => e.departmentId === D[d.key].id && e.role !== 'staff'); if (head) await db.department.update({ where: { id: D[d.key].id }, data: { headId: head.id } }); }

    // Lịch xếp ca tay (ca xoay tuần) từ đầu kỳ đến hết tuần sau
    const sched: any[] = [];
    const end = addDays(today, 14 - ((weekday(today) + 6) % 7));
    for (const e of emps) for (let d = start; d <= end; d = addDays(d, 1)) {
      const wd = weekday(d); const week = Math.floor((Date.parse(d) - Date.parse('2026-01-05')) / (7 * 864e5));
      if (e.sat && wd === 6) sched.push({ tenantId: t.id, employeeId: e.id, date: d, shiftId: S.t7.id });
      else if (e.rotate && !e.wd.includes(wd)) sched.push({ tenantId: t.id, employeeId: e.id, date: d, shiftId: S[e.rotate[(week + e.rot) % e.rotate.length]].id });
    }
    await db.schedule.createMany({ data: sched });

    // Chấm công quá khứ
    const sById = new Map(Object.values(S).map((s: any) => [s.id, s]));
    const schedMap = new Map(sched.map((x) => [x.employeeId + '|' + x.date, x.shiftId]));
    const pr = rng('punch-' + sp.code + today); const punches: any[] = [];
    const branchOf = (e: any) => Object.values(B).find((b: any) => b.id === e.branchId) as any;
    for (const e of emps) {
      if (e.status !== 'active') continue;
      for (let d = start; d <= today; d = addDays(d, 1)) {
        const k = e.id + '|' + d; const sid = schedMap.has(k) ? schedMap.get(k) : e.wd.includes(weekday(d)) ? null : e.defaultShiftId;
        if (!sid) continue; const s: any = sById.get(sid); const x = pr();
        if (x < 0.03) continue;
        const st = toMin(s.start); let en = toMin(s.end); if (s.overnight) en += 1440;
        const late = x < 0.15 ? Math.floor(6 + pr() * 35) : 0;
        const inMin = late ? st + late : st - Math.floor(2 + pr() * 22);
        const at = (m: number) => new Date(Date.parse(d + 'T00:00:00+07:00') + m * 60000 + Math.floor(pr() * 59) * 1000);
        const tIn = at(inMin); if (tIn.getTime() > nowMs) continue;
        const b = branchOf(e); const offsite = pr() < 0.04;
        const dist = offsite ? Math.floor(350 + pr() * 2400) : Math.floor(pr() * b.radiusM * 0.7);
        const wifi = !offsite && pr() < 0.85 ? b.wifi[0] : offsite ? { ssid: 'VNPT_Home_5G', bssid: '00:11:22:33:44:55' } : null;
        const status = offsite ? (d >= addDays(today, -2) || pr() < 0.3 ? 'pending' : pr() < 0.8 ? 'approved' : 'rejected') : 'ok';
        const note = offsite ? ['Đi gặp khách hàng ở Q.1', 'Kẹt xe, chấm trước cổng', 'Giao hàng cho khách', 'Họp ở chi nhánh khác'][Math.floor(pr() * 4)] : '';
        punches.push({ tenantId: t.id, employeeId: e.id, workDate: d, type: 'in', at: tIn, receivedAt: tIn, shiftId: sid, branchId: b.id, lat: b.lat, lng: b.lng, accuracy: 12, distanceM: dist, wifiSsid: wifi?.ssid ?? null, wifiBssid: wifi?.bssid ?? null,
          method: offsite ? 'none' : dist <= b.radiusM ? 'gps' : 'wifi', status, note, offline: pr() < 0.03, reviewReason: status === 'rejected' ? 'Không báo trước với quản lý' : null, reviewedAt: status === 'approved' || status === 'rejected' ? tIn : null });
        if (pr() < 0.1) continue; // quên chấm ra
        const early = pr() < 0.07 ? Math.floor(8 + pr() * 40) : 0;
        const tOut = at(early ? en - early : en + Math.floor(pr() * 35)); if (tOut.getTime() > nowMs) continue;
        punches.push({ tenantId: t.id, employeeId: e.id, workDate: d, type: 'out', at: tOut, receivedAt: tOut, shiftId: sid, branchId: b.id, lat: b.lat, lng: b.lng, accuracy: 10, distanceM: Math.floor(pr() * b.radiusM * 0.7), wifiSsid: b.wifi[0].ssid, wifiBssid: b.wifi[0].bssid, method: 'wifi', status: 'ok', note: '', offline: false });
      }
    }
    const ids: string[] = [];
    for (let i = 0; i < punches.length; i += 1000) { const rs = await db.punch.createManyAndReturn({ data: punches.slice(i, i + 1000), select: { id: true, workDate: true } }); for (const x of rs) ids.push(x.id + '|' + x.workDate); }
    // ảnh minh hoạ cho mọi lần chấm mẫu (ảnh thật do app chụp)
    if (!process.env.SEED_NO_PHOTOS) await fillDemoPhotos(db, { tenantId: t.id });
    await db.auditLog.create({ data: { tenantId: t.id, actorName: 'Hệ thống', action: 'seed', detail: { employees: emps.length, punches: punches.length } } });
    const hr = await seedHr(db, t.id, { files: !process.env.SEED_NO_PHOTOS });   // hợp đồng, CCCD, người phụ thuộc, MST/ngân hàng
    const pay = await seedPayroll(db, t.id);   // hồ sơ lương, phụ cấp, ngày lễ, tăng ca, bảng lương mẫu
    const lv = await seedLeave(db, t.id);      // loại nghỉ, đơn nghỉ phép, giải trình; tính lại bảng lương nháp
    console.log(`${sp.code}: ${emps.length} nhân viên, ${punches.length} lần chấm, ${hr.contracts} hợp đồng, ${hr.documents} giấy tờ, ${hr.dependents} người phụ thuộc, ${pay.profiles} hồ sơ lương, bảng lương ${pay.runs.join(', ') || '—'}, ${lv.requests} đơn nghỉ, ${lv.explanations} giải trình`);
  }
  console.log('\nChủ hệ thống: ' + ownerEmail + ' / (mật khẩu demo)');
  console.log('Tài khoản quản trị mẫu (mật khẩu demo: ' + (process.env.DEMO_PASSWORD ? '***' : DEMO_PASSWORD) + '):\n' + logins.join('\n'));
}
main().finally(() => db.$disconnect());
