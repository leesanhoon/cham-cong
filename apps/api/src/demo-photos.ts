/* Ảnh chấm công MẪU cho dữ liệu demo (ảnh thật do app nhân viên chụp gửi lên).
   Vẽ ảnh minh hoạ "selfie" + dải thông tin (tên, giờ, nơi chấm) cho mọi lần chấm chưa có ảnh thật.
   Chạy: node dist/demo-photos.js [--all]   (--all: vẽ lại cả ảnh mẫu cũ) */
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { promises as fs } from 'fs';
import * as path from 'path';
import { localTime } from '@cc/shared';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const W = 480, H = 600;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function rng(seed: string) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; s = s || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

const SKIN = ['#f1c9a5', '#e8b48f', '#d9a27a', '#c68a62', '#f5d3b8'];
const HAIR = ['#1f1a17', '#2b211c', '#3a2a20', '#161311', '#4a3426'];
const SHIRT = ['#ffffff', '#dbeafe', '#0f766e', '#1e3a8a', '#f1f5f9', '#7c2d12', '#334155', '#fde68a', '#fbcfe8'];

/** Phông nền: trong công ty (văn phòng / kho / quán / xưởng) hoặc ngoài đường */
function background(r: () => number, kind: string, outside: boolean) {
  if (outside) {
    const sky = pick(r, ['#9cc9ec', '#b7d7f0', '#f3c89b']);
    return `<rect width="${W}" height="${H}" fill="${sky}"/>
      <rect x="0" y="230" width="${W}" height="370" fill="#8b9099"/>
      ${[0, 1, 2, 3].map((i) => `<rect x="${i * 125 - 10 + r() * 20}" y="${120 + r() * 60}" width="${90 + r() * 30}" height="200" fill="${pick(r, ['#e7d3b1', '#cfd8dc', '#f1e3c8', '#d7ccc8'])}"/>
        <rect x="${i * 125 + 8}" y="${160 + r() * 30}" width="22" height="26" fill="#5b6b7a" opacity=".6"/><rect x="${i * 125 + 46}" y="${160 + r() * 30}" width="22" height="26" fill="#5b6b7a" opacity=".6"/>`).join('')}
      <rect x="0" y="330" width="${W}" height="10" fill="#f8fafc" opacity=".7"/>
      <circle cx="${60 + r() * 360}" cy="300" r="26" fill="#3f6212" opacity=".85"/><rect x="${0}" y="420" width="${W}" height="180" fill="#6b7280"/>`;
  }
  if (kind === 'kho') return `<rect width="${W}" height="${H}" fill="#c9cdd3"/>
      ${[0, 1, 2].map((i) => `<rect x="${i * 170 - 20}" y="70" width="150" height="330" fill="#8a6a43"/>${[0, 1, 2, 3].map((j) => `<rect x="${i * 170 - 12}" y="${80 + j * 80}" width="134" height="62" fill="${pick(r, ['#c8a26b', '#b98c52', '#d6b17a'])}"/>`).join('')}`).join('')}
      <rect x="0" y="400" width="${W}" height="200" fill="#9ca3af"/>`;
  if (kind === 'cafe') return `<rect width="${W}" height="${H}" fill="#e9dcc7"/>
      <rect x="0" y="60" width="${W}" height="18" fill="#7c5a3a"/><rect x="20" y="90" width="200" height="140" rx="8" fill="#3f3a36"/>
      <text x="40" y="140" font-family="DejaVu Sans" font-size="20" fill="#f5e9d6">MENU</text><text x="40" y="170" font-family="DejaVu Sans" font-size="13" fill="#e7d8bf">Cà phê sữa · Bạc xỉu</text>
      ${[0, 1, 2].map((i) => `<circle cx="${300 + i * 55}" cy="120" r="14" fill="#fcd34d" opacity=".9"/><line x1="${300 + i * 55}" y1="60" x2="${300 + i * 55}" y2="106" stroke="#333" stroke-width="2"/>`).join('')}
      <rect x="0" y="380" width="${W}" height="220" fill="#8b6b4a"/>`;
  if (kind === 'xuong') return `<rect width="${W}" height="${H}" fill="#b8c0c8"/>
      <rect x="30" y="120" width="230" height="170" fill="#4b5563"/><rect x="50" y="140" width="190" height="60" fill="#1f2937"/><circle cx="90" cy="250" r="22" fill="#9ca3af"/><circle cx="200" cy="250" r="22" fill="#9ca3af"/>
      <rect x="300" y="160" width="150" height="130" fill="#e5e7eb"/><rect x="0" y="380" width="${W}" height="220" fill="#78716c"/>`;
  // văn phòng
  return `<rect width="${W}" height="${H}" fill="#eef2f6"/>
      <rect x="0" y="0" width="${W}" height="40" fill="#f8fafc"/>${[0, 1, 2, 3].map((i) => `<rect x="${20 + i * 120}" y="12" width="80" height="10" rx="5" fill="#fffbe6"/>`).join('')}
      <rect x="300" y="90" width="150" height="190" fill="#bfe0f5"/><line x1="375" y1="90" x2="375" y2="280" stroke="#fff" stroke-width="6"/><line x1="300" y1="185" x2="450" y2="185" stroke="#fff" stroke-width="6"/>
      <rect x="25" y="110" width="120" height="80" rx="4" fill="#0f766e" opacity=".85"/><text x="38" y="158" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="#fff">${esc(pick(r, ['LỄ TÂN', 'HỌP 3', 'P. KẾ TOÁN', 'KINH DOANH']))}</text>
      <circle cx="200" cy="140" r="30" fill="#5b8c3a"/><rect x="190" y="160" width="20" height="40" fill="#8a5a3b"/><rect x="0" y="390" width="${W}" height="210" fill="#d6dbe1"/>`;
}

function person(r: () => number, female: boolean, shirt: string) {
  const skin = pick(r, SKIN), hair = pick(r, HAIR), cx = W / 2 + (r() - 0.5) * 40, tilt = (r() - 0.5) * 8;
  const longHair = female && r() < 0.8;
  const glasses = r() < 0.25, mask = r() < 0.06;
  return `<g transform="rotate(${tilt} ${cx} 330)">
    ${longHair ? `<path d="M${cx - 92} 250 Q${cx - 100} 430 ${cx - 60} 470 L${cx + 60} 470 Q${cx + 100} 430 ${cx + 92} 250 Z" fill="${hair}"/>` : ''}
    <path d="M${cx - 175} ${H} Q${cx - 165} 470 ${cx} 455 Q${cx + 165} 470 ${cx + 175} ${H} Z" fill="${shirt}" stroke="#00000018" stroke-width="2"/>
    <path d="M${cx - 30} 452 L${cx} 495 L${cx + 30} 452" fill="${skin}"/>
    <rect x="${cx - 26}" y="390" width="52" height="70" fill="${skin}"/>
    <ellipse cx="${cx}" cy="300" rx="88" ry="108" fill="${skin}"/>
    <ellipse cx="${cx - 88}" cy="305" rx="13" ry="22" fill="${skin}"/><ellipse cx="${cx + 88}" cy="305" rx="13" ry="22" fill="${skin}"/>
    <path d="M${cx - 92} 285 Q${cx - 95} 180 ${cx} 185 Q${cx + 95} 180 ${cx + 92} 285 Q${cx + 70} ${longHair ? 215 : 225} ${cx + 10} 220 Q${cx - 50} 222 ${cx - 92} 285 Z" fill="${hair}"/>
    <ellipse cx="${cx - 32}" cy="300" rx="9" ry="7" fill="#2a1f1a"/><ellipse cx="${cx + 32}" cy="300" rx="9" ry="7" fill="#2a1f1a"/>
    <circle cx="${cx - 29}" cy="297" r="2.5" fill="#fff"/><circle cx="${cx + 35}" cy="297" r="2.5" fill="#fff"/>
    <path d="M${cx - 48} 278 Q${cx - 32} 268 ${cx - 16} 278" stroke="${hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M${cx + 16} 278 Q${cx + 32} 268 ${cx + 48} 278" stroke="${hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
    ${glasses ? `<circle cx="${cx - 32}" cy="300" r="22" fill="none" stroke="#222" stroke-width="4"/><circle cx="${cx + 32}" cy="300" r="22" fill="none" stroke="#222" stroke-width="4"/><line x1="${cx - 10}" y1="300" x2="${cx + 10}" y2="300" stroke="#222" stroke-width="4"/>` : ''}
    <path d="M${cx - 6} 310 Q${cx - 10} 335 ${cx} 340 Q${cx + 6} 340 ${cx + 8} 336" stroke="#00000030" stroke-width="3" fill="none"/>
    ${mask ? `<path d="M${cx - 62} 325 Q${cx} 315 ${cx + 62} 325 L${cx + 52} 385 Q${cx} 400 ${cx - 52} 385 Z" fill="#e0f2fe"/>` : `<path d="M${cx - 26} 360 Q${cx} ${375 + r() * 10} ${cx + 26} 360" stroke="#a5523f" stroke-width="5" fill="none" stroke-linecap="round"/>`}
    <ellipse cx="${cx - 55}" cy="345" rx="14" ry="8" fill="#f87171" opacity=".18"/><ellipse cx="${cx + 55}" cy="345" rx="14" ry="8" fill="#f87171" opacity=".18"/>
  </g>`;
}

export async function drawPunchPhoto(o: { seed: string; name: string; female: boolean; type: string; at: Date; place: string; outside: boolean; kind: string; distance: number | null }) {
  const r = rng(o.seed + o.name);
  const date = new Date(o.at.getTime() + 7 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');
  const shirt = pick(rng(o.name), SHIRT);
  const light = 0.85 + r() * 0.3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".72"/></linearGradient>
    <radialGradient id="v" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>
    <g filter="url(#b)">${background(r, o.kind, o.outside)}</g>
    ${person(r, o.female, shirt)}
    <rect width="${W}" height="${H}" fill="url(#v)"/>
    <rect width="${W}" height="${H}" fill="${light > 1 ? '#fff' : '#000'}" opacity="${Math.abs(light - 1) * 0.5}"/>
    <rect y="${H - 150}" width="${W}" height="150" fill="url(#g)"/>
    <text x="18" y="${H - 98}" font-family="DejaVu Sans" font-size="30" font-weight="bold" fill="#fff">${o.type === 'in' ? 'VÀO CA' : 'RA CA'} ${localTime(o.at)}</text>
    <text x="18" y="${H - 68}" font-family="DejaVu Sans" font-size="17" fill="#fff">${esc(o.name)} · ${date}</text>
    <text x="18" y="${H - 40}" font-family="DejaVu Sans" font-size="15" fill="${o.outside ? '#fecaca' : '#bbf7d0'}">${o.outside ? '⚠ Ngoài vùng · ' : '✓ '}${esc(o.place)}${o.distance != null ? ' · cách ' + o.distance.toLocaleString('vi-VN') + ' m' : ''}</text>
    <text x="18" y="${H - 16}" font-family="DejaVu Sans" font-size="12" fill="#ffffffaa">Ảnh chấm công · ảnh minh hoạ dữ liệu mẫu</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
}

const KIND: Record<string, string> = {};
function kindOf(branchName: string) {
  if (KIND[branchName]) return KIND[branchName];
  const n = branchName.toLowerCase();
  return (KIND[branchName] = /kho/.test(n) ? 'kho' : /mộc lan|cà phê|cafe/.test(n) ? 'cafe' : /xưởng/.test(n) ? 'xuong' : 'office');
}

export async function fillDemoPhotos(db: PrismaClient, opts: { all?: boolean; tenantId?: string; outsideOnly?: boolean } = {}) {
  const punches = await db.punch.findMany({ where: { ...(opts.tenantId ? { tenantId: opts.tenantId } : {}), ...(opts.outsideOnly ? { method: 'none' } : {}) }, orderBy: { at: 'asc' } });
  const emps = new Map((await db.employee.findMany({ select: { id: true, name: true, gender: true } })).map((e) => [e.id, e]));
  const brs = new Map((await db.branch.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b]));
  let n = 0;
  for (const p of punches) {
    const rel = p.photoPath || path.join(p.tenantId, p.workDate.slice(0, 7), p.id + '.jpg');
    const file = path.join(DATA_DIR, 'photos', rel);
    const st = await fs.stat(file).catch(() => null);
    // giữ nguyên ảnh thật (lớn) do app chụp; chỉ vẽ cho lần chấm chưa có ảnh hoặc ảnh mẫu cũ (rất nhỏ)
    if (st && st.size > 2000 && !(opts.all && st.size < 200000 && p.receivedAt.getTime() === p.at.getTime())) continue;
    const e = emps.get(p.employeeId); const b = brs.get(p.branchId);
    if (!e || !b) continue;
    const outside = p.method === 'none';
    const buf = await drawPunchPhoto({ seed: p.id, name: e.name, female: e.gender === 'Nữ', type: p.type, at: p.at, place: outside ? (p.note || 'Ngoài công ty') : b.name, outside, kind: kindOf(b.name), distance: outside ? p.distanceM : null });
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buf);
    if (!p.photoPath) await db.punch.update({ where: { id: p.id }, data: { photoPath: rel } });
    n++;
  }
  return n;
}

if (require.main === module) {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const t0 = Date.now();
  fillDemoPhotos(db, { all: process.argv.includes('--all') || process.argv.includes('--outside'), outsideOnly: process.argv.includes('--outside') })
    .then((n) => console.log(`Đã vẽ ${n} ảnh chấm công mẫu (${((Date.now() - t0) / 1000).toFixed(1)}s)`))
    .finally(() => db.$disconnect());
}
