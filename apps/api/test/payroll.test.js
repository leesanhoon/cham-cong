require('./_guard');
// Tính lương: (1) kiểm tra công thức thuế TNCN / bảo hiểm bằng ví dụ tính tay, (2) quyền + cô lập dữ liệu lương, khoá bảng lương, xuất Excel.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const ExcelJS = require('exceljs');
const { computePay, pitMonthly, insurance, DEFAULT_PAYROLL_SETTINGS: S, mergeSettings, otMinutesOfDay, workedHoursOfDay } = require('@cc/shared');

const API = process.env.API_URL || 'http://127.0.0.1:8099/api';
const PW = process.env.DEMO_PASSWORD || 'demo1234';
let A, B, M, sys;
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
async function login(code, role) {
  const { rows } = await sys.query(`SELECT e.phone FROM employees e JOIN tenants t ON t.id = e.tenant_id WHERE t.code = $1 AND e.role = $2 AND e.status = 'active' AND e.password_hash IS NOT NULL ORDER BY e.code LIMIT 1`, [code, role]);
  const r = await call('POST', '/auth/admin/login', null, { tenantCode: code, login: rows[0].phone, password: PW });
  assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body;
}
before(async () => { sys = new Client({ connectionString: process.env.DATABASE_URL }); await sys.connect(); A = await login('ANPHAT', 'admin'); B = await login('MOCLAN', 'admin'); M = await login('ANPHAT', 'manager'); });
after(async () => { await sys?.end(); });

const base = (o = {}) => ({ payType: 'thang', baseSalary: 0, hourlyRate: 0, congChuan: 26, congThucTe: 26, workedHours: 0, allowances: [], ot: [], adjustments: [], insuranceSalary: null, insuranceOn: true, region: 1, dependents: 0, lateCount: 0, lateMinutes: 0, ...o });

// ================= CÔNG THỨC =================
test('Thuế TNCN: biểu luỹ tiến 5 bậc 2026 khớp công thức rút gọn', () => {
  assert.equal(pitMonthly(0), 0); assert.equal(pitMonthly(-5), 0);
  assert.equal(pitMonthly(10_000_000), 500_000);                   // 10tr × 5%
  assert.equal(pitMonthly(5_150_000), 257_500);
  // công thức rút gọn: 10–30tr: 10% − 0,5tr; 30–60tr: 20% − 3,5tr; 60–100tr: 30% − 9,5tr; >100tr: 35% − 14,5tr
  for (const [x, q] of [[25e6, 0.1 * 25e6 - 0.5e6], [45e6, 0.2 * 45e6 - 3.5e6], [80e6, 0.3 * 80e6 - 9.5e6], [120e6, 0.35 * 120e6 - 14.5e6]]) assert.equal(pitMonthly(x), Math.round(q), 'tntt ' + x);
});

test('Ví dụ tính tay: gross 30tr, 1 người phụ thuộc, vùng I, đủ công', () => {
  // BH NLĐ = 30.000.000 × 10,5% = 3.150.000 (BHXH 2.400.000 + BHYT 450.000 + BHTN 300.000)
  // TNTT = 30.000.000 − 3.150.000 − 15.500.000 − 6.200.000 = 5.150.000 → thuế 5% = 257.500
  // Thực nhận = 30.000.000 − 3.150.000 − 257.500 = 26.592.500. Công ty đóng 21,5% = 6.450.000
  const r = computePay(base({ baseSalary: 30_000_000, dependents: 1 }), S);
  assert.equal(r.gross, 30_000_000); assert.equal(r.bhxh, 2_400_000); assert.equal(r.bhyt, 450_000); assert.equal(r.bhtn, 300_000);
  assert.equal(r.thu_nhap_tinh_thue, 5_150_000); assert.equal(r.thue_tncn, 257_500); assert.equal(r.thuc_nhan, 26_592_500); assert.equal(r.bh_cty, 6_450_000);
});

test('Bảo hiểm: trần 20 × 2.530.000 = 50,6tr cho BHXH/BHYT; trần BHTN theo vùng; sàn = lương tối thiểu vùng', () => {
  // Lương 80tr, vùng IV: BHXH 50,6tr × 8% = 4.048.000; BHYT 50,6tr × 1,5% = 759.000; BHTN trần 20 × 3.700.000 = 74tr × 1% = 740.000
  const i = insurance(80_000_000, 4, S);
  assert.equal(i.baseSi, 50_600_000); assert.equal(i.baseUi, 74_000_000);
  assert.deepEqual([i.emp.bhxh, i.emp.bhyt, i.emp.bhtn], [4_048_000, 759_000, 740_000]);
  assert.deepEqual([i.co.bhxh, i.co.bhyt, i.co.bhtn], [8_855_000, 1_518_000, 740_000]);  // 17,5% / 3% / 1%
  // Vùng I: trần BHTN 106,2tr > 80tr → BHTN trên 80tr
  assert.equal(insurance(80_000_000, 1, S).emp.bhtn, 800_000);
  // Sàn: khai 3tr ở vùng I → đóng trên 5.310.000
  assert.equal(insurance(3_000_000, 1, S).base, 5_310_000);
  // Trước 01/07/2026: lương cơ sở 2.340.000 → trần 46,8tr
  assert.equal(insurance(60_000_000, 1, mergeSettings({ refSalary: 2_340_000 })).baseSi, 46_800_000);
  // Thuế trên lương 80tr vùng IV: TNTT = 80tr − 5.547.000 − 15,5tr = 58.953.000 → 500.000 + 2.000.000 + 28.953.000 × 20% = 8.290.600
  const r = computePay(base({ baseSalary: 80_000_000, region: 4 }), S);
  assert.equal(r.bh_nld, 5_547_000); assert.equal(r.thue_tncn, 8_290_600);
});

test('Tăng ca: chỉ phần trả cao hơn lương giờ bình thường được miễn thuế', () => {
  // Lương 26tr / 26 công / 8 giờ = 125.000 đ/giờ.
  // 2h ngày thường 150% = 375.000 (miễn 125.000); 4h chủ nhật 200% = 1.000.000 (miễn 500.000); 2h lễ 300% = 750.000 (miễn 500.000)
  const r = computePay(base({ baseSalary: 26_000_000, ot: [{ date: '2026-12-01', minutes: 120, rate: 1.5, dayType: 'thuong' }, { date: '2026-12-06', minutes: 240, rate: 2, dayType: 'nghi' }, { date: '2026-09-02', minutes: 120, rate: 3, dayType: 'le' }] }), S);
  assert.equal(r.ot_hourly, 125_000); assert.equal(r.tang_ca, 2_125_000); assert.equal(r.mien_thue, 1_125_000);
  assert.equal(r.thu_nhap_chiu_thue, 26_000_000 + 2_125_000 - 1_125_000);
  // tuỳ chọn miễn toàn bộ (Luật TNCN 109/2025/QH15)
  assert.equal(computePay(base({ baseSalary: 26_000_000, ot: [{ date: '2026-12-01', minutes: 120, rate: 1.5, dayType: 'thuong' }] }), mergeSettings({ ot: { ...S.ot, taxExempt: 'full' } })).mien_thue, 375_000);
});

test('Phụ cấp ăn trưa: miễn thuế tối đa 730.000; chia theo công; chuyên cần mất khi trễ quá số lần', () => {
  const lunch = { name: 'Ăn trưa', amount: 1_000_000, taxable: false, taxFreeCap: 730_000, insurance: false, prorate: false, lostIfLateOver: null };
  const r = computePay(base({ baseSalary: 20_000_000, allowances: [lunch] }), S);
  assert.equal(r.phu_cap, 1_000_000); assert.equal(r.mien_thue, 730_000); assert.equal(r.thu_nhap_chiu_thue, 20_270_000);
  assert.equal(r.bh_nld, 2_100_000);   // phụ cấp ăn trưa không tính BH
  // chia theo công: 730.000 × 13/26 = 365.000; lương theo công 20tr × 13/26 = 10tr
  const h = computePay(base({ baseSalary: 20_000_000, congThucTe: 13, allowances: [{ ...lunch, amount: 730_000, prorate: true }] }), S);
  assert.equal(h.luong_theo_cong, 10_000_000); assert.equal(h.phu_cap, 365_000);
  // phụ cấp trách nhiệm tính vào lương đóng BH
  const t = computePay(base({ baseSalary: 20_000_000, allowances: [{ name: 'Trách nhiệm', amount: 2_000_000, taxable: true, taxFreeCap: null, insurance: true, prorate: false, lostIfLateOver: null }] }), S);
  assert.equal(t.ins_base, 22_000_000);
  const cc = computePay(base({ baseSalary: 10_000_000, lateCount: 4, allowances: [{ name: 'Chuyên cần', amount: 500_000, taxable: true, taxFreeCap: null, insurance: false, prorate: false, lostIfLateOver: 3 }] }), S);
  assert.equal(cc.phu_cap, 0);
});

test('Lương giờ, không đóng BH, thưởng/khấu trừ/tạm ứng', () => {
  // 28.000 đ/giờ × 96,5 giờ = 2.702.000; không BH; thu nhập tính thuế 0
  const r = computePay(base({ payType: 'gio', hourlyRate: 28_000, workedHours: 96.5, insuranceOn: false }), S);
  assert.equal(r.luong_theo_cong, 2_702_000); assert.equal(r.bh_nld, 0); assert.equal(r.thue_tncn, 0); assert.equal(r.thuc_nhan, 2_702_000);
  const a = computePay(base({ baseSalary: 30_000_000, adjustments: [{ type: 'thuong', amount: 5_000_000, taxable: true, note: '' }, { type: 'khau_tru', amount: 200_000, taxable: true, note: '' }, { type: 'tam_ung', amount: 3_000_000, taxable: false, note: '' }] }), S);
  // TNTT = 35tr − 3,15tr − 15,5tr = 16.350.000 → 500.000 + 635.000 = 1.135.000; net = 35tr − 3,15tr − 1.135.000 − 200.000 − 3tr
  assert.equal(a.thue_tncn, 1_135_000); assert.equal(a.thuc_nhan, 35_000_000 - 3_150_000 - 1_135_000 - 200_000 - 3_000_000);
});

test('Phút tăng ca và giờ làm từ giờ chấm', () => {
  const hc = { start: '08:00', end: '17:00', breakMin: 60, overnight: false };
  assert.equal(otMinutesOfDay(hc, 470, 1140, S), 120);               // ra 19:00 → 120 phút
  assert.equal(otMinutesOfDay(hc, 420, 1020, S), 0);                 // vào sớm không tính (mặc định)
  assert.equal(otMinutesOfDay(hc, 420, 1020, mergeSettings({ ot: { ...S.ot, countBeforeShift: true } })), 60);
  assert.equal(otMinutesOfDay(null, 480, 780, S), 300);              // làm ngày không có ca 5 giờ
  assert.equal(workedHoursOfDay(hc, 470, 1140), 8);                  // giờ làm bị chặn trong khung ca
});

// ================= API =================
const month = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);   // tháng hiện tại (DB test, seed không tạo bảng lương tháng này)
const mmyy = month.slice(5) + '/' + month.slice(0, 4);
let run, emp;
test('Lương: quản lý bị chặn 403 mọi API lương; nhân viên không có hồ sơ', async () => {
  const { rows } = await sys.query(`SELECT e.id FROM employees e JOIN tenants t ON t.id=e.tenant_id WHERE t.code='ANPHAT' AND e.role='staff' AND e.status='active' ORDER BY e.code LIMIT 1`); emp = rows[0].id;
  for (const [m, p, b] of [['GET', '/payroll/runs'], ['GET', '/payroll/settings'], ['GET', `/employees/${emp}/salary`], ['POST', '/payroll/runs', { month }], ['POST', `/employees/${emp}/salary-profiles`, { effectiveFrom: '2026-01-01', payType: 'thang', baseSalary: 1 }], ['GET', '/salary/import/template']]) {
    assert.equal((await call(m, p, M.token, b)).status, 403, m + ' ' + p);
  }
  // quản lý vẫn xem được danh sách tăng ca phòng mình
  assert.equal((await call('GET', '/overtime?status=all', M.token)).status, 200);
});

test('Lương: cô lập công ty — B không đọc/sửa hồ sơ lương, bảng lương của A', async () => {
  const s = await call('GET', `/employees/${emp}/salary`, A.token); assert.equal(s.status, 200); assert.ok(s.body.current, 'seed có hồ sơ lương');
  assert.equal((await call('GET', `/employees/${emp}/salary`, B.token)).status, 404);
  assert.equal((await call('POST', `/employees/${emp}/salary-profiles`, B.token, { effectiveFrom: '2026-01-01', payType: 'thang', baseSalary: 99_000_000 })).status, 404);
  const runs = await call('GET', '/payroll/runs', A.token); const r = runs.body.find((x) => x.status === 'chot');
  assert.ok(r, 'có bảng lương đã chốt mẫu');
  assert.equal((await call('GET', '/payroll/runs/' + r.id, B.token)).status, 404);
  assert.equal((await call('GET', '/payroll/runs/' + r.id + '/export/tong-hop', B.token)).status, 404);
  assert.ok(!(await call('GET', '/payroll/runs', B.token)).body.some((x) => x.id === r.id));
  // lớp DB: role app đặt tenant B không thấy hồ sơ lương của A
  const c = new Client({ connectionString: process.env.APP_DATABASE_URL }); await c.connect();
  const { rows: [tb] } = await sys.query(`SELECT id FROM tenants WHERE code='MOCLAN'`);
  await c.query('BEGIN'); await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [tb.id]);
  assert.equal((await c.query('SELECT count(*)::int n FROM salary_profiles WHERE employee_id = $1', [emp])).rows[0].n, 0);
  assert.equal((await c.query('SELECT count(*)::int n FROM payroll_items WHERE run_id = $1', [r.id])).rows[0].n, 0);
  await c.query('ROLLBACK'); await c.end();
});

test('Bảng lương: tạo nháp, điều chỉnh, chốt → không sửa được (409), mở khoá cần lý do', async () => {
  const c = await call('POST', '/payroll/runs', A.token, { month }); assert.equal(c.status, 201, JSON.stringify(c.body)); run = c.body;
  assert.equal(run.status, 'nhap'); assert.ok(run.totals.employees > 10);
  const adj = await call('POST', `/payroll/runs/${run.id}/adjustments`, A.token, { employeeId: emp, type: 'thuong', amount: 1_000_000, taxable: true, note: 'TEST' });
  assert.equal(adj.status, 201);
  const d = await call('GET', '/payroll/runs/' + run.id, A.token); const it = d.body.items.find((x) => x.employeeId === emp);
  assert.equal(it.thuong, 1_000_000); assert.ok(it.lines.some((l) => l.label.startsWith('Thưởng')));
  assert.equal(it.gross, it.luongTheoCong + it.phuCap + it.tangCa + it.thuong);
  assert.equal(it.thucNhan, it.gross - it.bhNld - it.thueTncn - it.khauTruKhac - it.tamUng);
  assert.equal((await call('POST', `/payroll/runs/${run.id}/lock`, A.token)).status, 201);
  assert.equal((await call('POST', `/payroll/runs/${run.id}/adjustments`, A.token, { employeeId: emp, type: 'thuong', amount: 5, note: 'x' })).status, 409);
  assert.equal((await call('PATCH', `/payroll/adjustments/${adj.body.id}`, A.token, { amount: 2_000_000 })).status, 409);
  assert.equal((await call('DELETE', `/payroll/adjustments/${adj.body.id}`, A.token)).status, 409);
  assert.equal((await call('POST', '/payroll/runs', A.token, { month })).status, 409);        // tính lại sau khi chốt
  assert.equal((await call('POST', `/payroll/runs/${run.id}/recompute`, A.token)).status, 409);
  assert.equal((await call('DELETE', `/payroll/runs/${run.id}`, A.token)).status, 409);
  assert.equal((await call('POST', `/payroll/runs/${run.id}/unlock`, M.token, { reason: 'abc' })).status, 403);
  assert.equal((await call('POST', `/payroll/runs/${run.id}/unlock`, A.token, {})).status, 400);
  assert.equal((await call('POST', `/payroll/runs/${run.id}/mark-paid`, A.token)).status, 201);
  const u = await call('POST', `/payroll/runs/${run.id}/unlock`, A.token, { reason: 'Sửa sai thưởng' }); assert.equal(u.status, 201); assert.equal(u.body.status, 'nhap');
  const { rows } = await sys.query(`SELECT action, detail FROM audit_logs WHERE action IN ('payroll.lock','payroll.unlock','payroll.adjustment.create') AND detail->>'month' = $1`, [month]);
  assert.ok(rows.some((r) => r.action === 'payroll.unlock' && r.detail.reason === 'Sửa sai thưởng'));
});

test('Bảng lương: 4 file Excel hợp lệ, có tiêu đề, dòng tổng khớp', async () => {
  const d = await call('GET', '/payroll/runs/' + run.id, A.token);
  const sum = (k) => d.body.items.reduce((t, x) => t + x[k], 0);
  for (const [kind, head, col, key] of [['tong-hop', 'Thực nhận', 'Thực nhận', 'thucNhan'], ['bao-hiem', 'Lương đóng BH', 'NLĐ cộng', 'bhNld'], ['thue', 'MST', 'Thuế TNCN đã khấu trừ', 'thueTncn'], ['chuyen-khoan', 'Số tài khoản', 'Số tiền', 'thucNhan']]) {
    const r = await fetch(`${API}/payroll/runs/${run.id}/export/${kind}`, { headers: { authorization: 'Bearer ' + A.token } });
    assert.equal(r.status, 200, kind); assert.match(r.headers.get('content-type'), /spreadsheet/);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await r.arrayBuffer())); const ws = wb.worksheets[0];
    assert.ok(String(ws.getCell('A2').value).includes('THÁNG ' + mmyy));
    const hdr = ws.getRow(4).values.map(String); assert.ok(hdr.includes(head), kind + ' thiếu cột ' + head);
    const ci = hdr.indexOf(col); let totalRow;
    ws.eachRow((row) => { if (row.values.some((v) => v === 'TỔNG CỘNG')) totalRow = row; });
    assert.ok(totalRow, kind + ' thiếu dòng tổng');
    const v = totalRow.getCell(ci).value; const got = (v && typeof v === 'object' ? v.result : v) ?? 0;   // exceljs bỏ trống kết quả công thức = 0
    const expect = kind === 'chuyen-khoan' ? d.body.items.filter((x) => x.thucNhan > 0).reduce((t, x) => t + x.thucNhan, 0) : sum(key);
    assert.equal(got, expect, kind + ' tổng ' + col);
    if (kind === 'chuyen-khoan') { let found = false; ws.eachRow((row) => { if (String(row.getCell(6).value).startsWith('Luong T' + mmyy + ' AN')) found = true; }); assert.ok(found, 'nội dung chuyển khoản'); }
  }
  assert.equal((await call('DELETE', '/payroll/runs/' + run.id, A.token)).status, 200);  // dọn dữ liệu test
});

test('Tăng ca: quét tạo dòng chờ duyệt; quản lý duyệt được phòng mình; tháng đã chốt không đổi', async () => {
  const cur = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
  const s = await call('POST', '/overtime/scan', A.token, { month: cur }); assert.equal(s.status, 201);
  const list = await call('GET', '/overtime?status=pending', M.token); assert.equal(list.status, 200);
  const all = await call('GET', '/overtime?status=pending', A.token);
  assert.ok(all.body.length >= list.body.length);
  const mine = list.body.find((x) => x.employeeId !== M.user?.id);
  if (mine) { const r = await call('POST', '/overtime/review', M.token, { ids: [mine.id], action: 'approve', minutes: 30 }); assert.equal(r.status, 201); assert.equal(r.body.updated, 1);
    const { rows } = await sys.query('SELECT status, minutes_approved FROM overtime_requests WHERE id=$1', [mine.id]); assert.equal(rows[0].status, 'approved'); assert.ok(rows[0].minutes_approved <= 30); }
  // dòng ngoài phạm vi quản lý → bỏ qua
  const other = all.body.find((x) => !list.body.some((y) => y.id === x.id));
  if (other) assert.equal((await call('POST', '/overtime/review', M.token, { ids: [other.id], action: 'approve' })).body.updated, 0);
  assert.equal((await call('POST', '/overtime/review', M.token, { ids: [all.body[0]?.id ?? '00000000-0000-0000-0000-000000000000'], action: 'reject' })).status, 400); // thiếu lý do
  // B không thấy tăng ca của A
  const bl = await call('GET', '/overtime?status=all', B.token); assert.ok(!bl.body.some((x) => all.body.some((y) => y.id === x.id)));
  // tháng đã chốt (mẫu) → không đổi được
  const locked = (await call('GET', '/payroll/runs', A.token)).body.find((x) => x.status === 'chot');
  const { rows: lr } = await sys.query(`SELECT o.id FROM overtime_requests o JOIN tenants t ON t.id=o.tenant_id WHERE t.code='ANPHAT' AND o.status='pending' AND o.work_date LIKE $1 LIMIT 1`, [locked.month + '%']);
  if (lr[0]) assert.equal((await call('POST', '/overtime/review', A.token, { ids: [lr[0].id], action: 'approve' })).body.updated, 0);
});

test('Cài đặt lương + ngày lễ + loại phụ cấp: chỉ admin, có ghi nhật ký', async () => {
  const g = await call('GET', '/payroll/settings?month=2026-12', A.token); assert.equal(g.status, 200);
  assert.equal(g.body.current.refSalary, 2_530_000); assert.ok(g.body.holidays.some((h) => h.date === '2026-09-02'));
  assert.equal((await call('GET', '/payroll/settings?month=2026-03', A.token)).body.current.refSalary, 2_340_000);
  const t = await call('POST', '/allowance-types', A.token, { name: 'TEST-PC', taxable: true }); assert.equal(t.status, 201);
  assert.equal((await call('DELETE', '/allowance-types/' + t.body.id, A.token)).status, 200);
  assert.equal((await call('POST', '/holidays', M.token, { date: '2026-12-31', name: 'x' })).status, 403);
  assert.equal((await call('POST', '/payroll/settings', A.token, { effectiveFrom: '2026-07-01', data: { selfDeduction: -1 } })).status, 400);
});
