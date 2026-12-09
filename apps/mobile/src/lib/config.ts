import Constants from 'expo-constants';
import { Platform } from 'react-native';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; nativeApiUrl?: string };

/** Thứ tự: EXPO_PUBLIC_API_URL → app.json extra.apiUrl → web: '/api' (cùng máy chủ) | native: extra.nativeApiUrl */
export const API_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ||
  extra.apiUrl ||
  (Platform.OS === 'web' ? '/api' : extra.nativeApiUrl || 'https://chamcong-app.tanninh.id.vn/api')
).replace(/\/+$/, '');
