require('./_guard');
// Nghỉ phép & giải trình: (1) công thức số ngày phép (BLLĐ 2019 Điều 113, 114; NĐ 145/2020 Điều 66), (2) luồng đơn + duyệt + quyền + cô lập + tháng đã chốt,
// (3) giải trình sửa ngày công mà không đụng lần chấm gốc, (4) công thực tế tính nghỉ có lương, không tính nghỉ không lương.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { annualEntitlement, leaveBalance, DEFAULT_LEAVE_SETTINGS: LS, applyDayExtras, summarizeDay, dayCell, localDate, addDays, weekday } = require('@cc/shared');

const API = process.env.API_URL || 'http://127.0.0.1:8099/api';
const PW = process.env.DEMO_PASSWORD || 'demo1234';
let A, B, M, sys, T, emp, types, other;
async function call(method, path, token, body, raw) {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
async function login(code, role) {
  const { rows } = await sys.query(`SELECT e.phone FROM employees e JOIN tenants t ON t.id = e.tenant_id WHERE t.code = $1 AND e.role = $2 AND e.status = 'active' AND e.password_hash IS NOT NULL ORDER BY e.code LIMIT 1`, [code, role]);
  const r = await call('POST', '/auth/admin/login', null, { tenantCode: code, login: rows[0].phone, password: PW });
  assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body;
}
const today = localDate(new Date());
/** ngày làm việc (T2–T6) thứ n kể từ `from` theo hướng dir */
function workday(from, dir, n = 1) { let d = from; let k = 0; while (k < n) { d = addDays(d, dir); if (weekday(d) >= 1 && weekday(d) <= 5) k++; } return d; }
const type = (key) => types.find((t) => t.key === key);

before(async () => {
  sys = new Client({ connectionString: process.env.DATABASE_URL }); await sys.connect();
  A = await login('ANPHAT', 'admin'); B = await login('MOCLAN', 'admin'); M = await login('ANPHAT', 'manager');
  // nhân viên thử trong phạm vi quản lý M: ca hành chính T2–T6, vào làm 15/01/2020
  const mine = (await call('GET', '/employees', M.token)).body; const all = (await call('GET', '/employees', A.token)).body;
  other = all.find((e) => !mine.some((m) => m.id === e.id) && e.role === 'staff');
  const me = mine.find((e) => e.id === M.user?.id) || mine.find((e) => e.role === 'manager');
  const hc = (await call('GET', '/shifts', A.token)).body.find((s) => s.code === 'HC');
  const phone = '0913' + String(Date.now()).slice(-6);
  const e = await call('POST', '/employees', A.token, { code: 'LP' + String(Date.now()).slice(-6), name: 'Nhân Viên Nghỉ Phép', phone, departmentId: me.departmentId, branchId: me.branchId, defaultShiftId: hc.id, daysOff: [0, 6], joinedAt: '2020-01-15' });
  assert.equal(e.status, 201, JSON.stringify(e.body)); emp = e.body;
  const act = await call('POST', '/auth/app/activate', null, { tenantCode: 'ANPHAT', phone, activationCode: e.body.activationCode, newPassword: PW });   // mật khẩu demo: test phiếu lương đăng nhập mọi NV bằng PW
  assert.equal(act.status, 201); T = act.body.token;
  types = (await call('GET', '/leave/types', T)).body;
});
after(async () => { await sys?.end(); });

// ================= CÔNG THỨC =================
test('Số ngày phép: 12 ngày cơ bản, +1 ngày mỗi đủ 5 năm, vào làm giữa năm tính theo tháng', () => {
  assert.equal(annualEntitlement('2024-03-01', 2026).days, 12);       // 2 năm
  assert.equal(annualEntitlement('2021-06-01', 2026).days, 13);       // đủ 5 năm trong 2026
  assert.equal(annualEntitlement('2016-02-01', 2026).days, 14);       // 10 năm → +2
  assert.equal(annualEntitlement('2016-12-31', 2026).seniority, 2);   // thâm niên tính đến 31/12
  // vào 10/04/2026 (≤ ngày 15 → tính cả tháng 4): 9 tháng × 12/12 = 9
  assert.deepEqual([annualEntitlement('2026-04-10', 2026).days, annualEntitlement('2026-04-10', 2026).months], [9, 9]);
  // vào 20/04/2026: 8 tháng → 8; vào 20/07: 5 tháng → 5
  assert.equal(annualEntitlement('2026-04-20', 2026).days, 8);
  assert.equal(annualEntitlement('2026-07-20', 2026).days, 5);
  // 14 ngày (có thâm niên) × 7/12 = 8,17 → làm tròn xuống 0,5 = 8
  assert.equal(annualEntitlement('2026-06-01', 2026, 14).days, 8);
  assert.equal(annualEntitlement('2027-01-05', 2026).days, 0);
});

test('Số dư phép: đã dùng, chờ duyệt, điều chỉnh tay; chuyển phép sang năm sau hết hạn 31/03', () => {
  const base = { joinedAt: '2022-01-01', settings: LS, adjustments: [] };
  // 2025: 12 ngày, dùng 8 → còn 4 chuyển sang 2026
  const uses = [...Array(8)].map((_, i) => ({ date: `2025-05-${String(10 + i).padStart(2, '0')}`, w: 1, status: 'approved' }));
  const b1 = leaveBalance({ ...base, year: 2026, asOf: '2026-02-01', uses });
  assert.deepEqual([b1.entitlement, b1.carried, b1.carriedUsable, b1.remaining], [12, 4, 4, 16]);
  // sau 31/03 chưa dùng → mất 4 ngày
  const b2 = leaveBalance({ ...base, year: 2026, asOf: '2026-04-01', uses });
  assert.deepEqual([b2.carriedExpired, b2.remaining], [4, 12]);
  // dùng 3 ngày trước hạn (dùng phép cũ trước) + 1 ngày chờ duyệt sau hạn; điều chỉnh +1,5
  const u2 = [...uses, ...['2026-03-02', '2026-03-03', '2026-03-04'].map((date) => ({ date, w: 1, status: 'approved' })), { date: '2026-06-01', w: 0.5, status: 'pending' }];
  const b3 = leaveBalance({ ...base, year: 2026, asOf: '2026-07-01', uses: u2, adjustments: [{ year: 2026, days: 1.5 }] });
  // phép cũ 4, dùng 3 → hết hạn 1; còn = 12 + 3 (dùng được) + 1,5 − 3 − 0,5 = 13
  assert.deepEqual([b3.carriedExpired, b3.used, b3.pending, b3.adjustments, b3.remaining], [1, 3, 0.5, 1.5, 13]);
  // tắt chuyển phép
  assert.equal(leaveBalance({ ...base, settings: { ...LS, carryOver: false }, year: 2026, asOf: '2026-02-01', uses }).carried, 0);
});

test('Bảng công: nghỉ phép cả ngày / nửa ngày / không lương / công tác; giải trình trễ bỏ phút trễ', () => {
  const sh = { id: 's', code: 'HC', name: 'HC', start: '08:00', end: '17:00', breakMin: 60, graceMin: 5, overnight: false };
  const absent = summarizeDay(sh, [], '2026-11-02', '2026-12-01', -1);
  const P = applyDayExtras(absent, sh, { leave: { cell: 'P', part: 'full', paid: true, countsAsWork: false, name: 'Phép năm' } });
  assert.deepEqual([P.code, P.work, P.leavePaid, dayCell(P)], ['leave', 0, 1, 'P']);
  const KL = applyDayExtras(absent, sh, { leave: { cell: 'KL', part: 'full', paid: false, countsAsWork: false, name: 'KL' } });
  assert.deepEqual([KL.work, KL.leavePaid, KL.leaveUnpaid], [0, 0, 1]);
  const CT = applyDayExtras(absent, sh, { leave: { cell: 'CT', part: 'full', paid: true, countsAsWork: true, name: 'CT' } });
  assert.deepEqual([CT.work, CT.leavePaid], [1, 0]);
  // nửa ngày sáng: chấm 13:00–17:00 → trễ được bỏ, ½ công làm + ½ phép
  const pm = summarizeDay(sh, [{ type: 'in', minutes: 13 * 60, status: 'ok' }, { type: 'out', minutes: 17 * 60, status: 'ok' }], '2026-11-03', '2026-12-01', -1);
  assert.ok(pm.late > 0);
  const half = applyDayExtras(pm, sh, { leave: { cell: 'P', part: 'am', paid: true, countsAsWork: false, name: 'P' } });
  assert.deepEqual([half.late, half.work, half.leavePaid, dayCell(half)], [0, 0.5, 0.5, '½P']);
  const late = summarizeDay(sh, [{ type: 'in', minutes: 8 * 60 + 40, status: 'ok' }, { type: 'out', minutes: 17 * 60, status: 'ok' }], '2026-11-04', '2026-12-01', -1);
  const ex = applyDayExtras(late, sh, { excuseLate: true });
  assert.deepEqual([late.code, ex.code, ex.late, ex.excused], ['late', 'ok', 0, true]);
});

// ================= API =================
test('Đếm ngày nghỉ: bỏ thứ 7/CN và ngày lễ; nửa ngày = 0,5', async () => {
  // tuần sau năm nay +1: T2..CN, đặt 1 ngày lễ vào thứ 4
  const mon = (() => { let d = addDays(today, 60); while (weekday(d) !== 1) d = addDays(d, 1); return d; })();
  const h = await call('POST', '/holidays', A.token, { date: addDays(mon, 2), name: 'Lễ thử nghiệm', paid: true }); assert.equal(h.status, 201);
  const p = await call('GET', `/leave/preview?from=${mon}&to=${addDays(mon, 6)}&part=full`, T);
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.days, 4);   // 7 ngày − T7 − CN − 1 lễ
  assert.ok(!p.body.dates.some((d) => d.date === addDays(mon, 2) || d.date === addDays(mon, 5)));
  const half = await call('GET', `/leave/preview?from=${mon}&to=${mon}&part=am`, T); assert.equal(half.body.days, 0.5);
  // chỉ chọn ngày nghỉ/lễ → báo lỗi
  const bad = await call('POST', '/me/leave', T, { leaveTypeId: type('phep_nam').id, fromDate: addDays(mon, 5), toDate: addDays(mon, 6), part: 'full' });
  assert.equal(bad.status, 400);
  // việc riêng: kết hôn tối đa 3 ngày
  const over = await call('POST', '/me/leave', T, { leaveTypeId: type('ket_hon').id, fromDate: mon, toDate: addDays(mon, 6) });
  assert.equal(over.status, 400, JSON.stringify(over.body));   // 4 ngày làm việc > 3 ngày (Điều 115)
  assert.match(over.body.message, /tối đa 3/);
});

test('Đơn nghỉ: nhân viên tạo → quản lý duyệt; không tự duyệt; ngoài phạm vi bị chặn; huỷ trả lại phép', async () => {
  const d1 = workday(today, 1, 3), d2 = workday(today, 1, 4);
  const before = (await call('GET', '/me/leave', T)).body.balance;
  assert.equal(before.entitlement, 13);  // 2020 → đủ 5 năm trong 2026: 12 + 1
  const r = await call('POST', '/me/leave', T, { leaveTypeId: type('phep_nam').id, fromDate: d1, toDate: d2, part: 'full', reason: 'Việc nhà' });
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.days, 2);
  const mid = (await call('GET', '/me/leave', T)).body.balance; assert.equal(mid.pending, before.pending + 2); assert.equal(mid.remaining, before.remaining - 2);
  // trùng ngày → 409
  assert.equal((await call('POST', '/me/leave', T, { leaveTypeId: type('phep_nam').id, fromDate: d2, toDate: d2, part: 'am' })).status, 409);
  // nhân viên không gọi được API duyệt
  assert.equal((await call('POST', '/leave/review', T, { ids: [r.body.id], action: 'approve' })).status, 403);
  // từ chối cần lý do
  assert.equal((await call('POST', '/leave/review', M.token, { ids: [r.body.id], action: 'reject' })).status, 400);
  const ok = await call('POST', '/leave/review', M.token, { ids: [r.body.id], action: 'approve' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.updated, 1);
  const after = (await call('GET', '/me/leave', T)).body.balance; assert.equal(after.used, before.used + 2); assert.equal(after.pending, before.pending);
  // huỷ đơn đã duyệt (ngày tương lai) → trả lại phép
  const c = await call('POST', `/me/leave/${r.body.id}/cancel`, T); assert.equal(c.status, 201); assert.equal(c.body.status, 'cancelled');
  assert.equal((await call('GET', '/me/leave', T)).body.balance.remaining, before.remaining);
  // quản lý tự tạo đơn cho mình rồi tự duyệt → 403
  const mineReq = await call('POST', '/me/leave', M.token, { leaveTypeId: type('khong_luong').id, fromDate: workday(today, 1, 5), toDate: workday(today, 1, 5) });
  assert.equal(mineReq.status, 201, JSON.stringify(mineReq.body));
  assert.equal((await call('POST', '/leave/review', M.token, { ids: [mineReq.body.id], action: 'approve' })).status, 403);
  // đơn của nhân viên ngoài phạm vi quản lý: admin tạo thay (chờ duyệt) → quản lý duyệt bị 403, không thấy trong danh sách
  const o = await call('POST', '/leave/requests', A.token, { employeeId: other.id, leaveTypeId: type('khong_luong').id, fromDate: workday(today, 1, 6), toDate: workday(today, 1, 6) });
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.equal((await call('POST', '/leave/review', M.token, { ids: [o.body.id], action: 'approve' })).status, 403);
  assert.ok(!(await call('GET', '/leave/requests?status=pending', M.token)).body.some((x) => x.id === o.body.id));
  assert.ok((await call('GET', '/leave/requests?status=pending', A.token)).body.some((x) => x.id === o.body.id));
  // dọn
  await call('POST', `/leave/requests/${o.body.id}/cancel`, A.token); await call('POST', `/me/leave/${mineReq.body.id}/cancel`, M.token);
});

test('Đơn nghỉ: không đủ phép bị chặn; admin điều chỉnh phép có ghi nhật ký; quản lý không điều chỉnh được', async () => {
  const bal = (await call('GET', '/me/leave', T)).body.balance;
  const far = workday(today, 1, 2); const end = addDays(far, Math.ceil(bal.remaining * 1.6) + 10);
  const r = await call('POST', '/me/leave', T, { leaveTypeId: type('phep_nam').id, fromDate: far, toDate: end.slice(0, 4) === far.slice(0, 4) ? end : `${far.slice(0, 4)}-12-31` });
  if (end.slice(0, 4) === far.slice(0, 4)) assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.equal((await call('POST', `/leave/balances/${emp.id}/adjust`, M.token, { year: 2026, days: 2, reason: 'Thưởng phép' })).status, 403);
  assert.equal((await call('POST', `/leave/balances/${emp.id}/adjust`, A.token, { year: 2026, days: 2 })).status, 400);  // thiếu lý do
  const a = await call('POST', `/leave/balances/${emp.id}/adjust`, A.token, { year: Number(today.slice(0, 4)), days: 1.5, reason: 'Thưởng phép thâm niên' });
  assert.equal(a.status, 201, JSON.stringify(a.body)); assert.equal(a.body.adjustments, 1.5); assert.equal(a.body.remaining, bal.remaining + 1.5);
  const { rows } = await sys.query(`SELECT detail FROM audit_logs WHERE action='leave.adjust' AND detail->>'code' = $1`, [emp.code]);
  assert.equal(rows.length, 1);
});

test('Đơn nghỉ: công ty B không xem / duyệt / huỷ được đơn của A', async () => {
  const r = await call('POST', '/me/leave', T, { leaveTypeId: type('phep_nam').id, fromDate: workday(today, 1, 8), toDate: workday(today, 1, 8), part: 'pm' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call('POST', '/leave/review', B.token, { ids: [r.body.id], action: 'approve' })).status, 404);
  assert.equal((await call('POST', `/leave/requests/${r.body.id}/cancel`, B.token)).status, 404);
  assert.equal((await call('GET', `/leave/employees/${emp.id}`, B.token)).status, 404);
  assert.ok(!(await call('GET', '/leave/requests?status=pending', B.token)).body.some((x) => x.id === r.body.id));
  assert.ok(!(await call('GET', '/leave/types', B.token)).body.some((t) => types.some((x) => x.id === t.id)));
  // RLS trực tiếp: role app gắn tenant B không thấy đơn
  const c = new Client({ connectionString: process.env.APP_DATABASE_URL }); await c.connect();
  await c.query('BEGIN'); const { rows: tb } = await sys.query(`SELECT id FROM tenants WHERE code='MOCLAN'`);
  await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [tb[0].id]);
  assert.equal((await c.query('SELECT count(*)::int n FROM leave_requests WHERE id = $1', [r.body.id])).rows[0].n, 0);
  const { rows: ta } = await sys.query(`SELECT id FROM tenants WHERE code='ANPHAT'`);
  await assert.rejects(c.query(`INSERT INTO leave_adjustments (id, tenant_id, employee_id, year, days, reason) VALUES (gen_random_uuid(), $1, $2, 2026, 5, 'x')`, [ta[0].id, emp.id]));
  await c.query('ROLLBACK'); await c.end();
  await call('POST', `/me/leave/${r.body.id}/cancel`, T);
});

test('Tháng đã chốt lương: không duyệt / tạo đã duyệt / huỷ đơn chạm tháng đó (409)', async () => {
  const locked = (await call('GET', '/payroll/runs', A.token)).body.find((x) => x.status === 'chot');
  assert.ok(locked, 'cần 1 bảng lương đã chốt');
  const d = workday(locked.month + '-10', 1, 1);
  const r = await call('POST', '/leave/requests', A.token, { employeeId: emp.id, leaveTypeId: type('khong_luong').id, fromDate: d, toDate: d });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call('POST', '/leave/review', A.token, { ids: [r.body.id], action: 'approve' })).status, 409);
  assert.equal((await call('POST', '/leave/requests', A.token, { employeeId: emp.id, leaveTypeId: type('khong_luong').id, fromDate: addDays(d, 1), toDate: addDays(d, 1), approve: true })).status, 409);
  // duyệt hàng loạt: đơn tháng chốt bị bỏ qua, có lý do
  const bulk = await call('POST', '/leave/review', A.token, { ids: [r.body.id, '00000000-0000-4000-8000-000000000000'], action: 'approve' });
  assert.equal(bulk.status, 201); assert.equal(bulk.body.updated, 0); assert.ok(bulk.body.skipped.some((s) => s.reason === 'Tháng đã chốt lương'));
  // đơn còn chờ duyệt thì nhân viên vẫn huỷ được (không đổi bảng công)
  assert.equal((await call('POST', `/me/leave/${r.body.id}/cancel`, T)).status, 201);
});

test('Giải trình quên chấm ra: duyệt → ngày đủ công, lần chấm gốc giữ nguyên, thêm lần chấm nguồn giai_trinh', async () => {
  const d = workday(today, -1, 1);
  const { rows: t } = await sys.query(`SELECT e.tenant_id, e.branch_id, e.default_shift_id FROM employees e WHERE e.id = $1`, [emp.id]);
  const at = new Date(d + 'T07:55:00+07:00');
  const { rows: ins } = await sys.query(`INSERT INTO punches (id, tenant_id, employee_id, work_date, type, at, received_at, shift_id, branch_id, method, status, note, offline) VALUES (gen_random_uuid(), $1, $2, $3, 'in', $4, $4, $5, $6, 'wifi', 'ok', '', false) RETURNING id, at, status, note`, [t[0].tenant_id, emp.id, d, at, t[0].default_shift_id, t[0].branch_id]);
  const day0 = await call('GET', `/timesheet/day?employeeId=${emp.id}&date=${d}`, M.token); assert.equal(day0.body.summary.code, 'noout');
  // ngoài cửa sổ 7 ngày / ngày tương lai bị chặn; thiếu giờ ra bị chặn
  assert.equal((await call('POST', '/me/explanations', T, { workDate: addDays(today, -30), type: 'quen_ra', outTime: '17:00', reason: 'quên bấm' })).status, 400);
  assert.equal((await call('POST', '/me/explanations', T, { workDate: addDays(today, 1), type: 'quen_ra', outTime: '17:00', reason: 'quên bấm' })).status, 400);
  assert.equal((await call('POST', '/me/explanations', T, { workDate: d, type: 'quen_ra', reason: 'quên bấm' })).status, 400);
  const x = await call('POST', '/me/explanations', T, { workDate: d, type: 'quen_ra', outTime: '17:05', reason: 'Vội về quên bấm' });
  assert.equal(x.status, 201, JSON.stringify(x.body)); assert.equal(x.body.overLimit, false);
  assert.equal((await call('POST', '/explanations/review', M.token, { ids: [x.body.id], action: 'reject' })).status, 400);
  const ok = await call('POST', '/explanations/review', M.token, { ids: [x.body.id], action: 'approve' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.updated, 1);
  const day1 = await call('GET', `/timesheet/day?employeeId=${emp.id}&date=${d}`, M.token);
  assert.equal(day1.body.summary.code, 'ok'); assert.equal(day1.body.summary.work, 1);
  const ps = day1.body.punches; assert.equal(ps.length, 2);
  assert.ok(ps.some((p) => p.type === 'out' && p.source === 'giai_trinh' && p.time === '17:05' && !p.hasPhoto));
  const { rows: orig } = await sys.query(`SELECT id, at, status, note FROM punches WHERE id = $1`, [ins[0].id]);
  assert.deepEqual(orig[0], ins[0]);   // lần chấm gốc không đổi
  // giải trình thứ 2 cùng loại cùng ngày → 409
  assert.equal((await call('POST', '/me/explanations', T, { workDate: d, type: 'quen_ra', outTime: '17:00', reason: 'lần nữa' })).status, 409);
});

test('Giải trình: vượt giới hạn tháng vẫn gửi được nhưng bị đánh dấu; không tự duyệt', async () => {
  await call('PUT', '/leave/settings', A.token, { explainMonthlyLimit: 1 });
  try {
    const d = workday(today, -1, 2);
    const x = await call('POST', '/me/explanations', T, { workDate: d, type: 'loi_thiet_bi', inTime: '08:00', outTime: '17:00', reason: 'Máy không nhận vân tay' });
    // tháng của d có thể khác tháng của lần giải trình trước → chỉ kiểm khi cùng tháng
    assert.equal(x.status, 201, JSON.stringify(x.body));
    if (d.slice(0, 7) === workday(today, -1, 1).slice(0, 7)) assert.equal(x.body.overLimit, true);
    const own = await call('POST', '/me/explanations', M.token, { workDate: d, type: 'tre_som', reason: 'Kẹt xe' });
    assert.equal(own.status, 201, JSON.stringify(own.body));
    assert.equal((await call('POST', '/explanations/review', M.token, { ids: [own.body.id], action: 'approve' })).status, 403);
    await call('POST', `/me/explanations/${own.body.id}/cancel`, M.token);
    await call('POST', `/me/explanations/${x.body.id}/cancel`, T);
  } finally { await call('PUT', '/leave/settings', A.token, { explainMonthlyLimit: 3 }); }
});

test('Lương: công thực tế cộng nghỉ phép có lương, không cộng nghỉ không lương; có dòng diễn giải', async () => {
  const month = today.slice(0, 7);
  const run0 = (await call('GET', '/payroll/runs', A.token)).body.find((r) => r.month === month);
  if (run0 && run0.status !== 'nhap') return;   // tháng hiện tại đã chốt (không xảy ra trên DB test)
  assert.equal((await call('POST', `/employees/${emp.id}/salary-profiles`, A.token, { effectiveFrom: month + '-01', payType: 'thang', baseSalary: 10_000_000, hourlyRate: 0, insuranceMode: 'no', note: '' })).status, 201);
  // 2 ngày tương lai trong tháng (nếu còn), else 2 ngày đã qua không có chấm công
  const days = []; for (let d = month + '-01'; d.startsWith(month); d = addDays(d, 1)) if (weekday(d) >= 1 && weekday(d) <= 5 && d !== workday(today, -1, 1) && d !== workday(today, -1, 2)) days.push(d);
  const [dp, du] = days.slice(-2);
  const a = await call('POST', '/leave/requests', A.token, { employeeId: emp.id, leaveTypeId: type('phep_nam').id, fromDate: dp, toDate: dp, approve: true });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const u = await call('POST', '/leave/requests', A.token, { employeeId: emp.id, leaveTypeId: type('khong_luong').id, fromDate: du, toDate: du, approve: true });
  assert.equal(u.status, 201, JSON.stringify(u.body));
  const run = await call('POST', '/payroll/runs', A.token, { month }); assert.ok([200, 201].includes(run.status), JSON.stringify(run.body));
  const id = run.body.id || run.body.run?.id || (await call('GET', '/payroll/runs', A.token)).body.find((r) => r.month === month).id;
  const it = await call('GET', `/payroll/runs/${id}/items/${emp.id}`, A.token); assert.equal(it.status, 200, JSON.stringify(it.body));
  const at = it.body.snapshot.attendance;
  assert.equal(at.paidLeave, 1); assert.equal(at.unpaidLeave, 1);
  // ngày giải trình (1 công) + 1 ngày phép năm; ngày không lương không tính
  assert.equal(at.congThucTe, 2);
  const lines = it.body.snapshot.result.lines;
  assert.ok(lines.some((l) => l.label === 'Nghỉ phép có lương' && l.amount === 1));
  assert.ok(lines.some((l) => l.label === 'Nghỉ không lương' && l.amount === 1));
  // bảng công tháng có ký hiệu P và KL
  const ts = await call('GET', `/timesheet?month=${month}`, A.token);
  const row = ts.body.employees.find((e) => e.id === emp.id);
  assert.equal(row.days.find((x) => x.date === dp).leave.cell, 'P'); assert.equal(row.days.find((x) => x.date === du).leave.cell, 'KL');
  assert.equal(row.totals.leavePaid, 1); assert.equal(row.totals.leaveUnpaid, 1);
  // dọn: xoá nhân viên thử khỏi bảng lương tháng hiện tại bằng cách tính lại sau khi huỷ hồ sơ? → giữ (DB test)
});
