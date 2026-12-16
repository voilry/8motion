/**
 * You tab stack: the profile screen and the settings screens below it.
 * The tab bar (Dock) stays; screens bring their own quiet back affordance.
 */
import React from 'react';
import { Stack } from 'expo-router';

export default function YouLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
