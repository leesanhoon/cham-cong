'use client';
import { useEffect } from 'react';
import { getToken } from '@/lib/api';
import { Spinner } from '@/lib/ui';

export default function Home() {
  useEffect(() => { location.replace(getToken('emp') ? '/dashboard/' : '/login/'); }, []);
  return <Spinner text="Đang chuyển trang…" />;
}
