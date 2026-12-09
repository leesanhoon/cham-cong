import React from 'react';
import { View } from 'react-native';
import { T } from './ui';
import { C } from '@/lib/theme';

export function Avatar({ name, color, size = 34 }: { name: string; color?: string | null; size?: number }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts.length > 1 ? parts[parts.length - 2][0] : '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color || C.brand2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,.6)' }}>
      <T b style={{ color: '#fff', fontSize: size * 0.38, lineHeight: size * 0.5 }}>{ini}</T>
    </View>
  );
}
