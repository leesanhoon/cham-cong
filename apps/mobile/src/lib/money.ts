import { useCallback, useEffect, useState } from 'react';
import { kv } from './storage';

/** Định dạng tiền: 1.234.567 đ (dấu chấm ngăn cách nghìn, không phụ thuộc Intl của máy) */
export const vnd = (n: number) => (n < 0 ? '−' : '') + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' đ';
export const num2 = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
export const HIDDEN = '••••••• đ';
export const monthText = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

/** Ẩn/hiện số tiền lương (mặc định ẩn, nhớ lựa chọn). Dùng chung tab Lương + màn chi tiết. */
const KEY = 'payslip.showAmounts';
let cached: boolean | null = null;
const subs = new Set<(v: boolean) => void>();
export function useShowAmounts(): [boolean, () => void] {
  const [show, setShow] = useState(cached ?? false);
  useEffect(() => {
    subs.add(setShow);
    if (cached === null) kv.get<boolean>(KEY, false).then((v) => { cached = v; subs.forEach((f) => f(v)); });
    return () => { subs.delete(setShow); };
  }, []);
  const toggle = useCallback(() => {
    const v = !(cached ?? false); cached = v; subs.forEach((f) => f(v)); void kv.set(KEY, v);
  }, []);
  return [show, toggle];
}
