import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, User, X } from 'lucide-react';
import type { CharacterInfo, CandidateSlot } from '../domain/schema';
import type { ResolvedParagraph, ResolvedScene, ResolvedSlot } from '../engine/streamDirector';
import { IgnitionCard, type IgnitionResolutionPayload } from './IgnitionCard';

export interface ReaderViewProps {
  resolvedScene: ResolvedScene;
  characters: CharacterInfo[];
  showRecapBanner: boolean;
  initialBookmarkIdx?: number;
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
  const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'g');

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
  const [activeCharacter, setActiveCharacter] = useState<CharacterInfo | null>(null);
  const paraRefs = useRef<Map<number, HTMLElement>>(new Map());

  // Reset per-scene local UI state when scene changes
  useEffect(() => {
    setResolvedSlotIds(new Set());
    setActiveEcho(null);
    setRetiredEchoIds(new Set());
    setActiveCharacter(null);
  }, [resolvedScene.scene.sceneId]);

  // Restore scroll bookmark gently on initial load if paragraph is unlocked
  useEffect(() => {
    if (initialBookmarkIdx > 0) {
      const el = paraRefs.current.get(initialBookmarkIdx);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
  }, [initialBookmarkIdx, resolvedScene.scene.sceneId]);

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

  // Determine the highest paragraph index currently unlocked (paused right below first unresolved Ignition)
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
              setActiveCharacter,
              `${slot.slotId}-pre`
            )}
          </Fragment>
        );
      }

      if (mode === 'prime') {
        nodes.push(
          <span key={slot.slotId}>
            <span className="slot-prime-word">{slot.escalatedPhrase}</span>
            <span className="slot-prime-whisper">
              ({slot.stressGuide} · {slot.primeGloss})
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
          <span key={slot.slotId} className="slot-ignition-word">
            {isSolved ? slot.escalatedPhrase : slot.rawPhrase}
          </span>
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
            setActiveCharacter,
            `p-${rp.paragraph.paragraphIdx}-tail`
          )}
        </Fragment>
      );
    }

    return nodes;
  };

  return (
    <article
      style={{
        padding: '22px 20px 0',
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {showRecapBanner && (
        <aside
          aria-label="Story recap"
          style={{
            marginBottom: '20px',
            padding: '13px 15px',
            borderRadius: '12px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span
              style={{
                fontSize: '11.5px',
                fontWeight: 600,
                letterSpacing: '0.08em',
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
                lineHeight: 1.5,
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

      <header style={{ marginBottom: '22px' }}>
        <p
          style={{
            margin: '0 0 6px',
            fontSize: '12px',
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            fontWeight: 600,
          }}
        >
          {resolvedScene.scene.chapterSource}
        </p>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: '24px',
            lineHeight: 1.25,
            fontWeight: 500,
            color: 'var(--text-primary)',
          }}
        >
          {resolvedScene.scene.title}
        </h1>
      </header>

      {activeCharacter && (
        <aside
          aria-label={`Character reminder: ${activeCharacter.name}`}
          style={{
            position: 'sticky',
            top: '58px',
            zIndex: 15,
            marginBottom: '16px',
            padding: '11px 14px',
            borderRadius: '12px',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-card)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', gap: '9px', alignItems: 'flex-start' }}>
            <User
              size={16}
              strokeWidth={1.6}
              style={{ color: 'var(--accent)', marginTop: '2px', flexShrink: 0 }}
            />
            <div>
              <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {activeCharacter.name}{' '}
                <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                  · {activeCharacter.role}
                </span>
              </div>
              <p
                style={{
                  margin: '3px 0 0',
                  fontSize: '13px',
                  lineHeight: 1.45,
                  color: 'var(--text-secondary)',
                }}
              >
                {activeCharacter.oneLineReminder}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveCharacter(null)}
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
                  aria-label={`Echo whisper for ${echoWhisperHere.lemma}`}
                  style={{
                    margin: '-6px 0 18px',
                    padding: '10px 13px',
                    borderRadius: '10px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    fontFamily: 'var(--font-sans)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: '13px', lineHeight: 1.45 }}>
                    <strong style={{ color: 'var(--accent-ink)' }}>
                      {echoWhisperHere.escalatedPhrase}
                    </strong>{' '}
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '12px',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {echoWhisperHere.stressGuide}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {' '}
                      · &ldquo;{echoWhisperHere.rawPhrase}&rdquo;
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                        padding: '4px 8px',
                        borderRadius: '999px',
                        border: '1px solid var(--border-subtle)',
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
