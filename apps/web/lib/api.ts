/** Gọi REST API. Production: cùng origin ('/api'). Dev/test: NEXT_PUBLIC_API=http://127.0.0.1:8099/api */
export const API_BASE = (process.env.NEXT_PUBLIC_API || '/api').replace(/\/$/, '');

export type Kind = 'emp' | 'owner';
const KEY: Record<Kind, string> = { emp: 'cc_token', owner: 'cc_owner_token' };
const LOGIN: Record<Kind, string> = { emp: '/login/', owner: '/owner/' };

export const getToken = (k: Kind = 'emp') => (typeof window === 'undefined' ? null : localStorage.getItem(KEY[k]));
export const setToken = (k: Kind, t: string | null) => { if (t) localStorage.setItem(KEY[k], t); else localStorage.removeItem(KEY[k]); };

export class ApiError extends Error { constructor(public status: number, message: string, public data?: unknown) { super(message); } }

function onUnauthorized(k: Kind) {
  setToken(k, null);
  if (typeof window !== 'undefined' && !location.pathname.startsWith(LOGIN[k])) location.href = LOGIN[k] + (k === 'emp' ? '?expired=1' : '');
}

interface Opts { method?: string; body?: unknown; form?: FormData; kind?: Kind; noRedirect?: boolean }

export async function api<T = unknown>(path: string, o: Opts = {}): Promise<T> {
  const kind = o.kind ?? 'emp';
  const h: Record<string, string> = {};
  const t = getToken(kind); if (t) h.Authorization = 'Bearer ' + t;
  let body: BodyInit | undefined;
  if (o.form) body = o.form; else if (o.body !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(o.body); }
  let res: Response;
  try { res = await fetch(API_BASE + path, { method: o.method ?? (body ? 'POST' : 'GET'), headers: h, body }); }
  catch { throw new ApiError(0, 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'); }
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (res.status === 401 && !o.noRedirect) onUnauthorized(kind);
    const m = data && typeof data === 'object' ? (Array.isArray(data.message) ? data.message.join('; ') : data.message) : null;
    throw new ApiError(res.status, m || (res.status === 403 ? 'Bạn không có quyền làm việc này' : 'Lỗi máy chủ (' + res.status + ')'), data);
  }
  return data as T;
}

/** URL có ?token= để dùng trực tiếp trong <img> / link tải */
export const authUrl = (path: string, k: Kind = 'emp') => API_BASE + path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(getToken(k) || '');
export const photoUrl = (punchId: string) => authUrl(`/punches/${punchId}/photo?v=2`);
export const docUrl = (docId: string, dl = false) => authUrl(`/documents/${docId}/file${dl ? '?download=1' : ''}`);

/** Tải file (Excel) bằng ?token=; đọc lỗi nếu có, rồi lưu file. */
export async function download(path: string, fallbackName: string) {
  let res: Response;
  try { res = await fetch(authUrl(path)); } catch { throw new ApiError(0, 'Không kết nối được máy chủ'); }
  if (!res.ok) {
    if (res.status === 401) onUnauthorized('emp');
    let m = 'Tải file lỗi (' + res.status + ')'; try { const j = await res.json(); if (j?.message) m = j.message; } catch { /* */ }
    throw new ApiError(res.status, m);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const name = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}
