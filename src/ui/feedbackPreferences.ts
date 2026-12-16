/**
 * Platform-neutral feedback switches shared by hydration, settings, haptics
 * and sound. Keeping this free of Expo imports lets pure Node tests hydrate.
 */

let haptics = true;
let sound = false;

export function setHapticsEnabled(value: boolean) {
  haptics = value;
}

export function hapticsEnabled() {
  return haptics;
}

export function setSoundEnabled(value: boolean) {
  sound = value;
}

export function soundEnabled() {
  return sound;
}
