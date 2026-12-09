import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, F, shadow } from '@/lib/theme';

export function T({ style, b, muted, small, children, ...p }: React.ComponentProps<typeof Text> & { b?: boolean | 'semi' | 'x'; muted?: boolean; small?: boolean }) {
  return (
    <Text
      {...p}
      style={[
        { fontFamily: b === 'x' ? F.extrabold : b === 'semi' ? F.semibold : b ? F.bold : F.regular, color: muted ? C.muted : C.text, fontSize: small ? 12.5 : 14, lineHeight: small ? 18 : 21 },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export const H2 = ({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) => <T b style={[{ fontSize: 20, lineHeight: 26, marginBottom: 6 }, style]}>{children}</T>;
export const H3 = ({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) => <T b style={[{ fontSize: 16, lineHeight: 22, marginBottom: 6 }, style]}>{children}</T>;

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

type BtnKind = 'primary' | 'default' | 'danger' | 'ghost';
export function Btn({ title, onPress, kind = 'default', disabled, loading, style, big, testID }: { title: string; onPress?: () => void; kind?: BtnKind; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; big?: boolean; testID?: string }) {
  const k = kinds[kind];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [s.btn, big && { height: 46 }, { backgroundColor: k.bg, borderColor: k.border }, pressed && { opacity: 0.85 }, (disabled || loading) && { opacity: 0.5 }, style]}
    >
      {loading ? <ActivityIndicator color={k.fg} /> : <T b="semi" style={{ color: k.fg, fontSize: big ? 15 : 14 }}>{title}</T>}
    </Pressable>
  );
}
const kinds: Record<BtnKind, { bg: string; border: string; fg: string }> = {
  primary: { bg: C.brand, border: C.brand, fg: '#fff' },
  default: { bg: '#fff', border: C.line, fg: C.text },
  danger: { bg: '#fff', border: '#f3c4c4', fg: C.bad },
  ghost: { bg: 'transparent', border: 'transparent', fg: C.text },
};

export function Field({ label, style, ...p }: TextInputProps & { label: string; style?: StyleProp<ViewStyle> }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 5 }, style]}>
      <T b="semi" small style={{ color: C.label }}>{label}</T>
      <TextInput
        placeholderTextColor="#98a2b3"
        {...p}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[s.input, focus && { borderColor: C.brand2 }]}
      />
    </View>
  );
}

type BadgeKind = 'ok' | 'warn' | 'bad' | 'info' | 'brand' | 'muted';
const badgeColors: Record<BadgeKind, [string, string]> = {
  ok: [C.okSoft, C.ok], warn: [C.warnSoft, C.warn], bad: [C.badSoft, C.bad], info: [C.infoSoft, C.info], brand: [C.brandSoft, C.brand], muted: [C.line2, C.muted],
};
export function Badge({ kind = 'muted', children }: { kind?: BadgeKind; children: React.ReactNode }) {
  const [bg, fg] = badgeColors[kind];
  return <View style={[s.badge, { backgroundColor: bg }]}><T b="semi" style={{ color: fg, fontSize: 12, lineHeight: 16 }}>{children}</T></View>;
}

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export function Notice({ icon, title, sub, tone }: { icon: IconName; title: string; sub?: string; tone?: 'bad' }) {
  return (
    <View style={[s.notice, tone === 'bad' && { borderColor: '#f3c4c4' }]}>
      <Ionicons name={icon} size={22} color={tone === 'bad' ? C.bad : C.brand} />
      <View style={{ flex: 1 }}>
        <T b small>{title}</T>
        {sub ? <T small>{sub}</T> : null}
      </View>
    </View>
  );
}

// ---------- Toast ----------
type ToastKind = 'ok' | 'bad' | undefined;
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const n = useRef(0);
  const show = useCallback((msg: string, kind?: ToastKind) => {
    const id = ++n.current;
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <View pointerEvents="none" style={s.toastWrap}>
        {items.map((i) => (
          <View key={i.id} style={[s.toast, i.kind === 'ok' && { backgroundColor: '#14532d' }, i.kind === 'bad' && { backgroundColor: '#7f1d1d' }]}>
            <T b="semi" style={{ color: '#fff', textAlign: 'center' }}>{i.msg}</T>
          </View>
        ))}
      </View>
    </ToastCtx.Provider>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, ...shadow },
  btn: { height: 38, paddingHorizontal: 14, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  input: { height: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line, borderRadius: 9, backgroundColor: '#fff', fontFamily: F.regular, fontSize: 15, color: C.text },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignSelf: 'center' },
  notice: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, flexDirection: 'row', gap: 10, alignItems: 'center' },
  toastWrap: { position: 'absolute', bottom: 90, left: 16, right: 16, alignItems: 'center', gap: 8, zIndex: 100 },
  toast: { backgroundColor: C.text, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, maxWidth: 360 },
  tl: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line2, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
