/**
 * Tabs (agent.md T5.2): four destinations behind the custom Dock.
 * The Dock renders instead of any default tab bar; screens reserve
 * bottom padding so content clears the floating pill.
 */
import React from 'react';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Dock, type DockItem } from '@/ui/Dock';
import { SpaceGlyph, TodayGlyph, VaultGlyph, YouGlyph } from '@/ui/Glyphs';

const ITEMS: DockItem[] = [
  { key: 'index', label: 'Space', renderGlyph: (color) => <SpaceGlyph size={24} color={color} /> },
  { key: 'today', label: 'Today', renderGlyph: (color) => <TodayGlyph size={24} color={color} /> },
  { key: 'vault', label: 'Vault', renderGlyph: (color) => <VaultGlyph size={24} color={color} /> },
  { key: 'you', label: 'You', renderGlyph: (color) => <YouGlyph size={24} color={color} /> },
];

function DockTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const active = state.routes[state.index];
  return (
    <Dock
      items={ITEMS}
      activeKey={active?.name ?? 'index'}
      onSelect={(key) => {
        const target = state.routes.find((r) => r.name === key);
        if (target && target.name !== active?.name) {
          navigateToTab(target.key);
        }
      }}
    />
  );
}

export default function TabsLayout() {
  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{ headerShown: false, animation: 'fade' }}
        tabBar={(props) => <DockTabBar {...props} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Space' }} />
        <Tabs.Screen name="today" options={{ title: 'Today' }} />
        <Tabs.Screen name="vault" options={{ title: 'Vault' }} />
        <Tabs.Screen name="you" options={{ title: 'You' }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
