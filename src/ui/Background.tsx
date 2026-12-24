/**
 * Background — design.md 4.4 and 8.4.
 *
 * Vertical gradient spaceLift -> space, a soft ember glow behind where the
 * Core sits (opacity 6-12%, drifting very slowly), and a faint film grain.
 * Ambient motion pauses when the app leaves the foreground, the screen loses
 * focus, or reduce-motion is on.
 */
import React, { useEffect } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';
import {
  Canvas,
  Fill,
  Group,
  LinearGradient,
  RadialGradient,
  Rect,
  FractalNoise,
  vec,
} from '@shopify/react-native-skia';
import {
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { ambientMotionActive } from './useScreenActive';
import { useReducedMotion } from './useReducedMotion';

export interface BackgroundProps extends ViewProps {
  /** Ember glow strength, 0..1. Design range is 0.06–0.12. Default 0.09. */
  glow?: number;
  /** Set false when the screen is not focused; ambient motion pauses. */
  active?: boolean;
}

export function Background({ glow = 0.09, active = true, children, style, ...rest }: BackgroundProps) {
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [appActive, setAppActive] = React.useState(AppState.currentState === 'active');
  const phase = useSharedValue(0.5);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const animate = ambientMotionActive(active, appActive, reduceMotion);

  useEffect(() => {
    if (animate) {
      phase.value = withRepeat(
        withTiming(1, { duration: 16000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(phase);
      phase.value = 0.5;
    }
    return () => cancelAnimation(phase);
  }, [animate, phase]);

  const driftY = useDerivedValue(() => (phase.value - 0.5) * 24); // ±12 px over 16 s
  const driftX = useDerivedValue(() => Math.sin(phase.value * Math.PI * 2) * 10);
  const glowOpacity = useDerivedValue(() => glow * (0.72 + 0.28 * phase.value));
  const glowTransform = useDerivedValue(() => [
    { translateX: driftX.value },
    { translateY: driftY.value },
  ]);

  return (
    <View style={[styles.root, style]} {...rest}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Vertical gradient: spaceLift at the top fading to space */}
        <Fill>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, height)}
            colors={[colors.spaceLift, colors.space]}
          />
        </Fill>

        {/* Slow-drifting ember glow where the Core sits (below center) */}
        <Group transform={glowTransform as never} opacity={glowOpacity}>
          <Rect x={0} y={0} width={width} height={height}>
            <RadialGradient
              c={vec(width / 2, height * 0.58)}
              r={Math.max(width, height) * 0.55}
              colors={[colors.ember, `${colors.ember}00`]}
              positions={[0, 1]}
            />
          </Rect>
        </Group>

        {/* Film grain, very faint */}
        <Fill opacity={0.035}>
          <FractalNoise freqX={0.9} freqY={0.9} octaves={2} seed={7} tileWidth={256} tileHeight={256} />
        </Fill>
      </Canvas>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.space,
  },
});
