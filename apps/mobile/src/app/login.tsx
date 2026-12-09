import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, errMsg } from '@/lib/api';
import { lastLogin, useAuth } from '@/lib/auth';
import { Btn, Field, H2, T, useToast } from '@/components/ui';
import { C } from '@/lib/theme';

type Mode = 'login' | 'activate';
const normPhone = (s: string) => s.replace(/\D/g, '');

export default function LoginScreen() {
  const { signIn } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('login');
  const [tenantCode, setTenant] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    lastLogin.get().then((v) => {
      if (v) { setTenant(v.tenantCode); setPhone(v.phone); }
    });
  }, []);

  const submit = async () => {
    setErr('');
    const tc = tenantCode.trim().toUpperCase(); const ph = normPhone(phone);
    if (!tc) return setErr('Nhập mã công ty');
    if (ph.length < 9) return setErr('Số điện thoại không hợp lệ');
    if (mode === 'activate') {
      if (!/^\d{6}$/.test(code.trim())) return setErr('Mã kích hoạt gồm 6 chữ số');
      if (password.length < 6) return setErr('Mật khẩu ít nhất 6 ký tự');
      if (password !== pw2) return setErr('Mật khẩu nhập lại không khớp');
    } else if (!password) return setErr('Nhập mật khẩu');
    setBusy(true);
    try {
      const s = mode === 'activate'
        ? await api.activate({ tenantCode: tc, phone: ph, activationCode: code.trim(), newPassword: password })
        : await api.login({ tenantCode: tc, phone: ph, password });
      await lastLogin.set({ tenantCode: tc, phone: ph });
      await signIn(s);
      toast(mode === 'activate' ? 'Kích hoạt thành công. Xin chào ' + s.user.name + '!' : 'Xin chào ' + s.user.name, 'ok');
    } catch (e) {
      setErr(errMsg(e));
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 30 }} keyboardShouldPersistTaps="handled">
          <LinearGradient colors={[C.brand2, C.brand]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}>
            <T b="x" style={{ color: '#fff', fontSize: 24, lineHeight: 30 }}>CC</T>
          </LinearGradient>
          <H2 style={{ marginTop: 16 }}>Chấm công</H2>
          <T muted>{mode === 'activate' ? 'Kích hoạt lần đầu bằng mã công ty, SĐT và mã kích hoạt do HR gửi.' : 'Đăng nhập bằng mã công ty, số điện thoại và mật khẩu của bạn.'}</T>

          <View style={{ flexDirection: 'row', marginTop: 18, borderBottomWidth: 1, borderBottomColor: C.line }}>
            {(['login', 'activate'] as Mode[]).map((m) => (
              <Pressable key={m} onPress={() => { setMode(m); setErr(''); }} style={{ paddingVertical: 9, paddingHorizontal: 14, borderBottomWidth: 2, marginBottom: -1, borderBottomColor: mode === m ? C.brand : 'transparent' }}>
                <T b="semi" style={{ color: mode === m ? C.brand : C.muted }}>{m === 'login' ? 'Đăng nhập' : 'Kích hoạt lần đầu'}</T>
              </Pressable>
            ))}
          </View>

          <View style={{ gap: 12, marginTop: 16 }}>
            <Field label="Mã công ty" value={tenantCode} onChangeText={(v) => setTenant(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="VD: ANPHAT" testID="tenant" />
            <Field label="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="09xx xxx xxx" autoComplete="tel" testID="phone" />
            {mode === 'activate' && (
              <Field label="Mã kích hoạt (6 số)" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="______" testID="code" />
            )}
            <Field label={mode === 'activate' ? 'Mật khẩu mới' : 'Mật khẩu'} value={password} onChangeText={setPassword} secureTextEntry placeholder={mode === 'activate' ? 'Ít nhất 6 ký tự' : ''} testID="password" onSubmitEditing={mode === 'login' ? submit : undefined} />
            {mode === 'activate' && (
              <Field label="Nhập lại mật khẩu" value={pw2} onChangeText={setPw2} secureTextEntry testID="password2" onSubmitEditing={submit} />
            )}
            {err ? <View style={{ backgroundColor: C.badSoft, borderRadius: 9, padding: 10 }}><T style={{ color: C.bad }}>{err}</T></View> : null}
            <Btn big kind="primary" title={mode === 'activate' ? 'Kích hoạt & đăng nhập' : 'Đăng nhập'} onPress={submit} loading={busy} testID="submit" />
            <T small muted style={{ textAlign: 'center' }}>
              {mode === 'activate' ? 'Chưa có mã kích hoạt? Liên hệ phòng nhân sự (HR).' : 'Quên mật khẩu? Nhờ HR cấp lại mã kích hoạt rồi chọn “Kích hoạt lần đầu”.'}
            </T>
            {Platform.OS === 'web' && (
              <Pressable testID="get-app" onPress={() => { window.location.href = '/download/'; }} style={{ marginTop: 6, backgroundColor: C.brandSoft, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="download-outline" size={22} color={C.brand} />
                <View style={{ flex: 1 }}>
                  <T b="semi" style={{ color: C.brand }}>Tải app về điện thoại</T>
                  <T small muted>Android: cài file APK · iPhone: thêm vào màn hình chính</T>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.brand} />
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
