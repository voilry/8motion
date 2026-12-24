/**
 * Gates view (design 15.8): the quiet part of the summon. Core, key count,
 * the always-visible pity line and the honest Odds sheet. Open leads to the
 * full-screen hold-to-open ceremony in /gate.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { Numeral } from '@/ui/Numeral';
import { KeyGlyph, ShardGlyph } from '@/ui/Glyphs';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { getDatabase } from '@/data/db/singleton';
import { gateOdds, gateStatus, activeSet } from '@/services/gates';
import { useWalletStore } from '@/state/walletStore';
import { useProgressStore } from '@/state/progressStore';
import { useScreenActive } from '@/ui/useScreenActive';
import { rarityColor } from './ItemShape';

export function GatesView() {
  const router = useRouter();
  const screenActive = useScreenActive();
  const keys = useWalletStore((s) => s.balances.keys);
  const shards = useWalletStore((s) => s.balances.shards);
  const rank = useProgressStore((s) => s.rank);
  const [pityLine, setPityLine] = useState('');
  const [setName, setSetName] = useState<string | null>(null);
  const [oddsOpen, setOddsOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const db = getDatabase();
      setPityLine(gateStatus(db).pityLine);
      setSetName(activeSet(db)?.name ?? null);
    }, []),
  );

  const canOpen = keys >= 3 && setName != null;

  return (
    <View style={styles.wrap}>
      <View style={styles.coreWrap}>
        <Core state="idle" rank={rank as Rank} size={170} active={screenActive} />
      </View>
      {setName ? (
        <Text variant="label" tone="quiet" style={styles.center}>
          {setName}
        </Text>
      ) : (
        <Text variant="body" tone="quiet" style={styles.center}>
          The Gate is quiet. A new set is still forming.
        </Text>
      )}

      <View style={styles.keyRow}>
        <KeyGlyph size={30} color={colors.text1} />
        <Numeral value={keys} size="l" accessibilityLabel={`${keys} keys`} />
      </View>
      <View style={styles.shardRow}>
        <ShardGlyph size={16} color={colors.text3} />
        <Text variant="caption" tone="quiet">
          {shards} shards
        </Text>
      </View>

      <Text variant="caption" tone="quiet" style={[styles.center, styles.pity]}>
        {pityLine}
      </Text>
      <View style={styles.oddsAction}>
        <Button label="Odds" variant="quiet" onPress={() => setOddsOpen(true)} />
      </View>

      <View style={styles.openZone}>
        <Button
          label="Open · 3 keys"
          variant="primary"
          disabled={!canOpen}
          onPress={() => router.push('/gate')}
          accessibilityLabel="Open the Gate"
        />
        {keys < 3 && (
          <Text variant="caption" tone="quiet" style={[styles.center, styles.hint]}>
            Keys come only from completed quests.
          </Text>
        )}
      </View>

      <Sheet visible={oddsOpen} onClose={() => setOddsOpen(false)} accessibilityLabel="Gate odds">
        <Text variant="title" tone="primary">
          The honest numbers
        </Text>
        <Text variant="body" tone="secondary" style={styles.oddsIntro}>
          One pull costs 3 keys. Duplicates become shards.
        </Text>
        {gateOdds().map((row) => (
          <View key={row.rarity} style={styles.oddsRow}>
            <View style={[styles.oddsDot, { backgroundColor: rarityColor(row.rarity) }]} />
            <Text variant="label" tone="primary" style={styles.oddsName}>
              {row.rarity}
            </Text>
            <Text variant="label" tone="secondary">
              {(row.chance * 100).toFixed(row.chance < 0.1 ? 1 : 0)}%
            </Text>
            <Text variant="caption" tone="quiet" style={styles.oddsPity}>
              {row.pityAt ? `guaranteed by ${row.pityAt}` : 'base tier'}
            </Text>
            <Text variant="caption" tone="quiet">
              {row.shards} shards
            </Text>
          </View>
        ))}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
    paddingBottom: spacing.xl,
  },
  coreWrap: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
  center: {
    textAlign: 'center',
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  shardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  pity: {
    marginTop: spacing.lg,
  },
  oddsAction: {
    alignItems: 'center',
    marginTop: -spacing.sm,
  },
  openZone: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  hint: {
    marginTop: spacing.xs,
  },
  oddsIntro: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  oddsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  oddsDot: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
  },
  oddsName: {
    width: 84,
  },
  oddsPity: {
    flex: 1,
  },
});
