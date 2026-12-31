import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2 } from 'lucide-react';
import type { CashOutItem, WordState } from '../domain/schema';

export interface CashOutCardProps {
  nextActLabel: string;
  preferredActId?: string;
  items: CashOutItem[];
  wordStates: Map<string, WordState>;
  onContinue: () => void;
}

function selectFamiliarMixedItems(
  items: CashOutItem[],
  wordStates: Map<string, WordState>,
  preferredActId?: string
): CashOutItem[] {
  const isEncountered = (wid: string) => {
    const st = wordStates.get(wid);
    return (
      st !== undefined &&
      (st.tier === 'warm_1' || st.tier === 'warm_2' || st.tier === 'cold_proofed')
    );
  };

  // Prefer items whose correct target word(s) have already been encountered in Monte Cristo
  const eligible = items.filter((item) => {
    const correctTargetWordIds = item.options
      .filter((o) => item.correctOptionIds.includes(o.id) && o.wordId)
      .map((o) => o.wordId!);
    const checkIds =
      correctTargetWordIds.length > 0 ? correctTargetWordIds : item.wordIds;
    return checkIds.some((wid) => isEncountered(wid));
  });

  const basePool = eligible.length > 0 ? eligible : items;
  // Prioritize items from the Act just completed, then fall back to earlier/other familiar items
  const pool = preferredActId
    ? [
        ...basePool.filter((i) => i.actId === preferredActId),
        ...basePool.filter((i) => i.actId !== preferredActId),
      ]
    : basePool;

  const tcItems = pool.filter((i) => i.type === 'tc');
  const seItems = pool.filter((i) => i.type === 'se');

  const chosen: CashOutItem[] = [];
  if (tcItems.length > 0) chosen.push(tcItems[0]);
  if (seItems.length > 0) chosen.push(seItems[0]);

  for (const item of pool) {
    if (chosen.length >= 2) break;
    if (!chosen.includes(item)) chosen.push(item);
  }
  return chosen;
}

export function CashOutCard({
  nextActLabel,
  preferredActId,
  items,
  wordStates,
  onContinue,
}: CashOutCardProps) {
  const sessionItems = useMemo(
    () => selectFamiliarMixedItems(items, wordStates, preferredActId),
    [items, wordStates, preferredActId]
  );
  const [started, setStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);

  if (!started || sessionItems.length === 0) {
    return (
      <main
        className="app-shell scene-enter"
        style={{
          padding:
            'calc(36px + var(--safe-top)) clamp(18px, 5.5vw, 24px) calc(32px + var(--safe-bottom))',
          justifyContent: 'center',
          gap: '24px',
        }}
      >
        <section
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            padding: '26px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <span
            style={{
              fontSize: '11.5px',
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'var(--accent)',
              fontWeight: 600,
            }}
          >
            Act Transition
          </span>
          <h2
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '23px',
              fontWeight: 500,
              lineHeight: 1.32,
              color: 'var(--text-primary)',
            }}
          >
            Test two real GRE blanks using only words you just read?
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: '14px',
              lineHeight: 1.55,
              color: 'var(--text-secondary)',
            }}
          >
            100% optional. Zero unseen trap words—skip straight into the story anytime.
          </p>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              marginTop: '6px',
            }}
          >
            <button
              type="button"
              className="tactile-press"
              onClick={onContinue}
              style={{
                width: '100%',
                minHeight: '48px',
                padding: '13px 18px',
                borderRadius: '12px',
                background: 'var(--accent)',
                color: 'var(--bg-page)',
                fontSize: '15px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <span>Continue straight to {nextActLabel}</span>
              <ArrowRight size={16} strokeWidth={1.7} />
            </button>

            {sessionItems.length > 0 && (
              <button
                type="button"
                className="tactile-press"
                onClick={() => setStarted(true)}
                style={{
                  width: '100%',
                  minHeight: '46px',
                  padding: '12px 18px',
                  borderRadius: '12px',
                  background: 'var(--bg-chip)',
                  color: 'var(--text-primary)',
                  fontSize: '14.5px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <CheckCircle2 size={16} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span>
                  Cash out {sessionItems.length} GRE blank
                  {sessionItems.length > 1 ? 's' : ''}
                </span>
              </button>
            )}
          </div>
        </section>
      </main>
    );
  }

  const item = sessionItems[currentIdx];
  const requiredCount = item.type === 'se' ? 2 : 1;

  const toggleOption = (optId: string) => {
    if (checked) return;
    if (requiredCount === 1) {
      setSelectedIds([optId]);
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(optId)) return prev.filter((id) => id !== optId);
      if (prev.length >= 2) return [prev[1], optId];
      return [...prev, optId];
    });
  };

  const isExactHit =
    checked &&
    selectedIds.length === item.correctOptionIds.length &&
    item.correctOptionIds.every((id) => selectedIds.includes(id));

  // Derive Scene Flashback from the correct answer's wordId first, then fallback
  const targetAnswerWordIds = item.options
    .filter((o) => item.correctOptionIds.includes(o.id) && o.wordId)
    .map((o) => o.wordId!);
  const flashbackSentence = [...targetAnswerWordIds, ...item.wordIds]
    .map((wid) => wordStates.get(wid)?.firstSceneSentence)
    .find((s): s is string => Boolean(s));

  const handleNext = () => {
    if (currentIdx + 1 < sessionItems.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedIds([]);
      setChecked(false);
    } else {
      onContinue();
    }
  };

  return (
    <main
      key={item.id}
      className="app-shell card-reveal"
      style={{
        padding:
          'calc(24px + var(--safe-top)) clamp(18px, 5vw, 22px) calc(32px + var(--safe-bottom))',
        gap: '18px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '12.5px',
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
            {item.type === 'se' ? 'Sentence Equivalence' : 'Text Completion'}
          </span>
          <span
            style={{
              padding: '2px 7px',
              borderRadius: '6px',
              background: 'var(--bg-surface)',
              fontSize: '11.5px',
            }}
          >
            {item.type === 'se' ? 'Pick 2' : 'Pick 1'}
          </span>
        </div>
        <span>
          {currentIdx + 1} of {sessionItems.length}
        </span>
      </div>

      <section
        style={{
          background: 'var(--bg-surface)',
          borderRadius: '14px',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: '18px',
            lineHeight: 1.68,
            color: 'var(--text-primary)',
          }}
        >
          {item.stem}
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: item.type === 'se' ? '1fr 1fr' : '1fr',
            gap: '8px',
          }}
        >
          {item.options.map((opt) => {
            const isSelected = selectedIds.includes(opt.id);
            const isCorrectOpt = item.correctOptionIds.includes(opt.id);
            let border = isSelected ? 'var(--accent)' : 'transparent';
            let bg = isSelected ? 'var(--accent-soft)' : 'var(--bg-chip)';

            if (checked && isCorrectOpt) {
              border = 'var(--success-ink)';
              bg = 'var(--success-soft)';
            }

            return (
              <button
                key={opt.id}
                type="button"
                className="tactile-press"
                onClick={() => toggleOption(opt.id)}
                style={{
                  minHeight: '44px',
                  padding: '10px 13px',
                  borderRadius: '10px',
                  background: bg,
                  border: `1px solid ${border}`,
                  textAlign: 'left',
                  fontSize: '14.5px',
                  fontWeight: isSelected || (checked && isCorrectOpt) ? 600 : 400,
                  color: 'var(--text-primary)',
                  transition: 'background-color 160ms ease, border-color 160ms ease, transform 140ms var(--ease-editorial)',
                }}
              >
                {opt.word}
              </button>
            );
          })}
        </div>

        {!checked ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button
              type="button"
              className="tactile-press"
              onClick={onContinue}
              style={{ fontSize: '13px', color: 'var(--text-muted)' }}
            >
              Skip to {nextActLabel}
            </button>
            <button
              type="button"
              className="tactile-press"
              disabled={selectedIds.length !== requiredCount}
              onClick={() => setChecked(true)}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                background: 'var(--accent)',
                color: 'var(--bg-page)',
                fontSize: '14px',
                fontWeight: 600,
                opacity: selectedIds.length === requiredCount ? 1 : 0.45,
              }}
            >
              Check
            </button>
          </div>
        ) : (
          <div className="card-reveal" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: isExactHit ? 'var(--success-soft)' : 'var(--mask-soft)',
                color: isExactHit ? 'var(--success-ink)' : 'var(--mask-ink)',
                fontSize: '13.5px',
                lineHeight: 1.5,
              }}
            >
              <strong>{isExactHit ? 'Clean Transfer' : 'Mask Off'}</strong> —{' '}
              {item.explanation}
            </div>

            {!isExactHit && flashbackSentence && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--bg-elevated)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--accent)',
                  }}
                >
                  <BookOpen size={13} strokeWidth={1.6} />
                  <span>Scene Flashback</span>
                </span>
                <p
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-serif)',
                    fontSize: '15px',
                    lineHeight: 1.58,
                    color: 'var(--text-secondary)',
                  }}
                >
                  &ldquo;{flashbackSentence}&rdquo;
                </p>
              </div>
            )}

            <button
              type="button"
              className="tactile-press"
              onClick={handleNext}
              style={{
                width: '100%',
                minHeight: '46px',
                padding: '12px 16px',
                borderRadius: '10px',
                background: 'var(--accent)',
                color: 'var(--bg-page)',
                fontSize: '14.5px',
                fontWeight: 600,
              }}
            >
              {currentIdx + 1 < sessionItems.length
                ? 'Next blank'
                : `Enter ${nextActLabel}`}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
