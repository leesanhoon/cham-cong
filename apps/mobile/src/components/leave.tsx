/* Thành phần dùng chung cho màn Đơn từ (nghỉ phép, giải trình) */
import React, { useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { ReqStatus } from '@/lib/api';
import { C } from '@/lib/theme';
import { Badge, T } from './ui';

export const STATUS: Record<ReqStatus, { label: string; kind: 'warn' | 'ok' | 'bad' | 'muted' }> = {
  pending: { label: 'Chờ duyệt', kind: 'warn' }, approved: { label: 'Đã duyệt', kind: 'ok' }, rejected: { label: 'Từ chối', kind: 'bad' }, cancelled: { label: 'Đã huỷ', kind: 'muted' },
};
export const StatusChip = ({ s }: { s: ReqStatus }) => <Badge kind={STATUS[s].kind}>{STATUS[s].label}</Badge>;

/** Số ngày: 1 · 0,5 · 2,5 */
export const nd = (n: number) => String(n).replace('.', ',');

export function TopBar({ title, fallback = '/' }: { title: string; fallback?: string }) {
  const insets = useSafeAreaInsets();
  const back = () => (router.canGoBack() ? router.back() : router.replace(fallback as any));
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 }}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Quay lại" style={{ padding: 8 }}><Ionicons name="chevron-back" size={24} color={C.text} /></Pressable>
        <T b style={{ fontSize: 17, flex: 1 }}>{title}</T>
      </View>
    </View>
  );
}

/** Lựa chọn dạng chip */
export function Chip({ label, on, onPress, testID, disabled }: { label: string; on: boolean; onPress: () => void; testID?: string; disabled?: boolean }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on, disabled }} onPress={disabled ? undefined : onPress}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.brand : '#fff', opacity: disabled ? 0.45 : 1 }}>
      <T b="semi" small style={{ color: on ? '#fff' : C.text }}>{label}</T>
    </Pressable>
  );
}

export function confirmAsync(title: string, msg: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(!!globalThis.confirm?.(`${title}\n${msg}`));
  return new Promise((res) => Alert.alert(title, msg, [{ text: 'Không', style: 'cancel', onPress: () => res(false) }, { text: 'Đồng ý', style: 'destructive', onPress: () => res(true) }]));
}

const pad = (n: number) => String(n).padStart(2, '0');
const shiftMonth = (m: string, n: number) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const daysIn = (m: string) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm, 0)).getUTCDate(); };

/** Lịch tháng nhỏ chọn 1 ngày hoặc khoảng ngày (from → to) */
export function MiniCal({ from, to, min, onPick }: { from: string | null; to: string | null; min?: string; onPick: (d: string) => void }) {
  const [month, setMonth] = useState((from ?? min ?? new Date().toISOString()).slice(0, 7));
  const n = daysIn(month);
  const first = (new Date(month + '-01T00:00:00Z').getUTCDay() + 6) % 7;
  const cell = { width: `${100 / 7}%` as const, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <Pressable onPress={() => setMonth(shiftMonth(month, -1))} disabled={!!min && month <= min.slice(0, 7)} accessibilityLabel="Tháng trước" style={{ padding: 6, opacity: min && month <= min.slice(0, 7) ? 0.3 : 1 }}><Ionicons name="chevron-back" size={20} color={C.text} /></Pressable>
        <T b style={{ flex: 1, textAlign: 'center' }}>Tháng {month.slice(5)}/{month.slice(0, 4)}</T>
        <Pressable onPress={() => setMonth(shiftMonth(month, 1))} accessibilityLabel="Tháng sau" style={{ padding: 6 }}><Ionicons name="chevron-forward" size={20} color={C.text} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => <View key={w} style={[cell, { height: 26 }]}><T small muted b="semi">{w}</T></View>)}
        {Array.from({ length: first }, (_, i) => <View key={'e' + i} style={cell} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = `${month}-${pad(i + 1)}`;
          const off = !!min && d < min;
          const edge = d === from || d === to;
          const inRange = !!from && !!to && d > from && d < to;
          return (
            <Pressable key={d} testID={'cal-' + d} disabled={off} onPress={() => onPick(d)} style={cell} accessibilityLabel={d.split('-').reverse().join('/')}>
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: edge ? C.brand : inRange ? C.brandSoft : 'transparent' }}>
                <T b={edge} style={{ color: edge ? '#fff' : off ? '#c0c6d0' : C.text }}>{i + 1}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
