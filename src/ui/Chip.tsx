/**
 * Chip — design.md 13.2. Pill, surface2, label text. Selected is bone/ink.
 * Stakes chips: clayContainer fill + onClayContainer text (costs).
 * Reward chips: emberContainer fill + onEmberContainer text.
 */
import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { haptics } from './haptics';
import { Text, type TextTone } from './Text';
import { usePressScale } from './usePressScale';

export type ChipVariant = 'default' | 'stakes' | 'reward' | 'selected';

export interface ChipProps {
  label: string;
  variant?: ChipVariant;
  onPress?: () => void;
  style?: ViewStyle;
  accessibilityLabel?: string;
  testID?: string;
}

const VARIANT: Record<ChipVariant, { bg: string; tone: TextTone }> = {
  default: { bg: colors.surface2, tone: 'primary' },
  selected: { bg: colors.bone, tone: 'ink' },
  stakes: { bg: colors.clayContainer, tone: 'onClayContainer' },
  reward: { bg: colors.emberContainer, tone: 'onEmberContainer' },
};

export function Chip({
  label,
  variant = 'default',
  onPress,
  style,
  accessibilityLabel,
  testID,
}: ChipProps) {
  const v = VARIANT[variant];
  const pressable = !!onPress;
  const { onPressIn, onPressOut, animatedStyle } = usePressScale(pressable);

  const content = (
    <Animated.View
      style={[styles.chip, pressable && styles.chipPressable, { backgroundColor: v.bg }, style]}
    >
      <Text variant="label" tone={v.tone}>
        {label}
      </Text>
    </Animated.View>
  );

  if (!pressable) return content;
  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: false }}
        onPress={() => {
          haptics.select();
          onPress();
        }}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        testID={testID}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    minHeight: 36,
    borderRadius: radii.full,
    justifyContent: 'center',
  },
  chipPressable: {
    minHeight: 48,
  },
});
