import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Monitor,
  Moon,
  ShieldCheck,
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
import { clampTargetScore } from '../domain/triage';
import { isColdProofEligible } from '../engine/fsrsEngine';
import { decodeRecoveryCode } from '../engine/storage';
import { PronunciationGuide } from './PronunciationGuide';
import { SemanticConstellationMap } from './SemanticConstellationMap';
import { TubeSlider } from './TubeSlider';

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
  onColdProofPass,
  onColdProofMiss,
  onJumpToScene,
  onImportSnapshot,
  onLaunchCashOut,
  canLaunchCashOut,
}: LedgerDrawerProps) {
  const [tab, setTab] = useState<LedgerTab>('territory');
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [activeXRayWord, setActiveXRayWord] = useState<{
    wordId: string;
    lemma: string;
    plainGloss: string;
    firstSceneId: string | null;
    firstSceneSentence: string | null;
  } | null>(null);
  const [coldFeedback, setColdFeedback] = useState<Record<string, 'hit' | 'miss'>>({});
  const [revealedColdIds, setRevealedColdIds] = useState<Record<string, boolean>>({});
  const [coldVisibleCount, setColdVisibleCount] = useState(12);
  const [xrayVisibleCount, setXrayVisibleCount] = useState(8);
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

  const score = clampTargetScore(targetScore);

  const lexiconByWordId = useMemo(() => {
    const map = new Map<string, LexiconEntry>();
    for (const e of lexicon) map.set(e.wordId, e);
    return map;
  }, [lexicon]);

  const { clusterWords, totalWarm, totalColdProofed, warmingWords } = useMemo(() => {
    const byCluster = new Map<string, { warm: WordState[]; cold: WordState[] }>();
    for (const c of clusters) {
      byCluster.set(c.clusterId, { warm: [], cold: [] });
    }

    let warm = 0;
    let cold = 0;
    const warming: WordState[] = [];

    wordStates.forEach((st) => {
      const bucket = byCluster.get(st.clusterId);
      const isWarm =
        st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed';
      if (isWarm) {
        warm += 1;
        bucket?.warm.push(st);
      }
      if (st.coldProofed) {
        cold += 1;
        bucket?.cold.push(st);
      } else if (isWarm) {
        warming.push(st);
      }
    });

    warming.sort((a, b) => b.card.stability - a.card.stability);

    return {
      clusterWords: byCluster,
      totalWarm: warm,
      totalColdProofed: cold,
      warmingWords: warming,
    };
  }, [clusters, wordStates]);

  const unlockedColdProofs = useMemo(() => {
    return coldProofs.filter((cp) => {
      if (coldFeedback[cp.id]) return true;
      const st = wordStates.get(cp.wordId);
      return st ? isColdProofEligible(st) : false;
    });
  }, [coldProofs, wordStates, coldFeedback]);

  const sortedXRayPassages = useMemo(() => {
    return [...xRayPassages].sort((a, b) => {
      const countUnlocked = (p: XRayPassage) =>
        p.highlights.reduce((acc, hl) => {
          const st = wordStates.get(hl.wordId);
          return (
            acc +
            (st &&
            (st.tier === 'warm_1' ||
              st.tier === 'warm_2' ||
              st.tier === 'cold_proofed')
              ? 1
              : 0)
          );
        }, 0);
      return countUnlocked(b) - countUnlocked(a);
    });
  }, [xRayPassages, wordStates]);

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
      const snapshot = decodeRecoveryCode(pasteInput);
      await onImportSnapshot(snapshot);
      setImportStatus('Restored.');
      setPasteInput('');
    } catch {
      setImportStatus('Could not read that recovery code.');
    }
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
            className="tactile-press"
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
              font: 'inherit',
              lineHeight: 'inherit',
              background: st.coldProofed ? 'var(--success-soft)' : 'var(--accent-soft)',
              color: st.coldProofed ? 'var(--success-ink)' : 'var(--accent-ink)',
              padding: '0 5px',
              borderRadius: '4px',
              fontWeight: 500,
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

  const renderColdSentence = (sentence: string, targetPhrase: string): ReactNode => {
    const idx = sentence.toLowerCase().indexOf(targetPhrase.toLowerCase());
    if (idx < 0) return sentence;
    return (
      <>
        {sentence.slice(0, idx)}
        <span className="slot-ignition-word">
          {sentence.slice(idx, idx + targetPhrase.length)}
        </span>
        {sentence.slice(idx + targetPhrase.length)}
      </>
    );
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="GVF Ledger"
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
        className="sheet-panel"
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
            padding: 'calc(16px + var(--safe-top)) 20px 12px',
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
            className="tactile-press"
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

        <div style={{ padding: '0 20px 14px' }}>
          {(() => {
            const tabs = [
              ['territory', 'Map'],
              ['cold', 'Cold Proof'],
              ['xray', 'X-Ray'],
              ['backup', 'Backup'],
            ] as const;
            const activeTabIdx = Math.max(
              0,
              tabs.findIndex(([id]) => id === tab)
            );
            return (
              <nav
                role="tablist"
                aria-label="Ledger sections"
                style={{
                  position: 'relative',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  padding: '4px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                }}
              >
                <div
                  aria-hidden="true"
                  className="segmented-thumb"
                  style={{
                    position: 'absolute',
                    top: '4px',
                    bottom: '4px',
                    left: '4px',
                    width: 'calc((100% - 8px) / 4)',
                    borderRadius: '9px',
                    background: 'var(--bg-page)',
                    transform: `translateX(${activeTabIdx * 100}%)`,
                    pointerEvents: 'none',
                  }}
                />
                {tabs.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      padding: '8px 4px',
                      borderRadius: '9px',
                      fontSize: '12.5px',
                      fontWeight: tab === id ? 600 : 500,
                      background: 'transparent',
                      color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
                      transition: 'color 160ms ease',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </nav>
            );
          })()}
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '6px 20px calc(36px + var(--safe-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: '22px',
          }}
        >
          {tab === 'territory' && (
            <div
              className="card-reveal"
              style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}
            >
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

              <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <label
                    htmlFor="ledger-score-slider"
                    style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}
                  >
                    Target Verbal
                  </label>
                  <span
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '28px',
                      fontWeight: 500,
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {score}
                  </span>
                </div>
                <TubeSlider
                  id="ledger-score-slider"
                  value={score}
                  onChange={onChangeTargetScore}
                />
              </section>

              <section
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  Appearance
                </span>
                {(() => {
                  const opts = [
                    ['system', 'System', Monitor],
                    ['light', 'Light', Sun],
                    ['dark', 'Dark', Moon],
                  ] as const;
                  const activeThemeIdx = Math.max(
                    0,
                    opts.findIndex(([val]) => val === theme)
                  );
                  return (
                    <div
                      style={{
                        position: 'relative',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        padding: '2px',
                        borderRadius: '9px',
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="segmented-thumb"
                        style={{
                          position: 'absolute',
                          top: '2px',
                          bottom: '2px',
                          left: '2px',
                          width: 'calc((100% - 4px) / 3)',
                          borderRadius: '7px',
                          background: 'var(--bg-page)',
                          transform: `translateX(${activeThemeIdx * 100}%)`,
                          pointerEvents: 'none',
                        }}
                      />
                      {opts.map(([val, label, Icon]) => (
                        <button
                          key={val}
                          type="button"
                          aria-pressed={theme === val}
                          onClick={() => onChangeTheme(val)}
                          style={{
                            position: 'relative',
                            zIndex: 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            padding: '6px 7px',
                            borderRadius: '7px',
                            fontSize: '11.5px',
                            background: 'transparent',
                            color: theme === val ? 'var(--text-primary)' : 'var(--text-muted)',
                            fontWeight: theme === val ? 600 : 400,
                            transition: 'color 160ms ease',
                          }}
                        >
                          <Icon size={13} strokeWidth={1.6} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </section>

              {canLaunchCashOut && (
                <button
                  type="button"
                  className="tactile-press"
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
                  <span>Cash out GRE blanks</span>
                  <ArrowRight size={15} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                </button>
              )}

              {/* Grouped vertical semantic arc diagram */}
              <SemanticConstellationMap
                clusters={clusters}
                clusterWords={clusterWords}
                lexiconByWordId={lexiconByWordId}
                selectedClusterId={selectedClusterId}
                onSelectCluster={setSelectedClusterId}
                totalWarm={totalWarm}
              />
            </div>
          )}

          {tab === 'cold' && (
            <section
              className="card-reveal"
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              {unlockedColdProofs.length > 0 ? (
                <>
                {unlockedColdProofs.slice(0, coldVisibleCount).map((cp) => {
                  const fb = coldFeedback[cp.id];
                  const isRevealed = Boolean(revealedColdIds[cp.id]) || Boolean(fb);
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
                          <span>Cold Proof</span>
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
                        {renderColdSentence(cp.sentence, cp.targetPhrase)}
                      </p>

                      <p style={{ margin: 0, fontSize: '13.5px', fontWeight: 500 }}>
                        {cp.promptText}
                      </p>

                      {!isRevealed ? (
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="tactile-press"
                            onClick={() =>
                              setRevealedColdIds((prev) => ({ ...prev, [cp.id]: true }))
                            }
                            style={{
                              flex: 1,
                              minHeight: '44px',
                              padding: '10px 14px',
                              borderRadius: '10px',
                              background: 'var(--bg-chip)',
                              color: 'var(--text-primary)',
                              fontSize: '14px',
                              fontWeight: 500,
                            }}
                          >
                            Show choices
                          </button>
                          <button
                            type="button"
                            className="tactile-press"
                            onClick={() => {
                              setRevealedColdIds((prev) => ({ ...prev, [cp.id]: true }));
                              setColdFeedback((prev) => ({ ...prev, [cp.id]: 'miss' }));
                              onColdProofMiss?.(cp.wordId);
                            }}
                            style={{
                              minHeight: '44px',
                              padding: '10px 12px',
                              borderRadius: '10px',
                              fontSize: '13px',
                              color: 'var(--text-muted)',
                            }}
                          >
                            Mind blank
                          </button>
                        </div>
                      ) : (
                        <div
                          className="card-reveal"
                          style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}
                        >
                          {cp.chips.map((chip) => (
                            <button
                              key={chip.id}
                              type="button"
                              className="tactile-press"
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
                      )}

                      {fb && (
                        <p
                          className="card-reveal"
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
                })}
                {unlockedColdProofs.length > coldVisibleCount && (
                  <button
                    type="button"
                    className="tactile-press"
                    onClick={() => setColdVisibleCount((n) => n + 12)}
                    style={{
                      padding: '12px 16px',
                      borderRadius: '12px',
                      background: 'var(--bg-surface)',
                      fontSize: '13.5px',
                      fontWeight: 500,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Show more ({unlockedColdProofs.length - coldVisibleCount} remaining)
                  </button>
                )}
                </>
              ) : warmingWords.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <span
                    style={{
                      fontSize: '11.5px',
                      letterSpacing: '0.09em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontWeight: 600,
                    }}
                  >
                    Warming Up
                  </span>
                  {warmingWords.slice(0, 12).map((st) => {
                    const lex = lexiconByWordId.get(st.wordId);
                    const recognized = st.unassistedHits >= 1 ? 1 : 0;
                    const recalled = st.recallHits >= 1 ? 1 : 0;
                    const stageCount = recognized + recalled;
                    return (
                      <div
                        key={st.wordId}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '12px',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontFamily: 'var(--font-serif)',
                              fontSize: '16px',
                              fontWeight: 500,
                            }}
                          >
                            {lex?.lemma ?? st.wordId}
                          </div>
                          {lex && (
                            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                              {lex.primeGloss}
                            </div>
                          )}
                        </div>
                        <div
                          style={{ display: 'flex', gap: '5px' }}
                          aria-label={`${stageCount} of 2 stages`}
                        >
                          {[0, 1].map((dot) => (
                            <span
                              key={dot}
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '999px',
                                background:
                                  dot < stageCount ? 'var(--accent)' : 'var(--bg-elevated)',
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  style={{
                    padding: '40px 16px',
                    textAlign: 'center',
                    fontFamily: 'var(--font-serif)',
                    fontSize: '16px',
                    color: 'var(--text-muted)',
                  }}
                >
                  Nothing ready yet.
                </div>
              )}
            </section>
          )}

          {tab === 'xray' && (
            <section
              className="card-reveal"
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              {activeXRayWord && (
                <div
                  key={activeXRayWord.wordId}
                  className="card-reveal"
                  style={{
                    position: 'sticky',
                    top: 0,
                    zIndex: 4,
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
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
                      className="tactile-press"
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
                      className="tactile-press"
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

              {sortedXRayPassages.slice(0, xrayVisibleCount).map((passage) => (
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
                  <h4
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-serif)',
                      fontSize: '17px',
                      fontWeight: 500,
                    }}
                  >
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
              {sortedXRayPassages.length > xrayVisibleCount && (
                <button
                  type="button"
                  className="tactile-press"
                  onClick={() => setXrayVisibleCount((n) => n + 8)}
                  style={{
                    padding: '12px 16px',
                    borderRadius: '12px',
                    background: 'var(--bg-surface)',
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                  }}
                >
                  Show more passages ({sortedXRayPassages.length - xrayVisibleCount} remaining)
                </button>
              )}
            </section>
          )}

          {tab === 'backup' && (
            <section
              className="card-reveal"
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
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
                <button
                  type="button"
                  className="tactile-press"
                  onClick={() => {
                    void handleCopyCode();
                  }}
                  style={{
                    width: '100%',
                    minHeight: '44px',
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

                <textarea
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  placeholder="Paste recovery code"
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '16px',
                    fontFamily: 'var(--font-mono)',
                    resize: 'vertical',
                  }}
                />

                <button
                  type="button"
                  className="tactile-press"
                  disabled={!pasteInput.trim()}
                  onClick={() => {
                    void handleRestoreCode();
                  }}
                  style={{
                    minHeight: '44px',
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
                  <p
                    key={importStatus}
                    className="card-reveal"
                    style={{ margin: 0, fontSize: '12.5px', color: 'var(--accent-ink)' }}
                  >
                    {importStatus}
                  </p>
                )}
              </div>

              <p
                style={{
                  margin: 0,
                  padding: '0 4px',
                  fontSize: '12px',
                  lineHeight: 1.5,
                  color: 'var(--text-muted)',
                }}
              >
                iOS Safari: Add to Home Screen to keep local storage permanent.
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
