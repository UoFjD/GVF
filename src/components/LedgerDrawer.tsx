import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  ClusterMeta,
  ColdProofItem,
  LexiconEntry,
  RecoverySnapshot,
  ThemePreference,
  WordState,
  XRayPassage,
} from '../domain/schema';
import {
  getPoolSize,
  getShorterGreTriage,
  MAX_TARGET_SCORE,
  MIN_TARGET_SCORE,
} from '../domain/triage';
import { isColdProofEligible } from '../engine/fsrsEngine';
import { decodeRecoveryCode, importBackupJson } from '../engine/storage';
import { PronunciationGuide } from './PronunciationGuide';

type LedgerTab = 'territory' | 'cold' | 'xray' | 'backup';

export interface LedgerDrawerProps {
  open: boolean;
  onClose: () => void;
  targetScore: number;
  onChangeTargetScore: (score: number) => void;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  clusters: ClusterMeta[];
  lexicon: LexiconEntry[];
  wordStates: Map<string, WordState>;
  coldProofs: ColdProofItem[];
  xRayPassages: XRayPassage[];
  recoveryCode: string;
  backupJson: string;
  onColdProofPass: (wordId: string) => void;
  onColdProofMiss?: (wordId: string) => void;
  onJumpToScene: (sceneId: string) => void;
  onImportSnapshot: (snapshot: RecoverySnapshot) => Promise<void> | void;
  onLaunchCashOut: () => void;
  canLaunchCashOut: boolean;
}

export function LedgerDrawer({
  open,
  onClose,
  targetScore,
  onChangeTargetScore,
  theme,
  onChangeTheme,
  clusters,
  lexicon,
  wordStates,
  coldProofs,
  xRayPassages,
  recoveryCode,
  backupJson,
  onColdProofPass,
  onColdProofMiss,
  onJumpToScene,
  onImportSnapshot,
  onLaunchCashOut,
  canLaunchCashOut,
}: LedgerDrawerProps) {
  const [tab, setTab] = useState<LedgerTab>('territory');
  const [activeXRayWord, setActiveXRayWord] = useState<{
    wordId: string;
    lemma: string;
    plainGloss: string;
    firstSceneId: string | null;
    firstSceneSentence: string | null;
  } | null>(null);
  const [coldFeedback, setColdFeedback] = useState<Record<string, 'hit' | 'miss'>>({});
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [pasteInput, setPasteInput] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const triage = getShorterGreTriage(targetScore);
  const poolCutoff = getPoolSize(targetScore);

  const { clusterStats, totalWarm, totalColdProofed } = useMemo(() => {
    const stats = new Map<string, { totalInPool: number; warm: number; cold: number }>();
    for (const c of clusters) {
      stats.set(c.clusterId, { totalInPool: 0, warm: 0, cold: 0 });
    }
    for (const entry of lexicon) {
      if (entry.roiRank > poolCutoff) continue;
      const bucket = stats.get(entry.clusterId);
      if (bucket) bucket.totalInPool += 1;
    }

    let warm = 0;
    let cold = 0;
    wordStates.forEach((st) => {
      const bucket = stats.get(st.clusterId);
      const isWarm =
        st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed';
      if (isWarm) {
        warm += 1;
        if (bucket) bucket.warm += 1;
      }
      if (st.coldProofed) {
        cold += 1;
        if (bucket) bucket.cold += 1;
      }
    });

    return { clusterStats: stats, totalWarm: warm, totalColdProofed: cold };
  }, [clusters, lexicon, poolCutoff, wordStates]);

  // Keep cards that were answered in this drawer session visible so feedback is never lost
  const unlockedColdProofs = useMemo(() => {
    return coldProofs.filter((cp) => {
      if (coldFeedback[cp.id]) return true;
      const st = wordStates.get(cp.wordId);
      return st ? isColdProofEligible(st) : false;
    });
  }, [coldProofs, wordStates, coldFeedback]);

  if (!open) return null;

  const handleCopyCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        setCopyStatus('failed');
        return;
      }
      await navigator.clipboard.writeText(recoveryCode);
      setCopyStatus('copied');
      setTimeout(() => setCopyStatus('idle'), 2000);
    } catch {
      setCopyStatus('failed');
    }
  };

  const handleRestoreCode = async () => {
    try {
      const trimmed = pasteInput.trim();
      const snapshot = trimmed.startsWith('{')
        ? importBackupJson(trimmed)
        : decodeRecoveryCode(trimmed);
      await onImportSnapshot(snapshot);
      setImportStatus('Progress restored cleanly.');
      setPasteInput('');
    } catch {
      setImportStatus('That code or JSON could not be read. Check for missing characters.');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([backupJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'greff-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderXRayText = (passage: XRayPassage): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let cursor = 0;

    for (const hl of passage.highlights) {
      if (hl.startOffset > cursor) {
        nodes.push(
          <Fragment key={`${passage.id}-${cursor}`}>
            {passage.text.slice(cursor, hl.startOffset)}
          </Fragment>
        );
      }
      const surface = passage.text.slice(hl.startOffset, hl.endOffset);
      const st = wordStates.get(hl.wordId);
      const isUnlocked =
        st &&
        (st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed');

      if (isUnlocked) {
        nodes.push(
          <button
            key={`${passage.id}-${hl.wordId}-${hl.startOffset}`}
            type="button"
            onClick={() =>
              setActiveXRayWord({
                wordId: hl.wordId,
                lemma: hl.lemma,
                plainGloss: hl.plainGloss,
                firstSceneId: st.firstSceneId,
                firstSceneSentence: st.firstSceneSentence,
              })
            }
            style={{
              background: st.coldProofed ? 'var(--success-soft)' : 'var(--accent-soft)',
              color: st.coldProofed ? 'var(--success-ink)' : 'var(--accent-ink)',
              padding: '0 4px',
              borderRadius: '4px',
              fontWeight: 600,
              borderBottom: '1.5px solid currentColor',
            }}
          >
            {surface}
          </button>
        );
      } else {
        nodes.push(
          <span
            key={`${passage.id}-${hl.wordId}-${hl.startOffset}`}
            style={{ color: 'var(--text-muted)' }}
          >
            {surface}
          </span>
        );
      }

      cursor = hl.endOffset;
    }

    if (cursor < passage.text.length) {
      nodes.push(
        <Fragment key={`${passage.id}-tail`}>{passage.text.slice(cursor)}</Fragment>
      );
    }
    return nodes;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GREFF Ledger"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        background: 'rgba(15, 14, 12, 0.56)',
        display: 'flex',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 'var(--reader-max-w)',
          height: '100dvh',
          background: 'var(--bg-page)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <header
          style={{
            padding: '16px 20px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '22px',
              fontWeight: 500,
            }}
          >
            Ledger
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ledger"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: 'var(--bg-surface)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {/* Segmented control tabs */}
        <div style={{ padding: '0 20px 14px' }}>
          <nav
            role="tablist"
            aria-label="Ledger sections"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '4px',
              padding: '4px',
              borderRadius: '12px',
              background: 'var(--bg-surface)',
            }}
          >
            {(
              [
                ['territory', 'Map'],
                ['cold', 'Cold Proof'],
                ['xray', 'X-Ray'],
                ['backup', 'Backup'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                style={{
                  padding: '8px 4px',
                  borderRadius: '9px',
                  fontSize: '12.5px',
                  fontWeight: tab === id ? 600 : 500,
                  background: tab === id ? 'var(--bg-page)' : 'transparent',
                  color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '4px 20px calc(36px + var(--safe-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {tab === 'territory' && (
            <>
              {/* Clean 2-column summary strip */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '14px',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '26px',
                      fontWeight: 500,
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.1,
                    }}
                  >
                    {totalWarm}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Encountered
                  </div>
                </div>
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '14px',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '26px',
                      fontWeight: 500,
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.1,
                      color: 'var(--success-ink)',
                    }}
                  >
                    {totalColdProofed}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Cold-Proofed
                  </div>
                </div>
              </div>

              {/* Target Score card */}
              <section
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <label htmlFor="ledger-score-slider" style={{ fontSize: '13px', fontWeight: 600 }}>
                    Target Verbal Score
                  </label>
                  <span
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '26px',
                      fontWeight: 500,
                      color: 'var(--accent-ink)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {triage.score}
                  </span>
                </div>
                <input
                  id="ledger-score-slider"
                  aria-label="Target Verbal Score"
                  type="range"
                  min={MIN_TARGET_SCORE}
                  max={MAX_TARGET_SCORE}
                  step={1}
                  value={triage.score}
                  onChange={(e) => onChangeTargetScore(Number(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                />
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '12px',
                    paddingTop: '4px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {triage.questionsNeeded} of 27
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Questions needed
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {triage.poolSize.toLocaleString()} words
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Active pool next scene
                    </div>
                  </div>
                </div>
              </section>

              {/* Theme selector */}
              <section
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  Appearance
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {(
                    [
                      ['system', 'System', Monitor],
                      ['light', 'Light', Sun],
                      ['dark', 'Dark', Moon],
                    ] as const
                  ).map(([val, label, Icon]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={theme === val}
                      onClick={() => onChangeTheme(val)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        background: theme === val ? 'var(--bg-page)' : 'transparent',
                        color: theme === val ? 'var(--text-primary)' : 'var(--text-muted)',
                        fontWeight: theme === val ? 600 : 400,
                      }}
                    >
                      <Icon size={13} strokeWidth={1.6} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </section>

              {canLaunchCashOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLaunchCashOut();
                  }}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'var(--bg-surface)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '14px',
                    fontWeight: 500,
                  }}
                >
                  <span>Try an optional GRE Cash-Out blank</span>
                  <ArrowRight size={15} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                </button>
              )}

              <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <h3 style={{ margin: 0, fontSize: '13.5px', fontWeight: 600 }}>
                    32 Semantic Territories
                  </h3>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Progress never decays
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '8px',
                  }}
                >
                  {clusters.map((cluster) => {
                    const st = clusterStats.get(cluster.clusterId) ?? {
                      totalInPool: 0,
                      warm: 0,
                      cold: 0,
                    };
                    const denom = Math.max(1, st.totalInPool);
                    const warmPct = Math.min(100, Math.round((st.warm / denom) * 100));
                    const coldPct = Math.min(100, Math.round((st.cold / denom) * 100));

                    return (
                      <div
                        key={cluster.clusterId}
                        data-testid="cluster-tile"
                        style={{
                          padding: '11px 12px',
                          borderRadius: '11px',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '7px',
                        }}
                      >
                        <div style={{ fontSize: '12.5px', fontWeight: 500, lineHeight: 1.3 }}>
                          {cluster.name}
                        </div>
                        <div
                          style={{
                            height: '4px',
                            borderRadius: '999px',
                            background: 'var(--bg-elevated)',
                            overflow: 'hidden',
                            position: 'relative',
                          }}
                        >
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: `${warmPct}%`,
                              background: 'var(--accent)',
                              opacity: 0.5,
                            }}
                          />
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: `${coldPct}%`,
                              background: 'var(--success-ink)',
                            }}
                          />
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '11px',
                            color: 'var(--text-muted)',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <span>{st.warm} warm</span>
                          <span>{st.cold} proofed</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'cold' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Once a word holds up across multiple unassisted reads, a dry academic
                sentence unlocks here. Clear it once to stamp a permanent{' '}
                <strong>Cold-Proofed</strong> receipt.
              </p>

              {unlockedColdProofs.length === 0 ? (
                <div
                  style={{
                    padding: '22px 18px',
                    borderRadius: '14px',
                    background: 'var(--bg-surface)',
                    fontSize: '13.5px',
                    color: 'var(--text-muted)',
                    lineHeight: 1.6,
                  }}
                >
                  Keep reading Monte Cristo. Words automatically unlock Cold Proof checks
                  here once they cross 5-day memory stability with at least two clean
                  reads.
                </div>
              ) : (
                unlockedColdProofs.map((cp) => {
                  const fb = coldFeedback[cp.id];
                  return (
                    <div
                      key={cp.id}
                      style={{
                        padding: '18px',
                        borderRadius: '14px',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <ShieldCheck size={14} strokeWidth={1.6} />
                          <span>Cold ETS Register</span>
                        </span>
                        <PronunciationGuide guide={cp.stressGuide} />
                      </div>

                      <p
                        style={{
                          margin: 0,
                          fontFamily: 'var(--font-serif)',
                          fontSize: '17px',
                          lineHeight: 1.65,
                        }}
                      >
                        {cp.sentence}
                      </p>

                      <p style={{ margin: 0, fontSize: '13.5px', fontWeight: 500 }}>
                        {cp.promptText}
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                        {cp.chips.map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            disabled={Boolean(fb)}
                            onClick={() => {
                              if (fb) return;
                              if (chip.isCorrect) {
                                setColdFeedback((prev) => ({ ...prev, [cp.id]: 'hit' }));
                                onColdProofPass(cp.wordId);
                              } else {
                                setColdFeedback((prev) => ({ ...prev, [cp.id]: 'miss' }));
                                onColdProofMiss?.(cp.wordId);
                              }
                            }}
                            style={{
                              minHeight: '44px',
                              padding: '10px 13px',
                              borderRadius: '10px',
                              background: 'var(--bg-chip)',
                              textAlign: 'left',
                              fontSize: '14px',
                              opacity: fb ? 0.6 : 1,
                            }}
                          >
                            {chip.text}
                          </button>
                        ))}
                      </div>

                      {fb && (
                        <p
                          style={{
                            margin: 0,
                            padding: '10px 12px',
                            borderRadius: '10px',
                            fontSize: '13px',
                            lineHeight: 1.5,
                            background:
                              fb === 'hit' ? 'var(--success-soft)' : 'var(--mask-soft)',
                            color:
                              fb === 'hit' ? 'var(--success-ink)' : 'var(--mask-ink)',
                          }}
                        >
                          {fb === 'hit' ? 'Cold-Proofed stamped. ' : 'Mask Off: '}
                          {cp.explanation}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          )}

          {tab === 'xray' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Real GRE-register academic prose. Every word you have met in Monte Cristo
                lights up clear—tap any lit word to revisit the scene where you met it.
              </p>

              {activeXRayWord && (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '16px' }}>
                      {activeXRayWord.lemma}
                    </strong>
                    <button
                      type="button"
                      onClick={() => setActiveXRayWord(null)}
                      aria-label="Close X-Ray word"
                    >
                      <X size={14} strokeWidth={1.6} />
                    </button>
                  </div>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {activeXRayWord.plainGloss}
                  </span>
                  {activeXRayWord.firstSceneSentence && (
                    <p
                      style={{
                        margin: 0,
                        fontFamily: 'var(--font-serif)',
                        fontSize: '14.5px',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      &ldquo;{activeXRayWord.firstSceneSentence}&rdquo;
                    </p>
                  )}
                  {activeXRayWord.firstSceneId && (
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToScene(activeXRayWord.firstSceneId!);
                        onClose();
                      }}
                      style={{
                        alignSelf: 'flex-start',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '7px 12px',
                        borderRadius: '9px',
                        background: 'var(--accent)',
                        color: 'var(--bg-page)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                      }}
                    >
                      <span>Revisit scene</span>
                      <ArrowRight size={13} strokeWidth={1.6} />
                    </button>
                  )}
                </div>
              )}

              {xRayPassages.map((passage) => (
                <article
                  key={passage.id}
                  style={{
                    padding: '18px',
                    borderRadius: '14px',
                    background: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      fontWeight: 600,
                    }}
                  >
                    {passage.registerLabel}
                  </span>
                  <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '17px', fontWeight: 500 }}>
                    {passage.title}
                  </h4>
                  <p
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-serif)',
                      fontSize: '16.5px',
                      lineHeight: 1.72,
                    }}
                  >
                    {renderXRayText(passage)}
                  </p>
                </article>
              ))}
            </section>
          )}

          {tab === 'backup' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  padding: '15px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  gap: '10px',
                  alignItems: 'flex-start',
                }}
              >
                <Smartphone
                  size={17}
                  strokeWidth={1.6}
                  style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }}
                />
                <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                  <strong>Keep your progress permanent on iOS:</strong> tap Safari&apos;s
                  Share icon and choose <strong>Add to Home Screen</strong> so iOS never
                  evicts local storage after 7 idle days.
                </p>
              </div>

              <div
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
                  Portable Recovery Code
                </h4>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyCode();
                    }}
                    style={{
                      flex: 1,
                      minHeight: '42px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'var(--accent)',
                      color: 'var(--bg-page)',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    {copyStatus === 'copied' ? (
                      <Check size={15} strokeWidth={1.7} />
                    ) : (
                      <Copy size={15} strokeWidth={1.6} />
                    )}
                    <span>
                      {copyStatus === 'copied'
                        ? 'Copied'
                        : copyStatus === 'failed'
                          ? 'Clipboard unavailable'
                          : 'Copy Recovery Code'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'var(--bg-chip)',
                      fontSize: '13px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Download size={14} strokeWidth={1.6} />
                    <span>JSON</span>
                  </button>
                </div>

                <textarea
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  placeholder="Paste GREFF1:... recovery code or backup JSON here"
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '12.5px',
                    fontFamily: 'var(--font-mono)',
                    resize: 'vertical',
                  }}
                />

                <button
                  type="button"
                  disabled={!pasteInput.trim()}
                  onClick={() => {
                    void handleRestoreCode();
                  }}
                  style={{
                    minHeight: '42px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'var(--bg-chip)',
                    fontSize: '13.5px',
                    fontWeight: 500,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    opacity: pasteInput.trim() ? 1 : 0.45,
                  }}
                >
                  <Upload size={14} strokeWidth={1.6} />
                  <span>Restore code</span>
                </button>

                {importStatus && (
                  <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--accent-ink)' }}>
                    {importStatus}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
