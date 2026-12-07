import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { WorkdoEasing } from '@/theme/motion';
import { Colors, MotionTokens, Radius, Spacing } from '@/theme/tokens';
import type { BookingStatus } from '@/types/database';
import { AppText } from '../ui/Typography';

const STAGES: { key: BookingStatus; shortLabel: string }[] = [
  { key: 'CONFIRMED', shortLabel: 'Confirmed' },
  { key: 'WORKER_EN_ROUTE', shortLabel: 'En Route' },
  { key: 'ARRIVED', shortLabel: 'Arrived' },
  { key: 'IN_PROGRESS', shortLabel: 'In Work' },
  { key: 'AWAITING_CUSTOMER_CONFIRMATION', shortLabel: 'Verify' },
  { key: 'COMPLETED', shortLabel: 'Done' },
];

export function BookingProgressStepper({ status }: { status: BookingStatus }) {
  const reducedMotion = useReducedMotion();
  const stageIndex = STAGES.findIndex((s) => s.key === status);
  const progressRatio = stageIndex >= 0 ? stageIndex / (STAGES.length - 1) : 0;
  const animatedPct = useSharedValue(progressRatio);

  useEffect(() => {
    if (reducedMotion) {
      animatedPct.value = progressRatio;
      return;
    }
    animatedPct.value = withTiming(progressRatio, {
      duration: MotionTokens.durations.deliberate,
      easing: WorkdoEasing.standard,
    });
  }, [animatedPct, progressRatio, reducedMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(animatedPct.value * 100)}%`,
  }));

  if (status === 'CANCELLED' || status === 'DISPUTED' || stageIndex < 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <View style={styles.trackWrap}>
        <View style={styles.trackBg} />
        <Animated.View style={[styles.trackFill, fillStyle]} />
        <View style={styles.nodesRow}>
          {STAGES.map((stage, idx) => {
            const done = idx < stageIndex;
            const current = idx === stageIndex;
            return (
              <View key={stage.key} style={styles.nodeCol}>
                <View
                  style={[
                    styles.dot,
                    done && styles.dotDone,
                    current && styles.dotCurrent,
                  ]}
                >
                  {done ? (
                    <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                  ) : null}
                </View>
                <AppText
                  variant="caption"
                  color={current ? Colors.primary : done ? Colors.text : Colors.textMuted}
                  style={styles.stageLabel}
                  numberOfLines={1}
                >
                  {stage.shortLabel}
                </AppText>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.sm,
  },
  trackWrap: {
    position: 'relative',
    paddingTop: 6,
  },
  trackBg: {
    position: 'absolute',
    top: 15,
    left: 16,
    right: 16,
    height: 3,
    backgroundColor: Colors.border,
    borderRadius: 2,
  },
  trackFill: {
    position: 'absolute',
    top: 15,
    left: 16,
    height: 3,
    backgroundColor: Colors.primary,
    borderRadius: 2,
  },
  nodesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  nodeCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  dotCurrent: {
    borderColor: Colors.primary,
    borderWidth: 5,
    backgroundColor: Colors.surface,
  },
  stageLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});

