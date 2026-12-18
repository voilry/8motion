import { planDateAfterClose } from './planning';

// Keep this pure-date test in the node project: the planning service's app
// adapters are irrelevant here and expo-file-system is ESM-only. Jest hoists
// these mocks above the import during transformation.
jest.mock('../ai/nightly', () => ({ runNightlyPlan: jest.fn() }));
jest.mock('./provider', () => ({ configuredProvider: jest.fn() }));
jest.mock('./memoryFs', () => ({ createExpoMemoryFs: jest.fn() }));
jest.mock('../intelligence/runtime', () => ({ nativeIntelligence: jest.fn() }));

describe('planDateAfterClose', () => {
  it('plans tomorrow after closing the current day', () => {
    expect(planDateAfterClose('2026-03-16', '2026-03-16')).toBe('2026-03-17');
  });

  it('plans today after closing a stale day, even after a long gap', () => {
    expect(planDateAfterClose('2026-03-15', '2026-03-16')).toBe('2026-03-16');
    expect(planDateAfterClose('2026-03-10', '2026-03-16')).toBe('2026-03-16');
  });
});
