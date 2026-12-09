# Phần mềm chấm công đa công ty (SaaS) — Yêu cầu ban đầu

Ngày chốt: 09/12/2026 · Người chốt: Hoon · Cách làm: **A — TypeScript monorepo**

## 1. Mục tiêu

Thay bảng Excel chấm công hiện tại bằng phần mềm. Đây là sản phẩm **bán/cho thuê cho nhiều công ty** (SaaS); công ty của Hoon là khách hàng đầu tiên.
Mỗi khách hàng (gọi là "công ty" — tenant) dùng chung một hệ thống nhưng dữ liệu tách riêng hoàn toàn.
Quy mô mỗi công ty khách: dưới 100 nhân viên.

## 2. Người dùng và vai trò

| Vai trò | Ai | Được làm gì |
|---|---|---|
| Chủ hệ thống | Hoon | Tạo/khoá công ty khách, xem số người dùng, gói dịch vụ. **Không** xem dữ liệu chấm công của khách trừ khi khách cấp quyền hỗ trợ. |
| Admin công ty | HR/kế toán của khách | Toàn quyền trong công ty mình: nhân viên, phòng ban, chi nhánh, ca, bảng công, nhập Excel. |
| Quản lý | Trưởng phòng | Xem và duyệt chấm công ngoài vùng của nhân viên phòng mình, xếp ca cho phòng. |
| Nhân viên | Mọi người | Chấm công bằng app, xem lịch ca, lịch sử công của mình. |

## 3. Chức năng bản đầu (MVP)

### 3.1 Đa công ty (multi-tenant)
- Mọi bảng dữ liệu có cột `tenant_id`.
- Chặn 2 lớp: (1) code backend luôn lọc theo công ty của người đăng nhập; (2) Postgres Row Level Security — database tự từ chối đọc/ghi sai công ty kể cả khi code có lỗi.
- Đăng nhập: mã công ty + SĐT/email + mật khẩu. Mỗi công ty có mã riêng (vd. `TANNINH`).
- Ảnh chấm công lưu theo thư mục riêng từng công ty.

### 3.2 Hồ sơ nhân viên
- Mã NV, họ tên, SĐT, email, giới tính, ngày sinh, CCCD (tuỳ chọn), chức vụ, phòng ban, chi nhánh, ngày vào làm, trạng thái (đang làm / nghỉ việc).
- Tìm kiếm, lọc theo phòng ban / chi nhánh / trạng thái.
- Gửi lời mời cài app (SMS/Zalo link) — bản đầu: hiện mã kích hoạt.

### 3.3 Phòng ban và chi nhánh
- Phòng ban dạng cây cha/con, có trưởng phòng.
- Chi nhánh: địa chỉ, toạ độ GPS, bán kính cho phép (mặc định 100 m), danh sách wifi công ty (tên + BSSID).

### 3.4 Ca làm việc và xếp ca
- Ca: tên, giờ vào, giờ ra, nghỉ giữa ca, số phút được phép trễ/về sớm, ca qua đêm.
- Xếp ca theo tuần: cho từng người hoặc cả phòng; sao chép tuần trước.

### 3.5 Chấm công trên app
- Bấm "Vào ca" / "Ra ca" → app lấy GPS + wifi đang kết nối → so với chi nhánh → bắt buộc chụp ảnh selfie (camera trước, không chọn ảnh có sẵn).
- Trong vùng: ghi nhận ngay. Ngoài vùng: lưu với trạng thái **chờ duyệt**, quản lý duyệt/từ chối.
- Chống gian lận cơ bản: phát hiện vị trí giả (mock location trên Android), lưu giờ của máy chủ chứ không dùng giờ điện thoại.
- App lưu tạm khi mất mạng, gửi lại khi có mạng (giữ giờ bấm gốc, đánh dấu "gửi chậm").

### 3.6 Bảng công tháng
- Tự tính: giờ vào/ra, số phút trễ, về sớm, thiếu công, ngày công.
- Xem chi tiết từng lần chấm: ảnh, vị trí trên bản đồ, wifi, khoảng cách.
- Xuất Excel bảng công (vì khách vẫn quen làm lương trên Excel).

### 3.7 Nhập từ Excel
- Tải file mẫu → điền → tải lên → **xem trước, báo lỗi từng dòng** (trùng mã, SĐT sai, phòng ban không tồn tại) → chỉ lưu các dòng hợp lệ.

### 3.8 Nhật ký thay đổi
- Ai sửa gì, lúc nào, giá trị cũ → mới (hồ sơ, ca, duyệt công).

## 4. Để sau (chưa làm bản đầu)
- Đơn xin nghỉ / đi trễ / tăng ca có duyệt
- Tính lương, BHXH, thuế TNCN
- Kéo dữ liệu máy chấm công vân tay / khuôn mặt
- Nhận diện khuôn mặt tự động trên ảnh selfie
- Gói cước, dùng thử, thanh toán tự động cho khách SaaS

## 5. Công nghệ (cách A)
- Monorepo TypeScript (pnpm workspace):
  - `apps/api` — NestJS + Prisma + PostgreSQL (RLS)
  - `apps/web` — Next.js: web quản trị công ty + trang chủ hệ thống
  - `apps/mobile` — Expo React Native (Android + iOS)
  - `packages/shared` — kiểu dữ liệu và luật kiểm tra (zod) dùng chung
- Ảnh: lưu ổ đĩa/S3-compatible, chia thư mục theo `tenant_id`.

## 6. Thứ tự làm
1. Tài liệu này ✅
2. Bản mẫu bấm thử (dữ liệu giả): trang chủ hệ thống, web quản trị, app nhân viên trong khung điện thoại → Hoon duyệt
3. Backend + database thật (multi-tenant, RLS, test chặn chéo công ty)
4. Web quản trị thật
5. App điện thoại thật → chạy thử với công ty của Hoon
