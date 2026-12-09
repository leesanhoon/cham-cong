import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Lưu bí mật (token): SecureStore trên điện thoại, localStorage trên web. */
export const secure = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') { try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; } }
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string) {
    if (Platform.OS === 'web') { try { globalThis.localStorage?.setItem(key, value); } catch { /* ignore */ } return; }
    await SecureStore.setItemAsync(key, value);
  },
  async del(key: string) {
    if (Platform.OS === 'web') { try { globalThis.localStorage?.removeItem(key); } catch { /* ignore */ } return; }
    await SecureStore.deleteItemAsync(key);
  },
};

/** Dữ liệu thường (JSON) */
export const kv = {
  async get<T>(key: string, def: T): Promise<T> {
    try { const s = await AsyncStorage.getItem(key); return s ? (JSON.parse(s) as T) : def; } catch { return def; }
  },
  async set(key: string, value: unknown) { await AsyncStorage.setItem(key, JSON.stringify(value)); },
  async del(key: string) { await AsyncStorage.removeItem(key); },
};
