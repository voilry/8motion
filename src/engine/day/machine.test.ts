import { canTransitionDay, reconcileMissedDays, transitionDay, IllegalTransition } from './machine';

describe('transitionDay', () => {
  it('walks the happy path planned -> active -> closed', () => {
    expect(transitionDay('planned', 'open')).toBe('active');
    expect(transitionDay('active', 'close')).toBe('closed');
    expect(transitionDay('active', 'auto_close')).toBe('auto_closed');
  });

  it('allows a never-opened planned day to be marked missed', () => {
    expect(transitionDay('planned', 'miss')).toBe('missed');
  });

  it('rejects illegal transitions', () => {
    const illegal: Array<[Parameters<typeof transitionDay>[0], Parameters<typeof transitionDay>[1]]> = [
      ['planned', 'close'],
      ['planned', 'auto_close'],
      ['active', 'open'],
      ['active', 'miss'],
      ['closed', 'close'],
      ['closed', 'open'],
      ['auto_closed', 'close'],
      ['missed', 'miss'],
      ['missed', 'open'],
    ];
    for (const [from, event] of illegal) {
      expect(() => transitionDay(from, event)).toThrow(IllegalTransition);
      expect(canTransitionDay(from, event)).toBe(false);
    }
  });

  it('terminal states have no transitions', () => {
    for (const s of ['closed', 'auto_closed', 'missed'] as const) {
      expect(canTransitionDay(s, 'open')).toBe(false);
      expect(canTransitionDay(s, 'close')).toBe(false);
      expect(canTransitionDay(s, 'miss')).toBe(false);
    }
  });
});

describe('reconcileMissedDays', () => {
  it('returns nothing for a fresh install', () => {
    expect(reconcileMissedDays(null, '2026-03-15').missedDates).toEqual([]);
  });

  it('returns nothing when the last opened day is today', () => {
    expect(reconcileMissedDays('2026-03-15', '2026-03-15').missedDates).toEqual([]);
  });

  it('flags every day between last open and today in a 4-day gap', () => {
    const r = reconcileMissedDays('2026-03-10', '2026-03-14');
    expect(r.missedDates).toEqual(['2026-03-11', '2026-03-12', '2026-03-13']);
    expect(r.anomaly).toBeUndefined();
  });

  it('flags nothing when today is the very next day', () => {
    expect(reconcileMissedDays('2026-03-10', '2026-03-11').missedDates).toEqual([]);
  });

  it('handles month boundaries', () => {
    const r = reconcileMissedDays('2026-02-26', '2026-03-02');
    expect(r.missedDates).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
  });

  it('reports clock-moved-backwards instead of inventing days', () => {
    const r = reconcileMissedDays('2026-03-15', '2026-03-14');
    expect(r.missedDates).toEqual([]);
    expect(r.anomaly).toBe('clock_moved_backwards');
  });
});
