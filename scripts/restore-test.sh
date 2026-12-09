#!/usr/bin/env bash
# Chủ nhật: khôi phục thử bản sao lưu mới nhất, so với DB đang chạy (cho phép DB đang chạy nhiều hơn vì có dữ liệu mới sau giờ sao lưu)
ROOT=/home/leesanhoon/projects/cham-cong
LOG=/home/leesanhoon/.hermes/cache/chamcong-backup.log
THREAD="discord:1219562771805638678:1580108937460719787"
F=$(ls -1t $ROOT/.secrets/backups/nightly/chamcong-*.tar.gpg 2>/dev/null | head -1)
[ -n "$F" ] || { hermes send --to "$THREAD" "⚠️ Kiểm thử khôi phục Chấm Công: không có bản sao lưu nào" >/dev/null; exit 1; }
O=$(bash $ROOT/scripts/restore.sh "$F" --test 2>&1)
if echo "$O" | grep -q "TEST OK" && [ "$(echo "$O" | sed -n '/== bản sao lưu/,/^file:/p' | grep -c '|[1-9]')" -ge 5 ]; then
  echo "$(date '+%F %T') RESTORE-TEST OK $(basename "$F")" >> "$LOG"
else
  echo "$(date '+%F %T') RESTORE-TEST FAIL $(basename "$F")" >> "$LOG"; echo "$O" >> "$LOG"
  hermes send --to "$THREAD" "⚠️ Kiểm thử khôi phục bản sao lưu Chấm Công THẤT BẠI ($(basename "$F")), xem $LOG" >/dev/null
fi
