import Constants from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { assertSupabaseConfigured, invokeEdgeFunction, isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { NotificationRow } from '@/types/database';

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotificationsAsync(): Promise<{
  token: string | null;
  status: string;
}> {
  if (Platform.OS === 'android') {
    await setNotificationChannelAsync('workdo_updates', {
      name: 'Workdo Booking & Request Updates',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1B5E3F',
    });
  }

  if (!Device.isDevice) {
    return { token: null, status: 'simulator_no_push_token' };
  }

  const { status: existingStatus } = await getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return { token: null, status: finalStatus };
  }

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

  if (!projectId || projectId.includes('your-eas-project-id')) {
    return { token: null, status: 'missing_eas_project_id' };
  }

  const tokenData = await getExpoPushTokenAsync({ projectId });
  if (isSupabaseConfigured && tokenData.data) {
    await invokeEdgeFunction('auth-account-action', {
      action: 'register_push_token',
      expoPushToken: tokenData.data,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
  }

  return { token: tokenData.data, status: 'granted' };
}

export async function fetchMyNotifications(): Promise<NotificationRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as NotificationRow[];
}

export async function markNotificationRead(id: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function dispatchQueuedNotifications(targetUserId?: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  await invokeEdgeFunction('send-notification', {
    action: 'dispatch_user_queued',
    targetUserId,
  });
}
