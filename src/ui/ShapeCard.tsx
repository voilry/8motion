/**
 * ShapeCard — design.md 13.3. The default container. surface1/surface2 fill,
 * r-lg radius, 24 padding. The focal card is bone with ink text and r-xl.
 * No borders, ever. One focal card per screen.
 */
import React from 'react';
import { Pressable, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { haptics } from './haptics';
import { usePressScale } from './usePressScale';

export interface ShapeCardProps extends ViewProps {
  /** surface1 (default) or surface2 */
  tone?: 'surface1' | 'surface2';
  /** Focal card: bone fill, ink content, r-xl. At most one per screen. */
  focal?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

export function ShapeCard({
  tone = 'surface1',
  focal = false,
  onPress,
  style,
  children,
  ...rest
}: ShapeCardProps) {
  const { onPressIn, onPressOut, animatedStyle } = usePressScale(!!onPress);

  const base: ViewStyle = focal
    ? { backgroundColor: colors.bone, borderRadius: radii.xl }
    : {
        backgroundColor: tone === 'surface1' ? colors.surface1 : colors.surface2,
        borderRadius: radii.lg,
      };

  const body = (
    <View style={[styles.card, base, style]} {...rest}>
      {children}
    </View>
  );

  if (!onPress) return body;
  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptics.press();
          onPress();
        }}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
      >
        {body}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 24,
  },
});
