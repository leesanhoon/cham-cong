import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api, errMsg, MyLeave } from '@/lib/api';
import { fmtDate, serverNow, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Btn, Card, Field, Notice, T, useToast } from '@/components/ui';
import { Chip, MiniCal, nd, TopBar } from '@/components/leave';

type Part = 'full' | 'am' | 'pm';
type Photo = { uri: string; mime?: string | null; name?: string | null };

export default function NewLeave() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const today = ymd(serverNow());
  const [d, setD] = useState<MyLeave | null>(null);
  const [err, setErr] = useState('');
  const [typeId, setTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [part, setPart] = useState<Part>('full');
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [preview, setPreview] = useState<{ days: number; n: number } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.myLeave().then((x) => { setD(x); setTypeId(x.types[0]?.id ?? null); }).catch((e) => setErr(errMsg(e))); }, []);

  const single = !!from && (!to || to === from);
  const end = to ?? from;
  useEffect(() => {
    if (!from || !end) { setPreview(null); return; }
    let live = true;
    api.leavePreview(from, end, single ? part : 'full').then((p) => live && setPreview({ days: p.days, n: p.dates.length })).catch(() => live && setPreview(null));
    return () => { live = false; };
  }, [from, end, part, single]);

  const pick = (x: string) => {
    if (!from || (from && to) || x < from) { setFrom(x); setTo(null); return; }
    if (x === from) return;
    setTo(x); setPart('full');
  };

  const pickPhoto = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!r.canceled && r.assets[0]) { const a = r.assets[0]; setPhoto({ uri: a.uri, mime: a.mimeType, name: a.fileName }); }
    } catch (e) { toast(errMsg(e), 'bad'); }
  };

  const type = d?.types.find((t) => t.id === typeId);
  const b = d?.balance;
  const short = !!type?.usesBalance && !!b && !!preview && !d?.settings.allowNegative && preview.days > b.remaining;
  const needDoc = !!type?.requiresDocument && !photo;
  const ok = !!type && !!from && !!preview?.n && !short && !needDoc && !saving;

  const submit = async () => {
    if (!type || !from) return;
    setSaving(true);
    try {
      await api.createLeave({ leaveTypeId: type.id, fromDate: from, toDate: end!, part: single ? part : 'full', reason: reason.trim() }, photo);
      toast('Đã gửi đơn nghỉ, chờ quản lý duyệt', 'ok');
      router.canGoBack() ? router.back() : router.replace('/leave');
    } catch (e) { toast(errMsg(e), 'bad'); } finally { setSaving(false); }
  };

  return (
    <View style={{ flex: 1 }}>
      <TopBar title="Xin nghỉ" fallback="/leave" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }} keyboardShouldPersistTaps="handled">
        {err ? <Notice icon="warning-outline" title="Không tải được dữ liệu" sub={err} tone="bad" /> : null}
        {!d && !err ? <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} /> : null}
        {d ? (
          <>
            <Label>Loại nghỉ</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {d.types.map((t) => <Chip key={t.id} label={t.name} on={t.id === typeId} onPress={() => setTypeId(t.id)} testID={'type-' + t.key} />)}
            </View>
            {type ? (
              <T small muted style={{ marginTop: 6 }}>
                {type.usesBalance ? `Trừ vào phép năm · còn ${nd(b!.remaining)} ngày` : type.paid ? 'Có lương, không trừ phép năm' : 'Không lương'}
                {type.maxDaysPerRequest ? ` · tối đa ${nd(type.maxDaysPerRequest)} ngày/lần` : ''}{type.requiresDocument ? ' · cần ảnh giấy tờ' : ''}
              </T>
            ) : null}

            <Label>Ngày nghỉ</Label>
            <Card style={{ padding: 10 }}>
              <MiniCal from={from} to={to} min={today} onPick={pick} />
              <T small muted style={{ textAlign: 'center', marginTop: 4 }}>
                {!from ? 'Chọn ngày bắt đầu' : !to ? `Từ ${fmtDate(from)} — chọn thêm ngày kết thúc nếu nghỉ nhiều ngày` : `${fmtDate(from)} → ${fmtDate(to)}`}
              </T>
            </Card>

            {single ? (
              <>
                <Label>Thời gian</Label>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {([['full', 'Cả ngày'], ['am', 'Nửa ngày sáng'], ['pm', 'Nửa ngày chiều']] as const).map(([k, l]) => <Chip key={k} label={l} on={part === k} onPress={() => setPart(k)} testID={'part-' + k} />)}
                </View>
              </>
            ) : null}

            {from && preview ? (
              <View style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: preview.n ? C.brandSoft : C.warnSoft }}>
                <T b style={{ color: preview.n ? C.brand : C.warn }} testID="leave-preview">
                  {preview.n ? `Tính ${nd(preview.days)} ngày nghỉ` : 'Không có ngày làm việc nào trong khoảng này'}
                </T>
                {preview.n ? <T small muted>Chỉ tính ngày có ca, không tính ngày nghỉ hằng tuần và ngày lễ.</T> : null}
                {short ? <T small style={{ color: C.bad }}>Không đủ phép: còn {nd(b!.remaining)} ngày.</T> : null}
              </View>
            ) : null}

            <Field label="Lý do" value={reason} onChangeText={setReason} placeholder="VD: Việc gia đình" maxLength={500} style={{ marginTop: 14 }} testID="leave-reason" />

            <Label>Ảnh giấy tờ {type?.requiresDocument ? '(bắt buộc)' : '(không bắt buộc)'}</Label>
            {photo ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Image source={{ uri: photo.uri }} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: C.line2 }} />
                <T small style={{ flex: 1 }} numberOfLines={1}>{photo.name || 'Ảnh đã chọn'}</T>
                <Pressable onPress={() => setPhoto(null)} accessibilityLabel="Bỏ ảnh" style={{ padding: 6 }}><Ionicons name="close-circle" size={22} color={C.muted} /></Pressable>
              </View>
            ) : (
              <Pressable onPress={pickPhoto} testID="pick-photo" accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, backgroundColor: '#fff' }}>
                <Ionicons name="image-outline" size={20} color={C.brand} /><T b="semi" style={{ color: C.brand }}>Chọn ảnh từ máy</T>
              </Pressable>
            )}

            <Btn kind="primary" big title="Gửi đơn nghỉ" onPress={submit} disabled={!ok} loading={saving} style={{ marginTop: 20 }} testID="submit-leave" />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <T b="semi" small style={{ color: C.label, marginTop: 14, marginBottom: 6 }}>{children}</T>;
