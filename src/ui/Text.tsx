/**
 * Text — the only text primitive. Variants come from the type scale
 * (design.md 5.2); tones map to the palette roles (4.1/4.2).
 *
 * Rules enforced here:
 * - display variants cap font scaling at 1.3 (design.md 5.3)
 * - sentence case: a dev-time warning fires for strings that are entirely
 *   UPPERCASE with 4+ letters (design.md 3.2 / 16)
 * - letter spacing comes from the tokens; components never set it
 */
import React from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { colors } from '@/theme/colors';
import { typeScale, type TypeToken } from '@/theme/typography';
import { fontsAreLoaded } from './fonts';

export type TextTone =
  | 'primary'
  | 'secondary'
  | 'quiet'
  | 'ink'
  | 'ember'
  | 'clay'
  | 'sage'
  | 'onEmberContainer'
  | 'onClayContainer'
  | 'onSageContainer';

const TONE_COLOR: Record<TextTone, string> = {
  primary: colors.text1,
  secondary: colors.text2,
  quiet: colors.text3,
  ink: colors.ink,
  ember: colors.ember,
  clay: colors.clay,
  sage: colors.sage,
  onEmberContainer: colors.onEmberContainer,
  onClayContainer: colors.onClayContainer,
  onSageContainer: colors.onSageContainer,
};

const DISPLAY_VARIANTS = new Set<TypeToken>(['displayXl', 'displayL', 'displayM', 'title']);

export interface TextProps extends Omit<RNTextProps, 'style'> {
  variant?: TypeToken;
  tone?: TextTone;
  style?: TextStyle | TextStyle[];
}

function warnOnUppercase(children: React.ReactNode) {
  if (!__DEV__) return;
  const flat = React.Children.toArray(children)
    .filter((c): c is string => typeof c === 'string')
    .join('');
  const letters = flat.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase() && /[A-Z]/.test(letters)) {
    console.warn(`[copy] All-caps string is not allowed (use sentence case): "${flat}"`);
  }
}

export function Text({
  variant = 'body',
  tone = 'primary',
  style,
  children,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  warnOnUppercase(children);
  const token = typeScale[variant];
  const family = fontsAreLoaded() ? token.fontFamily : undefined;
  const isDisplay = DISPLAY_VARIANTS.has(variant);

  const base: TextStyle = {
    fontFamily: family,
    fontSize: token.fontSize,
    lineHeight: token.lineHeight,
    letterSpacing: 'letterSpacing' in token ? (token as { letterSpacing?: number }).letterSpacing : 0,
    color: TONE_COLOR[tone],
  };

  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? (isDisplay ? 1.3 : undefined)}
      style={[base, style]}
    >
      {children}
    </RNText>
  );
}
