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

## Lương (chỉ admin công ty; quản lý / nhân viên → 403) — cách tính: [luong.md](luong.md)
- GET /payroll/settings ; POST /payroll/settings `{effectiveFrom, ...tỷ lệ/trần/biểu thuế/giảm trừ/tăng ca/phạt trễ}` (thêm mốc hiệu lực mới) ; DELETE /payroll/settings/:id
- POST /allowance-types ; PATCH /allowance-types/:id ; DELETE /allowance-types/:id — loại phụ cấp `{name, taxable, taxFreeCap?, insurance, prorate}`
- POST /holidays `{date,name}` ; DELETE /holidays/:id — ngày lễ có lương
- GET /employees/:id/salary → `{profiles (lịch sử), allowances, current}` ; POST /employees/:id/salary-profiles `{effectiveFrom, payType: thang|gio, baseSalary, hourlyRate?, insuranceSalary?, insuranceOptOut?, note?}` ; DELETE /salary-profiles/:id
- POST /employees/:id/allowances `{allowanceTypeId, amount, effectiveFrom, effectiveTo?}` ; PATCH/DELETE /employee-allowances/:id
- GET /salary/import/template (xlsx) ; POST /salary/import multipart `file` [+ `dryRun=1`] → xem trước / ghi
- GET /payroll/runs ; POST /payroll/runs `{month:'YYYY-MM'}` (tạo nháp + tính) ; POST /payroll/runs/:id/recompute (chỉ khi nháp)
- GET /payroll/runs/:id → `{id,month,status,totals,settings,items:[item]}` ; GET /payroll/runs/:id/items/:employeeId
- POST /payroll/runs/:id/adjustments `{employeeId, type: thuong|khau_tru|truy_linh|tam_ung, amount, taxable, note}` ; PATCH/DELETE /payroll/adjustments/:id (chỉ khi nháp)
- POST /payroll/runs/:id/lock (nháp → chốt, khoá mọi sửa: 409) ; POST /payroll/runs/:id/unlock `{reason}` (bắt buộc lý do, ghi nhật ký) ; POST /payroll/runs/:id/mark-paid ; DELETE /payroll/runs/:id (chỉ nháp)
- GET /payroll/runs/:id/export/:kind — kind ∈ `tong-hop` (bảng lương), `bao-hiem` (NLĐ + công ty), `thue` (bảng kê TNCN), `chuyen-khoan` (file ngân hàng)
- In phiếu lương: trang web `/payroll/print/?run=<id>[&emp=<employeeId>][&noprint=1]` (dùng GET /payroll/runs/:id; mỗi người 1 trang A5, tự mở hộp thoại in → in giấy hoặc Lưu PDF)
- Cài đặt `staffPayslips` (mặc định `true`): cho nhân viên xem phiếu lương trên app
- item = `{employee, payType, congChuan, congThucTe, luongTheoCong, phuCap, tangCa, thuong, khauTruKhac, gross, bhxh, bhyt, bhtn, bhNld, bhCty, thuNhapChiuThue, giamTruBanThan, soNpt, giamTruNpt, thuNhapTinhThue, thueTncn, tamUng, thucNhan, insurance:{on,why}, attendance, lines:[{group,label,amount,detail}]}` — `lines` là từng dòng diễn giải để HR giải thích cho nhân viên
- Mọi thao tác ghi nhật ký (`payroll.*`, `salary.*`, `allowance.*`, `holiday.*`)

## Tăng ca (admin + quản lý trong phạm vi phòng mình; không tự duyệt cho mình)
- GET /overtime?month=YYYY-MM&status= → danh sách đề nghị tăng ca (tự sinh từ giờ chấm công vượt ca)
- POST /overtime/scan `{month}` — quét lại từ chấm công ; POST /overtime/manual `{employeeId, workDate, minutes, note}`
- POST /overtime/review `{ids:[], action: approve|reject, minutesApproved?, note?}` — tháng đã chốt lương thì không sửa được

## Chấm công — quản trị
- GET /dashboard → `{today, employees, scheduled, onTime, late, notYet:[{id,name,code,color,departmentId,shift}], onLeave:[{id,name,code,color,departmentId,leave}], leavePending, explainPending, pending, week:[{date,on,total}], latest:[punch+employee]}`
- GET /punches?status=pending|done|all&employeeId=&date= → `[punch + employee{id,code,name,departmentId,color}]`
- POST /punches/review `{ids[], action:'approve'|'reject', reason?}` (reject bắt buộc reason) → `{updated, skipped}`
- GET /punches/:id/photo → ảnh jpeg (dùng `?token=` trong <img>)
- GET /timesheet?month=&departmentId= → `{month,dates[],shifts[],employees:[{id,code,name,departmentId,days:[DaySummary&{date,shiftId}],totals{work,lateCount,lateMin,earlyMin,absent,missing,pending}}]}`
- GET /timesheet/day?employeeId=&date= → `{summary, shift, punches:[punch+branch]}`
- GET /timesheet/xlsx?month=&departmentId= (file) — ô ngày dùng ký hiệu chấm công + ký hiệu nghỉ (P, R, KL, Ô, TS, CT, ½P…), cột Nghỉ có lương / Nghỉ KL / Công tác, bảng chú giải tô màu
- GET /audit?before=ISO → `[{id,at,actorName,action,detail}]` (admin)

punch = `{id,employeeId,workDate,type('in'|'out'),at,time('HH:MM'),shiftId,branchId,distanceM,accuracy,lat,lng,wifiSsid,method('gps'|'wifi'|'none'),status('ok'|'pending'|'approved'|'rejected'),note,offline,hasPhoto,reviewReason,reviewedAt}`
DaySummary = `{code, work(0|0.5|1), late(phút), early(phút), inMin, outMin (phút từ 00:00 ngày công), pending, leave?:{cell,part,paid,countsAsWork,name}|null, leavePaid?, leaveUnpaid?, excused?}`; code ∈ ok, late, absent, noout, noin, working, notyet, pending, off, future, extra, leave
(nhãn tiếng Việt + ký hiệu ô: DAY_CODE_LABEL / DAY_CODE_CELL trong packages/shared/src/attendance.ts)

## App nhân viên (staff trở lên)
- GET /me/today → `{serverTime, workDate, shift|null, branch{id,name,lat,lng,radiusM}, next:'in'|'out'|'done', summary, punches[], pending(số), rejected[] (7 ngày)}`
- POST /me/punch multipart: `data` = JSON `{type, lat, lng, accuracy, mocked, wifiSsid, wifiBssid, note?, offline?, clientAt?(ISO)}` + file `photo` (jpeg ≤3MB, bắt buộc)
  → 201 `{punch, message, inZone, distance, wifiMatched}`; 400 code `NEED_REASON` khi ngoài vùng mà chưa có note; 403 khi mocked=true
- GET /me/schedule?from=&days=14 → `[{date, shift|null}]`
- GET /me/month?month= → `{days[], totals, punches[]}`
- GET /me/payslips → `[{runId, month, status: chot|da_tra, thucNhan, gross, paidAt, lockedAt}]` mới nhất trước — **chỉ bảng lương đã chốt / đã trả** (nháp không bao giờ hiện), chỉ của chính người đăng nhập (mã NV lấy từ token; admin/quản lý cũng chỉ thấy phiếu của mình)
- GET /me/payslips/:month (`YYYY-MM`) → `{runId, month, status, company, employee{code,name,title,department,branch,bankName,bankAccount:'•••• 1234'}, payType, insurance, attendance, dependents, congChuan, congThucTe, gross, bhNld, thueTncn, khauTruKhac, tamUng, thucNhan, lines[{group,label,detail,amount}], adjustments[{type,amount,taxable,note}]}` — tháng nháp / không có dòng / công ty khác → 404. Không trả CCCD, MST, số BHXH, lương cơ bản. Công ty tắt cài đặt `staffPayslips` → 403 `{code:'PAYSLIPS_OFF'}`. Không ghi nhật ký (chỉ đọc)

## Nghỉ phép & giải trình — quy tắc: [nghi-phep.md](nghi-phep.md)
Nhân viên (staff trở lên, chỉ dữ liệu của mình):
- GET /me/leave?year= → `{year, today, balance, types[], requests[], explanations[], settings:{explainWindowDays, explainMonthlyLimit, allowNegative}, explainUsedThisMonth}`
- GET /leave/preview?from=&to=&part=full|am|pm → `{dates:[{date,w}], days}` — chỉ ngày có ca, bỏ ngày nghỉ hằng tuần + lễ (quản lý thêm `&employeeId=`)
- POST /me/leave — JSON `{leaveTypeId, fromDate, toDate, part, reason}` hoặc multipart `data`=JSON + `file` (ảnh/PDF ≤ 10 MB; bắt buộc nếu loại `requiresDocument`). 400 khi không đủ phép / vượt tối đa mỗi lần / không có ngày làm việc; 409 trùng ngày
- POST /me/leave/:id/cancel — chờ duyệt: luôn huỷ được; đã duyệt: chỉ trước ngày bắt đầu
- POST /me/explanations `{workDate, type: quen_vao|quen_ra|tre_som|loi_thiet_bi, inTime?, outTime?, reason}` — trong `explainWindowDays` ngày gần nhất, không ngày tương lai, không tháng đã chốt; trùng loại cùng ngày → 409; vượt giới hạn tháng → vẫn tạo, `overLimit: true`
- POST /me/explanations/:id/cancel (chỉ khi chờ duyệt)
- GET /leave/requests/:id/file — file đính kèm (chủ đơn hoặc quản lý trong phạm vi)

Quản lý (phạm vi phòng mình, không tự duyệt cho mình) / admin:
- GET /leave/types (staff) · POST /leave/types · PUT /leave/types/:id · POST /leave/types/defaults (admin)
- GET /leave/settings (manager) · PUT /leave/settings (admin) `{baseDays, carryOver, carryExpiry:'MM-DD', allowNegative, explainWindowDays, explainMonthlyLimit}` (từng phần)
- GET /leave/requests?status=pending|approved|done|all&month=&employeeId=&typeId=&departmentId= → `[request + employee + type, remaining, locked, self]`
- POST /leave/requests — tạo hộ (như /me/leave + `employeeId`, `approve?`)
- POST /leave/review `{ids[], action: approve|reject, reason?}` → `{updated, skipped:[{id,reason}]}` (gửi 1 id bị chặn → 400/403/404/409 rõ lý do)
- POST /leave/requests/:id/cancel — admin/quản lý huỷ cả đơn đã duyệt (trừ tháng đã chốt lương)
- GET /leave/calendar?month=&departmentId= → `{month, days:[{date, holiday, items:[{requestId,status,part,employee,type}]}]}`
- GET /leave/balances?year=&departmentId= → `{year, settings, rows:[{employee, balance}]}`
- POST /leave/balances/:employeeId/adjust `{year, days(±, bước 0,5), reason}` (admin)
- GET /leave/employees/:id?year= → `{employee, year, balance, requests[], adjustments[], explanations[]}`
- GET /explanations?status=pending|done|all&month= → `[explanation + employee, self, punches:[{type,time,source,status}]]`
- POST /explanations/review `{ids[], action, reason?}` — duyệt quên chấm / lỗi thiết bị tạo lần chấm mới `source:'giai_trinh'` (không sửa lần chấm gốc)

balance = `{year, entitlement, base, seniority, months, prorated, carried, carriedUsable, carriedExpired, carryExpiry, adjustments, used, pending, remaining}`
request = `{id, employeeId, leaveTypeId, fromDate, toDate, part, partLabel, days, dates:[{date,w}], reason, status: pending|approved|rejected|cancelled, hasFile, mime, originalName, reviewedBy, reviewedAt, reviewReason, cancelledAt, createdAt, type?}`
explanation = `{id, employeeId, workDate, type, typeLabel, inTime, outTime, reason, status, overLimit, punchIds[], reviewedBy, reviewedAt, reviewReason, createdAt}`
Mọi thao tác ghi nhật ký (`leave.*`, `leave_type.*`, `explanation.*`). Đơn/giải trình chạm tháng đã chốt lương → 409.
