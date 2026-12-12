/**
 * Typed event bus for engine-domain events (agent.md 7.4).
 * The UI/services subscribe; the engine never imports them.
 */

export interface EngineEvents {
  quest_completed: {
    questId: string;
    kind: string;
    xp: number;
    gold: number;
    roll: 'normal' | 'bonus' | 'critical';
    keys: number;
  };
  quest_partial: { questId: string; kind: string; xp: number; gold: number };
  quest_failed: { questId: string; kind: string };
  quest_expired: { questId: string };
  quest_declined: { questId: string };
  day_closed: {
    day: string;
    completed: number;
    partial: number;
    xpEarned: number;
    goldEarned: number;
    keysEarned: number;
    streak: number;
  };
  missed_days_applied: { dates: string[]; xpLost: number; goldLost: number; rankDropped: boolean };
  level_up: { from: number; to: number };
  streak_extended: { streak: number };
}

export class TypedEventBus<Events extends object> {
  private listeners = new Map<keyof Events, Set<(payload: never) => void>>();

  on<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void): () => void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(fn as (payload: never) => void);
    this.listeners.set(event, set);
    return () => this.off(event, fn);
  }

  off<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void): void {
    this.listeners.get(event)?.delete(fn as (payload: never) => void);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      (fn as (p: Events[K]) => void)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
