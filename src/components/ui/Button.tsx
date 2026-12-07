import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { usePreferences } from '@/providers/PreferencesProvider';
import { Colors, DimensionsTokens, MotionTokens, Radius, Spacing } from '@/theme/tokens';
import { AppText } from './Typography';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  style?: ViewStyle;
  compact?: boolean;
  haptic?: 'none' | 'selection' | 'success' | 'warning';
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  leftIcon,
  style,
  compact = false,
  haptic = 'none',
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const reducedMotion = useReducedMotion();
  const { triggerHaptic } = usePreferences();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (isDisabled || reducedMotion) return;
    scale.value = withSpring(0.975, MotionTokens.springs.press);
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.value = withSpring(1, MotionTokens.springs.press);
  };

  const handlePress = () => {
    if (isDisabled) return;
    if (haptic !== 'none') {
      triggerHaptic(haptic);
    }
    onPress();
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.base,
        compact && styles.compact,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'outline' && styles.outline,
        variant === 'danger' && styles.danger,
        variant === 'ghost' && styles.ghost,
        isDisabled && styles.disabled,
        animatedStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' || variant === 'danger' ? '#FFFFFF' : Colors.primary}
        />
      ) : (
        <>
          {leftIcon}
          <AppText
            variant="bodyMedium"
            color={
              variant === 'primary' || variant === 'danger'
                ? '#FFFFFF'
                : variant === 'outline' || variant === 'ghost'
                ? Colors.primary
                : Colors.text
            }
            style={styles.text}
            numberOfLines={1}
          >
            {title}
          </AppText>
        </>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: DimensionsTokens.buttonHeight,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  compact: {
    minHeight: DimensionsTokens.compactButtonHeight,
    paddingHorizontal: Spacing.md,
  },
  primary: {
    backgroundColor: Colors.primary,
  },
  secondary: {
    backgroundColor: Colors.surfaceMuted,
  },
  outline: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  danger: {
    backgroundColor: Colors.error,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.52,
  },
  text: {
    fontWeight: '600',
  },
});
