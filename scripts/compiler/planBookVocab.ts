import type { ActPack } from '../../src/domain/schema';
import { GRE_TARGET_POOL, TARGET_POOL_BY_LEMMA, type TargetPoolWord } from './greTargetPool';
import type { ActSourceSpec, NarrativeArcId, SceneSourceSpec } from './sourceManifest';

export interface SceneVocabBudget {
  sceneId: string;
  actId: string;
  globalIndex: number;
  arcId: NarrativeArcId;
  newWords: string[];
  shortReviewWords: string[];
  crossActReviewWords: string[];
  samePoolDecoyBank: string[];
}

export interface BookVocabPlan {
  version: number;
  totalActs: number;
  totalScenes: number;
  targetPoolSize: number;
  plannedWords: string[];
  scenes: SceneVocabBudget[];
  plannedOccurrenceStats: {
    minAppearances: number;
    medianAppearances: number;
    wordsWithLessThan4: number;
    crossActCoveragePct: number;
  };
}

export interface CoverageAuditReport {
  compiledActs: number;
  compiledScenes: number;
  totalSlots: number;
  totalUniqueWords: number;
  plannedWordsInScope: number;
  landedPlannedWords: number;
  missingPlannedWords: string[];
  orphanWords: string[];
  occurrenceHistogram: {
    once: number;
    twice: number;
    thrice: number;
    fourPlus: number;
  };
  firstToSecondGapMedian: number | null;
  firstToSecondGapP90: number | null;
  crossActWords: number;
  crossActPct: number;
  warm2DecoyTotal: number;
  warm2DecoyInPool: number;
  warm2DecoyInPoolPct: number;
  lowLandingScenes: Array<{ sceneId: string; plannedNew: number; landedNew: number }>;
}

const ARC_CLUSTER_AFFINITY: Record<NarrativeArcId, Set<string>> = {
  marseille: new Set([
    'deceit-betrayal',
    'candor-innocence',
    'flattery-servility',
    'greed-frugality',
    'fear-timidity',
    'worsening-provocation',
    'contradiction-masking',
  ]),
  'chateau-dif': new Set([
    'stubborn-unyielding',
    'duration-fleeting',
    'severity-mildness',
    'clarity-obscurity',
    'abundance-scarcity',
    'support-corroboration',
    'mitigation-soothing',
    'caution-prudence',
  ]),
  italy: new Set([
    'rashness-boldness',
    'change-instability',
    'intensity-extremes',
    'cause-consequence',
    'fear-timidity',
    'speech-excess',
    'polysemy-judgment',
  ]),
  'paris-arrival': new Set([
    'arrogance-scorn',
    'praise-reverence',
    'apathy-detachment',
    'speech-reticence',
    'trivial-momentous',
    'polysemy-stewardship',
    'polysemy-restraint',
  ]),
  'paris-society': new Set([
    'arrogance-scorn',
    'greed-frugality',
    'flattery-servility',
    'speech-excess',
    'deceit-betrayal',
    'contradiction-masking',
    'polysemy-judgment',
  ]),
  'revenge-unraveling': new Set([
    'hostility-malice',
    'blame-rebuke',
    'worsening-provocation',
    'prevention-avoidance',
    'cause-consequence',
    'intensity-extremes',
    'clarity-obscurity',
  ]),
  reckoning: new Set([
    'generosity-mercy',
    'mitigation-soothing',
    'blame-rebuke',
    'hostility-malice',
    'severity-mildness',
    'candor-innocence',
    'trivial-momentous',
  ]),
};

/**
 * Simple deterministic greedy full-book vocabulary planner.
 * Guarantees every scheduled target word receives:
 *  - an introduction scene (earlier for lower roiRank + matching narrative arc),
 *  - a short-distance reinforcement (1-3 scenes later),
 *  - multiple cross-act recurrences (targeting >= 5 appearances across >= 2 acts).
 */
export function buildGreedyVocabPlan(
  acts: ActSourceSpec[],
  pool: TargetPoolWord[] = GRE_TARGET_POOL,
  options?: {
    maxPlannedWords?: number;
    shortReviewBudget?: number;
    crossActReviewBudget?: number;
    maxNewPerScene?: number;
  }
): BookVocabPlan {
  const flatScenes: SceneSourceSpec[] = acts.flatMap((a) => a.scenes);
  const totalScenes = flatScenes.length;

  // Tail scenes reserved exclusively for review so even late-introduced words
  // get short-distance + cross-act reinforcement.
  const tailReviewScenes = Math.min(14, Math.max(2, Math.floor(totalScenes * 0.1)));
  const introWindowScenes = Math.max(1, totalScenes - tailReviewScenes);

  // Target ~5.6 planned words per scene across the book (~880 words for 158 scenes),
  // capped by available pool size so every word has ample capacity for >= 5 occurrences.
  const defaultTargetWords = Math.min(
    pool.length,
    Math.max(40, Math.floor(totalScenes * 5.6))
  );
  const targetPoolSize = Math.min(
    pool.length,
    options?.maxPlannedWords ?? defaultTargetWords
  );
  const activePool = pool.slice(0, targetPoolSize);

  const shortReviewBudget = options?.shortReviewBudget ?? 8;
  const crossActReviewBudget = options?.crossActReviewBudget ?? 18;
  const maxNewPerScene =
    options?.maxNewPerScene ??
    Math.max(4, Math.ceil(targetPoolSize / introWindowScenes));

  interface WordTrack {
    word: TargetPoolWord;
    introSceneIdx: number | null;
    lastSceneIdx: number;
    lastActNum: number;
    appearances: number;
    actsHit: Set<number>;
  }

  const tracks: WordTrack[] = activePool.map((word) => ({
    word,
    introSceneIdx: null,
    lastSceneIdx: -999,
    lastActNum: -999,
    appearances: 0,
    actsHit: new Set<number>(),
  }));

  const sceneBudgets: SceneVocabBudget[] = [];
  const introducedHistory: string[] = [];

  for (let sIdx = 0; sIdx < totalScenes; sIdx += 1) {
    const scene = flatScenes[sIdx];
    const affinity = ARC_CLUSTER_AFFINITY[scene.arcId];
    const chosenInScene = new Set<string>();

    // 1. Short-distance reinforcement (introduced 1..3 scenes ago and seen only once so far)
    const shortCandidates = tracks
      .filter(
        (t) =>
          t.introSceneIdx !== null &&
          t.appearances === 1 &&
          sIdx - t.introSceneIdx >= 1 &&
          sIdx - t.introSceneIdx <= 4
      )
      .sort((a, b) => {
        const ageDiff = (sIdx - b.introSceneIdx!) - (sIdx - a.introSceneIdx!);
        if (ageDiff !== 0) return ageDiff;
        return a.word.roiRank - b.word.roiRank;
      });

    const shortReviewWords: string[] = [];
    for (const t of shortCandidates) {
      if (shortReviewWords.length >= shortReviewBudget) break;
      shortReviewWords.push(t.word.wordId);
      chosenInScene.add(t.word.wordId);
    }

    // 2. Cross-act recurrence (introduced earlier, >= 4 scenes since last appearance,
    // prioritizing words with fewer total hits and not yet seen in this act)
    const crossCandidates = tracks
      .filter((t) => {
        if (t.introSceneIdx === null || chosenInScene.has(t.word.wordId)) return false;
        const gap = sIdx - t.lastSceneIdx;
        if (gap < 4) return false;
        return true;
      })
      .sort((a, b) => {
        // Urgent: words still under 5 planned appearances
        const aNeed = a.appearances < 5 ? 0 : 1;
        const bNeed = b.appearances < 5 ? 0 : 1;
        if (aNeed !== bNeed) return aNeed - bNeed;

        // Prefer cross-act spread (not yet seen in this act)
        const aCross = a.actsHit.has(scene.actNumber) ? 1 : 0;
        const bCross = b.actsHit.has(scene.actNumber) ? 1 : 0;
        if (aCross !== bCross) return aCross - bCross;

        // Score combining scarcity, recency gap, arc affinity, and roiRank
        const scoreOf = (t: WordTrack) => {
          const gap = sIdx - t.lastSceneIdx;
          const affBonus = affinity.has(t.word.clusterId) ? 12 : 0;
          return (
            (6 - Math.min(6, t.appearances)) * 25 +
            Math.min(40, gap) * 1.4 +
            affBonus -
            t.word.roiRank * 0.015
          );
        };
        return scoreOf(b) - scoreOf(a);
      });

    const crossActReviewWords: string[] = [];
    for (const t of crossCandidates) {
      if (crossActReviewWords.length >= crossActReviewBudget) break;
      crossActReviewWords.push(t.word.wordId);
      chosenInScene.add(t.word.wordId);
    }

    // 3. New introductions (only inside introWindowScenes so tail words get full review)
    const newWords: string[] = [];
    if (sIdx < introWindowScenes) {
      const remainingIntroScenes = introWindowScenes - sIdx;
      const unintroduced = tracks.filter((t) => t.introSceneIdx === null);
      const targetThisScene = Math.min(
        maxNewPerScene,
        Math.ceil(unintroduced.length / remainingIntroScenes)
      );

      unintroduced.sort((a, b) => {
        // Keep roiRank ordering dominant so V150/V156 core words enter first,
        // while allowing thematic arc affinity to pull nearby-ranked words forward cleanly.
        const aEff = a.word.roiRank - (affinity.has(a.word.clusterId) ? 45 : 0);
        const bEff = b.word.roiRank - (affinity.has(b.word.clusterId) ? 45 : 0);
        return aEff - bEff;
      });

      for (const t of unintroduced) {
        if (newWords.length >= targetThisScene) break;
        newWords.push(t.word.wordId);
        chosenInScene.add(t.word.wordId);
      }
    }

    // Apply updates
    for (const wid of [...shortReviewWords, ...crossActReviewWords, ...newWords]) {
      const track = tracks.find((t) => t.word.wordId === wid);
      if (!track) continue;
      if (track.introSceneIdx === null) {
        track.introSceneIdx = sIdx;
        introducedHistory.push(wid);
      }
      track.lastSceneIdx = sIdx;
      track.lastActNum = scene.actNumber;
      track.appearances += 1;
      track.actsHit.add(scene.actNumber);
    }

    // Build same-pool decoy bank for Pass 3 Judge:
    // Combine words already introduced up to this scene (plus top core pool early on
    // when introducedHistory is still small in Act 1 Scene 1).
    const decoyPoolSet = new Set<string>(introducedHistory.slice(-120));
    if (decoyPoolSet.size < 45) {
      for (const w of activePool.slice(0, 60)) {
        decoyPoolSet.add(w.wordId);
      }
    }

    sceneBudgets.push({
      sceneId: scene.sceneId,
      actId: scene.actId,
      globalIndex: scene.globalIndex,
      arcId: scene.arcId,
      newWords,
      shortReviewWords,
      crossActReviewWords,
      samePoolDecoyBank: [...decoyPoolSet],
    });
  }

  const counts = tracks.map((t) => t.appearances).sort((a, b) => a - b);
  const minAppearances = counts[0] ?? 0;
  const medianAppearances = counts[Math.floor(counts.length / 2)] ?? 0;
  const wordsWithLessThan4 = tracks.filter((t) => t.appearances < 4).length;
  const multiActCount = tracks.filter((t) => t.actsHit.size >= 2).length;
  const crossActCoveragePct =
    tracks.length > 0 ? +((multiActCount / tracks.length) * 100).toFixed(1) : 0;

  return {
    version: 1,
    totalActs: acts.length,
    totalScenes,
    targetPoolSize,
    plannedWords: activePool.map((w) => w.wordId),
    scenes: sceneBudgets,
    plannedOccurrenceStats: {
      minAppearances,
      medianAppearances,
      wordsWithLessThan4,
      crossActCoveragePct,
    },
  };
}

function normalizeLemmaForPoolCheck(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/[^a-z-]/g, '')
    .trim();
}

/**
 * Post-compilation full-book (or compiled-subset) coverage audit.
 * Reports missing planned words, single-occurrence orphans, recurrence gaps,
 * cross-act distribution, and warm2 same-pool distractor compliance.
 */
export function auditBookCoverage(
  compiledActs: ActPack[],
  plan?: BookVocabPlan | null
): CoverageAuditReport {
  const wordSceneIndices = new Map<string, number[]>();
  const wordActIds = new Map<string, Set<string>>();
  const compiledWordSet = new Set<string>();
  const sceneLandedWords = new Map<string, Set<string>>();

  let totalSlots = 0;
  let compiledScenes = 0;
  let warm2DecoyTotal = 0;
  let warm2DecoyInPool = 0;

  for (const act of compiledActs) {
    for (const scene of act.scenes) {
      compiledScenes += 1;
      const landedHere = new Set<string>();
      for (const para of scene.paragraphs) {
        for (const slot of para.slots) {
          totalSlots += 1;
          compiledWordSet.add(slot.wordId);
          landedHere.add(slot.wordId);

          const list = wordSceneIndices.get(slot.wordId) ?? [];
          list.push(scene.globalIndex);
          wordSceneIndices.set(slot.wordId, list);

          const actSet = wordActIds.get(slot.wordId) ?? new Set<string>();
          actSet.add(act.actId);
          wordActIds.set(slot.wordId, actSet);
        }
      }
      sceneLandedWords.set(scene.sceneId, landedHere);
    }
  }

  // Evaluate warm2Pills distractors against target pool + compiled lexicon
  const validPoolSet = new Set<string>([...TARGET_POOL_BY_LEMMA.keys(), ...compiledWordSet]);
  for (const act of compiledActs) {
    for (const scene of act.scenes) {
      for (const para of scene.paragraphs) {
        for (const slot of para.slots) {
          for (const pill of slot.warm2Pills ?? []) {
            if (pill.isCorrect) continue;
            warm2DecoyTotal += 1;
            const norm = normalizeLemmaForPoolCheck(pill.word);
            // Match exact lemma or simple inflection prefix against target pool
            const inPool =
              validPoolSet.has(norm) ||
              (norm.endsWith('s') && validPoolSet.has(norm.slice(0, -1))) ||
              (norm.endsWith('ed') && (validPoolSet.has(norm.slice(0, -2)) || validPoolSet.has(norm.slice(0, -1)))) ||
              (norm.endsWith('ing') && (validPoolSet.has(norm.slice(0, -3)) || validPoolSet.has(norm.slice(0, -3) + 'e'))) ||
              (norm.endsWith('ly') && validPoolSet.has(norm.slice(0, -2)));
            if (inPool) warm2DecoyInPool += 1;
          }
        }
      }
    }
  }

  // Planned words in scope of the compiled scenes
  const compiledSceneIds = new Set(sceneLandedWords.keys());
  const plannedInScope = new Set<string>();
  const lowLandingScenes: Array<{ sceneId: string; plannedNew: number; landedNew: number }> = [];

  if (plan) {
    for (const sb of plan.scenes) {
      if (!compiledSceneIds.has(sb.sceneId)) continue;
      for (const wid of sb.newWords) plannedInScope.add(wid);
      const landedHere = sceneLandedWords.get(sb.sceneId) ?? new Set<string>();
      const landedNew = sb.newWords.filter((w) => landedHere.has(w)).length;
      if (sb.newWords.length > 0 && landedNew / sb.newWords.length < 0.5) {
        lowLandingScenes.push({
          sceneId: sb.sceneId,
          plannedNew: sb.newWords.length,
          landedNew,
        });
      }
    }
  }

  const missingPlannedWords = [...plannedInScope].filter((w) => !compiledWordSet.has(w));
  const orphanWords: string[] = [];
  const occurrenceHistogram = { once: 0, twice: 0, thrice: 0, fourPlus: 0 };
  const firstToSecondGaps: number[] = [];
  let crossActWords = 0;

  for (const [wid, indices] of wordSceneIndices.entries()) {
    const count = indices.length;
    if (count === 1) {
      occurrenceHistogram.once += 1;
      orphanWords.push(wid);
    } else if (count === 2) {
      occurrenceHistogram.twice += 1;
    } else if (count === 3) {
      occurrenceHistogram.thrice += 1;
    } else {
      occurrenceHistogram.fourPlus += 1;
    }

    const uniqueSortedScenes = [...new Set(indices)].sort((a, b) => a - b);
    if (uniqueSortedScenes.length >= 2) {
      firstToSecondGaps.push(uniqueSortedScenes[1] - uniqueSortedScenes[0]);
    }
    if ((wordActIds.get(wid)?.size ?? 0) >= 2) {
      crossActWords += 1;
    }
  }

  firstToSecondGaps.sort((a, b) => a - b);
  const firstToSecondGapMedian =
    firstToSecondGaps.length > 0
      ? firstToSecondGaps[Math.floor(firstToSecondGaps.length / 2)]
      : null;
  const firstToSecondGapP90 =
    firstToSecondGaps.length > 0
      ? firstToSecondGaps[Math.min(firstToSecondGaps.length - 1, Math.floor(firstToSecondGaps.length * 0.9))]
      : null;

  const totalUniqueWords = wordSceneIndices.size;

  return {
    compiledActs: compiledActs.length,
    compiledScenes,
    totalSlots,
    totalUniqueWords,
    plannedWordsInScope: plannedInScope.size,
    landedPlannedWords: plannedInScope.size - missingPlannedWords.length,
    missingPlannedWords,
    orphanWords: orphanWords.sort(),
    occurrenceHistogram,
    firstToSecondGapMedian,
    firstToSecondGapP90,
    crossActWords,
    crossActPct:
      totalUniqueWords > 0 ? +((crossActWords / totalUniqueWords) * 100).toFixed(1) : 0,
    warm2DecoyTotal,
    warm2DecoyInPool,
    warm2DecoyInPoolPct:
      warm2DecoyTotal > 0 ? +((warm2DecoyInPool / warm2DecoyTotal) * 100).toFixed(1) : 0,
    lowLandingScenes,
  };
}
