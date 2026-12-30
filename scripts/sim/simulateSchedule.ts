import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ActPack, CandidateSlot, Paragraph, ScenePack, WordState } from '../../src/domain/schema';
import { getPoolSize } from '../../src/domain/triage';
import {
  applyKnowItRetire,
  createInitialWordState,
  isColdProofEligible,
  recordColdProofMiss,
  recordColdProofPass,
  recordEchoGlidePass,
  recordEchoPeek,
  recordIgnitionOutcome,
} from '../../src/engine/fsrsEngine';
import { resolveSceneOverlay } from '../../src/engine/streamDirector';

/**
 * Headless 28-day & 60-day scheduling / capacity simulation for GVF.
 *
 * Reuses the real production `resolveSceneOverlay` + `ts-fsrs` engine to measure
 * throughput, recognition->recall graduation, overdue starvation, and interaction
 * density across:
 *   - 3 learner profiles (20% weak, 40% recog-strong/recall-weak, 60% consolidation)
 *   - 2 corpus compilation styles (Organic Zipf vs Reverse-Compiled Budgeted)
 *   - 2 runtime regimes (Current 4 Ignition/scene vs +6 Inline Zero-Modal Recalls/scene)
 *   - 2 horizons (28d = 112 scenes, 60d = 240 scenes @ 4 scenes/day, V156 -> K=815)
 */

const DAY_MS = 86_400_000;
const TARGET_SCORE = 156;
const POOL_SIZE = getPoolSize(TARGET_SCORE); // 815
const SCENES_PER_DAY = 4;
const COLD_PROOFS_PER_DAY_CAP = 8; // Voluntary calm review ceiling

interface LearnerProfile {
  name: string;
  shortName: string;
  knownRate: number;
  knowItRetireRate: number;
  baseRecogAcc: number;
  baseRecallAcc: number;
  coldProofTransferPenalty: number; // Drop when shifting from novel to dry academic sentence
  echoPeekBaseProb: number;
  inlineSelfOverestimateRate: number; // Probability learner clicks "Knew it" despite weak memory
}

const PROFILES: LearnerProfile[] = [
  {
    name: '20% known, weak recall (fragile baseline)',
    shortName: 'P1 (20% weak)',
    knownRate: 0.2,
    knowItRetireRate: 0.65,
    baseRecogAcc: 0.68,
    baseRecallAcc: 0.42,
    coldProofTransferPenalty: 0.14,
    echoPeekBaseProb: 0.32,
    inlineSelfOverestimateRate: 0.18,
  },
  {
    name: '40% known, strong recog / weak recall (core GVF target)',
    shortName: 'P2 (40% target)',
    knownRate: 0.4,
    knowItRetireRate: 0.75,
    baseRecogAcc: 0.82,
    baseRecallAcc: 0.54,
    coldProofTransferPenalty: 0.1,
    echoPeekBaseProb: 0.22,
    inlineSelfOverestimateRate: 0.15,
  },
  {
    name: '60% known, consolidation sprint',
    shortName: 'P3 (60% polish)',
    knownRate: 0.6,
    knowItRetireRate: 0.82,
    baseRecogAcc: 0.88,
    baseRecallAcc: 0.72,
    coldProofTransferPenalty: 0.06,
    echoPeekBaseProb: 0.12,
    inlineSelfOverestimateRate: 0.1,
  },
];

// Deterministic Mulberry32 PRNG
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FSRS-5 power-law retrievability approximation R(t, S) = (1 + t / (9 * S))^-1
function retrievability(state: WordState | undefined, now: number): number {
  if (!state || state.card.stability <= 0 || state.card.last_review === null) return 0;
  const elapsedDays = Math.max(0, (now - state.card.last_review) / DAY_MS);
  return Math.pow(1 + elapsedDays / (9 * state.card.stability), -1);
}

function makeDummySlot(
  sceneIdx: number,
  paraIdx: number,
  slotIdx: number,
  rank: number,
  offset: number
): CandidateSlot {
  const wid = `w_${String(rank).padStart(4, '0')}`;
  return {
    slotId: `s${sceneIdx}-p${paraIdx}-k${slotIdx}`,
    wordId: wid,
    lemma: wid,
    roiRank: rank,
    clusterId: `cluster-${rank % 32}`,
    wordClass: rank % 4 === 0 ? 'logical_operator' : 'attitude_posture',
    startOffset: offset,
    endOffset: offset + 5,
    rawPhrase: 'plain',
    escalatedPhrase: wid,
    stressGuide: 'WORD',
    primeGloss: 'plain cue',
    promptText: 'Prompt?',
    whisperNudge: 'Nudge.',
    chips: [
      { id: 'a', text: 'right answer', isCorrect: true },
      { id: 'b', text: 'wrong one', isCorrect: false },
      { id: 'c', text: 'wrong two', isCorrect: false },
    ],
    correctChipId: 'a',
    contrastWord: 'contrast',
    warm2Pills: [
      { word: wid, isCorrect: true, mismatchNote: '' },
      { word: 'dist1', isCorrect: false, mismatchNote: 'No.' },
      { word: 'dist2', isCorrect: false, mismatchNote: 'No.' },
    ],
    blurbHit: 'Hit.',
    blurbMiss: 'Miss.',
  };
}

/**
 * Generates a synthetic multi-act book matching Act 1's measured density (~800 words,
 * 15 paragraphs, 42 slots/scene) under either:
 *   - 'organic': Zipf-skewed word distribution matching Act 1's 25% rare/orphan tail
 *   - 'budgeted': Reverse-compiled greedy planner guaranteeing every word 1..POOL_SIZE
 *                 has evenly spaced appearances across the book (~10-12 slots each).
 */
function buildSyntheticScenes(
  totalScenes: number,
  corpusMode: 'organic' | 'budgeted',
  avgSlotsPerScene: number
): ScenePack[] {
  const rng = makeRng(corpusMode === 'organic' ? 101 : 202);
  const scenes: ScenePack[] = [];

  // Pre-build per-scene rank assignments
  const sceneWordLists: number[][] = Array.from({ length: totalScenes }, () => []);

  if (corpusMode === 'organic') {
    // Power-law weights over 1..1300 calibrated so top words repeat ~10-20x and ~25% are sparse
    const weights: number[] = [];
    let sum = 0;
    for (let r = 1; r <= 1300; r += 1) {
      const w = 1 / Math.pow(r + 18, 0.88);
      weights.push(w);
      sum += w;
    }
    const cdf: number[] = [];
    let acc = 0;
    for (const w of weights) {
      acc += w / sum;
      cdf.push(acc);
    }
    const sampleRank = () => {
      const u = rng();
      let lo = 0;
      let hi = cdf.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (cdf[mid] < u) lo = mid + 1;
        else hi = mid;
      }
      return lo + 1;
    };

    for (let s = 0; s < totalScenes; s += 1) {
      const seenInScene = new Set<number>();
      let guard = 0;
      while (sceneWordLists[s].length < avgSlotsPerScene && guard < 400) {
        guard += 1;
        const r = sampleRank();
        // Allow up to 2 occurrences per scene rarely, mostly unique
        if (!seenInScene.has(r) || rng() < 0.08) {
          sceneWordLists[s].push(r);
          seenInScene.add(r);
        }
      }
    }
  } else {
    // Reverse-compiled greedy planner:
    // Spread every target word 1..POOL_SIZE across the book with planned spacing:
    // intro scene -> +2 scene (short recall) -> +7 -> +16 -> +32 -> +56 -> +88 ...
    const offsets = [0, 2, 7, 16, 30, 50, 76, 105, 140, 180, 220];
    // Introduce ~7-8 new target words per scene for the first ~105 scenes (covers all 815 words in 28d!)
    const introSpan = Math.min(totalScenes - 4, 102);
    for (let r = 1; r <= POOL_SIZE; r += 1) {
      const introScene = Math.floor(((r - 1) * introSpan) / POOL_SIZE);
      for (const delta of offsets) {
        const targetScene = introScene + delta;
        if (targetScene < totalScenes) {
          sceneWordLists[targetScene].push(r);
        }
      }
    }
    // Fill remaining slot capacity up to avgSlotsPerScene with extra spaced recurrences & >POOL_SIZE noise
    for (let s = 0; s < totalScenes; s += 1) {
      while (sceneWordLists[s].length < avgSlotsPerScene) {
        const r = rng() < 0.75 ? 1 + Math.floor(rng() * POOL_SIZE) : POOL_SIZE + 1 + Math.floor(rng() * 480);
        sceneWordLists[s].push(r);
      }
      // Deterministic shuffle within scene so word offsets span 0..800 words evenly
      for (let i = sceneWordLists[s].length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [sceneWordLists[s][i], sceneWordLists[s][j]] = [sceneWordLists[s][j], sceneWordLists[s][i]];
      }
      sceneWordLists[s] = sceneWordLists[s].slice(0, avgSlotsPerScene);
    }
  }

  // Build valid ScenePack objects (~53 words/paragraph × 15 paragraphs = 795 words/scene)
  const paraBase =
    'Edmond watched the harbor lights tremble across the dark water while the clerks whispered behind stacked ledger books near the pier and the wind rose along the quay as sailors coiled wet ropes before midnight fell over Marseille and the distant bell struck the hour across the silent stone docks. '.repeat(
      1
    );
  // 53 words per paragraph; slots placed cleanly at non-overlapping offsets
  const slotOffsets = [10, 60, 120, 180];

  for (let s = 0; s < totalScenes; s += 1) {
    const ranks = sceneWordLists[s];
    const paragraphs: Paragraph[] = [];
    let cursor = 0;
    for (let p = 0; p < 15; p += 1) {
      const slots: CandidateSlot[] = [];
      const countHere = Math.min(3, Math.max(0, ranks.length - cursor));
      for (let k = 0; k < countHere; k += 1) {
        const r = ranks[cursor++];
        slots.push(makeDummySlot(s, p, k, r, slotOffsets[k]));
      }
      paragraphs.push({
        paragraphIdx: p,
        baseText: paraBase,
        slots,
      });
    }

    scenes.push({
      sceneId: `sim-s${String(s + 1).padStart(3, '0')}`,
      actId: `act-${String(Math.floor(s / 4) + 1).padStart(2, '0')}`,
      actNumber: Math.floor(s / 4) + 1,
      sceneNumber: (s % 4) + 1,
      globalIndex: s,
      title: `Scene ${s + 1}`,
      chapterSource: 'Sim',
      wordCount: 795,
      recapBlurb: 'Recap.',
      wellnessCue: 'Breathe.',
      nextSceneTitle: s + 1 < totalScenes ? `Scene ${s + 2}` : null,
      paragraphs,
      charactersInScene: ['dantes'],
    });
  }

  return scenes;
}

interface SimMetrics {
  unknownPool: number;
  everEncounteredPct: number;
  recogClearedPct: number;
  objRecallClearedPct: number;
  coldProofedPct: number;
  retainedMultiDayPct: number;
  starvedDuePct: number;
  medianOverdueDays: number;
  modalIgnitionsPer1k: number;
  inlineTapsPer1k: number;
}

function runSimulation(params: {
  profile: LearnerProfile;
  scenes: ScenePack[];
  days: number;
  regime: 'current' | 'echo_inline' | 'full_funnel';
  inlineRecallsPerScene: number;
  seed: number;
}): SimMetrics {
  const { profile, scenes, days, regime, inlineRecallsPerScene, seed } = params;
  const rng = makeRng(seed);
  const startMs = new Date('2026-01-01T08:00:00Z').getTime();

  // Assign which target words 1..POOL_SIZE the learner already knows at Day 0
  const preKnown = new Set<string>();
  const unknownTargetIds: string[] = [];
  for (let r = 1; r <= POOL_SIZE; r += 1) {
    const wid = `w_${String(r).padStart(4, '0')}`;
    if (rng() < profile.knownRate) {
      preKnown.add(wid);
    } else {
      unknownTargetIds.push(wid);
    }
  }

  const wordStates = new Map<string, WordState>();
  const daysSeen = new Map<string, Set<number>>();
  const encountered = new Set<string>();
  let totalModalIgnitions = 0;
  let totalInlineTaps = 0;
  let totalWordsRead = 0;

  const markDaySeen = (wid: string, day: number) => {
    let set = daysSeen.get(wid);
    if (!set) {
      set = new Set();
      daysSeen.set(wid, set);
    }
    set.add(day);
  };

  let sceneCursor = 0;

  for (let day = 0; day < days; day += 1) {
    for (let sInDay = 0; sInDay < SCENES_PER_DAY; sInDay += 1) {
      if (sceneCursor >= scenes.length) break;
      const scene = scenes[sceneCursor++];
      const now = startMs + day * DAY_MS + sInDay * 3_600_000;
      totalWordsRead += scene.wordCount;

      const upcoming = new Set<string>();
      const nextScene = scenes[sceneCursor];
      if (nextScene) {
        for (const p of nextScene.paragraphs) {
          for (const sl of p.slots) upcoming.add(sl.wordId);
        }
      }

      const resolved = resolveSceneOverlay({
        scene,
        targetScore: TARGET_SCORE,
        battery1Pct: false,
        wordStates,
        upcomingWordIds: upcoming,
        now,
      });

      // 1. Prime exposures (in full_funnel, also prime up to 10 unseen slots/scene so
      //    words enter the pipeline without waiting for a modal Ignition slot)
      const primedThisScene = new Set<string>();
      const inlineTargets: CandidateSlot[] = [];

      for (const rs of resolved.primeSlots) {
        const wid = rs.slot.wordId;
        encountered.add(wid);
        markDaySeen(wid, day);
        const existing = wordStates.get(wid);
        if (!existing) {
          const st = createInitialWordState(wid, rs.slot.clusterId, now);
          st.tier = 'primed';
          wordStates.set(wid, st);
          primedThisScene.add(wid);
        } else if (regime === 'full_funnel' && existing.tier === 'primed') {
          // Previously primed word reappearing -> candidate for zero-modal Inline Semantic Recall!
          inlineTargets.push(rs.slot);
        }
      }

      if (regime === 'full_funnel') {
        let extraPrimes = resolved.primeSlots.length;
        for (const rs of resolved.allSlots) {
          if (rs.mode !== 'base' || rs.slot.roiRank > POOL_SIZE) continue;
          const wid = rs.slot.wordId;
          const existing = wordStates.get(wid);
          if (!existing && extraPrimes < 12) {
            const st = createInitialWordState(wid, rs.slot.clusterId, now);
            st.tier = 'primed';
            wordStates.set(wid, st);
            encountered.add(wid);
            markDaySeen(wid, day);
            primedThisScene.add(wid);
            extraPrimes += 1;
          } else if (existing && existing.tier === 'primed' && !primedThisScene.has(wid)) {
            inlineTargets.push(rs.slot);
          }
        }
      }

      // 2. Modal Ignitions (warm1 passive recognition or warm2 Cloze recall)
      for (const rs of resolved.ignitionSlots) {
        totalModalIgnitions += 1;
        const wid = rs.slot.wordId;
        encountered.add(wid);
        markDaySeen(wid, day);
        const prev = wordStates.get(wid) ?? createInitialWordState(wid, rs.slot.clusterId, now);
        const isPreKnown = preKnown.has(wid);
        const isRecall = rs.mode === 'ignition_warm2';
        const ret = retrievability(prev, now);

        let hitProb: number;
        if (isPreKnown) {
          hitProb = 0.96;
        } else if (isRecall) {
          hitProb = Math.min(0.95, profile.baseRecallAcc + 0.35 * ret + 0.08 * prev.recallHits);
        } else {
          const primeBonus = prev.tier === 'primed' ? 0.08 : 0;
          hitProb = Math.min(0.96, profile.baseRecogAcc + primeBonus + 0.14 * ret);
        }

        const roll = rng();
        const outcome: 'hit' | 'miss' | 'peel' =
          roll < hitProb ? 'hit' : roll < hitProb + (1 - hitProb) * 0.55 ? 'peel' : 'miss';

        const res = recordIgnitionOutcome(prev, {
          outcome,
          mode: isRecall ? 'recall' : 'recognition',
          latencyMs: 2200,
          assisted: false,
          sceneId: scene.sceneId,
          sceneIndex: scene.globalIndex,
          sentence: 'Sim sentence.',
          now,
        });

        let nextState = res.state;
        // Pre-known words get fast-retired via "Know it"
        if (isPreKnown && outcome === 'hit' && rng() < profile.knowItRetireRate) {
          nextState = applyKnowItRetire(nextState, now);
        }
        wordStates.set(wid, nextState);
      }

      // 3. Echoes & Inline Semantic Recall
      let inlineUsed = 0;
      const inlineDoneIds = new Set<string>();

      // In full_funnel: run Inline Semantic Recall on previously primed words + due/warm echoes
      if (regime === 'full_funnel') {
        for (const sl of inlineTargets) {
          if (inlineUsed >= inlineRecallsPerScene) break;
          if (inlineDoneIds.has(sl.wordId)) continue;
          const prev = wordStates.get(sl.wordId);
          if (!prev || prev.coldProofed) continue;

          inlineUsed += 1;
          inlineDoneIds.add(sl.wordId);
          totalInlineTaps += 1;
          encountered.add(sl.wordId);
          markDaySeen(sl.wordId, day);

          const isPreKnown = preKnown.has(sl.wordId);
          if (isPreKnown && rng() < profile.knowItRetireRate) {
            // Fast-retire known words right inline without ever consuming a modal Ignition slot!
            wordStates.set(sl.wordId, applyKnowItRetire(prev, now));
            continue;
          }

          const trueRecallProb = isPreKnown
            ? 0.96
            : Math.min(0.92, profile.baseRecallAcc + 0.15);
          const trulyRecalled = rng() < trueRecallProb;
          const reportedHit = trulyRecalled || rng() < profile.inlineSelfOverestimateRate;

          const res = recordIgnitionOutcome(prev, {
            outcome: reportedHit ? 'hit' : 'peel',
            mode: 'recognition', // Self-report advances primed -> warm_1, still needs objective warm_2 Cloze to unlock Cold Proof!
            latencyMs: 2000,
            assisted: !trulyRecalled,
            sceneId: scene.sceneId,
            sceneIndex: scene.globalIndex,
            sentence: 'Inline primed recall.',
            now,
          });
          wordStates.set(sl.wordId, res.state);
        }
      }

      // Prioritize overdue / warm_1 echoes for remaining inline recall slots
      const sortedEchoes = [...resolved.echoSlots].sort((a, b) => {
        const sa = wordStates.get(a.slot.wordId);
        const sb = wordStates.get(b.slot.wordId);
        const dueA = sa ? sa.card.due : Infinity;
        const dueB = sb ? sb.card.due : Infinity;
        return dueA - dueB;
      });

      for (const rs of sortedEchoes) {
        const wid = rs.slot.wordId;
        const prev = wordStates.get(wid);
        if (!prev) continue;
        encountered.add(wid);
        markDaySeen(wid, day);
        const ret = retrievability(prev, now);
        const isPreKnown = preKnown.has(wid);

        if (
          (regime === 'echo_inline' || regime === 'full_funnel') &&
          inlineUsed < inlineRecallsPerScene &&
          !inlineDoneIds.has(wid) &&
          !prev.coldProofed &&
          (prev.card.due <= now || prev.tier === 'warm_1' || prev.needsRefresher)
        ) {
          inlineUsed += 1;
          inlineDoneIds.add(wid);
          totalInlineTaps += 1;

          if (isPreKnown && rng() < profile.knowItRetireRate) {
            wordStates.set(wid, applyKnowItRetire(prev, now));
            continue;
          }

          const trueRecallProb = isPreKnown
            ? 0.96
            : Math.min(0.94, profile.baseRecallAcc + 0.36 * ret + 0.06 * prev.unassistedHits);
          const trulyRecalled = rng() < trueRecallProb;
          const reportedHit = trulyRecalled || rng() < profile.inlineSelfOverestimateRate;

          const res = recordIgnitionOutcome(prev, {
            outcome: reportedHit ? 'hit' : 'peel',
            mode: 'recognition',
            latencyMs: 2000,
            assisted: !trulyRecalled,
            sceneId: scene.sceneId,
            sceneIndex: scene.globalIndex,
            sentence: 'Inline echo recall.',
            now,
          });
          wordStates.set(wid, res.state);
          continue;
        }

        // Standard silent Echo glide or occasional peek
        const peekProb = isPreKnown ? 0.01 : Math.max(0.03, profile.echoPeekBaseProb * (1 - 0.7 * ret));
        if (rng() < peekProb) {
          totalInlineTaps += 1;
          wordStates.set(wid, recordEchoPeek(prev));
        } else {
          wordStates.set(wid, recordEchoGlidePass(prev, now));
        }
      }
    }

    // 4. End-of-day voluntary Cold Proof checks (up to COLD_PROOFS_PER_DAY_CAP)
    const endOfDay = startMs + day * DAY_MS + 12 * 3_600_000;
    const eligibleCold = [...wordStates.values()]
      .filter((st) => isColdProofEligible(st))
      .sort((a, b) => b.card.stability - a.card.stability)
      .slice(0, COLD_PROOFS_PER_DAY_CAP);

    for (const st of eligibleCold) {
      const ret = retrievability(st, endOfDay);
      const isPreKnown = preKnown.has(st.wordId);
      const acc = isPreKnown
        ? 0.97
        : Math.max(
            0.35,
            Math.min(0.95, profile.baseRecallAcc + 0.4 * ret - profile.coldProofTransferPenalty)
          );
      if (rng() < acc) {
        wordStates.set(st.wordId, recordColdProofPass(st, endOfDay));
      } else {
        wordStates.set(st.wordId, recordColdProofMiss(st));
      }
    }
  }

  // Final evaluation over the UNKNOWN target subset (the words the learner actually needs to learn!)
  const finalNow = startMs + days * DAY_MS;
  let encCount = 0;
  let recogCount = 0;
  let objRecallCount = 0;
  let coldCount = 0;
  let multiDayRetained = 0;
  let dueTotal = 0;
  let starvedDue = 0;
  const overdueDaysList: number[] = [];

  for (const wid of unknownTargetIds) {
    if (encountered.has(wid)) encCount += 1;
    const st = wordStates.get(wid);
    if (!st) continue;
    if (st.unassistedHits >= 1 || st.coldProofed) recogCount += 1;
    if (st.recallHits >= 1 || st.coldProofed) objRecallCount += 1;
    if (st.coldProofed) coldCount += 1;

    const r = retrievability(st, finalNow);
    const seenDays = daysSeen.get(wid)?.size ?? 0;
    if (seenDays >= 2 && (st.coldProofed || r >= 0.8)) {
      multiDayRetained += 1;
    }

    if (!st.coldProofed && (st.tier === 'warm_1' || st.tier === 'warm_2') && st.card.due <= finalNow) {
      dueTotal += 1;
      const lag = (finalNow - st.card.due) / DAY_MS;
      overdueDaysList.push(lag);
      if (lag > 3) starvedDue += 1;
    }
  }

  overdueDaysList.sort((a, b) => a - b);
  const medianOverdue =
    overdueDaysList.length > 0
      ? overdueDaysList[Math.floor(overdueDaysList.length / 2)]
      : 0;

  const denom = Math.max(1, unknownTargetIds.length);
  return {
    unknownPool: unknownTargetIds.length,
    everEncounteredPct: (encCount / denom) * 100,
    recogClearedPct: (recogCount / denom) * 100,
    objRecallClearedPct: (objRecallCount / denom) * 100,
    coldProofedPct: (coldCount / denom) * 100,
    retainedMultiDayPct: (multiDayRetained / denom) * 100,
    starvedDuePct: dueTotal > 0 ? (starvedDue / dueTotal) * 100 : 0,
    medianOverdueDays: medianOverdue,
    modalIgnitionsPer1k: (totalModalIgnitions / Math.max(1, totalWordsRead)) * 1000,
    inlineTapsPer1k: (totalInlineTaps / Math.max(1, totalWordsRead)) * 1000,
  };
}

function fmtPct(n: number): string {
  return `${n.toFixed(1)}%`.padStart(6);
}

function main() {
  // Ground slot density from real compiled Act 1
  const act1 = JSON.parse(
    readFileSync(join(process.cwd(), 'public', 'packs', 'acts', 'act-01.json'), 'utf-8')
  ) as ActPack;
  const act1Slots = act1.scenes.reduce(
    (sum, sc) => sum + sc.paragraphs.reduce((ps, p) => ps + p.slots.length, 0),
    0
  );
  const avgSlotsPerScene = Math.round(act1Slots / act1.scenes.length);

  console.log(
    `\nGVF Headless Capacity & Scheduler Simulation (Target V${TARGET_SCORE} -> K=${POOL_SIZE} words, ${SCENES_PER_DAY} scenes/day, ${avgSlotsPerScene} slots/scene from real Act 1)\n`
  );

  const scenarios: Array<{
    label: string;
    days: number;
    corpus: 'organic' | 'budgeted';
    regime: 'current' | 'echo_inline' | 'full_funnel';
    inlineCap: number;
  }> = [
    { label: '28d | Organic (Current)  | 4 Ign only', days: 28, corpus: 'organic', regime: 'current', inlineCap: 0 },
    { label: '28d | Organic            | +6 Echo Inline', days: 28, corpus: 'organic', regime: 'echo_inline', inlineCap: 6 },
    { label: '28d | Reverse-Compiled   | Full Funnel +8Inl', days: 28, corpus: 'budgeted', regime: 'full_funnel', inlineCap: 8 },
    { label: '60d | Organic (Current)  | 4 Ign only', days: 60, corpus: 'organic', regime: 'current', inlineCap: 0 },
    { label: '60d | Reverse-Compiled   | Full Funnel +8Inl', days: 60, corpus: 'budgeted', regime: 'full_funnel', inlineCap: 8 },
  ];

  // Cache synthetic scene decks per (days, corpus)
  const sceneCache = new Map<string, ScenePack[]>();
  const getScenes = (days: number, corpus: 'organic' | 'budgeted') => {
    const key = `${days}-${corpus}`;
    let deck = sceneCache.get(key);
    if (!deck) {
      deck = buildSyntheticScenes(days * SCENES_PER_DAY, corpus, avgSlotsPerScene);
      sceneCache.set(key, deck);
    }
    return deck;
  };

  for (const profile of PROFILES) {
    console.log(`=== ${profile.name} ===`);
    console.log(
      'Scenario                                     | Unk |  Enc% | Recog% | ObjRec% | Cold% | Ret>=2d | Starv>3d | MedLag | Ign/1k | Tap/1k'
    );
    console.log('-'.repeat(135));
    for (const sc of scenarios) {
      const m = runSimulation({
        profile,
        scenes: getScenes(sc.days, sc.corpus),
        days: sc.days,
        regime: sc.regime,
        inlineRecallsPerScene: sc.inlineCap,
        seed: 42,
      });
      console.log(
        `${sc.label.padEnd(44)} | ${String(m.unknownPool).padStart(3)} | ${fmtPct(m.everEncounteredPct)} | ${fmtPct(m.recogClearedPct)} | ${fmtPct(m.objRecallClearedPct)} | ${fmtPct(m.coldProofedPct)} | ${fmtPct(m.retainedMultiDayPct)} | ${fmtPct(m.starvedDuePct)} | ${m.medianOverdueDays.toFixed(1).padStart(5)}d | ${m.modalIgnitionsPer1k.toFixed(1).padStart(6)} | ${m.inlineTapsPer1k.toFixed(1).padStart(6)}`
      );
    }
    console.log('');
  }
}

main();
