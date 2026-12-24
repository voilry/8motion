/**
 * The Core (design.md 10) — the one living thing in the app.
 *
 * One Skia canvas. The outline is the 64-point sampled form from forms.ts;
 * morphs are pointwise lerps driven on the UI thread. Rank sets the base
 * form; dayReady morphs to the arch. Breathing, liquid fill, glow and the
 * press squash are Reanimated shared values. Reduced motion freezes all of it.
 */
import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import {
  Canvas,
  Fill,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { springs, springConfig } from '@/theme/motion';
import { RANK_FORM, coreOutline, type CoreFormId, type Rank } from './forms';
import { liquidBody } from './liquid';
import { ambientMotionActive, useAppActive } from '../useScreenActive';
import { useReducedMotion } from '../useReducedMotion';

export type CoreState =
  | 'idle'
  | 'quest'
  | 'boss'
  | 'dayReady'
  | 'interrupt'
  | 'resting'
  | 'planning';

export interface CoreProps {
  state?: CoreState;
  /** Rank drives the base form (E..S). Ignored while dayReady (arch wins). */
  rank?: Rank;
  /** Fraction of the quest timer elapsed, 0..1. Only rendered in 'quest'. */
  fill?: number;
  size?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  /** Set false when the screen is not focused; animation pauses. */
  active?: boolean;
}

const STATE_CONFIG: Record<
  CoreState,
  { glow: number; breathAmp: number; breathMs: number; pulse: boolean }
> = {
  idle: { glow: 0.06, breathAmp: 0.03, breathMs: 8000, pulse: false },
  quest: { glow: 0.08, breathAmp: 0.02, breathMs: 6000, pulse: false },
  boss: { glow: 0.12, breathAmp: 0.045, breathMs: 11000, pulse: false },
  dayReady: { glow: 0.1, breathAmp: 0.02, breathMs: 7000, pulse: false },
  interrupt: { glow: 0.28, breathAmp: 0, breathMs: 1000, pulse: false },
  resting: { glow: 0, breathAmp: 0, breathMs: 10000, pulse: false },
  planning: { glow: 0.1, breathAmp: 0.05, breathMs: 2500, pulse: true },
};

const A11Y_LABEL: Record<CoreState, string> = {
  idle: 'The System',
  quest: 'Quest in progress',
  boss: 'Boss floor',
  dayReady: 'The day is ready to close',
  interrupt: 'The System is calling',
  resting: 'Resting',
  planning: 'The System is planning',
};

export function Core({
  state = 'idle',
  rank = 'E',
  fill = 0,
  size = 220,
  onPress,
  onLongPress,
  accessibilityLabel,
  active = true,
}: CoreProps) {
  const reduceMotion = useReducedMotion();
  const appActive = useAppActive();
  const animate = ambientMotionActive(active, appActive, reduceMotion);
  const R = size * 0.36;
  const cfg = STATE_CONFIG[state];

  const targetForm: CoreFormId = state === 'dayReady' ? 'arch' : RANK_FORM[rank];
  const [forms, setForms] = useState<{ from: CoreFormId; to: CoreFormId }>({
    from: targetForm,
    to: targetForm,
  });
  const morph = useSharedValue(1);

  // Adjust state during render (React's documented pattern for props that
  // reset state). morph is reset in the same render so the frame never shows
  // the new form unmorphed; the spring itself starts in the layout effect.
  const [prevTarget, setPrevTarget] = useState(targetForm);
  if (prevTarget !== targetForm) {
    setPrevTarget(targetForm);
    setForms((current) => ({ from: current.to, to: targetForm }));
    morph.value = 0;
  }

  useLayoutEffect(() => {
    if (morph.value === 0) {
      if (!animate) {
        morph.value = 1;
      } else {
        morph.value = withSpring(1, springConfig(springs.spatialSlow));
      }
    }
  }, [animate, forms, morph]);

  // Outlines are plain point arrays read by the worklet below; recomputed only
  // when a form actually changes.
  const fromPts = useMemo(() => coreOutline(forms.from), [forms.from]);
  const toPts = useMemo(() => coreOutline(forms.to), [forms.to]);

  const outline = useDerivedValue(() => {
    const t = morph.value;
    const eased = t * t * (3 - 2 * t);
    const pts = new Array(fromPts.length);
    for (let i = 0; i < fromPts.length; i++) {
      pts[i] = {
        x: (fromPts[i].x + (toPts[i].x - fromPts[i].x) * eased) * R,
        y: (fromPts[i].y + (toPts[i].y - fromPts[i].y) * eased) * R,
      };
    }
    return Skia.Path.Polygon(pts, true);
  });

  // Breathing / pulse
  const breath = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(breath);
    if (!animate || cfg.breathAmp === 0) {
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(
      withTiming(1 + cfg.breathAmp, { duration: cfg.breathMs / 2, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(breath);
  }, [animate, cfg.breathAmp, cfg.breathMs, breath]);

  // Press squash
  const press = useSharedValue(1);
  const coreScale = useDerivedValue(() => breath.value * press.value);
  const scaleTransform = useDerivedValue(() => [{ scale: coreScale.value }]);

  // Liquid fill
  const fillSv = useSharedValue(fill);
  const wavePhase = useSharedValue(0);
  useEffect(() => {
    const target = Math.min(1, Math.max(0, fill));
    if (!animate) {
      cancelAnimation(fillSv);
      fillSv.value = target;
      return;
    }
    fillSv.value = withTiming(target, { duration: 600 });
  }, [animate, fill, fillSv]);
  useEffect(() => {
    cancelAnimation(wavePhase);
    if (state !== 'quest' || !animate) {
      wavePhase.value = 0;
      return;
    }
    wavePhase.value = 0;
    wavePhase.value = withRepeat(withTiming(Math.PI * 2, { duration: 2600, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(wavePhase);
  }, [animate, state, wavePhase]);

  const liquid = useDerivedValue(() => {
    const pts = liquidBody({ radius: R, fill: fillSv.value, phase: wavePhase.value });
    return Skia.Path.Polygon(pts, true);
  });

  // Glow (pulses while planning)
  const glowPhase = useSharedValue(0.5);
  useEffect(() => {
    cancelAnimation(glowPhase);
    if (cfg.pulse && animate) {
      glowPhase.value = withRepeat(
        withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      glowPhase.value = 0.5;
    }
    return () => cancelAnimation(glowPhase);
  }, [animate, cfg.pulse, glowPhase]);

  const glowOpacity = useDerivedValue(() =>
    cfg.pulse ? cfg.glow * (0.45 + 1.1 * glowPhase.value) : cfg.glow,
  );

  const resting = state === 'resting';
  const half = size / 2;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        if (animate) {
          press.value = withSpring(0.96, springConfig(springs.spatialFast));
        }
      }}
      onPressOut={() => {
        if (animate) {
          press.value = withSpring(1, springConfig(springs.spatialFast));
        }
      }}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={accessibilityLabel ?? A11Y_LABEL[state]}
      accessibilityState={onPress ? { disabled: false } : undefined}
      style={styles.wrap}
    >
      <Canvas style={{ width: size, height: size }}>
        {/* Ember glow behind the Core */}
        <Group opacity={glowOpacity}>
          <Fill>
            <RadialGradient
              c={vec(half, half)}
              r={size * 0.62}
              colors={[colors.ember, `${colors.ember}00`]}
            />
          </Fill>
        </Group>

        {/* Core body, breathing, centered */}
        <Group transform={[{ translateX: half }, { translateY: half }]}>
          <Group transform={scaleTransform}>
            <Path path={outline}>
              <LinearGradient
                start={vec(0, -R)}
                end={vec(0, R)}
                colors={resting ? [colors.boneDim, colors.surface2] : [colors.bone, colors.boneDim]}
              />
            </Path>
            {state === 'quest' && (
              <Group clip={outline}>
                <Path path={liquid}>
                  <LinearGradient
                    start={vec(0, -R)}
                    end={vec(0, R)}
                    colors={[colors.onEmberContainer, colors.ember]}
                  />
                </Path>
              </Group>
            )}
          </Group>
        </Group>
      </Canvas>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
