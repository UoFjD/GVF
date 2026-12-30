import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight, Feather, MoveLeft } from 'lucide-react';

export interface BreathingLandingProps {
  wellnessCue: string;
  nextSceneTitle: string | null;
  onAdvance: () => void;
  onEndReachedAction?: () => void;
}

const MAX_TAP_TRAVEL_PX = 8;
const MIN_HORIZONTAL_SWIPE_PX = 56;
const HORIZONTAL_DOMINANCE_RATIO = 2.5;

export function BreathingLanding({
  wellnessCue,
  nextSceneTitle,
  onAdvance,
  onEndReachedAction,
}: BreathingLandingProps) {
  const containerStartRef = useRef<{ x: number; y: number } | null>(null);
  const buttonStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleContainerPointerDown = (e: PointerEvent<HTMLElement>) => {
    containerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleContainerPointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = containerStartRef.current;
    containerStartRef.current = null;
    if (!start || !nextSceneTitle) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Orthogonal page-turn swipe ONLY: strictly leftward > 56px and |dx| > 2.5 * |dy|
    // Vertical upward Home-bar swipes and diagonals are strictly ignored.
    if (
      dx < -MIN_HORIZONTAL_SWIPE_PX &&
      Math.abs(dx) > HORIZONTAL_DOMINANCE_RATIO * Math.abs(dy)
    ) {
      onAdvance();
    }
  };

  const handleButtonPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    buttonStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleButtonPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const start = buttonStartRef.current;
    buttonStartRef.current = null;
    if (!start) return;

    const travel = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (travel < MAX_TAP_TRAVEL_PX) {
      onAdvance();
    }
  };

  const handleButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onAdvance();
    }
  };

  return (
    <section
      data-testid="breathing-landing"
      aria-label="Breathing Landing"
      className="breathing-landing"
      onPointerDown={handleContainerPointerDown}
      onPointerUp={handleContainerPointerUp}
      onPointerCancel={() => {
        containerStartRef.current = null;
      }}
    >
      <div
        style={{
          maxWidth: '330px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '22px',
          marginTop: '24px',
        }}
      >
        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '999px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent)',
          }}
        >
          <Feather size={18} strokeWidth={1.5} />
        </div>

        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: '18px',
            lineHeight: 1.65,
            color: 'var(--text-secondary)',
          }}
        >
          {wellnessCue}
        </p>

        {nextSceneTitle ? (
          <div
            style={{
              marginTop: '12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <button
              type="button"
              onPointerDown={handleButtonPointerDown}
              onPointerUp={handleButtonPointerUp}
              onPointerCancel={() => {
                buttonStartRef.current = null;
              }}
              onKeyDown={handleButtonKeyDown}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                padding: '14px 22px',
                borderRadius: '999px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
                fontSize: '14.5px',
                fontWeight: 500,
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <span>{nextSceneTitle}</span>
              <ArrowRight size={16} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
            </button>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: 'var(--text-muted)',
              }}
            >
              <MoveLeft size={13} strokeWidth={1.5} />
              <span>Tap above or swipe left to turn the page</span>
            </span>
          </div>
        ) : (
          <div
            style={{
              marginTop: '12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)' }}>
              You finished all compiled scenes in this pack.
            </p>
            {onEndReachedAction && (
              <button
                type="button"
                onClick={onEndReachedAction}
                style={{
                  padding: '12px 20px',
                  borderRadius: '999px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                }}
              >
                Open Ledger
              </button>
            )}
          </div>
        )}
      </div>

      {/* Spacer keeps threshold pill >260px clear of bottom bezel */}
      <div style={{ flex: 1, minHeight: '180px' }} aria-hidden="true" />

      {/* 80px + env(safe-area-inset-bottom) completely touch-inert bottom zone */}
      <div
        data-testid="breathing-inert-cushion"
        className="breathing-inert-cushion"
        aria-hidden="true"
      />
    </section>
  );
}
