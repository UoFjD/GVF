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
export const ECHO_MAX_STABILITY_DAYS = 4.5;
export const COLD_PROOF_MIN_STABILITY_DAYS = 5;
export const COLD_PROOF_MIN_UNASSISTED_HITS = 2;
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

  const next = scheduler.next(prevCard, new Date(now), fsrsRating);
  const nextSnap = cardToSnapshot(next.card);

  const isCleanUnassistedHit = input.outcome === 'hit' && !input.assisted;
  const unassistedHits = isCleanUnassistedHit
    ? prev.unassistedHits + 1
    : prev.unassistedHits;
  const isRecallHit = isCleanUnassistedHit && input.mode === 'recall';
  const recallHits = (prev.recallHits ?? 0) + (isRecallHit ? 1 : 0);

  // Clearing an active Cloze Recall check after prior recognition proves stronger
  // retrieval (Laufer & Goldstein Level 2/3) and unlocks Cold Proof readiness cleanly.
  const boostedStability =
    isRecallHit && unassistedHits >= COLD_PROOF_MIN_UNASSISTED_HITS
      ? Math.max(nextSnap.stability, COLD_PROOF_MIN_STABILITY_DAYS + 0.5)
      : nextSnap.stability;

  let tier = prev.tier;
  if (!prev.coldProofed) {
    if (unassistedHits >= 2 || recallHits >= 1) {
      tier = 'warm_2';
    } else {
      tier = 'warm_1';
    }
  }

  return {
    effectiveRating,
    state: {
      ...prev,
      card: {
        ...nextSnap,
        stability: Number(boostedStability.toFixed(4)),
      },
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
    recallHits: Math.max(0, beforeHit.recallHits ?? 0),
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

export function recordEchoGlidePass(prev: WordState, now = Date.now()): WordState {
  const echoCount = prev.echoCount + 1;
  if (prev.coldProofed || prev.needsRefresher) {
    return { ...prev, echoCount };
  }

  // Gentle micro-fluency bump strictly capped at ECHO_MAX_STABILITY_DAYS (4.5d).
  // Crucially, NEVER push `card.due` forward past FSRS's scheduled due timestamp,
  // so silent Echo glides can never starve scheduled warm_2 / Cold-Proof checks.
  const currentStability = prev.card.stability;
  const bumpedStability =
    currentStability >= ECHO_MAX_STABILITY_DAYS
      ? currentStability
      : Math.min(ECHO_MAX_STABILITY_DAYS, Number((currentStability + 0.35).toFixed(4)));

  return {
    ...prev,
    echoCount,
    card: {
      ...prev.card,
      stability: bumpedStability,
      last_review: now,
    },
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

export function isColdProofEligible(state: WordState): boolean {
  if (state.coldProofed) return false;
  return (
    state.card.stability >= COLD_PROOF_MIN_STABILITY_DAYS &&
    state.unassistedHits >= COLD_PROOF_MIN_UNASSISTED_HITS
  );
}

export function recordColdProofPass(prev: WordState, now = Date.now()): WordState {
  const card = snapshotToCard(prev.card);
  const next = scheduler.next(card, new Date(now), Rating.Good);
  const snap = cardToSnapshot(next.card);
  return {
    ...prev,
    card: {
      ...snap,
      stability: Math.max(snap.stability, 14),
    },
    tier: 'cold_proofed',
    coldProofed: true,
    needsRefresher: false,
    echoPeeked: false,
  };
}
