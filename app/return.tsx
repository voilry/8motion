/**
 * Return — the screen after missed days (design.md 15.6, agent.md T5.9).
 *
 * Quiet, no drama: one System line stating the facts, the cost as clay
 * numerals, one primary action into Complete Day for the last opened day.
 * The penalties were already applied at reconcile; this only reports them.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/spacing';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Numeral } from '@/ui/Numeral';
import { useProgressStore } from '@/state/progressStore';
import { useScreenActive } from '@/ui/useScreenActive';

const NUMBER_WORDS = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

function daysMissedLine(days: number): string {
  const word =
    Number.isInteger(days) && days >= 0 && days <= 10 ? NUMBER_WORDS[days] : String(days);
  return `${word} ${days === 1 ? 'day' : 'days'} missed.`;
}

export default function ReturnScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const params = useLocalSearchParams<{
    days?: string;
    xp?: string;
    gold?: string;
    shields?: string;
    pending?: string;
    forfeited?: string;
    rankDropped?: string;
  }>();

  const days = Math.max(0, Number(params.days ?? 0) || 0);
  const xp = Math.max(0, Number(params.xp ?? 0) || 0);
  const gold = Math.max(0, Number(params.gold ?? 0) || 0);
  const shields = Math.max(0, Number(params.shields ?? 0) || 0);
  const forfeited = params.forfeited === '1';
  const rankDropped = params.rankDropped === '1';
  const pending = params.pending ?? '';
  const mode = useProgressStore((s) => s.mode);

  const onPrimary = () => {
    if (pending) router.replace({ pathname: '/complete-day', params: { date: pending } });
    else router.replace('/(tabs)');
  };

  const stern = mode === 'no_mercy';

  return (
    <Background glow={0.05} active={screenActive}>
      <View
        style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.lg }]}
      >
        <View style={styles.center}>
          <Text
            variant="displayL"
            tone="primary"
            style={styles.headline}
            accessibilityRole="header"
          >
            {days === 0 ? 'You are back.' : daysMissedLine(days)}
          </Text>

          {xp > 0 || gold > 0 ? (
            <View style={styles.costs}>
              {xp > 0 ? <Numeral value={xp} unit="xp" tone="clay" align="center" /> : null}
              {gold > 0 ? <Numeral value={gold} unit="gold" tone="clay" align="center" /> : null}
            </View>
          ) : (
            <Text variant="body" tone="secondary" style={styles.quiet}>
              Nothing was taken.
            </Text>
          )}

          {shields > 0 ? (
            <Text variant="label" tone="secondary" style={styles.quiet}>
              {shields === 1 ? 'One shield held.' : `${shields} shields held.`}
            </Text>
          ) : null}

          {forfeited ? (
            <Text variant="label" tone="secondary" style={styles.quiet}>
              {stern ? 'The chain is gone.' : 'The streak is gone.'}
            </Text>
          ) : null}

          {rankDropped ? (
            <Text variant="label" tone="secondary" style={styles.quiet}>
              You dropped a rank.
            </Text>
          ) : null}
        </View>

        <View style={styles.bottom}>
          <Button
            label={pending ? 'Close the last day' : 'Back to today'}
            onPress={onPrimary}
            testID="return-primary"
          />
        </View>
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  headline: {
    textAlign: 'center',
  },
  costs: {
    marginTop: spacing.sm,
    gap: spacing.xs,
    alignItems: 'center',
  },
  quiet: {
    textAlign: 'center',
  },
  bottom: {
    paddingHorizontal: spacing.lg,
  },
});
