import { describe, expect, it } from 'vitest';
import { clampTargetScore, getPoolSize, getShorterGreTriage } from '../triage';
import { ParagraphSchema } from '../schema';

describe('Shorter-GRE Target Score Triage Math', () => {
  it('computes exact Pareto pool size at 150 and 163 and rises monotonically', () => {
    expect(getPoolSize(150)).toBe(400);
    expect(getPoolSize(163)).toBe(1300);

    let prev = getPoolSize(150);
    for (let score = 151; score <= 163; score += 1) {
      const current = getPoolSize(score);
      expect(current).toBeGreaterThan(prev);
      prev = current;
    }
  });

  it('clamps out-of-range and fractional target scores into [150, 163]', () => {
    expect(clampTargetScore(140)).toBe(150);
    expect(clampTargetScore(170)).toBe(163);
    expect(clampTargetScore(156.4)).toBe(156);
    expect(clampTargetScore(156.6)).toBe(157);
  });

  it('produces honest Shorter-GRE 27-question triage readouts', () => {
    const t150 = getShorterGreTriage(150);
    const t156 = getShorterGreTriage(156);
    const t160 = getShorterGreTriage(160);
    const t163 = getShorterGreTriage(163);

    expect(t150.totalQuestions).toBe(27);
    expect(t150.questionsNeeded).toBe(14);
    expect(t150.skippableQuestions).toBe(13);

    expect(t156.questionsNeeded).toBe(17);
    expect(t160.questionsNeeded).toBeGreaterThanOrEqual(19);
    expect(t160.questionsNeeded).toBeLessThanOrEqual(20);
    expect(t163.questionsNeeded).toBeGreaterThanOrEqual(21);
    expect(t163.questionsNeeded).toBeLessThanOrEqual(22);

    expect(t156.poolSize).toBe(getPoolSize(156));
    expect(t156.trimmedLowRoiCount).toBeGreaterThanOrEqual(2000);
  });
});

describe('ParagraphSchema CandidateSlot Invariants', () => {
  const validSlot = {
    slotId: 's1-p0-0',
    wordId: 'obsequious',
    lemma: 'obsequious',
    roiRank: 42,
    clusterId: 'flattery-servility',
    wordClass: 'attitude_posture' as const,
    startOffset: 4,
    endOffset: 24,
    rawPhrase: 'overly eager to please',
    escalatedPhrase: 'obsequious',
    stressGuide: 'ob·SEE·kwee·us',
    primeGloss: 'fawningly servile',
    whisperNudge: 'Watch how Danglars bows lower than anyone else in the room.',
    promptText: 'What posture does "obsequious" capture here?',
    chips: [
      { id: 'a', text: 'fawningly eager to please', isCorrect: true },
      { id: 'b', text: 'genuinely respectful and warm', isCorrect: false },
      { id: 'c', text: 'coldly dismissive of rank', isCorrect: false },
    ] as const,
    correctChipId: 'a',
    contrastWord: 'deferential',
    blurbHit: 'Pure calculated flattery—bowing to power, not showing real warmth.',
    blurbMiss: 'Not genuine respect ("deferential")—it is theatrical, self-serving flattery.',
    warm2Pills: [
      { word: 'obsequious', isCorrect: true, mismatchNote: '' },
      { word: 'imperious', isCorrect: false, mismatchNote: 'Too commanding—Danglars is bowing, not barking orders.' },
      { word: 'candor', isCorrect: false, mismatchNote: 'That means blunt honesty, the opposite of his slick bow.' },
    ] as const,
  };

  it('accepts valid non-overlapping CandidateSlots matching rawPhrase', () => {
    const paragraph = {
      paragraphIdx: 0,
      baseText: 'His overly eager to please smile never reached his eyes.',
      slots: [
        {
          ...validSlot,
          startOffset: 4,
          endOffset: 26,
        },
      ],
    };

    expect(ParagraphSchema.safeParse(paragraph).success).toBe(true);
  });

  it('rejects overlapping CandidateSlot spans', () => {
    const paragraph = {
      paragraphIdx: 0,
      baseText: 'His overly eager to please smile never reached his eyes.',
      slots: [
        { ...validSlot, slotId: 'slot-1', startOffset: 4, endOffset: 26 },
        {
          ...validSlot,
          slotId: 'slot-2',
          startOffset: 17,
          endOffset: 32,
          rawPhrase: 'to please smile',
        },
      ],
    };

    expect(ParagraphSchema.safeParse(paragraph).success).toBe(false);
  });

  it('rejects CandidateSlot whose offset slice does not match rawPhrase', () => {
    const paragraph = {
      paragraphIdx: 0,
      baseText: 'His overly eager to please smile never reached his eyes.',
      slots: [
        {
          ...validSlot,
          startOffset: 0,
          endOffset: 10,
          rawPhrase: 'overly eager to please',
        },
      ],
    };

    expect(ParagraphSchema.safeParse(paragraph).success).toBe(false);
  });
});
