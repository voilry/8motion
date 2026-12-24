/**
 * Shop view (design 15.10, T7.3/T7.5): code-priced stock in a two-column
 * grid, a purchase sheet with one primary action, guaranteed shard picks,
 * and the pack — every owned consumable with its real Use effect.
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
import { GoldGlyph, ShardGlyph } from '@/ui/Glyphs';
import { getDatabase } from '@/data/db/singleton';
import { appDayFor } from '@/services/appSettings';
import {
  listMarketStock,
  purchaseListing,
  rerollableQuests,
  applyInventoryItem,
  type MarketListing,
} from '@/services/market';
import { shardPick, shardPickCandidates, type GateItemView } from '@/services/gates';
import { shopPickCost } from '@/engine/economy/gates';
import type { InventoryKind, Rarity } from '@/engine/types';
import { useWalletStore } from '@/state/walletStore';
import { ItemShape, rarityColor } from './ItemShape';
import { logger } from '@/services/logger';

const UTILITY_KINDS: InventoryKind[] = [
  'streak_shield',
  'quest_reroll',
  'rest_pass',
  'xp_boost',
  'cooldown_lift',
];

export function ShopView() {
  const [today, setToday] = useState('');
  const [stock, setStock] = useState<MarketListing[]>([]);
  const [picks, setPicks] = useState<GateItemView[]>([]);
  const [buyTarget, setBuyTarget] = useState<MarketListing | null>(null);
  const [pickTarget, setPickTarget] = useState<GateItemView | null>(null);
  const [rerollOpen, setRerollOpen] = useState(false);
  const [rerollTargets, setRerollTargets] = useState<{ id: string; title: string }[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const applyDeltas = useWalletStore((s) => s.applyDeltas);

  const reload = useCallback(() => {
    const db = getDatabase();
    const date = appDayFor(db);
    setToday(date);
    setStock(listMarketStock(db, date));
    setPicks(shardPickCandidates(db));
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const onBuy = () => {
    if (!buyTarget) return;
    const db = getDatabase();
    try {
      purchaseListing(db, buyTarget.id, today);
      applyDeltas({
        [buyTarget.currency]: -buyTarget.price,
        ...(buyTarget.kind === 'shard_exchange' ? { shards: 1 } : {}),
      });
      setNote(`${buyTarget.name} added to your pack.`);
    } catch {
      setNote('Not enough to buy that yet.');
    }
    setBuyTarget(null);
    reload();
  };

  const onPick = () => {
    if (!pickTarget) return;
    const db = getDatabase();
    try {
      const cost = shopPickCost(pickTarget.rarity as Exclude<Rarity, 'common'>);
      const result = shardPick(db, pickTarget.rarity as Exclude<Rarity, 'common'>, pickTarget.id);
      applyDeltas({ shards: -cost });
      setNote(`${result.item.name} is yours.${result.setCompleted ? ' The set is complete.' : ''}`);
    } catch {
      setNote('Not enough shards for that pick.');
    }
    setPickTarget(null);
    reload();
  };

  const onUse = (kind: InventoryKind, questId?: string) => {
    const db = getDatabase();
    try {
      const message = applyInventoryItem(db, kind, today, { questId });
      setNote(message);
    } catch (err) {
      logger.warn('shop', 'inventory use failed', { error: String(err) });
      setNote(
        err instanceof Error && err.message === 'no_target'
          ? 'Nothing to reroll right now.'
          : 'Could not use that item. Try again.',
      );
    }
    setRerollOpen(false);
    reload();
  };

  const openReroll = () => {
    const db = getDatabase();
    setRerollTargets(rerollableQuests(db, today));
    setRerollOpen(true);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {stock.map((item) => (
          <Pressable
            key={item.id}
            style={[styles.card, !item.affordable && styles.unaffordable]}
            onPress={() => setBuyTarget(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${item.price} ${item.currency}`}
          >
            <ItemShape id={item.id} earned={item.owned > 0} size={56} />
            <Text variant="label" tone="primary" numberOfLines={2} style={styles.cardName}>
              {item.name}
            </Text>
            <View style={styles.priceRow}>
              {item.currency === 'gold' ? (
                <GoldGlyph size={14} color={colors.ember} />
              ) : (
                <ShardGlyph size={14} color={colors.ember} />
              )}
              <Text variant="label" tone="ember">
                {item.price}
              </Text>
              {item.owned > 0 && (
                <Text variant="caption" tone="quiet">
                  · {item.owned}
                </Text>
              )}
            </View>
          </Pressable>
        ))}
      </View>

      {picks.length > 0 && (
        <View style={styles.section}>
          <Text variant="title" tone="primary">
            Guaranteed picks
          </Text>
          <Text variant="caption" tone="quiet">
            Shards buy certainty. No luck involved.
          </Text>
          {picks.map((item) => {
            const cost = shopPickCost(item.rarity as Exclude<Rarity, 'common'>);
            return (
              <Pressable
                key={item.id}
                style={styles.pickRow}
                onPress={() => setPickTarget(item)}
                accessibilityRole="button"
                accessibilityLabel={`Pick ${item.name} for ${cost} shards`}
              >
                <View style={[styles.pickDot, { backgroundColor: rarityColor(item.rarity) }]} />
                <Text variant="label" tone="primary" style={styles.pickName}>
                  {item.name}
                </Text>
                <ShardGlyph size={14} color={colors.ember} />
                <Text variant="label" tone="ember">
                  {cost}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.section}>
        <Text variant="title" tone="primary">
          Your pack
        </Text>
        {UTILITY_KINDS.map((kind) => {
          const owned = stock.find((s) => s.kind === kind)?.owned ?? 0;
          if (owned === 0) return null;
          return (
            <View key={kind} style={styles.packRow}>
              <Text variant="label" tone="primary" style={styles.pickName}>
                {stock.find((s) => s.kind === kind)?.name ?? kind} · {owned}
              </Text>
              <Button
                label="Use"
                variant="secondary"
                fullWidth={false}
                onPress={() => (kind === 'quest_reroll' ? openReroll() : onUse(kind))}
              />
            </View>
          );
        })}
        {UTILITY_KINDS.every((kind) => (stock.find((s) => s.kind === kind)?.owned ?? 0) === 0) && (
          <Text variant="caption" tone="quiet">
            Consumables you buy wait here.
          </Text>
        )}
      </View>

      {note && (
        <Text variant="body" tone="secondary" style={styles.note}>
          {note}
        </Text>
      )}

      <Sheet visible={buyTarget != null} onClose={() => setBuyTarget(null)} accessibilityLabel="Buy item">
        {buyTarget && (
          <View style={styles.sheetBody}>
            <Text variant="title" tone="primary">
              {buyTarget.name}
            </Text>
            {buyTarget.blurb && (
              <Text variant="body" tone="secondary" style={styles.sheetText}>
                {buyTarget.blurb}
              </Text>
            )}
            <Button
              label={`Buy · ${buyTarget.price} ${buyTarget.currency}`}
              variant="primary"
              disabled={!buyTarget.affordable}
              onPress={onBuy}
              style={styles.sheetAction}
            />
          </View>
        )}
      </Sheet>

      <Sheet visible={pickTarget != null} onClose={() => setPickTarget(null)} accessibilityLabel="Guaranteed pick">
        {pickTarget && (
          <View style={styles.sheetBody}>
            <ItemShape id={pickTarget.id} earned size={84} />
            <Text variant="title" tone="primary">
              {pickTarget.name}
            </Text>
            <Text variant="body" tone="secondary" style={styles.sheetText}>
              {pickTarget.flavor}
            </Text>
            <Button
              label={`Claim · ${shopPickCost(pickTarget.rarity as Exclude<Rarity, 'common'>)} shards`}
              variant="primary"
              onPress={onPick}
              style={styles.sheetAction}
            />
          </View>
        )}
      </Sheet>

      <Sheet visible={rerollOpen} onClose={() => setRerollOpen(false)} accessibilityLabel="Reroll a quest">
        <Text variant="title" tone="primary">
          Reroll which quest?
        </Text>
        <Text variant="caption" tone="quiet" style={styles.rerollHint}>
          Only offered, standalone quests. The replacement is gentler.
        </Text>
        {rerollTargets.length === 0 ? (
          <Text variant="body" tone="secondary" style={styles.sheetText}>
            Nothing to reroll right now.
          </Text>
        ) : (
          rerollTargets.map((target) => (
            <View key={target.id} style={styles.rerollRow}>
              <Text variant="label" tone="primary" style={styles.pickName}>
                {target.title}
              </Text>
              <Button
                label="Reroll"
                variant="secondary"
                fullWidth={false}
                onPress={() => onUse('quest_reroll', target.id)}
              />
            </View>
          ))
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xl,
    paddingBottom: spacing.xl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  card: {
    width: '47%',
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.base,
    alignItems: 'center',
    gap: spacing.sm,
  },
  unaffordable: {
    opacity: 0.5,
  },
  cardName: {
    textAlign: 'center',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  section: {
    gap: spacing.sm,
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.base,
  },
  pickDot: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
  },
  pickName: {
    flex: 1,
  },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  note: {
    textAlign: 'center',
  },
  sheetBody: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  sheetText: {
    textAlign: 'center',
  },
  sheetAction: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
  rerollHint: {
    marginTop: spacing.xs,
  },
  rerollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
