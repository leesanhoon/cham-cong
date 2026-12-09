# Chấm Công — phần mềm chấm công cho nhiều công ty (SaaS)

Thay bảng Excel chấm công bằng: **app điện thoại** để nhân viên chấm vào/ra (GPS hoặc wifi công ty + ảnh chụp), và **web quản trị** để HR/quản lý xếp ca, duyệt, xem bảng công tháng và xuất Excel.
Một hệ thống phục vụ nhiều công ty; dữ liệu mỗi công ty tách biệt hoàn toàn.

- Bản chạy thử (dữ liệu mẫu): https://chamcong-app.tanninh.id.vn
- Bản mẫu giao diện ban đầu (chỉ bấm thử, dữ liệu giả trong trình duyệt): https://chamcong.tanninh.id.vn — mã nguồn `prototype/`
- Yêu cầu nghiệp vụ: [docs/yeu-cau-ban-dau.md](docs/yeu-cau-ban-dau.md) · Danh sách API: [docs/api.md](docs/api.md)

## Tình trạng

| Phần | Thư mục | Trạng thái |
|---|---|---|
| Máy chủ API (NestJS + Prisma + PostgreSQL) | `apps/api` | ✅ chạy, 31 bài kiểm thử đạt |
| Web quản trị (Next.js, xuất tĩnh) | `apps/web` | ✅ chạy, đã kiểm trên trình duyệt |
| App nhân viên (Expo SDK 54 / React Native) | `apps/mobile` | ✅ bản web chạy ở `/app`, đã kiểm trên trình duyệt (chấm trong vùng, ngoài vùng → chờ duyệt, mất mạng → lưu tạm rồi tự gửi). Bản Android (APK) tải ở /download/; iPhone dùng bản web thêm vào Màn hình chính |
| Code dùng chung (kiểu dữ liệu, kiểm tra đầu vào, tính công) | `packages/shared` | ✅ |

## Tính năng

- **Nhiều công ty:** chủ hệ thống tạo công ty, cấp tài khoản admin, chọn gói, khoá/mở công ty (khoá là chặn ngay cả người đang đăng nhập).
- **Tổ chức:** phòng ban nhiều cấp, chi nhánh có toạ độ + bán kính cho phép + danh sách wifi công ty.
- **Nhân viên:** thêm/sửa, nhập hàng loạt từ Excel (xem trước, báo lỗi từng dòng), xuất Excel, cấp mã kích hoạt app 6 số.
- **Hồ sơ nhân sự (admin):** giấy tờ có file scan (CCCD, hợp đồng, bằng cấp, giấy khám sức khoẻ, sổ BHXH… — PDF/ảnh ≤ 10 MB, xem/tải ngay trên web), hợp đồng lao động (thử việc / xác định / không xác định / thời vụ, gắn file scan), người phụ thuộc giảm trừ gia cảnh theo tháng, MST · số sổ BHXH · CCCD · tài khoản ngân hàng (xuất/nhập Excel). Trang Tổng quan cảnh báo hợp đồng / giấy tờ sắp hết hạn trong 30 ngày hoặc đã quá hạn. Quản lý không thấy các phần này.
- **Tính lương (admin):** hồ sơ lương có lịch sử (lương tháng hoặc lương giờ, lương đóng BH), phụ cấp theo loại (chịu thuế / miễn thuế có trần / tính BH / chia theo công). Công chuẩn theo lịch ca từng người; công thực tế lấy từ bảng công; ngày lễ có lương. Tăng ca tự lấy từ giờ chấm vượt ca, quản lý duyệt (150% / 200% / 300%, phần chênh miễn thuế). BHXH 8% · BHYT 1,5% · BHTN 1% (công ty 21,5%) có trần theo lương cơ sở và lương tối thiểu vùng của chi nhánh; thuế TNCN biểu 5 bậc 2026, giảm trừ 15,5 tr + 6,2 tr/người phụ thuộc. Bảng lương Nháp → Chốt (khoá, mở lại phải ghi lý do) → Đã trả; thưởng / khấu trừ / tạm ứng từng người; chi tiết từng dòng tính. Xuất Excel: bảng lương, bảng kê bảo hiểm, bảng kê thuế TNCN, file chuyển khoản. Mọi mức luật sửa được trong **Cài đặt lương** theo ngày hiệu lực. Cách tính + nguồn luật: [docs/luong.md](docs/luong.md).
- **Phiếu lương:** nhân viên xem phiếu lương của chính mình trên app (tab **Lương**, chỉ tháng đã chốt/đã trả, số tiền ẩn mặc định); admin in phiếu lương A5 cho cả bảng hoặc từng người (in giấy / lưu PDF), thực nhận bằng chữ, ô ký nhận. Bật/tắt trong Cài đặt lương.
- **Ca làm & xếp ca:** ca có giờ vào/ra, giờ nghỉ, số phút cho phép trễ; hỗ trợ ca qua đêm; lịch tuần bấm từng ô hoặc áp hàng loạt.
- **Chấm công:** bắt buộc ảnh chụp. Hợp lệ khi trong bán kính chi nhánh (GPS) hoặc đang bắt wifi công ty. Ngoài vùng → phải ghi lý do và chờ quản lý duyệt. Ứng dụng giả vị trí bị chặn. Mất mạng thì app lưu tạm và gửi sau (tối đa 72 giờ).
- **Duyệt chấm công:** xem ảnh, khoảng cách, bản đồ, lý do; duyệt/từ chối (từ chối bắt buộc ghi lý do); không tự duyệt cho mình.
- **Nghỉ phép & giải trình:** số ngày phép năm theo BLLĐ 2019 (12 ngày + 1 ngày mỗi 5 năm thâm niên, năm đầu tính theo tháng làm việc theo NĐ 145/2020 Điều 66), chuyển phép sang năm sau có hạn dùng, điều chỉnh tay có lý do. Loại nghỉ sửa được (phép năm, việc riêng có lương Điều 115, không lương, ốm, thai sản, công tác). Nhân viên xin nghỉ cả ngày / nửa buổi trên app (kèm ảnh giấy tờ), xem số phép còn lại, huỷ đơn; giải trình quên chấm / trễ / về sớm ngay từ ngày có vấn đề trong tab Công tháng. Quản lý duyệt hàng loạt trên web, lịch nghỉ tháng; nghỉ hiện trên bảng công (P, ½P, KL…), tổng quan và tự vào bảng lương. Quy tắc + nguồn luật: [docs/nghi-phep.md](docs/nghi-phep.md).
- **Bảng công tháng:** tự tính đủ công, trễ, về sớm, vắng, thiếu chấm; bấm từng ô xem chi tiết + ảnh; xuất Excel 2 sheet (bảng công có ký hiệu nghỉ, cột nghỉ có lương / không lương / công tác và chú giải + chi tiết từng lần chấm).
- **Nhật ký thay đổi:** ai sửa gì, lúc nào (chỉ thêm, không sửa/xoá được).
- **Phân quyền:** chủ hệ thống · admin công ty · quản lý (chỉ thấy phòng mình và phòng con) · nhân viên (chỉ dùng app).

## Dữ liệu các công ty được tách thế nào

Chặn 2 lớp, để một lỗi code cũng không làm lộ dữ liệu sang công ty khác:

1. **Trong code:** mã công ty lấy từ phiên đăng nhập, không lấy từ dữ liệu người dùng gửi lên.
2. **Trong database (PostgreSQL Row-Level Security):** máy chủ kết nối bằng tài khoản `chamcong_app` bị giới hạn. Mỗi yêu cầu chạy trong một giao dịch đã gắn `app.tenant_id`; database chỉ trả và chỉ cho ghi các dòng của đúng công ty đó. Quên gắn thì không thấy dòng nào. Khoá ngoại kép `(id, tenant_id)` ngăn gắn nhân viên vào phòng ban/chi nhánh của công ty khác.

Chi tiết: `apps/api/prisma/migrations/0002_rls/migration.sql`, `apps/api/src/prisma.service.ts`. Bài kiểm thử trong `apps/api/test/api.test.js` thử đọc/sửa/duyệt/xem ảnh chéo công ty và kiểm tra đều bị chặn.

## Chạy trên máy

Cần: Node.js ≥ 20, pnpm 10, Docker.

```bash
# 1. Database PostgreSQL 17
docker run -d --name chamcong-pg -p 127.0.0.1:5433:5432 \
  -e POSTGRES_USER=chamcong_owner -e POSTGRES_PASSWORD=<mật-khẩu> -e POSTGRES_DB=chamcong \
  -v chamcong-pgdata:/var/lib/postgresql/data postgres:17
docker exec chamcong-pg psql -U chamcong_owner -d chamcong \
  -c "CREATE ROLE chamcong_app LOGIN PASSWORD '<mật-khẩu-app>' NOSUPERUSER NOBYPASSRLS;" \
  -c "CREATE DATABASE chamcong_test;"

# 2. Biến môi trường: .secrets/api.env (thư mục .secrets/ không đưa lên git)
DATABASE_URL=postgresql://chamcong_owner:<mật-khẩu>@127.0.0.1:5433/chamcong
APP_DATABASE_URL=postgresql://chamcong_app:<mật-khẩu-app>@127.0.0.1:5433/chamcong
JWT_SECRET=<chuỗi ngẫu nhiên, vd: openssl rand -hex 32>
PORT=8099

# 3. Cài và build
pnpm install
pnpm build:shared
cd apps/api && set -a && . ../../.secrets/api.env && set +a
npx prisma generate && npx prisma migrate deploy
pnpm build && pnpm seed          # seed: tạo 3 công ty mẫu + ~5 tuần chấm công + ảnh minh hoạ
cd ../.. && pnpm build:web       # xuất web tĩnh ra apps/web/out

# 4. Chạy (API + web quản trị cùng một cổng)
cd apps/api && pnpm start        # http://127.0.0.1:8099  (API ở /api)
```

Máy chủ tự phục vụ web quản trị ở `/` nếu có `apps/web/out`, và app nhân viên bản web ở `/app` nếu có `apps/mobile/dist`.
Ảnh chấm công lưu ở `DATA_DIR` (mặc định `apps/api/data/`, không đưa lên git).

**Sửa giao diện web có tải lại nóng:** `NEXT_PUBLIC_API=http://127.0.0.1:8099/api pnpm --filter @cc/web dev` → http://127.0.0.1:3100

### App nhân viên

```bash
cd apps/mobile
npx expo export -p web     # xuất bản web ra apps/mobile/dist → API phục vụ ở /app (khởi động lại API nếu trước đó chưa có dist)
npx expo start --web       # sửa giao diện có tải lại nóng (gọi API theo EXPO_PUBLIC_API_URL, vd http://127.0.0.1:8099/api)
npx tsc --noEmit           # kiểm tra kiểu
```

- Đăng nhập: mã công ty + SĐT + mật khẩu (dữ liệu mẫu: `demo1234`), hoặc tab “Kích hoạt lần đầu” với mã 6 số do HR cấp.
- Chấm công: lấy GPS (chặn app giả vị trí), đọc wifi (chỉ trên điện thoại), chụp ảnh camera trước, nén ~480px rồi gửi `POST /api/me/punch`. Ngoài bán kính chi nhánh thì phải ghi lý do → “chờ duyệt” ở trang Duyệt chấm công.
- Mất mạng: lần chấm lưu trên máy (kèm giờ bấm) và tự gửi khi có mạng lại; máy chủ nhận trễ tối đa 72 giờ.
- Bản web dùng API cùng máy chủ (`/api`); bản điện thoại dùng `EXPO_PUBLIC_API_URL`, mặc định `https://chamcong-app.tanninh.id.vn/api`.

**Kiểm thử:** `pnpm test`. Chạy trên database riêng `chamcong_test` và một API tạm ở cổng ngẫu nhiên, không đụng dữ liệu đang dùng.

### Tài khoản mẫu (sau khi seed)

Mật khẩu chung `demo1234` (đổi bằng biến `DEMO_PASSWORD` khi seed):

| Vai trò | Mã công ty | Đăng nhập |
|---|---|---|
| Admin công ty An Phát (46 người, có ca đêm kho) | `ANPHAT` | `0966622483` |
| Quản lý An Phát | `ANPHAT` | `0358082262` |
| Admin chuỗi cà phê Mộc Lan (3 chi nhánh) | `MOCLAN` | `0777893660` |
| Admin xưởng in Hoà Bình | `HOABINH` | `0386853694` |
| Chủ hệ thống (trang `/owner/`) | — | `owner@chamcong.vn` |

Mật khẩu chủ hệ thống đặt bằng `OWNER_PASSWORD` khi seed. Trên bản chạy thử công khai, mật khẩu này đã được đổi và không ghi ở đây.

## Cấu trúc thư mục

```
apps/
  api/        NestJS: src/*.controller.ts (API), prisma/ (schema + migration RLS), test/
  web/        Next.js App Router, output: 'export' — app/(admin)/* là các trang quản trị
  mobile/     Expo Router: src/app/ (màn hình), src/lib/ (API, đăng nhập, hàng đợi offline, GPS/wifi/ảnh)
packages/
  shared/     zod schema, hàm giờ VN (UTC+7), tính công 1 ngày (summarizeDay)
prototype/    bản mẫu HTML/JS tĩnh đã được duyệt giao diện
docs/         yêu cầu + danh sách API
```

## Sao lưu

Tự động mỗi đêm 01:30: CSDL + ảnh/giấy tờ, mã hoá AES-256, giữ 14 bản trên máy + 7 bản trên Google Drive; Chủ nhật tự khôi phục thử. Chi tiết + cách khôi phục: [docs/sao-luu.md](docs/sao-luu.md).

## Ghi chú kỹ thuật

- Giờ chấm lấy theo **giờ máy chủ**, không tin giờ trên điện thoại. Chỉ lần chấm gửi chậm do mất mạng mới dùng giờ bấm trên máy, giới hạn 72 giờ.
- Ca qua đêm (vd 22:00–06:00) tính công cho ngày bắt đầu ca.
- Đăng nhập sai 10 lần trong 15 phút thì tạm khoá tài khoản đó.
- File giấy tờ lưu ở `DATA_DIR/docs/{công ty}/{nhân viên}/`, kiểm tra loại file theo nội dung (magic bytes) chứ không tin tên/mime; tải file đi qua RLS như dữ liệu khác. Thêm dữ liệu mẫu hồ sơ nhân sự vào DB đang chạy (không xoá gì, chạy lại không tạo trùng): `DATA_DIR=apps/api/data node apps/api/dist/seed-hr.js`.
- Quyền người dùng đọc lại từ database ở mỗi yêu cầu (cache 30 giây), nên hạ quyền, cho nghỉ việc hay khoá công ty có hiệu lực gần như ngay.
