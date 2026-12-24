/**
 * Shared chrome for the awakening scenes: the dark space background, a back
 * affordance (never navigation away), the growing Core and the bottom action.
 * The letter scene is the exception — it is the bone page and lays itself out.
 */
import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaretLeft } from 'phosphor-react-native';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Core } from '@/ui/core/Core';
import { useScreenActive } from '@/ui/useScreenActive';

/** Roughly how far into the sequence we are, 0..1. */
export function sceneProgress(step: number, total: number): number {
  if (total <= 1) return 1;
  return Math.min(1, Math.max(0, step / (total - 1)));
}

/** The Core grows as the awakening proceeds: 96dp at the opening to ~184dp. */
export function coreSizeFor(step: number, total: number): number {
  return Math.round(96 + sceneProgress(step, total) * 88);
}

export function BackButton({ onPress, onBone = false }: { onPress: () => void; onBone?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={12}
      style={styles.back}
    >
      <CaretLeft size={26} color={onBone ? colors.ink : colors.text2} weight="bold" />
    </Pressable>
  );
}

export interface SceneScaffoldProps {
  /** Omit to hide the back affordance (first scene, final ritual). */
  onBack?: () => void;
  /** Core size in dp; omit to hide the Core. */
  coreSize?: number;
  coreState?: 'idle' | 'planning';
  children: React.ReactNode;
  /** Bottom action area, already inset-aware. */
  bottom?: React.ReactNode;
}

export function SceneScaffold({
  onBack,
  coreSize,
  coreState = 'idle',
  children,
  bottom,
}: SceneScaffoldProps) {
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  return (
    <Background glow={0.08} active={screenActive}>
      <KeyboardAvoidingView
        style={[styles.root, { paddingTop: insets.top }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          {onBack ? <BackButton onPress={onBack} /> : <View style={styles.backSpacer} />}
        </View>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {coreSize ? (
            <View style={styles.coreSlot}>
              <Core
                state={coreState}
                rank="E"
                size={coreSize}
                active={screenActive}
                accessibilityLabel="The System, forming"
              />
            </View>
          ) : null}
          {children}
        </ScrollView>
        {bottom ? (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
            {bottom}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Background>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
  },
  back: {
    width: 48,
    height: 48,
    justifyContent: 'center',
  },
  backSpacer: {
    width: 48,
    height: 48,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.base,
  },
  coreSlot: {
    marginBottom: spacing.sm,
  },
  bottom: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
});
