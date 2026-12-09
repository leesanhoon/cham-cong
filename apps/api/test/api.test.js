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

after(async () => { await sys.end(); });
