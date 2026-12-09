import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, errMsg, Explanation, LeaveRequest, MyLeave } from '@/lib/api';
import { fmtDate, fmtDM, WD, weekdayOf } from '@/lib/time';
import { C } from '@/lib/theme';
import { Btn, Card, H3, Notice, T, useToast } from '@/components/ui';
import { confirmAsync, nd, StatusChip, TopBar } from '@/components/leave';

export default function LeaveHome() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [d, setD] = useState<MyLeave | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'leave' | 'explain'>('leave');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setD(await api.myLeave()); setErr(''); } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const cancelLeave = async (r: LeaveRequest) => {
    if (!(await confirmAsync('Huỷ đơn nghỉ?', `${r.type?.name ?? 'Đơn nghỉ'} ${range(r)}`))) return;
    setBusy(r.id);
    try { await api.cancelLeave(r.id); toast('Đã huỷ đơn nghỉ', 'ok'); await load(); } catch (e) { toast(errMsg(e), 'bad'); } finally { setBusy(null); }
  };
  const cancelExp = async (x: Explanation) => {
    if (!(await confirmAsync('Huỷ giải trình?', `${x.typeLabel} ngày ${fmtDate(x.workDate)}`))) return;
    setBusy(x.id);
    try { await api.cancelExplanation(x.id); toast('Đã huỷ giải trình', 'ok'); await load(); } catch (e) { toast(errMsg(e), 'bad'); } finally { setBusy(null); }
  };

  const b = d?.balance;
  return (
    <View style={{ flex: 1 }}>
      <TopBar title="Đơn từ" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading && !!d} onRefresh={load} />}>
        {err ? <Notice icon="warning-outline" title="Không tải được dữ liệu" sub={err} tone="bad" /> : null}
        {!d && loading ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
        {d && b ? (
          <>
            <Card style={{ padding: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="sunny-outline" size={24} color={C.brand} /></View>
                <View style={{ flex: 1 }}>
                  <T small muted>Phép năm {b.year}</T>
                  <T b style={{ fontSize: 22, lineHeight: 28 }} testID="leave-remaining">Còn {nd(b.remaining)} ngày phép</T>
                </View>
              </View>
              <View style={{ flexDirection: 'row', marginTop: 12, borderTopWidth: 1, borderTopColor: C.line2, paddingTop: 10 }}>
                <Num label="Được hưởng" v={b.entitlement} />
                <Num label="Năm trước" v={b.carriedUsable} />
                <Num label="Đã nghỉ" v={b.used} />
                <Num label="Chờ duyệt" v={b.pending} color={b.pending ? C.warn : undefined} />
              </View>
              <T small muted style={{ marginTop: 8 }}>
                {b.prorated ? `Năm đầu: tính theo ${b.months} tháng làm việc. ` : ''}
                {b.seniority ? `Gồm ${b.seniority} ngày thâm niên. ` : ''}
                {b.adjustments ? `Điều chỉnh ${b.adjustments > 0 ? '+' : ''}${nd(b.adjustments)} ngày. ` : ''}
                {b.carriedExpired ? `${nd(b.carriedExpired)} ngày phép năm trước đã hết hạn (${fmtDate(b.carryExpiry!)}).` : b.carryExpiry && b.carriedUsable ? `Phép năm trước dùng đến ${fmtDate(b.carryExpiry)}.` : ''}
              </T>
            </Card>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Btn kind="primary" big title="Xin nghỉ" onPress={() => router.push('/leave/new')} style={{ flex: 1 }} testID="new-leave" />
              <Btn big title="Giải trình chấm công" onPress={() => router.push('/leave/explain')} style={{ flex: 1.3 }} testID="new-explain" />
            </View>

            <View style={{ flexDirection: 'row', marginTop: 18, backgroundColor: C.line2, borderRadius: 10, padding: 3 }}>
              {([['leave', `Đơn nghỉ (${d.requests.length})`], ['explain', `Giải trình (${d.explanations.length})`]] as const).map(([k, l]) => (
                <Pressable key={k} onPress={() => setTab(k)} testID={'tab-' + k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}
                  style={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: tab === k ? '#fff' : 'transparent' }}>
                  <T b="semi" small style={{ color: tab === k ? C.text : C.muted }}>{l}</T>
                </Pressable>
              ))}
            </View>

            {tab === 'leave' ? (
              d.requests.length ? d.requests.map((r) => (
                <Card key={r.id} style={{ marginTop: 10, padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.type?.color ?? C.brand }} />
                    <T b style={{ flex: 1 }} numberOfLines={1}>{r.type?.name ?? 'Nghỉ'}</T>
                    <StatusChip s={r.status} />
                  </View>
                  <T style={{ marginTop: 4 }}>{range(r)} · <T b>{nd(r.days)} ngày</T>{r.part !== 'full' ? ` · ${r.partLabel}` : ''}</T>
                  {r.reason ? <T small muted numberOfLines={2}>Lý do: {r.reason}</T> : null}
                  {r.hasFile ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="attach" size={14} color={C.muted} /><T small muted>Có đính kèm giấy tờ</T></View> : null}
                  {r.status === 'rejected' && r.reviewReason ? <T small style={{ color: C.bad }}>Lý do từ chối: {r.reviewReason}</T> : null}
                  {r.status === 'pending' || (r.status === 'approved' && r.fromDate > d.today) ? (
                    <Btn kind="danger" title="Huỷ đơn" onPress={() => cancelLeave(r)} loading={busy === r.id} style={{ marginTop: 10, alignSelf: 'flex-start', height: 34 }} testID={'cancel-leave-' + r.id} />
                  ) : null}
                </Card>
              )) : <Empty text="Chưa có đơn nghỉ nào." />
            ) : (
              <>
                <T small muted style={{ marginTop: 10 }}>Giải trình ngày trong {d.settings.explainWindowDays} ngày gần nhất · quên chấm tháng này: {d.explainUsedThisMonth}/{d.settings.explainMonthlyLimit} lần</T>
                {d.explanations.length ? d.explanations.map((x) => (
                  <Card key={x.id} style={{ marginTop: 10, padding: 14 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <T b style={{ flex: 1 }} numberOfLines={1}>{x.typeLabel}</T>
                      <StatusChip s={x.status} />
                    </View>
                    <T style={{ marginTop: 4 }}>{WD[weekdayOf(x.workDate)]} {fmtDate(x.workDate)}{x.inTime ? ` · vào ${x.inTime}` : ''}{x.outTime ? ` · ra ${x.outTime}` : ''}</T>
                    <T small muted numberOfLines={2}>Lý do: {x.reason}</T>
                    {x.overLimit ? <T small style={{ color: C.warn }}>Vượt số lần giải trình trong tháng</T> : null}
                    {x.status === 'rejected' && x.reviewReason ? <T small style={{ color: C.bad }}>Lý do từ chối: {x.reviewReason}</T> : null}
                    {x.status === 'pending' ? <Btn kind="danger" title="Huỷ" onPress={() => cancelExp(x)} loading={busy === x.id} style={{ marginTop: 10, alignSelf: 'flex-start', height: 34 }} testID={'cancel-exp-' + x.id} /> : null}
                  </Card>
                )) : <Empty text="Chưa có giải trình nào." />}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const range = (r: LeaveRequest) => (r.fromDate === r.toDate ? `${WD[weekdayOf(r.fromDate)]} ${fmtDate(r.fromDate)}` : `${fmtDM(r.fromDate)} → ${fmtDate(r.toDate)}`);

function Num({ label, v, color }: { label: string; v: number; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T b style={{ fontSize: 17, color: color ?? C.text }}>{nd(v)}</T>
      <T small muted style={{ fontSize: 11.5 }}>{label}</T>
    </View>
  );
}
const Empty = ({ text }: { text: string }) => <T small muted style={{ marginTop: 14, textAlign: 'center' }}>{text}</T>;
