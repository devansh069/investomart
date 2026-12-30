import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const key = 'investormart.guest-favorites.json';

export function readGuestFavorites(): string[] {
  const file = Platform.OS === 'web' ? null : new File(Paths.document, key);
  const raw = file ? (file.exists ? file.textSync() : null) : localStorage.getItem(key);
  if (!raw) return [];
  const ids: unknown = JSON.parse(raw);
  return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
}

export function saveGuestFavorites(ids: string[]) {
  if (Platform.OS === 'web') {
    if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
    else localStorage.removeItem(key);
    return;
  }

  const file = new File(Paths.document, key);
  if (!ids.length) {
    if (file.exists) file.delete();
    return;
  }
  if (!file.exists) file.create();
  file.write(JSON.stringify(ids));
}
