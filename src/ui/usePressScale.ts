/**
 * Shared press feedback: scale to 0.96 with spatial-fast spring on press-in,
 * spring back with overshoot on release (design.md 8.3).
 */
import { useCallback } from 'react';
import {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type AnimatedStyle,
} from 'react-native-reanimated';

import { springs, springConfig } from '@/theme/motion';

export function usePressScale(enabled = true) {
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (!enabled) return;
    scale.value = withSpring(0.96, springConfig(springs.spatialFast));
  }, [enabled, scale]);

  const onPressOut = useCallback(() => {
    if (!enabled) return;
    scale.value = withSpring(1, springConfig(springs.spatialFast));
  }, [enabled, scale]);

  const animatedStyle: AnimatedStyle<{ transform: { scale: number }[] }> = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { onPressIn, onPressOut, animatedStyle };
}
