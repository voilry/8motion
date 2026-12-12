/**
 * Button — design.md 13.1.
 * primary (bone/ink, 60dp), system (ember/ink), secondary (surface2), quiet (text only).
 * Pressed: scale 0.96 + one tone darker. Disabled: 40% opacity, no scale.
 * Labels: verb-first, 1–2 words, sentence case (enforced by Text).
 */
import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { haptics } from './haptics';
import { Text, type TextTone } from './Text';
import { usePressScale } from './usePressScale';

export type ButtonVariant = 'primary' | 'system' | 'secondary' | 'quiet';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  /** Full-width within the parent (primary/system default). */
  fullWidth?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
  testID?: string;
}

const VARIANT: Record<
  ButtonVariant,
  { bg: string; pressedBg: string | null; tone: TextTone; height: number; quiet?: boolean }
> = {
  primary: { bg: colors.bone, pressedBg: colors.boneDim, tone: 'ink', height: 60 },
  system: { bg: colors.ember, pressedBg: colors.onEmberContainer, tone: 'ink', height: 60 },
  secondary: { bg: colors.surface2, pressedBg: colors.surface3, tone: 'primary', height: 52 },
  quiet: { bg: 'transparent', pressedBg: null, tone: 'secondary', height: 48, quiet: true },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  fullWidth = variant !== 'quiet',
  style,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const v = VARIANT[variant];
  const { onPressIn, onPressOut, animatedStyle } = usePressScale(!disabled);
  const [pressedVisual, setPressedVisual] = React.useState(false);

  const bg =
    disabled || !pressedVisual || !v.pressedBg ? v.bg : v.pressedBg;

  return (
    <Animated.View style={[fullWidth && styles.fullWidth, animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        testID={testID}
        disabled={disabled}
        onPress={() => {
          haptics.press();
          onPress?.();
        }}
        onPressIn={() => {
          setPressedVisual(true);
          onPressIn();
        }}
        onPressOut={() => {
          setPressedVisual(false);
          onPressOut();
        }}
        style={[
          styles.base,
          { backgroundColor: bg, height: v.height, borderRadius: radii.full },
          v.quiet && styles.quiet,
          disabled && styles.disabled,
        ]}
      >
        <Text variant="label" tone={v.tone} style={styles.label}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fullWidth: { alignSelf: 'stretch' },
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    minWidth: 48,
  },
  quiet: {
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  disabled: { opacity: 0.4 },
  label: {
    // Buttons keep system font scaling but cap at display-ish size
    fontSize: 14,
  },
});
