/**
 * Color tokens — design.md section 4. Do not add raw hex values elsewhere.
 * Color never carries meaning alone; pair it with a glyph, word or shape change.
 */

export const palette = {
  // Core palette (design.md 4.1)
  space: '#100D0C',
  spaceLift: '#17130F',
  surface1: '#1B1715',
  surface2: '#262120',
  surface3: '#322C29',
  bone: '#F1EBDD',
  boneDim: '#DDD5C4',
  ink: '#14110F',
  text1: '#F1EBDD',
  text2: '#B0A79A',
  text3: '#867E73',

  // Accent and meaning (design.md 4.2)
  ember: '#F5A524',
  emberContainer: '#3A2B10',
  onEmberContainer: '#FFD08A',
  clay: '#E8684A',
  clayContainer: '#3A1C16',
  onClayContainer: '#FFB4A3',
  sage: '#9CCB8F',
  sageContainer: '#1E2B1B',
  onSageContainer: '#C9EDBE',

  // Rarity (Gates and Codex only, design.md 4.3)
  rarityCommon: '#DDD5C4', // bone-dim
  rarityRare: '#8DB7E0',
  rarityEpic: '#B79CE6',
  rarityLegendary: '#F5A524', // ember
} as const;

export const colors = {
  // Surfaces
  space: palette.space,
  spaceLift: palette.spaceLift,
  surface1: palette.surface1,
  surface2: palette.surface2,
  surface3: palette.surface3,

  // Hero
  bone: palette.bone,
  boneDim: palette.boneDim,
  ink: palette.ink,

  // Text on dark
  text1: palette.text1,
  text2: palette.text2,
  text3: palette.text3,

  // Accent
  ember: palette.ember,
  emberContainer: palette.emberContainer,
  onEmberContainer: palette.onEmberContainer,
  clay: palette.clay,
  clayContainer: palette.clayContainer,
  onClayContainer: palette.onClayContainer,
  sage: palette.sage,
  sageContainer: palette.sageContainer,
  onSageContainer: palette.onSageContainer,

  // Rarity
  rarity: {
    common: palette.rarityCommon,
    rare: palette.rarityRare,
    epic: palette.rarityEpic,
    legendary: palette.rarityLegendary,
  },
} as const;
