'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api';
import type { Branch, Department, Me, Shift, Tenant } from './types';

export interface AdminCtx {
  me: Me; tenant: Tenant; isAdmin: boolean;
  depts: Department[]; branches: Branch[]; shifts: Shift[];
  pending: number;
  refreshRefs: () => Promise<void>;
  refreshPending: () => void;
  deptName: (id?: string | null) => string;
  branchName: (id?: string | null) => string;
  shiftById: (id?: string | null) => Shift | undefined;
  /** Phòng ban trong phạm vi (manager: phòng mình + con), sắp theo cây, kèm độ sâu */
  deptTree: { d: Department; lvl: number }[];
  logout: () => void;
}
const Ctx = createContext<AdminCtx | null>(null);
export const useAdmin = () => { const c = useContext(Ctx); if (!c) throw new Error('useAdmin ngoài AdminProvider'); return c; };

export function AdminProvider({ children, fallback }: { children: ReactNode; fallback: (state: 'loading' | string) => ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [depts, setDepts] = useState<Department[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [pending, setPending] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const refreshRefs = useCallback(async () => {
    const [d, b, s] = await Promise.all([api<Department[]>('/departments'), api<Branch[]>('/branches'), api<Shift[]>('/shifts')]);
    setDepts(d); setBranches(b); setShifts(s);
  }, []);
  const refreshPending = useCallback(() => { api<unknown[]>('/punches?status=pending').then((r) => setPending(r.length)).catch(() => {}); }, []);

  useEffect(() => {
    if (!getToken('emp')) { location.replace('/login/'); return; }
    (async () => {
      try {
        const r = await api<{ kind: string; tenant: Tenant; user: Me }>('/auth/me');
        if (r.kind !== 'emp') { setToken('emp', null); location.replace('/login/'); return; }
        if (r.user.role === 'staff') { setToken('emp', null); location.replace('/login/?staff=1'); return; }
        setMe(r.user); setTenant(r.tenant);
        await refreshRefs(); refreshPending();
      } catch (e: any) { setErr(e?.message || 'Lỗi tải dữ liệu'); }
    })();
  }, [refreshRefs, refreshPending]);

  const value = useMemo<AdminCtx | null>(() => {
    if (!me || !tenant) return null;
    const dm = new Map(depts.map((d) => [d.id, d])), bm = new Map(branches.map((b) => [b.id, b])), sm = new Map(shifts.map((s) => [s.id, s]));
    // phạm vi của quản lý: phòng mình + con
    let scope: Set<string> | null = null;
    if (me.role !== 'admin') { scope = new Set([me.departmentId]); let grow = true; while (grow) { grow = false; for (const d of depts) if (d.parentId && scope.has(d.parentId) && !scope.has(d.id)) { scope.add(d.id); grow = true; } } }
    const tree: { d: Department; lvl: number }[] = [];
    const walk = (p: string | null, lvl: number) => depts.filter((d) => (d.parentId ?? null) === p).forEach((d) => { if (!scope || scope.has(d.id)) tree.push({ d, lvl }); walk(d.id, lvl + 1); });
    walk(null, 0);
    return {
      me, tenant, isAdmin: me.role === 'admin', depts, branches, shifts, pending, refreshRefs, refreshPending,
      deptName: (id) => (id && dm.get(id)?.name) || '—', branchName: (id) => (id && bm.get(id)?.name) || '—', shiftById: (id) => (id ? sm.get(id) : undefined),
      deptTree: tree,
      logout: () => { setToken('emp', null); location.href = '/login/?cty=' + encodeURIComponent(tenant.code); },
    };
  }, [me, tenant, depts, branches, shifts, pending, refreshRefs, refreshPending]);

  if (err) return <>{fallback(err)}</>;
  if (!value) return <>{fallback('loading')}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function DeptOptions({ all, allLabel = 'Tất cả phòng ban' }: { all?: boolean; allLabel?: string }) {
  const { deptTree } = useAdmin();
  return <>{all && <option value="">{allLabel}</option>}{deptTree.map(({ d, lvl }) => <option key={d.id} value={d.id}>{'— '.repeat(lvl)}{d.name}</option>)}</>;
}
export function BranchOptions({ all }: { all?: boolean }) {
  const { branches } = useAdmin();
  return <>{all && <option value="">Tất cả chi nhánh</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</>;
}
