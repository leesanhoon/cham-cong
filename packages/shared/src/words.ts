/* Đọc số tiền thành chữ tiếng Việt (dùng cho phiếu lương, chứng từ).
   Quy ước: hàng chục bằng 0 đọc "lẻ" (105 → một trăm lẻ năm); 1 sau hàng chục ≥ 2 đọc "mốt" (21 → hai mươi mốt);
   5 sau hàng chục ≥ 1 đọc "lăm" (15 → mười lăm, 25 → hai mươi lăm); nhóm 3 chữ số không đứng đầu đọc đủ "không trăm";
   nhóm toàn số 0 bỏ qua (1.000.000 → một triệu). Đơn vị: nghìn, triệu, tỷ (lặp: nghìn tỷ, triệu tỷ). */
const DIGIT = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

/** Đọc 1 nhóm 3 chữ số (0..999). full = đọc cả "không trăm" / "lẻ" khi nhóm không đứng đầu */
function group3(n: number, full: boolean): string {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10;
  const w: string[] = [];
  if (h > 0 || full) w.push(DIGIT[h], 'trăm');
  if (t === 0) { if (u > 0 && (h > 0 || full)) w.push('lẻ'); }
  else if (t === 1) w.push('mười');
  else w.push(DIGIT[t], 'mươi');
  if (u > 0) {
    if (u === 1 && t >= 2) w.push('mốt');
    else if (u === 5 && t >= 1) w.push('lăm');
    else w.push(DIGIT[u]);
  }
  return w.join(' ');
}

/** Đọc số nguyên < 1 tỷ. full = số này không phải phần đứng đầu (đọc "không trăm" ở nhóm đầu) */
function below1e9(n: number, full: boolean): string {
  const parts: string[] = [];
  const g = [Math.floor(n / 1e6), Math.floor((n % 1e6) / 1e3), n % 1e3];
  const unit = ['triệu', 'nghìn', ''];
  let started = full;
  for (let i = 0; i < 3; i++) {
    if (g[i] === 0) continue;
    parts.push(group3(g[i], started) + (unit[i] ? ' ' + unit[i] : ''));
    started = true;
  }
  return parts.join(' ');
}

/** Đọc số nguyên không âm thành chữ (chữ thường, không có "đồng"). 0 → "không" */
export function readNumberVi(input: number): string {
  let n = Math.round(Math.abs(input));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'không';
  const neg = input < 0;
  // tách theo tỷ: n = a × 1e9 + b
  const chunks: number[] = [];
  while (n > 0) { chunks.unshift(n % 1e9); n = Math.floor(n / 1e9); }
  const out: string[] = [];
  chunks.forEach((c, i) => {
    const last = i === chunks.length - 1;
    if (c > 0) out.push(below1e9(c, i > 0));
    if (!last && (c > 0 || out.length)) out.push('tỷ');
  });
  return (neg ? 'âm ' : '') + out.join(' ');
}

/** Số tiền bằng chữ, viết hoa chữ đầu: 35064456 → "Ba mươi lăm triệu không trăm sáu mươi bốn nghìn bốn trăm năm mươi sáu đồng" */
export function moneyToWordsVi(n: number): string {
  const s = readNumberVi(n) + ' đồng';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
