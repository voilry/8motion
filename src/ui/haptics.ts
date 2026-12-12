/**
 * Haptics map — design.md 9, agent.md 11/T1.12.
 *
 * One wrapper around expo-haptics honoring the user's haptics setting.
 * The setting lives in a module-level holder until the settings store lands
 * (Phase 3/6); call setHapticsEnabled() when it hydrates. Haptics are ON
 * by default (design.md 9 / D-025). Sound is out of scope (off in v1).
 */
import * as Haptics from 'expo-haptics';

let enabled = true;

export function setHapticsEnabled(value: boolean) {
  enabled = value;
}

export function hapticsEnabled() {
  return enabled;
}

const safe = (fn: () => Promise<void>) => () => {
  if (!enabled) return;
  fn().catch(() => {
    // Haptics are best-effort; never crash on unsupported devices.
  });
};

export const haptics = {
  /** Chip or toggle change */
  select: safe(() => Haptics.selectionAsync()),
  /** Button press */
  press: safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Accepting a quest */
  accept: safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Quest complete */
  questComplete: safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Boss cleared, rare-or-better reveal, rank up */
  bigMoment: safe(() =>
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).then(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    ),
  ),
  /** Interrupt arrival */
  interrupt: safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
} as const;
