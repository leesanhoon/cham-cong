# Nghỉ phép & giải trình chấm công

Tài liệu cho HR / quản lý / người triển khai. Mã nguồn tính toán: `packages/shared/src/leave.ts` (hàm thuần, có test), `packages/shared/src/attendance.ts` (`applyDayExtras`), `apps/api/src/leave.logic.ts`, `apps/api/src/leave.controller.ts`.

## Căn cứ pháp lý (đã đối chiếu văn bản gốc)

| Văn bản | Nội dung dùng trong hệ thống |
|---|---|
| **Bộ luật Lao động 2019 (45/2019/QH14) – Điều 113** “Nghỉ hằng năm” | Khoản 1: làm đủ 12 tháng được nghỉ hằng năm hưởng nguyên lương — a) **12 ngày** làm việc điều kiện bình thường; b) 14 ngày (chưa thành niên, khuyết tật, nặng nhọc độc hại nguy hiểm); c) 16 ngày (đặc biệt nặng nhọc…). Khoản 2: làm **chưa đủ 12 tháng** thì số ngày nghỉ theo tỷ lệ số tháng làm việc. Khoản 3: thôi việc mà chưa nghỉ hết thì được thanh toán tiền lương những ngày chưa nghỉ. Khoản 4: có thể nghỉ nhiều lần hoặc **nghỉ gộp tối đa 03 năm một lần** (theo thoả thuận). |
| **BLLĐ 2019 – Điều 114** “Ngày nghỉ hằng năm tăng thêm theo thâm niên” | Cứ **đủ 05 năm** làm việc cho một người sử dụng lao động thì được **thêm 01 ngày**. |
| **BLLĐ 2019 – Điều 115** “Nghỉ việc riêng, nghỉ không hưởng lương” | Khoản 1 (hưởng nguyên lương, phải báo): a) bản thân **kết hôn 03 ngày**; b) con đẻ/con nuôi kết hôn **01 ngày**; c) cha mẹ đẻ/nuôi (cả bên vợ hoặc chồng), vợ hoặc chồng, con đẻ/con nuôi chết **03 ngày**. Khoản 2: **nghỉ không lương 01 ngày** khi ông bà, anh chị em ruột chết; cha hoặc mẹ kết hôn; anh chị em ruột kết hôn. Khoản 3: thoả thuận nghỉ không lương khác. |
| **Nghị định 145/2020/NĐ-CP – Điều 66** “Cách tính ngày nghỉ hằng năm trong một số trường hợp đặc biệt” | Khoản 1: làm chưa đủ 12 tháng → **(số ngày nghỉ hằng năm + ngày tăng thêm theo thâm niên) ÷ 12 × số tháng làm việc thực tế trong năm**. Khoản 2: tháng làm chưa đủ, nếu ngày làm việc + ngày nghỉ có lương **≥ 50%** số ngày làm việc bình thường của tháng thì tháng đó **tính là 01 tháng**. |

Nguồn đối chiếu: Công báo Chính phủ (NĐ 145/2020, congbaocdn.chinhphu.vn), văn bản BLLĐ 2019 (Chương VII), giải đáp của Bộ LĐ-TB&XH trên baochinhphu.vn (01/12/2022) về Điều 66 — trong đó Bộ xác nhận pháp luật **không quy định cách làm tròn** số ngày lẻ và khuyến khích thoả thuận có lợi hơn cho người lao động.

## Số ngày phép năm — cách hệ thống tính

`annualEntitlement(joinedAt, year, baseDays)`:

1. **Cơ bản** = `baseDays` (Cài đặt → mặc định 12, Điều 113 khoản 1a; công ty nặng nhọc đổi thành 14/16).
2. **Thâm niên** = `floor(số năm làm việc trọn vẹn ÷ 5)` ngày (Điều 114). Số năm tính **đến 31/12 của năm đang xét** — ai đủ 5 năm trong năm nào thì được cộng ngay cả năm đó.
3. **Năm vào làm** (chưa đủ 12 tháng, Điều 113 khoản 2 + NĐ 145 Điều 66):
   `(cơ bản + thâm niên) × số tháng ÷ 12`, trong đó số tháng = các **tháng trọn vẹn** sau tháng vào làm đến hết tháng 12, **cộng tháng vào làm nếu ngày vào ≤ 15** (xấp xỉ quy tắc “≥ 50% số ngày làm việc của tháng”). Kết quả **làm tròn xuống 0,5 ngày**.
   - Ví dụ: vào làm 10/03 → 10 tháng → 12 × 10/12 = 10 ngày. Vào làm 20/03 → 9 tháng → 9 ngày. Vào 01/08 → 5 tháng → 5 ngày. Vào 16/10 → 2 tháng → 2 ngày.
4. Từ năm thứ hai: hưởng đủ `cơ bản + thâm niên`.
5. Nhân viên chưa có ngày vào làm: hưởng đủ cả năm (nên nhập ngày vào làm trong hồ sơ).

**Giả định cần nói rõ với khách hàng** (đều sửa được bằng điều chỉnh thủ công hoặc cài đặt):
- Quy tắc “≥ 50% tháng” được thay bằng mốc **ngày 15** (không đếm ngày công thực tế của tháng vào làm).
- Làm tròn **xuống** 0,5 ngày (luật không quy định; công ty muốn có lợi hơn cho NLĐ thì cộng điều chỉnh).
- Thâm niên tính từ ngày vào làm ở công ty, không cộng dồn thời gian làm ở đơn vị nhà nước khác (NĐ 145 Điều 66 khoản 3) và không trừ thời gian nghỉ không lương dài (Điều 65) — trường hợp đặc biệt dùng **Điều chỉnh số ngày phép** (admin, bắt buộc ghi lý do, có nhật ký).

## Số dư phép

`leaveBalance(...)` cho năm Y tại ngày xem:

```
Còn lại = Được hưởng(Y) + Phép năm trước còn dùng được + Điều chỉnh(Y) − Đã nghỉ (đã duyệt) − Chờ duyệt
```

- **Chuyển phép sang năm sau** (Cài đặt, mặc định bật): phần chưa nghỉ của năm Y−1 chuyển sang, chỉ dùng cho ngày nghỉ **đến hạn** `carryExpiry` (mặc định 31/03). Ngày nghỉ trước hạn trừ phần chuyển sang trước. Quá hạn mà chưa dùng thì phần đó mất (hiện “đã hết hạn” trên app). Chỉ chuyển từ năm liền trước (không cộng dồn nhiều năm; nghỉ gộp 3 năm theo Điều 113 khoản 4 → admin điều chỉnh).
- Đơn **chờ duyệt** đã giữ chỗ số dư, để nhân viên không gửi vượt.
- **Cho nghỉ âm phép** (Cài đặt, mặc định tắt): tắt thì đơn vượt số dư bị từ chối ngay khi gửi.
- Tính tiền phép chưa nghỉ khi thôi việc (Điều 113 khoản 3): chưa tự động — HR lấy số dư trên trang Nghỉ phép rồi nhập khoản thu nhập trong bảng lương.

## Loại nghỉ mặc định

| Loại | Ký hiệu | Lương | Trừ phép năm | Tối đa/lần | Căn cứ |
|---|---|---|---|---|---|
| Phép năm | P | có | có | — | Điều 113, 114 |
| Việc riêng: bản thân kết hôn | R | có | không | 3 ngày | Điều 115 k1a |
| Việc riêng: con kết hôn | R | có | không | 1 ngày | Điều 115 k1b |
| Việc riêng: tang (cha/mẹ/vợ/chồng/con) | R | có | không | 3 ngày | Điều 115 k1c |
| Nghỉ không lương | KL | không | không | — | Điều 115 k2, k3 |
| Nghỉ ốm | Ô | không (BHXH trả) | không | — · cần giấy tờ | Luật BHXH |
| Thai sản | TS | không (BHXH trả) | không | — · cần giấy tờ | Luật BHXH |
| Công tác | CT | tính như đi làm | không | — | — |

Admin sửa/thêm/ẩn loại nghỉ ở **Nghỉ phép → Cài đặt**.

## Đơn nghỉ

- Chỉ tính **ngày có ca** (lịch xếp ca hoặc ca mặc định), bỏ ngày nghỉ hằng tuần và ngày lễ. Ca ≤ 5 giờ tính ½ ngày. Nghỉ nửa ngày (sáng/chiều) chỉ chọn 1 ngày và tính ½.
- Trùng ngày với đơn khác đang chờ/đã duyệt → từ chối (trừ nửa sáng + nửa chiều cùng ngày).
- Nhân viên gửi từ app (tab Chấm công → **Xin nghỉ**, hoặc Tài khoản → **Đơn từ**), có thể kèm ảnh giấy tờ (bắt buộc với loại “cần giấy tờ”). Quản lý/admin tạo hộ trên web (có thể duyệt luôn).
- Quản lý duyệt trong phạm vi phòng mình, **không tự duyệt cho mình**; từ chối phải ghi lý do.
- Nhân viên huỷ được đơn chờ duyệt bất cứ lúc nào; đơn đã duyệt chỉ huỷ được **trước ngày bắt đầu**. Admin huỷ được mọi lúc.
- Mọi đơn chạm vào **tháng đã chốt lương** → không duyệt / huỷ được (409).

## Ảnh hưởng tới bảng công và lương

- Nghỉ cả ngày: ô bảng công hiện ký hiệu loại nghỉ (P, R, KL, Ô, TS, CT), không bị tính vắng. Nghỉ nửa ngày: `½P`…; nửa còn lại tính theo giờ chấm (tối đa ½ công); nghỉ sáng thì không tính trễ, nghỉ chiều không tính về sớm.
- **Nghỉ có lương** (P, R) cộng vào công thực tế hưởng lương; **Nghỉ KL** (KL, Ô, TS) không trả lương; **Công tác** tính như ngày đi làm.
- Excel bảng công: cột Nghỉ có lương / Nghỉ KL / Công tác và bảng chú giải ký hiệu có tô màu.
- Duyệt hoặc huỷ đơn trong tháng lương **nháp** → bấm **Tính lại** bảng lương tháng đó.

## Giải trình chấm công

- Loại: quên chấm vào · quên chấm ra · đi trễ / về sớm có lý do · lỗi thiết bị (cần cả giờ vào và ra).
- Chỉ cho ngày trong **N ngày gần nhất** (Cài đặt `explainWindowDays`, mặc định 7), không cho ngày tương lai, không cho tháng đã chốt lương.
- Giới hạn **quên chấm / lỗi thiết bị mỗi tháng** (mặc định 3): vượt vẫn gửi được nhưng bị đánh dấu “vượt giới hạn” để quản lý cân nhắc.
- Khi **duyệt**: quên chấm / lỗi thiết bị → hệ thống **thêm lần chấm mới** nguồn `giai_trinh` (trạng thái đã duyệt) theo giờ đề xuất; **không sửa/xoá** lần chấm gốc. Trễ/sớm → bỏ phút trễ/về sớm của ngày đó.
- Trên app: tab **Công tháng**, bấm vào ngày thiếu chấm / trễ / về sớm / vắng → nút **Giải trình** điền sẵn ngày và loại.
