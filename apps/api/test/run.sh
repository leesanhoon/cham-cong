#!/usr/bin/env bash
# Chạy test API trên DB riêng chamcong_test + API tạm ở cổng riêng, KHÔNG đụng dữ liệu demo/chính.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ../../.secrets/api.env; set +a
export DATABASE_URL="${DATABASE_URL%/chamcong}/chamcong_test"
export APP_DATABASE_URL="${APP_DATABASE_URL%/chamcong}/chamcong_test"
PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
export PORT API_URL="http://127.0.0.1:$PORT/api"
export DATA_DIR="${TMPDIR:-/tmp}/chamcong-test-data" WEB_DIR=/nonexistent APP_WEB_DIR=/nonexistent
npx prisma migrate deploy >/dev/null
SEED_NO_PHOTOS=1 node dist/seed.js >/dev/null
node dist/main.js >/dev/null 2>&1 & API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT
for i in $(seq 1 40); do curl -sf "$API_URL/health" >/dev/null && break; sleep 0.3; done
node --test --test-concurrency=1 test/*.test.js   # tuần tự: các file cùng sửa cài đặt/bảng lương tháng hiện tại
