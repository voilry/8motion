/**
 * Item shapes for the Gates, Codex and Market (design 4.3, 15.8–15.10).
 *
 * Collectibles are geometric shapes, not emoji or images: each item id maps
 * deterministically to one of four silhouettes. Collected items are bone
 * with an ink silhouette; locked items are surface-1 with a darker tonal
 * silhouette — tone only, never outlines or question marks.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';

import { colors } from '@/theme/colors';
import type { Rarity } from '@/engine/types';

export type ItemForm = 'orb' | 'shard' | 'peak' | 'cube';

const FORMS: ItemForm[] = ['orb', 'shard', 'peak', 'cube'];

export function formForId(id: string): ItemForm {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return FORMS[hash % FORMS.length]!;
}

export function rarityColor(rarity: Rarity): string {
  return colors.rarity[rarity];
}

export function ItemSilhouette({
  form,
  size,
  color,
}: {
  form: ItemForm;
  size: number;
  color: string;
}) {
  const half = size / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {form === 'orb' && <Circle cx={half} cy={half} r={half * 0.86} fill={color} />}
      {form === 'shard' && (
        <Polygon points={`${half},${size * 0.04} ${size * 0.94},${half} ${half},${size * 0.96} ${size * 0.06},${half}`} fill={color} />
      )}
      {form === 'peak' && (
        <Polygon points={`${half},${size * 0.08} ${size * 0.92},${size * 0.9} ${size * 0.08},${size * 0.9}`} fill={color} />
      )}
      {form === 'cube' && (
        <Rect x={size * 0.12} y={size * 0.12} width={size * 0.76} height={size * 0.76} rx={size * 0.16} fill={color} />
      )}
    </Svg>
  );
}

/** A codex/market tile shape: collected bone, locked tonal silhouette. */
export function ItemShape({
  id,
  earned,
  size = 64,
}: {
  id: string;
  earned: boolean;
  size?: number;
}) {
  const form = formForId(id);
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: size * 0.28 },
        earned ? styles.earned : styles.locked,
      ]}
    >
      <ItemSilhouette
        form={form}
        size={size * 0.58}
        color={earned ? colors.ink : colors.spaceLift}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  earned: {
    backgroundColor: colors.bone,
  },
  locked: {
    backgroundColor: colors.surface1,
  },
});
