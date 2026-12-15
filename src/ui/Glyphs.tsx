/**
 * Identity glyphs — design.md 14. Solid filled shapes only, 24dp grid,
 * rounded, no outlines. Utility glyphs come from phosphor-react-native
 * (filled weight); these custom ones carry the app's identity.
 *
 *   Space — the Core (a circle)   Today — an arch/dungeon door   Vault — a pebble
 *   You — a simple figure         xp — a spark                  gold — a coin
 */
import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export interface GlyphProps {
  size?: number;
  color?: string;
  testID?: string;
  accessibilityLabel?: string;
}

const DEFAULT_SIZE = 24;

function useGlyphProps({ accessibilityLabel, testID }: GlyphProps) {
  return accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel, testID }
    : { accessible: false, importantForAccessibility: 'no-hide-descendants' as const, testID };
}

export function SpaceGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Circle cx={12} cy={12} r={8} fill={color} />
    </Svg>
  );
}

export function TodayGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A doorway: straight sides, semicircle top, flat base — a dungeon door.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Path d="M5 20 V11 a7 7 0 0 1 14 0 V20 Z" fill={color} />
    </Svg>
  );
}

export function VaultGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A pebble: soft squircle, slightly wider than tall.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Path d="M12 4c4.6 0 8 2.8 8 8 0 5.2-3.4 8-8 8s-8-2.8-8-8c0-5.2 3.4-8 8-8Z" fill={color} />
    </Svg>
  );
}

export function YouGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Circle cx={12} cy={7.2} r={3.6} fill={color} />
      <Path
        d="M5.5 20c0-3.9 2.9-6.4 6.5-6.4s6.5 2.5 6.5 6.4a1.6 1.6 0 0 1-1.6 1.6H7.1A1.6 1.6 0 0 1 5.5 20Z"
        fill={color}
      />
    </Svg>
  );
}

export function XpGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A four-pointed spark.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z" fill={color} />
    </Svg>
  );
}

export function GoldGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A chunky coin: disc with a punched inner ring (even-odd).
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Path
        fillRule="evenodd"
        d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4.2a5.8 5.8 0 1 1 0 11.6 5.8 5.8 0 0 1 0-11.6Z"
        fill={color}
      />
    </Svg>
  );
}

export function KeyGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A key drawn horizontally, rotated 45°: ring bow, shaft, two teeth.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <G rotation={45} originX={12} originY={12}>
        <Path
          fillRule="evenodd"
          d="M6 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0 2.3a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z"
          fill={color}
        />
        <Rect x={9} y={11} width={12} height={2} rx={1} fill={color} />
        <Rect x={15.2} y={13} width={2.2} height={3.4} rx={0.9} fill={color} />
        <Rect x={18.6} y={13} width={2.2} height={3.4} rx={0.9} fill={color} />
      </G>
    </Svg>
  );
}

export function ShardGlyph({ size = DEFAULT_SIZE, color = 'currentColor', ...rest }: GlyphProps) {
  const a11y = useGlyphProps(rest);
  // A single faceted shard — a tall diamond with an off-center split.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <Path d="M12 2l5.2 8.2L12 22 6.8 10.2 12 2Z" fill={color} />
      <Path d="M12 2l2.4 8.2L12 22 9.6 10.2 12 2Z" fill={color} opacity={0.55} />
    </Svg>
  );
}
