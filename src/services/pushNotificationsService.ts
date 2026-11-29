import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { API_BASE_URL, apiFetch, getToken } from './authService';

export async function syncPushNotifications(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  let Notifications: typeof import('expo-notifications');
  try { Notifications = await import('expo-notifications'); } catch { return; }
  const accessToken = await getToken();
  if (!accessToken) return;
  const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

  if (!enabled) {
    await apiFetch(`${API_BASE_URL}/api/notifications/preferences`, {
      method: 'PATCH', headers, body: JSON.stringify({ enabled: false }),
    });
    return;
  }

  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'ZELQEN CORE', importance: Notifications.AndroidImportance.MAX, sound: 'default',
      vibrationPattern: [0, 250, 250, 250], lightColor: '#8B5CF6',
    });
  }

  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('Expo project ID topilmadi');
  const result = await Notifications.getExpoPushTokenAsync({ projectId });
  const registered = await apiFetch(`${API_BASE_URL}/api/notifications/push-token`, {
    method: 'POST', headers, body: JSON.stringify({ token: result.data }),
  });
  if (!registered.ok) throw new Error('Push tokenni serverga ro‘yxatdan o‘tkazib bo‘lmadi');
  await apiFetch(`${API_BASE_URL}/api/notifications/preferences`, {
    method: 'PATCH', headers, body: JSON.stringify({ enabled: true }),
  });
}

export async function removePushDevice(): Promise<void> {
  if (Platform.OS === 'web') return;
  const accessToken = await getToken();
  if (!accessToken) return;
  try {
    const Notifications = await import('expo-notifications');
    const result = await Notifications.getExpoPushTokenAsync({
      projectId: Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId,
    });
    await apiFetch(`${API_BASE_URL}/api/notifications/push-token`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: result.data }),
    });
  } catch {
    // Session cleanup must not fail if push registration is temporarily unavailable.
  }
}
