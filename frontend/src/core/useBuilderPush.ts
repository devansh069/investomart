import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { StoredSession } from './auth/session';
import { apiRequest } from './api/client';

type AlertData = { tab: 'listings' | 'inquiries' | 'notifications'; inquiryId?: string; event?: string };
type Notifications = typeof import('expo-notifications');

export function useBuilderPush(session: StoredSession | null, onAlert: (data: AlertData, opened: boolean) => void) {
  const callback = useRef(onAlert);
  callback.current = onAlert;
  const accessToken = session?.accessToken;
  const accountId = session?.account.id;
  const role = session?.account.role;

  useEffect(() => {
    const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
    if (!accessToken || !accountId || !role || !['builder', 'owner', 'broker', 'client'].includes(role)
      || !projectId || Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
    let stopped = false;
    let syncing = false;
    const subscriptions: { remove(): void }[] = [];
    const warn = () => console.warn('Builder push registration failed. Check EAS configuration and connectivity.');
    async function setup() {
      if (!(await import('expo-device')).isDevice || stopped) return;
      const notifications: Notifications = await import('expo-notifications');
      if (stopped) return;
      const parse = (notification: import('expo-notifications').Notification) => {
        const data = notification.request.content.data;
        return data && data.accountId === accountId && (data.tab === 'listings' || data.tab === 'inquiries' || data.tab === 'notifications')
          ? data as AlertData : null;
      };
      notifications.setNotificationHandler({
        handleNotification: async n => {
          const show = !stopped && !!parse(n);
          return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
        },
      });
      function open(response: import('expo-notifications').NotificationResponse) {
        const data = parse(response.notification);
        notifications.clearLastNotificationResponse();
        if (data && !stopped) callback.current(data, true);
      }
      subscriptions.push(notifications.addNotificationResponseReceivedListener(open),
        notifications.addNotificationReceivedListener(notification => {
          const data = parse(notification);
          if (data && !stopped) callback.current(data, false);
        }));
      const last = notifications.getLastNotificationResponse();
      if (last) open(last);
      if (Platform.OS === 'android') {
        await notifications.setNotificationChannelAsync('builder', {
          name: 'Property and visit updates', importance: notifications.AndroidImportance.HIGH, sound: 'default',
        });
      }
      async function sync(prompt = false, devicePushToken?: import('expo-notifications').DevicePushToken) {
        if (stopped || syncing) return;
        syncing = true;
        try {
          let permission = await notifications.getPermissionsAsync();
          if (prompt && !permission.granted && permission.canAskAgain && !stopped) {
            permission = await notifications.requestPermissionsAsync();
          }
          if (stopped) return;
          if (!permission.granted) {
            await apiRequest('me/push-device', { method: 'DELETE', accessToken });
            return;
          }
          const token = (await notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
          if (!stopped) await apiRequest('me/push-device', {
            method: 'PUT', accessToken, body: { platform: Platform.OS, token },
          });
        } catch { warn(); }
        finally { syncing = false; }
      }
      if (stopped) return;
      subscriptions.push(notifications.addPushTokenListener(token => void sync(false, token)),
        AppState.addEventListener('change', state => { if (state === 'active') void sync(); }));
      await sync(true);
    }
    void setup().catch(warn);
    return () => { stopped = true; subscriptions.forEach(subscription => subscription.remove()); };
  }, [accessToken, accountId, role]);
}
