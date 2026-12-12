/**
 * Font loading (design.md 5.1, 17). Fonts load before first render; the splash
 * screen is held until they are ready (or have failed), so there is never a
 * flash of fallback text. If loading fails, the app still runs and text
 * components render in the platform default sans instead of a missing family.
 */
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
} from '@expo-google-fonts/bricolage-grotesque';
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
} from '@expo-google-fonts/figtree';

export const FONT_MAP = {
  BricolageGrotesque: BricolageGrotesque_600SemiBold,
  'BricolageGrotesque-Bold': BricolageGrotesque_700Bold,
  Figtree: Figtree_400Regular,
  'Figtree-Medium': Figtree_500Medium,
  'Figtree-SemiBold': Figtree_600SemiBold,
} as const;

/** Keys of the loaded font map; anything outside this falls back to system sans. */
export type LoadedFontFamily = keyof typeof FONT_MAP;

// Module-level flag so every Text can fall back without context wiring.
// Only true when every font actually loaded.
let fontsLoaded = false;

export function fontsAreLoaded(): boolean {
  return fontsLoaded;
}

export function useAppFonts() {
  const [loaded, error] = useFonts(FONT_MAP);

  useEffect(() => {
    if (loaded) fontsLoaded = true;
    if (error) {
      // Splash must never trap the user; fall back to system sans.
      console.warn('[fonts] failed to load, using system sans:', error);
    }
  }, [loaded, error]);

  return {
    /** True once splash may hide: fonts ready, or failed over to system sans. */
    ready: loaded || error != null,
    loaded,
  };
}
