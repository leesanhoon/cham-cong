import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError, errMsg, PayslipRow } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { HIDDEN, monthText, useShowAmounts, vnd } from '@/lib/money';
import { C } from '@/lib/theme';
import { Badge, Card, Notice, T } from '@/components/ui';

export default function Salary() {
  const insets = useSafeAreaInsets();
  const { version } = useAuth();
  const [rows, setRows] = useState<PayslipRow[] | null>(null);
  const [err, setErr] = useState(''); const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(false);
  const [show, toggle] = useShowAmounts();

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await api.payslips()); setErr(''); setOff(false); }
    catch (e) { if (e instanceof ApiError && e.code === 'PAYSLIPS_OFF') { setOff(true); setRows([]); setErr(''); } else setErr(errMsg(e)); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load, version]));

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 16 + insets.top }} refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={load} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
        <T b style={{ fontSize: 20, lineHeight: 26, flex: 1 }}>Phiếu lương</T>
        <Pressable onPress={toggle} testID="eye-toggle" accessibilityRole="button" accessibilityLabel={show ? 'Ẩn số tiền' : 'Hiện số tiền'} hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: C.brandSoft }}>
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={18} color={C.brand} />
          <T b="semi" small style={{ color: C.brand }}>{show ? 'Ẩn số tiền' : 'Hiện số tiền'}</T>
        </Pressable>
      </View>
      {err ? <Notice icon="warning-outline" title="Không tải được phiếu lương" sub={err} tone="bad" /> : null}
      {!rows && loading ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
      {off ? <Notice icon="lock-closed-outline" title="Công ty chưa bật xem phiếu lương trên app" sub="Liên hệ bộ phận nhân sự để nhận phiếu lương." /> : null}
      {rows && !rows.length && !off ? (
        <View style={{ alignItems: 'center', marginTop: 50, gap: 10 }} testID="payslip-empty">
          <Ionicons name="wallet-outline" size={48} color={C.muted} />
          <T b style={{ fontSize: 16 }}>Chưa có phiếu lương nào được chốt</T>
          <T small muted style={{ textAlign: 'center', maxWidth: 280 }}>Phiếu lương hiện ở đây sau khi công ty chốt bảng lương tháng.</T>
        </View>
      ) : null}
      {rows?.map((r) => (
        <Pressable key={r.runId} testID={'payslip-' + r.month} onPress={() => router.push({ pathname: '/payslip/[month]', params: { month: r.month } })} style={({ pressed }) => [{ marginBottom: 10 }, pressed && { opacity: 0.85 }]}>
          <Card style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <T b style={{ color: C.brand, fontSize: 15, lineHeight: 18 }}>T{+r.month.slice(5)}</T>
              <T style={{ color: C.brand, fontSize: 10, lineHeight: 12 }}>{r.month.slice(0, 4)}</T>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T b="semi">Tháng {monthText(r.month)}</T>
                <Badge kind={r.status === 'da_tra' ? 'ok' : 'info'}>{r.status === 'da_tra' ? 'Đã trả' : 'Đã chốt'}</Badge>
              </View>
              <T small muted>Thực nhận</T>
              <T b style={{ fontSize: 22, lineHeight: 28, color: C.brand }} testID={'net-' + r.month}>{show ? vnd(r.thucNhan) : HIDDEN}</T>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Card>
        </Pressable>
      ))}
      {rows?.length ? <T small muted style={{ marginTop: 4 }}>Chỉ hiện các tháng công ty đã chốt bảng lương. Thắc mắc về số liệu, liên hệ bộ phận nhân sự.</T> : null}
    </ScrollView>
  );
}
