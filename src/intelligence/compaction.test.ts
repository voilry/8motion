import { freshTestDb } from '../data/testUtils';
import { proposeCompactions, validateCompactionProposal, type Observation } from './compaction';
import { createIntelligence } from './service';

const observations: Observation[] = [
  { id: 'day-1', date: '2026-12-16', text: 'Morning walks improved my focus.', createdAt: 1 },
  { id: 'day-2', date: '2026-12-17', text: 'Morning walks improved my focus.', createdAt: 2 },
  { id: 'day-3', date: '2026-12-18', text: 'The budget report is due Friday.', createdAt: 3 },
];

describe('weekly compaction proposals', () => {
  it('clusters near-duplicates deterministically with the model disabled', async () => {
    const intelligence = createIntelligence({ db: freshTestDb(), enabled: () => false });
    const first = await proposeCompactions(observations, intelligence);
    const second = await proposeCompactions([...observations].reverse(), intelligence);

    expect(first).toHaveLength(1);
    expect(first[0]?.memberIds).toEqual(['day-1', 'day-2']);
    expect(first[0]?.representativeId).toBe('day-1');
    expect(first[0]?.mergedText).toContain('2026-12-16: Morning walks improved my focus.');
    expect(first[0]?.mergedText).toContain('2026-12-17: Morning walks improved my focus.');
    expect(second).toEqual(first);
    expect(validateCompactionProposal(first[0]!, observations)).toEqual([]);
  });

  it('rejects a merge that drops source evidence or names an unknown source', async () => {
    const intelligence = createIntelligence({ db: freshTestDb(), enabled: () => false });
    const proposal = (await proposeCompactions(observations, intelligence))[0]!;
    expect(
      validateCompactionProposal(
        { ...proposal, mergedText: 'only a summary remains' },
        observations,
      ),
    ).toEqual(expect.arrayContaining([expect.stringContaining('dropped source text')]));
    expect(
      validateCompactionProposal({ ...proposal, memberIds: ['day-1', 'missing'] }, observations),
    ).toEqual(expect.arrayContaining(['Unknown observation: missing']));
  });

  it('does not merge unrelated observations', async () => {
    const intelligence = createIntelligence({ db: freshTestDb(), enabled: () => false });
    expect(await proposeCompactions([observations[0]!, observations[2]!], intelligence)).toEqual(
      [],
    );
  });
});
