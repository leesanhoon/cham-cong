/* Trang tải app cho nhân viên: /download/
   - Android: nút tải file APK (DATA_DIR/downloads/cham-cong.apk) + hướng dẫn cài
   - iPhone: hướng dẫn "Thêm vào Màn hình chính" cho bản web /app/
   - Máy tính: mã QR để quét bằng điện thoại */
import express from 'express';
import * as path from 'path';
import { existsSync, statSync, readFileSync } from 'fs';
import QRCode from 'qrcode';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const DL_DIR = path.join(DATA_DIR, 'downloads');
const APK = path.join(DL_DIR, 'cham-cong.apk');
const META = path.join(DL_DIR, 'cham-cong.json'); // {"version":"1.0.0","build":1,"date":"2026-12-09"}
const ICON = process.env.APP_ICON || path.join(__dirname, '../../mobile/assets/icon.png');

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function apkInfo() {
  if (!existsSync(APK)) return null;
  const st = statSync(APK);
  let meta: { version?: string; build?: number; date?: string; url?: string } = {};
  try { meta = JSON.parse(readFileSync(META, 'utf8')); } catch {}
  return { mb: Math.round(st.size / 1048576), version: meta.version || '1.0.0', build: meta.build, date: meta.date || st.mtime.toISOString().slice(0, 10), v: st.mtimeMs.toFixed(0), url: meta.url };
}

function page(origin: string, qrSvg: string) {
  const apk = apkInfo();
  const dlUrl = apk ? `/download/cham-cong.apk?v=${apk.v}` : '';
  const ver = apk ? `Phiên bản ${apk.version}${apk.build ? ' (' + apk.build + ')' : ''} · ${apk.mb} MB · ${apk.date.split('-').reverse().join('/')}` : '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tải app Chấm Công</title><link rel="icon" href="/download/icon.png"><meta name="theme-color" content="#0f766e">
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f4f6fa;color:#1c2433}
.hero{background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff;padding:32px 20px 70px;text-align:center}
.hero img{width:84px;height:84px;border-radius:20px;box-shadow:0 6px 20px #0003}
.hero h1{margin:14px 0 4px;font-size:26px}.hero p{margin:0;opacity:.9}
.wrap{max-width:560px;margin:-48px auto 30px;padding:0 16px}
.card{background:#fff;border-radius:16px;box-shadow:0 2px 12px #0f172a14;padding:20px;margin-bottom:14px}
.card h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center;gap:8px}
.muted{color:#667085;font-size:14px}.btn{display:block;text-align:center;text-decoration:none;font-weight:700;font-size:17px;border-radius:12px;padding:15px;margin:14px 0 6px}
.pri{background:#0f766e;color:#fff}.sec{background:#e6f6f4;color:#0f766e}
ol{padding-left:20px;margin:10px 0 0;line-height:1.6}li{margin-bottom:4px}
.hide{display:none}.qr{display:flex;gap:18px;align-items:center}.qr svg{width:150px;height:150px;flex:none}
.tag{display:inline-block;font-size:12px;background:#fff5e5;color:#b45309;border-radius:999px;padding:2px 10px;margin-top:6px}
.foot{text-align:center;font-size:13px;color:#98a2b3;margin-top:18px}a{color:#0f766e}
</style></head><body>
<div class="hero"><img src="/download/icon.png" alt=""><h1>Chấm Công</h1><p>App chấm công cho nhân viên — GPS, wifi công ty, ảnh xác nhận</p></div>
<div class="wrap">
  <div class="card" id="android">
    <h2>🤖 Điện thoại Android</h2>
    ${apk ? `<div class="muted">${esc(ver)}</div>
    <a class="btn pri" href="${dlUrl}" download="ChamCong.apk">Tải app Android</a>
    <ol class="muted">
      <li>Bấm <b>Tải app Android</b>, chờ tải xong rồi mở file <b>ChamCong.apk</b>.</li>
      <li>Nếu máy hỏi <i>"Cho phép cài ứng dụng từ nguồn này"</i> → bật cho phép, quay lại bấm <b>Cài đặt</b>.</li>
      <li>Nếu hiện cảnh báo Play Protect → chọn <b>Chi tiết khác → Vẫn cài đặt</b>.</li>
      <li>Mở app, nhập <b>mã công ty</b> + số điện thoại + mật khẩu (hoặc mã kích hoạt do admin gửi).</li>
    </ol>` : `<div class="muted">Bản Android đang được chuẩn bị. Tạm thời dùng bản web bên dưới.</div>`}
  </div>
  <div class="card" id="ios">
    <h2>🍎 iPhone</h2>
    <div class="muted">Dùng bản web — hiện biểu tượng trên màn hình như app thật.</div>
    <a class="btn sec" href="/app/">Mở app Chấm Công</a>
    <ol class="muted">
      <li>Mở trang này bằng <b>Safari</b>.</li>
      <li>Bấm <b>Mở app Chấm Công</b>, rồi bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên).</li>
      <li>Chọn <b>Thêm vào MH chính</b> → <b>Thêm</b>. Lần sau mở từ biểu tượng ngoài màn hình.</li>
      <li>Khi chấm công, cho phép <b>Vị trí</b> và <b>Camera</b>.</li>
    </ol>
    <span class="tag">Bản cài iPhone sẽ có sau</span>
  </div>
  <div class="card hide" id="pc">
    <h2>💻 Đang mở trên máy tính?</h2>
    <div class="qr">${qrSvg}<div class="muted">Quét mã này bằng camera điện thoại để mở trang tải app.<br><br><b>${esc(origin)}/download/</b><br><br>Hoặc <a href="/app/">dùng thử bản web</a>.</div></div>
  </div>
  <div class="foot">Quản trị công ty? <a href="/login/">Đăng nhập web quản trị →</a></div>
</div>
<script>
var ua=navigator.userAgent,isA=/Android/i.test(ua),isI=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
var $=function(i){return document.getElementById(i)};
if(isA){$('ios').classList.add('hide');}
else if(isI){$('android').classList.add('hide');}
else{$('pc').classList.remove('hide');var w=document.querySelector('.wrap');w.insertBefore($('pc'),w.firstChild);}
</script>
</body></html>`;
}

export function mountDownloads(http: express.Express) {
  const qrCache = new Map<string, string>();
  http.get(['/download', '/download/'], async (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    let qr = qrCache.get(origin);
    if (!qr) { qr = await QRCode.toString(origin + '/download/', { type: 'svg', margin: 1, color: { dark: '#0f766e', light: '#ffffff' } }); qrCache.set(origin, qr); }
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(page(origin, qr));
  });
  http.get('/download/icon.png', (_req, res) => { if (!existsSync(ICON)) return res.sendStatus(404); res.setHeader('Cache-Control', 'public, max-age=86400'); res.sendFile(ICON); });
  http.get('/download/cham-cong.apk', (req, res) => {
    if (!existsSync(APK)) return res.status(404).send('Chưa có bản Android');
    // Có bản trên GitHub Releases (CDN, nhanh hơn mạng nhà) → chuyển hướng; ?local=1 để tải thẳng từ máy chủ
    const info = apkInfo();
    if (info?.url && !req.query.local) { res.setHeader('Cache-Control', 'no-cache'); return res.redirect(302, info.url); }
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/vnd.android.package-archive');
    res.download(APK, 'ChamCong.apk');
  });
  http.get('/download/version.json', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.json(apkInfo()); });
  // Link cũ /tai/... → /download/... (giữ cho người đã nhận link cũ)
  http.get(/^\/tai(\/.*)?$/, (req, res) => res.redirect(301, '/download' + (req.params[0] || '/')));
}
