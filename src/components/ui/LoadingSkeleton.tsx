import React, { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Colors, Radius, Spacing } from '@/theme/tokens';

export function SkeletonBox({
  height = 20,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | `${number}%`;
  style?: ViewStyle;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0.6);

  useEffect(() => {
    if (reducedMotion) return;
    opacity.value = withRepeat(
      withSequence(withTiming(1, { duration: 750 }), withTiming(0.45, { duration: 750 })),
      -1,
      true
    );
  }, [opacity, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          height,
          width,
          backgroundColor: Colors.surfaceMuted,
          borderRadius: Radius.sm,
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function LoadingCardSkeleton() {
  return (
    <View style={styles.card}>
      <SkeletonBox height={18} width="55%" />
      <SkeletonBox height={14} width="85%" />
      <SkeletonBox height={14} width="40%" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
});

