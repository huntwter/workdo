import React from 'react';
import type { ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { getStaggeredFadeIn } from '@/theme/motion';

export function AnimatedSection({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const reducedMotion = useReducedMotion();
  const entering = getStaggeredFadeIn(index, Boolean(reducedMotion));

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

