#!/usr/bin/env bash
# Khôi phục / thử khôi phục bản sao lưu Chấm Công.
#   scripts/restore.sh <file.tar.gpg> --test         → khôi phục vào DB tạm chamcong_restore_test, so số dòng với DB thật, xoá DB tạm
#   scripts/restore.sh <file.tar.gpg> --into <dbname> → khôi phục vào DB <dbname> (mới) + giải nén file vào ./restore-<date>/data
# Không bao giờ ghi đè DB 'chamcong' đang chạy; đổi sang DB đã khôi phục là thao tác tay (xem docs/sao-luu.md).
set -eu -o pipefail
ROOT=/home/leesanhoon/projects/cham-cong
KEY=$ROOT/.secrets/backup-key
F=$1; MODE=${2:---test}; DB=${3:-chamcong_restore_test}
[ "$MODE" = "--test" ] && DB=chamcong_restore_test
[ "$DB" = "chamcong" ] && { echo "Không khôi phục đè lên DB chamcong đang chạy"; exit 1; }
W=$(mktemp -d /home/leesanhoon/.hermes/cache/scratch/ccrs.XXXX); trap 'rm -rf "$W"' EXIT
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" -d "$F" | tar -C "$W" -xf -
cat "$W/info.json"; echo
docker exec chamcong-pg dropdb -U chamcong_owner --if-exists "$DB"
docker exec chamcong-pg createdb -U chamcong_owner "$DB"
docker exec -i chamcong-pg pg_restore -U chamcong_owner -d "$DB" --no-owner --exit-on-error < "$W/chamcong.dump"
Q="select 'tenants',count(*) from tenants union all select 'employees',count(*) from employees union all select 'punches',count(*) from punches union all select 'payroll_items',count(*) from payroll_items union all select 'employee_documents',count(*) from employee_documents union all select 'audit_logs',count(*) from audit_logs order by 1"
echo "== bản sao lưu ($DB)"; docker exec chamcong-pg psql -U chamcong_owner -d "$DB" -tAc "$Q"
mkdir -p "$W/d" && tar -C "$W/d" -xf "$W/data.tar"
echo "file: $(find "$W/d" -type f | wc -l) (ảnh chấm công + giấy tờ…)"
if [ "$MODE" = "--test" ]; then
  echo "== DB đang chạy (chamcong)"; docker exec chamcong-pg psql -U chamcong_owner -d chamcong -tAc "$Q"
  echo "file đang chạy: $(find $ROOT/apps/api/data -type f -not -path '*/downloads/*' | wc -l)"
  docker exec chamcong-pg dropdb -U chamcong_owner "$DB"; echo "TEST OK (đã xoá DB tạm)"
else
  OUTD=$ROOT/restore-$(date +%F-%H%M); mv "$W/d" "$OUTD"; echo "Đã khôi phục DB $DB và file vào $OUTD/data"
fi
