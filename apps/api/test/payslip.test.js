require('./_guard');
// Phiếu lương: (1) đọc số tiền thành chữ, (2) nhân viên chỉ xem được phiếu của chính mình, tháng đã chốt.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { moneyToWordsVi, readNumberVi } = require('@cc/shared');

const API = process.env.API_URL || 'http://127.0.0.1:8099/api';
const PW = process.env.DEMO_PASSWORD || 'demo1234';
let A, B, sys;
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
async function adminLogin(code) {
  const { rows } = await sys.query(`SELECT e.phone FROM employees e JOIN tenants t ON t.id = e.tenant_id WHERE t.code = $1 AND e.role = 'admin' AND e.status = 'active' AND e.password_hash IS NOT NULL ORDER BY e.code LIMIT 1`, [code]);
  const r = await call('POST', '/auth/admin/login', null, { tenantCode: code, login: rows[0].phone, password: PW });
  assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body;
}
async function appLogin(code, phone) {
  const r = await call('POST', '/auth/app/login', null, { tenantCode: code, phone, password: PW });
  assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body;
}
before(async () => { sys = new Client({ connectionString: process.env.DATABASE_URL }); await sys.connect(); A = await adminLogin('ANPHAT'); B = await adminLogin('MOCLAN'); });
after(async () => { await sys?.end(); });

// ================= SỐ TIỀN BẰNG CHỮ =================
test('Đọc số thành chữ: không / lẻ / mốt / lăm / tròn triệu, tỷ', () => {
  const cases = [
    [0, 'Không đồng'],
    [5, 'Năm đồng'],
    [10, 'Mười đồng'],
    [11, 'Mười một đồng'],
    [15, 'Mười lăm đồng'],
    [21, 'Hai mươi mốt đồng'],
    [25, 'Hai mươi lăm đồng'],
    [55, 'Năm mươi lăm đồng'],
    [101, 'Một trăm lẻ một đồng'],
    [105, 'Một trăm lẻ năm đồng'],
    [111, 'Một trăm mười một đồng'],
    [1_000_000, 'Một triệu đồng'],
    [1_005_000, 'Một triệu không trăm lẻ năm nghìn đồng'],
    [1_000_000_000, 'Một tỷ đồng'],
    [1_000_000_005, 'Một tỷ không trăm lẻ năm đồng'],
    [2_000_021, 'Hai triệu không trăm hai mươi mốt đồng'],
    [35_064_456, 'Ba mươi lăm triệu không trăm sáu mươi bốn nghìn bốn trăm năm mươi sáu đồng'],
    [26_592_500, 'Hai mươi sáu triệu năm trăm chín mươi hai nghìn năm trăm đồng'],
    [1_500_000_000, 'Một tỷ năm trăm triệu đồng'],
  ];
  for (const [n, w] of cases) assert.equal(moneyToWordsVi(n), w, String(n));
  // "một" (không phải "mốt") khi hàng chục là 0 hoặc 1; "năm" (không phải "lăm") khi hàng chục là 0
  assert.equal(readNumberVi(31), 'ba mươi mốt'); assert.equal(readNumberVi(11), 'mười một'); assert.equal(readNumberVi(1001), 'một nghìn không trăm lẻ một');
  assert.equal(readNumberVi(205), 'hai trăm lẻ năm'); assert.equal(readNumberVi(45), 'bốn mươi lăm');
  assert.ok(!/linh/.test(moneyToWordsVi(1_005_005)), 'thống nhất dùng "lẻ"');
  assert.equal(moneyToWordsVi(1_234.6), 'Một nghìn hai trăm ba mươi lăm đồng');   // làm tròn đến đồng
});

// ================= API PHIẾU LƯƠNG =================
let locked, draft, staff, staffTok;
test('Phiếu lương: nhân viên chỉ thấy tháng đã chốt, không thấy nháp', async () => {
  const runs = (await call('GET', '/payroll/runs', A.token)).body;
  locked = runs.find((r) => r.status === 'chot' || r.status === 'da_tra'); draft = runs.find((r) => r.status === 'nhap');
  assert.ok(locked && draft, 'seed có bảng lương chốt + nháp');
  const det = (await call('GET', '/payroll/runs/' + locked.id, A.token)).body;
  const draftDet = (await call('GET', '/payroll/runs/' + draft.id, A.token)).body;
  // nhân viên (staff) đã kích hoạt app, có dòng trong cả 2 bảng
  const { rows } = await sys.query(`SELECT e.id, e.phone FROM employees e JOIN tenants t ON t.id=e.tenant_id WHERE t.code='ANPHAT' AND e.role='staff' AND e.status='active' AND e.password_hash IS NOT NULL ORDER BY e.code`);
  staff = rows.find((r) => det.items.some((i) => i.employeeId === r.id) && draftDet.items.some((i) => i.employeeId === r.id));
  assert.ok(staff, 'có nhân viên trong bảng lương');
  staffTok = (await appLogin('ANPHAT', staff.phone)).token;
  const l = await call('GET', '/me/payslips', staffTok); assert.equal(l.status, 200, JSON.stringify(l.body));
  assert.ok(l.body.length >= 1);
  assert.ok(l.body.every((x) => x.status === 'chot' || x.status === 'da_tra'));
  assert.ok(l.body.some((x) => x.month === locked.month)); assert.ok(!l.body.some((x) => x.month === draft.month));
  const mine = det.items.find((i) => i.employeeId === staff.id);
  const row = l.body.find((x) => x.month === locked.month);
  assert.equal(row.thucNhan, mine.thucNhan); assert.equal(row.gross, mine.gross); assert.equal(row.runId, locked.id);
  // tháng nháp → 404
  assert.equal((await call('GET', '/me/payslips/' + draft.month, staffTok)).status, 404);
  assert.equal((await call('GET', '/me/payslips/2026-13', staffTok)).status, 404);
  assert.equal((await call('GET', '/me/payslips/abc', staffTok)).status, 404);
});

test('Phiếu lương chi tiết: số khớp bảng lương admin, TK ngân hàng che, không lộ CCCD/MST', async () => {
  const det = (await call('GET', '/payroll/runs/' + locked.id, A.token)).body; const mine = det.items.find((i) => i.employeeId === staff.id);
  const r = await call('GET', '/me/payslips/' + locked.month, staffTok); assert.equal(r.status, 200, JSON.stringify(r.body));
  const p = r.body;
  for (const k of ['congChuan', 'congThucTe', 'gross', 'bhNld', 'bhxh', 'bhyt', 'bhtn', 'thueTncn', 'khauTruKhac', 'tamUng', 'thucNhan']) assert.equal(p[k], mine[k], k);
  assert.deepEqual(p.lines, mine.lines);
  assert.equal(p.employee.code, mine.employee.code); assert.ok(p.company.length > 0);
  if (mine.employee.bankAccount) { assert.match(p.employee.bankAccount, /^•••• \d{1,4}$/); assert.ok(mine.employee.bankAccount.replace(/\s/g, '').endsWith(p.employee.bankAccount.slice(5))); }
  const raw = JSON.stringify(p); assert.ok(!/idNumber|taxCode|siNumber|baseSalary/.test(raw), 'không trả thông tin nhạy cảm khác');
  // tham số lạ không đổi được người xem
  const other = det.items.find((i) => i.employeeId !== staff.id);
  const q = await call('GET', `/me/payslips/${locked.month}?employeeId=${other.employeeId}`, staffTok); assert.equal(q.body.employee.code, mine.employee.code);
});

test('Phiếu lương: người không có trong bảng lương → 404; công ty khác → 404; owner bị chặn', async () => {
  // nhân viên ANPHAT không có dòng trong bảng lương đã chốt (nếu có) → 404
  const det = (await call('GET', '/payroll/runs/' + locked.id, A.token)).body;
  const { rows } = await sys.query(`SELECT e.id, e.phone FROM employees e JOIN tenants t ON t.id=e.tenant_id WHERE t.code='ANPHAT' AND e.status='active' AND e.password_hash IS NOT NULL ORDER BY e.code`);
  const outside = rows.find((r) => !det.items.some((i) => i.employeeId === r.id));
  if (outside) { const t = (await appLogin('ANPHAT', outside.phone)).token; assert.equal((await call('GET', '/me/payslips/' + locked.month, t)).status, 404);
    assert.ok(!(await call('GET', '/me/payslips', t)).body.some((x) => x.month === locked.month)); }
  // nhân viên công ty khác: không bao giờ thấy phiếu của ANPHAT
  const { rows: mr } = await sys.query(`SELECT e.phone FROM employees e JOIN tenants t ON t.id=e.tenant_id WHERE t.code='MOCLAN' AND e.role='staff' AND e.status='active' AND e.password_hash IS NOT NULL ORDER BY e.code LIMIT 1`);
  const bt = (await appLogin('MOCLAN', mr[0].phone)).token;
  const bl = await call('GET', '/me/payslips', bt); assert.equal(bl.status, 200);
  assert.ok(!bl.body.some((x) => x.runId === locked.id));
  const bd = await call('GET', '/me/payslips/' + locked.month, bt);
  if (bd.status === 200) assert.notEqual(bd.body.runId, locked.id);   // MOCLAN có bảng lương riêng cùng tháng → chỉ là của MOCLAN
  else assert.equal(bd.status, 404);
  // runId của ANPHAT không dùng được ở công ty khác (đường admin)
  assert.equal((await call('GET', '/payroll/runs/' + locked.id, B.token)).status, 404);
  // admin công ty khác gọi API admin → 404 (đã có ở payroll.test.js); owner không có phiếu lương
  const o = await call('POST', '/auth/owner/login', null, { email: process.env.OWNER_EMAIL || 'owner@chamcong.vn', password: process.env.OWNER_PASSWORD || PW });
  if (o.status === 201) assert.equal((await call('GET', '/me/payslips', o.body.token)).status, 403);
  assert.equal((await call('GET', '/me/payslips')).status, 401);
  // admin cũng là nhân viên → xem phiếu của chính mình
  const a = await call('GET', '/me/payslips', A.token); assert.equal(a.status, 200);
  const adminRow = det.items.find((i) => i.employeeId === A.user.id);
  if (adminRow) assert.equal(a.body.find((x) => x.month === locked.month)?.thucNhan, adminRow.thucNhan);
});

test('Phiếu lương: công ty tắt "cho nhân viên xem phiếu lương" → 403, bật lại → 200', async () => {
  const month = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7); const eff = month + '-01';
  const before = (await call('GET', '/payroll/settings', A.token)).body; const existed = before.history.find((h) => h.effectiveFrom === eff);
  assert.equal(before.current.staffPayslips, true, 'mặc định bật');
  assert.equal((await call('POST', '/payroll/settings', A.token, { effectiveFrom: eff, data: { staffPayslips: false } })).status, 201);
  const off = await call('GET', '/me/payslips', staffTok); assert.equal(off.status, 403); assert.equal(off.body.code, 'PAYSLIPS_OFF');
  assert.equal((await call('GET', '/me/payslips/' + locked.month, staffTok)).status, 403);
  // dọn: trả lại như cũ
  if (existed) await call('POST', '/payroll/settings', A.token, { effectiveFrom: eff, data: { staffPayslips: true } });
  else { const h = (await call('GET', '/payroll/settings', A.token)).body.history.find((x) => x.effectiveFrom === eff); assert.equal((await call('DELETE', '/payroll/settings/' + h.id, A.token)).status, 200); }
  assert.equal((await call('GET', '/me/payslips', staffTok)).status, 200);
});
