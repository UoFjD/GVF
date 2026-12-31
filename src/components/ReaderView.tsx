import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Check, CheckCheck, RotateCcw, User, X } from 'lucide-react';
import type { CharacterInfo, CandidateSlot } from '../domain/schema';
import type { ResolvedParagraph, ResolvedScene, ResolvedSlot } from '../engine/streamDirector';
import { IgnitionCard, type IgnitionResolutionPayload } from './IgnitionCard';
import { PronunciationGuide } from './PronunciationGuide';

export interface InlineRecallResolutionPayload {
  slotId: string;
  wordId: string;
  clusterId: string;
  outcome: 'got_it' | 'missed_it' | 'already_known';
  sentence: string;
}

export interface ReaderViewProps {
  resolvedScene: ResolvedScene;
  characters: CharacterInfo[];
  showRecapBanner: boolean;
  initialBookmarkIdx?: number;
  transitionDirection?: 'next' | 'prev' | 'jump';
  canSwipeNextScene?: boolean;
  onSwipePreviousScene?: () => void;
  onSwipeNextScene?: () => void;
  onDismissRecap: () => void;
  onIgnitionResolved: (payload: IgnitionResolutionPayload) => void;
  onInlineRecallResolved?: (payload: InlineRecallResolutionPayload) => void;
  onLuckyGuessUndo: (wordId: string) => void;
  onKnowIt: (wordId: string) => void;
  onEchoPeek: (wordId: string) => void;
  onBookmarkParagraph: (paragraphIdx: number) => void;
  breathingSlot: ReactNode;
}

interface ActiveEchoWhisper {
  slot: CandidateSlot;
  paragraphIdx: number;
}

interface ActiveInlineRecall {
  slot: CandidateSlot;
  paragraphIdx: number;
  sentence: string;
}

function renderPlainWithCharacters(
  text: string,
  characters: CharacterInfo[],
  onSelectCharacter: (char: CharacterInfo) => void,
  keyPrefix: string
): ReactNode {
  if (!text || characters.length === 0) return text;

  const aliasToChar = new Map<string, CharacterInfo>();
  const aliases: string[] = [];
  for (const c of characters) {
    for (const alias of c.aliases) {
      if (!aliasToChar.has(alias)) {
        aliasToChar.set(alias, c);
        aliases.push(alias);
      }
    }
  }
  aliases.sort((a, b) => b.length - a.length);
  if (aliases.length === 0) return text;

  const escaped = aliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(?<![\\p{L}\\p{N}])(${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'gu');

  const parts: ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partNum = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const matchedAlias = match[1];
    const char = aliasToChar.get(matchedAlias);
    if (char) {
      parts.push(
        <button
          key={`${keyPrefix}-ch-${partNum++}`}
          type="button"
          className="character-pill"
          onClick={() => onSelectCharacter(char)}
          title={`Who is ${char.name}?`}
        >
          {matchedAlias}
        </button>
      );
    } else {
      parts.push(matchedAlias);
    }
    lastIdx = match.index + matchedAlias.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return parts;
}

export function ReaderView({
  resolvedScene,
  characters,
  showRecapBanner,
  initialBookmarkIdx = 0,
  transitionDirection = 'jump',
  canSwipeNextScene = false,
  onSwipePreviousScene,
  onSwipeNextScene,
  onDismissRecap,
  onIgnitionResolved,
  onInlineRecallResolved,
  onLuckyGuessUndo,
  onKnowIt,
  onEchoPeek,
  onBookmarkParagraph,
  breathingSlot,
}: ReaderViewProps) {
  const [resolvedSlotIds, setResolvedSlotIds] = useState<Set<string>>(() => new Set());
  const [activeEcho, setActiveEcho] = useState<ActiveEchoWhisper | null>(null);
  const [echoExiting, setEchoExiting] = useState(false);
  const [activeInlineRecall, setActiveInlineRecall] = useState<ActiveInlineRecall | null>(null);
  const [inlineRecallExiting, setInlineRecallExiting] = useState(false);
  const [recapExiting, setRecapExiting] = useState(false);
  const [nudgedIgnitionSlotId, setNudgedIgnitionSlotId] = useState<string | null>(null);
  const [inlineRecallResults, setInlineRecallResults] = useState<
    Map<string, 'got_it' | 'missed_it' | 'already_known'>
  >(() => new Map());
  const [retiredEchoIds, setRetiredEchoIds] = useState<Set<string>>(() => new Set());
  const [activeCharacter, setActiveCharacter] = useState<{
    info: CharacterInfo;
    nonce: number;
  } | null>(null);
  const [characterExiting, setCharacterExiting] = useState(false);
  const paraRefs = useRef<Map<number, HTMLElement>>(new Map());
  const ignitionCardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const restoredSceneIdRef = useRef<string | null>(null);
  const pageSwipeRef = useRef<{
    x: number;
    y: number;
    scrollY: number;
    time: number;
    pointerId: number;
    axis: 'undecided' | 'vertical' | 'horizontal';
  } | null>(null);
  const initialVisibleCountRef = useRef<number | null>(null);

  const scrollToIgnitionCard = (slotId: string) => {
    const el = ignitionCardRefs.current.get(slotId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setNudgedIgnitionSlotId(slotId);
  };

  useEffect(() => {
    if (!nudgedIgnitionSlotId) return;
    const t = window.setTimeout(() => setNudgedIgnitionSlotId(null), 540);
    return () => window.clearTimeout(t);
  }, [nudgedIgnitionSlotId]);

  const dismissInlineRecall = () => {
    if (!activeInlineRecall || inlineRecallExiting) return;
    setInlineRecallExiting(true);
  };

  const dismissEcho = () => {
    if (!activeEcho || echoExiting) return;
    setEchoExiting(true);
  };

  useEffect(() => {
    if (!inlineRecallExiting) return;
    const t = window.setTimeout(() => {
      setActiveInlineRecall(null);
      setInlineRecallExiting(false);
    }, 175);
    return () => window.clearTimeout(t);
  }, [inlineRecallExiting]);

  useEffect(() => {
    if (!echoExiting) return;
    const t = window.setTimeout(() => {
      setActiveEcho(null);
      setEchoExiting(false);
    }, 175);
    return () => window.clearTimeout(t);
  }, [echoExiting]);

  useEffect(() => {
    if (!recapExiting) return;
    const t = window.setTimeout(() => {
      setRecapExiting(false);
      onDismissRecap();
    }, 175);
    return () => window.clearTimeout(t);
  }, [recapExiting, onDismissRecap]);

  const handleSelectCharacter = (char: CharacterInfo) => {
    setCharacterExiting(false);
    setActiveCharacter((prev) => ({ info: char, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const handleDismissCharacter = () => {
    setCharacterExiting(true);
  };

  // Auto-dismiss character reminder smoothly after 5s (and unmount cleanly after exit fade)
  useEffect(() => {
    if (!activeCharacter) return;
    if (characterExiting) {
      const unmountTimer = window.setTimeout(() => {
        setActiveCharacter(null);
        setCharacterExiting(false);
      }, 170);
      return () => window.clearTimeout(unmountTimer);
    }
    const autoFadeTimer = window.setTimeout(() => {
      setCharacterExiting(true);
    }, 5000);
    return () => window.clearTimeout(autoFadeTimer);
  }, [activeCharacter, characterExiting]);

  // Industry-standard vertical-first gesture disambiguation (ViewPager2 / NestedScrollableHost pattern):
  // 1) Early axis-lock + hysteresis on pointermove (vertical wins immediately and never switches back)
  // 2) Zero vertical scrollY displacement during touch
  // 3) Distance (>=72px, or >=52px on deliberate flick >=0.45px/ms) + strict angle (|dx| > 2.8*|dy|, |dy| <= 45px)
  // 4) OS left/right edge-back (28px), bottom Home-bar (96px), multi-touch, and text-selection guards
  const handleArticlePointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.isPrimary === false) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest?.(
        'input, textarea, [data-testid="breathing-landing"], [data-testid="breathing-inert-cushion"]'
      )
    ) {
      return;
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
    if (e.clientX < 28 || (vw > 120 && e.clientX > vw - 28)) return;
    if (vh > 200 && e.clientY > vh - 96) return;
    pageSwipeRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      time: Date.now(),
      pointerId: e.pointerId,
      axis: 'undecided',
    };
  };

  const handleArticlePointerMove = (e: PointerEvent<HTMLElement>) => {
    const start = pageSwipeRef.current;
    if (!start || start.pointerId !== e.pointerId || start.axis !== 'undecided') return;

    const absDx = Math.abs(e.clientX - start.x);
    const absDy = Math.abs(e.clientY - start.y);
    const scrollDelta =
      typeof window !== 'undefined' ? Math.abs(window.scrollY - start.scrollY) : 0;

    // Lock axis once movement clears 20px touch slop, using angle ratio rather than a tiny pixel ceiling
    if (scrollDelta >= 40) {
      start.axis = 'vertical';
      return;
    }
    if (Math.hypot(absDx, absDy) >= 20) {
      if (absDx >= absDy * 1.5) {
        start.axis = 'horizontal';
      } else {
        start.axis = 'vertical';
      }
    }
  };

  const handleArticlePointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = pageSwipeRef.current;
    pageSwipeRef.current = null;
    if (!start || start.pointerId !== e.pointerId) return;
    if (start.axis === 'vertical') return;

    const selectedText = typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '';
    if (selectedText && selectedText.trim().length > 0) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const scrollDelta =
      typeof window !== 'undefined' ? Math.abs(window.scrollY - start.scrollY) : 0;
    const dt = Math.max(1, Date.now() - start.time);
    const velocity = absDx / dt; // px/ms

    // Reject only if the page genuinely scrolled a real reading step during the swipe
    if (scrollDelta >= Math.max(48, absDx * 0.5)) return;

    const passesDistance =
      absDx >= 72 || (absDx >= 52 && velocity >= 0.45 && dt <= 240);
    const passesDuration = dt <= 650 || absDx >= 140;
    const passesAngle = absDx > 2.0 * absDy;

    if (!passesDistance || !passesDuration || !passesAngle) return;

    if (dx > 0) {
      onSwipePreviousScene?.();
    } else if (dx < 0 && canSwipeNextScene) {
      onSwipeNextScene?.();
    }
  };

  // Reset per-scene local UI state when scene changes
  useEffect(() => {
    setResolvedSlotIds(new Set());
    setActiveEcho(null);
    setEchoExiting(false);
    setActiveInlineRecall(null);
    setInlineRecallExiting(false);
    setRecapExiting(false);
    setInlineRecallResults(new Map());
    setRetiredEchoIds(new Set());
    setActiveCharacter(null);
    setCharacterExiting(false);
    initialVisibleCountRef.current = null;
  }, [resolvedScene.scene.sceneId]);

  // Restore scroll bookmark ONCE per sceneId (prevents scroll-fighting loop on mobile)
  useEffect(() => {
    const sid = resolvedScene.scene.sceneId;
    if (restoredSceneIdRef.current === sid) return;
    restoredSceneIdRef.current = sid;

    if (initialBookmarkIdx > 0) {
      const el = paraRefs.current.get(initialBookmarkIdx);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
  }, [resolvedScene.scene.sceneId, initialBookmarkIdx]);

  // Track visible paragraph for local scroll bookmarking
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-para-idx'));
            if (!Number.isNaN(idx)) {
              onBookmarkParagraph(idx);
            }
          }
        }
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: 0 }
    );

    paraRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [resolvedScene.scene.sceneId, resolvedSlotIds.size, onBookmarkParagraph]);

  const sceneCharacters = useMemo(() => {
    const allowed = new Set(resolvedScene.scene.charactersInScene);
    const filtered = characters.filter((c) => allowed.has(c.id));
    return filtered.length > 0 ? filtered : characters;
  }, [characters, resolvedScene.scene.charactersInScene]);

  const { visibleParagraphs, allIgnitionsResolved } = useMemo(() => {
    const visible: ResolvedParagraph[] = [];
    let blocked = false;

    for (const rp of resolvedScene.paragraphs) {
      visible.push(rp);
      const unresolvedIgnition = rp.slots.find(
        (s) =>
          (s.mode === 'ignition_warm1' || s.mode === 'ignition_warm2') &&
          !resolvedSlotIds.has(s.slot.slotId)
      );
      if (unresolvedIgnition) {
        blocked = true;
        break;
      }
    }

    return {
      visibleParagraphs: visible,
      allIgnitionsResolved: !blocked,
    };
  }, [resolvedScene.paragraphs, resolvedSlotIds]);

  if (initialVisibleCountRef.current === null) {
    initialVisibleCountRef.current = visibleParagraphs.length;
  }

  const handleIgnitionDone = (payload: IgnitionResolutionPayload) => {
    setResolvedSlotIds((prev) => {
      const next = new Set(prev);
      next.add(payload.slotId);
      return next;
    });
    onIgnitionResolved(payload);
  };

  const renderParagraphSegments = (rp: ResolvedParagraph): ReactNode[] => {
    const { baseText } = rp.paragraph;
    const activeSlots = rp.slots.filter((s) => s.mode !== 'base');
    const nodes: ReactNode[] = [];
    let cursor = 0;

    for (const rs of activeSlots) {
      const { slot, mode } = rs;
      if (slot.startOffset > cursor) {
        nodes.push(
          <Fragment key={`${slot.slotId}-pre`}>
            {renderPlainWithCharacters(
              baseText.slice(cursor, slot.startOffset),
              sceneCharacters,
              handleSelectCharacter,
              `${slot.slotId}-pre`
            )}
          </Fragment>
        );
      }

      if (mode === 'prime') {
        // Floating interlinear gloss: keeps book prose & comma spacing 100% unbroken
        nodes.push(
          <span key={slot.slotId} className="slot-prime-wrap">
            <span className="slot-prime-word">{slot.escalatedPhrase}</span>
            <span className="slot-prime-gloss" aria-label={`Gloss: ${slot.primeGloss}`}>
              {slot.primeGloss}
            </span>
          </span>
        );
      } else if (mode === 'ignition_warm1') {
        const isSolved = resolvedSlotIds.has(slot.slotId);
        nodes.push(
          isSolved ? (
            <span key={slot.slotId} className="slot-ignition-word ink-settle">
              {slot.escalatedPhrase}
            </span>
          ) : (
            <button
              key={slot.slotId}
              type="button"
              className="slot-ignition-word tactile-press"
              onClick={() => scrollToIgnitionCard(slot.slotId)}
              aria-label={`Jump to check for ${slot.escalatedPhrase}`}
            >
              {slot.escalatedPhrase}
            </button>
          )
        );
      } else if (mode === 'ignition_warm2') {
        const isSolved = resolvedSlotIds.has(slot.slotId);
        nodes.push(
          isSolved ? (
            <span key={slot.slotId} className="slot-ignition-word ink-settle">
              {slot.escalatedPhrase}
            </span>
          ) : (
            <button
              key={slot.slotId}
              type="button"
              className="slot-cloze-blank tactile-press"
              onClick={() => scrollToIgnitionCard(slot.slotId)}
              aria-label="Blank to complete"
            >
              {'\u00A0'}
            </button>
          )
        );
      } else if (mode === 'inline_recall') {
        const result = inlineRecallResults.get(slot.slotId);
        const isRevealedHere =
          activeInlineRecall?.slot.slotId === slot.slotId && !inlineRecallExiting;
        if (isRevealedHere || result === 'missed_it') {
          nodes.push(
            <span key={slot.slotId} className="slot-prime-wrap">
              <span className="slot-prime-word ink-settle">{slot.escalatedPhrase}</span>
              <span
                className="slot-prime-gloss gloss-rise"
                aria-label={`Revealed gloss: ${slot.primeGloss}`}
              >
                {slot.primeGloss}
              </span>
            </span>
          );
        } else if (result === 'got_it' || result === 'already_known') {
          nodes.push(
            <span key={slot.slotId} className="slot-inline-recall-resolved ink-settle">
              {slot.escalatedPhrase}
            </span>
          );
        } else {
          nodes.push(
            <button
              key={slot.slotId}
              type="button"
              className="slot-inline-recall-word"
              aria-label={`Reveal meaning of ${slot.escalatedPhrase}`}
              onClick={() => {
                setActiveEcho(null);
                setEchoExiting(false);
                setInlineRecallExiting(false);
                setActiveInlineRecall({
                  slot,
                  paragraphIdx: rp.paragraph.paragraphIdx,
                  sentence: rp.paragraph.baseText,
                });
              }}
            >
              {slot.escalatedPhrase}
            </button>
          );
        }
      } else if (mode === 'echo') {
        nodes.push(
          <button
            key={slot.slotId}
            type="button"
            className="slot-echo-word"
            onClick={() => {
              setActiveInlineRecall(null);
              setInlineRecallExiting(false);
              setEchoExiting(false);
              setActiveEcho({ slot, paragraphIdx: rp.paragraph.paragraphIdx });
              onEchoPeek(slot.wordId);
            }}
          >
            {slot.escalatedPhrase}
          </button>
        );
      }

      cursor = slot.endOffset;
    }

    if (cursor < baseText.length) {
      nodes.push(
        <Fragment key={`p-${rp.paragraph.paragraphIdx}-tail`}>
          {renderPlainWithCharacters(
            baseText.slice(cursor),
            sceneCharacters,
            handleSelectCharacter,
            `p-${rp.paragraph.paragraphIdx}-tail`
          )}
        </Fragment>
      );
    }

    return nodes;
  };

  const enterClass =
    transitionDirection === 'next'
      ? 'scene-enter-next'
      : transitionDirection === 'prev'
        ? 'scene-enter-prev'
        : 'scene-enter';

  return (
    <article
      key={resolvedScene.scene.sceneId}
      className={enterClass}
      onPointerDown={handleArticlePointerDown}
      onPointerMove={handleArticlePointerMove}
      onPointerUp={handleArticlePointerUp}
      onPointerCancel={() => {
        pageSwipeRef.current = null;
      }}
      style={{
        padding: '28px clamp(16px, 5.5vw, 24px) 0',
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        touchAction: 'pan-y',
      }}
    >
      {showRecapBanner && (
        <div
          className={recapExiting ? 'inline-collapse inline-collapse--exiting' : 'inline-collapse'}
          aria-hidden={recapExiting || undefined}
        >
          <div className="inline-collapse-inner">
            <aside
              className="card-reveal"
              aria-label="Story recap"
              style={{
                marginBottom: '24px',
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: 'var(--accent)',
                  }}
                >
                  Previously
                </span>
                <p
                  style={{
                    margin: 0,
                    fontSize: '13.5px',
                    lineHeight: 1.55,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {resolvedScene.scene.recapBlurb}
                </p>
              </div>
              <button
                type="button"
                className="tactile-press"
                onClick={() => setRecapExiting(true)}
                aria-label="Dismiss recap"
                style={{ color: 'var(--text-muted)', padding: '2px' }}
              >
                <X size={15} strokeWidth={1.6} />
              </button>
            </aside>
          </div>
        </div>
      )}

      <header style={{ marginBottom: '26px' }}>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: '26px',
            lineHeight: 1.24,
            fontWeight: 500,
            color: 'var(--text-primary)',
          }}
        >
          {resolvedScene.scene.title}
        </h1>
        <div
          aria-hidden="true"
          style={{
            width: '36px',
            height: '1.5px',
            background: 'var(--accent)',
            opacity: 0.5,
            marginTop: '16px',
          }}
        />
      </header>

      {activeCharacter && (
        <aside
          key={`${activeCharacter.info.id}-${activeCharacter.nonce}`}
          className={characterExiting ? 'card-exit' : 'card-reveal'}
          aria-label={`Character reminder: ${activeCharacter.info.name}`}
          style={{
            position: 'sticky',
            top: 'calc(56px + var(--safe-top))',
            zIndex: 15,
            marginBottom: '18px',
            padding: '13px 15px',
            borderRadius: '12px',
            background: 'var(--bg-elevated)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            <User
              size={16}
              strokeWidth={1.6}
              style={{ color: 'var(--accent)', marginTop: '2px', flexShrink: 0 }}
            />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {activeCharacter.info.name}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '1px' }}>
                {activeCharacter.info.role}
              </div>
              <p
                style={{
                  margin: '5px 0 0',
                  fontSize: '13px',
                  lineHeight: 1.48,
                  color: 'var(--text-secondary)',
                }}
              >
                {activeCharacter.info.oneLineReminder}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="tactile-press"
            onClick={handleDismissCharacter}
            aria-label="Close character reminder"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} strokeWidth={1.6} />
          </button>
        </aside>
      )}

      <div className="novel-prose">
        {visibleParagraphs.map((rp) => {
          const ignitionInPara: ResolvedSlot | undefined = rp.slots.find(
            (s) => s.mode === 'ignition_warm1' || s.mode === 'ignition_warm2'
          );
          const echoWhisperHere =
            activeEcho && activeEcho.paragraphIdx === rp.paragraph.paragraphIdx
              ? activeEcho.slot
              : null;
          const inlineRecallHere =
            activeInlineRecall &&
            activeInlineRecall.paragraphIdx === rp.paragraph.paragraphIdx
              ? activeInlineRecall
              : null;

          const isNewlyUnlocked =
            initialVisibleCountRef.current !== null &&
            rp.paragraph.paragraphIdx >= initialVisibleCountRef.current;

          return (
            <section
              key={rp.paragraph.paragraphIdx}
              className={isNewlyUnlocked ? 'paragraph-unlock' : undefined}
              data-para-idx={rp.paragraph.paragraphIdx}
              ref={(el) => {
                if (el) {
                  paraRefs.current.set(rp.paragraph.paragraphIdx, el);
                } else {
                  paraRefs.current.delete(rp.paragraph.paragraphIdx);
                }
              }}
            >
              <p>{renderParagraphSegments(rp)}</p>

              {inlineRecallHere && (
                <div
                  key={inlineRecallHere.slot.slotId}
                  className={
                    inlineRecallExiting
                      ? 'inline-collapse inline-collapse--exiting'
                      : 'inline-collapse'
                  }
                  aria-hidden={inlineRecallExiting || undefined}
                >
                  <div className="inline-collapse-inner">
                    <aside
                      className="card-reveal"
                      aria-label={`Inline recall for ${inlineRecallHere.slot.lemma}`}
                      style={{
                        margin: '-4px 0 20px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'var(--bg-surface)',
                        fontFamily: 'var(--font-sans)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'space-between',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'baseline',
                              gap: '10px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <strong
                              style={{
                                fontFamily: 'var(--font-serif)',
                                fontSize: '16px',
                                color: 'var(--text-primary)',
                              }}
                            >
                              {inlineRecallHere.slot.escalatedPhrase}
                            </strong>
                            <PronunciationGuide guide={inlineRecallHere.slot.stressGuide} />
                          </div>
                          <span style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
                            {inlineRecallHere.slot.primeGloss} — &ldquo;{inlineRecallHere.slot.rawPhrase}&rdquo;
                          </span>
                        </div>
                        <button
                          type="button"
                          className="tactile-press"
                          onClick={dismissInlineRecall}
                          aria-label="Close inline reveal"
                          style={{ color: 'var(--text-muted)', padding: '2px' }}
                        >
                          <X size={14} strokeWidth={1.6} />
                        </button>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        {(
                          [
                            { outcome: 'got_it', label: 'Got it', Icon: Check, accent: true },
                            { outcome: 'missed_it', label: 'Missed it', Icon: RotateCcw, accent: false },
                            { outcome: 'already_known', label: 'Already known', Icon: CheckCheck, accent: false },
                          ] as const
                        ).map(({ outcome, label, Icon, accent }) => (
                          <button
                            key={outcome}
                            type="button"
                            className="tactile-press"
                            onClick={() => {
                              setInlineRecallResults((prev) => {
                                const next = new Map(prev);
                                next.set(inlineRecallHere.slot.slotId, outcome);
                                return next;
                              });
                              onInlineRecallResolved?.({
                                slotId: inlineRecallHere.slot.slotId,
                                wordId: inlineRecallHere.slot.wordId,
                                clusterId: inlineRecallHere.slot.clusterId,
                                outcome,
                                sentence: inlineRecallHere.sentence,
                              });
                              dismissInlineRecall();
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '7px 11px',
                              borderRadius: '9px',
                              background: accent ? 'var(--accent-soft)' : 'var(--bg-chip)',
                              color: accent ? 'var(--accent-ink)' : 'var(--text-secondary)',
                              fontSize: '12.5px',
                              fontWeight: 500,
                            }}
                          >
                            <Icon size={13} strokeWidth={1.65} />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                    </aside>
                  </div>
                </div>
              )}

              {echoWhisperHere && (
                <div
                  key={echoWhisperHere.slotId}
                  className={
                    echoExiting
                      ? 'inline-collapse inline-collapse--exiting'
                      : 'inline-collapse'
                  }
                  aria-hidden={echoExiting || undefined}
                >
                  <div className="inline-collapse-inner">
                    <aside
                      className="card-reveal"
                      aria-label={`Echo whisper for ${echoWhisperHere.lemma}`}
                      style={{
                        margin: '-4px 0 20px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'var(--bg-surface)',
                        fontFamily: 'var(--font-sans)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                          <strong
                            style={{
                              fontFamily: 'var(--font-serif)',
                              fontSize: '16px',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {echoWhisperHere.escalatedPhrase}
                          </strong>
                          <PronunciationGuide guide={echoWhisperHere.stressGuide} />
                        </div>
                        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                          &ldquo;{echoWhisperHere.rawPhrase}&rdquo;
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <button
                          type="button"
                          className="tactile-press"
                          disabled={retiredEchoIds.has(echoWhisperHere.wordId)}
                          onClick={() => {
                            setRetiredEchoIds((prev) => new Set(prev).add(echoWhisperHere.wordId));
                            onKnowIt(echoWhisperHere.wordId);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '5px 8px',
                            borderRadius: '8px',
                            background: 'var(--bg-chip)',
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Check size={12} strokeWidth={1.7} />
                          <span>
                            {retiredEchoIds.has(echoWhisperHere.wordId)
                              ? 'Retired'
                              : 'Know it'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="tactile-press"
                          onClick={dismissEcho}
                          aria-label="Close echo whisper"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X size={14} strokeWidth={1.6} />
                        </button>
                      </div>
                    </aside>
                  </div>
                </div>
              )}

              {ignitionInPara && (
                <div
                  ref={(el) => {
                    if (el) {
                      ignitionCardRefs.current.set(ignitionInPara.slot.slotId, el);
                    } else {
                      ignitionCardRefs.current.delete(ignitionInPara.slot.slotId);
                    }
                  }}
                  className={
                    nudgedIgnitionSlotId === ignitionInPara.slot.slotId
                      ? 'card-nudge'
                      : undefined
                  }
                >
                  <IgnitionCard
                    key={ignitionInPara.slot.slotId}
                    slot={ignitionInPara.slot}
                    mode={
                      ignitionInPara.mode === 'ignition_warm2'
                        ? 'ignition_warm2'
                        : 'ignition_warm1'
                    }
                    sentence={rp.paragraph.baseText}
                    onResolved={handleIgnitionDone}
                    onLuckyGuessUndo={onLuckyGuessUndo}
                    onKnowIt={onKnowIt}
                  />
                </div>
              )}
            </section>
          );
        })}
      </div>

      {allIgnitionsResolved && breathingSlot}
    </article>
  );
}
