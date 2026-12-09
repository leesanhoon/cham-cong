import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errMsg, Shift } from '@/lib/api';
import { addDays, fmtDM, serverNow, WD, weekdayOf, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Card, H2, H3, Notice, T } from '@/components/ui';

export default function Schedule() {
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<{ date: string; shift: Shift | null }[] | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const today = ymd(serverNow());
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await api.schedule(monday, 14)); setErr(''); } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, [monday]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const weeks = rows ? [rows.slice(0, 7), rows.slice(7, 14)] : [];
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 16 + insets.top }} refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={load} />}>
      <H2>Lịch ca của tôi</H2>
      {err ? <Notice icon="warning-outline" title="Không tải được lịch ca" sub={err} tone="bad" /> : null}
      {!rows && loading ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
      {weeks.map((days, w) => (
        <View key={w}>
          <H3 style={{ marginTop: 14 }}>{w ? 'Tuần sau' : 'Tuần này'}</H3>
          <Card>
            {days.map((r, i) => (
              <View key={r.date} testID={'day-' + r.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: i === days.length - 1 ? 0 : 1, borderBottomColor: C.line2, backgroundColor: r.date === today ? C.brandSoft : undefined }}>
                <View style={{ width: 46, alignItems: 'center' }}>
                  <T small muted>{WD[weekdayOf(r.date)]}</T>
                  <T b>{fmtDM(r.date)}</T>
                </View>
                <View style={{ flex: 1 }}>
                  {r.shift ? (
                    <>
                      <T b>{r.shift.name}</T>
                      <T small muted>{r.shift.start} – {r.shift.end}{r.shift.overnight ? ' (qua đêm)' : ''}</T>
                    </>
                  ) : <T muted>Nghỉ</T>}
                </View>
                {r.shift ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.shift.color || C.brand }} /> : null}
              </View>
            ))}
          </Card>
        </View>
      ))}
      <T small muted style={{ marginTop: 12 }}>Lịch do quản lý xếp trên web. Kéo xuống để cập nhật.</T>
    </ScrollView>
  );
}
