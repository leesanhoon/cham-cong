import React, { useCallback } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_600SemiBold, BeVietnamPro_700Bold, BeVietnamPro_800ExtraBold } from '@expo-google-fonts/be-vietnam-pro';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ToastProvider, useToast } from '@/components/ui';
import { C } from '@/lib/theme';
import { Sentry, sentryOn } from '@/lib/sentry';

function RootStack() {
  const { ready, session } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const authed = !!session;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Protected guard={authed}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="punch" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="password" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="payslip/[month]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="leave/index" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="leave/new" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="leave/explain" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
      <Stack.Protected guard={!authed}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

function WithAuth({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const onFlush = useCallback((r: { sent: number; failed: { message: string }[] }) => {
    if (r.sent) toast(`Có mạng lại · đã gửi ${r.sent} lần chấm lưu tạm`, 'ok');
    r.failed.forEach((f) => toast('Lần chấm lưu tạm bị từ chối: ' + f.message, 'bad'));
  }, [toast]);
  return <AuthProvider onFlushResult={onFlush}>{children}</AuthProvider>;
}

function RootLayout() {
  const [loaded] = useFonts({ BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_600SemiBold, BeVietnamPro_700Bold, BeVietnamPro_800ExtraBold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={styles.stage}>
        <View style={styles.phone}>
          <ToastProvider>
            <WithAuth>
              <RootStack />
            </WithAuth>
          </ToastProvider>
        </View>
      </View>
    </SafeAreaProvider>
  );
}

// Trên web màn hình rộng: hiển thị khung điện thoại ở giữa (giống bản mẫu)
const styles = StyleSheet.create({
  stage: Platform.OS === 'web'
    ? { flex: 1, backgroundColor: '#e7efee', alignItems: 'center' }
    : { flex: 1 },
  phone: Platform.OS === 'web'
    ? { flex: 1, width: '100%', maxWidth: 440, backgroundColor: C.bg, overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,.12)' } as any
    : { flex: 1 },
});

// Bọc để bắt cả lỗi làm sập màn hình (không có DSN thì giữ nguyên)
export default sentryOn ? Sentry.wrap(RootLayout) : RootLayout;
