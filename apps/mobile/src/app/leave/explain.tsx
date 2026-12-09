import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errMsg, ExplainType, MyLeave, Shift } from '@/lib/api';
import { addDays, fmtDate, serverNow, WD, weekdayOf, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Btn, Field, Notice, T, useToast } from '@/components/ui';
import { Chip, TopBar } from '@/components/leave';

const TYPES: [ExplainType, string][] = [['quen_vao', 'Quên chấm vào'], ['quen_ra', 'Quên chấm ra'], ['tre_som', 'Đi trễ / về sớm có lý do'], ['loi_thiet_bi', 'Lỗi thiết bị']];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export default function NewExplanation() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const params = useLocalSearchParams<{ date?: string; type?: string }>();
  const today = ymd(serverNow());
  const [d, setD] = useState<MyLeave | null>(null);
  const [err, setErr] = useState('');
  const [date, setDate] = useState<string>(params.date && params.date <= today ? String(params.date) : today);
  const [type, setType] = useState<ExplainType>(TYPES.some(([k]) => k === params.type) ? (params.type as ExplainType) : 'quen_vao');
  const [inTime, setIn] = useState('');
  const [outTime, setOut] = useState('');
  const [reason, setReason] = useState('');
  const [shift, setShift] = useState<Shift | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.myLeave().then(setD).catch((e) => setErr(errMsg(e))); }, []);
  // Gợi ý giờ theo ca của ngày đã chọn
  useEffect(() => {
    let live = true;
    api.schedule(date, 1).then((r) => { if (!live) return; const s = r[0]?.shift ?? null; setShift(s); setIn(s?.start ?? '08:00'); setOut(s?.end ?? '17:00'); }).catch(() => {});
    return () => { live = false; };
  }, [date]);

  const win = d?.settings.explainWindowDays ?? 7;
  const days = Array.from({ length: win + 1 }, (_, i) => addDays(today, -i));
  const needIn = type === 'quen_vao' || type === 'loi_thiet_bi';
  const needOut = type === 'quen_ra' || type === 'loi_thiet_bi';
  const limited = type !== 'tre_som';
  const over = !!d && limited && d.explainUsedThisMonth >= d.settings.explainMonthlyLimit;
  const valid = (!needIn || HM.test(inTime)) && (!needOut || HM.test(outTime)) && reason.trim().length >= 3;

  const submit = async () => {
    setSaving(true);
    try {
      await api.createExplanation({ workDate: date, type, inTime: needIn ? inTime : null, outTime: needOut ? outTime : null, reason: reason.trim() });
      toast('Đã gửi giải trình, chờ quản lý duyệt', 'ok');
      router.canGoBack() ? router.back() : router.replace('/leave');
    } catch (e) { toast(errMsg(e), 'bad'); } finally { setSaving(false); }
  };

  return (
    <View style={{ flex: 1 }}>
      <TopBar title="Giải trình chấm công" fallback="/leave" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }} keyboardShouldPersistTaps="handled">
        {err ? <Notice icon="warning-outline" title="Không tải được dữ liệu" sub={err} tone="bad" /> : null}
        {!d && !err ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
        {d ? (
          <>
            <Label>Ngày cần giải trình (trong {win} ngày gần nhất)</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((x) => <Chip key={x} label={`${x === today ? 'Hôm nay' : WD[weekdayOf(x)]} ${x.slice(8)}/${x.slice(5, 7)}`} on={x === date} onPress={() => setDate(x)} testID={'day-' + x} />)}
            </ScrollView>
            {!days.includes(date) ? <T small style={{ color: C.bad, marginTop: 6 }}>Ngày {fmtDate(date)} đã quá hạn giải trình — liên hệ quản lý.</T> : null}
            <T small muted style={{ marginTop: 6 }}>{shift ? `${/^ca /i.test(shift.name) ? shift.name : "Ca " + shift.name}: ${shift.start} – ${shift.end}` : 'Ngày này không có ca'}</T>

            <Label>Loại giải trình</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TYPES.map(([k, l]) => <Chip key={k} label={l} on={type === k} onPress={() => setType(k)} testID={'etype-' + k} />)}
            </View>
            {type === 'tre_som' ? <T small muted style={{ marginTop: 6 }}>Được duyệt thì phút trễ / về sớm của ngày này không bị tính.</T> : null}
            {over ? <T small style={{ color: C.warn, marginTop: 6 }}>Tháng này đã giải trình quên chấm {d.explainUsedThisMonth}/{d.settings.explainMonthlyLimit} lần — vẫn gửi được nhưng sẽ bị đánh dấu vượt.</T> : null}

            {needIn || needOut ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                {needIn ? <Field label="Giờ vào đề xuất" value={inTime} onChangeText={setIn} placeholder="08:00" maxLength={5} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} testID="exp-in" /> : null}
                {needOut ? <Field label="Giờ ra đề xuất" value={outTime} onChangeText={setOut} placeholder="17:00" maxLength={5} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} testID="exp-out" /> : null}
              </View>
            ) : null}
            {(needIn && inTime && !HM.test(inTime)) || (needOut && outTime && !HM.test(outTime)) ? <T small style={{ color: C.bad, marginTop: 4 }}>Giờ dạng HH:MM, ví dụ 08:05</T> : null}

            <Field label="Lý do" value={reason} onChangeText={setReason} placeholder="VD: Điện thoại hết pin lúc vào ca" maxLength={500} style={{ marginTop: 14 }} testID="exp-reason" />
            <T small muted style={{ marginTop: 6 }}>Khi được duyệt, hệ thống thêm lần chấm theo giờ đề xuất (đánh dấu “giải trình”), không sửa lần chấm cũ.</T>

            <Btn kind="primary" big title="Gửi giải trình" onPress={submit} disabled={!valid || !days.includes(date)} loading={saving} style={{ marginTop: 20 }} testID="submit-exp" />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <T b="semi" small style={{ color: C.label, marginTop: 14, marginBottom: 6 }}>{children}</T>;
