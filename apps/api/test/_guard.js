// Chặn chạy test vào dữ liệu thật: chỉ cho phép khi DB là chamcong_test và API_URL được set (test/run.sh làm cả hai).
// Chạy test: `pnpm test` hoặc `bash test/run.sh` — KHÔNG chạy `node --test test/x.test.js` trực tiếp.
const db = process.env.DATABASE_URL || '';
const app = process.env.APP_DATABASE_URL || '';
if (!process.env.API_URL || !/\/chamcong_test(\?|$)/.test(db) || (app && !/\/chamcong_test(\?|$)/.test(app))) {
  console.error('\n✋ Test phải chạy qua `bash test/run.sh` (DB chamcong_test + API tạm). Dừng để không ghi vào dữ liệu thật.\n');
  process.exit(2);
}
