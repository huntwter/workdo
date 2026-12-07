import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Colors, MotionTokens, Radius, Spacing } from '@/theme/tokens';
import { Button } from './Button';
import { AppText } from './Typography';

interface EmptyStateProps {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon = 'albums-outline',
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const reducedMotion = useReducedMotion();

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(MotionTokens.durations.normal)}
      style={styles.container}
    >
      <View style={styles.outerRing}>
        <View style={styles.iconCircle}>
          <Ionicons name={icon} size={26} color={Colors.primary} />
        </View>
      </View>
      <AppText variant="h3" style={styles.center}>
        {title}
      </AppText>
      <AppText variant="caption" color={Colors.textSecondary} style={styles.center}>
        {description}
      </AppText>
      {actionLabel && onAction ? (
        <Button title={actionLabel} onPress={onAction} compact style={styles.btn} />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  outerRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.surfaceWarm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    textAlign: 'center',
  },
  btn: {
    marginTop: Spacing.sm,
  },
});
