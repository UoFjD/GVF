import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight, MoveLeft } from 'lucide-react';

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
  const containerStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const buttonStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const buttonHandledPointerRef = useRef(false);

  const handleContainerPointerDown = (e: PointerEvent<HTMLElement>) => {
    containerStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleContainerPointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = containerStartRef.current;
    containerStartRef.current = null;
    if (!start || start.pointerId !== e.pointerId || !nextSceneTitle) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Orthogonal page-turn swipe ONLY: strictly leftward > 56px and |dx| > 2.5 * |dy|.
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
    buttonHandledPointerRef.current = true;
    buttonStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleButtonPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const start = buttonStartRef.current;
    buttonStartRef.current = null;
    if (!start || start.pointerId !== e.pointerId) return;

    const travel = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (travel < MAX_TAP_TRAVEL_PX) {
      onAdvance();
    }
  };

  const handleButtonClick = () => {
    // Fallback for screen-reader synthetic clicks that do not emit pointer events
    if (buttonHandledPointerRef.current) {
      buttonHandledPointerRef.current = false;
      return;
    }
    onAdvance();
  };

  const handleButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onAdvance();
    }
  };

  return (
    <div className="breathing-landing-wrap card-reveal">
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
            maxWidth: '320px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '26px',
          }}
        >
          {/* Editorial hairline ornament */}
          <div
            aria-hidden="true"
            style={{
              width: '40px',
              height: '1.5px',
              background: 'var(--accent)',
              opacity: 0.45,
            }}
          />

          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: '18.5px',
              lineHeight: 1.72,
              color: 'var(--text-secondary)',
            }}
          >
            {wellnessCue}
          </p>

          {nextSceneTitle ? (
            <div
              style={{
                marginTop: '10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '16px',
              }}
            >
              <button
                type="button"
                className="tactile-press"
                onPointerDown={handleButtonPointerDown}
                onPointerUp={handleButtonPointerUp}
                onPointerCancel={() => {
                  buttonStartRef.current = null;
                }}
                onClick={handleButtonClick}
                onKeyDown={handleButtonKeyDown}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '20px',
                  minWidth: '240px',
                  padding: '15px 20px',
                  borderRadius: '14px',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span
                    style={{
                      fontSize: '11px',
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      fontWeight: 600,
                    }}
                  >
                    Up Next
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '17px',
                      fontWeight: 500,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {nextSceneTitle}
                  </span>
                </span>
                <ArrowRight
                  size={17}
                  strokeWidth={1.6}
                  style={{ color: 'var(--accent)', flexShrink: 0 }}
                />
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
                marginTop: '10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)' }}>
                End of The Count of Monte Cristo.
              </p>
              {onEndReachedAction && (
                <button
                  type="button"
                  onClick={onEndReachedAction}
                  style={{
                    padding: '13px 22px',
                    borderRadius: '12px',
                    background: 'var(--bg-surface)',
                    fontSize: '14.5px',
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

        {/* Spacer keeps threshold button well clear of the bottom bezel */}
        <div style={{ flex: 1, minHeight: '160px' }} aria-hidden="true" />
      </section>

      {/* Sibling outside the swipe listener: bottom 80px + safe-area is 100% inert */}
      <div
        data-testid="breathing-inert-cushion"
        className="breathing-inert-cushion"
        aria-hidden="true"
      />
    </div>
  );
}
