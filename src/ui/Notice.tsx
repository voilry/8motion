/**
 * Notice — design.md 13.9. A small floating pill at the top that rises in,
 * holds 2.5s and leaves. Never blocks input. One at a time.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { floatingShadow } from '@/theme/shadows';
import { Text, type TextTone } from './Text';
import { useReducedMotion } from './useReducedMotion';

export interface NoticeProps {
  /** The message; null hides the notice. */
  message: string | null;
  tone?: Exclude<TextTone, 'ink'>;
  onDone?: () => void;
  /** Hold time before dismissing, ms. */
  holdMs?: number;
}

export function Notice({ message, tone = 'primary', onDone, holdMs = 2500 }: NoticeProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    if (message == null) {
      progress.value = 0;
      return;
    }
    if (reduceMotion) {
      progress.value = 1;
      const t = setTimeout(() => onDone?.(), holdMs);
      return () => clearTimeout(t);
    }
    progress.value = 0;
    progress.value = withSequence(
      withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }),
      withDelay(holdMs, withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) })),
    );
    const t = setTimeout(() => onDone?.(), holdMs + 420);
    return () => clearTimeout(t);
  }, [message, holdMs, onDone, progress, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [-16, 0]) }],
  }));

  if (message == null) return null;

  return (
    <View pointerEvents="none" style={[styles.anchor, { top: insets.top + 8 }]}>
      <Animated.View style={[styles.pill, animatedStyle]}>
        <Text variant="label" tone={tone} numberOfLines={2}>
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  pill: {
    backgroundColor: colors.surface2,
    borderRadius: radii.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxWidth: 320,
    ...floatingShadow,
  },
});
