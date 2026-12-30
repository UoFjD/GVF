import { useRef, useState } from 'react';
import { ArrowRight, Check, HelpCircle, RotateCcw } from 'lucide-react';
import type { CandidateSlot } from '../domain/schema';

export interface IgnitionResolutionPayload {
  slotId: string;
  wordId: string;
  clusterId: string;
  outcome: 'hit' | 'miss' | 'peel';
  latencyMs: number;
  assisted: boolean;
  sentence: string;
}

export interface IgnitionCardProps {
  slot: CandidateSlot;
  mode: 'ignition_warm1' | 'ignition_warm2';
  sentence: string;
  onResolved: (payload: IgnitionResolutionPayload) => void;
  onLuckyGuessUndo: (wordId: string) => void;
  onKnowIt: (wordId: string) => void;
}

export function IgnitionCard({
  slot,
  mode,
  sentence,
  onResolved,
  onLuckyGuessUndo,
  onKnowIt,
}: IgnitionCardProps) {
  const mountedAtRef = useRef<number>(Date.now());
  const [showWhisper, setShowWhisper] = useState(false);
  const [resolution, setResolution] = useState<{
    outcome: 'hit' | 'miss' | 'peel';
    mismatchNote?: string;
    selectedLabel?: string;
  } | null>(null);
  const [undoneLucky, setUndoneLucky] = useState(false);
  const [knownRetired, setKnownRetired] = useState(false);

  const handleWarm1Chip = (chipId: string, text: string, isCorrect: boolean) => {
    if (resolution) return;
    const latencyMs = Math.max(1, Date.now() - mountedAtRef.current);
    const outcome = isCorrect ? 'hit' : 'miss';
    setResolution({ outcome, selectedLabel: text });
    onResolved({
      slotId: slot.slotId,
      wordId: slot.wordId,
      clusterId: slot.clusterId,
      outcome,
      latencyMs,
      assisted: showWhisper,
      sentence,
    });
    void chipId;
  };

  const handleWarm2Pill = (word: string, isCorrect: boolean, mismatchNote: string) => {
    if (resolution) return;
    const latencyMs = Math.max(1, Date.now() - mountedAtRef.current);
    const outcome = isCorrect ? 'hit' : 'miss';
    setResolution({ outcome, mismatchNote, selectedLabel: word });
    onResolved({
      slotId: slot.slotId,
      wordId: slot.wordId,
      clusterId: slot.clusterId,
      outcome,
      latencyMs,
      assisted: showWhisper,
      sentence,
    });
  };

  const handleJustPeel = () => {
    if (resolution) return;
    const latencyMs = Math.max(1, Date.now() - mountedAtRef.current);
    setResolution({ outcome: 'peel' });
    onResolved({
      slotId: slot.slotId,
      wordId: slot.wordId,
      clusterId: slot.clusterId,
      outcome: 'peel',
      latencyMs,
      assisted: showWhisper,
      sentence,
    });
  };

  const isWarm2 = mode === 'ignition_warm2' && slot.warm2Pills && slot.warm2Pills.length === 3;

  return (
    <aside
      aria-label={`Subtext check for ${slot.lemma}`}
      style={{
        margin: '10px 0 22px',
        padding: '15px 16px',
        borderRadius: '14px',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {!resolution ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: '14px',
                fontWeight: 500,
                color: 'var(--text-primary)',
                lineHeight: 1.45,
              }}
            >
              {isWarm2
                ? `Sharpen "${slot.rawPhrase}" into the exact GRE word:`
                : slot.promptText}
            </p>
            <button
              type="button"
              onClick={() => setShowWhisper(true)}
              aria-label="Context whisper"
              title="Show context nudge"
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 8px',
                borderRadius: '999px',
                border: '1px solid var(--border-subtle)',
                fontSize: '12px',
                color: 'var(--text-muted)',
              }}
            >
              <HelpCircle size={13} strokeWidth={1.6} />
              <span>Hint</span>
            </button>
          </div>

          {showWhisper && (
            <p
              style={{
                margin: 0,
                padding: '8px 10px',
                borderRadius: '8px',
                background: 'var(--accent-cool-soft)',
                color: 'var(--text-secondary)',
                fontSize: '13px',
                lineHeight: 1.45,
              }}
            >
              {slot.whisperNudge}
            </p>
          )}

          {isWarm2 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {slot.warm2Pills!.map((pill) => (
                <button
                  key={pill.word}
                  type="button"
                  onClick={() =>
                    handleWarm2Pill(pill.word, pill.isCorrect, pill.mismatchNote)
                  }
                  style={{
                    flex: '1 1 auto',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'var(--bg-chip)',
                    border: '1px solid var(--border-strong)',
                    fontSize: '14.5px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    textAlign: 'center',
                  }}
                >
                  {pill.word}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {slot.chips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleWarm1Chip(chip.id, chip.text, chip.isCorrect)}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    background: 'var(--bg-chip)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '14px',
                    lineHeight: 1.35,
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                  }}
                >
                  {chip.text}
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={handleJustPeel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 4px',
                fontSize: '13px',
                color: 'var(--text-muted)',
              }}
            >
              <span>Just peel</span>
              <ArrowRight size={13} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: 600,
                background:
                  resolution.outcome === 'hit' && !undoneLucky
                    ? 'var(--success-soft)'
                    : 'var(--mask-soft)',
                color:
                  resolution.outcome === 'hit' && !undoneLucky
                    ? 'var(--success-ink)'
                    : 'var(--mask-ink)',
              }}
            >
              {resolution.outcome === 'hit' && !undoneLucky ? 'Clean Read' : 'Mask Off'}
            </span>
            <span
              style={{
                fontSize: '13px',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)',
              }}
            >
              {slot.escalatedPhrase} · {slot.stressGuide}
            </span>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '13.5px',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: 'var(--text-primary)' }}>Raw line:</strong> &ldquo;
            {slot.rawPhrase}&rdquo;
          </p>

          <p
            style={{
              margin: 0,
              fontSize: '13.5px',
              color: 'var(--text-primary)',
              lineHeight: 1.5,
            }}
          >
            {resolution.outcome === 'hit' && !undoneLucky
              ? slot.blurbHit
              : resolution.mismatchNote
                ? `${resolution.mismatchNote} ${slot.blurbMiss}`
                : slot.blurbMiss}
          </p>

          {resolution.outcome === 'hit' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                paddingTop: '4px',
              }}
            >
              <button
                type="button"
                disabled={undoneLucky || knownRetired}
                onClick={() => {
                  setUndoneLucky(true);
                  onLuckyGuessUndo(slot.wordId);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 10px',
                  borderRadius: '999px',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                  color: undoneLucky ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  background: undoneLucky ? 'var(--accent-soft)' : 'transparent',
                  opacity: knownRetired ? 0.45 : 1,
                }}
              >
                <RotateCcw size={13} strokeWidth={1.6} />
                <span>{undoneLucky ? 'Re-queued honestly' : 'Lucky guess'}</span>
              </button>

              <button
                type="button"
                disabled={knownRetired || undoneLucky}
                onClick={() => {
                  setKnownRetired(true);
                  onKnowIt(slot.wordId);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 10px',
                  borderRadius: '999px',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                  color: knownRetired ? 'var(--success-ink)' : 'var(--text-secondary)',
                  background: knownRetired ? 'var(--success-soft)' : 'transparent',
                  opacity: undoneLucky ? 0.45 : 1,
                }}
              >
                <Check size={13} strokeWidth={1.7} />
                <span>{knownRetired ? 'Retired' : 'Know it'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
