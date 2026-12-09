import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, DayCode, errMsg, ExplainType, MonthData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DAY_CODE_LABEL, fmtDM, serverNow, WD, weekdayOf, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Btn, Card, H3, Notice, T } from '@/components/ui';
import { PunchRow } from '@/components/PunchRow';

const COL: Partial<Record<DayCode, string>> = { ok: C.ok, late: C.warn, absent: C.bad, noout: C.warn, noin: C.warn, pending: C.info, working: C.ok, extra: C.info };
/** Ngày có vấn đề chấm công → loại giải trình gợi ý */
const issueType = (x: { code: DayCode; late: number; early: number; leave?: unknown }): ExplainType | null =>
  x.code === 'noin' ? 'quen_vao' : x.code === 'noout' ? 'quen_ra' : x.code === 'absent' && !x.leave ? 'loi_thiet_bi' : x.late || x.early ? 'tre_som' : null;
const leaveCell = (l: { cell: string; part: string }) => (l.part === 'full' ? l.cell : '½' + l.cell);
const shiftMonth = (m: string, n: number) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export default function Month() {
  const insets = useSafeAreaInsets();
  const { version } = useAuth();
  const cur = ymd(serverNow()).slice(0, 7);
  const today = ymd(serverNow());
  const [month, setMonth] = useState(cur);
  const [d, setD] = useState<MonthData | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setD(await api.month(month)); setErr(''); } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, [month]);
  useFocusEffect(useCallback(() => { void load(); }, [load, version]));

  const [y, mm] = month.split('-');
  const first = d ? (weekdayOf(d.days[0].date) + 6) % 7 : 0;
  const punches = (d?.punches ?? []).filter((p) => !sel || p.workDate === sel);
  const selDay = sel ? d?.days.find((x) => x.date === sel) : null;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 16 + insets.top }} refreshControl={<RefreshControl refreshing={loading && !!d} onRefresh={load} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <Pressable onPress={() => { setSel(null); setD(null); setMonth(shiftMonth(month, -1)); }} accessibilityLabel="Tháng trước" style={{ padding: 6 }}><Ionicons name="chevron-back" size={22} color={C.text} /></Pressable>
        <T b style={{ fontSize: 20, lineHeight: 26, flex: 1, textAlign: 'center' }}>Công tháng {mm}/{y}</T>
        <Pressable onPress={() => { if (month < cur) { setSel(null); setD(null); setMonth(shiftMonth(month, 1)); } }} accessibilityLabel="Tháng sau" style={{ padding: 6, opacity: month < cur ? 1 : 0.3 }}><Ionicons name="chevron-forward" size={22} color={C.text} /></Pressable>
      </View>
      {err ? <Notice icon="warning-outline" title="Không tải được dữ liệu" sub={err} tone="bad" /> : null}
      {!d && loading ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
      {d ? (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Box label="Công" value={String(d.totals.work)} />
            <Box label="Đi trễ" value={String(d.totals.lateCount)} sub={`${d.totals.lateMin} phút`} color={C.warn} />
            <Box label="Vắng" value={String(d.totals.absent)} color={C.bad} />
            <Box label="Nghỉ" value={String(d.days.reduce((t, x) => t + (x.leave && !x.leave.countsAsWork ? (x.leave.part === 'full' ? 1 : 0.5) : 0), 0)).replace('.', ',')} color={C.brand} />
            <Box label="Chờ duyệt" value={String(d.totals.pending)} color={C.info} />
          </View>

          <Card style={{ marginTop: 12, padding: 12 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => <View key={w} style={cell}><T small muted b="semi">{w}</T></View>)}
              {Array.from({ length: first }, (_, i) => <View key={'e' + i} style={cell} />)}
              {d.days.map((x) => {
                const isSel = sel === x.date;
                return (
                  <Pressable key={x.date} testID={"day-" + x.date} onPress={() => setSel(isSel ? null : x.date)} style={[cell, { borderRadius: 8 }, x.date === today && { backgroundColor: C.brandSoft }, isSel && { backgroundColor: C.brand }]}>
                    <T b={x.date === today || isSel} style={isSel ? { color: '#fff' } : undefined}>{+x.date.slice(8)}</T>
                    {x.leave ? (
                      <T b style={{ fontSize: 10, lineHeight: 12, color: isSel ? '#fff' : C.brand }} testID={'leave-cell-' + x.date}>{leaveCell(x.leave)}</T>
                    ) : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: COL[x.code] ?? 'transparent' }} />}
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
              {[['Đủ', C.ok], ['Trễ/thiếu', C.warn], ['Vắng', C.bad], ['Chờ duyệt', C.info]].map(([l, c]) => (
                <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} /><T small muted>{l}</T></View>
              ))}
            </View>
          </Card>

          <H3 style={{ marginTop: 14 }}>{sel ? `Ngày ${WD[weekdayOf(sel)]} ${fmtDM(sel)}` : 'Các lần chấm trong tháng'}</H3>
          {selDay ? <T small muted style={{ marginBottom: 6 }}>{selDay.leave ? `${selDay.leave.name} (${leaveCell(selDay.leave)})${selDay.leave.part !== 'full' ? selDay.leave.part === 'am' ? ' buổi sáng' : ' buổi chiều' : ''}` : DAY_CODE_LABEL[selDay.code] || '—'}{selDay.work ? ` · ${selDay.work} công` : ''}{selDay.late ? ` · trễ ${selDay.late} phút` : ''}{selDay.early ? ` · về sớm ${selDay.early} phút` : ''}{selDay.excused ? ' · đã giải trình' : ''}</T> : null}
          {selDay && sel && sel <= today && issueType(selDay) ? (
            <Card style={{ padding: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="alert-circle-outline" size={22} color={C.warn} />
              <T small style={{ flex: 1 }}>Ngày này {selDay.code === 'noin' ? 'thiếu chấm vào' : selDay.code === 'noout' ? 'thiếu chấm ra' : selDay.code === 'absent' ? 'không có lần chấm' : 'bị tính trễ / về sớm'}. Có lý do chính đáng?</T>
              <Btn kind="primary" title="Giải trình" onPress={() => router.push({ pathname: '/leave/explain', params: { date: sel, type: issueType(selDay)! } })} testID="month-explain" />
            </Card>
          ) : null}
          {punches.length ? (
            <Card style={{ paddingHorizontal: 14 }}>
              {punches.slice(0, sel ? 50 : 30).map((p, i, a) => (
                <View key={p.id}>
                  {!sel && (i === 0 || a[i - 1].workDate !== p.workDate) ? <T small b="semi" style={{ color: C.label, marginTop: 8 }}>{WD[weekdayOf(p.workDate)]} {fmtDM(p.workDate)}</T> : null}
                  <PunchRow p={p} last={i === a.length - 1} />
                </View>
              ))}
            </Card>
          ) : <T small muted>Không có lần chấm nào.</T>}
          <T small muted style={{ marginTop: 10 }}>Bấm vào một ngày trên lịch để xem chi tiết; ngày thiếu chấm / trễ / về sớm có nút Giải trình. Ký hiệu nghỉ: P phép năm · R việc riêng · KL không lương · Ô ốm · TS thai sản · CT công tác · ½ nửa ngày.</T>
        </>
      ) : null}
    </ScrollView>
  );
}

const cell = { width: `${100 / 7}%` as const, height: 42, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 2 };

function Box({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <Card style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 2, alignItems: 'center' }}>
      <T small muted numberOfLines={1} style={{ fontSize: 11 }}>{label}</T>
      <T b style={{ fontSize: 22, lineHeight: 28, color: color ?? C.text }}>{value}</T>
      {sub ? <T small muted>{sub}</T> : null}
    </Card>
  );
}
