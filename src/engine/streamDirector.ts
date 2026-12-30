import type { CandidateSlot, Paragraph, ScenePack, WordState } from '../domain/schema';
import { getPoolSize } from '../domain/triage';

export type SlotRenderMode =
  | 'base'
  | 'prime'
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
  paragraphs: ResolvedParagraph[];
  allSlots: ResolvedSlot[];
  ignitionSlots: ResolvedSlot[];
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
export const MIN_IGNITION_WORD_GAP = 180;
export const MAX_PRIMES_PER_SCENE = 6;
export const MAX_ECHOES_PER_SCENE = 20;
const MIN_SCENE_COOLDOWN_DELTA = 2; // At least 1 full scene between re-ignitions
const MAX_WITHIN_ACT_RECALLS_PER_SCENE = 2; // Keep reading calm while bridging recognition -> recall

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
  now: number
): {
  eligible: boolean;
  score: number;
  mode: 'ignition_warm1' | 'ignition_warm2';
  withinActRecall?: boolean;
} {
  if (state?.coldProofed) {
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }
  if (!isPastCooldown(state, sceneIndex)) {
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }

  // Due refresher or due warm_2 review gets top priority
  if (state && (state.tier === 'warm_1' || state.tier === 'warm_2')) {
    const isDue = state.card.due <= now;
    const hasWarm2Pills = Array.isArray(slot.warm2Pills) && slot.warm2Pills.length === 3;
    if (state.needsRefresher) {
      return { eligible: true, score: 10_000 - slot.roiRank, mode: 'ignition_warm1' };
    }
    if (isDue) {
      const canWarm2 = state.unassistedHits >= 1 && hasWarm2Pills;
      return {
        eligible: true,
        score: 9_000 - slot.roiRank,
        mode: canWarm2 ? 'ignition_warm2' : 'ignition_warm1',
      };
    }
    // Within-Act delayed Cloze Recall (Laufer & Goldstein Level 2 -> 3 bridge):
    // Once a word has 1 clean passive recognition hit and >= 2 scenes have passed,
    // promote it once to blanked-out GRE Cloze Recall even before the 3-day FSRS due date.
    if (
      state.tier === 'warm_1' &&
      state.unassistedHits >= 1 &&
      (state.recallHits ?? 0) === 0 &&
      hasWarm2Pills
    ) {
      return {
        eligible: true,
        score: 7_500 - slot.roiRank,
        mode: 'ignition_warm2',
        withinActRecall: true,
      };
    }
    // Otherwise let it serve as a silent Echo
    return { eligible: false, score: -1, mode: 'ignition_warm1' };
  }

  if (state?.tier === 'primed') {
    return { eligible: true, score: 6_000 - slot.roiRank, mode: 'ignition_warm1' };
  }

  // Fresh unseen word within slider cutoff
  return { eligible: true, score: 3_000 - slot.roiRank, mode: 'ignition_warm1' };
}

export function resolveSceneOverlay(input: ResolveSceneInput): ResolvedScene {
  const { scene, targetScore, battery1Pct, wordStates, upcomingWordIds } = input;
  const now = input.now ?? Date.now();
  const poolCutoff = getPoolSize(targetScore);

  // 1. Index all slots with their cumulative word offset in the scene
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

  // 2. Select Ignition slots (3-4 per scene, >= 180 words apart, unique wordIds)
  const ignitionCandidates = withinPool
    .map((item) => {
      const state = wordStates.get(item.slot.wordId);
      const prio = ignitionPriority(item.slot, state, scene.globalIndex, now);
      return { item, prio };
    })
    .filter((entry) => entry.prio.eligible)
    .sort((a, b) => {
      if (b.prio.score !== a.prio.score) return b.prio.score - a.prio.score;
      return a.item.wordOffsetInScene - b.item.wordOffsetInScene;
    });

  const chosenIgnitions: ResolvedSlot[] = [];
  const ignitedWordIds = new Set<string>();
  let withinActRecallsUsed = 0;

  for (const candidate of ignitionCandidates) {
    if (chosenIgnitions.length >= MAX_IGNITIONS_PER_SCENE) break;
    if (ignitedWordIds.has(candidate.item.slot.wordId)) continue;
    if (
      candidate.prio.withinActRecall &&
      withinActRecallsUsed >= MAX_WITHIN_ACT_RECALLS_PER_SCENE
    ) {
      continue;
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
    if (candidate.prio.withinActRecall) withinActRecallsUsed += 1;
  }

  // 3. Select Prime slots (<= 6 new pre-priming whispers, prioritizing upcoming scene words)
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
      if (ignitedWordIds.has(item.slot.wordId)) return false;
      const st = wordStates.get(item.slot.wordId);
      return !st || st.tier === 'unseen' || st.tier === 'primed';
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
    candidate.mode = 'prime';
    primedWordIds.add(candidate.slot.wordId);
    primeCount += 1;
  }

  // 4. Select Echo slots (<= 20 silent recurrences for previously ignited words)
  let echoCount = 0;
  for (const item of withinPool) {
    if (echoCount >= MAX_ECHOES_PER_SCENE) break;
    if (item.mode !== 'base') continue;
    if (ignitedWordIds.has(item.slot.wordId)) continue;

    const st = wordStates.get(item.slot.wordId);
    if (!st) continue;
    if (st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed') {
      item.mode = 'echo';
      echoCount += 1;
    }
  }

  // 5. Group back by paragraph in exact reading order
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
  const primeSlots = indexed.filter((s) => s.mode === 'prime');
  const echoSlots = indexed.filter((s) => s.mode === 'echo');

  return {
    scene,
    poolCutoff,
    paragraphs,
    allSlots: indexed,
    ignitionSlots,
    primeSlots,
    echoSlots,
  };
}
