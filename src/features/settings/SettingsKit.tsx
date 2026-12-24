/**
 * Settings kit — shared pieces for the settings screens.
 * Plain grouped lists: rows are labels and values, groups are separated
 * by space, never by dividers. No icons, touch targets stay >= 48.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Switch } from '@/ui/Switch';
import { useScreenActive } from '@/ui/useScreenActive';

export function SettingsScreen({ title, children }: { title: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const active = useScreenActive();
  return (
    <Background glow={0.05} active={active}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingTop: insets.top,
          paddingBottom: insets.bottom + 128,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/you'))}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Back"
            accessibilityState={{ disabled: false }}
            style={styles.back}
          >
            <Text variant="label" tone="secondary">
              Back
            </Text>
          </Pressable>
          <Text variant="displayM" tone="primary">
            {title}
          </Text>
        </View>
        {children}
      </ScrollView>
    </Background>
  );
}

export function Group({
  label,
  children,
  bare,
}: {
  label?: string;
  children: React.ReactNode;
  /** Skip the surface box; use when children bring their own surface (inputs). */
  bare?: boolean;
}) {
  return (
    <View style={styles.group}>
      {label ? (
        <Text variant="caption" tone="secondary" style={styles.groupLabel}>
          {label}
        </Text>
      ) : null}
      {bare ? (
        <View style={styles.groupBare}>{children}</View>
      ) : (
        <View style={styles.groupBody}>{children}</View>
      )}
    </View>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="caption" tone="secondary" style={styles.note}>
      {children}
    </Text>
  );
}

export interface RowProps {
  label: string;
  value?: string;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export function Row({ label, value, onPress, destructive, disabled }: RowProps) {
  const body = (
    <View style={styles.rowInner}>
      <Text variant="body" tone={destructive ? 'clay' : 'primary'}>
        {label}
      </Text>
      {value ? (
        <Text variant="body" tone="secondary" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
    </View>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && styles.rowPressed,
        disabled && styles.rowDisabled,
      ]}
    >
      {body}
    </Pressable>
  );
}

export interface SelectRowProps {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}

export function SelectRow({
  label,
  description,
  selected,
  onPress,
  accessibilityLabel,
  disabled,
}: SelectRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        selected && styles.rowSelected,
        pressed && !selected && styles.rowPressed,
        disabled && styles.rowDisabled,
      ]}
    >
      <View style={styles.rowInner}>
        <View style={styles.selectText}>
          <Text variant="body" tone={selected ? 'ink' : 'primary'}>
            {label}
          </Text>
          {description ? (
            <Text variant="caption" tone={selected ? 'ink' : 'secondary'}>
              {description}
            </Text>
          ) : null}
        </View>
        {selected ? (
          <Text variant="label" tone="ink">
            Current
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export interface ToggleRowProps {
  label: string;
  caption?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

export function ToggleRow({ label, caption, value, onValueChange, disabled }: ToggleRowProps) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text variant="body" tone="primary">
          {label}
        </Text>
        {caption ? (
          <Text variant="caption" tone="secondary" style={styles.toggleCaption}>
            {caption}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={label}
        disabled={disabled}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  back: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingRight: spacing.base,
  },
  group: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
    gap: spacing.sm,
  },
  groupLabel: {
    paddingLeft: spacing.xs,
  },
  groupBody: {
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  groupBare: {
    gap: spacing.base,
  },
  note: {
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  row: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  rowPressed: {
    backgroundColor: colors.surface3,
  },
  rowSelected: {
    backgroundColor: colors.bone,
  },
  selectText: {
    flex: 1,
    gap: 2,
  },
  rowDisabled: {
    opacity: 0.5,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    minHeight: 40,
  },
  value: {
    flexShrink: 1,
    textAlign: 'right',
  },
  toggleRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    gap: spacing.base,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
  toggleCaption: {
    paddingRight: spacing.sm,
  },
});
