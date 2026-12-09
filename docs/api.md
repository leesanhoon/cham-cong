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
- GET /employees/:id (admin thấy thêm activationCode + `idNumber,taxCode,siNumber,bankName,bankAccount,bankHolder`)
- POST /employees (admin) `{code,name,gender('Nam'|'Nữ'),dob?,phone,email?,departmentId,branchId,title,joinedAt?,status,role,defaultShiftId?,daysOff:number[] (0=CN)}` → kèm `activationCode`
- PATCH /employees/:id (admin) một phần các trường trên; admin gửi thêm được `idNumber` (CCCD 12 số / CMND 9), `taxCode` (MST 10/12 số hoặc 10-3), `siNumber` (sổ BHXH 10 số), `bankName`, `bankAccount`, `bankHolder` ('' = xoá). Người không phải admin gửi các trường này → 403
- POST /employees/:id/reset-app → `{activationCode}` ; POST /employees/:id/web-password → `{password, login}` (chỉ admin/manager)
- GET /employees/export/xlsx ; GET /employees/import/template (file). Admin: thêm cột MST, Số sổ BHXH, CCCD, Ngân hàng, Số tài khoản, Chủ tài khoản (khi nhập: tuỳ chọn, ô trống = giữ nguyên)
- POST /employees/import?dryRun=1|0 multipart `file` → dryRun: `{summary{total,valid,invalid,create,update}, rows:[{row,code,name,phone,errors[],action,raw}]}`; dryRun=0: `{summary, saved:true}`

## Hồ sơ nhân sự (chỉ admin công ty; quản lý / nhân viên → 403)
- GET /employees/:id/documents → `[doc]` ; POST /employees/:id/documents multipart: trường `type,title,number?,issuedAt?,expiresAt?,note?` + file `file` (tuỳ chọn; PDF/JPG/PNG/WEBP nhận diện theo magic bytes + đuôi file, ≤ 10 MB → 400/413)
- PATCH /documents/:id (chỉ thông tin, không thay file) ; DELETE /documents/:id (xoá cả file; hợp đồng/người phụ thuộc đang gắn → bỏ liên kết)
- GET /documents/:id/file[?download=1] → file gốc, `Content-Disposition: inline|attachment` kèm tên gốc (dùng `?token=` khi mở tab mới / <img>). Lưu ở `DATA_DIR/docs/{tenantId}/{employeeId}/{docId}.{ext}`
- GET /employees/:id/contracts ; POST /employees/:id/contracts `{type,number?,startDate,endDate?,note?,documentId?}` ; PATCH /contracts/:id ; DELETE /contracts/:id
  (loại khác `khong_xac_dinh` bắt buộc endDate ≥ startDate; documentId phải là giấy tờ của chính nhân viên đó)
- GET /employees/:id/dependents ; POST /employees/:id/dependents `{name,relation,dob?,taxCode?,idNumber?,fromMonth:'YYYY-MM',toMonth?,note?,documentId?}` ; PATCH /dependents/:id ; DELETE /dependents/:id
- GET /hr/expiring?days=30 (1–365) → `{today, days, contracts:[contract+{employee,daysLeft,expired}], documents:[doc+{employee,daysLeft,expired}]}` — chỉ nhân viên đang làm; hợp đồng: bản mới nhất mỗi người; giấy tờ: mỗi loại lấy bản có hạn xa nhất; gồm cả mục đã quá hạn (daysLeft < 0)
- Mọi thao tác thêm/sửa/xoá ghi nhật ký (`document.*`, `contract.*`, `dependent.*`)

doc = `{id,employeeId,type,title,number,issuedAt,expiresAt,note,hasFile,mime,size,originalName,createdAt}`; type ∈ cccd, hop_dong, bang_cap, suc_khoe, so_bhxh, so_yeu_ly_lich, khac
contract = `{id,employeeId,type,number,startDate,endDate,note,documentId,createdAt}`; type ∈ thu_viec, xac_dinh, khong_xac_dinh, thoi_vu
dependent = `{id,employeeId,name,relation,dob,taxCode,idNumber,fromMonth,toMonth,note,documentId}`; relation ∈ con, vo_chong, cha_me, khac (nhãn tiếng Việt: DOC_TYPE_LABEL / CONTRACT_TYPE_LABEL / RELATION_LABEL trong packages/shared)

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
