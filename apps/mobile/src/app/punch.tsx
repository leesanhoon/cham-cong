import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError, errMsg, NetworkError, PunchData, PunchResult, Today } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { compressPhoto, Fix, getFix, getWifi, isOnline, persistPhoto } from '@/lib/device';
import { enqueue } from '@/lib/queue';
import { kv } from '@/lib/storage';
import { distanceM, fmtDate, fmtM, hhmm, serverNow, syncServerTime, ymd } from '@/lib/time';
import { C } from '@/lib/theme';
import { Btn, Card, Field, T } from '@/components/ui';

type StepState = { ok: boolean | null; text: string; warn?: boolean };
type Phase = 'check' | 'blocked' | 'decide' | 'camera' | 'sending' | 'done';
type Outcome = { kind: 'ok' | 'pending' | 'queued'; time: string; message: string; photo: string };

const STEPS = ['Đồng bộ giờ máy chủ', 'Kiểm tra vị trí giả', 'Lấy vị trí GPS', 'Kiểm tra wifi'];

export default function PunchScreen() {
  const { type: typeParam } = useLocalSearchParams<{ type?: string }>();
  const type: 'in' | 'out' = typeParam === 'out' ? 'out' : 'in';
  const { session, bump } = useAuth();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('check');
  const [steps, setSteps] = useState<StepState[]>([]);
  const [fix, setFix] = useState<Fix | null>(null);
  const [wifi, setWifi] = useState<{ ssid: string | null; bssid: string | null }>({ ssid: null, bssid: null });
  const [today, setToday] = useState<Today | null>(null);
  const [online, setOnline] = useState(true);
  const [inZone, setInZone] = useState<boolean | null>(null);
  const [reason, setReason] = useState('');
  const [needReason, setNeedReason] = useState(false);
  const [err, setErr] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [blockedMsg, setBlockedMsg] = useState('');
  const cacheKey = 'cc.today.cache.' + session?.user.id;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // ---- Bước kiểm tra ----
  const run = useCallback(async () => {
    setPhase('check'); setSteps([]); setErr('');
    const out: StepState[] = [];
    const push = (s: StepState) => { out.push(s); setSteps([...out]); };

    // 1. giờ máy chủ + thông tin chi nhánh
    let t: Today | null = null; let on = await isOnline();
    if (on) {
      try { t = await api.today(); syncServerTime(t.serverTime); void kv.set(cacheKey, t); }
      catch (e) { if (e instanceof NetworkError) on = false; else { push({ ok: false, text: errMsg(e) }); setErr(errMsg(e)); return; } }
    }
    if (!t) { const c = await kv.get<Today | null>(cacheKey, null); if (c && c.workDate === ymd(new Date())) t = c; }
    setToday(t); setOnline(on);
    push(on ? { ok: true, text: 'Dùng giờ máy chủ: ' + hhmm(serverNow()) } : { ok: true, warn: true, text: 'Mất mạng · lưu tạm theo giờ máy, máy chủ đối chiếu khi gửi' });

    // 2-3. vị trí
    let f: Fix | null = null;
    try { f = await getFix(); } catch (e) {
      push({ ok: true, text: 'Chưa kiểm tra được (không có vị trí)' });
      push({ ok: false, warn: true, text: errMsg(e) });
    }
    if (f) {
      if (f.mocked) { push({ ok: false, text: 'Phát hiện ứng dụng giả vị trí đang bật' }); setBlockedMsg('Tắt ứng dụng giả vị trí rồi thử lại.'); setPhase('blocked'); return; }
      push({ ok: true, text: 'Không phát hiện giả lập' });
    }
    setFix(f);
    const b = t?.branch;
    let gpsOk = false;
    if (f && b) {
      const dist = distanceM(f.lat, f.lng, b.lat, b.lng);
      gpsOk = dist <= b.radiusM + Math.min(50, Math.max(0, (f.accuracy ?? 0) - 20));
      push({ ok: gpsOk, warn: !gpsOk, text: `Cách ${b.name} ${fmtM(dist)} (cho phép ${b.radiusM} m)` });
    } else if (f) push({ ok: null, warn: true, text: 'Không rõ chi nhánh — máy chủ sẽ kiểm tra' });

    // 4. wifi
    const w = await getWifi(); setWifi(w);
    push(w.ssid ? { ok: true, text: `Đang bắt “${w.ssid}” — máy chủ đối chiếu wifi công ty` } : { ok: false, warn: true, text: Platform.OS === 'web' ? 'Trình duyệt không đọc được wifi' : 'Không kết nối wifi' });

    const zone = f && b ? gpsOk : null; // null = chưa biết, để máy chủ quyết
    setInZone(zone); setNeedReason(zone === false);
    setPhase('decide');
  }, [cacheKey]);

  useEffect(() => { void run(); }, [run]);

  // ---- Gửi ----
  const submit = async (photo: string) => {
    setPhase('sending'); setErr('');
    const clientAt = serverNow().toISOString();
    const data: PunchData = { type, lat: fix?.lat ?? null, lng: fix?.lng ?? null, accuracy: fix?.accuracy ?? null, mocked: !!fix?.mocked, wifiSsid: wifi.ssid, wifiBssid: wifi.bssid, ...(reason.trim() ? { note: reason.trim() } : {}) };
    const queueIt = async () => {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await enqueue({ id, userId: session!.user.id, data: { ...data, offline: true, clientAt }, photoUri: persistPhoto(photo, id), createdAt: new Date().toISOString() });
      setOutcome({ kind: 'queued', time: hhmm(new Date(clientAt)), message: 'Không có mạng. Lần chấm đã lưu trên máy và sẽ tự gửi khi có mạng (trong 72 giờ).', photo });
      setPhase('done'); bump();
    };
    if (!online || !(await isOnline())) { await queueIt(); return; }
    try {
      const r: PunchResult = await api.punch(data, photo);
      setOutcome({ kind: r.punch.status === 'ok' ? 'ok' : 'pending', time: r.punch.time, message: r.message, photo });
      setPhase('done'); bump();
    } catch (e) {
      if (e instanceof NetworkError) { await queueIt(); return; }
      if (e instanceof ApiError && e.code === 'NEED_REASON') {
        setInZone(false); setNeedReason(true); setPhase('decide');
        setErr('Máy chủ xác định bạn đang ở ngoài công ty' + (e.body?.distance != null ? ` (cách ${fmtM(e.body.distance)})` : '') + '. Nhập lý do rồi chụp lại.');
        return;
      }
      if (e instanceof ApiError && e.status === 403) { setBlockedMsg(errMsg(e)); setPhase('blocked'); return; }
      setErr(errMsg(e)); setPhase('decide');
    }
  };

  const title = type === 'in' ? 'Chấm công vào ca' : 'Chấm công ra ca';
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 52, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: '#fff' }}>
        <Pressable onPress={close} accessibilityLabel="Đóng" testID="close" style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={24} color={C.text} />
        </Pressable>
        <T b style={{ fontSize: 16 }}>{title}</T>
      </View>

      {phase === 'camera' ? (
        <Camera onCancel={() => setPhase('decide')} onShot={submit} tenantShort={session?.tenant.code ?? ''} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + insets.bottom }} keyboardShouldPersistTaps="handled">
          {phase === 'done' && outcome ? <Result o={outcome} type={type} onDone={close} /> : (
            <>
              <Card style={{ paddingHorizontal: 14, paddingVertical: 4 }}>
                {STEPS.map((name, i) => <Step key={name} name={name} st={steps[i]} active={phase === 'check' && i === steps.length} last={i === STEPS.length - 1} />)}
              </Card>

              {phase === 'blocked' ? (
                <Card style={{ marginTop: 12, padding: 18, alignItems: 'center', borderColor: '#f3c4c4' }}>
                  <Ionicons name="ban" size={40} color={C.bad} />
                  <T b style={{ fontSize: 16, marginTop: 6 }}>Không thể chấm công</T>
                  <T small muted style={{ textAlign: 'center', marginVertical: 8 }}>{blockedMsg}</T>
                  <Btn title="Đóng" onPress={close} />
                </Card>
              ) : null}

              {phase === 'decide' || phase === 'sending' ? (
                <>
                  <Card style={[{ marginTop: 12, padding: 14 }, needReason && { borderColor: '#f6dc9a', backgroundColor: '#fffbeb' }]}>
                    {needReason ? (
                      <>
                        <T b style={{ color: C.warn }} testID="out-zone">Bạn đang ở ngoài công ty</T>
                        <T small muted>Vẫn chấm được, nhưng cần quản lý duyệt.</T>
                        <Field label="Lý do (bắt buộc)" value={reason} onChangeText={(v) => { setReason(v); if (err) setErr(''); }} placeholder="VD: Đi gặp khách ở Q.1" maxLength={300} style={{ marginTop: 10 }} testID="reason" />
                      </>
                    ) : inZone ? (
                      <>
                        <T b style={{ color: C.ok }} testID="in-zone">✓ Bạn đang ở công ty</T>
                        <T small muted>Trong bán kính cho phép{today?.branch ? ' của ' + today.branch.name : ''}</T>
                      </>
                    ) : (
                      <>
                        <T b>Chưa xác định được vị trí</T>
                        <T small muted>Máy chủ sẽ kiểm tra khi bạn gửi. Nếu ở ngoài công ty bạn sẽ được hỏi lý do.</T>
                      </>
                    )}
                    {!online ? <T small style={{ color: C.warn, marginTop: 6 }}>Đang mất mạng — lần chấm sẽ được lưu tạm trên máy.</T> : null}
                  </Card>
                  {today && !today.shift ? <T small muted style={{ marginTop: 8 }}>Hôm nay bạn không có ca — lần chấm sẽ cần quản lý duyệt.</T> : null}
                  {err ? <View style={{ backgroundColor: C.badSoft, borderRadius: 9, padding: 10, marginTop: 10 }}><T style={{ color: C.bad }} testID="punch-error">{err}</T></View> : null}
                  <Btn big kind="primary" style={{ marginTop: 12 }} loading={phase === 'sending'} testID="to-camera"
                    title="Tiếp tục · chụp ảnh xác nhận"
                    onPress={() => { if (needReason && !reason.trim()) { setErr('Nhập lý do chấm ngoài công ty'); return; } setErr(''); setPhase('camera'); }} />
                  <Btn kind="ghost" style={{ marginTop: 6 }} title="Kiểm tra lại vị trí" onPress={run} />
                </>
              ) : null}
              {phase === 'check' && err ? (
                <>
                  <View style={{ backgroundColor: C.badSoft, borderRadius: 9, padding: 10, marginTop: 10 }}><T style={{ color: C.bad }}>{err}</T></View>
                  <Btn style={{ marginTop: 10 }} title="Thử lại" onPress={run} />
                </>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Step({ name, st, active, last }: { name: string; st?: StepState; active: boolean; last: boolean }) {
  const bg = !st ? '#e2e8f0' : st.ok ? C.ok : st.warn ? C.warn : C.bad;
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line2, alignItems: 'flex-start' }}>
      {active ? <ActivityIndicator color={C.brand} style={{ width: 24, height: 24 }} /> : (
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
          {st ? <T b style={{ color: '#fff', fontSize: 13, lineHeight: 16 }}>{st.ok ? '✓' : '!'}</T> : null}
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T b>{name}</T>
        {st ? <T small muted>{st.text}</T> : null}
      </View>
    </View>
  );
}

function Camera({ onShot, onCancel, tenantShort }: { onShot: (uri: string) => void; onCancel: () => void; tenantShort: string }) {
  const [perm, request] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) void request(); }, [perm, request]);

  const snap = async () => {
    if (!ref.current || busy) return;
    setBusy(true); setErr('');
    try {
      const pic = await ref.current.takePictureAsync({ quality: 0.7, skipProcessing: true });
      if (!pic?.uri) throw new Error('Không chụp được ảnh');
      onShot(await compressPhoto(pic.uri, pic.width));
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };

  if (!perm) return <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} />;
  if (!perm.granted) return (
    <View style={{ padding: 20, alignItems: 'center', gap: 10 }}>
      <T style={{ textAlign: 'center' }}>Cần quyền camera để chụp ảnh xác nhận khi chấm công.</T>
      <Btn kind="primary" title="Cho phép camera" onPress={request} />
      <Btn title="Quay lại" onPress={onCancel} />
    </View>
  );
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <View style={{ flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0b1220', maxHeight: 520 }}>
        <CameraView ref={ref} style={{ flex: 1 }} facing="front" mirror onCameraReady={() => setReady(true)} onMountError={(e) => setErr(e.message)} />
        <View pointerEvents="none" style={{ position: 'absolute', top: '12%', left: '20%', right: '20%', bottom: '24%', borderRadius: 999, borderWidth: 3, borderColor: 'rgba(255,255,255,.8)', borderStyle: 'dashed' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: 10, bottom: 10, backgroundColor: 'rgba(0,0,0,.5)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
          <T small style={{ color: '#fff' }}>{tenantShort} · {hhmm(now)} {fmtDate(ymd(now))}</T>
          <T small style={{ color: '#fff', opacity: 0.85 }}>Camera trước · không chọn được ảnh có sẵn</T>
        </View>
      </View>
      <T small muted style={{ textAlign: 'center', marginTop: 8 }}>{err || (ready ? 'Đưa khuôn mặt vào khung rồi bấm chụp' : 'Đang mở camera…')}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginTop: 10 }}>
        <Btn kind="ghost" title="Quay lại" onPress={onCancel} />
        <Pressable onPress={snap} disabled={!ready || busy} testID="shutter" accessibilityLabel="Chụp" accessibilityRole="button"
          style={{ width: 70, height: 70, borderRadius: 35, borderWidth: 5, borderColor: C.brand, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: ready ? 1 : 0.5 }}>
          {busy ? <ActivityIndicator color={C.brand} /> : <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: C.brand2 }} />}
        </Pressable>
        <View style={{ width: 70 }} />
      </View>
    </View>
  );
}

function Result({ o, type, onDone }: { o: Outcome; type: 'in' | 'out'; onDone: () => void }) {
  const color = o.kind === 'queued' ? '#d97706' : o.kind === 'ok' ? C.ok : C.info;
  const title = o.kind === 'queued' ? 'Đã lưu tạm trên máy' : o.kind === 'ok' ? (type === 'in' ? 'Đã vào ca' : 'Đã ra ca') : 'Đã gửi, chờ duyệt';
  return (
    <View style={{ alignItems: 'center', paddingTop: 24 }} testID={'result-' + o.kind}>
      <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={o.kind === 'queued' ? 'cloud-upload-outline' : o.kind === 'ok' ? 'checkmark' : 'hourglass-outline'} size={46} color="#fff" />
      </View>
      <T b style={{ fontSize: 20, lineHeight: 26, marginTop: 16 }}>{title}</T>
      <T b style={{ fontSize: 34, lineHeight: 42 }}>{o.time}</T>
      {o.message ? <T muted style={{ textAlign: 'center', marginTop: 4 }}>{o.message}</T> : null}
      <Image source={{ uri: o.photo }} style={{ width: 120, height: 150, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#e2e8f0' }} />
      {o.kind === 'pending' ? <T small muted style={{ textAlign: 'center', marginTop: 8 }}>Quản lý sẽ thấy ảnh, vị trí và lý do của bạn.</T> : null}
      <Btn big kind="primary" title="Xong" onPress={onDone} style={{ alignSelf: 'stretch', marginTop: 16 }} testID="done" />
    </View>
  );
}
