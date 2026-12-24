/**
 * Switch and segmented pills — design.md 13.10.
 * Switch: 52x32 pill, bone thumb, ember track when on. Spring thumb slide.
 * Segmented: row of pill options; a bone pill slides behind the selected one.
 */
import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { springs, springConfig } from '@/theme/motion';
import { haptics } from './haptics';
import { Text } from './Text';
import { useReducedMotion } from './useReducedMotion';

export interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
}

export function Switch({ value, onValueChange, accessibilityLabel, disabled }: SwitchProps) {
  const reduceMotion = useReducedMotion();
  const thumb = useSharedValue(value ? 1 : 0);

  React.useEffect(() => {
    thumb.value = reduceMotion
      ? value
        ? 1
        : 0
      : withSpring(value ? 1 : 0, springConfig(springs.spatialDefault));
  }, [value, thumb, reduceMotion]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumb.value * 20 }],
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => {
        haptics.select();
        onValueChange(!value);
      }}
      style={[styles.track, value && styles.trackOn, disabled && styles.disabled]}
      hitSlop={8}
    >
      <Animated.View style={[styles.thumb, thumbStyle]} />
    </Pressable>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedProps<T>) {
  const reduceMotion = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, LayoutRectangle>>({});
  const selected = layouts[value];

  const onLayout = (key: string) => (e: LayoutChangeEvent) => {
    const layout = e.nativeEvent.layout;
    setLayouts((prev) =>
      prev[key] && prev[key].x === layout.x && prev[key].width === layout.width
        ? prev
        : { ...prev, [key]: layout },
    );
  };

  const thumbX = useSharedValue(0);
  const thumbW = useSharedValue(0);
  React.useEffect(() => {
    if (!selected) return;
    thumbX.value = reduceMotion
      ? selected.x
      : withSpring(selected.x, springConfig(springs.spatialFast));
    thumbW.value = reduceMotion
      ? selected.width
      : withSpring(selected.width, springConfig(springs.spatialFast));
  }, [selected, thumbX, thumbW, reduceMotion]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
    width: thumbW.value,
  }));

  return (
    <View style={styles.segmented} accessibilityLabel={accessibilityLabel} accessibilityRole="tablist">
      {selected ? <Animated.View style={[styles.segmentThumb, thumbStyle]} /> : null}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active, disabled: false }}
            onLayout={onLayout(option.value)}
            onPress={() => {
              if (!active) {
                haptics.select();
                onChange(option.value);
              }
            }}
            style={styles.segment}
          >
            <Text variant="label" tone={active ? 'ink' : 'secondary'}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 52,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.surface3,
    padding: 4,
    justifyContent: 'center',
  },
  trackOn: {
    backgroundColor: colors.ember,
  },
  disabled: {
    opacity: 0.4,
  },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    backgroundColor: colors.bone,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radii.full,
    padding: 4,
    alignSelf: 'flex-start',
  },
  segmentThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: radii.full,
    backgroundColor: colors.bone,
  },
  segment: {
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radii.full,
  },
});
