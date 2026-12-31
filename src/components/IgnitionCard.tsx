import { useRef, useState } from 'react';
import { ArrowRight, Check, HelpCircle, RotateCcw } from 'lucide-react';
import type { CandidateSlot } from '../domain/schema';
import { PronunciationGuide } from './PronunciationGuide';

export interface IgnitionResolutionPayload {
  slotId: string;
  wordId: string;
  clusterId: string;
  mode: 'recognition' | 'recall';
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

  const isWarm2 =
    mode === 'ignition_warm2' && Boolean(slot.warm2Pills && slot.warm2Pills.length === 3);
  const cognitiveMode: 'recognition' | 'recall' = isWarm2 ? 'recall' : 'recognition';

  const handleWarm1Chip = (chipId: string, text: string, isCorrect: boolean) => {
    if (resolution) return;
    const latencyMs = Math.max(1, Date.now() - mountedAtRef.current);
    const outcome = isCorrect ? 'hit' : 'miss';
    setResolution({ outcome, selectedLabel: text });
    onResolved({
      slotId: slot.slotId,
      wordId: slot.wordId,
      clusterId: slot.clusterId,
      mode: cognitiveMode,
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
      mode: cognitiveMode,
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
      mode: cognitiveMode,
      outcome: 'peel',
      latencyMs,
      assisted: showWhisper,
      sentence,
    });
  };

  return (
    <aside
      className="card-reveal"
      aria-label={`Subtext check for ${slot.lemma}`}
      style={{
        margin: '8px 0 26px',
        padding: '18px 18px 16px',
        borderRadius: '14px',
        background: 'var(--bg-surface)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {!resolution ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: '14.5px',
                fontWeight: 500,
                color: 'var(--text-primary)',
                lineHeight: 1.45,
              }}
            >
              {isWarm2 ? 'Which word completes this moment?' : slot.promptText}
            </p>
            <button
              type="button"
              className="tactile-press"
              onClick={() => setShowWhisper(true)}
              aria-label="Context whisper"
              title="Show context nudge"
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 6px',
                fontSize: '12.5px',
                color: 'var(--text-muted)',
              }}
            >
              <HelpCircle size={14} strokeWidth={1.6} />
              <span>Hint</span>
            </button>
          </div>

          {showWhisper && (
            <p
              className="card-reveal"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'var(--accent-cool-soft)',
                color: 'var(--text-secondary)',
                fontSize: '13.5px',
                lineHeight: 1.5,
              }}
            >
              {isWarm2 ? (
                <>
                  {slot.whisperNudge}{' '}
                  <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    &ldquo;{slot.rawPhrase}&rdquo;
                  </strong>
                </>
              ) : (
                slot.whisperNudge
              )}
            </p>
          )}

          {isWarm2 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {slot.warm2Pills!.map((pill) => (
                <button
                  key={pill.word}
                  type="button"
                  className="tactile-press"
                  onClick={() =>
                    handleWarm2Pill(pill.word, pill.isCorrect, pill.mismatchNote)
                  }
                  style={{
                    flex: '1 1 auto',
                    minHeight: '44px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'var(--bg-chip)',
                    fontFamily: 'var(--font-serif)',
                    fontSize: '16px',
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
                  className="tactile-press"
                  onClick={() => handleWarm1Chip(chip.id, chip.text, chip.isCorrect)}
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    background: 'var(--bg-chip)',
                    fontSize: '14.5px',
                    lineHeight: 1.38,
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
              className="tactile-press"
              onClick={handleJustPeel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 4px',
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
        <div
          className="card-reveal"
          style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '18px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                }}
              >
                {slot.escalatedPhrase}
              </span>
              <PronunciationGuide guide={slot.stressGuide} />
            </div>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '11.5px',
                fontWeight: 600,
                transition: 'background-color 180ms ease, color 180ms ease',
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
          </div>

          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '15px',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            <em>&ldquo;{slot.rawPhrase}&rdquo;</em>
          </p>

          <p
            style={{
              margin: 0,
              fontSize: '14px',
              color: 'var(--text-primary)',
              lineHeight: 1.55,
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
                gap: '16px',
                paddingTop: '4px',
              }}
            >
              <button
                type="button"
                className="tactile-press"
                disabled={undoneLucky || knownRetired}
                onClick={() => {
                  setUndoneLucky(true);
                  onLuckyGuessUndo(slot.wordId);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 0',
                  fontSize: '12.5px',
                  color: undoneLucky ? 'var(--accent-ink)' : 'var(--text-muted)',
                  opacity: knownRetired ? 0.4 : 1,
                }}
              >
                <RotateCcw size={13} strokeWidth={1.6} />
                <span>{undoneLucky ? 'Re-queued honestly' : 'Lucky guess'}</span>
              </button>

              <button
                type="button"
                className="tactile-press"
                disabled={knownRetired || undoneLucky}
                onClick={() => {
                  setKnownRetired(true);
                  onKnowIt(slot.wordId);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 0',
                  fontSize: '12.5px',
                  color: knownRetired ? 'var(--success-ink)' : 'var(--text-muted)',
                  opacity: undoneLucky ? 0.4 : 1,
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
