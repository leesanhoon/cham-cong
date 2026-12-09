import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errMsg, NetworkError, Today } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { kv } from '@/lib/storage';
import { DAY_CODE_LABEL, fmtDate, hhmm, hhmmss, serverNow, syncServerTime, toMin, WD_LONG, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Card, H3, Notice, T, useToast } from '@/components/ui';
import { PunchRow, QueuedRow } from '@/components/PunchRow';
import { Avatar } from '@/components/Avatar';

const CACHE = 'cc.today.cache';

export function Clock({ style }: { style?: any }) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(t); }, []);
  return <T b style={[{ color: '#fff', fontSize: 46, lineHeight: 52, letterSpacing: 1, marginTop: 10 }, style]} testID="clock">{hhmmss(now)}</T>;
}

export default function Home() {
  const { me, session, queue, online, version, flush } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Today | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await flush().catch(() => null);
      const t = await api.today();
      syncServerTime(t.serverTime);
      setD(t); setErr(''); setStale(false);
      void kv.set(CACHE + '.' + session?.user.id, t);
    } catch (e) {
      if (e instanceof NetworkError) {
        const c = await kv.get<Today | null>(CACHE + '.' + session?.user.id, null);
        if (c && c.workDate === ymd(new Date())) { setD(c); setStale(true); }
      }
      setErr(errMsg(e));
    } finally { setLoading(false); }
  }, [session?.user.id, flush]);

  useFocusEffect(useCallback(() => { void load(); }, [load, version]));

  const myQueue = queue.filter((q) => q.userId === session?.user.id);
  // Trạng thái nút: dựa trên next của máy chủ + lần chấm đang lưu tạm
  let next = d?.next ?? 'in';
  if (myQueue.some((q) => q.data.type === 'out')) next = 'done';
  else if (myQueue.some((q) => q.data.type === 'in') && next === 'in') next = 'out';

  const s = d?.shift ?? null;
  const valid = (d?.punches ?? []).filter((p) => p.status !== 'rejected');
  const inP = valid.find((p) => p.type === 'in');
  const outP = [...valid].reverse().find((p) => p.type === 'out');
  const qIn = myQueue.find((q) => q.data.type === 'in');
  const qOut = myQueue.find((q) => q.data.type === 'out');
  const inTime = inP?.time ?? (qIn ? hhmm(new Date(qIn.data.clientAt!)) : null);
  const outTime = outP?.time ?? (qOut ? hhmm(new Date(qOut.data.clientAt!)) : null);
  const now = serverNow();
  const nowMin = toMin(hhmm(now));
  const lateNow = s && !inTime ? nowMin - toMin(s.start) : 0;
  const today = d?.workDate ?? ymd(now);
  const wd = new Date(today + 'T00:00:00Z').getUTCDay();

  const go = () => {
    if (next === 'done') return;
    if (!d && !stale) { toast(err || 'Đang tải dữ liệu, thử lại sau', 'bad'); return; }
    router.push({ pathname: '/punch', params: { type: next } });
  };

  const sub = s
    ? next === 'in' ? (lateNow > s.graceMin ? `Đang trễ ${lateNow} phút` : 'Bấm để chấm công') : `Hết ca lúc ${s.end}`
    : 'Chấm công ngoài lịch';
  const statusText = (() => {
    if (!d) return '—';
    if (!s) return d.punches.length ? DAY_CODE_LABEL.extra : '—';
    if (d.summary.late) return `Trễ ${d.summary.late}′`;
    return DAY_CODE_LABEL[d.summary.code] || '—';
  })();

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={loading && !!d} onRefresh={load} />}>
      {!online && <View style={{ backgroundColor: '#7c2d12', padding: 4 }}><T small style={{ color: '#fff', textAlign: 'center' }}>Không có mạng · lần chấm sẽ được lưu tạm trên máy</T></View>}
      <LinearGradient colors={[C.brand, C.brand2]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ paddingTop: 14 + insets.top, paddingHorizontal: 20, paddingBottom: 70, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={me?.user.name ?? session?.user.name ?? ''} color={me?.user.color} size={38} />
          <View style={{ flex: 1 }}>
            <T b style={{ color: '#fff' }}>{me?.user.name ?? session?.user.name}</T>
            <T small style={{ color: '#fff', opacity: 0.85 }} numberOfLines={1}>{session?.tenant.name}{me?.user.title ? ' · ' + me.user.title : ''}</T>
          </View>
          <Ionicons name="notifications-outline" size={22} color="#fff" />
        </View>
        <Clock />
        <T style={{ color: '#fff', opacity: 0.9 }}>{WD_LONG[wd]}, {fmtDate(today)}</T>
      </LinearGradient>

      <Card style={{ marginTop: -52, marginHorizontal: 16, padding: 16 }}>
        {!d && loading ? <ActivityIndicator color={C.brand} style={{ marginVertical: 40 }} /> : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <T small muted>Ca hôm nay</T>
                <T b style={{ fontSize: 16 }} testID="shift-name">{s ? s.name : 'Không có ca'}</T>
              </View>
              {s ? <View style={{ backgroundColor: s.color || C.brand, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}><T b style={{ color: '#fff' }}>{s.start} – {s.end}</T></View> : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}><Ionicons name="location-outline" size={14} color={C.muted} /><T small muted>{d?.branch?.name ?? 'Chưa gán chi nhánh'}</T></View>
            <BigButton next={next} sub={sub} inTime={inTime} outTime={outTime} onPress={go} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 10 }}>
              <Stat label="Giờ vào" value={inTime ?? '--:--'} />
              <Stat label="Giờ ra" value={outTime ?? '--:--'} />
              <Stat label="Trạng thái" value={statusText} color={d?.summary.late ? C.warn : undefined} />
            </View>
          </>
        )}
      </Card>

      {stale ? <Notice icon="cloud-offline-outline" title="Đang xem dữ liệu đã lưu" sub="Không kết nối được máy chủ. Kéo xuống để tải lại." /> : null}
      {err && !d ? <Notice icon="warning-outline" title="Không tải được dữ liệu" sub={err} tone="bad" /> : null}
      {d && d.pending > 0 ? <Notice icon="hourglass-outline" title={`${d.pending} lần chấm đang chờ quản lý duyệt`} sub="do chấm ngoài vùng công ty hoặc ngoài lịch" /> : null}
      {(d?.rejected ?? []).map((r) => (
        <Notice key={r.id} tone="bad" icon="close-circle-outline" title={`Lần chấm ${r.time} ngày ${fmtDate(r.workDate)} bị từ chối`} sub={r.reviewReason ? 'Lý do: ' + r.reviewReason : undefined} />
      ))}
      {myQueue.length ? <Notice icon="cloud-upload-outline" title={`${myQueue.length} lần chấm đang lưu tạm`} sub="sẽ tự gửi khi có mạng" /> : null}

      <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 12 }}>
        <QuickBtn icon="sunny-outline" label="Xin nghỉ" onPress={() => router.push('/leave/new')} testID="home-leave" />
        <QuickBtn icon="create-outline" label="Giải trình" onPress={() => router.push('/leave/explain')} testID="home-explain" />
        <QuickBtn icon="document-text-outline" label="Đơn từ" onPress={() => router.push('/leave')} testID="home-requests" />
      </View>

      <View style={{ padding: 16 }}>
        <H3>Hoạt động hôm nay</H3>
        {myQueue.length || d?.punches.length ? (
          <Card style={{ paddingHorizontal: 14 }}>
            {myQueue.slice().reverse().map((q) => <QueuedRow key={q.id} q={q} />)}
            {(d?.punches ?? []).slice().reverse().map((p, i, a) => <PunchRow key={p.id} p={p} last={i === a.length - 1} />)}
          </Card>
        ) : <T small muted>Chưa chấm công hôm nay.</T>}
      </View>
    </ScrollView>
  );
}

function QuickBtn({ icon, label, onPress, testID }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 4 }, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={22} color={C.brand} />
      <T b="semi" small>{label}</T>
    </Pressable>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <T small muted>{label}</T>
      <T b style={color ? { color } : undefined}>{value}</T>
    </View>
  );
}

function BigButton({ next, sub, inTime, outTime, onPress }: { next: 'in' | 'out' | 'done'; sub: string; inTime: string | null; outTime: string | null; onPress: () => void }) {
  const colors: [string, string] = next === 'out' ? ['#fbbf24', '#d97706'] : next === 'done' ? ['#cbd5e1', '#cbd5e1'] : ['#2dd4bf', C.brand];
  return (
    <Pressable onPress={onPress} disabled={next === 'done'} testID="big-button" accessibilityRole="button" accessibilityLabel={next === 'in' ? 'Chấm vào' : next === 'out' ? 'Chấm ra' : 'Đã xong ca'}
      style={({ pressed }) => [{ alignSelf: 'center', marginTop: 18, marginBottom: 6, borderRadius: 85, transform: [{ scale: pressed ? 0.97 : 1 }] },
        next !== 'done' && { shadowColor: next === 'out' ? '#d97706' : C.brand, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 12 }, elevation: 8 }]}>
      <LinearGradient colors={colors} start={{ x: 0.3, y: 0.2 }} end={{ x: 0.8, y: 1 }} style={{ width: 170, height: 170, borderRadius: 85, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Ionicons name={next === 'in' ? 'finger-print' : next === 'out' ? 'log-out-outline' : 'checkmark-done'} size={34} color="#fff" />
        <T b="x" style={{ color: '#fff', fontSize: 18, lineHeight: 24 }}>{next === 'in' ? 'CHẤM VÀO' : next === 'out' ? 'CHẤM RA' : 'Đã xong ca'}</T>
        <T style={{ color: '#fff', fontSize: 12, lineHeight: 16, opacity: 0.9, textAlign: 'center', paddingHorizontal: 12 }}>{next === 'done' ? `${inTime ?? '--:--'} → ${outTime ?? '--:--'}` : sub}</T>
      </LinearGradient>
    </Pressable>
  );
}
