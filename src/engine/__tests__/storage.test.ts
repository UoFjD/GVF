import { beforeEach, describe, expect, it } from 'vitest';
import {
  GreffDB,
  decodeRecoveryCode,
  encodeRecoveryCode,
  exportBackupJson,
  importBackupJson,
  loadAppState,
  recordSceneCompleted,
  savePrefs,
  saveWordState,
  LOCAL_MIRROR_KEY,
} from '../storage';
import { createInitialWordState, recordIgnitionOutcome } from '../fsrsEngine';

const NOW = new Date('2026-12-30T10:00:00Z').getTime();

describe('Dual-Layer Persistence & Recovery Codec', () => {
  beforeEach(async () => {
    localStorage.clear();
    const db = new GreffDB('greff_test_db');
    await db.delete();
  });

  it('initializes clean defaults and mirrors state to localStorage for iOS 7-day eviction recovery', async () => {
    const db1 = new GreffDB('greff_test_db');
    const initial = await loadAppState(db1);
    expect(initial.prefs.targetScore).toBe(156);
    expect(initial.prefs.onboarded).toBe(false);
    expect(initial.prefs.theme).toBe('system');

    const updatedPrefs = {
      ...initial.prefs,
      onboarded: true,
      targetScore: 160,
      currentSceneId: 'act-01-s02',
      bookmarkParagraphIdx: 4,
      lastActiveAt: NOW,
    };
    await savePrefs(db1, updatedPrefs);

    const w = recordIgnitionOutcome(
      createInitialWordState('obsequious', 'flattery-servility', NOW),
      {
        outcome: 'hit',
        latencyMs: 1800,
        assisted: false,
        sceneId: 'act-01-s01',
        sceneIndex: 0,
        sentence: 'He gave an obsequious bow.',
        now: NOW,
      }
    ).state;
    await saveWordState(db1, w);
    await recordSceneCompleted(db1, {
      sceneId: 'act-01-s01',
      actId: 'act-01',
      globalIndex: 0,
      completedAt: NOW,
      ignitedWordIds: ['obsequious'],
      echoedWordIds: [],
    });

    const mirrored = localStorage.getItem(LOCAL_MIRROR_KEY);
    expect(mirrored).toBeTruthy();
    expect((mirrored ?? '').length).toBeLessThan(4096);

    // Simulate IndexedDB wipe by Safari while localStorage survives
    await db1.delete();
    const db2 = new GreffDB('greff_test_db');
    const recovered = await loadAppState(db2);
    expect(recovered.prefs.onboarded).toBe(true);
    expect(recovered.prefs.targetScore).toBe(160);
    expect(recovered.prefs.bookmarkParagraphIdx).toBe(4);
    expect(recovered.wordStates.get('obsequious')?.unassistedHits).toBe(1);
    expect(recovered.sceneHistory).toHaveLength(1);
    db2.close();
  });

  it('encodes and decodes a compact <4KB Recovery Code across 80 word states', () => {
    const words = [];
    for (let i = 0; i < 80; i += 1) {
      words.push(createInitialWordState(`word-${i}`, `cluster-${i % 32}`, NOW));
    }

    const code = encodeRecoveryCode({
      v: 1,
      prefs: {
        id: 'singleton',
        onboarded: true,
        targetScore: 158,
        battery1Pct: false,
        theme: 'dark',
        currentActNumber: 2,
        currentSceneId: 'act-02-s01',
        bookmarkParagraphIdx: 3,
        lastActiveAt: NOW,
      },
      words,
      scenes: [
        {
          sceneId: 'act-01-s01',
          actId: 'act-01',
          globalIndex: 0,
          completedAt: NOW,
          ignitedWordIds: ['word-0', 'word-1'],
          echoedWordIds: ['word-2'],
        },
      ],
    });

    expect(code.startsWith('GREFF1:')).toBe(true);
    expect(code.length).toBeLessThan(4096);

    const decoded = decodeRecoveryCode(code);
    expect(decoded.prefs.targetScore).toBe(158);
    expect(decoded.words).toHaveLength(80);
    expect(decoded.scenes).toHaveLength(1);
  });

  it('exports and imports JSON backup and rejects malformed input', () => {
    const snapshot = {
      v: 1 as const,
      prefs: {
        id: 'singleton' as const,
        onboarded: true,
        targetScore: 155,
        battery1Pct: true,
        theme: 'light' as const,
        currentActNumber: 1,
        currentSceneId: 'act-01-s01',
        bookmarkParagraphIdx: 1,
        lastActiveAt: NOW,
      },
      words: [createInitialWordState('belie', 'contradiction-masking', NOW)],
      scenes: [],
    };

    const json = exportBackupJson(snapshot);
    const parsed = importBackupJson(json);
    expect(parsed.prefs.battery1Pct).toBe(true);
    expect(parsed.words[0].wordId).toBe('belie');

    expect(() => importBackupJson('{"bad": true}')).toThrow();
    expect(() => decodeRecoveryCode('INVALID_CODE')).toThrow();
  });
});
