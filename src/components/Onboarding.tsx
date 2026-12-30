import { ArrowRight, BookOpen } from 'lucide-react';
import {
  clampTargetScore,
  MAX_TARGET_SCORE,
  MIN_TARGET_SCORE,
} from '../domain/triage';

export interface OnboardingProps {
  targetScore: number;
  onChangeTargetScore: (score: number) => void;
  onEnter: () => void;
}

export function Onboarding({
  targetScore,
  onChangeTargetScore,
  onEnter,
}: OnboardingProps) {
  const score = clampTargetScore(targetScore);

  return (
    <main
      className="app-shell"
      style={{
        padding: '64px 28px 44px',
        justifyContent: 'space-between',
        gap: '40px',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '36px' }}>
        <header style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookOpen size={17} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
            <span
              style={{
                fontSize: '12px',
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                fontWeight: 600,
              }}
            >
              GREFF
            </span>
          </div>

          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '32px',
              lineHeight: 1.18,
              fontWeight: 500,
              color: 'var(--text-primary)',
            }}
          >
            The Count of Monte Cristo
          </h1>
        </header>

        <section
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            padding: '24px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
            }}
          >
            <label
              htmlFor="target-score-slider"
              style={{
                fontSize: '13.5px',
                fontWeight: 500,
                color: 'var(--text-secondary)',
              }}
            >
              Target Verbal
            </label>
            <span
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '36px',
                fontWeight: 500,
                fontVariantNumeric: 'tabular-nums',
                color: 'var(--accent-ink)',
                lineHeight: 1,
              }}
            >
              {score}
            </span>
          </div>

          <input
            id="target-score-slider"
            aria-label="Target Verbal Score"
            type="range"
            min={MIN_TARGET_SCORE}
            max={MAX_TARGET_SCORE}
            step={1}
            value={score}
            onChange={(e) => onChangeTargetScore(Number(e.target.value))}
            style={{
              width: '100%',
              accentColor: 'var(--accent)',
              height: '6px',
              cursor: 'pointer',
            }}
          />

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '12px',
              color: 'var(--text-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>150</span>
            <span>163</span>
          </div>
        </section>
      </div>

      <button
        type="button"
        onClick={onEnter}
        style={{
          width: '100%',
          minHeight: '52px',
          padding: '15px 20px',
          borderRadius: '14px',
          background: 'var(--accent)',
          color: 'var(--bg-page)',
          fontSize: '16px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
        }}
      >
        <span>Enter Marseille, 1815</span>
        <ArrowRight size={18} strokeWidth={1.75} />
      </button>
    </main>
  );
}
