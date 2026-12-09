# API Chấm Công (NestJS) — tham chiếu cho web/app

Base: `/api` (dev: http://127.0.0.1:8099/api). Auth: header `Authorization: Bearer <token>` (riêng ảnh/Excel có thể dùng `?token=`).
Lỗi: `{ statusCode, message }` (message tiếng Việt, hiển thị thẳng cho người dùng). 401 → về màn đăng nhập.
Ngày: chuỗi `YYYY-MM-DD` (giờ VN); tháng `YYYY-MM`; giờ ca `HH:MM`. Vai trò: `admin` > `manager` > `staff`. Chủ hệ thống = kind `owner`.

## Đăng nhập
- POST /auth/admin/login `{tenantCode, login (SĐT|email|mã NV), password}` → `{token, user{id,name,role,code}, tenant{id,code,name}}` (chỉ admin/manager)
- POST /auth/app/activate `{tenantCode, phone, activationCode(6 số), newPassword}` → như trên (lần đầu dùng app)
- POST /auth/app/login `{tenantCode, phone, password}` → như trên
- POST /auth/owner/login `{email, password}` → `{token, user}`
- GET /auth/me → `{kind:'emp', tenant{id,code,name,plan}, user{id,code,name,role,title,departmentId,branchId,color}}` | `{kind:'owner',name}`
- POST /auth/password `{oldPassword,newPassword}`

## Chủ hệ thống (owner)
- GET /owner/tenants → `[{id,code,name,plan,status('active'|'locked'),contactName,contactPhone,createdAt,employees}]`
- POST /owner/tenants `{name,code,plan('trial'|'standard'|'business'),adminName,adminPhone,adminEmail?}` → `{tenant, admin{name,phone,login,tempPassword,activationCode}}`
- PATCH /owner/tenants/:id `{status?,plan?,name?}`

## Tổ chức (manager xem; admin sửa)
- GET /departments → `[{id,name,parentId,headId,sortOrder,employees}]` ; POST/PATCH/DELETE /departments(/:id) `{name,parentId?,headId?}`
- GET /branches → `[{id,name,address,lat,lng,radiusM,wifi:[{ssid,bssid}],employees}]` ; POST/PATCH/DELETE `{name,address,lat,lng,radiusM,wifi}`
- GET /shifts → `[{id,code,name,start,end,breakMin,graceMin,overnight,color}]` ; POST/PATCH `{code,name,start,end,breakMin,graceMin,color}` ; DELETE = lưu trữ
- GET /schedule?from=YYYY-MM-DD&days=7&departmentId= → `{dates[], employees:[{id,code,name,departmentId,defaultShiftId,daysOff,days:[{shiftId|null, manual:bool}]}]}`
- PUT /schedule `{items:[{employeeId,date,shiftId|null}]}` (null = nghỉ) ; POST /schedule/reset `{employeeIds,from,to}` (về ca mặc định)

## Nhân viên
- GET /employees?status=active|off → `[{id,code,name,gender,dob,phone,email,departmentId,branchId,title,joinedAt,status,role,appActivatedAt,defaultShiftId,daysOff,color}]` (manager: chỉ phòng mình + con)
- GET /employees/:id (admin thấy thêm activationCode)
- POST /employees (admin) `{code,name,gender('Nam'|'Nữ'),dob?,phone,email?,departmentId,branchId,title,joinedAt?,status,role,defaultShiftId?,daysOff:number[] (0=CN)}` → kèm `activationCode`
- PATCH /employees/:id (admin) một phần các trường trên
- POST /employees/:id/reset-app → `{activationCode}` ; POST /employees/:id/web-password → `{password, login}` (chỉ admin/manager)
- GET /employees/export/xlsx ; GET /employees/import/template (file)
- POST /employees/import?dryRun=1|0 multipart `file` → dryRun: `{summary{total,valid,invalid,create,update}, rows:[{row,code,name,phone,errors[],action,raw}]}`; dryRun=0: `{summary, saved:true}`

## Chấm công — quản trị
- GET /dashboard → `{today, employees, scheduled, onTime, late, notYet:[{id,name,code,color,departmentId,shift}], pending, week:[{date,on,total}], latest:[punch+employee]}`
- GET /punches?status=pending|done|all&employeeId=&date= → `[punch + employee{id,code,name,departmentId,color}]`
- POST /punches/review `{ids[], action:'approve'|'reject', reason?}` (reject bắt buộc reason) → `{updated, skipped}`
- GET /punches/:id/photo → ảnh jpeg (dùng `?token=` trong <img>)
- GET /timesheet?month=&departmentId= → `{month,dates[],shifts[],employees:[{id,code,name,departmentId,days:[DaySummary&{date,shiftId}],totals{work,lateCount,lateMin,earlyMin,absent,missing,pending}}]}`
- GET /timesheet/day?employeeId=&date= → `{summary, shift, punches:[punch+branch]}`
- GET /timesheet/xlsx?month=&departmentId= (file)
- GET /audit?before=ISO → `[{id,at,actorName,action,detail}]` (admin)

punch = `{id,employeeId,workDate,type('in'|'out'),at,time('HH:MM'),shiftId,branchId,distanceM,accuracy,lat,lng,wifiSsid,method('gps'|'wifi'|'none'),status('ok'|'pending'|'approved'|'rejected'),note,offline,hasPhoto,reviewReason,reviewedAt}`
DaySummary = `{code, work(0|0.5|1), late(phút), early(phút), inMin, outMin (phút từ 00:00 ngày công), pending}`; code ∈ ok, late, absent, noout, noin, working, notyet, pending, off, future, extra
(nhãn tiếng Việt + ký hiệu ô: DAY_CODE_LABEL / DAY_CODE_CELL trong packages/shared/src/attendance.ts)

## App nhân viên (staff trở lên)
- GET /me/today → `{serverTime, workDate, shift|null, branch{id,name,lat,lng,radiusM}, next:'in'|'out'|'done', summary, punches[], pending(số), rejected[] (7 ngày)}`
- POST /me/punch multipart: `data` = JSON `{type, lat, lng, accuracy, mocked, wifiSsid, wifiBssid, note?, offline?, clientAt?(ISO)}` + file `photo` (jpeg ≤3MB, bắt buộc)
  → 201 `{punch, message, inZone, distance, wifiMatched}`; 400 code `NEED_REASON` khi ngoài vùng mà chưa có note; 403 khi mocked=true
- GET /me/schedule?from=&days=14 → `[{date, shift|null}]`
- GET /me/month?month= → `{days[], totals, punches[]}`
