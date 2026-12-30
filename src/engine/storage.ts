import Dexie, { type Table } from 'dexie';
import LZString from 'lz-string';
import {
  RecoverySnapshotSchema,
  type RecoverySnapshot,
  type SceneHistoryEntry,
  type UserPrefs,
  type WordState,
  type WordTier,
} from '../domain/schema';
import { DEFAULT_TARGET_SCORE } from '../domain/triage';

export const LOCAL_MIRROR_KEY = 'greff_mirror_v1';
export const RECOVERY_CODE_PREFIX = 'GREFF1:';

export class GreffDB extends Dexie {
  prefs!: Table<UserPrefs, 'singleton'>;
  wordStates!: Table<WordState, string>;
  sceneHistory!: Table<SceneHistoryEntry, string>;

  constructor(name = 'greff_local_db') {
    super(name);
    this.version(1).stores({
      prefs: 'id',
      wordStates: 'wordId, clusterId, tier, coldProofed',
      sceneHistory: 'sceneId, actId, globalIndex',
    });
  }
}

export const defaultDb = new GreffDB();

export function createDefaultPrefs(now = Date.now()): UserPrefs {
  return {
    id: 'singleton',
    onboarded: false,
    targetScore: DEFAULT_TARGET_SCORE,
    battery1Pct: false,
    theme: 'system',
    currentActNumber: 1,
    currentSceneId: 'act-01-s01',
    bookmarkParagraphIdx: 0,
    lastActiveAt: now,
  };
}

export interface LoadedAppState {
  prefs: UserPrefs;
  wordStates: Map<string, WordState>;
  sceneHistory: SceneHistoryEntry[];
  recoveredFromMirror: boolean;
}

const TIER_TO_IDX: Record<WordTier, number> = {
  unseen: 0,
  primed: 1,
  warm_1: 2,
  warm_2: 3,
  cold_proofed: 4,
};

const IDX_TO_TIER: WordTier[] = [
  'unseen',
  'primed',
  'warm_1',
  'warm_2',
  'cold_proofed',
];

interface CompactMirrorPayload {
  v: 1;
  p: [
    number, // onboarded 0/1
    number, // targetScore
    number, // battery1Pct 0/1
    string, // theme
    number, // currentActNumber
    string, // currentSceneId
    number, // bookmarkParagraphIdx
    number, // lastActiveAt
  ];
  w: Array<
    [
      string, // wordId
      string, // clusterId
      number, // tier idx
      number, // unassistedHits
      number, // echoCount
      number, // flags bitmask: 1=echoPeeked, 2=needsRefresher, 4=coldProofed
      number | null, // lastIgnitedSceneIndex
      string | null, // firstSceneId
      string | null, // firstSceneSentence (trimmed <= 120 chars for mirror compactness)
      number, // due
      number, // stability
      number, // difficulty
      number, // elapsed_days
      number, // scheduled_days
      number, // learning_steps
      number, // reps
      number, // lapses
      number, // state
      number | null, // last_review
      number?, // recallHits (optional for backward compatibility with v1 codes)
    ]
  >;
  s: Array<[string, string, number, number, string[], string[]]>;
}

function packCompact(snapshot: RecoverySnapshot): CompactMirrorPayload {
  const { prefs, words, scenes } = snapshot;
  return {
    v: 1,
    p: [
      prefs.onboarded ? 1 : 0,
      prefs.targetScore,
      prefs.battery1Pct ? 1 : 0,
      prefs.theme,
      prefs.currentActNumber,
      prefs.currentSceneId,
      prefs.bookmarkParagraphIdx,
      prefs.lastActiveAt,
    ],
    w: words.map((w) => [
      w.wordId,
      w.clusterId,
      TIER_TO_IDX[w.tier],
      w.unassistedHits,
      w.echoCount,
      (w.echoPeeked ? 1 : 0) | (w.needsRefresher ? 2 : 0) | (w.coldProofed ? 4 : 0),
      w.lastIgnitedSceneIndex,
      w.firstSceneId,
      w.firstSceneSentence ? w.firstSceneSentence.slice(0, 120) : null,
      Math.round(w.card.due),
      Number(w.card.stability.toFixed(2)),
      Number(w.card.difficulty.toFixed(2)),
      w.card.elapsed_days,
      w.card.scheduled_days,
      w.card.learning_steps,
      w.card.reps,
      w.card.lapses,
      w.card.state,
      w.card.last_review !== null ? Math.round(w.card.last_review) : null,
      w.recallHits ?? 0,
    ]),
    s: scenes.map((sc) => [
      sc.sceneId,
      sc.actId,
      sc.globalIndex,
      Math.round(sc.completedAt),
      sc.ignitedWordIds,
      sc.echoedWordIds,
    ]),
  };
}

function unpackCompact(raw: CompactMirrorPayload): RecoverySnapshot {
  const [onb, score, bat, theme, actNum, sceneId, paraIdx, lastAt] = raw.p;
  const candidate: RecoverySnapshot = {
    v: 1,
    prefs: {
      id: 'singleton',
      onboarded: onb === 1,
      targetScore: score,
      battery1Pct: bat === 1,
      theme: theme as UserPrefs['theme'],
      currentActNumber: actNum,
      currentSceneId: sceneId,
      bookmarkParagraphIdx: paraIdx,
      lastActiveAt: lastAt,
    },
    words: raw.w.map((t) => ({
      wordId: t[0],
      clusterId: t[1],
      tier: IDX_TO_TIER[t[2]] ?? 'unseen',
      unassistedHits: t[3],
      recallHits: t[19] ?? 0,
      echoCount: t[4],
      echoPeeked: (t[5] & 1) !== 0,
      needsRefresher: (t[5] & 2) !== 0,
      coldProofed: (t[5] & 4) !== 0,
      lastIgnitedSceneIndex: t[6],
      firstSceneId: t[7],
      firstSceneSentence: t[8],
      card: {
        due: t[9],
        stability: t[10],
        difficulty: t[11],
        elapsed_days: t[12],
        scheduled_days: t[13],
        learning_steps: t[14],
        reps: t[15],
        lapses: t[16],
        state: t[17],
        last_review: t[18],
      },
    })),
    scenes: raw.s.map((sc) => ({
      sceneId: sc[0],
      actId: sc[1],
      globalIndex: sc[2],
      completedAt: sc[3],
      ignitedWordIds: sc[4],
      echoedWordIds: sc[5],
    })),
  };

  return RecoverySnapshotSchema.parse(candidate);
}

export function encodeRecoveryCode(snapshot: RecoverySnapshot): string {
  const validated = RecoverySnapshotSchema.parse(snapshot);
  const packed = packCompact(validated);
  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(packed));
  return `${RECOVERY_CODE_PREFIX}${compressed}`;
}

export function decodeRecoveryCode(code: string): RecoverySnapshot {
  const trimmed = code.trim();
  if (!trimmed.startsWith(RECOVERY_CODE_PREFIX)) {
    throw new Error('Invalid recovery code prefix');
  }
  const payload = trimmed.slice(RECOVERY_CODE_PREFIX.length);
  const jsonStr = LZString.decompressFromEncodedURIComponent(payload);
  if (!jsonStr) {
    throw new Error('Failed to decompress recovery code');
  }
  const parsed = JSON.parse(jsonStr) as CompactMirrorPayload;
  if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.p)) {
    throw new Error('Malformed recovery payload');
  }
  return unpackCompact(parsed);
}

export function exportBackupJson(snapshot: RecoverySnapshot): string {
  const validated = RecoverySnapshotSchema.parse(snapshot);
  return JSON.stringify(validated, null, 2);
}

export function importBackupJson(json: string): RecoverySnapshot {
  const parsed = JSON.parse(json) as unknown;
  return RecoverySnapshotSchema.parse(parsed);
}

function writeMirror(snapshot: RecoverySnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const code = encodeRecoveryCode(snapshot);
    localStorage.setItem(LOCAL_MIRROR_KEY, code);
  } catch {
    // Ignore storage quota errors in constrained private browsing modes
  }
}

function readMirror(): RecoverySnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LOCAL_MIRROR_KEY);
    if (!raw) return null;
    return decodeRecoveryCode(raw);
  } catch {
    return null;
  }
}

async function syncMirrorFromDb(db: GreffDB): Promise<void> {
  const [prefs, words, scenes] = await Promise.all([
    db.prefs.get('singleton'),
    db.wordStates.toArray(),
    db.sceneHistory.orderBy('globalIndex').toArray(),
  ]);
  if (!prefs) return;
  writeMirror({ v: 1, prefs, words, scenes });
}

export async function restoreSnapshotIntoDb(
  db: GreffDB,
  snapshot: RecoverySnapshot
): Promise<LoadedAppState> {
  const validated = RecoverySnapshotSchema.parse(snapshot);
  await db.transaction('rw', db.prefs, db.wordStates, db.sceneHistory, async () => {
    await db.prefs.clear();
    await db.wordStates.clear();
    await db.sceneHistory.clear();
    await db.prefs.put(validated.prefs);
    if (validated.words.length > 0) {
      await db.wordStates.bulkPut(validated.words);
    }
    if (validated.scenes.length > 0) {
      await db.sceneHistory.bulkPut(validated.scenes);
    }
  });
  writeMirror(validated);

  const wordStates = new Map<string, WordState>();
  for (const w of validated.words) {
    wordStates.set(w.wordId, w);
  }
  return {
    prefs: validated.prefs,
    wordStates,
    sceneHistory: validated.scenes,
    recoveredFromMirror: false,
  };
}

export async function loadAppState(db: GreffDB = defaultDb): Promise<LoadedAppState> {
  const [existingPrefs, words, scenes] = await Promise.all([
    db.prefs.get('singleton'),
    db.wordStates.toArray(),
    db.sceneHistory.orderBy('globalIndex').toArray(),
  ]);

  if (existingPrefs) {
    const map = new Map<string, WordState>();
    for (const w of words) {
      map.set(w.wordId, w);
    }
    return {
      prefs: existingPrefs,
      wordStates: map,
      sceneHistory: scenes,
      recoveredFromMirror: false,
    };
  }

  // IndexedDB empty (e.g., iOS Safari 7-day eviction): try localStorage mirror
  const mirror = readMirror();
  if (mirror) {
    const restored = await restoreSnapshotIntoDb(db, mirror);
    return { ...restored, recoveredFromMirror: true };
  }

  const defaults = createDefaultPrefs();
  await db.prefs.put(defaults);
  writeMirror({ v: 1, prefs: defaults, words: [], scenes: [] });
  return {
    prefs: defaults,
    wordStates: new Map(),
    sceneHistory: [],
    recoveredFromMirror: false,
  };
}

export async function savePrefs(db: GreffDB, prefs: UserPrefs): Promise<void> {
  await db.prefs.put(prefs);
  await syncMirrorFromDb(db);
}

export async function saveWordState(db: GreffDB, wordState: WordState): Promise<void> {
  await db.wordStates.put(wordState);
  await syncMirrorFromDb(db);
}

export async function saveWordStatesBatch(
  db: GreffDB,
  wordStates: WordState[]
): Promise<void> {
  if (wordStates.length === 0) return;
  await db.wordStates.bulkPut(wordStates);
  await syncMirrorFromDb(db);
}

export async function recordSceneCompleted(
  db: GreffDB,
  entry: SceneHistoryEntry
): Promise<void> {
  await db.sceneHistory.put(entry);
  await syncMirrorFromDb(db);
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Best-effort only
  }
  return false;
}
