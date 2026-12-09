import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, errMsg } from '@/lib/api';
import { C } from '@/lib/theme';
import { Btn, Field, T, useToast } from '@/components/ui';

export default function ChangePassword() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [oldPw, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/account'));

  const submit = async () => {
    if (!oldPw || !pw) return setErr('Nhập đủ mật khẩu cũ và mới');
    if (pw.length < 6) return setErr('Mật khẩu mới ít nhất 6 ký tự');
    if (pw !== pw2) return setErr('Hai lần nhập mật khẩu mới không khớp');
    setBusy(true); setErr('');
    try { await api.changePassword({ oldPassword: oldPw, newPassword: pw }); toast('Đã đổi mật khẩu', 'ok'); back(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 52, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: '#fff' }}>
        <Pressable onPress={back} accessibilityLabel="Quay lại" style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </Pressable>
        <T b style={{ fontSize: 16 }}>Đổi mật khẩu</T>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Field label="Mật khẩu hiện tại" value={oldPw} onChangeText={setOld} secureTextEntry testID="old-password" />
        <Field label="Mật khẩu mới" value={pw} onChangeText={setPw} secureTextEntry placeholder="Ít nhất 6 ký tự" testID="new-password" />
        <Field label="Nhập lại mật khẩu mới" value={pw2} onChangeText={setPw2} secureTextEntry onSubmitEditing={submit} testID="new-password2" />
        {err ? <View style={{ backgroundColor: C.badSoft, borderRadius: 9, padding: 10 }}><T style={{ color: C.bad }}>{err}</T></View> : null}
        <Btn big kind="primary" title="Lưu mật khẩu mới" onPress={submit} loading={busy} />
      </ScrollView>
    </View>
  );
}
