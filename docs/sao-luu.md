# Sao lưu và khôi phục

**Tự động mỗi đêm 01:30** (crontab của máy chủ): `scripts/backup.sh`

- Gồm: toàn bộ CSDL (`pg_dump`) + thư mục `apps/api/data` (ảnh chấm công, giấy tờ, file đơn từ; bỏ `downloads/` vì APK tạo lại được).
- **Mã hoá AES-256** (gpg) bằng khoá `.secrets/backup-key` — file chứa lương, CCCD, MST nên không bao giờ để dạng đọc được ngoài máy.
- Lưu **14 bản gần nhất trên máy** (`.secrets/backups/nightly/`) và **7 bản gần nhất trên Google Drive**, thư mục `chamcong backup`.
- Sau khi tạo, script tự giải mã thử và kiểm bản dump đủ bảng; lỗi bất kỳ bước nào → nhắn Discord.
- **Chủ nhật 02:30** tự khôi phục thử bản mới nhất vào CSDL tạm, so số dòng với CSDL đang chạy rồi xoá CSDL tạm (`scripts/restore.sh … --test`); lệch hoặc lỗi → nhắn Discord.
- Nhật ký: `~/.hermes/cache/chamcong-backup.log`

> ⚠️ **Khoá giải mã** `.secrets/backup-key` phải được cất thêm một bản ở nơi an toàn ngoài máy (trình quản lý mật khẩu). Mất máy + mất khoá = bản sao lưu trên Drive không mở được.

## Khôi phục

```bash
# 1. Lấy file: từ .secrets/backups/nightly/ hoặc tải từ Google Drive "chamcong backup"
# 2. Khôi phục sang CSDL mới (không đụng CSDL đang chạy) + giải nén file
scripts/restore.sh chamcong-YYYY-MM-DD-HHMM.tar.gpg --into chamcong_restored
# 3. Kiểm dữ liệu trong chamcong_restored; khi chắc chắn:
systemctl --user stop chamcong-api
docker exec chamcong-pg psql -U chamcong_owner -d postgres -c "ALTER DATABASE chamcong RENAME TO chamcong_old_$(date +%y%m%d)"
docker exec chamcong-pg psql -U chamcong_owner -d postgres -c "ALTER DATABASE chamcong_restored RENAME TO chamcong"
mv apps/api/data apps/api/data.old && mv restore-*/data apps/api/data   # (giữ lại apps/api/data.old/downloads nếu cần)
systemctl --user start chamcong-api
```

Giải mã tay (không cần script): `gpg --pinentry-mode loopback --passphrase-file .secrets/backup-key -d FILE.tar.gpg | tar -xf -` → `chamcong.dump` (dùng `pg_restore`) + `data.tar`.
