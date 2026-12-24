/**
 * Sheet — design.md 13.4. Bottom sheet: surface-1, r-xl top corners, soft
 * floating shadow, opens with spatial-default, dismissed by drag-down or an
 * explicit action. Drag handle only when the sheet is draggable (default).
 */
import React, { useEffect } from 'react';
import {
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { floatingShadow } from '@/theme/shadows';
import { springs, springConfig } from '@/theme/motion';
import { useReducedMotion } from './useReducedMotion';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Show the drag handle and allow swipe-to-dismiss. Default true. */
  draggable?: boolean;
  /** Tap on the dimmed backdrop closes. Default true. */
  dismissOnBackdrop?: boolean;
  contentStyle?: ViewStyle;
  accessibilityLabel?: string;
}

const SCREEN_H = Dimensions.get('window').height;

export function Sheet({
  visible,
  onClose,
  children,
  draggable = true,
  dismissOnBackdrop = true,
  contentStyle,
  accessibilityLabel,
}: SheetProps) {
  const reduceMotion = useReducedMotion();
  const translateY = useSharedValue(SCREEN_H);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(translateY);
    cancelAnimation(backdrop);
    if (visible) {
      backdrop.value = withTiming(1, { duration: reduceMotion ? 120 : 220 });
      translateY.value = reduceMotion
        ? 0
        : withSpring(0, springConfig(springs.spatialDefault));
    } else {
      backdrop.value = withTiming(0, { duration: reduceMotion ? 120 : 180 });
      translateY.value = withTiming(SCREEN_H, { duration: reduceMotion ? 120 : 220 });
    }
  }, [visible, reduceMotion, translateY, backdrop]);

  const close = () => onClose();

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      if (e.translationY > 0) translateY.value = e.translationY;
    })
    .onEnd((e) => {
      if (e.translationY > 96 || e.velocityY > 600) {
        translateY.value = withTiming(SCREEN_H, { duration: 200 });
        runOnJS(close)();
      } else {
        translateY.value = withSpring(0, springConfig(springs.spatialDefault));
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, translateY.value) }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(backdrop.value, [0, 1], [0, 0.55]),
  }));

  const body = (
    <Animated.View
      style={[styles.sheet, sheetStyle, contentStyle]}
      accessibilityViewIsModal
      accessibilityLabel={accessibilityLabel}
    >
      {draggable ? (
        <View
          style={styles.handle}
          accessible={false}
          importantForAccessibility="no"
          pointerEvents="none"
        />
      ) : null}
      {children}
    </Animated.View>
  );

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable
          accessibilityRole={dismissOnBackdrop ? 'button' : undefined}
          accessibilityLabel={dismissOnBackdrop ? 'Close' : undefined}
          accessible={dismissOnBackdrop}
          style={StyleSheet.absoluteFill}
          onPress={dismissOnBackdrop ? onClose : undefined}
        />
      </Animated.View>
      {draggable ? (
        <GestureDetector gesture={pan}>
          <View style={styles.anchor} pointerEvents="box-none">
            {body}
          </View>
        </GestureDetector>
      ) : (
        <View style={styles.anchor} pointerEvents="box-none">
          {body}
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: colors.space,
  },
  anchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    backgroundColor: colors.surface1,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 32,
    maxHeight: '85%',
    ...floatingShadow,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radii.full,
    backgroundColor: colors.surface3,
    marginBottom: 16,
  },
});
