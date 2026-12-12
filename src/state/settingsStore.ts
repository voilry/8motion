import { create } from 'zustand';

export interface SettingsState {
  /** Raw settings values keyed by settings-table key. */
  values: Record<string, unknown>;
  hydrated: boolean;
  setAll(values: Record<string, unknown>): void;
  setOne(key: string, value: unknown): void;
  reset(): void;
}

export const useSettingsStore = create<SettingsState>()((set) => ({
  values: {},
  hydrated: false,
  setAll: (values) => set({ values: { ...values }, hydrated: true }),
  setOne: (key, value) => set((state) => ({ values: { ...state.values, [key]: value } })),
  reset: () => set({ values: {}, hydrated: false }),
}));

/** Typed read helper with a default. */
export function setting<T>(key: string, fallback: T): T {
  const v = useSettingsStore.getState().values[key];
  return v === undefined ? fallback : (v as T);
}
