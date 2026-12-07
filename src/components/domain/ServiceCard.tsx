import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { formatInrFromPaise } from '@/domain/pricing';
import { Colors, Elevation, MotionTokens, Radius, Spacing } from '@/theme/tokens';
import type { ServiceCategoryRow } from '@/types/database';
import { AppText } from '../ui/Typography';

interface ServiceCardProps {
  category: ServiceCategoryRow;
  onPress: () => void;
  compact?: boolean;
  selected?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const ServiceCard = React.memo(function ServiceCard({
  category,
  onPress,
  compact = false,
  selected = false,
}: ServiceCardProps) {
  const iconName = (category.icon_name || 'construct-outline') as keyof typeof Ionicons.glyphMap;
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => {
        if (!reducedMotion) scale.value = withSpring(0.97, MotionTokens.springs.press);
      }}
      onPressOut={() => {
        if (!reducedMotion) scale.value = withSpring(1, MotionTokens.springs.press);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${category.name}, starting at ${formatInrFromPaise(
        category.starting_price_paise
      )}`}
      style={[
        styles.card,
        Elevation.subtle,
        compact && styles.compactCard,
        selected && styles.selectedCard,
        animatedStyle,
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
          <Ionicons
            name={iconName}
            size={21}
            color={selected ? '#FFFFFF' : Colors.primary}
          />
        </View>
        <View style={styles.tag}>
          <AppText variant="label" color={Colors.primary}>
            {category.default_pricing_type === 'fixed' ? 'Fixed' : 'Quote'}
          </AppText>
        </View>
      </View>

      <View style={styles.meta}>
        <AppText variant="bodyMedium" numberOfLines={1}>
          {category.name}
        </AppText>
        <AppText variant="caption" color={Colors.textSecondary} numberOfLines={1}>
          From {formatInrFromPaise(category.starting_price_paise)}
        </AppText>
      </View>
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.md,
    minHeight: 112,
    justifyContent: 'space-between',
  },
  compactCard: {
    width: 156,
  },
  selectedCard: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
    backgroundColor: Colors.primarySoft,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: {
    backgroundColor: Colors.primary,
  },
  meta: {
    gap: 2,
  },
  tag: {
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
});
