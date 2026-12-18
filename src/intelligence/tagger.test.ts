import { keywordTags, PrototypeTagger, TAG_LABELS, TAG_PROTOTYPES } from './tagger';

describe('on-device tagger', () => {
  it('yields injury and fatigue for the required observation', () => {
    expect(keywordTags('ran 3k, knee felt off')).toEqual(
      expect.arrayContaining(['injury', 'fatigue']),
    );
  });

  it('uses nearest prototypes with per-label thresholds', async () => {
    const embed = async (text: string): Promise<Float32Array> => {
      if (text === 'mystery observation') return new Float32Array([1, 0]);
      if (text === TAG_PROTOTYPES.injury[0]) return new Float32Array([1, 0]);
      return new Float32Array([0, 1]);
    };
    const tags = await new PrototypeTagger(embed).tag('mystery observation');
    expect(tags).toEqual(['injury']);
    expect(TAG_LABELS).toHaveLength(10);
  });

  it('returns no semantic labels below every threshold', async () => {
    // Distinct input and prototype directions; every prototype remains [1, 0].
    const orthogonal = new PrototypeTagger(async (text) =>
      text === 'unrelated words' ? new Float32Array([0, 1]) : new Float32Array([1, 0]),
    );
    expect(await orthogonal.tag('unrelated words')).toEqual([]);
  });
});
