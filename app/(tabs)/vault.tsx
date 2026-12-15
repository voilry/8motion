/**
 * Vault (design.md 15.9/15.10) — minimal for now: the wallet, plainly.
 * The Codex, Gates and Market land in Phase 7. This screen shows only
 * what is real today: what you hold.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { KeyGlyph, GoldGlyph, ShardGlyph } from '@/ui/Glyphs';
import { useWalletStore } from '@/state/walletStore';

export default function VaultScreen() {
  const insets = useSafeAreaInsets();
  const balances = useWalletStore((s) => s.balances);

  return (
    <Background glow={0.06} active={false}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text variant="displayM" tone="primary">
            The Vault
          </Text>
          <Text variant="caption" tone="quiet">
            What you hold
          </Text>
        </View>

        <View style={styles.rows}>
          <BalanceRow
            glyph={<KeyGlyph size={28} color={colors.text1} />}
            label="Keys"
            value={balances.keys}
          />
          <BalanceRow
            glyph={<GoldGlyph size={28} color={colors.ember} />}
            label="Gold"
            value={balances.gold}
          />
          <BalanceRow
            glyph={<ShardGlyph size={28} color={colors.bone} />}
            label="Shards"
            value={balances.shards}
          />
        </View>
      </View>
    </Background>
  );
}

function BalanceRow({
  glyph,
  label,
  value,
}: {
  glyph: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.glyphSlot}>{glyph}</View>
      <Text variant="label" tone="secondary" style={styles.label}>
        {label}
      </Text>
      <Text variant="title" tone="primary" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.xs,
  },
  rows: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.base,
  },
  glyphSlot: {
    width: 40,
    alignItems: 'center',
  },
  label: {
    flex: 1,
  },
  value: {
    fontVariant: ['tabular-nums'],
  },
});
