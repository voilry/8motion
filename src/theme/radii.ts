/** Radii — design.md 6.2. Inner radius = outer radius − padding between them. */
export const radii = {
  sm: 16, // small chips inside a shape
  md: 24, // inputs, small tiles
  lg: 32, // cards, tiles
  xl: 44, // focal cards, bottom sheets (top corners)
  full: 999, // pills and circles
} as const;
