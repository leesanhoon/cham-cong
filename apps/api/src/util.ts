import { randomInt } from 'crypto';
export const randomCode = (n: number, chars = '0123456789') => Array.from({ length: n }, () => chars[randomInt(chars.length)]).join('');
const COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#b45309', '#4f46e5', '#be123c'];
export const colorFor = (s: string) => COLORS[[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
