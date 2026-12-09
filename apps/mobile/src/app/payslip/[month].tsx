import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { payslipSections } from '@cc/shared/src/payroll';
import { api, errMsg, Payslip } from '@/lib/api';
import { HIDDEN, monthText, num2, useShowAmounts, vnd } from '@/lib/money';
import { C } from '@/lib/theme';
import { Badge, Card, Notice, T } from '@/components/ui';

const ADJ: Record<string, string> = { thuong: 'Thưởng', khau_tru: 'Khấu trừ', truy_linh: 'Truy lĩnh', tam_ung: 'Tạm ứng' };

export default function PayslipDetail() {
  const insets = useSafeAreaInsets();
  const { month } = useLocalSearchParams<{ month: string }>();
  const [p, setP] = useState<Payslip | null>(null);
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(false);
  const [show, toggle] = useShowAmounts();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/salary'));

  const load = useCallback(async () => {
    if (!month) return; setLoading(true);
    try { setP(await api.payslip(String(month))); setErr(''); } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const money = (n: number) => (show ? vnd(n) : HIDDEN);
  const secs = p ? payslipSections(p.lines) : [];
  const adjNotes = p?.adjustments.filter((a) => a.note) ?? [];

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: '#fff' }}>
        <Pressable onPress={back} accessibilityLabel="Quay lại" style={{ padding: 8 }}><Ionicons name="chevron-back" size={24} color={C.text} /></Pressable>
        <T b style={{ fontSize: 17, flex: 1 }}>Phiếu lương {month ? monthText(String(month)) : ''}</T>
        <Pressable onPress={toggle} testID="eye-toggle-detail" accessibilityRole="button" accessibilityLabel={show ? 'Ẩn số tiền' : 'Hiện số tiền'} style={{ padding: 8 }}>
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={C.brand} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading && !!p} onRefresh={load} />}>
        {err ? <Notice icon="warning-outline" title="Không xem được phiếu lương" sub={err} tone="bad" /> : null}
        {!p && loading ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
        {p ? (
          <>
            <Card style={{ padding: 16, backgroundColor: C.brand, borderColor: C.brand }}>
              <T small style={{ color: '#d5f3ef' }}>{p.company}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                <T b style={{ color: '#fff', fontSize: 15 }}>Thực nhận tháng {monthText(p.month)}</T>
                <Badge kind={p.status === 'da_tra' ? 'ok' : 'info'}>{p.status === 'da_tra' ? 'Đã trả' : 'Đã chốt'}</Badge>
              </View>
              <T b="x" style={{ color: '#fff', fontSize: 30, lineHeight: 38, marginTop: 4 }} testID="net-amount">{money(p.thucNhan)}</T>
              <T small style={{ color: '#d5f3ef', marginTop: 2 }}>{p.employee.name} · {p.employee.code}{p.employee.title ? ' · ' + p.employee.title : ''}</T>
              <T small style={{ color: '#d5f3ef' }}>{p.employee.department}{p.employee.bankAccount ? ` · TK ${p.employee.bankName ? p.employee.bankName + ' ' : ''}${p.employee.bankAccount}` : ''}</T>
            </Card>

            {secs.map((s) => s.key === 'thuc_nhan' ? (
              <Card key={s.key} style={{ marginTop: 12, padding: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: C.brandSoft, borderColor: C.brandSoft }}>
                <T b style={{ flex: 1, fontSize: 16, color: C.brand }}>THỰC NHẬN</T>
                <T b="x" style={{ fontSize: 18, color: C.brand }} testID="net-total">{money(s.total!.amount)}</T>
              </Card>
            ) : (
              <View key={s.key} style={{ marginTop: 14 }} testID={'sec-' + s.key}>
                <T b="semi" small style={{ color: C.label, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>{s.title}</T>
                <Card style={{ paddingHorizontal: 14 }}>
                  {s.lines.length ? s.lines.map((l, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: i === s.lines.length - 1 && !s.total ? 0 : 1, borderBottomColor: C.line2 }}>
                      <View style={{ flex: 1 }}>
                        <T>{l.label}</T>
                        {l.detail ? <T small muted style={{ fontSize: 11.5, lineHeight: 16 }}>{l.detail}</T> : null}
                      </View>
                      <T b="semi" style={{ color: l.amount < 0 ? C.bad : C.text }}>{s.unit === 'cong' ? num2(l.amount) + ' công' : money(l.amount)}</T>
                    </View>
                  )) : <T small muted style={{ paddingVertical: 10 }}>Không có</T>}
                  {s.total && s.lines.length ? (
                    <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
                      <T b style={{ flex: 1 }}>{s.total.label}</T>
                      <T b style={{ color: s.total.amount < 0 ? C.bad : C.text }}>{money(s.total.amount)}</T>
                    </View>
                  ) : null}
                  {s.key === 'cong' && p.attendance ? <T small muted style={{ paddingBottom: 10 }}>Đi trễ {p.attendance.lateCount} lần / {p.attendance.lateMinutes} phút · về sớm {p.attendance.earlyMinutes} phút{p.payType === 'gio' ? ` · ${num2(p.attendance.workedHours)} giờ làm` : ''}</T> : null}
                  {s.key === 'bao_hiem' && p.insurance && !p.insurance.on ? <T small muted style={{ paddingBottom: 10 }}>{p.insurance.why}</T> : null}
                </Card>
              </View>
            ))}

            {adjNotes.length ? (
              <View style={{ marginTop: 14 }}>
                <T b="semi" small style={{ color: C.label, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Ghi chú điều chỉnh</T>
                <Card style={{ paddingHorizontal: 14 }}>
                  {adjNotes.map((a, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: i === adjNotes.length - 1 ? 0 : 1, borderBottomColor: C.line2 }}>
                      <T style={{ flex: 1 }}>{ADJ[a.type] ?? a.type}: {a.note}</T>
                      <T b="semi">{money(a.type === 'thuong' || a.type === 'truy_linh' ? a.amount : -a.amount)}</T>
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}
            <T small muted style={{ marginTop: 14 }}>Phiếu lương lập từ bảng lương công ty đã chốt. Thắc mắc về số liệu, liên hệ bộ phận nhân sự.</T>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
