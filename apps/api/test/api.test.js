require('./_guard');
// Test tích hợp: chạy với API đang bật (API_URL) + kết nối DB (APP_DATABASE_URL).
// Trọng tâm: công ty này KHÔNG đọc/ghi được dữ liệu công ty khác, ở cả lớp API lẫn lớp database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://127.0.0.1:8099/api';
const PW = process.env.DEMO_PASSWORD || 'demo1234';
let A, B, M, ownerTok; // token admin An Phát, admin Mộc Lan, manager An Phát
let sys;

async function call(method, path, token, body, raw) {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
async function adminOf(code, role) {
  const { rows } = await sys.query(`SELECT e.phone FROM employees e JOIN tenants t ON t.id = e.tenant_id WHERE t.code = $1 AND e.role = $2 AND e.status = 'active' AND e.password_hash IS NOT NULL ORDER BY e.code LIMIT 1`, [code, role]);
  const r = await call('POST', '/auth/admin/login', null, { tenantCode: code, login: rows[0].phone, password: PW });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

before(async () => {
  sys = new Client({ connectionString: process.env.DATABASE_URL }); await sys.connect();
  A = await adminOf('ANPHAT', 'admin'); B = await adminOf('MOCLAN', 'admin'); M = await adminOf('ANPHAT', 'manager');
  const o = await call('POST', '/auth/owner/login', null, { email: process.env.OWNER_EMAIL || 'owner@chamcong.vn', password: process.env.OWNER_PASSWORD || PW });
  assert.equal(o.status, 201); ownerTok = o.body.token;
});

test('database: role app không đặt tenant → không thấy dòng nào', async () => {
  const c = new Client({ connectionString: process.env.APP_DATABASE_URL }); await c.connect();
  const { rows } = await c.query('SELECT count(*)::int n FROM employees');
  assert.equal(rows[0].n, 0);
  await assert.rejects(c.query('SELECT * FROM tenants'), /permission denied/);
  await c.end();
});

test('database: đặt tenant A thì chỉ thấy A, không ghi được dữ liệu sang B', async () => {
  const c = new Client({ connectionString: process.env.APP_DATABASE_URL }); await c.connect();
  await c.query('BEGIN'); await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [A.tenant.id]);
  const { rows } = await c.query('SELECT DISTINCT tenant_id FROM employees');
  assert.deepEqual(rows.map((r) => r.tenant_id), [A.tenant.id]);
  const n = await c.query(`SELECT count(*)::int n FROM punches WHERE tenant_id = $1`, [B.tenant.id]);
  assert.equal(n.rows[0].n, 0);
  await c.query('SAVEPOINT s1');
  await assert.rejects(c.query(`INSERT INTO departments (id, tenant_id, name) VALUES (gen_random_uuid(), $1, 'hack')`, [B.tenant.id]), /row-level security/);
  await c.query('ROLLBACK TO SAVEPOINT s1');
  const u = await c.query(`UPDATE employees SET name = 'hack' WHERE tenant_id = $1`, [B.tenant.id]);
  assert.equal(u.rowCount, 0);
  await assert.rejects(c.query(`DELETE FROM audit_logs`), /permission denied/);
  await c.query('ROLLBACK'); await c.end();
});

test('API: admin A không xem/sửa được nhân viên của B', async () => {
  const list = await call('GET', '/employees', B.token); const bEmp = list.body[0];
  assert.equal((await call('GET', '/employees/' + bEmp.id, A.token)).status, 404);
  assert.equal((await call('PATCH', '/employees/' + bEmp.id, A.token, { name: 'hack' })).status, 404);
  const mine = await call('GET', '/employees', A.token);
  assert.ok(mine.body.length > 10 && !mine.body.some((e) => e.id === bEmp.id));
});

test('API: không gán được nhân viên vào phòng ban / chi nhánh của công ty khác', async () => {
  const bDept = (await call('GET', '/departments', B.token)).body[0];
  const aBranch = (await call('GET', '/branches', A.token)).body[0];
  const r = await call('POST', '/employees', A.token, { code: 'X' + Date.now() % 100000, name: 'Thử', phone: '0900' + String(Date.now()).slice(-6), departmentId: bDept.id, branchId: aBranch.id });
  assert.equal(r.status, 400);
});

test('API: ảnh chấm công và duyệt công của công ty khác bị chặn', async () => {
  const bp = (await call('GET', '/punches?status=pending', B.token)).body[0];
  assert.ok(bp, 'B phải có lần chấm chờ duyệt');
  assert.equal((await call('GET', '/punches/' + bp.id + '/photo', A.token)).status, 404);
  const rv = await call('POST', '/punches/review', A.token, { ids: [bp.id], action: 'approve' });
  assert.equal(rv.body.updated, 0);
  const still = (await call('GET', '/punches?status=pending', B.token)).body.find((x) => x.id === bp.id);
  assert.ok(still);
});

test('API: quản lý chỉ thấy phòng mình và phòng con', async () => {
  const all = (await call('GET', '/employees', A.token)).body;
  const mine = (await call('GET', '/employees', M.token)).body;
  assert.ok(mine.length > 0 && mine.length < all.length);
  const out = all.find((e) => !mine.some((m) => m.id === e.id));
  assert.equal((await call('GET', '/employees/' + out.id, M.token)).status, 404);
  assert.equal((await call('POST', '/employees', M.token, {})).status, 403);
  assert.equal((await call('GET', '/audit', M.token)).status, 403);
});

test('API: token giả / thiếu bị từ chối; nhân viên không gọi được API quản trị', async () => {
  assert.equal((await call('GET', '/employees', null)).status, 401);
  assert.equal((await call('GET', '/employees', A.token + 'x')).status, 401);
  assert.equal((await call('GET', '/owner/tenants', A.token)).status, 403);
});

test('Chủ hệ thống: thấy danh sách công ty nhưng không gọi được API dữ liệu công ty', async () => {
  const t = await call('GET', '/owner/tenants', ownerTok);
  assert.equal(t.status, 200); assert.ok(t.body.length >= 3);
  assert.equal((await call('GET', '/employees', ownerTok)).status, 403);
});

test('Khoá công ty → token đang dùng bị chặn, mở lại thì dùng được', async () => {
  const t = (await call('GET', '/owner/tenants', ownerTok)).body.find((x) => x.code === 'HOABINH');
  await call('PATCH', '/owner/tenants/' + t.id, ownerTok, { status: 'active' });
  const H = await adminOf('HOABINH', 'admin');
  try {
    assert.equal((await call('PATCH', '/owner/tenants/' + t.id, ownerTok, { status: 'locked' })).status, 200);
    assert.equal((await call('GET', '/employees', H.token)).status, 401);
    assert.equal((await call('POST', '/auth/admin/login', null, { tenantCode: 'HOABINH', login: 'admin@x.vn', password: 'y' })).status, 401);
  } finally { await call('PATCH', '/owner/tenants/' + t.id, ownerTok, { status: 'active' }); }
  assert.equal((await call('GET', '/employees', H.token)).status, 200);
});

test('Chấm công: trong vùng hợp lệ; ngoài vùng cần lý do → chờ duyệt; giả vị trí bị chặn', async () => {
  // tạo nhân viên mới, kích hoạt app
  const br = (await call('GET', '/branches', A.token)).body.find((b) => b.wifi.length);
  const dp = (await call('GET', '/departments', A.token)).body[1];
  const phone = '0912' + String(Date.now()).slice(-6);
  const e = await call('POST', '/employees', A.token, { code: 'T' + String(Date.now()).slice(-6), name: 'Nhân Viên Thử', phone, departmentId: dp.id, branchId: br.id });
  assert.equal(e.status, 201, JSON.stringify(e.body));
  const act = await call('POST', '/auth/app/activate', null, { tenantCode: 'ANPHAT', phone, activationCode: e.body.activationCode, newPassword: 'matkhau1' });
  assert.equal(act.status, 201);
  const T = act.body.token;
  const photo = new Blob([Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')], { type: 'image/jpeg' });
  const punch = (data) => { const f = new FormData(); f.append('data', JSON.stringify(data)); f.append('photo', photo, 'p.jpg'); return call('POST', '/me/punch', T, f, true); };

  const mock = await punch({ type: 'in', lat: br.lat, lng: br.lng, mocked: true });
  assert.equal(mock.status, 403);
  const far = await punch({ type: 'in', lat: br.lat + 0.02, lng: br.lng });
  assert.equal(far.status, 400); assert.equal(far.body.code, 'NEED_REASON');
  const ok = await punch({ type: 'in', lat: br.lat + 0.0003, lng: br.lng, accuracy: 10 });
  assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.punch.method, 'gps');
  const dup = await punch({ type: 'in', lat: br.lat, lng: br.lng });
  assert.equal(dup.status, 400);
  const wifi = await punch({ type: 'out', lat: br.lat + 0.01, lng: br.lng, wifiSsid: 'x', wifiBssid: br.wifi[0].bssid.toUpperCase() });
  assert.equal(wifi.status, 201); assert.equal(wifi.body.punch.method, 'wifi');
  // nhân viên không đọc được ảnh người khác, đọc được ảnh mình
  assert.equal((await call('GET', '/punches/' + ok.body.punch.id + '/photo', T)).status, 200);
  const other = (await call('GET', '/punches?status=pending', A.token)).body.find((x) => x.employeeId !== e.body.id);
  assert.ok([403, 404].includes((await call('GET', '/punches/' + other.id + '/photo', T)).status));
  assert.equal((await call('GET', '/employees', T)).status, 403);
  // giờ gửi chậm quá xa bị từ chối
  const old = await punch({ type: 'in', lat: br.lat, lng: br.lng, offline: true, clientAt: new Date(Date.now() - 80 * 3600e3).toISOString() });
  assert.equal(old.status, 400);
  const today = await call('GET', '/me/today', T);
  assert.equal(today.body.next, 'done');
  // dọn: cho nghỉ việc → token app bị chặn
  await call('PATCH', '/employees/' + e.body.id, A.token, { status: 'off' });
  await new Promise((r) => setTimeout(r, 50));
});

test('Import Excel: báo lỗi từng dòng, không lưu khi dryRun', async () => {
  const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('a');
  const dp = (await call('GET', '/departments', A.token)).body[1].name;
  ws.addRow(['Mã NV', 'Họ tên', 'SĐT', 'Phòng ban', 'Ngày sinh']);
  ws.addRow(['IMP1', 'Một', '0987000111', dp, '31/02/1999']);
  ws.addRow(['IMP2', 'Hai', '0987000222', 'Không có', '01/01/1999']);
  ws.addRow(['IMP3', 'Ba', '0987000333', dp.toUpperCase(), '01/01/1999']);
  ws.addRow(['IMP3', 'Ba lặp', '0987000334', dp, '']);
  const buf = await wb.xlsx.writeBuffer();
  const f = new FormData(); f.append('file', new Blob([buf]), 'a.xlsx');
  const r = await call('POST', '/employees/import?dryRun=1', A.token, f, true);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.summary, { total: 4, valid: 1, invalid: 3, create: 1, update: 0 });
  assert.match(r.body.rows[0].errors.join(), /Ngày sinh/);
  assert.match(r.body.rows[3].errors.join(), /Trùng mã/);
  const after = (await call('GET', '/employees', A.token)).body;
  assert.ok(!after.some((e) => e.code === 'IMP3'));
});

test('Bảng công tháng + xuất Excel', async () => {
  const month = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
  const t = await call('GET', '/timesheet?month=' + month, A.token);
  assert.equal(t.status, 200); assert.ok(t.body.employees.length > 10);
  assert.ok(t.body.employees.some((e) => e.totals.work > 0));
  const x = await fetch(API + '/timesheet/xlsx?month=' + month, { headers: { authorization: 'Bearer ' + A.token } });
  assert.equal(x.status, 200); assert.match(x.headers.get('content-type'), /spreadsheet/);
  assert.ok((await x.arrayBuffer()).byteLength > 5000);
});

test('Đăng nhập sai nhiều lần bị chặn tạm', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/auth/admin/login', null, { tenantCode: 'MOCLAN', login: 'nobody@x.vn', password: 'sai' });
  assert.equal(last.status, 429);
});

// ================= HỒ SƠ NHÂN SỰ =================
const fsx = require('node:fs'); const pathx = require('node:path');
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const ymdOff = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
function docForm(fields, buf, name, type) { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); if (buf) f.append('file', new Blob([buf], { type }), name); return f; }
let hrEmp; // nhân viên thử riêng cho phần hồ sơ (An Phát)
async function hrEmployee() {
  if (hrEmp) return hrEmp;
  const br = (await call('GET', '/branches', A.token)).body[0]; const dp = (await call('GET', '/departments', A.token)).body[1];
  const r = await call('POST', '/employees', A.token, { code: 'H' + String(Date.now()).slice(-6), name: 'Hồ Sơ Thử', phone: '0933' + String(Date.now()).slice(-6), departmentId: dp.id, branchId: br.id });
  assert.equal(r.status, 201, JSON.stringify(r.body)); return (hrEmp = r.body);
}

test('Giấy tờ: tải PDF/JPG hợp lệ; chặn .exe, giả mime, file > 10 MB', async () => {
  const e = await hrEmployee();
  const pdf = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'hop_dong', title: 'HĐ scan', number: '01/HĐ' }, PDF, 'hợp đồng.pdf', 'application/pdf'), true);
  assert.equal(pdf.status, 201, JSON.stringify(pdf.body)); assert.equal(pdf.body.mime, 'application/pdf'); assert.equal(pdf.body.originalName, 'hợp đồng.pdf');
  const jpg = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'cccd', title: 'CCCD', expiresAt: ymdOff(10) }, JPG, 'cccd.jpg', 'image/jpeg'), true);
  assert.equal(jpg.status, 201); assert.equal(jpg.body.hasFile, true);
  const f = await fetch(API + `/documents/${pdf.body.id}/file?token=` + A.token);
  assert.equal(f.status, 200); assert.match(f.headers.get('content-type'), /pdf/); assert.match(f.headers.get('content-disposition'), /^inline/);
  assert.ok(Buffer.from(await f.arrayBuffer()).equals(PDF));
  const exe = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'khac', title: 'x' }, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'virus.exe', 'application/octet-stream'), true);
  assert.equal(exe.status, 400);
  const fake = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'khac', title: 'x' }, Buffer.from('<script>alert(1)</script>'), 'anh.jpg', 'image/jpeg'), true);
  assert.equal(fake.status, 400);
  const exeAsPdf = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'khac', title: 'x' }, PDF, 'thu.exe', 'application/pdf'), true);
  assert.equal(exeAsPdf.status, 400);
  const big = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'khac', title: 'x' }, Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 + 10)]), 'big.pdf', 'application/pdf'), true);
  assert.equal(big.status, 413);
  const list = (await call('GET', `/employees/${e.id}/documents`, A.token)).body;
  assert.equal(list.length, 2);
  const { rows } = await sys.query(`SELECT count(*)::int n FROM audit_logs WHERE tenant_id = $1 AND action = 'document.create' AND detail->>'code' = $2`, [A.tenant.id, e.code]);
  assert.equal(rows[0].n, 2);
});

test('Giấy tờ: công ty B không xem / tải / xoá được giấy tờ của A, kể cả biết id', async () => {
  const e = await hrEmployee();
  const d = (await call('GET', `/employees/${e.id}/documents`, A.token)).body[0];
  assert.ok([403, 404].includes((await call('GET', `/employees/${e.id}/documents`, B.token)).status));
  assert.ok([403, 404].includes((await call('GET', `/employees/${e.id}/contracts`, B.token)).status));
  assert.ok([403, 404].includes((await call('GET', `/employees/${e.id}/dependents`, B.token)).status));
  assert.ok([403, 404].includes((await fetch(API + `/documents/${d.id}/file?token=` + B.token)).status));
  assert.ok([403, 404].includes((await call('DELETE', `/documents/${d.id}`, B.token)).status));
  assert.ok([403, 404].includes((await call('PATCH', `/documents/${d.id}`, B.token, { title: 'hack' })).status));
  assert.ok([403, 404].includes((await call('POST', `/employees/${e.id}/documents`, B.token, docForm({ type: 'khac', title: 'x' }, PDF, 'a.pdf', 'application/pdf'), true)).status));
  // DB: role app gắn tenant B không thấy dòng nào của A
  const c = new Client({ connectionString: process.env.APP_DATABASE_URL }); await c.connect();
  await c.query('BEGIN'); await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [B.tenant.id]);
  for (const t of ['employee_documents', 'contracts', 'dependents']) { const r = await c.query(`SELECT count(*)::int n FROM ${t} WHERE tenant_id = $1`, [A.tenant.id]); assert.equal(r.rows[0].n, 0, t); }
  await c.query('SAVEPOINT s'); await assert.rejects(c.query(`INSERT INTO contracts (id, tenant_id, employee_id, type, start_date) VALUES (gen_random_uuid(), $1, $2, 'thu_viec', '2026-01-01')`, [A.tenant.id, e.id]), /row-level security/);
  await c.query('ROLLBACK TO SAVEPOINT s'); await assert.rejects(c.query(`INSERT INTO contracts (id, tenant_id, employee_id, type, start_date) VALUES (gen_random_uuid(), $1, $2, 'thu_viec', '2026-01-01')`, [B.tenant.id, e.id]), /foreign key/);
  await c.query('ROLLBACK'); await c.end();
  assert.equal((await call('GET', `/employees/${e.id}/documents`, A.token)).body.length, 2);
});

test('Hồ sơ nhân sự: quản lý bị chặn (403) và không sửa được MST / ngân hàng', async () => {
  const mine = (await call('GET', '/employees', M.token)).body.find((x) => x.role === 'staff');
  for (const p of ['documents', 'contracts', 'dependents']) assert.equal((await call('GET', `/employees/${mine.id}/${p}`, M.token)).status, 403, p);
  assert.equal((await call('POST', `/employees/${mine.id}/contracts`, M.token, { type: 'thu_viec', startDate: ymdOff(0), endDate: ymdOff(60) })).status, 403);
  assert.equal((await call('GET', '/hr/expiring', M.token)).status, 403);
  assert.equal((await call('PATCH', `/employees/${mine.id}`, M.token, { taxCode: '8000000001', bankAccount: '123456' })).status, 403);
  const one = (await call('GET', `/employees/${mine.id}`, M.token)).body;
  assert.ok(!('taxCode' in one) && !('bankAccount' in one), 'quản lý không thấy trường thuế/ngân hàng');
  // admin sửa được, có kiểm tra định dạng, ghi nhật ký
  const e = await hrEmployee();
  assert.equal((await call('PATCH', `/employees/${e.id}`, A.token, { taxCode: '12ab' })).status, 400);
  const ok = await call('PATCH', `/employees/${e.id}`, A.token, { taxCode: '8123456789', siNumber: '7912345678', idNumber: '079095001234', bankName: 'Vietcombank', bankAccount: '1012345678', bankHolder: 'HO SO THU' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.taxCode, '8123456789');
  assert.equal((await call('GET', `/employees/${e.id}`, A.token)).body.bankAccount, '1012345678');
});

test('Hợp đồng + người phụ thuộc + cảnh báo hết hạn', async () => {
  const e = await hrEmployee();
  assert.equal((await call('POST', `/employees/${e.id}/contracts`, A.token, { type: 'xac_dinh', startDate: ymdOff(0) })).status, 400); // có thời hạn phải có ngày kết thúc
  assert.equal((await call('POST', `/employees/${e.id}/contracts`, A.token, { type: 'xac_dinh', startDate: ymdOff(0), endDate: ymdOff(-5) })).status, 400);
  const bDoc = await call('POST', `/employees/${(await call('GET', '/employees', B.token)).body[0].id}/documents`, B.token, docForm({ type: 'khac', title: 'B' }), true);
  assert.equal((await call('POST', `/employees/${e.id}/contracts`, A.token, { type: 'thu_viec', startDate: ymdOff(-50), endDate: ymdOff(-1), documentId: bDoc.body.id })).status, 400); // không gắn giấy tờ công ty khác
  await call('DELETE', `/documents/${bDoc.body.id}`, B.token);
  const doc = (await call('GET', `/employees/${e.id}/documents`, A.token)).body.find((d) => d.type === 'hop_dong');
  const tv = await call('POST', `/employees/${e.id}/contracts`, A.token, { type: 'thu_viec', number: 'TV-1', startDate: ymdOff(-70), endDate: ymdOff(-11) });
  assert.equal(tv.status, 201, JSON.stringify(tv.body));
  const c = await call('POST', `/employees/${e.id}/contracts`, A.token, { type: 'xac_dinh', number: 'XD-1', startDate: ymdOff(-10), endDate: ymdOff(12), documentId: doc.id });
  assert.equal(c.status, 201); assert.equal(c.body.documentId, doc.id);
  let x = (await call('GET', '/hr/expiring?days=30', A.token)).body;
  const hit = x.contracts.find((r) => r.employeeId === e.id);
  assert.ok(hit && hit.id === c.body.id && hit.daysLeft === 12 && !hit.expired, 'hợp đồng mới nhất sắp hết hạn');
  assert.ok(!x.contracts.some((r) => r.id === tv.body.id), 'hợp đồng cũ đã thay thế thì không cảnh báo');
  assert.ok(x.documents.some((d) => d.employeeId === e.id && d.type === 'cccd' && d.daysLeft === 10));
  assert.ok(x.contracts.every((r) => r.daysLeft <= 30) && x.documents.every((r) => r.daysLeft <= 30));
  // đã có CCCD mới hạn xa hơn → bản cũ không còn bị cảnh báo
  const renew = await call('POST', `/employees/${e.id}/documents`, A.token, docForm({ type: 'cccd', title: 'CCCD mới', expiresAt: ymdOff(3650) }), true);
  assert.ok(!(await call('GET', '/hr/expiring?days=30', A.token)).body.documents.some((d) => d.employeeId === e.id));
  await call('DELETE', `/documents/${renew.body.id}`, A.token);
  assert.ok(!(await call('GET', '/hr/expiring?days=30', B.token)).body.contracts.some((r) => r.employeeId === e.id));
  // sửa thành đã hết hạn
  assert.equal((await call('PATCH', `/contracts/${c.body.id}`, A.token, { endDate: ymdOff(-2) })).status, 200);
  x = (await call('GET', '/hr/expiring?days=5', A.token)).body;
  const ex = x.contracts.find((r) => r.id === c.body.id); assert.ok(ex && ex.expired && ex.daysLeft === -2);
  // người phụ thuộc
  assert.equal((await call('POST', `/employees/${e.id}/dependents`, A.token, { name: 'Con', relation: 'con', fromMonth: '2026-05', toMonth: '2026-01' })).status, 400);
  const dep = await call('POST', `/employees/${e.id}/dependents`, A.token, { name: 'Hồ Gia Bảo', relation: 'con', dob: '2020-03-02', fromMonth: '2026-01', taxCode: '' });
  assert.equal(dep.status, 201, JSON.stringify(dep.body)); assert.equal(dep.body.taxCode, null);
  assert.equal((await call('PATCH', `/dependents/${dep.body.id}`, A.token, { toMonth: '2030-12' })).body.toMonth, '2030-12');
  assert.equal((await call('GET', `/employees/${e.id}/dependents`, A.token)).body.length, 1);
  assert.equal((await call('DELETE', `/dependents/${dep.body.id}`, A.token)).status, 200);
  assert.equal((await call('DELETE', `/contracts/${tv.body.id}`, A.token)).status, 200);
  const { rows } = await sys.query(`SELECT action FROM audit_logs WHERE tenant_id = $1 AND detail->>'employee' = $2 ORDER BY at`, [A.tenant.id, e.name]);
  for (const a of ['contract.create', 'contract.update', 'contract.delete', 'dependent.create', 'dependent.update', 'dependent.delete']) assert.ok(rows.some((r) => r.action === a), a);
});

test('Giấy tờ: xoá thì xoá cả file; hợp đồng đang gắn tự bỏ liên kết', async () => {
  const e = await hrEmployee();
  const doc = (await call('GET', `/employees/${e.id}/documents`, A.token)).body.find((d) => d.type === 'hop_dong');
  const { rows } = await sys.query('SELECT file_path FROM employee_documents WHERE id = $1', [doc.id]);
  const abs = pathx.join(process.env.DATA_DIR, 'docs', rows[0].file_path);
  assert.ok(rows[0].file_path.startsWith(A.tenant.id + pathx.sep + e.id + pathx.sep) && fsx.existsSync(abs));
  assert.equal((await call('DELETE', `/documents/${doc.id}`, A.token)).status, 200);
  assert.ok(!fsx.existsSync(abs), 'file đã bị xoá');
  assert.equal((await fetch(API + `/documents/${doc.id}/file?token=` + A.token)).status, 404);
  const cs = (await call('GET', `/employees/${e.id}/contracts`, A.token)).body;
  assert.ok(cs.length === 1 && cs[0].documentId === null);
  await call('PATCH', '/employees/' + e.id, A.token, { status: 'off' });
});

after(async () => { await sys.end(); });
