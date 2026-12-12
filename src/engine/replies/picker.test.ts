import { pickReply, STREAK_ANNOUNCE_AT } from './picker';
import type { ReplyLines } from '../types';

const full: ReplyLines = {
  boss_clear: 'boss done',
  personal_best: 'new best',
  streak_n: 'streak holds',
  on_time: 'on time',
  late: 'late but done',
  partial: 'partial credit',
  dodged: 'noted',
  generic: 'done',
};

describe('pickReply priority', () => {
  it('prefers boss_clear over everything', () => {
    expect(pickReply(full, { outcome: 'on_time', isBossClear: true, isPersonalBest: true, streak: STREAK_ANNOUNCE_AT })).toBe('boss done');
  });

  it('prefers personal_best over streak and outcome', () => {
    expect(pickReply(full, { outcome: 'on_time', isPersonalBest: true, streak: STREAK_ANNOUNCE_AT })).toBe('new best');
  });

  it('announces streaks only at multiples of the threshold', () => {
    expect(pickReply(full, { outcome: 'on_time', streak: STREAK_ANNOUNCE_AT })).toBe('streak holds');
    expect(pickReply(full, { outcome: 'on_time', streak: STREAK_ANNOUNCE_AT + 1 })).toBe('on time');
    expect(pickReply(full, { outcome: 'on_time', streak: 2 * STREAK_ANNOUNCE_AT })).toBe('streak holds');
  });

  it('picks by outcome', () => {
    expect(pickReply(full, { outcome: 'on_time' })).toBe('on time');
    expect(pickReply(full, { outcome: 'late' })).toBe('late but done');
    expect(pickReply(full, { outcome: 'partial' })).toBe('partial credit');
    expect(pickReply(full, { outcome: 'dodged' })).toBe('noted');
  });
});

describe('fallbacks', () => {
  it('falls back to generic when the specific variant is missing', () => {
    const lines: ReplyLines = { generic: 'done' };
    expect(pickReply(lines, { outcome: 'late' })).toBe('done');
    expect(pickReply(lines, { outcome: 'partial' })).toBe('done');
    expect(pickReply(lines, { outcome: 'dodged' })).toBe('done');
    expect(pickReply(lines, { outcome: 'on_time', isBossClear: true })).toBe('done');
  });

  it('late falls back to on_time before generic', () => {
    const lines: ReplyLines = { on_time: 'on time' };
    expect(pickReply(lines, { outcome: 'late' })).toBe('on time');
  });

  it('partial falls back to on_time before generic', () => {
    const lines: ReplyLines = { on_time: 'on time', generic: 'done' };
    expect(pickReply(lines, { outcome: 'partial' })).toBe('on time');
  });

  it('returns null when nothing is available', () => {
    expect(pickReply({}, { outcome: 'dodged' })).toBeNull();
    expect(pickReply({}, { outcome: 'on_time', isBossClear: true })).toBeNull();
  });
});
