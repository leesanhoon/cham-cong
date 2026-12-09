# Cách tính lương

Toàn bộ công thức nằm ở `packages/shared/src/payroll.ts` (thuế, bảo hiểm) và `apps/api/src/payroll.logic.ts` (lấy công, phụ cấp, tăng ca). Mọi con số luật (tỷ lệ, trần, biểu thuế, giảm trừ) lưu trong **Cài đặt lương** theo **ngày hiệu lực** — khi Nhà nước đổi mức, admin thêm mốc mới, không cần sửa code. Bảng lương đã **chốt** lưu bản chụp toàn bộ đầu vào + kết quả, đổi cài đặt sau đó không làm thay đổi tháng đã chốt.

## 1. Ngày công

- **Công chuẩn** = số ngày có ca trong tháng theo lịch xếp ca của chính nhân viên đó (ca ≤ 5 giờ tính ½ công; ngày "Nghỉ" không tính).
- **Công thực tế** = ngày đủ công + ½ ngày thiếu chấm (chỉ có giờ vào hoặc giờ ra) + ngày lễ có ca (nghỉ lễ vẫn hưởng lương).
- Trễ / về sớm: hiển thị số lần và số phút; nếu bật **phạt đi trễ** (đ/phút hoặc đ/lần, mặc định 0) thì trừ vào khấu trừ khác.

## 2. Thu nhập

- **Lương tháng:** `lương cơ bản ÷ công chuẩn × công thực tế`.
- **Lương giờ:** `đơn giá giờ × số giờ làm thực tế` (mỗi ngày không vượt độ dài ca).
- **Hồ sơ lương có lịch sử:** nếu đổi lương giữa tháng, tháng đó dùng mức **có hiệu lực vào ngày cuối tháng**.
- **Phụ cấp:** mỗi loại có cờ: chia theo công hay cố định; chịu thuế hay miễn thuế (có thể kèm trần miễn thuế/tháng); có tính vào lương đóng BH không.
  - Ăn trưa (mặc định): miễn thuế tới **730.000 đ/tháng**, phần vượt chịu thuế.
  - Chuyên cần: mất khi đi trễ quá N lần trong tháng (cài đặt).
- **Tăng ca:** lấy từ giờ chấm vượt giờ ca (và trước giờ vào ca nếu bật), bỏ qua phần dưới ngưỡng (mặc định 30 phút), **chỉ tính phần đã duyệt**.
  - Đơn giá giờ của NV lương tháng = `lương cơ bản ÷ công chuẩn ÷ 8`.
  - Ngày thường **150%**, ngày nghỉ hằng tuần **200%**, ngày lễ **300%** (Điều 98 Bộ luật Lao động 2019).
  - **Phần chênh lệch** so với giờ làm bình thường (50% / 100% / 200%) **không chịu thuế TNCN** (Thông tư 111/2013/TT-BTC, Điều 3 khoản 1 điểm i).
- **Điều chỉnh từng người** (khi bảng lương còn nháp): thưởng, truy lĩnh (chọn chịu thuế hay không), khấu trừ, tạm ứng.

`Gross = lương theo công + phụ cấp + tăng ca + thưởng/truy lĩnh`

## 3. Bảo hiểm bắt buộc

| | Người lao động | Công ty |
|---|---|---|
| BHXH | 8% | 17,5% (ốm đau–thai sản 3%, hưu trí–tử tuất 14%, TNLĐ–BNN 0,5%) |
| BHYT | 1,5% | 3% |
| BHTN | 1% | 1% |
| **Cộng** | **10,5%** | **21,5%** |

- **Lương đóng BH:** ô riêng từng người; mặc định = lương cơ bản + các phụ cấp được đánh dấu "tính BH".
- **Trần BHXH, BHYT** = 20 × mức tham chiếu (lương cơ sở): 2.340.000 → **46.800.000** (trước 01/07/2026); 2.530.000 → **50.600.000** (từ 01/07/2026).
- **Trần BHTN** = 20 × lương tối thiểu vùng của **chi nhánh** nhân viên làm việc. Vùng I 5.310.000 (→ 106.200.000), II 4.730.000, III 4.140.000, IV 3.700.000 (từ 01/01/2026, Nghị định 293/2025/NĐ-CP).
- **Sàn:** lương đóng BH không thấp hơn lương tối thiểu vùng.
- Không đóng BH: tự động khi hợp đồng hiện tại là **thử việc** hoặc **thời vụ dưới 1 tháng**; NV lương giờ không đóng trừ khi nhập lương đóng BH; admin có thể bật/tắt riêng từng người.

## 4. Thuế thu nhập cá nhân (cư trú, biểu lũy tiến theo tháng, năm tính thuế 2026)

- `Thu nhập chịu thuế = gross − phụ cấp miễn thuế − phần tăng ca miễn thuế − khoản không chịu thuế`
- `Thu nhập tính thuế = max(0, thu nhập chịu thuế − BH NLĐ đóng − 15.500.000 − 6.200.000 × số người phụ thuộc)`
  - Người phụ thuộc tính trong tháng nếu `từ tháng ≤ tháng lương ≤ đến tháng` (tab Người phụ thuộc trong hồ sơ).

| Bậc | Thu nhập tính thuế / tháng | Thuế suất |
|---|---|---|
| 1 | đến 10 triệu | 5% |
| 2 | trên 10 đến 30 triệu | 10% |
| 3 | trên 30 đến 60 triệu | 20% |
| 4 | trên 60 đến 100 triệu | 30% |
| 5 | trên 100 triệu | 35% |

Tính nhanh: `thuế = TNTT × thuế suất − hằng số` với hằng số 0 / 0,5 tr / 3,5 tr / 9,5 tr / 14,5 tr.

`Thực nhận = gross − BH NLĐ − thuế TNCN − khấu trừ − tạm ứng` (làm tròn đến đồng).

## 5. Ví dụ đối chiếu (bảng lương nháp 11/2026 của ANPHAT, NV AN0001)

- Lương cơ bản 32.700.000; công chuẩn 23, công thực tế 22 → lương theo công **31.278.261**
- Phụ cấp: ăn trưa 730.000 × 22/23 = 698.261 (miễn thuế toàn bộ), điện thoại 300.000, trách nhiệm 3.000.000 → **3.998.261**
- Tăng ca: đơn giá 32.700.000 ÷ 23 ÷ 8 = 177.717 đ/giờ; 1,48 giờ × 150% = 395.421 (miễn thuế 131.807); 8,15 giờ ngày lễ × 300% = 4.345.190 (miễn thuế 2.896.793) → **4.740.611**
- Gross **40.017.133**
- Lương đóng BH 35.700.000 (lương + trách nhiệm) → BHXH 2.856.000 + BHYT 535.500 + BHTN 357.000 = **3.748.500**
- Chịu thuế 40.017.133 − 698.261 − 3.028.600 = 36.290.272; tính thuế 36.290.272 − 3.748.500 − 15.500.000 = **17.041.772**
- Thuế 5% × 10.000.000 + 10% × 7.041.772 = **1.204.177**
- Thực nhận 40.017.133 − 3.748.500 − 1.204.177 = **35.064.456**

Các ví dụ khác (gross 30 tr + 1 người phụ thuộc, trần 50,6 tr, trần BHTN vùng, lương giờ…) nằm trong `apps/api/test/payroll.test.js`.

## 6. Phiếu lương

- **Nhân viên (app, tab “Lương”)**: danh sách các tháng có phiếu (mới nhất trước), thực nhận + trạng thái *Đã chốt* / *Đã trả*. Bấm vào để xem chi tiết theo mục: Ngày công · Thu nhập · Bảo hiểm · Thuế TNCN · Khấu trừ · **THỰC NHẬN**, mỗi dòng có diễn giải cách tính. Số tiền mặc định **ẩn** (nút con mắt, app nhớ lựa chọn).
- Chỉ hiện tháng đã **chốt** hoặc **đã trả** — bảng nháp không bao giờ hiện. Mỗi người chỉ xem được phiếu của chính mình (kể cả admin/quản lý). Số tài khoản chỉ hiện 4 số cuối; không hiện CCCD, MST, lương cơ bản.
- Tắt/bật: **Cài đặt lương → Phiếu lương trên app** (mặc định bật).
- **In (web admin)**: trong bảng lương bấm **🖨 In phiếu lương** (tất cả, mỗi người 1 trang A5) hoặc trong chi tiết 1 người bấm **🖨 In phiếu**. Trang in mở ở tab mới và tự bật hộp thoại in — chọn máy in hoặc *Lưu dưới dạng PDF*. Phiếu có tên công ty, “PHIẾU LƯƠNG THÁNG MM/YYYY”, thông tin nhân viên, các mục như trên, thực nhận **bằng chữ** và ô ký *Người lập phiếu* / *Người nhận*. Bảng nháp vẫn in được nhưng có dấu “BẢN NHÁP”.
- Đọc số bằng chữ (`moneyToWordsVi` trong `packages/shared`): hàng chục 0 đọc “lẻ” (1.005.000 → một triệu không trăm **lẻ** năm nghìn), “mốt” sau hàng chục ≥ 2 (21 → hai mươi **mốt**), “lăm” sau hàng chục ≥ 1 (35 → ba mươi **lăm**). Ví dụ 35.064.456 → *Ba mươi lăm triệu không trăm sáu mươi bốn nghìn bốn trăm năm mươi sáu đồng*.

## Nguồn

- Biểu thuế TNCN 5 bậc áp dụng từ kỳ tính thuế 2026: Luật Thuế TNCN (sửa đổi) 2025 — thuvienphapluat.vn
- Giảm trừ gia cảnh 15,5 tr / 6,2 tr: Nghị quyết 110/2025/UBTVQH15 — thuvienphapluat.vn, chinhphu.vn
- Tỷ lệ đóng: Luật BHXH 2024, Luật BHYT, Luật Việc làm; Nghị định 58/2020/NĐ-CP (TNLĐ–BNN 0,5%)
- Lương tối thiểu vùng 2026: Nghị định 293/2025/NĐ-CP
- Mức tham chiếu / lương cơ sở 2.530.000 từ 01/07/2026 — chinhphu.vn
- Tăng ca: Điều 98 Bộ luật Lao động 2019; phần chênh miễn thuế: Thông tư 111/2013/TT-BTC
- Ăn trưa miễn thuế tới 730.000: Thông tư 26/2016/TT-BLĐTBXH (sửa được trong Cài đặt nếu quy định thay đổi)
- Ngày lễ 2026 gồm 24/11 Ngày Văn hoá Việt Nam (nghỉ hưởng nguyên lương): Nghị quyết 28/2026/QH16

> Lưu ý: phần mềm giúp tính và đối chiếu; các mức luật nên được kế toán/HR xác nhận lại khi có văn bản mới.
