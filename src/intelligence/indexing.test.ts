import { createInMemoryFs } from '../ai/memory/fs';
import { DaysRepo } from '../data/repositories/days';
import { freshTestDb } from '../data/testUtils';
import { compilePlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import {
  buildStoredDayDigest,
  collectIndexSources,
  indexCompiledQuests,
  indexDayDebrief,
  recentNoteTags,
} from './indexing';
import { createIntelligence } from './service';

const DATE = '2026-12-17';
const NOW = new Date(2026, 11, 17, 22).getTime();

describe('intelligence indexing hooks', () => {
  it('indexes every compiled quest with a stable source id and model version', async () => {
    const db = freshTestDb();
    const intelligence = createIntelligence({ db, enabled: () => false, now: () => NOW });
    const compiled = compilePlan(VALID_PLAN, { seed: 'index-test' });
    await indexCompiledQuests(intelligence, VALID_PLAN, compiled);

    const rows = db.all<{ source_id: string; model_version: string }>(
      "SELECT source_id, model_version FROM embeddings WHERE source_type = 'quest'",
    );
    expect(rows).toHaveLength(compiled.quests.length);
    expect(new Set(rows.map((row) => row.source_id))).toEqual(
      new Set(compiled.quests.map((quest) => quest.id)),
    );
    expect(rows.every((row) => row.model_version === 'lexical-v1')).toBe(true);
  });

  it('tags a debrief, persists noteTags, and indexes both note and canonical digest', async () => {
    const db = freshTestDb();
    const days = new DaysRepo(db);
    days.ensure(DATE);
    days.markClosed(DATE, {
      state: 'closed',
      closedAt: NOW,
      debriefJson: JSON.stringify({ mood: 'off', note: 'ran 3k, knee felt off' }),
    });
    const intelligence = createIntelligence({ db, enabled: () => false, now: () => NOW });

    const tags = await indexDayDebrief(db, intelligence, DATE);
    expect(tags).toEqual(expect.arrayContaining(['injury', 'fatigue']));
    expect(buildStoredDayDigest(db, DATE)).toContain('note_tags: fatigue, injury');
    expect(recentNoteTags(db, '2026-12-18')).toEqual(expect.arrayContaining(['injury', 'fatigue']));
    expect(recentNoteTags(db, '2026-12-20')).toEqual([]);
    expect(
      db.all("SELECT * FROM embeddings WHERE source_type IN ('debrief', 'digest')"),
    ).toHaveLength(2);
  });

  it('collects source-owned memory notes but excludes MAP and frozen core files', async () => {
    const db = freshTestDb();
    const fs = createInMemoryFs({
      'user/patterns.md': '<!-- description: patterns -->\nMorning walks help focus.',
      'core/rules.md': '<!-- description: rules -->\nFrozen rules.',
      'MAP.md': '# MAP',
    });
    const sources = await collectIndexSources(db, fs);
    const notes = sources.filter((source) => source.sourceType === 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0]?.sourceId).toBe('user/patterns.md');
    expect(notes[0]?.text).toContain('Morning walks help focus.');
  });
});
