/**
 * Dock — design.md 12. A floating surface-2 pill at the bottom, ~64dp tall,
 * four identity glyphs. The selected destination gets a bone pill behind its
 * glyph plus a label; others show glyph only. Fades to 30% after 3s idle,
 * returns to full on touch. Intended as the custom `tabBar` for `Tabs`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { floatingShadow } from '@/theme/shadows';
import { springs, springConfig } from '@/theme/motion';
import { haptics } from './haptics';
import { Text } from './Text';

export interface DockItem {
  key: string;
  label: string;
  renderGlyph: (color: string, focused: boolean) => React.ReactNode;
}

export interface DockProps {
  items: DockItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Idle fade delay in ms. Default 3000. */
  idleDelayMs?: number;
}

export function Dock({ items, activeKey, onSelect, idleDelayMs = 3000 }: DockProps) {
  const opacity = useSharedValue(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poke = useCallback(() => {
    opacity.value = withTiming(1, { duration: 150 });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      opacity.value = withTiming(0.3, { duration: 600 });
    }, idleDelayMs);
  }, [idleDelayMs, opacity]);

  useEffect(() => {
    poke();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [poke, activeKey]);

  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const selected = layouts[activeKey];
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);

  useEffect(() => {
    if (selected) {
      pillX.value = withSpring(selected.x, springConfig(springs.spatialFast));
      pillW.value = withSpring(selected.width, springConfig(springs.spatialFast));
    }
  }, [selected, pillX, pillW]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
    width: pillW.value,
  }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  const onItemLayout = (key: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) =>
      prev[key] && prev[key].x === x && prev[key].width === width ? prev : { ...prev, [key]: { x, width } },
    );
  };

  return (
    <Animated.View style={[styles.wrap, fadeStyle]}>
      <Pressable
        onPress={poke}
        accessibilityRole="toolbar"
        style={styles.pill}
        android_ripple={{ color: 'transparent', borderless: false }}
      >
        {selected ? <Animated.View style={[styles.thumb, pillStyle]} /> : null}
        {items.map((item) => {
          const active = item.key === activeKey;
          const tint = active ? colors.ink : colors.text2;
          return (
            <Pressable
              key={item.key}
              onLayout={onItemLayout(item.key)}
              onPress={() => {
                if (!active) haptics.select();
                poke();
                onSelect(item.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              hitSlop={6}
              style={styles.item}
            >
              {item.renderGlyph(tint, active)}
              {active ? (
                <Text variant="label" tone="ink" style={styles.label}>
                  {item.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 28,
    alignSelf: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.surface2,
    paddingHorizontal: 10,
    gap: 4,
    ...floatingShadow,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    borderRadius: radii.full,
    backgroundColor: colors.bone,
  },
  item: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    zIndex: 1,
  },
  label: {
    marginRight: 2,
  },
});
