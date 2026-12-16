/**
 * Vault tab stack: Gates, Codex and Shop live under one segmented screen.
 */
import React from 'react';
import { Stack } from 'expo-router';

export default function VaultLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
