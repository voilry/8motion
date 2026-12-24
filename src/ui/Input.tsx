/**
 * Input — design.md 13.5. Filled surface2, r-md, 56 tall (grows for multiline),
 * no border. Focus lightens to surface3 and turns the caret ember. The label
 * is the placeholder text and shrinks upward once the field has content/focus.
 * The letter variant is the large bone page with ink text, no ruled lines.
 */
import React, { useState } from 'react';
import {
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { spacing } from '@/theme/spacing';
import { springs, springConfig } from '@/theme/motion';
import { Text } from './Text';
import { useReducedMotion } from './useReducedMotion';

export interface InputProps extends TextInputProps {
  label: string;
  variant?: 'default' | 'letter';
  containerStyle?: ViewStyle;
}

export function Input({
  label,
  variant = 'default',
  containerStyle,
  onFocus,
  onBlur,
  onChangeText,
  value,
  defaultValue,
  multiline,
  ...rest
}: InputProps) {
  const reduceMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [inner, setInner] = useState(defaultValue ?? '');
  const lift = useSharedValue((value ?? defaultValue ?? '').length > 0 ? 1 : 0);

  const text = value !== undefined ? value : inner;
  const isFloating = focused || text.length > 0;

  React.useEffect(() => {
    lift.value = reduceMotion
      ? isFloating
        ? 1
        : 0
      : withSpring(isFloating ? 1 : 0, springConfig(springs.spatialDefault));
  }, [isFloating, lift, reduceMotion]);

  const labelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(lift.value, [0, 1], [1, 0.72]),
    transform: [
      { translateY: interpolate(lift.value, [0, 1], [14, 0]) },
      { scale: interpolate(lift.value, [0, 1], [1, 0.75]) },
    ],
  }));

  if (variant === 'letter') {
    return (
      <View style={[styles.letterWrap, containerStyle]}>
        <TextInput
          {...rest}
          multiline
          value={text}
          onChangeText={(t) => {
            setInner(t);
            onChangeText?.(t);
          }}
          placeholder={label}
          placeholderTextColor={colors.ink}
          selectionColor={colors.ember}
          cursorColor={colors.ember}
          style={styles.letterInput}
          textAlignVertical="top"
          accessibilityLabel={label}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        focused && styles.containerFocused,
        multiline && styles.containerMultiline,
        containerStyle,
      ]}
    >
      {!multiline && (
        <Animated.View pointerEvents="none" style={[styles.labelWrap, labelStyle]}>
          <Text variant="body" tone="secondary">
            {label}
          </Text>
        </Animated.View>
      )}
      <TextInput
        {...rest}
        multiline={multiline}
        value={text}
        onChangeText={(t) => {
          setInner(t);
          onChangeText?.(t);
        }}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        placeholder={multiline ? label : ''}
        selectionColor={colors.ember}
        cursorColor={colors.ember}
        placeholderTextColor={colors.text2}
        style={[styles.input, multiline && styles.inputMultiline]}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface2,
    borderRadius: radii.md,
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
  },
  containerFocused: {
    backgroundColor: colors.surface3,
  },
  containerMultiline: {
    height: undefined,
    minHeight: 96,
    paddingVertical: spacing.sm,
  },
  labelWrap: {
    position: 'absolute',
    left: spacing.base,
    top: 5,
  },
  input: {
    color: colors.text1,
    fontSize: 16,
    lineHeight: 24,
    paddingTop: 14,
    paddingBottom: 2,
  },
  inputMultiline: {
    minHeight: 72,
    paddingTop: 20,
  },
  letterWrap: {
    backgroundColor: colors.bone,
    borderRadius: radii.lg,
    padding: spacing.lg,
    flex: 1,
  },
  letterInput: {
    flex: 1,
    minHeight: 320,
    color: colors.ink,
    fontSize: 18,
    lineHeight: 27,
    padding: 0,
  },
});
