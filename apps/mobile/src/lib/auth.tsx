import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api, MeInfo, Session, setToken, setUnauthorizedHandler } from './api';
import { kv, secure } from './storage';
import { flushQueue, loadQueue, onQueueChange, QueuedPunch } from './queue';
import { setSentryUser } from './sentry';

const TOKEN_KEY = 'cc.token';
const SESSION_KEY = 'cc.session';
const LAST_KEY = 'cc.lastLogin';

interface Ctx {
  ready: boolean;
  session: Session | null;
  me: MeInfo | null;
  queue: QueuedPunch[];
  online: boolean;
  signIn: (s: Session) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
  flush: () => Promise<{ sent: number; failed: { message: string }[] } | null>;
  /** tăng mỗi lần dữ liệu chấm công thay đổi (để màn hình tải lại) */
  version: number;
  bump: () => void;
}
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export const lastLogin = {
  get: () => kv.get<{ tenantCode: string; phone: string } | null>(LAST_KEY, null),
  set: (v: { tenantCode: string; phone: string }) => kv.set(LAST_KEY, v),
};

export function AuthProvider({ children, onFlushResult }: { children: React.ReactNode; onFlushResult?: (r: { sent: number; failed: { message: string }[] }) => void }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MeInfo | null>(null);
  const [queue, setQueue] = useState<QueuedPunch[]>([]);
  const [online, setOnline] = useState(true);
  const [version, setVersion] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  useEffect(() => { setSentryUser(session?.user.id ?? null, session?.tenant.code); }, [session]);
  const cb = useRef(onFlushResult); cb.current = onFlushResult;

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const signOut = useCallback(async () => {
    setToken(null);
    await secure.del(TOKEN_KEY);
    await kv.del(SESSION_KEY);
    setSession(null); setMe(null);
  }, []);

  const refreshMe = useCallback(async () => {
    try { setMe(await api.me()); } catch { /* bỏ qua khi mất mạng */ }
  }, []);

  const signIn = useCallback(async (s: Session) => {
    setToken(s.token);
    await secure.set(TOKEN_KEY, s.token);
    await kv.set(SESSION_KEY, { user: s.user, tenant: s.tenant });
    setSession(s);
    try { setMe(await api.me()); } catch { /* ignore */ }
  }, []);

  const flush = useCallback(async () => {
    const s = sessionRef.current; if (!s) return null;
    const q = await loadQueue();
    if (!q.some((x) => x.userId === s.user.id)) return null;
    const r = await flushQueue(s.user.id);
    if (r.sent || r.failed.length) { bump(); cb.current?.(r); }
    return r;
  }, [bump]);

  // Khởi động: đọc token
  useEffect(() => {
    setUnauthorizedHandler(() => { void signOut(); });
    (async () => {
      const token = await secure.get(TOKEN_KEY);
      const saved = await kv.get<Omit<Session, 'token'> | null>(SESSION_KEY, null);
      setQueue(await loadQueue());
      if (token && saved) {
        setToken(token);
        setSession({ token, ...saved });
        try { setMe(await api.me()); } catch { /* offline / 401 handled */ }
      }
      setReady(true);
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  useEffect(() => onQueueChange(() => { void loadQueue().then(setQueue); }), []);

  // Có mạng lại / mở lại app → gửi hàng đợi
  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((st) => {
      const on = st.isConnected !== false;
      setOnline(on);
      if (on) void flush();
    });
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void flush(); });
    let onFocus: (() => void) | null = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      onFocus = () => { void flush(); };
      window.addEventListener('focus', onFocus);
      window.addEventListener('online', onFocus);
    }
    const timer = setInterval(() => { void flush(); }, 60000);
    return () => {
      unsubNet(); sub.remove(); clearInterval(timer);
      if (onFocus) { window.removeEventListener('focus', onFocus); window.removeEventListener('online', onFocus); }
    };
  }, [flush]);

  useEffect(() => { if (session) void flush(); }, [session, flush]);

  return (
    <AuthCtx.Provider value={{ ready, session, me, queue, online, signIn, signOut, refreshMe, flush, version, bump }}>
      {children}
    </AuthCtx.Provider>
  );
}
