import type { CandidateSlot, Paragraph, ScenePack, WordState } from '../domain/schema';
import { getPoolSize } from '../domain/triage';
import { countAcquisitionWip } from './fsrsEngine';

export type SlotRenderMode =
  | 'base'
  | 'prime'
  | 'inline_recall'
  | 'ignition_warm1'
  | 'ignition_warm2'
  | 'echo';

export interface ResolvedSlot {
  paragraphIdx: number;
  wordOffsetInScene: number;
  slot: CandidateSlot;
  mode: SlotRenderMode;
}

export interface ResolvedParagraph {
  paragraph: Paragraph;
  slots: ResolvedSlot[];
}

export interface ResolvedScene {
  scene: ScenePack;
  poolCutoff: number;
  acquisitionWipCount: number;
  paragraphs: ResolvedParagraph[];
  allSlots: ResolvedSlot[];
  ignitionSlots: ResolvedSlot[];
  inlineRecallSlots: ResolvedSlot[];
  primeSlots: ResolvedSlot[];
  echoSlots: ResolvedSlot[];
}

export interface ResolveSceneInput {
  scene: ScenePack;
  targetScore: number;
  battery1Pct: boolean;
  wordStates: Map<string, WordState>;
  upcomingWordIds: Set<string>;
  now?: number;
}

export const MAX_IGNITIONS_PER_SCENE = 4;
export const MIN_IGNITION_WORD_GAP = 145;
export const MAX_INLINE_RECALLS_PER_SCENE = 8;
export const MIN_INLINE_RECALL_WORD_GAP = 35;
export const MAX_PRIMES_PER_SCENE = 6;
export const MAX_ECHOES_PER_SCENE = 20;
export const ACQUISITION_WIP_CAP = 100;
const MIN_SCENE_COOLDOWN_DELTA = 2; // At least 1 full scene between modal re-ignitions
const MAX_FRESH_WARM1_MODALS = 2; // Keep modal slots focused on Cloze & stubborn misses

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function isPastCooldown(state: WordState | undefined, sceneIndex: number): boolean {
  if (!state || state.lastIgnitedSceneIndex === null) return true;
  return sceneIndex - state.lastIgnitedSceneIndex >= MIN_SCENE_COOLDOWN_DELTA;
}

function ignitionPriority(
  slot: CandidateSlot,
  state: WordState | undefined,
  sceneIndex: number,
  now: number,
  wipAtCap: boolean
): {
  eligible: boolean;
  score: number;
  mode: 'ignition_warm1' | 'ignition_warm2';
  isFreshWarm1?: boolean;
} {
  if (state?.coldProofed) {
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }
  if (!isPastCooldown(state, sceneIndex)) {
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }

  if (state && (state.tier === 'warm_1' || state.tier === 'warm_2')) {
    const isDue = state.card.due <= now;
    const hasWarm2Pills = Array.isArray(slot.warm2Pills) && slot.warm2Pills.length === 3;

    // 1. Stubborn misses (repeated lapses / needsRefresher) get top modal priority
    if (state.needsRefresher && state.card.lapses >= 2) {
      return {
        eligible: true,
        score: 11_000 - slot.roiRank,
        mode: state.unassistedHits >= 1 && hasWarm2Pills ? 'ignition_warm2' : 'ignition_warm1',
      };
    }

    // 2. Due warm_2 spaced review -> objective Cloze recall
    if (state.tier === 'warm_2' && (isDue || state.needsRefresher) && hasWarm2Pills) {
      return {
        eligible: true,
        score: 10_000 - slot.roiRank,
        mode: 'ignition_warm2',
      };
    }

    // 3. Active warm_1 word ready for objective Cloze graduation (exits 100 WIP cap on pass)
    if (
      state.tier === 'warm_1' &&
      state.unassistedHits >= 1 &&
      state.recallHits === 0 &&
      hasWarm2Pills
    ) {
      return {
        eligible: true,
        score: (isDue ? 9_500 : 8_500) - slot.roiRank,
        mode: 'ignition_warm2',
      };
    }

    // 4. Single-lapse refresher word that hasn't had a clean hit yet
    if (state.needsRefresher) {
      return {
        eligible: true,
        score: 8_000 - slot.roiRank,
        mode: 'ignition_warm1',
      };
    }

    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }

  // When WIP is at cap (100), block new unseen words from taking modal slots
  if (wipAtCap) {
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }

  // Early-scene onboarding fallback: allow up to 2 light warm_1 modals when no Cloze/refresher fills the scene
  if (!state || state.tier === 'unseen') {
    return {
      eligible: true,
      score: 2_500 - slot.roiRank,
      mode: 'ignition_warm1',
      isFreshWarm1: true,
    };
  }

  return { eligible: false, score: -1, mode: 'ignition_warm1' };
}

function inlineRecallPriority(
  slot: CandidateSlot,
  state: WordState | undefined,
  sceneIndex: number,
  now: number
): { eligible: boolean; score: number } {
  if (!state || state.coldProofed || state.tier === 'unseen') {
    return { eligible: false, score: -1 };
  }

  const isDue = state.card.due <= now;

  // 1. Due or refresher review words that didn't get a modal slot
  if ((state.tier === 'warm_1' || state.tier === 'warm_2') && (isDue || state.needsRefresher)) {
    return { eligible: true, score: 9_500 - slot.roiRank };
  }

  // 2. Previously primed words (shown interlinear gloss earlier -> direct inline semantic recall)
  if (state.tier === 'primed') {
    return { eligible: true, score: 8_000 - slot.roiRank };
  }

  // 3. Active warm_1 short-term reinforcement before Cloze graduation
  if (state.tier === 'warm_1' && state.recallHits === 0 && isPastCooldown(state, sceneIndex)) {
    return { eligible: true, score: 6_500 - slot.roiRank };
  }

  return { eligible: false, score: -1 };
}

export function resolveSceneOverlay(input: ResolveSceneInput): ResolvedScene {
  const { scene, targetScore, battery1Pct, wordStates, upcomingWordIds } = input;
  const now = input.now ?? Date.now();
  const poolCutoff = getPoolSize(targetScore);
  const initialWipCount = countAcquisitionWip(wordStates);
  let projectedWipCount = initialWipCount;
  const wipAtCap = initialWipCount >= ACQUISITION_WIP_CAP;

  // 1. Index all slots with cumulative word offset in the scene
  const indexed: ResolvedSlot[] = [];
  let cumulativeWords = 0;

  for (const para of scene.paragraphs) {
    const sortedSlots = [...para.slots].sort((a, b) => a.startOffset - b.startOffset);
    for (const slot of sortedSlots) {
      const prefixWords = countWords(para.baseText.slice(0, slot.startOffset));
      indexed.push({
        paragraphIdx: para.paragraphIdx,
        wordOffsetInScene: cumulativeWords + prefixWords,
        slot,
        mode: 'base',
      });
    }
    cumulativeWords += countWords(para.baseText);
  }

  const withinPool = indexed.filter((item) => item.slot.roiRank <= poolCutoff);

  // 2. Select Modal Ignition slots (<=4 per scene, >=145 words apart, Cloze & stubborn misses first)
  const ignitionCandidates = withinPool
    .map((item) => {
      const state = wordStates.get(item.slot.wordId);
      const prio = ignitionPriority(item.slot, state, scene.globalIndex, now, wipAtCap);
      return { item, prio };
    })
    .filter((entry) => entry.prio.eligible)
    .sort((a, b) => {
      if (b.prio.score !== a.prio.score) return b.prio.score - a.prio.score;
      return a.item.wordOffsetInScene - b.item.wordOffsetInScene;
    });

  const chosenIgnitions: ResolvedSlot[] = [];
  const ignitedWordIds = new Set<string>();
  let freshWarm1Used = 0;

  for (const candidate of ignitionCandidates) {
    if (chosenIgnitions.length >= MAX_IGNITIONS_PER_SCENE) break;
    if (ignitedWordIds.has(candidate.item.slot.wordId)) continue;
    if (candidate.prio.isFreshWarm1) {
      if (freshWarm1Used >= MAX_FRESH_WARM1_MODALS || projectedWipCount >= ACQUISITION_WIP_CAP) {
        continue;
      }
    }

    const tooClose = chosenIgnitions.some(
      (existing) =>
        Math.abs(existing.wordOffsetInScene - candidate.item.wordOffsetInScene) <
        MIN_IGNITION_WORD_GAP
    );
    if (tooClose) continue;

    candidate.item.mode = battery1Pct ? 'prime' : candidate.prio.mode;
    chosenIgnitions.push(candidate.item);
    ignitedWordIds.add(candidate.item.slot.wordId);
    if (candidate.prio.isFreshWarm1) {
      freshWarm1Used += 1;
      projectedWipCount += 1;
    }
  }

  // 3. Select Non-Blocking Inline Semantic Recall slots (6-8 per scene, collapsed in 1% Mode)
  const chosenInlineRecalls: ResolvedSlot[] = [];
  const inlineRecallWordIds = new Set<string>();

  if (!battery1Pct) {
    const inlineCandidates = withinPool
      .filter((item) => item.mode === 'base' && !ignitedWordIds.has(item.slot.wordId))
      .map((item) => {
        const st = wordStates.get(item.slot.wordId);
        const prio = inlineRecallPriority(item.slot, st, scene.globalIndex, now);
        return { item, prio };
      })
      .filter((entry) => entry.prio.eligible)
      .sort((a, b) => {
        if (b.prio.score !== a.prio.score) return b.prio.score - a.prio.score;
        return a.item.wordOffsetInScene - b.item.wordOffsetInScene;
      });

    for (const candidate of inlineCandidates) {
      if (chosenInlineRecalls.length >= MAX_INLINE_RECALLS_PER_SCENE) break;
      if (inlineRecallWordIds.has(candidate.item.slot.wordId)) continue;

      const tooClose = chosenInlineRecalls.some(
        (existing) =>
          Math.abs(existing.wordOffsetInScene - candidate.item.wordOffsetInScene) <
          MIN_INLINE_RECALL_WORD_GAP
      );
      if (tooClose) continue;

      candidate.item.mode = 'inline_recall';
      chosenInlineRecalls.push(candidate.item);
      inlineRecallWordIds.add(candidate.item.slot.wordId);
    }
  }

  // 4. Select Prime slots (<=6 new interlinear glosses, strictly gated by 100 WIP cap)
  const primedWordIds = new Set<string>();
  let primeCount = 0;

  if (battery1Pct) {
    for (const collapsed of chosenIgnitions) {
      primedWordIds.add(collapsed.slot.wordId);
      primeCount += 1;
    }
  }

  const maxPrimes = battery1Pct
    ? MAX_PRIMES_PER_SCENE + chosenIgnitions.length
    : MAX_PRIMES_PER_SCENE;

  const primeCandidates = withinPool
    .filter((item) => {
      if (item.mode !== 'base') return false;
      if (ignitedWordIds.has(item.slot.wordId) || inlineRecallWordIds.has(item.slot.wordId)) {
        return false;
      }
      const st = wordStates.get(item.slot.wordId);
      if (!st || st.tier === 'unseen') {
        return projectedWipCount < ACQUISITION_WIP_CAP;
      }
      // In 1% Mode (where inline_recall is off), already-primed words can still render as Prime
      return battery1Pct && st.tier === 'primed';
    })
    .sort((a, b) => {
      const aUp = upcomingWordIds.has(a.slot.wordId) ? 1 : 0;
      const bUp = upcomingWordIds.has(b.slot.wordId) ? 1 : 0;
      if (bUp !== aUp) return bUp - aUp;
      return a.slot.roiRank - b.slot.roiRank;
    });

  for (const candidate of primeCandidates) {
    if (primeCount >= maxPrimes) break;
    if (primedWordIds.has(candidate.slot.wordId)) continue;
    const st = wordStates.get(candidate.slot.wordId);
    const isUnseen = !st || st.tier === 'unseen';
    if (isUnseen && projectedWipCount >= ACQUISITION_WIP_CAP) continue;

    candidate.mode = 'prime';
    primedWordIds.add(candidate.slot.wordId);
    primeCount += 1;
    if (isUnseen) projectedWipCount += 1;
  }

  // 5. Select Echo slots (<=20 passive recurrences for previously learned words)
  let echoCount = 0;
  for (const item of withinPool) {
    if (echoCount >= MAX_ECHOES_PER_SCENE) break;
    if (item.mode !== 'base') continue;
    if (ignitedWordIds.has(item.slot.wordId) || inlineRecallWordIds.has(item.slot.wordId)) {
      continue;
    }

    const st = wordStates.get(item.slot.wordId);
    if (!st) continue;
    if (st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed') {
      item.mode = 'echo';
      echoCount += 1;
    }
  }

  // 6. Group back by paragraph in exact reading order
  const byParagraph = new Map<number, ResolvedSlot[]>();
  for (const item of indexed) {
    const list = byParagraph.get(item.paragraphIdx) ?? [];
    list.push(item);
    byParagraph.set(item.paragraphIdx, list);
  }

  const paragraphs: ResolvedParagraph[] = scene.paragraphs.map((paragraph) => ({
    paragraph,
    slots: (byParagraph.get(paragraph.paragraphIdx) ?? []).sort(
      (a, b) => a.slot.startOffset - b.slot.startOffset
    ),
  }));

  const ignitionSlots = indexed
    .filter((s) => s.mode === 'ignition_warm1' || s.mode === 'ignition_warm2')
    .sort((a, b) => a.wordOffsetInScene - b.wordOffsetInScene);
  const inlineRecallSlots = indexed
    .filter((s) => s.mode === 'inline_recall')
    .sort((a, b) => a.wordOffsetInScene - b.wordOffsetInScene);
  const primeSlots = indexed.filter((s) => s.mode === 'prime');
  const echoSlots = indexed.filter((s) => s.mode === 'echo');

  return {
    scene,
    poolCutoff,
    acquisitionWipCount: initialWipCount,
    paragraphs,
    allSlots: indexed,
    ignitionSlots,
    inlineRecallSlots,
    primeSlots,
    echoSlots,
  };
}
