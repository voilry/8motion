/**
 * Elevation — design.md 6.3. Elevation is tone, not shadow.
 * The only shadow in the app is the large, warm-black shadow on floating
 * elements (the dock, bottom sheets, the interrupt takeover).
 */
export const floatingShadow = {
  shadowColor: '#14110F', // ink — warm black, never pure black
  shadowOpacity: 0.35,
  shadowRadius: 32,
  shadowOffset: { width: 0, height: 12 },
  elevation: 16,
} as const;
