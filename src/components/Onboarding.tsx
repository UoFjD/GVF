import { ArrowRight, BookOpen } from 'lucide-react';
import {
  getShorterGreTriage,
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
  const triage = getShorterGreTriage(targetScore);

  return (
    <main
      className="app-shell"
      style={{
        padding: '44px 24px 36px',
        justifyContent: 'space-between',
        gap: '28px',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <BookOpen size={20} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
          <span
            style={{
              fontSize: '13px',
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              fontWeight: 600,
            }}
          >
            GREFF
          </span>
        </header>

        <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '30px',
              lineHeight: 1.22,
              fontWeight: 500,
              color: 'var(--text-primary)',
            }}
          >
            No word lists. Just read Monte Cristo.
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: '15px',
              lineHeight: 1.6,
              color: 'var(--text-secondary)',
            }}
          >
            Built for fluent readers who never want to see another flashcard deck.
            Set the Shorter-GRE Verbal score you actually need—we trim the rest away.
          </p>
        </section>

        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '16px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: 'var(--shadow-card)',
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
                fontSize: '13px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                letterSpacing: '0.02em',
              }}
            >
              Target Verbal Score
            </label>
            <span
              style={{
                fontSize: '32px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                color: 'var(--accent-ink)',
                lineHeight: 1,
              }}
            >
              {triage.score}
            </span>
          </div>

          <input
            id="target-score-slider"
            aria-label="Target Verbal Score"
            type="range"
            min={MIN_TARGET_SCORE}
            max={MAX_TARGET_SCORE}
            step={1}
            value={triage.score}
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
            <span>156</span>
            <span>160</span>
            <span>163</span>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '14px',
              lineHeight: 1.5,
            }}
          >
            <p style={{ margin: 0, color: 'var(--text-primary)', fontWeight: 500 }}>
              {triage.summaryLine}
            </p>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13.5px' }}>
              Active high-yield pool:{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {triage.poolSize.toLocaleString()} words
              </strong>{' '}
              ({triage.trimmedLowRoiCount.toLocaleString()}+ low-ROI V170 words
              trimmed away).
            </p>
          </div>
        </section>

        <p
          style={{
            margin: 0,
            fontSize: '13px',
            color: 'var(--text-muted)',
            lineHeight: 1.55,
          }}
        >
          100% silent—your music never pauses. Change your target anytime in Ledger
          without losing a single page.
        </p>
      </div>

      <button
        type="button"
        onClick={onEnter}
        style={{
          width: '100%',
          padding: '16px 20px',
          borderRadius: '14px',
          background: 'var(--accent)',
          color: 'var(--bg-page)',
          fontSize: '16px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <span>Enter Marseille, 1815</span>
        <ArrowRight size={18} strokeWidth={1.75} />
      </button>
    </main>
  );
}
