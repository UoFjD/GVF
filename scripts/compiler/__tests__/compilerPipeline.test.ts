import { describe, expect, it } from 'vitest';
import type { ActPack, CandidateSlot, LexiconEntry } from '../../../src/domain/schema';
import { CandidateSlotSchema } from '../../../src/domain/schema';
import { findNonDefiningWords } from '../definingVocab';
import { CLUSTERS_32, CORE_LEXICON_SEED } from '../lexiconSeed';
import { createDynamicRankAllocator, GRE_TARGET_POOL } from '../greTargetPool';
import { auditBookCoverage, buildGreedyVocabPlan } from '../planBookVocab';
import { buildBookPlan, splitChapterParagraphs } from '../sourceManifest';
import { parseActRangeSpec, parseArgs, sanitizeWarm2Pills } from '../compileBook';

function makeSlot(wordId: string, decoy1: string, decoy2: string): CandidateSlot {
  return CandidateSlotSchema.parse({
    slotId: `s-${wordId}`,
    wordId,
    lemma: wordId,
    roiRank: 10,
    clusterId: 'deceit-betrayal',
    wordClass: 'attitude_posture',
    startOffset: 0,
    endOffset: 5,
    rawPhrase: 'plain',
    escalatedPhrase: wordId,
    stressGuide: 'TEST',
    primeGloss: 'hide truth',
    whisperNudge: 'Check the mood.',
    promptText: 'What does it mean?',
    chips: [
      { id: 'c1', text: 'hiding the real truth', isCorrect: true },
      { id: 'c2', text: 'speaking open and clear', isCorrect: false },
      { id: 'c3', text: 'giving up too soon', isCorrect: false },
    ],
    correctChipId: 'c1',
    contrastWord: 'candid',
    blurbHit: 'Right.',
    blurbMiss: 'Not candid.',
    warm2Pills: [
      { word: wordId, isCorrect: true, mismatchNote: '' },
      { word: decoy1, isCorrect: false, mismatchNote: 'Wrong tone.' },
      { word: decoy2, isCorrect: false, mismatchNote: 'Wrong sense.' },
    ],
  });
}

describe('Stage 1 Compiler Pipeline Hardening', () => {
  it('splits long chapters cleanly at paragraph boundaries without truncation', () => {
    const shortParas = Array.from({ length: 10 }, (_, i) => `P${i} ` + 'a'.repeat(1200));
    expect(splitChapterParagraphs(shortParas)).toHaveLength(1);

    const medParas = Array.from({ length: 30 }, (_, i) => `P${i} ` + 'b'.repeat(1000));
    const medParts = splitChapterParagraphs(medParas);
    expect(medParts).toHaveLength(2);
    expect(medParts.flat()).toEqual(medParas);

    const longParas = Array.from({ length: 60 }, (_, i) => `P${i} ` + 'c'.repeat(900));
    const longParts = splitChapterParagraphs(longParas);
    expect(longParts).toHaveLength(3);
    expect(longParts.flat()).toEqual(longParas);
  });

  it('keeps all CORE_LEXICON_SEED primeGloss entries within defining vocab and <=18 chars', () => {
    for (const entry of CORE_LEXICON_SEED) {
      expect(
        findNonDefiningWords(entry.primeGloss),
        `OOV in seed ${entry.lemma}: "${entry.primeGloss}"`
      ).toEqual([]);
      expect(entry.primeGloss.length).toBeLessThanOrEqual(18);
      expect(entry.primeGloss.split(/\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it('eliminates the 127 dynamic rank ceiling and covers all 32 clusters cleanly', () => {
    expect(GRE_TARGET_POOL.length).toBeGreaterThanOrEqual(900);
    const clusters = new Set(GRE_TARGET_POOL.map((w) => w.clusterId));
    expect(clusters.size).toBe(CLUSTERS_32.length);

    const lexMap = new Map<string, LexiconEntry>(
      CORE_LEXICON_SEED.map((w) => [w.wordId, w])
    );
    const allocator = createDynamicRankAllocator(lexMap);
    const allocated = new Set<number>();
    for (let i = 0; i < 260; i += 1) {
      const rank = allocator.allocate(`newword${i}`);
      expect(rank).toBeGreaterThan(GRE_TARGET_POOL.length);
      expect(rank).toBeLessThanOrEqual(1300);
      allocated.add(rank);
    }
    expect(allocated.size).toBe(260);
  });

  it('generates a greedy full-book vocab plan with >=4 appearances and 100% cross-act spread', () => {
    const acts = buildBookPlan();
    const plan = buildGreedyVocabPlan(acts, GRE_TARGET_POOL);
    expect(plan.totalScenes).toBeGreaterThanOrEqual(117);
    expect(plan.targetPoolSize).toBeGreaterThanOrEqual(650);
    expect(plan.plannedOccurrenceStats.minAppearances).toBeGreaterThanOrEqual(4);
    expect(plan.plannedOccurrenceStats.wordsWithLessThan4).toBe(0);
    expect(plan.plannedOccurrenceStats.crossActCoveragePct).toBe(100);
    expect(plan.scenes[0].samePoolDecoyBank.length).toBeGreaterThanOrEqual(45);
  });

  it('audits compiled acts for missing planned words, orphans, and same-pool warm2 decoys', () => {
    const fakeActs: ActPack[] = [
      {
        actId: 'act-01',
        actNumber: 1,
        title: 'Act 1',
        subtitle: 'Sub',
        scenes: [
          {
            sceneId: 'act-01-s01',
            actId: 'act-01',
            actNumber: 1,
            sceneNumber: 1,
            globalIndex: 0,
            title: 'S1',
            chapterSource: 'Ch1',
            wordCount: 850,
            recapBlurb: 'Recap.',
            wellnessCue: 'Rest.',
            nextSceneTitle: 'S2',
            charactersInScene: ['dantes'],
            paragraphs: [
              {
                paragraphIdx: 0,
                baseText: 'plain text here',
                slots: [makeSlot('obsequious', 'belie', 'taciturn')],
              },
              {
                paragraphIdx: 1,
                baseText: 'plain text here',
                slots: [makeSlot('belie', 'obscurewordxyz', 'candor')],
              },
            ],
          },
        ],
      },
      {
        actId: 'act-02',
        actNumber: 2,
        title: 'Act 2',
        subtitle: 'Sub',
        scenes: [
          {
            sceneId: 'act-02-s01',
            actId: 'act-02',
            actNumber: 2,
            sceneNumber: 1,
            globalIndex: 4,
            title: 'S5',
            chapterSource: 'Ch5',
            wordCount: 850,
            recapBlurb: 'Recap.',
            wellnessCue: 'Rest.',
            nextSceneTitle: null,
            charactersInScene: ['dantes'],
            paragraphs: [
              {
                paragraphIdx: 0,
                baseText: 'plain text here',
                slots: [makeSlot('obsequious', 'ephemeral', 'lucid')],
              },
            ],
          },
        ],
      },
    ];

    const report = auditBookCoverage(fakeActs, null);
    expect(report.totalSlots).toBe(3);
    expect(report.totalUniqueWords).toBe(2);
    expect(report.orphanWords).toEqual(['belie']);
    expect(report.crossActWords).toBe(1);
    expect(report.firstToSecondGapMedian).toBe(4);
    expect(report.warm2DecoyTotal).toBe(6);
    expect(report.warm2DecoyInPool).toBe(5);
  });

  it('sanitizes warm2Pills to always yield 3 distinct pills drawn from the decoy bank on collision', () => {
    const pills = sanitizeWarm2Pills(
      'belied',
      'belie',
      {
        warm2Decoy1: 'belied',
        warm2Decoy1Note: 'dupe',
        warm2Decoy2: '',
        warm2Decoy2Note: '',
        contrastWord: 'corroborate',
      },
      ['obsequious', 'taciturn', 'ephemeral'],
      'act-01-s01-p0-0'
    );
    expect(pills).toHaveLength(3);
    expect(pills.filter((p) => p.isCorrect)).toHaveLength(1);
    const words = new Set(pills.map((p) => p.word.toLowerCase()));
    expect(words.size).toBe(3);
    expect(words.has('belied')).toBe(true);

    // Article consistency: if escalatedPhrase has "an ", every pill must carry a/an uniformly
    const articlePills = sanitizeWarm2Pills(
      'an austere',
      'austere',
      {
        warm2Decoy1: 'ingenuous',
        warm2Decoy1Note: 'too trusting',
        warm2Decoy2: 'a tepid',
        warm2Decoy2Note: 'too mild',
        contrastWord: 'lenient',
      },
      ['ingenuous', 'tepid'],
      'act-02-s02-p0-1'
    );
    expect(articlePills.every((p) => /^(a|an)\s+/i.test(p.word))).toBe(true);
    expect(articlePills.some((p) => p.word === 'an austere' && p.isCorrect)).toBe(true);
    expect(articlePills.some((p) => p.word === 'an ingenuous' && !p.isCorrect)).toBe(true);
    expect(articlePills.some((p) => p.word === 'a tepid' && !p.isCorrect)).toBe(true);
  });

  it('defaults to medium literary thinking, low judge thinking, flex tier, and parses act specs', () => {
    const defaults = parseArgs([]);
    expect(defaults.literaryThinking).toBe('medium');
    expect(defaults.judgeThinking).toBe('low');
    expect(defaults.serviceTier).toBe('flex');
    expect(defaults.concurrency).toBe(2);

    const stdOpts = parseArgs(['--acts', '1-3', '--service-tier', 'standard', '--skip-extras']);
    expect(stdOpts.actsSpec).toBe('1-3');
    expect(stdOpts.concurrency).toBe(4);
    expect(stdOpts.skipExtras).toBe(true);

    expect([...parseActRangeSpec('1-3,5', 40)].sort((a, b) => a - b)).toEqual([1, 2, 3, 5]);
    expect(parseActRangeSpec('all', 40).size).toBe(40);
  });
});
