import React, { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, Today } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { Btn, Card, T } from '@/components/ui';
import { Avatar } from '@/components/Avatar';

const ROLE: Record<string, string> = { staff: 'Nhân viên', manager: 'Quản lý', admin: 'Quản trị' };

export default function Account() {
  const insets = useSafeAreaInsets();
  const { me, session, signOut, refreshMe, queue } = useAuth();
  const [branch, setBranch] = useState<Today['branch']>(null);
  useFocusEffect(useCallback(() => { void refreshMe(); api.today().then((t) => setBranch(t.branch)).catch(() => {}); }, [refreshMe]));

  const u = me?.user; const name = u?.name ?? session?.user.name ?? '';
  const myQueue = queue.filter((q) => q.userId === session?.user.id).length;
  const rows: [string, string][] = [
    ['Công ty', me?.tenant.name ?? session?.tenant.name ?? ''],
    ['Mã công ty', me?.tenant.code ?? session?.tenant.code ?? ''],
    ['Mã nhân viên', u?.code ?? session?.user.code ?? ''],
    ['Chức danh', u?.title ?? ''],
    ['Vai trò', ROLE[u?.role ?? session?.user.role ?? ''] ?? ''],
    ['Chi nhánh', branch?.name ?? '—'],
  ];
  const logout = () => {
    const doIt = () => { void signOut(); };
    if (myQueue && Platform.OS === 'web' && !globalThis.confirm?.(`Còn ${myQueue} lần chấm chưa gửi. Vẫn đăng xuất?`)) return;
    doIt();
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 20 + insets.top }}>
      <View style={{ alignItems: 'center', marginBottom: 14 }}>
        <Avatar name={name} color={u?.color} size={76} />
        <T b style={{ fontSize: 20, lineHeight: 26, marginTop: 10 }} testID="acc-name">{name}</T>
        <T muted>{u?.code ?? session?.user.code}{u?.title ? ' · ' + u.title : ''}</T>
      </View>
      <Card style={{ paddingHorizontal: 14 }}>
        {rows.map(([k, v], i) => (
          <View key={k} style={{ flexDirection: 'row', paddingVertical: 11, borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: C.line2 }}>
            <T muted style={{ flex: 1 }}>{k}</T>
            <T b style={{ maxWidth: '62%', textAlign: 'right' }}>{v}</T>
          </View>
        ))}
      </Card>
      <Card style={{ marginTop: 12 }}>
        <Pressable onPress={() => router.push('/leave')} testID="acc-leave" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: C.line2 }}>
          <Ionicons name="document-text-outline" size={20} color={C.brand} />
          <T b="semi" style={{ flex: 1 }}>Đơn từ: nghỉ phép, giải trình</T>
          <Ionicons name="chevron-forward" size={18} color={C.muted} />
        </Pressable>
        <Pressable onPress={() => router.push('/password')} testID="change-password" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
          <Ionicons name="key-outline" size={20} color={C.brand} />
          <T b="semi" style={{ flex: 1 }}>Đổi mật khẩu</T>
          <Ionicons name="chevron-forward" size={18} color={C.muted} />
        </Pressable>
      </Card>
      {myQueue ? <T small style={{ color: C.warn, marginTop: 10 }}>Còn {myQueue} lần chấm lưu tạm chưa gửi — đăng xuất sẽ không mất, đăng nhập lại để gửi.</T> : null}
      <Btn kind="danger" title="Đăng xuất" onPress={logout} style={{ marginTop: 14 }} testID="logout" />
      <T small muted style={{ textAlign: 'center', marginTop: 12 }}>Quên mật khẩu? Nhờ HR cấp mã kích hoạt mới.</T>
    </ScrollView>
  );
}
