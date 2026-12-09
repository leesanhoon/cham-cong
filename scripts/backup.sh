#!/usr/bin/env bash
# Sao lưu Chấm Công mỗi đêm: CSDL (pg_dump) + file (ảnh chấm công, giấy tờ, đơn từ) → mã hoá AES-256 (gpg)
# → giữ 14 bản trên máy (.secrets/backups/nightly) + 7 bản trên Google Drive "chamcong backup".
# Khoá giải mã: .secrets/backup-key (KHÔNG commit; mất khoá = không mở được bản sao lưu → giữ thêm 1 bản ở nơi an toàn).
# Khôi phục: xem docs/sao-luu.md
set -u -o pipefail
ROOT=/home/leesanhoon/projects/cham-cong
KEY=$ROOT/.secrets/backup-key
DIR=$ROOT/.secrets/backups/nightly
LOG=/home/leesanhoon/.hermes/cache/chamcong-backup.log
THREAD="discord:1219562771805638678:1580108937460719787"
STAMP=$(date +%F-%H%M)
WORK=$(mktemp -d /home/leesanhoon/.hermes/cache/scratch/ccbk.XXXX)
OUT=$DIR/chamcong-$STAMP.tar.gpg
mkdir -p "$DIR"; chmod 700 "$DIR"
fail() { echo "$(date '+%F %T') FAIL $1" >> "$LOG"; hermes send --to "$THREAD" "⚠️ Sao lưu Chấm Công lỗi: $1 (log $LOG)" >/dev/null 2>&1; rm -rf "$WORK" "$OUT"; exit 1; }
trap 'rm -rf "$WORK"' EXIT

[ -s "$KEY" ] || fail "thiếu khoá $KEY"
docker exec chamcong-pg pg_dump -U chamcong_owner -Fc chamcong > "$WORK/chamcong.dump" 2>>"$LOG" || fail "pg_dump"
[ -s "$WORK/chamcong.dump" ] || fail "pg_dump rỗng"
# kiểm bản dump đọc được (liệt kê mục lục)
docker exec -i chamcong-pg pg_restore -l < "$WORK/chamcong.dump" > "$WORK/toc.txt" 2>>"$LOG" || fail "dump hỏng"
grep -q "TABLE DATA public employees" "$WORK/toc.txt" || fail "dump thiếu bảng employees"
# file người dùng (bỏ downloads/ — file APK tạo lại được)
tar -C "$ROOT/apps/api" --exclude='data/downloads' -cf "$WORK/data.tar" data 2>>"$LOG" || fail "tar data"
echo "{\"date\":\"$(date -Is)\",\"host\":\"$(hostname)\",\"commit\":\"$(git -C $ROOT rev-parse --short HEAD)\"}" > "$WORK/info.json"
tar -C "$WORK" -cf - chamcong.dump data.tar info.json toc.txt \
  | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$KEY" --symmetric --cipher-algo AES256 -o "$OUT" 2>>"$LOG" || fail "mã hoá"
# kiểm giải mã được
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" -d "$OUT" 2>>"$LOG" | tar -tf - > "$WORK/list.txt" 2>>"$LOG"
grep -qx chamcong.dump "$WORK/list.txt" && grep -qx data.tar "$WORK/list.txt" || fail "giải mã thử không được"
chmod 600 "$OUT"
ls -1t "$DIR"/chamcong-*.tar.gpg | tail -n +15 | xargs -r rm -f

cd /home/leesanhoon/douyin-vi && . .venv/bin/activate
python - "$OUT" >> "$LOG" 2>&1 <<'PY' || fail "tải lên Google Drive"
import pathlib, sys, datetime
import gdrive_upload as g
p = pathlib.Path(sys.argv[1])
s = g.service()
fid = g.folder(s, "chamcong backup")
resp, ok = g.upload(s, p, fid)
if not ok:
    s.files().delete(fileId=resp["id"]).execute(); print(datetime.datetime.now(), "FAIL verify", p.name); sys.exit(1)
files = s.files().list(q=f"'{fid}' in parents and trashed=false and name contains 'chamcong-'",
                       orderBy="name desc", fields="files(id,name)").execute()["files"]
for f in files[7:]:
    s.files().delete(fileId=f["id"]).execute()
print(datetime.datetime.now(), "OK", p.name, resp["size"], "bytes; drive kept", min(len(files), 7))
PY
echo "$(date '+%F %T') OK $(basename "$OUT") $(du -h "$OUT" | cut -f1)" >> "$LOG"
