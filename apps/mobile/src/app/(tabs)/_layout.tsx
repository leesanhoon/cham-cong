import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '@/lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon = (on: IconName, off: IconName) => ({ focused, color }: { focused: boolean; color: string }) => (
  <Ionicons name={focused ? on : off} size={22} color={color} />
);

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.brand,
        tabBarInactiveTintColor: C.muted,
        tabBarLabelStyle: { fontFamily: F.semibold, fontSize: 11, lineHeight: 16, paddingBottom: 2 },
        tabBarStyle: { borderTopColor: C.line, backgroundColor: '#fff', height: 66 + insets.bottom, paddingTop: 6, paddingBottom: 8 + insets.bottom },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Chấm công', tabBarIcon: icon('finger-print', 'finger-print-outline') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Lịch ca', tabBarIcon: icon('calendar', 'calendar-outline') }} />
      <Tabs.Screen name="month" options={{ title: 'Công tháng', tabBarIcon: icon('stats-chart', 'stats-chart-outline') }} />
      <Tabs.Screen name="salary" options={{ title: 'Lương', tabBarIcon: icon('wallet', 'wallet-outline') }} />
      <Tabs.Screen name="account" options={{ title: 'Tài khoản', tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
