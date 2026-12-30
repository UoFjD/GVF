import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ArrowLeft, Check, User, X } from 'lucide-react';
import type { CharacterInfo, CandidateSlot } from '../domain/schema';
import type { ResolvedParagraph, ResolvedScene, ResolvedSlot } from '../engine/streamDirector';
import { IgnitionCard, type IgnitionResolutionPayload } from './IgnitionCard';
import { PronunciationGuide } from './PronunciationGuide';

export interface ReaderViewProps {
  resolvedScene: ResolvedScene;
  characters: CharacterInfo[];
  showRecapBanner: boolean;
  initialBookmarkIdx?: number;
  previousSceneTitle?: string | null;
  onGoPreviousScene?: () => void;
  onDismissRecap: () => void;
  onIgnitionResolved: (payload: IgnitionResolutionPayload) => void;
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
  previousSceneTitle = null,
  onGoPreviousScene,
  onDismissRecap,
  onIgnitionResolved,
  onLuckyGuessUndo,
  onKnowIt,
  onEchoPeek,
  onBookmarkParagraph,
  breathingSlot,
}: ReaderViewProps) {
  const [resolvedSlotIds, setResolvedSlotIds] = useState<Set<string>>(() => new Set());
  const [activeEcho, setActiveEcho] = useState<ActiveEchoWhisper | null>(null);
  const [retiredEchoIds, setRetiredEchoIds] = useState<Set<string>>(() => new Set());
  const [activeCharacter, setActiveCharacter] = useState<{
    info: CharacterInfo;
    nonce: number;
  } | null>(null);
  const [characterExiting, setCharacterExiting] = useState(false);
  const paraRefs = useRef<Map<number, HTMLElement>>(new Map());
  const restoredSceneIdRef = useRef<string | null>(null);
  const backSwipeRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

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

  const handleHeaderPointerDown = (e: PointerEvent<HTMLElement>) => {
    // Ignore left-edge (<28px) so we never fight iOS Safari's system edge-back swipe
    if (!onGoPreviousScene || !previousSceneTitle || e.clientX < 28) return;
    backSwipeRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleHeaderPointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = backSwipeRef.current;
    backSwipeRef.current = null;
    if (!start || start.pointerId !== e.pointerId || !onGoPreviousScene) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (dx > 56 && Math.abs(dx) > 2.5 * Math.abs(dy)) {
      onGoPreviousScene();
    }
  };

  // Reset per-scene local UI state when scene changes
  useEffect(() => {
    setResolvedSlotIds(new Set());
    setActiveEcho(null);
    setRetiredEchoIds(new Set());
    setActiveCharacter(null);
    setCharacterExiting(false);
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
        nodes.push(
          <span key={slot.slotId} className="slot-ignition-word">
            {slot.escalatedPhrase}
          </span>
        );
      } else if (mode === 'ignition_warm2') {
        const isSolved = resolvedSlotIds.has(slot.slotId);
        nodes.push(
          isSolved ? (
            <span key={slot.slotId} className="slot-ignition-word ink-settle">
              {slot.escalatedPhrase}
            </span>
          ) : (
            <span
              key={slot.slotId}
              className="slot-cloze-blank"
              aria-label="Blank to complete"
            >
              {'\u00A0'}
            </span>
          )
        );
      } else if (mode === 'echo') {
        nodes.push(
          <button
            key={slot.slotId}
            type="button"
            className="slot-echo-word"
            onClick={() => {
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

  return (
    <article
      key={resolvedScene.scene.sceneId}
      className="scene-enter"
      style={{
        padding: '28px clamp(16px, 5.5vw, 24px) 0',
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {showRecapBanner && (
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
            onClick={onDismissRecap}
            aria-label="Dismiss recap"
            style={{ color: 'var(--text-muted)', padding: '2px' }}
          >
            <X size={15} strokeWidth={1.6} />
          </button>
        </aside>
      )}

      <header
        style={{ marginBottom: '26px' }}
        onPointerDown={handleHeaderPointerDown}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={() => {
          backSwipeRef.current = null;
        }}
      >
        {previousSceneTitle && onGoPreviousScene && (
          <button
            type="button"
            className="tactile-press"
            onClick={onGoPreviousScene}
            aria-label={`Back to ${previousSceneTitle}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '14px',
              padding: '4px 0',
              fontSize: '12.5px',
              color: 'var(--text-muted)',
            }}
          >
            <ArrowLeft size={14} strokeWidth={1.6} />
            <span>{previousSceneTitle}</span>
          </button>
        )}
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

          return (
            <section
              key={rp.paragraph.paragraphIdx}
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

              {echoWhisperHere && (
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
                      onClick={() => setActiveEcho(null)}
                      aria-label="Close echo whisper"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={14} strokeWidth={1.6} />
                    </button>
                  </div>
                </aside>
              )}

              {ignitionInPara && (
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
              )}
            </section>
          );
        })}
      </div>

      {allIgnitionsResolved && breathingSlot}
    </article>
  );
}
