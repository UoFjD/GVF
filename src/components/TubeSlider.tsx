import { MAX_TARGET_SCORE, MIN_TARGET_SCORE } from '../domain/triage';

export interface TubeSliderProps {
  id: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
}

/**
 * Thick tactile pill-tube slider (iOS Control Center style) with a native
 * full-bleed <input type="range"> overlay for smooth touch, keyboard, and a11y.
 */
export function TubeSlider({
  id,
  value,
  min = MIN_TARGET_SCORE,
  max = MAX_TARGET_SCORE,
  onChange,
  ariaLabel = 'Target Verbal Score',
}: TubeSliderProps) {
  const pct = Math.max(0, Math.min(1, (value - min) / Math.max(1, max - min)));
  // Keep a solid minimum capsule width (18%) at the left end so the tube always feels substantial
  const fillWidthPct = 18 + pct * 82;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div
        style={{
          position: 'relative',
          height: '54px',
          borderRadius: '18px',
          background: 'var(--bg-elevated)',
          overflow: 'hidden',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        {/* Solid warm tactile fill */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            width: `${fillWidthPct}%`,
            borderRadius: '18px',
            background: 'var(--accent)',
            transition: 'width 60ms linear',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingRight: '12px',
          }}
        >
          {/* Subtle physical grip notch inside the leading edge of the tube */}
          <span
            style={{
              width: '3.5px',
              height: '22px',
              borderRadius: '999px',
              background: 'var(--bg-page)',
              opacity: 0.72,
            }}
          />
        </div>

        {/* Native full-area range input for zero-jank touch drag + accessibility */}
        <input
          id={id}
          aria-label={ariaLabel}
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            margin: 0,
            opacity: 0,
            cursor: 'pointer',
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '0 4px',
          fontSize: '12px',
          color: 'var(--text-muted)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
