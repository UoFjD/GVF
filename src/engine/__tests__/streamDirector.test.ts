import { describe, expect, it } from 'vitest';
import { resolveSceneOverlay } from '../streamDirector';
import { createInitialWordState, recordIgnitionOutcome } from '../fsrsEngine';
import type { CandidateSlot, Paragraph, ScenePack, WordState } from '../../domain/schema';

function makeSlot(
  id: string,
  wordId: string,
  roiRank: number,
  startOffset: number,
  rawPhrase: string
): CandidateSlot {
  return {
    slotId: id,
    wordId,
    lemma: wordId,
    roiRank,
    clusterId: 'cluster-1',
    wordClass: 'attitude_posture',
    startOffset,
    endOffset: startOffset + rawPhrase.length,
    rawPhrase,
    escalatedPhrase: wordId,
    stressGuide: `${wordId.toUpperCase()}`,
    primeGloss: 'plain gloss',
    whisperNudge: 'Watch the subtext here.',
    promptText: `What does "${wordId}" capture here?`,
    chips: [
      { id: 'a', text: 'exact plain meaning', isCorrect: true },
      { id: 'b', text: 'opposite posture', isCorrect: false },
      { id: 'c', text: 'wrong domain trap', isCorrect: false },
    ],
    correctChipId: 'a',
    contrastWord: 'neighbor',
    blurbHit: 'Clean read.',
    blurbMiss: 'Mask off contrast.',
    warm2Pills: [
      { word: wordId, isCorrect: true, mismatchNote: '' },
      { word: 'decoyOne', isCorrect: false, mismatchNote: 'Too harsh.' },
      { word: 'decoyTwo', isCorrect: false, mismatchNote: 'Wrong tone.' },
    ],
  };
}

function makeRichScene(globalIndex = 2): ScenePack {
  // 10 paragraphs x ~95 words each = ~950 words, 40 candidate slots
  const paragraphs: Paragraph[] = [];
  for (let p = 0; p < 10; p += 1) {
    const filler = Array.from({ length: 20 }, (_, i) => `word${p}_${i}`).join(' ');
    const p1 = 'plainAlpha';
    const p2 = 'plainBeta';
    const p3 = 'plainGamma';
    const p4 = 'plainDelta';
    const baseText = `${filler} ${p1} ${filler} ${p2} ${filler} ${p3} ${filler} ${p4} end.`;

    const idx1 = baseText.indexOf(p1);
    const idx2 = baseText.indexOf(p2);
    const idx3 = baseText.indexOf(p3);
    const idx4 = baseText.indexOf(p4);

    paragraphs.push({
      paragraphIdx: p,
      baseText,
      slots: [
        makeSlot(`s-${p}-0`, `echoWord_${p}_a`, 120, idx1, p1),
        makeSlot(`s-${p}-1`, `echoWord_${p}_b`, 180, idx2, p2),
        makeSlot(`s-${p}-2`, `newWord_${p}`, 250, idx3, p3),
        makeSlot(`s-${p}-3`, `highRankWord_${p}`, 950, idx4, p4),
      ],
    });
  }

  return {
    sceneId: `act-01-s0${globalIndex + 1}`,
    actId: 'act-01',
    actNumber: 1,
    sceneNumber: globalIndex + 1,
    globalIndex,
    title: 'Harbor Reckoning',
    chapterSource: 'Chapter 1',
    wordCount: 950,
    recapBlurb: 'Edmond sails into Marseille.',
    wellnessCue: 'Drop your shoulders and sip water.',
    nextSceneTitle: 'Scene 4 · The Betrothal',
    paragraphs,
    charactersInScene: ['dantes', 'danglars'],
  };
}

describe('Client Stream Director', () => {
  it('filters out slots with roiRank > K(targetScore) cleanly to baseText', () => {
    const scene = makeRichScene(0);
    const resolved = resolveSceneOverlay({
      scene,
      targetScore: 150, // K(150) = 400
      battery1Pct: false,
      wordStates: new Map(),
      upcomingWordIds: new Set(['newWord_1', 'highRankWord_1']),
    });

    const highRankSlots = resolved.allSlots.filter((s) => s.slot.roiRank > 400);
    expect(highRankSlots.length).toBeGreaterThan(0);
    for (const s of highRankSlots) {
      expect(s.mode).toBe('base');
    }
  });

  it('enforces <=4 Ignitions spaced >=180 words apart, <=6 Primes, and <=20 Echoes', () => {
    const scene = makeRichScene(3);
    const wordStates = new Map<string, WordState>();
    const now = Date.now();

    // Mark 20 words as previously ignited (eligible for Echo)
    for (let p = 0; p < 10; p += 1) {
      for (const suffix of ['a', 'b']) {
        const wid = `echoWord_${p}_${suffix}`;
        const hit = recordIgnitionOutcome(createInitialWordState(wid, 'cluster-1', now), {
          outcome: 'hit',
          latencyMs: 1800,
          assisted: false,
          sceneId: 'act-01-s01',
          sceneIndex: 0,
          sentence: 'Earlier line.',
          now,
        }).state;
        wordStates.set(wid, hit);
      }
    }

    const upcoming = new Set(['newWord_2', 'newWord_4', 'newWord_6', 'newWord_8']);

    const resolved = resolveSceneOverlay({
      scene,
      targetScore: 158,
      battery1Pct: false,
      wordStates,
      upcomingWordIds: upcoming,
    });

    expect(resolved.ignitionSlots.length).toBeGreaterThanOrEqual(3);
    expect(resolved.ignitionSlots.length).toBeLessThanOrEqual(4);
    expect(resolved.primeSlots.length).toBeLessThanOrEqual(6);
    expect(resolved.echoSlots.length).toBeLessThanOrEqual(20);
    expect(resolved.echoSlots.length).toBeGreaterThanOrEqual(16);

    // Verify >= 180 words spacing between consecutive Ignitions
    for (let i = 1; i < resolved.ignitionSlots.length; i += 1) {
      const gap =
        resolved.ignitionSlots[i].wordOffsetInScene -
        resolved.ignitionSlots[i - 1].wordOffsetInScene;
      expect(gap).toBeGreaterThanOrEqual(180);
    }

    // Verify no duplicate wordId in Ignitions
    const ignWords = new Set(resolved.ignitionSlots.map((s) => s.slot.wordId));
    expect(ignWords.size).toBe(resolved.ignitionSlots.length);
  });

  it('collapses all Ignitions into zero-stop Primes when 1% Mode is enabled', () => {
    const scene = makeRichScene(0);
    const resolved = resolveSceneOverlay({
      scene,
      targetScore: 160,
      battery1Pct: true,
      wordStates: new Map(),
      upcomingWordIds: new Set(['newWord_0', 'newWord_3']),
    });

    expect(resolved.ignitionSlots).toHaveLength(0);
    expect(resolved.primeSlots.length).toBeGreaterThan(0);
  });

  it('upgrades a previously ignited word past cooldown to warm_2 Ignition mode', () => {
    const scene = makeRichScene(3);
    const now = Date.now();
    const wordStates = new Map<string, WordState>();

    // Set echoWord_0_a as warm_1 from scene 0 (gap = 3 >= 2) and needsRefresher=false
    const warm1 = recordIgnitionOutcome(
      createInitialWordState('echoWord_0_a', 'cluster-1', now - 86_400_000 * 3),
      {
        outcome: 'hit',
        latencyMs: 1800,
        assisted: false,
        sceneId: 'act-01-s01',
        sceneIndex: 0,
        sentence: 'First encounter.',
        now: now - 86_400_000 * 3,
      }
    ).state;
    // Make it due now
    warm1.card.due = now - 1000;
    wordStates.set('echoWord_0_a', warm1);

    const resolved = resolveSceneOverlay({
      scene,
      targetScore: 156,
      battery1Pct: false,
      wordStates,
      upcomingWordIds: new Set(),
      now,
    });

    const upgraded = resolved.ignitionSlots.find(
      (s) => s.slot.wordId === 'echoWord_0_a'
    );
    expect(upgraded).toBeDefined();
    expect(upgraded?.mode).toBe('ignition_warm2');
  });

  it('promotes a warm_1 word to within-Act delayed Cloze Recall (ignition_warm2) after >= 2 scenes even before FSRS due', () => {
    const scene = makeRichScene(2);
    const now = Date.now();
    const wordStates = new Map<string, WordState>();

    // Recognized cleanly in Scene 0 just 1 minute ago (not FSRS-due yet, recallHits = 0)
    const warm1 = recordIgnitionOutcome(
      createInitialWordState('echoWord_0_a', 'cluster-1', now - 60_000),
      {
        outcome: 'hit',
        mode: 'recognition',
        latencyMs: 1800,
        assisted: false,
        sceneId: 'act-01-s01',
        sceneIndex: 0,
        sentence: 'First encounter.',
        now: now - 60_000,
      }
    ).state;
    expect(warm1.card.due).toBeGreaterThan(now);
    wordStates.set('echoWord_0_a', warm1);

    const resolved = resolveSceneOverlay({
      scene,
      targetScore: 156,
      battery1Pct: false,
      wordStates,
      upcomingWordIds: new Set(),
      now,
    });

    const recalled = resolved.ignitionSlots.find(
      (s) => s.slot.wordId === 'echoWord_0_a'
    );
    expect(recalled).toBeDefined();
    expect(recalled?.mode).toBe('ignition_warm2');
  });
});
