/**
 * Numeral — design.md 13.7. A big display number with an optional small unit
 * beside it. ember for gains, clay for losses, text1 otherwise.
 * tabular-nums via fontVariant so timers don't jitter.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, type TextTone } from './Text';
import { typeScale } from '@/theme/typography';

export interface NumeralProps {
  value: string | number;
  unit?: string;
  tone?: TextTone;
  /** displayXl (64) or displayL (44) */
  size?: 'xl' | 'l';
  /** Center the pair (ceremonies) vs left-align (rows). */
  align?: 'start' | 'center';
  accessibilityLabel?: string;
}

export function Numeral({
  value,
  unit,
  tone = 'primary',
  size = 'xl',
  align = 'start',
  accessibilityLabel,
}: NumeralProps) {
  const variant = size === 'xl' ? 'displayXl' : 'displayL';
  return (
    <View
      style={[styles.row, align === 'center' && styles.center]}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? (unit ? `${value} ${unit}` : String(value))}
    >
      <Text
        variant={variant}
        tone={tone}
        style={[typeScale[variant], styles.numeral]}
        maxFontSizeMultiplier={1.3}
      >
        {value}
      </Text>
      {unit ? (
        <Text variant="label" tone="secondary" style={styles.unit}>
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  center: { justifyContent: 'center' },
  numeral: {
    fontVariant: ['tabular-nums'],
  },
  unit: {
    paddingBottom: 6,
  },
});
