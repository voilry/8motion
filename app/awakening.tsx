/**
 * Awakening — the first-run ritual (design.md 15.12, agent.md T6.1–T6.7).
 * Routed to from the root layout when onboarding is incomplete; there is no
 * navigation away mid-awakening.
 */
import React from 'react';

import { AwakeningScreen } from '@/features/awakening/AwakeningScreen';

export default function AwakeningRoute() {
  return <AwakeningScreen />;
}
