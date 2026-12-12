import { create } from 'zustand';
import type { Currency } from '../data/repositories/ledger';

export type WalletBalances = Record<Currency, number>;

const ZERO: WalletBalances = { xp: 0, gold: 0, keys: 0, shards: 0 };

export interface WalletState {
  balances: WalletBalances;
  hydrated: boolean;
  setBalances(balances: WalletBalances): void;
  /** Apply explicit deltas after a transaction commits. */
  applyDeltas(deltas: Partial<WalletBalances>): void;
  reset(): void;
}

export const useWalletStore = create<WalletState>()((set) => ({
  balances: { ...ZERO },
  hydrated: false,
  setBalances: (balances) => set({ balances: { ...balances }, hydrated: true }),
  applyDeltas: (deltas) =>
    set((state) => ({
      balances: {
        xp: state.balances.xp + (deltas.xp ?? 0),
        gold: state.balances.gold + (deltas.gold ?? 0),
        keys: state.balances.keys + (deltas.keys ?? 0),
        shards: state.balances.shards + (deltas.shards ?? 0),
      },
    })),
  reset: () => set({ balances: { ...ZERO }, hydrated: false }),
}));
