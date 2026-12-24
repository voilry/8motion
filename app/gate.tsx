/**
 * Gate ceremony (design 15.8, T7.1/T7.3).
 *
 * Hold ~0.8s: the Core contracts, haptic ticks build, light leaks in the
 * incoming rarity color before the reveal. The pull itself commits when the
 * hold completes; anticipation length and burst size scale with rarity and
 * the whole reveal stays under 2.5s, skippable with one tap. Duplicates
 * dissolve into the shard numeral. Reduced motion: quiet cross-fades.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { springs, springConfig } from '@/theme/motion';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Numeral } from '@/ui/Numeral';
import { KeyGlyph, ShardGlyph } from '@/ui/Glyphs';
import { Core } from '@/ui/core/Core';
import { Moment } from '@/ui/Moment';
import { haptics } from '@/ui/haptics';
import { sound } from '@/ui/sound';
import { useReducedMotion } from '@/ui/useReducedMotion';
import { getDatabase } from '@/data/db/singleton';
import { pullGate, gateStatus, type GatePullView } from '@/services/gates';
import { useWalletStore } from '@/state/walletStore';
import { ItemShape, rarityColor } from '@/features/vault/ItemShape';
import { useScreenActive } from '@/ui/useScreenActive';

type Phase = 'idle' | 'holding' | 'leak' | 'reveal' | 'result';

const HOLD_MS = 800;
const ANTICIPATION: Record<string, number> = { common: 350, rare: 500, epic: 700, legendary: 900 };
const INTENSITY: Record<string, 'small' | 'medium' | 'large'> = {
  common: 'small',
  rare: 'small',
  epic: 'medium',
  legendary: 'large',
};

export default function GateScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const reduceMotion = useReducedMotion();
  const keys = useWalletStore((s) => s.balances.keys);
  const applyDeltas = useWalletStore((s) => s.applyDeltas);

  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<GatePullView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Initial gate status is computed lazily; after every pull the result screen
  // recomputes it from the ledger.
  const [pityLine, setPityLine] = useState(() => {
    try {
      return gateStatus(getDatabase()).pityLine;
    } catch {
      return '';
    }
  });
  const [canPull, setCanPull] = useState(() => {
    try {
      return gateStatus(getDatabase()).poolSize != null;
    } catch {
      return false;
    }
  });

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const holdInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const contract = useSharedValue(1);
  const leak = useSharedValue(0);
  const dissolve = useSharedValue(0);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (holdInterval.current) {
      clearInterval(holdInterval.current);
      holdInterval.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const finishHold = useCallback(() => {
    clearTimers();
    let pulled: GatePullView;
    try {
      pulled = pullGate(getDatabase());
    } catch (err) {
      setPhase('idle');
      if (reduceMotion) contract.value = 1;
      else contract.value = withSpring(1, springConfig(springs.spatialDefault));
      leak.value = 0;
      setError(
        err instanceof Error && err.message === 'insufficient_keys'
          ? 'Not enough keys. Complete quests to earn them.'
          : 'The Gate could not open. Try again in a moment.',
      );
      return;
    }
    setResult(pulled);
    applyDeltas({ keys: -3, shards: pulled.shardsAwarded });
    // The pool may be exhausted after this pull; reflect it for the next hold.
    setCanPull(gateStatus(getDatabase()).poolSize != null);
    setPhase('leak');
    // Light leaks in the incoming rarity color before the user knows it.
    const anticipation = reduceMotion ? 200 : ANTICIPATION[pulled.rarity] ?? 350;
    leak.value = withTiming(0.5, { duration: anticipation });
    later(() => {
      sound.bigMoment();
      setPhase('reveal');
    }, anticipation);
  }, [applyDeltas, clearTimers, contract, later, leak, reduceMotion]);

  const beginHold = useCallback(() => {
    if (phase !== 'idle' || !canPull || keys < 3) return;
    setError(null);
    setPhase('holding');
    if (reduceMotion) {
      contract.value = 0.94;
      leak.value = 0.12;
    } else {
      contract.value = withTiming(0.86, { duration: HOLD_MS });
      leak.value = withTiming(0.12, { duration: HOLD_MS });
    }
    holdInterval.current = setInterval(() => haptics.select(), reduceMotion ? 300 : 150);
    later(finishHold, HOLD_MS);
  }, [canPull, contract, keys, later, leak, phase, finishHold, reduceMotion]);

  const cancelHold = useCallback(() => {
    if (phase !== 'holding') return;
    clearTimers();
    setPhase('idle');
    if (reduceMotion) contract.value = 1;
    else contract.value = withSpring(1, springConfig(springs.spatialDefault));
    leak.value = withTiming(0, { duration: 150 });
  }, [clearTimers, contract, leak, phase, reduceMotion]);

  const coreStyle = useAnimatedStyle(() => ({ transform: [{ scale: contract.value }] }));
  const leakStyle = useAnimatedStyle(() => ({ opacity: leak.value }));
  const shardStyle = useAnimatedStyle(() => ({
    opacity: dissolve.value,
    transform: [{ translateY: (1 - dissolve.value) * 12 }],
  }));
  const itemStyle = useAnimatedStyle(() => ({ opacity: 1 - dissolve.value }));

  const resetForAnother = () => {
    clearTimers();
    setResult(null);
    setPhase('idle');
    dissolve.value = 0;
    leak.value = 0;
    contract.value = 1;
    const db = getDatabase();
    const status = gateStatus(db);
    setPityLine(status.pityLine);
    setCanPull(status.poolSize != null);
  };

  // Duplicate dissolve: the shape melts into the shard numeral (15.8).
  useEffect(() => {
    if (phase === 'result' && result?.duplicate) {
      dissolve.value = 0;
      timers.current.push(
        setTimeout(() => {
          dissolve.value = withTiming(1, { duration: reduceMotion ? 150 : 500 });
        }, reduceMotion ? 0 : 500),
      );
    }
  }, [phase, result, dissolve, reduceMotion]);

  const rarity = result?.rarity ?? 'common';
  const glowColor = rarityColor(rarity);
  const revealing = phase === 'leak' || phase === 'reveal';

  return (
    <Background glow={0.04} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xl }]}>
        {revealing && (
          <Animated.View
            pointerEvents="none"
            style={[styles.leak, { backgroundColor: glowColor }, leakStyle]}
          />
        )}

        {phase !== 'result' && (
          <View style={styles.centerStage}>
            <Animated.View style={coreStyle}>
              <Core
                state="idle"
                size={190}
                active={screenActive}
                accessibilityLabel="The Gate"
              />
            </Animated.View>
            <View style={styles.keyRow}>
              <KeyGlyph size={26} color={colors.text1} />
              <Numeral value={keys} size="l" />
            </View>
            <Text variant="caption" tone="quiet" style={styles.center}>
              {pityLine}
            </Text>
          </View>
        )}

        {phase === 'reveal' && result && (
          <Moment
            intensity={INTENSITY[rarity]}
            color={glowColor}
            onDone={() => setPhase('result')}
          >
            <ItemShape id={result.item.id} earned size={110} />
          </Moment>
        )}

        {phase === 'result' && result && (
          <View style={styles.resultStage}>
            <View style={styles.focalCard}>
              <Animated.View style={itemStyle}>
                <ItemShape id={result.item.id} earned size={96} />
              </Animated.View>
              {result.duplicate ? (
                <>
                  <Animated.View style={shardStyle}>
                    <View style={styles.shardGain}>
                      <ShardGlyph size={30} color={colors.ember} />
                      <Text variant="displayL" tone="ember">
                        +{result.shardsAwarded}
                      </Text>
                    </View>
                  </Animated.View>
                  <Text variant="body" tone="secondary" style={styles.center}>
                    {result.item.name}, already held. Dissolved into shards.
                  </Text>
                </>
              ) : (
                <>
                  <Text variant="title" tone="ink" style={styles.center}>
                    {result.item.name}
                  </Text>
                  <Text variant="body" style={[styles.center, styles.flavorInk]}>
                    {result.item.flavor}
                  </Text>
                </>
              )}
              <View style={[styles.rarityPill, { backgroundColor: `${glowColor}26` }]}>
                <Text variant="caption" style={{ color: glowColor }}>
                  {result.rarity}
                  {result.pityTriggered ? ' · pity' : ''}
                </Text>
              </View>
            </View>
            {result.setCompleted && (
              <Text variant="body" tone="secondary" style={styles.center}>
                The set is complete. Claim it in the Codex.
              </Text>
            )}
            <Text variant="caption" tone="quiet" style={styles.center}>
              {pityLine}
            </Text>
            <View style={styles.resultActions}>
              {keys >= 3 && canPull && (
                <Button label="Open again · 3 keys" variant="primary" onPress={resetForAnother} />
              )}
              <Button label="Back to the Vault" variant="quiet" onPress={() => router.back()} />
            </View>
          </View>
        )}

        {(phase === 'idle' || phase === 'holding') && (
          <View style={styles.holdZone}>
            {error && (
              <Text variant="body" tone="secondary" style={styles.center}>
                {error}
              </Text>
            )}
            <Pressable
              onPressIn={beginHold}
              onPressOut={cancelHold}
              disabled={!canPull || keys < 3}
              style={[styles.holdButton, (!canPull || keys < 3) && styles.holdDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Press and hold to open the Gate"
              accessibilityState={{ disabled: !canPull || keys < 3 }}
            >
              <Text variant="title" tone="ink">
                {phase === 'holding' ? 'Keep holding' : 'Hold to open'}
              </Text>
            </Pressable>
            <Text variant="caption" tone="quiet" style={styles.center}>
              Three keys per pull. The build is the point.
            </Text>
            <Button label="Not now" variant="quiet" onPress={() => router.back()} />
          </View>
        )}
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    justifyContent: 'space-between',
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  center: {
    textAlign: 'center',
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  leak: {
    position: 'absolute',
    top: '22%',
    alignSelf: 'center',
    width: 260,
    height: 260,
    borderRadius: 130,
  },
  holdZone: {
    gap: spacing.sm,
  },
  holdButton: {
    backgroundColor: colors.bone,
    borderRadius: radii.full,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdDisabled: {
    opacity: 0.4,
  },
  resultStage: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  focalCard: {
    backgroundColor: colors.bone,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  flavorInk: {
    color: colors.ink,
  },
  rarityPill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
  },
  shardGain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  resultActions: {
    gap: spacing.xs,
  },
});
