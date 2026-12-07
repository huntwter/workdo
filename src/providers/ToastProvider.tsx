import * as Haptics from 'expo-haptics';
import React, { createContext, useCallback, useContext, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius, Spacing } from '@/theme/tokens';

type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });

    if (Platform.OS !== 'web') {
      if (tone === 'error') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      } else if (tone === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        Haptics.selectionAsync().catch(() => {});
      }
    }

    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  const palette =
    toast?.tone === 'success'
      ? { bg: Colors.primary, icon: 'checkmark-circle' as const }
      : toast?.tone === 'error'
      ? { bg: Colors.error, icon: 'alert-circle' as const }
      : toast?.tone === 'warning'
      ? { bg: Colors.warning, icon: 'warning' as const }
      : { bg: Colors.text, icon: 'information-circle' as const };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View
          pointerEvents="none"
          style={[styles.wrapper, { top: Math.max(insets.top + 8, 16) }]}
        >
          <Animated.View
            entering={reducedMotion ? undefined : FadeInUp.duration(180)}
            exiting={reducedMotion ? undefined : FadeOutUp.duration(150)}
            style={[styles.toast, { backgroundColor: palette.bg }]}
          >
            <Ionicons name={palette.icon} size={18} color="#FFFFFF" />
            <Text style={styles.text} numberOfLines={3}>
              {toast.message}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 9999,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    maxWidth: 460,
    width: '100%',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  text: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
});

