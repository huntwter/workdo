import { Easing, FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { MotionTokens } from '@/theme/tokens';

export const WorkdoEasing = {
  standard: Easing.bezier(0.22, 1, 0.36, 1),
  exit: Easing.bezier(0.4, 0, 1, 1),
};

export function getStaggeredFadeIn(index: number, reducedMotion: boolean) {
  if (reducedMotion) return undefined;
  const clamped = Math.min(index, MotionTokens.maxStaggerIndex);
  return FadeInDown.duration(MotionTokens.durations.normal)
    .delay(clamped * MotionTokens.staggerMs)
    .easing(WorkdoEasing.standard);
}

export function getModalFadeIn(reducedMotion: boolean) {
  if (reducedMotion) return undefined;
  return FadeIn.duration(MotionTokens.durations.fast);
}

export function getModalFadeOut(reducedMotion: boolean) {
  if (reducedMotion) return undefined;
  return FadeOut.duration(MotionTokens.durations.fast);
}

