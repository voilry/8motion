/**
 * The Vault (design 15.8–15.10): Gates, Codex and Shop behind two-or-more
 * pills, exactly as many as exist. Each view owns its data; the summon
 * ceremony itself is the full-screen /gate route.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { GatesView } from '@/features/vault/GatesView';
import { CodexView } from '@/features/vault/CodexView';
import { ShopView } from '@/features/vault/ShopView';
import { useScreenActive } from '@/ui/useScreenActive';

type Section = 'gates' | 'codex' | 'shop';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'gates', label: 'Gates' },
  { id: 'codex', label: 'Codex' },
  { id: 'shop', label: 'Shop' },
];

export default function VaultScreen() {
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const [section, setSection] = useState<Section>('gates');

  return (
    <Background glow={0.06} active={screenActive}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text variant="displayM" tone="primary">
            The Vault
          </Text>
          <View style={styles.pills}>
            {SECTIONS.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setSection(s.id)}
                style={[styles.pill, section === s.id && styles.pillActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: section === s.id }}
                accessibilityLabel={s.label}
              >
                <Text variant="label" tone={section === s.id ? 'ink' : 'secondary'}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
          showsVerticalScrollIndicator={false}
        >
          {section === 'gates' && <GatesView />}
          {section === 'codex' && <CodexView />}
          {section === 'shop' && <ShopView />}
        </ScrollView>
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.base,
  },
  pills: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pill: {
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radii.full,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface1,
  },
  pillActive: {
    backgroundColor: colors.bone,
  },
  scroll: {
    flex: 1,
    marginTop: spacing.md,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
});
