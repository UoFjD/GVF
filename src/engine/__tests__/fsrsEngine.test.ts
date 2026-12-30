import { describe, expect, it } from 'vitest';
import {
  applyKnowItRetire,
  applyLuckyGuessUndo,
  countAcquisitionWip,
  createInitialWordState,
  isColdProofEligible,
  isInAcquisitionWip,
  recordColdProofPass,
  recordEchoGlidePass,
  recordEchoPeek,
  recordIgnitionOutcome,
  recordInlineRecallOutcome,
} from '../fsrsEngine';

const NOW = new Date('2026-12-30T10:00:00Z').getTime();

describe('FSRS Anti-False-Pass Engine', () => {
  it('promotes an unassisted normal-latency Ignition hit as Good and records first scene context', () => {
    const initial = createInitialWordState('obsequious', 'flattery-servility', NOW);
    const result = recordIgnitionOutcome(initial, {
      outcome: 'hit',
      latencyMs: 2200,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'Danglars offered an obsequious bow.',
      now: NOW,
    });

    expect(result.effectiveRating).toBe('good');
    expect(result.state.tier).toBe('warm_1');
    expect(result.state.unassistedHits).toBe(1);
    expect(result.state.firstSceneId).toBe('act-01-s01');
    expect(result.state.firstSceneSentence).toBe('Danglars offered an obsequious bow.');
    expect(result.state.lastIgnitedSceneIndex).toBe(0);
    expect(result.state.card.stability).toBeGreaterThan(0);
  });

  it('discounts thumb-mash (<450ms), wild hesitation (>9000ms), and whisper-assisted hits to Hard', () => {
    const base = createInitialWordState('perfidious', 'deceit-betrayal', NOW);

    const normal = recordIgnitionOutcome(base, {
      outcome: 'hit',
      latencyMs: 2000,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'A perfidious plan took shape.',
      now: NOW,
    });
    const fast = recordIgnitionOutcome(base, {
      outcome: 'hit',
      latencyMs: 320,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'A perfidious plan took shape.',
      now: NOW,
    });
    const slow = recordIgnitionOutcome(base, {
      outcome: 'hit',
      latencyMs: 11500,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'A perfidious plan took shape.',
      now: NOW,
    });
    const assisted = recordIgnitionOutcome(base, {
      outcome: 'hit',
      latencyMs: 2000,
      assisted: true,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'A perfidious plan took shape.',
      now: NOW,
    });

    expect(fast.effectiveRating).toBe('hard');
    expect(slow.effectiveRating).toBe('hard');
    expect(assisted.effectiveRating).toBe('hard');
    expect(assisted.state.unassistedHits).toBe(0);
    expect(fast.state.card.stability).toBeLessThan(normal.state.card.stability);
    expect(slow.state.card.stability).toBeLessThan(normal.state.card.stability);
  });

  it('logs Just peel, Miss, and Lucky guess undo as Again with refresher flag', () => {
    const base = createInitialWordState('belie', 'contradiction-masking', NOW);

    const peeled = recordIgnitionOutcome(base, {
      outcome: 'peel',
      latencyMs: 1500,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'His calm voice belied his panic.',
      now: NOW,
    });
    expect(peeled.effectiveRating).toBe('again');
    expect(peeled.state.needsRefresher).toBe(true);
    expect(peeled.state.unassistedHits).toBe(0);
    expect(peeled.state.lastIgnitedSceneIndex).toBe(0);

    const hit = recordIgnitionOutcome(base, {
      outcome: 'hit',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'His calm voice belied his panic.',
      now: NOW,
    });
    const undone = applyLuckyGuessUndo(hit.state, base, 0, NOW + 1000);
    expect(undone.unassistedHits).toBe(0);
    expect(undone.needsRefresher).toBe(true);
    expect(undone.card.stability).toBeLessThan(hit.state.card.stability);
  });

  it('never fabricates FSRS stability on passive Echo glides and blocks silent Cold-Proof graduation', () => {
    let state = createInitialWordState('ingenuous', 'candor-innocence', NOW);
    const firstHit = recordIgnitionOutcome(state, {
      outcome: 'hit',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'Edmond gave an ingenuous smile.',
      now: NOW,
    });
    state = firstHit.state;
    const originalStability = state.card.stability;

    for (let i = 0; i < 40; i += 1) {
      state = recordEchoGlidePass(state);
    }

    expect(state.echoCount).toBe(40);
    expect(state.card.stability).toBe(originalStability);
    expect(isColdProofEligible(state)).toBe(false);
  });

  it('never pushes card.due forward on silent Echo glides and skips refresher words', () => {
    const initial = createInitialWordState('belie', 'contradiction-masking', NOW);
    const hit = recordIgnitionOutcome(initial, {
      outcome: 'hit',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'His calm voice belied his panic.',
      now: NOW,
    }).state;
    const originalDue = hit.card.due;

    const afterEcho = recordEchoGlidePass(hit);
    expect(afterEcho.card.due).toBe(originalDue);
    expect(afterEcho.card.stability).toBe(hit.card.stability);

    const peeled = recordIgnitionOutcome(initial, {
      outcome: 'peel',
      latencyMs: 1200,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'His calm voice belied his panic.',
      now: NOW,
    }).state;
    const afterFailedEcho = recordEchoGlidePass(peeled);
    expect(afterFailedEcho.card.stability).toBe(peeled.card.stability);
  });

  it('flags Echo peeks for refresher without shaming or deleting history', () => {
    const base = createInitialWordState('taciturn', 'speech-reticence', NOW);
    const peeked = recordEchoPeek(base);
    expect(peeked.echoPeeked).toBe(true);
    expect(peeked.needsRefresher).toBe(true);
  });

  it('requires stability >= 5d, >= 2 unassisted hits, and >= 1 recall hit for Cold-Proof eligibility, and supports Know it fast-retire', () => {
    let state = createInitialWordState('implacable', 'stubborn-unyielding', NOW);
    const hit1 = recordIgnitionOutcome(state, {
      outcome: 'hit',
      mode: 'recognition',
      latencyMs: 2000,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'Fernand harbored an implacable jealousy.',
      now: NOW,
    });
    state = hit1.state;
    expect(isColdProofEligible(state)).toBe(false);

    const fourDaysLater = NOW + 4 * 86_400_000;
    const hit2RecognitionOnly = recordIgnitionOutcome(state, {
      outcome: 'hit',
      mode: 'recognition',
      latencyMs: 1900,
      assisted: false,
      sceneId: 'act-01-s04',
      sceneIndex: 3,
      sentence: 'His implacable resentment lingered.',
      now: fourDaysLater,
    });
    // Pure passive recognition alone must NOT unlock Cold Proof
    expect(isColdProofEligible(hit2RecognitionOnly.state)).toBe(false);

    const hit2 = recordIgnitionOutcome(state, {
      outcome: 'hit',
      mode: 'recall',
      latencyMs: 1900,
      assisted: false,
      sceneId: 'act-01-s04',
      sceneIndex: 3,
      sentence: 'His implacable resentment lingered.',
      now: fourDaysLater,
    });
    state = hit2.state;
    expect(state.unassistedHits).toBe(2);
    expect(state.recallHits).toBe(1);
    expect(state.tier).toBe('warm_2');
    expect(state.card.stability).toBeGreaterThanOrEqual(5);
    expect(isColdProofEligible(state)).toBe(true);

    const proofed = recordColdProofPass(state, fourDaysLater + 10_000);
    expect(proofed.coldProofed).toBe(true);
    expect(proofed.tier).toBe('cold_proofed');
    expect(isColdProofEligible(proofed)).toBe(false);

    const retired = applyKnowItRetire(
      createInitialWordState('candor', 'candor-innocence', NOW),
      NOW
    );
    expect(retired.coldProofed).toBe(true);
    expect(retired.tier).toBe('cold_proofed');
    expect(retired.card.stability).toBeGreaterThanOrEqual(30);
  });

  it('tracks recallHits and unlocks Cold Proof when a clean Cloze Recall follows passive recognition', () => {
    const initial = createInitialWordState('belie', 'contradiction-masking', NOW);
    const afterRecog = recordIgnitionOutcome(initial, {
      outcome: 'hit',
      mode: 'recognition',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'His calm voice belied his panic.',
      now: NOW,
    }).state;
    expect(afterRecog.recallHits).toBe(0);
    expect(isColdProofEligible(afterRecog)).toBe(false);

    // Within-Act Cloze Recall hit 20 minutes later in Scene 3
    const afterRecall = recordIgnitionOutcome(afterRecog, {
      outcome: 'hit',
      mode: 'recall',
      latencyMs: 2100,
      assisted: false,
      sceneId: 'act-01-s03',
      sceneIndex: 2,
      sentence: 'His neat slant belied the trap.',
      now: NOW + 1_200_000,
    }).state;

    expect(afterRecall.recallHits).toBe(1);
    expect(afterRecall.tier).toBe('warm_2');
    expect(isInAcquisitionWip(afterRecog)).toBe(true);
    expect(isInAcquisitionWip(afterRecall)).toBe(false);
    // Pure FSRS stability is NOT artificially forced above 5.5d on same-day recall
    expect(afterRecall.card.stability).toBeLessThan(5.5);
    expect(isColdProofEligible(afterRecall)).toBe(true);
  });

  it('handles inline semantic recall self-rating without ever unlocking Cold Proof alone or exiting WIP', () => {
    const primed = {
      ...createInitialWordState('duplicity', 'deceit-betrayal', NOW),
      tier: 'primed' as const,
    };

    const gotIt = recordInlineRecallOutcome(primed, {
      outcome: 'got_it',
      sceneId: 'act-01-s02',
      sceneIndex: 1,
      sentence: 'His duplicity was hidden beneath a polite smile.',
      now: NOW,
    });
    expect(gotIt.tier).toBe('warm_1');
    expect(gotIt.unassistedHits).toBe(1);
    expect(gotIt.recallHits).toBe(0);
    expect(isInAcquisitionWip(gotIt)).toBe(true);
    expect(isColdProofEligible(gotIt)).toBe(false);

    // Even repeated self-rated Got it checks can NEVER unlock Cold Proof alone
    const gotItAgain = recordInlineRecallOutcome(gotIt, {
      outcome: 'got_it',
      sceneId: 'act-01-s04',
      sceneIndex: 3,
      sentence: 'Another beat of duplicity.',
      now: NOW + 3 * 86_400_000,
    });
    expect(gotItAgain.recallHits).toBe(0);
    expect(isColdProofEligible(gotItAgain)).toBe(false);

    // Missed it flags refresher
    const missed = recordInlineRecallOutcome(gotIt, {
      outcome: 'missed_it',
      sceneId: 'act-01-s03',
      sceneIndex: 2,
      sentence: 'Another beat of duplicity.',
      now: NOW + 3600_000,
    });
    expect(missed.needsRefresher).toBe(true);

    // Already known retires cleanly and exits WIP
    const known = recordInlineRecallOutcome(primed, {
      outcome: 'already_known',
      sceneId: 'act-01-s02',
      sceneIndex: 1,
      sentence: 'His duplicity was hidden.',
      now: NOW,
    });
    expect(known.tier).toBe('cold_proofed');
    expect(known.coldProofed).toBe(true);
    expect(isInAcquisitionWip(known)).toBe(false);

    const map = new Map([
      ['a', primed],
      ['b', gotIt],
      ['c', known],
    ]);
    expect(countAcquisitionWip(map)).toBe(2);
  });
});
