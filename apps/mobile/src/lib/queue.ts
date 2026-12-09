import { api, ApiError, NetworkError, PunchData } from './api';
import { kv } from './storage';
import { deletePhoto } from './device';

/** Lần chấm lưu tạm khi mất mạng */
export interface QueuedPunch { id: string; userId: string; data: PunchData; photoUri: string; createdAt: string; lastError?: string }

const KEY = 'cc.queue.v1';
let flushing: Promise<FlushResult> | null = null;
const listeners = new Set<() => void>();
export const onQueueChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach((f) => f());

export const loadQueue = () => kv.get<QueuedPunch[]>(KEY, []);
async function saveQueue(q: QueuedPunch[]) { await kv.set(KEY, q); emit(); }

export async function enqueue(item: QueuedPunch) {
  const q = await loadQueue();
  q.push(item);
  await saveQueue(q);
}

export interface FlushResult { sent: number; failed: { item: QueuedPunch; message: string }[]; remaining: number }

/** Gửi lại các lần chấm lưu tạm (của user hiện tại). Lỗi mạng → giữ lại; lỗi nghiệp vụ → bỏ và báo. */
export function flushQueue(userId: string): Promise<FlushResult> {
  if (flushing) return flushing;
  flushing = (async () => {
    const res: FlushResult = { sent: 0, failed: [], remaining: 0 };
    let q = await loadQueue();
    for (const item of q.filter((x) => x.userId === userId)) {
      try {
        await api.punch(item.data, item.photoUri);
        res.sent++;
        q = q.filter((x) => x.id !== item.id);
        deletePhoto(item.photoUri);
      } catch (e) {
        if (e instanceof NetworkError) break; // vẫn mất mạng → thử sau
        if (e instanceof ApiError && e.status === 401) break; // hết phiên → đợi đăng nhập lại
        let message = e instanceof Error ? e.message : String(e);
        // Ngoài vùng mà chưa có lý do → gửi lại kèm ghi chú mặc định để không mất lần chấm
        if (e instanceof ApiError && e.code === 'NEED_REASON' && !item.data.note) {
          try {
            await api.punch({ ...item.data, note: 'Chấm lúc mất mạng, ngoài vùng công ty' }, item.photoUri);
            res.sent++; q = q.filter((x) => x.id !== item.id); deletePhoto(item.photoUri); continue;
          } catch (e2) { message = e2 instanceof Error ? e2.message : String(e2); if (e2 instanceof NetworkError) break; }
        }
        res.failed.push({ item, message });
        q = q.filter((x) => x.id !== item.id);
        deletePhoto(item.photoUri);
      }
    }
    await saveQueue(q);
    res.remaining = q.filter((x) => x.userId === userId).length;
    return res;
  })().finally(() => { flushing = null; });
  return flushing;
}
