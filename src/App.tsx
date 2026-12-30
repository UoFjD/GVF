import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActPack,
  RecoverySnapshot,
  SceneHistoryEntry,
  ScenePack,
  ThemePreference,
  UserPrefs,
  WordState,
} from './domain/schema';
import {
  applyKnowItRetire,
  applyLuckyGuessUndo,
  createInitialWordState,
  recordColdProofMiss,
  recordColdProofPass,
  recordEchoGlidePass,
  recordEchoPeek,
  recordIgnitionOutcome,
  recordInlineRecallOutcome,
} from './engine/fsrsEngine';
import {
  loadActPack,
  loadCorePacks,
  type CorePacks,
} from './engine/packLoader';
import {
  defaultDb,
  encodeRecoveryCode,
  loadAppState,
  recordSceneCompleted,
  requestPersistentStorage,
  restoreSnapshotIntoDb,
  savePrefs,
  saveWordState,
  saveWordStatesBatch,
} from './engine/storage';
import {
  resolveSceneOverlay,
  type ResolvedScene,
} from './engine/streamDirector';
import { Onboarding } from './components/Onboarding';
import { TopBar } from './components/TopBar';
import { ReaderView, type InlineRecallResolutionPayload } from './components/ReaderView';
import { BreathingLanding } from './components/BreathingLanding';
import { CashOutCard } from './components/CashOutCard';
import { LedgerDrawer } from './components/LedgerDrawer';
import type { IgnitionResolutionPayload } from './components/IgnitionCard';

const RECAP_IDLE_THRESHOLD_MS = 48 * 3600_000;
const THEME_ORDER: ThemePreference[] = ['system', 'light', 'dark'];

function applyThemeToDocument(theme: ThemePreference): void {
  const root = document.documentElement;
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme);
  }
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [corePacks, setCorePacks] = useState<CorePacks | null>(null);
  const [currentAct, setCurrentAct] = useState<ActPack | null>(null);

  const [prefs, setPrefs] = useState<UserPrefs | null>(null);
  const [wordStates, setWordStates] = useState<Map<string, WordState>>(
    () => new Map()
  );
  const [sceneHistory, setSceneHistory] = useState<SceneHistoryEntry[]>([]);

  const [showRecapBanner, setShowRecapBanner] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [cashOutPending, setCashOutPending] = useState<{
    nextActLabel: string;
    onDone: () => void;
  } | null>(null);

  // Per-scene ephemeral tracking
  const beforeHitMapRef = useRef<Map<string, WordState>>(new Map());
  const peekedEchoIdsRef = useRef<Set<string>>(new Set());
  const ignitedInSceneRef = useRef<Set<string>>(new Set());
  const advancingRef = useRef(false);
  const [resolvedScene, setResolvedScene] = useState<ResolvedScene | null>(null);
  const [sceneSessionKey, setSceneSessionKey] = useState(0);

  // Boot: load local state + static packs
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [loaded, packs] = await Promise.all([
          loadAppState(defaultDb),
          loadCorePacks(),
        ]);
        if (cancelled) return;

        const now = Date.now();
        const idleMs = now - loaded.prefs.lastActiveAt;
        if (loaded.prefs.onboarded && idleMs > RECAP_IDLE_THRESHOLD_MS) {
          setShowRecapBanner(true);
        }

        const act = await loadActPack(packs.manifest, loaded.prefs.currentActNumber);
        if (cancelled) return;

        const touchedPrefs: UserPrefs = {
          ...loaded.prefs,
          lastActiveAt: now,
        };
        applyThemeToDocument(touchedPrefs.theme);
        setCorePacks(packs);
        setCurrentAct(act);
        setPrefs(touchedPrefs);
        setWordStates(loaded.wordStates);
        setSceneHistory(loaded.sceneHistory);
        setLoading(false);

        if (touchedPrefs.onboarded) {
          void savePrefs(defaultDb, touchedPrefs);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load GVF');
          setLoading(false);
        }
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentScenePack: ScenePack | null = useMemo(() => {
    if (!currentAct || !prefs) return null;
    return (
      currentAct.scenes.find((s) => s.sceneId === prefs.currentSceneId) ??
      currentAct.scenes[0] ??
      null
    );
  }, [currentAct, prefs?.currentSceneId]);

  // Compute previous scene (for 1-tap / swipe-right accidental-advance recovery)
  const previousSceneInfo = useMemo(() => {
    if (!corePacks || !currentAct || !currentScenePack) return null;
    const idx = currentAct.scenes.findIndex(
      (s) => s.sceneId === currentScenePack.sceneId
    );
    if (idx > 0) {
      const prev = currentAct.scenes[idx - 1];
      return { sceneId: prev.sceneId, title: prev.title };
    }
    const prevActMeta = corePacks.manifest.acts.find(
      (a) => a.actNumber === currentAct.actNumber - 1
    );
    if (prevActMeta && prevActMeta.sceneIds.length > 0) {
      return {
        sceneId: prevActMeta.sceneIds[prevActMeta.sceneIds.length - 1],
        title: prevActMeta.title,
      };
    }
    return null;
  }, [corePacks, currentAct, currentScenePack]);

  const scenesInCurrentAct = useMemo(() => {
    if (!currentAct) return [];
    return currentAct.scenes.map((s) => ({
      sceneId: s.sceneId,
      sceneNumber: s.sceneNumber,
      title: s.title,
    }));
  }, [currentAct]);

  const actsInBook = useMemo(() => {
    if (!corePacks) return [];
    return corePacks.manifest.acts
      .filter((a) => a.sceneIds.length > 0)
      .map((a) => ({
        actNumber: a.actNumber,
        title: a.title,
        firstSceneId: a.sceneIds[0],
      }));
  }, [corePacks]);
  // Compute honest nextSceneTitle based on whether the next scene/Act is actually compiled in manifest
  const effectiveNextSceneTitle = useMemo(() => {
    if (!corePacks || !currentAct || !currentScenePack) return null;
    const idx = currentAct.scenes.findIndex(
      (s) => s.sceneId === currentScenePack.sceneId
    );
    const nextInAct = currentAct.scenes[idx + 1];
    if (nextInAct) return nextInAct.title;
    const nextActMeta = corePacks.manifest.acts.find(
      (a) => a.actNumber === currentAct.actNumber + 1
    );
    return nextActMeta ? nextActMeta.title : null;
  }, [corePacks, currentAct, currentScenePack]);

  const upcomingWordIds = useMemo(() => {
    const ids = new Set<string>();
    if (!currentAct || !currentScenePack) return ids;
    const idx = currentAct.scenes.findIndex(
      (s) => s.sceneId === currentScenePack.sceneId
    );
    const nextScenes = currentAct.scenes.slice(idx + 1, idx + 3);
    for (const sc of nextScenes) {
      for (const p of sc.paragraphs) {
        for (const sl of p.slots) {
          ids.add(sl.wordId);
        }
      }
    }
    return ids;
  }, [currentAct, currentScenePack]);

  // Freeze scene lattice resolution once per scene entry (never wipe refs mid-scene)
  useEffect(() => {
    if (!currentScenePack || !prefs) return;
    beforeHitMapRef.current.clear();
    peekedEchoIdsRef.current.clear();
    ignitedInSceneRef.current.clear();
    advancingRef.current = false;

    const resolved = resolveSceneOverlay({
      scene: currentScenePack,
      targetScore: prefs.targetScore,
      battery1Pct: prefs.battery1Pct,
      wordStates,
      upcomingWordIds,
    });
    setResolvedScene(resolved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScenePack?.sceneId, sceneSessionKey]);

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => {
      if (!prev) return prev;
      const next: UserPrefs = {
        ...prev,
        ...patch,
        lastActiveAt: Date.now(),
      };
      if (patch.theme) {
        applyThemeToDocument(patch.theme);
      }
      void savePrefs(defaultDb, next);
      return next;
    });
  }, []);

  // Toggle 1% Mode in-place on unresolved slots without wiping ephemeral scene refs
  const handleToggleBattery1Pct = useCallback(() => {
    if (!prefs) return;
    const nextBattery = !prefs.battery1Pct;
    updatePrefs({ battery1Pct: nextBattery });

    if (nextBattery) {
      setResolvedScene((prev) => {
        if (!prev) return prev;
        const mapSlot = (rs: ResolvedScene['allSlots'][number]) => {
          if (
            (rs.mode === 'ignition_warm1' ||
              rs.mode === 'ignition_warm2' ||
              rs.mode === 'inline_recall') &&
            !ignitedInSceneRef.current.has(rs.slot.wordId)
          ) {
            return { ...rs, mode: 'prime' as const };
          }
          return rs;
        };
        const paragraphs = prev.paragraphs.map((rp) => ({
          ...rp,
          slots: rp.slots.map(mapSlot),
        }));
        const allSlots = paragraphs.flatMap((p) => p.slots);
        return {
          ...prev,
          paragraphs,
          allSlots,
          ignitionSlots: allSlots.filter(
            (s) => s.mode === 'ignition_warm1' || s.mode === 'ignition_warm2'
          ),
          inlineRecallSlots: allSlots.filter((s) => s.mode === 'inline_recall'),
          primeSlots: allSlots.filter((s) => s.mode === 'prime'),
          echoSlots: allSlots.filter((s) => s.mode === 'echo'),
        };
      });
    }
  }, [prefs, updatePrefs]);

  const handleEnterMarseille = useCallback(() => {
    updatePrefs({ onboarded: true });
    void requestPersistentStorage();
  }, [updatePrefs]);

  const handleCycleTheme = useCallback(() => {
    if (!prefs) return;
    const idx = THEME_ORDER.indexOf(prefs.theme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    updatePrefs({ theme: next });
  }, [prefs, updatePrefs]);

  const handleIgnitionResolved = useCallback(
    (payload: IgnitionResolutionPayload) => {
      if (!currentScenePack) return;
      ignitedInSceneRef.current.add(payload.wordId);

      setWordStates((prev) => {
        const next = new Map(prev);
        const existing =
          next.get(payload.wordId) ??
          createInitialWordState(payload.wordId, payload.clusterId);
        beforeHitMapRef.current.set(payload.wordId, existing);

        const res = recordIgnitionOutcome(existing, {
          outcome: payload.outcome,
          mode: payload.mode,
          latencyMs: payload.latencyMs,
          assisted: payload.assisted,
          sceneId: currentScenePack.sceneId,
          sceneIndex: currentScenePack.globalIndex,
          sentence: payload.sentence,
        });
        next.set(payload.wordId, res.state);
        void saveWordState(defaultDb, res.state);
        return next;
      });
    },
    [currentScenePack]
  );

  const handleInlineRecallResolved = useCallback(
    (payload: InlineRecallResolutionPayload) => {
      if (!currentScenePack) return;
      ignitedInSceneRef.current.add(payload.wordId);

      setWordStates((prev) => {
        const next = new Map(prev);
        const existing =
          next.get(payload.wordId) ??
          createInitialWordState(payload.wordId, payload.clusterId);
        const updated = recordInlineRecallOutcome(existing, {
          outcome: payload.outcome,
          sceneId: currentScenePack.sceneId,
          sceneIndex: currentScenePack.globalIndex,
          sentence: payload.sentence,
        });
        next.set(payload.wordId, updated);
        void saveWordState(defaultDb, updated);
        return next;
      });
    },
    [currentScenePack]
  );

  const handleLuckyGuessUndo = useCallback(
    (wordId: string) => {
      if (!currentScenePack) return;
      setWordStates((prev) => {
        const afterHit = prev.get(wordId);
        const beforeHit = beforeHitMapRef.current.get(wordId);
        if (!afterHit || !beforeHit) return prev;

        const undone = applyLuckyGuessUndo(
          afterHit,
          beforeHit,
          currentScenePack.globalIndex
        );
        const next = new Map(prev);
        next.set(wordId, undone);
        void saveWordState(defaultDb, undone);
        return next;
      });
    },
    [currentScenePack]
  );

  const handleKnowIt = useCallback((wordId: string) => {
    setWordStates((prev) => {
      const existing = prev.get(wordId);
      if (!existing) return prev;
      const retired = applyKnowItRetire(existing);
      const next = new Map(prev);
      next.set(wordId, retired);
      void saveWordState(defaultDb, retired);
      return next;
    });
  }, []);

  const handleEchoPeek = useCallback((wordId: string) => {
    peekedEchoIdsRef.current.add(wordId);
    setWordStates((prev) => {
      const existing = prev.get(wordId);
      if (!existing) return prev;
      const peeked = recordEchoPeek(existing);
      const next = new Map(prev);
      next.set(wordId, peeked);
      void saveWordState(defaultDb, peeked);
      return next;
    });
  }, []);

  const handleColdProofPass = useCallback((wordId: string) => {
    setWordStates((prev) => {
      const existing = prev.get(wordId);
      if (!existing) return prev;
      const proofed = recordColdProofPass(existing);
      const next = new Map(prev);
      next.set(wordId, proofed);
      void saveWordState(defaultDb, proofed);
      return next;
    });
  }, []);

  const handleColdProofMiss = useCallback((wordId: string) => {
    setWordStates((prev) => {
      const existing = prev.get(wordId);
      if (!existing) return prev;
      const missed = recordColdProofMiss(existing);
      const next = new Map(prev);
      next.set(wordId, missed);
      void saveWordState(defaultDb, missed);
      return next;
    });
  }, []);

  const handleBookmarkParagraph = useCallback((paragraphIdx: number) => {
    setPrefs((prev) => {
      if (!prev || prev.bookmarkParagraphIdx === paragraphIdx) return prev;
      const next = { ...prev, bookmarkParagraphIdx: paragraphIdx };
      void savePrefs(defaultDb, next);
      return next;
    });
  }, []);

  const jumpToScene = useCallback(
    async (sceneId: string) => {
      if (!corePacks) return;
      const targetActMeta = corePacks.manifest.acts.find((a) =>
        a.sceneIds.includes(sceneId)
      );
      if (!targetActMeta) return;
      const act = await loadActPack(corePacks.manifest, targetActMeta.actNumber);
      setCurrentAct(act);
      updatePrefs({
        currentActNumber: act.actNumber,
        currentSceneId: sceneId,
        bookmarkParagraphIdx: 0,
      });
      setSceneSessionKey((k) => k + 1);
      window.scrollTo?.(0, 0);
    },
    [corePacks, updatePrefs]
  );

  const handleAdvanceScene = useCallback(async () => {
    if (
      advancingRef.current ||
      !corePacks ||
      !currentAct ||
      !currentScenePack ||
      !resolvedScene ||
      !prefs
    ) {
      return;
    }
    advancingRef.current = true;

    try {
      const batchUpdates: WordState[] = [];
      const nextWords = new Map(wordStates);
      const echoedWordIds: string[] = [];

      for (const rs of resolvedScene.echoSlots) {
        if (peekedEchoIdsRef.current.has(rs.slot.wordId)) continue;
        const existing = nextWords.get(rs.slot.wordId);
        if (!existing) continue;
        const bumped = recordEchoGlidePass(existing);
        nextWords.set(rs.slot.wordId, bumped);
        batchUpdates.push(bumped);
        echoedWordIds.push(rs.slot.wordId);
      }

      for (const rs of resolvedScene.primeSlots) {
        const existing = nextWords.get(rs.slot.wordId);
        if (!existing) {
          const primed: WordState = {
            ...createInitialWordState(rs.slot.wordId, rs.slot.clusterId),
            tier: 'primed',
          };
          nextWords.set(rs.slot.wordId, primed);
          batchUpdates.push(primed);
        }
      }

      setWordStates(nextWords);
      await saveWordStatesBatch(defaultDb, batchUpdates);

      const historyEntry: SceneHistoryEntry = {
        sceneId: currentScenePack.sceneId,
        actId: currentScenePack.actId,
        globalIndex: currentScenePack.globalIndex,
        completedAt: Date.now(),
        ignitedWordIds: [...ignitedInSceneRef.current],
        echoedWordIds: [...new Set(echoedWordIds)],
      };
      await recordSceneCompleted(defaultDb, historyEntry);
      setSceneHistory((prev) => [
        ...prev.filter((h) => h.sceneId !== historyEntry.sceneId),
        historyEntry,
      ]);

      const currentIdx = currentAct.scenes.findIndex(
        (s) => s.sceneId === currentScenePack.sceneId
      );
      const nextInAct = currentAct.scenes[currentIdx + 1];

      if (nextInAct) {
        updatePrefs({
          currentSceneId: nextInAct.sceneId,
          bookmarkParagraphIdx: 0,
        });
        setShowRecapBanner(false);
        window.scrollTo?.(0, 0);
        return;
      }

      const nextActMeta = corePacks.manifest.acts.find(
        (a) => a.actNumber === currentAct.actNumber + 1
      );
      const encounteredCount = [...nextWords.values()].filter(
        (w) => w.tier === 'warm_1' || w.tier === 'warm_2' || w.tier === 'cold_proofed'
      ).length;

      const proceedToNextAct = async () => {
        setCashOutPending(null);
        if (nextActMeta) {
          const nextAct = await loadActPack(corePacks.manifest, nextActMeta.actNumber);
          setCurrentAct(nextAct);
          updatePrefs({
            currentActNumber: nextAct.actNumber,
            currentSceneId: nextAct.scenes[0].sceneId,
            bookmarkParagraphIdx: 0,
          });
          window.scrollTo?.(0, 0);
        } else {
          setLedgerOpen(true);
        }
      };

      if (encounteredCount >= 12 && corePacks.extras.cashOuts.length > 0) {
        setCashOutPending({
          nextActLabel: nextActMeta ? nextActMeta.title : 'Ledger',
          onDone: () => {
            void proceedToNextAct();
          },
        });
        window.scrollTo?.(0, 0);
      } else {
        await proceedToNextAct();
      }
    } finally {
      advancingRef.current = false;
    }
  }, [
    corePacks,
    currentAct,
    currentScenePack,
    prefs,
    resolvedScene,
    updatePrefs,
    wordStates,
  ]);

  const handleImportSnapshot = useCallback(
    async (snapshot: RecoverySnapshot) => {
      const restored = await restoreSnapshotIntoDb(defaultDb, snapshot);
      applyThemeToDocument(restored.prefs.theme);
      setPrefs(restored.prefs);
      setWordStates(restored.wordStates);
      setSceneHistory(restored.sceneHistory);
      if (corePacks) {
        const act = await loadActPack(
          corePacks.manifest,
          restored.prefs.currentActNumber
        );
        setCurrentAct(act);
      }
      setSceneSessionKey((k) => k + 1);
    },
    [corePacks]
  );

  const recoveryCode = useMemo(() => {
    if (!prefs) return '';
    const snapshot: RecoverySnapshot = {
      v: 2,
      prefs,
      words: [...wordStates.values()],
      scenes: sceneHistory,
    };
    return encodeRecoveryCode(snapshot);
  }, [prefs, sceneHistory, wordStates]);

  const encounteredCount = useMemo(() => {
    let n = 0;
    wordStates.forEach((w) => {
      if (w.tier === 'warm_1' || w.tier === 'warm_2' || w.tier === 'cold_proofed') {
        n += 1;
      }
    });
    return n;
  }, [wordStates]);

  const sceneProgressPct = useMemo(() => {
    if (!currentScenePack || !prefs) return 0;
    const total = Math.max(1, currentScenePack.paragraphs.length - 1);
    return Math.round((prefs.bookmarkParagraphIdx / total) * 100);
  }, [currentScenePack, prefs]);

  if (loading || !prefs || !corePacks) {
    return (
      <main
        className="app-shell"
        style={{ justifyContent: 'center', alignItems: 'center', padding: '24px' }}
      >
        <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
          {loadError ?? 'Opening Marseille, 1815...'}
        </p>
      </main>
    );
  }

  if (!prefs.onboarded) {
    return (
      <Onboarding
        targetScore={prefs.targetScore}
        onChangeTargetScore={(score) => updatePrefs({ targetScore: score })}
        onEnter={handleEnterMarseille}
      />
    );
  }

  if (cashOutPending) {
    return (
      <CashOutCard
        nextActLabel={cashOutPending.nextActLabel}
        preferredActId={currentAct?.actId}
        items={corePacks.extras.cashOuts}
        wordStates={wordStates}
        onContinue={cashOutPending.onDone}
      />
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        targetScore={prefs.targetScore}
        sceneLabel={
          currentScenePack
            ? actsInBook.length > 1
              ? `Act ${currentScenePack.actNumber}, Scene ${currentScenePack.sceneNumber}`
              : `Scene ${currentScenePack.sceneNumber}`
            : 'Marseille'
        }
        currentSceneId={currentScenePack?.sceneId}
        currentActNumber={currentScenePack?.actNumber}
        scenesInAct={scenesInCurrentAct}
        acts={actsInBook}
        onSelectScene={(sceneId) => {
          void jumpToScene(sceneId);
        }}
        progressPct={sceneProgressPct}
        battery1Pct={prefs.battery1Pct}
        theme={prefs.theme}
        onOpenLedger={() => setLedgerOpen(true)}
        onToggleBattery1Pct={handleToggleBattery1Pct}
        onCycleTheme={handleCycleTheme}
      />

      {resolvedScene && (
        <ReaderView
          resolvedScene={resolvedScene}
          characters={corePacks.manifest.characters}
          showRecapBanner={showRecapBanner}
          initialBookmarkIdx={prefs.bookmarkParagraphIdx}
          previousSceneTitle={previousSceneInfo?.title ?? null}
          onGoPreviousScene={
            previousSceneInfo
              ? () => {
                  void jumpToScene(previousSceneInfo.sceneId);
                }
              : undefined
          }
          onDismissRecap={() => setShowRecapBanner(false)}
          onIgnitionResolved={handleIgnitionResolved}
          onInlineRecallResolved={handleInlineRecallResolved}
          onLuckyGuessUndo={handleLuckyGuessUndo}
          onKnowIt={handleKnowIt}
          onEchoPeek={handleEchoPeek}
          onBookmarkParagraph={handleBookmarkParagraph}
          breathingSlot={
            <BreathingLanding
              wellnessCue={resolvedScene.scene.wellnessCue}
              nextSceneTitle={effectiveNextSceneTitle}
              onAdvance={() => {
                void handleAdvanceScene();
              }}
              onEndReachedAction={() => setLedgerOpen(true)}
            />
          }
        />
      )}

      <LedgerDrawer
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        targetScore={prefs.targetScore}
        onChangeTargetScore={(score) => updatePrefs({ targetScore: score })}
        theme={prefs.theme}
        onChangeTheme={(theme) => updatePrefs({ theme })}
        clusters={corePacks.manifest.clusters}
        lexicon={corePacks.lexicon}
        wordStates={wordStates}
        coldProofs={corePacks.extras.coldProofs}
        xRayPassages={corePacks.extras.xRayPassages}
        recoveryCode={recoveryCode}
        onColdProofPass={handleColdProofPass}
        onColdProofMiss={handleColdProofMiss}
        onJumpToScene={(sceneId) => {
          void jumpToScene(sceneId);
        }}
        onImportSnapshot={handleImportSnapshot}
        onLaunchCashOut={() => {
          setCashOutPending({
            nextActLabel: 'Reading',
            onDone: () => setCashOutPending(null),
          });
        }}
        canLaunchCashOut={
          encounteredCount >= 4 && corePacks.extras.cashOuts.length > 0
        }
      />
    </div>
  );
}
