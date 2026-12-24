/**
 * Whether a screen is both focused and the app is in the foreground.
 * Ambient Skia motion uses this so backgrounded or covered screens stop
 * rendering animation work (design.md 17).
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';

export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  return active;
}

export function useScreenActive(): boolean {
  const focused = useIsFocused();
  const appActive = useAppActive();
  return focused && appActive;
}

/** True only when ambient Skia/Reanimated motion may run. */
export function ambientMotionActive(
  screenActive: boolean,
  appActive: boolean,
  reduceMotion: boolean,
): boolean {
  return screenActive && appActive && !reduceMotion;
}
