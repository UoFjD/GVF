import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
} from 'ts-fsrs';
import type { FsrsCardSnapshot, WordState } from '../domain/schema';

export const FSRS_REQUEST_RETENTION = 0.88;
export const LATENCY_MIN_MS = 450;
export const LATENCY_MAX_MS = 9000;
export const KNOW_IT_STABILITY_DAYS = 30;

const scheduler = fsrs(
  generatorParameters({
    request_retention: FSRS_REQUEST_RETENTION,
  })
);

function cardToSnapshot(card: Card): FsrsCardSnapshot {
  return {
    due: card.due.getTime(),
    stability: Number(card.stability.toFixed(4)),
    difficulty: Number(card.difficulty.toFixed(4)),
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.getTime() : null,
  };
}

function snapshotToCard(snap: FsrsCardSnapshot): Card {
  return {
    due: new Date(snap.due),
    stability: snap.stability,
    difficulty: snap.difficulty,
    elapsed_days: snap.elapsed_days,
    scheduled_days: snap.scheduled_days,
    learning_steps: snap.learning_steps,
    reps: snap.reps,
    lapses: snap.lapses,
    state: snap.state as State,
    last_review: snap.last_review !== null ? new Date(snap.last_review) : undefined,
  };
}

export function createInitialWordState(
  wordId: string,
  clusterId: string,
  now = Date.now()
): WordState {
  const empty = createEmptyCard(new Date(now));
  return {
    wordId,
    clusterId,
    card: cardToSnapshot(empty),
    tier: 'unseen',
    unassistedHits: 0,
    recallHits: 0,
    echoCount: 0,
    echoPeeked: false,
    needsRefresher: false,
    lastIgnitedSceneIndex: null,
    firstSceneId: null,
    firstSceneSentence: null,
    coldProofed: false,
  };
}

/**
 * Words currently in initial acquisition (counted against the 100-word WIP cap).
 * A word exits this count on its first clean objective Cloze recall (tier -> 'warm_2')
 * or when explicitly retired ('cold_proofed'), while continuing normal FSRS spaced review.
 */
export function isInAcquisitionWip(state: WordState): boolean {
  return state.tier === 'primed' || state.tier === 'warm_1';
}

export function countAcquisitionWip(wordStates: Map<string, WordState>): number {
  let count = 0;
  wordStates.forEach((state) => {
    if (isInAcquisitionWip(state)) count += 1;
  });
  return count;
}

export interface IgnitionInput {
  outcome: 'hit' | 'miss' | 'peel';
  mode?: 'recognition' | 'recall';
  latencyMs: number;
  assisted: boolean;
  sceneId: string;
  sceneIndex: number;
  sentence: string;
  now?: number;
}

export interface IgnitionResult {
  effectiveRating: 'good' | 'hard' | 'again';
  state: WordState;
}

export function recordIgnitionOutcome(
  prev: WordState,
  input: IgnitionInput
): IgnitionResult {
  const now = input.now ?? Date.now();
  const prevCard = snapshotToCard(prev.card);

  let effectiveRating: 'good' | 'hard' | 'again';
  let fsrsRating: Rating.Good | Rating.Hard | Rating.Again;

  if (input.outcome !== 'hit') {
    effectiveRating = 'again';
    fsrsRating = Rating.Again;
  } else {
    const abnormalLatency =
      input.latencyMs < LATENCY_MIN_MS || input.latencyMs > LATENCY_MAX_MS;
    if (input.assisted || abnormalLatency) {
      effectiveRating = 'hard';
      fsrsRating = Rating.Hard;
    } else {
      effectiveRating = 'good';
      fsrsRating = Rating.Good;
    }
  }

  // Pure ts-fsrs retention prediction — zero artificial stability boosts.
  const next = scheduler.next(prevCard, new Date(now), fsrsRating);
  const nextSnap = cardToSnapshot(next.card);

  const isCleanUnassistedHit = input.outcome === 'hit' && !input.assisted;
  const unassistedHits = isCleanUnassistedHit
    ? prev.unassistedHits + 1
    : prev.unassistedHits;
  const isObjectiveRecallHit = isCleanUnassistedHit && input.mode === 'recall';
  const recallHits = prev.recallHits + (isObjectiveRecallHit ? 1 : 0);

  // Learning stage (`tier`) is tracked independently from FSRS stability.
  let tier = prev.tier;
  if (!prev.coldProofed) {
    if (recallHits >= 1) {
      tier = 'warm_2';
    } else {
      tier = 'warm_1';
    }
  }

  return {
    effectiveRating,
    state: {
      ...prev,
      card: nextSnap,
      tier,
      unassistedHits,
      recallHits,
      echoPeeked: false,
      needsRefresher: effectiveRating === 'again',
      lastIgnitedSceneIndex: input.sceneIndex,
      firstSceneId: prev.firstSceneId ?? input.sceneId,
      firstSceneSentence: prev.firstSceneSentence ?? input.sentence,
    },
  };
}

export interface InlineRecallInput {
  outcome: 'got_it' | 'missed_it' | 'already_known';
  sceneId: string;
  sceneIndex: number;
  sentence: string;
  now?: number;
}

/**
 * Records a non-blocking inline semantic recall check (tap word -> reveal plain gloss -> self-rate).
 * - 'already_known' immediately retires the word without consuming modal Ignition capacity.
 * - 'got_it' runs pure ts-fsrs Good and moves 'unseen'/'primed' -> 'warm_1',
 *   but NEVER increments `recallHits` and NEVER unlocks Cold Proof alone.
 * - 'missed_it' runs pure ts-fsrs Again and flags `needsRefresher` for follow-up.
 */
export function recordInlineRecallOutcome(
  prev: WordState,
  input: InlineRecallInput
): WordState {
  const now = input.now ?? Date.now();
  if (input.outcome === 'already_known') {
    return applyKnowItRetire(
      {
        ...prev,
        firstSceneId: prev.firstSceneId ?? input.sceneId,
        firstSceneSentence: prev.firstSceneSentence ?? input.sentence,
      },
      now
    );
  }

  const prevCard = snapshotToCard(prev.card);
  const fsrsRating = input.outcome === 'got_it' ? Rating.Good : Rating.Again;
  const next = scheduler.next(prevCard, new Date(now), fsrsRating);
  const nextSnap = cardToSnapshot(next.card);

  const gotIt = input.outcome === 'got_it';
  let tier = prev.tier;
  if (!prev.coldProofed && (tier === 'unseen' || tier === 'primed')) {
    tier = 'warm_1';
  }

  return {
    ...prev,
    card: nextSnap,
    tier,
    unassistedHits: gotIt ? prev.unassistedHits + 1 : prev.unassistedHits,
    recallHits: prev.recallHits,
    echoPeeked: false,
    needsRefresher: !gotIt,
    lastIgnitedSceneIndex: input.sceneIndex,
    firstSceneId: prev.firstSceneId ?? input.sceneId,
    firstSceneSentence: prev.firstSceneSentence ?? input.sentence,
  };
}

export function applyLuckyGuessUndo(
  afterHit: WordState,
  beforeHit: WordState,
  sceneIndex: number,
  now = Date.now()
): WordState {
  const baseCard = snapshotToCard(beforeHit.card);
  const next = scheduler.next(baseCard, new Date(now), Rating.Again);
  return {
    ...beforeHit,
    card: cardToSnapshot(next.card),
    tier: beforeHit.coldProofed ? 'cold_proofed' : 'warm_1',
    unassistedHits: Math.max(0, beforeHit.unassistedHits),
    recallHits: Math.max(0, beforeHit.recallHits),
    needsRefresher: true,
    lastIgnitedSceneIndex: sceneIndex,
    firstSceneId: beforeHit.firstSceneId ?? afterHit.firstSceneId,
    firstSceneSentence: beforeHit.firstSceneSentence ?? afterHit.firstSceneSentence,
  };
}

export function applyKnowItRetire(prev: WordState, now = Date.now()): WordState {
  const card = snapshotToCard(prev.card);
  const next = scheduler.next(card, new Date(now), Rating.Easy);
  const retiredSnap = cardToSnapshot(next.card);
  const stability = Math.max(retiredSnap.stability, KNOW_IT_STABILITY_DAYS);
  const due = Math.max(retiredSnap.due, now + KNOW_IT_STABILITY_DAYS * 86_400_000);

  return {
    ...prev,
    card: {
      ...retiredSnap,
      stability,
      scheduled_days: Math.max(retiredSnap.scheduled_days, KNOW_IT_STABILITY_DAYS),
      due,
      state: State.Review,
    },
    tier: 'cold_proofed',
    coldProofed: true,
    needsRefresher: false,
    echoPeeked: false,
  };
}

/**
 * Records a passive Echo exposure during reading.
 * Never mutates FSRS stability or due date — passive glances do not fabricate memory retention.
 */
export function recordEchoGlidePass(prev: WordState): WordState {
  return {
    ...prev,
    echoCount: prev.echoCount + 1,
  };
}

export function recordColdProofMiss(prev: WordState): WordState {
  return {
    ...prev,
    needsRefresher: true,
  };
}

export function recordEchoPeek(prev: WordState): WordState {
  return {
    ...prev,
    echoPeeked: true,
    needsRefresher: true,
  };
}

/**
 * Cold Proof (cross-domain academic transfer) unlocks strictly after at least one
 * clean objective Cloze recall hit (`tier === 'warm_2' && recallHits >= 1`).
 * Self-rated inline recall alone can NEVER unlock Cold Proof.
 */
export function isColdProofEligible(state: WordState): boolean {
  if (state.coldProofed) return false;
  return state.tier === 'warm_2' && state.recallHits >= 1 && !state.needsRefresher;
}

export function recordColdProofPass(prev: WordState, now = Date.now()): WordState {
  const card = snapshotToCard(prev.card);
  const next = scheduler.next(card, new Date(now), Rating.Good);
  return {
    ...prev,
    card: cardToSnapshot(next.card),
    tier: 'cold_proofed',
    coldProofed: true,
    needsRefresher: false,
    echoPeeked: false,
  };
}
