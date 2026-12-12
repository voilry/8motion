/**
 * Type tokens — design.md section 5.
 * Display: Bricolage Grotesque (600/700). Text: Figtree (400/500/600).
 * Sentence case always; display gets slight negative tracking, text none.
 * Display wraps at ~20-28 chars; body at ~40-60.
 */

export const fontFamily = {
  display: 'BricolageGrotesque',
  displayBold: 'BricolageGrotesque-Bold',
  text: 'Figtree',
  textMedium: 'Figtree-Medium',
  textSemiBold: 'Figtree-SemiBold',
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semiBold: '600',
  bold: '700',
} as const;

/** Sizes and line heights in dp/sp from design.md 5.2. */
export const typeScale = {
  displayXl: { fontSize: 64, lineHeight: 64, fontFamily: fontFamily.displayBold, letterSpacing: -1 },
  displayL: { fontSize: 44, lineHeight: 48, fontFamily: fontFamily.display, letterSpacing: -0.75 },
  displayM: { fontSize: 32, lineHeight: 38, fontFamily: fontFamily.display, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: fontFamily.display, letterSpacing: -0.25 },
  bodyL: { fontSize: 18, lineHeight: 27, fontFamily: fontFamily.text },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.text },
  label: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.textMedium },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: fontFamily.text },
} as const;

export type TypeToken = keyof typeof typeScale;
