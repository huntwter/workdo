import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('your-project-ref') &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes('your-supabase-anon-key');

/**
 * SecureStore has a 2048-byte limit per key on Android; store small secrets in SecureStore
 * and fall back to AsyncStorage cleanly when JWT sessions exceed 2KB.
 */
const HybridAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(key);
    }
    try {
      const secureVal = await SecureStore.getItemAsync(key);
      if (secureVal !== null) return secureVal;
    } catch {
      // Fallback below
    }
    return AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web' || value.length > 1900) {
      await AsyncStorage.setItem(key, value);
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {
        // Ignore cleanup errors
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
    await AsyncStorage.removeItem(key);
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS !== 'web') {
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {
        // Ignore
      }
    }
    await AsyncStorage.removeItem(key);
  },
};

const fallbackUrl = 'https://unconfigured.workdo.invalid';
const fallbackKey = 'unconfigured-anon-key';

export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? SUPABASE_URL : fallbackUrl,
  isSupabaseConfigured ? SUPABASE_ANON_KEY : fallbackKey,
  {
    auth: {
      storage: HybridAuthStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

export function assertSupabaseConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase backend is not configured. Copy .env.example to .env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }
}

export async function invokeEdgeFunction<T = unknown>(
  functionName: string,
  body: Record<string, unknown>
): Promise<T> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.functions.invoke<T>(functionName, { body });
  if (error) {
    // Extract descriptive JSON error if returned by Edge Function
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const errJson = await context.json();
        if (errJson?.error) {
          throw new Error(String(errJson.error));
        }
      } catch (inner) {
        if (inner instanceof Error && inner.message !== error.message) {
          throw inner;
        }
      }
    }
    throw new Error(error.message || `Edge function ${functionName} failed`);
  }
  return data as T;
}

