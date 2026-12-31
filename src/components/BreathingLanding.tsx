import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight } from 'lucide-react';

export interface BreathingLandingProps {
  wellnessCue?: string;
  nextSceneTitle: string | null;
  onAdvance: () => void;
  onReachedBottom?: () => void;
  onEndReachedAction?: () => void;
}

const MAX_TAP_TRAVEL_PX = 8;
const MIN_HORIZONTAL_SWIPE_PX = 72;
const HORIZONTAL_DOMINANCE_RATIO = 2.8;
const MAX_VERTICAL_DRIFT_PX = 45;

// Pure bodily rest cues — zero commentary on reading, progress, or exiting
const BODY_REST_CUES = [
  'Take a slow sip of water.',
  'Look past the screen at the farthest wall for ten seconds.',
  'Unclench your jaw and let your shoulders drop.',
  'Rest your eyes on something across the room.',
  'Exhale slowly and loosen your grip on the phone.',
  'Blink slowly a few times and soften your gaze.',
  'Roll your shoulders back once and let them settle.',
  'Relax your tongue from the roof of your mouth.',
  'Look out a window or toward the ceiling for a few seconds.',
  'Uncross your ankles and let your neck lengthen.',
  'Take one quiet breath in through your nose and let it out slowly.',
  'Set your hands down for a moment and stretch your fingers.',
];

function pickBodyCue(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return BODY_REST_CUES[h % BODY_REST_CUES.length];
}

export function BreathingLanding({
  wellnessCue,
  nextSceneTitle,
  onAdvance,
  onReachedBottom,
  onEndReachedAction,
}: BreathingLandingProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reachedOnceRef = useRef(false);
  const containerStartRef = useRef<{
    x: number;
    y: number;
    scrollY: number;
    pointerId: number;
    axis: 'undecided' | 'vertical' | 'horizontal';
  } | null>(null);
  const buttonStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const buttonHandledPointerRef = useRef(false);
  const restCue = pickBodyCue(nextSceneTitle ?? wellnessCue ?? 'end');

  // When the reader scrolls to the quiet end of a chapter, automatically advance the frontier pointer (+1)
  useEffect(() => {
    if (!onReachedBottom || reachedOnceRef.current) return;
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      reachedOnceRef.current = true;
      onReachedBottom();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !reachedOnceRef.current) {
          reachedOnceRef.current = true;
          onReachedBottom();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onReachedBottom]);

  const handleContainerPointerDown = (e: PointerEvent<HTMLElement>) => {
    containerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      pointerId: e.pointerId,
      axis: 'undecided',
    };
  };

  const handleContainerPointerMove = (e: PointerEvent<HTMLElement>) => {
    const start = containerStartRef.current;
    if (!start || start.pointerId !== e.pointerId || start.axis !== 'undecided') return;
    const absDx = Math.abs(e.clientX - start.x);
    const absDy = Math.abs(e.clientY - start.y);
    if (absDy >= 10) {
      start.axis = 'vertical';
    } else if (absDx >= 18 && absDx > 2.5 * absDy) {
      start.axis = 'horizontal';
    }
  };

  const handleContainerPointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = containerStartRef.current;
    containerStartRef.current = null;
    if (!start || start.pointerId !== e.pointerId || !nextSceneTitle) return;
    if (start.axis === 'vertical') return;
    const scrollDelta =
      typeof window !== 'undefined' ? Math.abs(window.scrollY - start.scrollY) : 0;
    if (scrollDelta >= 6) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Orthogonal page-turn swipe ONLY: strictly leftward >= 72px, |dy| <= 45px, and |dx| > 2.8 * |dy|.
    // Vertical upward Home-bar swipes and diagonals are strictly ignored.
    if (
      dx <= -MIN_HORIZONTAL_SWIPE_PX &&
      Math.abs(dy) <= MAX_VERTICAL_DRIFT_PX &&
      Math.abs(dx) > HORIZONTAL_DOMINANCE_RATIO * Math.abs(dy)
    ) {
      e.stopPropagation();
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
        ref={sectionRef}
        data-testid="breathing-landing"
        aria-label="Breathing Landing"
        className="breathing-landing"
        onPointerDown={handleContainerPointerDown}
        onPointerMove={handleContainerPointerMove}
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
            gap: '24px',
          }}
        >
          {/* Quiet editorial hairline ornament */}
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
              fontSize: '18px',
              lineHeight: 1.72,
              color: 'var(--text-secondary)',
            }}
          >
            {restCue}
          </p>

          {nextSceneTitle ? (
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
                justifyContent: 'center',
                gap: '12px',
                padding: '14px 20px',
                borderRadius: '14px',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                textAlign: 'left',
              }}
            >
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
              <ArrowRight
                size={16}
                strokeWidth={1.6}
                style={{ color: 'var(--accent)', flexShrink: 0 }}
              />
            </button>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-serif)',
                  fontSize: '16px',
                  color: 'var(--text-muted)',
                }}
              >
                The Count of Monte Cristo
              </p>
              {onEndReachedAction && (
                <button
                  type="button"
                  className="tactile-press"
                  onClick={onEndReachedAction}
                  style={{
                    padding: '12px 22px',
                    borderRadius: '12px',
                    background: 'var(--bg-surface)',
                    fontSize: '14px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                  }}
                >
                  Ledger
                </button>
              )}
            </div>
          )}
        </div>

        {/* Spacer keeps end marker well clear of the bottom bezel */}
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
