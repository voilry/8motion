/**
 * Codex view (design 15.9, T7.4): sets of shapes, collected bone with the
 * item's silhouette, locked tonal. Tapping a locked item opens its hint
 * sheet; hidden entries never render until earned. Set completion shows as
 * a filling shape; a completed set offers its one-time reward claim.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { getDatabase } from '@/data/db/singleton';
import { claimSetReward, listCodexSets, type CodexItemView, type CodexSetView } from '@/services/codex';
import { ItemShape, rarityColor } from './ItemShape';

export function CodexView() {
  const [sets, setSets] = useState<CodexSetView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<{ set: CodexSetView; item: CodexItemView } | null>(null);
  const [claimNote, setClaimNote] = useState<string | null>(null);

  const reload = useCallback(() => {
    const db = getDatabase();
    setSets(listCodexSets(db));
    setLoaded(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const onClaim = (set: CodexSetView) => {
    const db = getDatabase();
    const claim = claimSetReward(db, set.id);
    if (claim) {
      setClaimNote(
        claim.unlockedSet
          ? `${claim.title}. A new set opens: ${claim.unlockedSet}.`
          : `${claim.title}.`,
      );
    }
    reload();
  };

  if (loaded && sets.length === 0) {
    return (
      <Text variant="body" tone="quiet" style={styles.empty}>
        No sets yet. The System is still learning what to collect.
      </Text>
    );
  }

  return (
    <View style={styles.wrap}>
      {sets.map((set) => (
        <View key={set.id} style={styles.setBlock}>
          <View style={styles.setHeader}>
            <SetFillShape fill={set.fill} />
            <View style={styles.setTitleWrap}>
              <Text variant="title" tone="primary">
                {set.name}
              </Text>
              <Text variant="caption" tone="quiet">
                {set.theme}
              </Text>
            </View>
          </View>

          <View style={styles.grid}>
            {set.items.map((item) => (
              <Pressable
                key={item.id}
                style={styles.cell}
                onPress={() => setSelected({ set, item })}
                accessibilityRole="button"
                accessibilityLabel={item.earned ? item.name : `Locked entry, ${item.rarity}`}
              >
                <ItemShape id={item.id} earned={item.earned} size={72} />
                <Text
                  variant="caption"
                  tone={item.earned ? 'secondary' : 'quiet'}
                  numberOfLines={1}
                  style={styles.itemName}
                >
                  {item.earned ? item.name : item.rarity}
                </Text>
              </Pressable>
            ))}
          </View>

          {set.claimable && (
            <Button
              label={`Claim · ${set.rewardTitle}`}
              variant="system"
              onPress={() => onClaim(set)}
              style={styles.claim}
            />
          )}
          {set.claimed && (
            <Text variant="caption" tone="quiet" style={styles.claimedLine}>
              {set.rewardTitle} earned.
            </Text>
          )}
        </View>
      ))}

      {claimNote && (
        <Text variant="body" tone="secondary" style={styles.claimNote}>
          {claimNote}
        </Text>
      )}

      <Sheet
        visible={selected != null}
        onClose={() => setSelected(null)}
        accessibilityLabel={selected?.item.earned ? 'Codex entry' : 'Entry hint'}
      >
        {selected && (
          <View style={styles.sheetBody}>
            <ItemShape id={selected.item.id} earned={selected.item.earned} size={84} />
            <Text variant="title" tone="primary" style={styles.sheetTitle}>
              {selected.item.earned ? selected.item.name : 'Still locked'}
            </Text>
            <View style={[styles.rarityPill, { backgroundColor: `${rarityColor(selected.item.rarity)}22` }]}>
              <Text variant="caption" style={{ color: rarityColor(selected.item.rarity) }}>
                {selected.item.rarity}
              </Text>
            </View>
            <Text variant="body" tone="secondary" style={styles.sheetText}>
              {selected.item.earned
                ? selected.item.flavor
                : (selected.item.hint ?? 'The System has not written a hint for this one.')}
            </Text>
            {selected.item.earned && selected.item.earnedAt != null && (
              <Text variant="caption" tone="quiet">
                Earned {new Date(selected.item.earnedAt).toLocaleDateString()}
              </Text>
            )}
          </View>
        )}
      </Sheet>
    </View>
  );
}

/** Set completion as a filling shape, never a bar or a fraction (15.9). */
function SetFillShape({ fill }: { fill: number }) {
  const size = 44;
  return (
    <View style={[styles.fillShape, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <View style={[styles.fillBottom, { height: size * Math.min(1, Math.max(0, fill)) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xl,
    paddingBottom: spacing.xl,
  },
  empty: {
    marginTop: spacing.xl,
    textAlign: 'center',
  },
  setBlock: {
    gap: spacing.md,
  },
  setHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  setTitleWrap: {
    flex: 1,
    gap: 2,
  },
  fillShape: {
    backgroundColor: colors.surface1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  fillBottom: {
    backgroundColor: colors.bone,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  cell: {
    width: '30%',
    alignItems: 'center',
    gap: spacing.xs,
  },
  itemName: {
    textAlign: 'center',
  },
  claim: {
    marginTop: spacing.xs,
  },
  claimedLine: {
    textAlign: 'center',
  },
  claimNote: {
    textAlign: 'center',
  },
  sheetBody: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  sheetTitle: {
    textAlign: 'center',
  },
  rarityPill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
  },
  sheetText: {
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});
