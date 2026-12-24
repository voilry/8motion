/**
 * Dev gallery — every component, chip, glyph and Core state in one scrollable
 * screen for visual QA. Only rendered when __DEV__ is true; in release builds
 * this route renders null and nothing links to it.
 *
 * Font scale: the system scale is shown at the top. The "×1.3" section is a
 * transform-zoom to eyeball density — true 130% font-scale QA uses the
 * Android system setting on a device (see design.md 17 / T11.1).
 */
import React, { useState } from 'react';
import { PixelRatio, ScrollView, StyleSheet, View } from 'react-native';
import { ArrowRight, Bell, Check, Flame } from 'phosphor-react-native';

import { Background } from '@/ui/Background';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Dock, type DockItem } from '@/ui/Dock';
import {
  GoldGlyph,
  KeyGlyph,
  SpaceGlyph,
  TodayGlyph,
  VaultGlyph,
  XpGlyph,
  YouGlyph,
} from '@/ui/Glyphs';
import { Input } from '@/ui/Input';
import { Moment, type MomentIntensity } from '@/ui/Moment';
import { Notice } from '@/ui/Notice';
import { Numeral } from '@/ui/Numeral';
import { Segmented, Switch } from '@/ui/Switch';
import { ShapeCard } from '@/ui/ShapeCard';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Core } from '@/ui/core/Core';
import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { spacing } from '@/theme/spacing';
import { useScreenActive } from '@/ui/useScreenActive';

const CORE_STATES = [
  'idle',
  'quest',
  'boss',
  'dayReady',
  'interrupt',
  'resting',
  'planning',
] as const;
const RANKS = ['E', 'C', 'S'] as const;
const DOCK_ITEMS: DockItem[] = [
  { key: 'space', label: 'Space', renderGlyph: (c) => <SpaceGlyph size={24} color={c} /> },
  { key: 'today', label: 'Today', renderGlyph: (c) => <TodayGlyph size={24} color={c} /> },
  { key: 'vault', label: 'Vault', renderGlyph: (c) => <VaultGlyph size={24} color={c} /> },
  { key: 'you', label: 'You', renderGlyph: (c) => <YouGlyph size={24} color={c} /> },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="quiet">
        {title}
      </Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Gallery() {
  const screenActive = useScreenActive();
  const [switchOn, setSwitchOn] = useState(true);
  const [segment, setSegment] = useState<'standard' | 'hard'>('standard');
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dockKey, setDockKey] = useState('today');
  const [moment, setMoment] = useState<MomentIntensity | null>(null);
  const fontScale = PixelRatio.getFontScale().toFixed(2);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text variant="title">Design gallery</Text>
          <Text variant="caption" tone="quiet">
            Dev-only · system font scale {fontScale}× · 8motion
          </Text>
        </View>

        <Section title="Background (clipped preview)">
          <View style={styles.frame}>
            <Background active={false} />
          </View>
        </Section>

        <Section title="Core states">
          <View style={styles.wrapRow}>
            {CORE_STATES.map((state) => (
              <View key={state} style={styles.cell}>
                <Core state={state} size={84} fill={state === 'quest' ? 0.62 : 0} active={screenActive} />
                <Text variant="caption" tone="secondary">
                  {state}
                </Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Core ranks (idle form)">
          <View style={styles.wrapRow}>
            {RANKS.map((rank) => (
              <View key={rank} style={styles.cell}>
                <Core state="idle" rank={rank} size={84} active={screenActive} />
                <Text variant="caption" tone="secondary">
                  rank {rank}
                </Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Buttons">
          <Button label="Begin the day" onPress={() => {}} />
          <Button label="Accept" variant="system" onPress={() => {}} />
          <Button label="Secondary" variant="secondary" fullWidth={false} onPress={() => {}} />
          <Button label="Quiet action" variant="quiet" onPress={() => {}} />
          <Button label="Disabled" disabled onPress={() => {}} />
        </Section>

        <Section title="Chips">
          <View style={styles.wrapRow}>
            <Chip label="Default chip" />
            <Chip label="+40 xp" variant="reward" />
            <Chip label="Miss −5%" variant="stakes" />
            <Chip label="Selected" variant="selected" />
          </View>
        </Section>

        <Section title="Shape cards">
          <ShapeCard>
            <Text variant="body">Surface 1 card. The default container.</Text>
          </ShapeCard>
          <ShapeCard tone="surface2">
            <Text variant="body">Surface 2 card. Raised one step.</Text>
          </ShapeCard>
          <ShapeCard focal>
            <Text variant="body" tone="ink">
              Focal card. Bone fill, ink text. One per screen.
            </Text>
          </ShapeCard>
        </Section>

        <Section title="Input, switch, segmented">
          <Input
            label="Say the thing"
            value={input}
            onChangeText={setInput}
            accessibilityLabel="Demo input"
          />
          <View style={styles.rowBetween}>
            <Text variant="body">Haptics</Text>
            <Switch value={switchOn} onValueChange={setSwitchOn} accessibilityLabel="Haptics" />
          </View>
          <Segmented
            options={[
              { value: 'standard', label: 'Standard' },
              { value: 'hard', label: 'Hard' },
            ]}
            value={segment}
            onChange={setSegment}
            accessibilityLabel="Mode"
          />
        </Section>

        <Section title="Numerals">
          <View style={styles.wrapRow}>
            <Numeral value={12} unit="xp" tone="ember" size="l" />
            <Numeral value={3} size="l" />
            <Numeral value="−5%" tone="clay" size="l" />
          </View>
          <Numeral value={1280} unit="xp" align="center" />
        </Section>

        <Section title="Type scale">
          <Text variant="displayL">Display</Text>
          <Text variant="title">Title — the day is yours</Text>
          <Text variant="bodyL">Body large. The System speaks in short, plain sentences.</Text>
          <Text variant="body">Body. One focal point, generous space, no borders anywhere.</Text>
          <Text variant="label" tone="secondary">
            Label — sentence case
          </Text>
          <Text variant="caption" tone="quiet">
            Caption quiet
          </Text>
        </Section>

        <Section title="Glyphs (identity)">
          <View style={styles.wrapRow}>
            <SpaceGlyph size={28} color={colors.bone} />
            <TodayGlyph size={28} color={colors.bone} />
            <VaultGlyph size={28} color={colors.bone} />
            <YouGlyph size={28} color={colors.bone} />
            <XpGlyph size={28} color={colors.ember} />
            <GoldGlyph size={28} color={colors.ember} />
            <KeyGlyph size={28} color={colors.ember} />
          </View>
          <View style={styles.wrapRow}>
            <Bell size={24} color={colors.text1} weight="fill" />
            <Flame size={24} color={colors.ember} weight="fill" />
            <Check size={24} color={colors.sage} weight="fill" />
            <ArrowRight size={24} color={colors.text2} weight="fill" />
          </View>
        </Section>

        <Section title="Notice">
          <Button label="Show notice" variant="secondary" onPress={() => setNotice('Quest complete. +40 xp')} />
          <Notice message={notice} onDone={() => setNotice(null)} />
        </Section>

        <Section title="Sheet">
          <Button label="Open sheet" variant="secondary" onPress={() => setSheetOpen(true)} />
          <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} accessibilityLabel="Demo sheet">
            <View style={styles.sheetContent}>
              <Text variant="title">A quiet sheet</Text>
              <Text variant="body" tone="secondary">
                Filled surface, rounded top corners, drag down to dismiss.
              </Text>
              <Button label="Done" onPress={() => setSheetOpen(false)} />
            </View>
          </Sheet>
        </Section>

        <Section title="Dock (contained frame)">
          <View style={styles.dockFrame}>
            <Dock items={DOCK_ITEMS} activeKey={dockKey} onSelect={setDockKey} idleDelayMs={60_000} />
          </View>
        </Section>

        <Section title="Moment (three intensities)">
          <View style={styles.wrapRow}>
            {(['small', 'medium', 'large'] as const).map((i) => (
              <Button
                key={i}
                label={i}
                variant="secondary"
                fullWidth={false}
                onPress={() => setMoment(i)}
              />
            ))}
          </View>
          <View style={styles.momentFrame}>
            {moment ? (
              <Moment intensity={moment} onDone={() => setMoment(null)}>
                <Numeral value={moment === 'large' ? 100 : 40} unit="xp" tone="ember" align="center" />
                <Text variant="body" tone="secondary">
                  Tap anywhere to skip
                </Text>
              </Moment>
            ) : (
              <Text variant="caption" tone="quiet">
                Play an intensity above
              </Text>
            )}
          </View>
        </Section>

        <Section title="1.3× density check (visual zoom)">
          <Text variant="caption" tone="quiet">
            Transform zoom, not the system font scale. Device QA at 130% uses the Android setting.
          </Text>
          <View style={styles.zoomWrap}>
            <View style={styles.zoomInner}>
              <Text variant="title">The day is yours</Text>
              <Text variant="body">Body text at the same density a 130% setting produces.</Text>
              <Button label="Begin" onPress={() => {}} />
            </View>
          </View>
        </Section>
      </ScrollView>
    </View>
  );
}

export default function DevGallery() {
  // __DEV__ is a compile-time constant; release builds render nothing.
  if (!__DEV__) return null;
  return <Gallery />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.space,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 64,
    gap: spacing.lg,
  },
  header: {
    gap: spacing.xs,
    paddingTop: spacing.xl,
  },
  section: {
    gap: spacing.sm,
  },
  sectionBody: {
    gap: spacing.md,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cell: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  frame: {
    height: 160,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  dockFrame: {
    height: 110,
    borderRadius: radii.md,
    backgroundColor: colors.space,
    overflow: 'hidden',
  },
  momentFrame: {
    height: 260,
    borderRadius: radii.md,
    backgroundColor: colors.space,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  zoomWrap: {
    overflow: 'hidden',
    borderRadius: radii.md,
  },
  zoomInner: {
    transform: [{ scale: 1.3 }],
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
});
