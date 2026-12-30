import { ArrowRight, BookOpen } from 'lucide-react';
import { clampTargetScore } from '../domain/triage';
import { TubeSlider } from './TubeSlider';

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
      className="app-shell scene-enter"
      style={{
        padding:
          'calc(44px + var(--safe-top)) clamp(20px, 6vw, 28px) calc(36px + var(--safe-bottom))',
        justifyContent: 'space-between',
        gap: 'clamp(28px, 6vh, 48px)',
      }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
            GVF
          </span>
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: '34px',
            lineHeight: 1.16,
            fontWeight: 500,
            color: 'var(--text-primary)',
          }}
        >
          The Count of Monte Cristo
        </h1>
      </header>

      <section
        style={{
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
              fontSize: '14px',
              fontWeight: 500,
              color: 'var(--text-secondary)',
            }}
          >
            Target Verbal
          </label>
          <span
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '44px',
              fontWeight: 500,
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--text-primary)',
              lineHeight: 1,
            }}
          >
            {score}
          </span>
        </div>

        <TubeSlider
          id="target-score-slider"
          value={score}
          onChange={onChangeTargetScore}
        />
      </section>

      <button
        type="button"
        className="tactile-press"
        onClick={onEnter}
        style={{
          width: '100%',
          minHeight: '54px',
          padding: '15px 20px',
          borderRadius: '16px',
          background: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          fontSize: '16px',
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>Enter Marseille, 1815</span>
        <ArrowRight size={18} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
      </button>
    </main>
  );
}
