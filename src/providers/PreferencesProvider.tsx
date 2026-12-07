import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

const PREFS_KEY = 'workdo_user_preferences_v1';

interface PreferencesState {
  hapticsEnabled: boolean;
}

interface PreferencesContextValue {
  hapticsEnabled: boolean;
  setHapticsEnabled: (enabled: boolean) => Promise<void>;
  triggerHaptic: (kind?: 'selection' | 'success' | 'warning' | 'error') => void;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  hapticsEnabled: true,
  setHapticsEnabled: async () => {},
  triggerHaptic: () => {},
});

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<PreferencesState>({ hapticsEnabled: true });

  useEffect(() => {
    AsyncStorage.getItem(PREFS_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<PreferencesState>;
        if (typeof parsed.hapticsEnabled === 'boolean') {
          setPrefs({ hapticsEnabled: parsed.hapticsEnabled });
        }
      })
      .catch(() => {});
  }, []);

  const setHapticsEnabled = useCallback(async (enabled: boolean) => {
    const next = { hapticsEnabled: enabled };
    setPrefs(next);
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const triggerHaptic = useCallback(
    (kind: 'selection' | 'success' | 'warning' | 'error' = 'selection') => {
      if (!prefs.hapticsEnabled || Platform.OS === 'web') return;
      if (kind === 'selection') {
        Haptics.selectionAsync().catch(() => {});
        return;
      }
      const map = {
        success: Haptics.NotificationFeedbackType.Success,
        warning: Haptics.NotificationFeedbackType.Warning,
        error: Haptics.NotificationFeedbackType.Error,
      } as const;
      Haptics.notificationAsync(map[kind]).catch(() => {});
    },
    [prefs.hapticsEnabled]
  );

  return (
    <PreferencesContext.Provider
      value={{
        hapticsEnabled: prefs.hapticsEnabled,
        setHapticsEnabled,
        triggerHaptic,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  return useContext(PreferencesContext);
}

