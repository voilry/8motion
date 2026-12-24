/**
 * You (design 15.11, T7.6): the Core at full size with rank and level,
 * stats from real stat events with an evidence sheet and a soft trend,
 * titles and history only when there is something to show.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polyline } from 'react-native-svg';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { Sheet } from '@/ui/Sheet';
import { Core } from '@/ui/core/Core';
import type { Rank } from '@/ui/core/forms';
import { useProgressStore } from '@/state/progressStore';
import { xpToNext } from '@/engine/economy/progression';
import { getDatabase } from '@/data/db/singleton';
import {
  listHistory,
  listStatViews,
  listTitleViews,
  type HistoryDayView,
  type StatView,
  type TitleView,
} from '@/services/you';
import { useScreenActive } from '@/ui/useScreenActive';

const MODE_LABEL: Record<string, string> = {
  standard: 'Standard',
  hard: 'Hard',
  no_mercy: 'No mercy',
};

const PERSONA_LABEL: Record<string, string> = {
  default: 'The System',
  sarcastic: 'The System, tilted',
  cute: 'The System, softened',
};

export default function YouScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const screenActive = useScreenActive();
  const level = useProgressStore((s) => s.level);
  const rank = useProgressStore((s) => s.rank);
  const xpIntoLevel = useProgressStore((s) => s.xpIntoLevel);
  const streak = useProgressStore((s) => s.streak);
  const bestStreak = useProgressStore((s) => s.bestStreak);
  const mode = useProgressStore((s) => s.mode);
  const persona = useProgressStore((s) => s.persona);

  const [stats, setStats] = useState<StatView[]>([]);
  const [titles, setTitles] = useState<TitleView[]>([]);
  const [history, setHistory] = useState<HistoryDayView[]>([]);
  const [selectedStat, setSelectedStat] = useState<StatView | null>(null);

  useFocusEffect(
    useCallback(() => {
      const db = getDatabase();
      setStats(listStatViews(db));
      setTitles(listTitleViews(db));
      setHistory(listHistory(db));
    }, []),
  );

  const needed = xpToNext(level);

  return (
    <Background glow={0.08} active={screenActive}>
      <ScrollView
        style={styles.safe}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 110 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Core state="idle" rank={rank as Rank} size={170} active={screenActive} />
          <View style={styles.rankRow}>
            <Text variant="displayL" tone="primary">
              {rank}
            </Text>
            <Text variant="displayL" tone="secondary">
              · {level}
            </Text>
          </View>
          <Text variant="body" tone="secondary">
            {xpIntoLevel} of {needed} xp
          </Text>
        </View>

        <View style={styles.section}>
          <Text variant="caption" tone="quiet">
            Streak {streak} days · best {bestStreak} · {MODE_LABEL[mode] ?? mode} ·{' '}
            {PERSONA_LABEL[persona] ?? persona}
          </Text>
        </View>

        {stats.length > 0 && (
          <View style={styles.section}>
            <Text variant="title" tone="primary">
              Stats
            </Text>
            {stats.map((stat) => (
              <Pressable
                key={stat.id}
                style={styles.statRow}
                onPress={() => setSelectedStat(stat)}
                accessibilityRole="button"
                accessibilityLabel={`${stat.name}, ${stat.value}`}
              >
                <View style={styles.statText}>
                  <Text variant="title" tone="primary">
                    {stat.name}
                  </Text>
                  {stat.delta !== 0 && (
                    <Text variant="label" tone={stat.delta > 0 ? 'ember' : 'clay'}>
                      {stat.delta > 0 ? `+${stat.delta}` : stat.delta} this week
                    </Text>
                  )}
                </View>
                <Text variant="displayL" tone="primary">
                  {stat.value}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {titles.length > 0 && (
          <View style={styles.section}>
            <Text variant="title" tone="primary">
              Titles
            </Text>
            <View style={styles.titleWrap}>
              {titles.map((title) => (
                <View key={title.id} style={styles.titlePill}>
                  <Text variant="label" tone="ink">
                    {title.name}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {history.length > 0 && (
          <View style={styles.section}>
            <Text variant="title" tone="primary">
              History
            </Text>
            {history.map((day) => (
              <View key={day.date} style={styles.historyRow}>
                <Text variant="label" tone="secondary">
                  {day.date}
                </Text>
                <Text variant="label" tone="primary">
                  {day.completed} of {day.total} quests
                </Text>
              </View>
            ))}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => router.push('/(tabs)/you/settings')}
          style={({ pressed }) => [styles.settingsRow, pressed && styles.settingsRowPressed]}
        >
          <Text variant="body" tone="primary">
            Settings
          </Text>
        </Pressable>
      </ScrollView>

      <Sheet
        visible={selectedStat != null}
        onClose={() => setSelectedStat(null)}
        accessibilityLabel="Stat evidence"
      >
        {selectedStat && (
          <View style={styles.sheetBody}>
            <Text variant="title" tone="primary">
              {selectedStat.name}
            </Text>
            <Text variant="body" tone="secondary" style={styles.sheetText}>
              {selectedStat.description}
            </Text>
            <Text variant="label" tone="quiet">
              {selectedStat.evidence.length > 0
                ? `Moved by: ${selectedStat.evidence.join(', ')}`
                : 'No events yet.'}
            </Text>
            <TrendLine points={selectedStat.trend} />
            <Text variant="caption" tone="quiet">
              Last {selectedStat.trend.length} days
            </Text>
          </View>
        )}
      </Sheet>
    </Background>
  );
}

/** A soft trend line from daily cumulative values; flat when all equal. */
function TrendLine({ points }: { points: number[] }) {
  const width = 280;
  const height = 72;
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const coords = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = height - 8 - ((p - min) / span) * (height - 16);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Polyline
        points={coords}
        fill="none"
        stroke={colors.text3}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  hero: {
    alignItems: 'center',
    paddingTop: spacing.xl,
    gap: spacing.xs,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  section: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
  },
  statText: {
    gap: 2,
  },
  titleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  titlePill: {
    backgroundColor: colors.bone,
    borderRadius: radii.full,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  settingsRow: {
    minHeight: 56,
    marginTop: spacing['2xl'],
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  settingsRowPressed: {
    backgroundColor: colors.surface3,
  },
  sheetBody: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  sheetText: {
    textAlign: 'center',
  },
});
