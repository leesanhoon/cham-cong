'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AdminProvider, useAdmin } from '@/lib/admin';
import { Avatar, ErrorBox, PLAN_LABEL, Spinner } from '@/lib/ui';
import { setToken } from '@/lib/api';

const NAV: { href: string; icon: string; label: string; adminOnly?: boolean; group?: string }[] = [
  { href: '/dashboard/', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2', label: 'Tổng quan' },
  { href: '/employees/', icon: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8', label: 'Nhân viên' },
  { href: '/org/', icon: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4', label: 'Phòng ban & chi nhánh' },
  { href: '/shifts/', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 6v6l4 2', label: 'Ca & xếp ca' },
  { href: '/approvals/', icon: 'M9 12l2 2 4-4M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20', label: 'Duyệt chấm công' },
  { href: '/timesheet/', icon: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M8 2v4M16 2v4', label: 'Bảng công tháng' },
  { href: '/overtime/', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 6v6h4M17 2l3 3', label: 'Duyệt tăng ca' },
  { href: '/leave/', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 16l2 2 4-4', label: 'Đơn từ' },
  { href: '/leave/settings/', icon: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6', label: 'Nghỉ phép & giải trình', adminOnly: true },
  { href: '/payroll/', icon: 'M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 12h.01M18 12h.01', label: 'Bảng lương', adminOnly: true, group: 'Lương' },
  { href: '/payroll/settings/', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z', label: 'Cài đặt lương', adminOnly: true, group: 'Lương' },
  { href: '/payroll/import/', icon: 'M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2', label: 'Nhập lương từ Excel', adminOnly: true, group: 'Lương' },
  { href: '/import/', icon: 'M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2', label: 'Nhập từ Excel', adminOnly: true },
  { href: '/audit/', icon: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5', label: 'Nhật ký thay đổi', adminOnly: true },
  { href: '/password/', icon: 'M15 7a4 4 0 1 1-3.5 6L4 20.5V22h3v-2h2v-2h2l1.5-1.5A4 4 0 0 1 15 7zM16 8h.01', label: 'Đổi mật khẩu' },
];

function Shell({ children }: { children: ReactNode }) {
  const a = useAdmin();
  const path = usePathname() || '/';
  const norm = path.endsWith('/') ? path : path + '/';
  const items = NAV.filter((n) => !n.adminOnly || a.isAdmin);
  const cur = NAV.find((n) => n.href === norm);
  const blocked = cur?.adminOnly && !a.isAdmin;
  if (norm.startsWith('/payroll/print/')) return <>{children}</>;   // bản in phiếu lương: không có khung menu
  return (
    <div className="app">
      <aside className="side">
        <div className="brandline"><div className="logo">CC</div>
          <div style={{ minWidth: 0 }}><b style={{ color: '#fff', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.tenant.name}>{a.tenant.name.replace(/^(Công ty|Cty)\s*(TNHH|CP|cổ phần)?\s*/i, '') || a.tenant.name}</b>
            <div className="small" style={{ opacity: 0.7 }}>Mã: {a.tenant.code}{a.tenant.plan ? ' · ' + (PLAN_LABEL[a.tenant.plan] || a.tenant.plan) : ''}</div></div></div>
        <nav>{items.map((n, i) => <span key={n.href} style={{ display: 'contents' }}>{n.group && items[i - 1]?.group !== n.group && <div className="nav-group">{n.group}</div>}<Link key={n.href} href={n.href} className={n.href === norm ? 'on' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none", opacity: 0.9 }}><path d={n.icon} /></svg>{n.label}{n.href === '/approvals/' && a.pending > 0 && <span className="cnt">{a.pending}</span>}</Link></span>)}</nav>
        <div className="foot">Dữ liệu chỉ của <b>{a.tenant.code}</b>.<br />Công ty khác không xem được.</div>
      </aside>
      <div className="main">
        <div className="top">
          <h2 style={{ margin: 0, fontSize: 22 }}>{cur?.label || ''}</h2>
          <div className="grow" />
          <span className={'badge ' + (a.isAdmin ? 'brand' : 'info')}>{a.isAdmin ? 'Admin công ty' : 'Quản lý · ' + a.deptName(a.me.departmentId)}</span>
          <div className="row"><Avatar e={a.me} size={30} /><span className="small"><b>{a.me.name}</b></span></div>
          <button className="btn sm" onClick={a.logout}>Đăng xuất</button>
        </div>
        <div className="content">{blocked ? <div className="card pad center"><h3>Chỉ admin công ty mới xem được mục này</h3><Link className="btn" href="/dashboard/">Về tổng quan</Link></div> : children}</div>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AdminProvider fallback={(s) => s === 'loading' ? <Spinner /> :
      <div className="login"><div className="card stack"><ErrorBox error={s} retry={() => location.reload()} />
        <button className="btn" onClick={() => { setToken('emp', null); location.href = '/login/'; }}>Đăng nhập lại</button></div></div>}>
      <Shell>{children}</Shell>
    </AdminProvider>
  );
}