/**
 * Moment — design.md 8.5. The three-beat game beat:
 *   anticipation (scene dims, Core contracts) → burst (overshoot, glow, haptic)
 *   → settle (children rise, scene returns to calm).
 *
 * Always skippable with one tap. Never longer than 2.5s before the caller's
 * onDone fires. Reduced motion: 200ms cross-fades, no ring, no overshoot.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { springs, springConfig } from '@/theme/motion';
import { haptics } from './haptics';
import { useReducedMotion } from './useReducedMotion';

export type MomentIntensity = 'small' | 'medium' | 'large';

export interface MomentProps {
  intensity?: MomentIntensity;
  /** Accent color of the burst (defaults to ember). */
  color?: string;
  /** Called once the moment completes or is skipped. Unmount then. */
  onDone?: () => void;
  children?: React.ReactNode;
}

const TIMELINE: Record<MomentIntensity, { anticipation: number; burst: number; settle: number }> = {
  small: { anticipation: 350, burst: 450, settle: 600 },
  medium: { anticipation: 650, burst: 550, settle: 700 },
  large: { anticipation: 1000, burst: 700, settle: 700 },
};

const REDUCED_MS = 200;

export function Moment({ intensity = 'medium', color = colors.ember, onDone, children }: MomentProps) {
  const reduceMotion = useReducedMotion();
  const doneRef = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const dim = useSharedValue(0);
  const ringScale = useSharedValue(0.55);
  const ringOpacity = useSharedValue(0);
  const contentY = useSharedValue(24);
  const contentOpacity = useSharedValue(0);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone?.();
  }, [onDone]);

  useEffect(() => {
    const t = TIMELINE[intensity];

    if (reduceMotion) {
      const id = setTimeout(() => {
        dim.value = withTiming(0.3, { duration: REDUCED_MS });
        contentOpacity.value = withTiming(1, { duration: REDUCED_MS });
        contentY.value = withTiming(0, { duration: REDUCED_MS });
      }, 0);
      timers.current.push(id);
      timers.current.push(
        setTimeout(() => {
          dim.value = withTiming(0, { duration: REDUCED_MS });
          finish();
        }, 1100),
      );
      return () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
      };
    }

    // Beat 1 — anticipation: scene dims, hold.
    dim.value = withTiming(0.45, { duration: t.anticipation * 0.6, easing: Easing.out(Easing.quad) });

    // Beat 2 — burst: haptic + ring bloom.
    timers.current.push(
      setTimeout(() => {
        if (intensity === 'small') haptics.questComplete();
        else haptics.bigMoment();
        ringOpacity.value = 1;
        ringScale.value = withSpring(intensity === 'large' ? 1.65 : 1.35, springConfig(springs.spatialFast));
        ringOpacity.value = withDelay(120, withTiming(0, { duration: t.burst }));
      }, t.anticipation),
    );

    // Beat 3 — settle: content rises, scene breathes back.
    timers.current.push(
      setTimeout(() => {
        contentOpacity.value = withTiming(1, { duration: 260 });
        contentY.value = withSpring(0, springConfig(springs.spatialDefault));
        dim.value = withTiming(0, { duration: 480 });
      }, t.anticipation + t.burst),
    );

    timers.current.push(
      setTimeout(() => {
        finish();
      }, t.anticipation + t.burst + t.settle),
    );

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intensity, reduceMotion]);

  const skip = () => {
    if (doneRef.current) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    cancelAnimation(dim);
    cancelAnimation(ringOpacity);
    cancelAnimation(ringScale);
    cancelAnimation(contentY);
    cancelAnimation(contentOpacity);
    dim.value = 0;
    contentOpacity.value = 1;
    contentY.value = 0;
    finish();
  };

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ translateY: contentY.value }],
  }));

  return (
    <Pressable style={styles.overlay} onPress={skip} accessibilityRole="button" accessibilityLabel="Skip">
      <Animated.View pointerEvents="none" style={[styles.dim, dimStyle]} />
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: color }, ringStyle]} />
      <Animated.View style={[styles.content, contentStyle]} pointerEvents="none">
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.space,
  },
  ring: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 999,
    // A ring requires a stroke; this is the one place a ring is meaning,
    // not decoration — the burst itself.
    borderWidth: 3,
    opacity: 0,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
});
