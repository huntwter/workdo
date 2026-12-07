import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Colors, Radius } from '@/theme/tokens';
import { AppText } from './Typography';

export type BadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'error';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  liveDot?: boolean;
}

const TONE_COLORS: Record<BadgeTone, { bg: string; text: string }> = {
  neutral: { bg: Colors.surfaceMuted, text: Colors.textSecondary },
  info: { bg: Colors.infoSoft, text: Colors.info },
  warning: { bg: Colors.warningSoft, text: Colors.warning },
  success: { bg: Colors.successSoft, text: Colors.success },
  error: { bg: Colors.errorSoft, text: Colors.error },
};

export function StatusBadge({ label, tone = 'neutral', liveDot = false }: StatusBadgeProps) {
  const palette = TONE_COLORS[tone];
  const reducedMotion = useReducedMotion();
  const dotOpacity = useSharedValue(1);

  useEffect(() => {
    if (!liveDot || reducedMotion) return;
    dotOpacity.value = withRepeat(
      withSequence(withTiming(0.35, { duration: 700 }), withTiming(1, { duration: 700 })),
      -1,
      true
    );
  }, [dotOpacity, liveDot, reducedMotion]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: dotOpacity.value,
  }));

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      {liveDot ? (
        <Animated.View
          style={[styles.dot, { backgroundColor: palette.text }, dotStyle]}
        />
      ) : null}
      <AppText variant="label" color={palette.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
