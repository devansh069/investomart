import { apiRequest, ApiError } from '../api/client';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'investormart.session.v1';
const LOCATION_PREF_KEY = 'investormart.location_pref.v1';

export interface StoredSession {
  accessToken: string;
  expiresAt: string;
  account: {
    id: string;
    phone: string;
    name?: string | null;
    profile?: Record<string, unknown>;
    avatar_url?: string | null;
    cover_url?: string | null;
    inquiries_count?: number;
    email?: string | null;
    role: 'client' | 'builder' | 'owner' | 'broker' | 'admin';
    provider_type?: 'builder' | 'owner' | 'broker' | null;
    company_name?: string | null;
    preferred_city?: string | null;
    location_prompted?: boolean;
    is_admin: boolean;
    requires_role_selection?: boolean;
  };
}

export interface StoredLocationPreference {
  city: string;
  prompted: boolean;
}

export async function readSession(): Promise<StoredSession | null> {
  const serialized = await SecureStore.getItemAsync(SESSION_KEY);
  if (!serialized) return null;

  let session: StoredSession;
  try {
    session = JSON.parse(serialized);
    if (!session?.accessToken || !session.account) throw new Error('Invalid session');
  } catch {
    await clearSession();
    return null;
  }

  // Older app versions did not store a deadline. Preserve the original login time.
  if (!session.expiresAt) {
    try {
      const response = await apiRequest<{ expires_at: string }>('me', { accessToken: session.accessToken });
      session.expiresAt = response.data.expires_at;
      if (session.expiresAt) await saveSession(session);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      return null;
    }
  }
  if (!(Date.parse(session.expiresAt) > Date.now())) {
    await clearSession();
    return null;
  }
  return session;
}

export async function saveSession(session: StoredSession): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function readLocationPreference(): Promise<StoredLocationPreference | null> {
  const serialized = await SecureStore.getItemAsync(LOCATION_PREF_KEY);
  if (!serialized) return null;

  try {
    return JSON.parse(serialized) as StoredLocationPreference;
  } catch {
    await SecureStore.deleteItemAsync(LOCATION_PREF_KEY);
    return null;
  }
}

export async function saveLocationPreference(pref: StoredLocationPreference): Promise<void> {
  await SecureStore.setItemAsync(LOCATION_PREF_KEY, JSON.stringify(pref));
}
