import { Platform } from 'react-native';
import * as Location from 'expo-location';
import NetInfo from '@react-native-community/netinfo';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';

export interface Fix { lat: number; lng: number; accuracy: number | null; mocked: boolean }

/** Lấy vị trí hiện tại. Ném lỗi tiếng Việt nếu không có quyền / không lấy được. */
export async function getFix(): Promise<Fix> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') throw new Error('Chưa cho phép truy cập vị trí. Mở cài đặt để bật quyền vị trí cho ứng dụng.');
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Không lấy được vị trí (quá thời gian). Ra chỗ thoáng rồi thử lại.')), 20000));
  const loc = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), timeout]);
  const anyLoc = loc as Location.LocationObject & { coords: { mocked?: boolean } };
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy: loc.coords.accuracy != null ? Math.round(loc.coords.accuracy) : null,
    // Android: location.mocked (expo-location) — một số bản trả trong coords
    mocked: !!(anyLoc.mocked || anyLoc.coords.mocked),
  };
}

/** Wifi đang kết nối (chỉ có trên điện thoại, cần quyền vị trí; web luôn null). */
export async function getWifi(): Promise<{ ssid: string | null; bssid: string | null }> {
  if (Platform.OS === 'web') return { ssid: null, bssid: null };
  try {
    const st = await NetInfo.fetch('wifi');
    if (st.type === 'wifi' && st.details) {
      const ssid = st.details.ssid && st.details.ssid !== '<unknown ssid>' ? st.details.ssid : null;
      const bssid = st.details.bssid && st.details.bssid !== '02:00:00:00:00:00' ? st.details.bssid : null;
      return { ssid, bssid };
    }
  } catch { /* ignore */ }
  return { ssid: null, bssid: null };
}

export async function isOnline(): Promise<boolean> {
  try { const st = await NetInfo.fetch(); return st.isConnected !== false; } catch { return true; }
}

/** Thu nhỏ ảnh về rộng ~480px, nén JPEG. Web: trả data URL (để lưu tạm được khi mất mạng). */
export async function compressPhoto(uri: string, width?: number): Promise<string> {
  const actions = !width || width > 480 ? [{ resize: { width: 480 } }] : [];
  const r = await manipulateAsync(uri, actions, { compress: 0.6, format: SaveFormat.JPEG, base64: Platform.OS === 'web' });
  if (Platform.OS === 'web') return 'data:image/jpeg;base64,' + r.base64;
  return r.uri;
}

/** Native: chép ảnh vào thư mục bền vững để hàng đợi offline không mất khi dọn cache. */
export function persistPhoto(uri: string, id: string): string {
  if (Platform.OS === 'web' || uri.startsWith('data:')) return uri;
  try {
    const dir = new Directory(Paths.document, 'queue');
    if (!dir.exists) dir.create({ intermediates: true });
    const dest = new File(dir, id + '.jpg');
    new File(uri).copy(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}
export function deletePhoto(uri: string) {
  if (Platform.OS === 'web' || uri.startsWith('data:')) return;
  try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* ignore */ }
}
