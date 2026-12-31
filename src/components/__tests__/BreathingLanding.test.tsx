import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BreathingLanding } from '../BreathingLanding';

describe('Sacred Breathing Landing & Orthogonal Touch Isolation', () => {
  it('blocks vertical upward swipes and diagonal swipes from advancing', () => {
    const onAdvance = vi.fn();
    render(
      <BreathingLanding
        wellnessCue="Unclench your jaw and drop your shoulders. Stopping here counts as a full scene."
        nextSceneTitle="Scene 2 · Father and Son"
        onAdvance={onAdvance}
      />
    );

    const landing = screen.getByTestId('breathing-landing');

    // Vertical upward Home-bar swipe
    fireEvent.pointerDown(landing, { clientX: 200, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(landing, { clientX: 202, clientY: 220, pointerId: 1 });
    fireEvent.pointerUp(landing, { clientX: 202, clientY: 220, pointerId: 1 });
    expect(onAdvance).not.toHaveBeenCalled();

    // Diagonal swipe (|dx| = 80 <= 2.5 * |dy| = 150)
    fireEvent.pointerDown(landing, { clientX: 280, clientY: 420, pointerId: 2 });
    fireEvent.pointerUp(landing, { clientX: 200, clientY: 360, pointerId: 2 });
    expect(onAdvance).not.toHaveBeenCalled();

    // Bottom inert cushion exists OUTSIDE swipe handler so horizontal swipes on cushion never fire
    const cushion = screen.getByTestId('breathing-inert-cushion');
    expect(cushion).toHaveClass('breathing-inert-cushion');
    fireEvent.pointerDown(cushion, { clientX: 320, clientY: 800, pointerId: 3 });
    fireEvent.pointerUp(cushion, { clientX: 160, clientY: 802, pointerId: 3 });
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it('rejects button drag (>=8px travel) and accepts stationary tap (<8px travel)', () => {
    const onAdvance = vi.fn();
    render(
      <BreathingLanding
        wellnessCue="Rest your eyes for ten seconds."
        nextSceneTitle="Scene 2 · Father and Son"
        onAdvance={onAdvance}
      />
    );

    const btn = screen.getByRole('button', { name: /Scene 2 · Father and Son/i });

    // Dragged >= 8px vertically while touching the button -> ignored
    fireEvent.pointerDown(btn, { clientX: 180, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(btn, { clientX: 180, clientY: 286, pointerId: 1 });
    expect(onAdvance).not.toHaveBeenCalled();

    // Stationary tap (< 8px travel) -> advances cleanly
    fireEvent.pointerDown(btn, { clientX: 180, clientY: 300, pointerId: 2 });
    fireEvent.pointerUp(btn, { clientX: 182, clientY: 302, pointerId: 2 });
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('advances on deliberate horizontal book-page swipe (dx < -56 and |dx| > 2.5*|dy|)', () => {
    const onAdvance = vi.fn();
    render(
      <BreathingLanding
        wellnessCue="Sip some water."
        nextSceneTitle="Scene 2 · Father and Son"
        onAdvance={onAdvance}
      />
    );

    const landing = screen.getByTestId('breathing-landing');
    fireEvent.pointerDown(landing, { clientX: 320, clientY: 260, pointerId: 1 });
    fireEvent.pointerUp(landing, { clientX: 210, clientY: 268, pointerId: 1 });

    expect(onAdvance).toHaveBeenCalledTimes(1);
    expect(landing.textContent).not.toMatch(/clean exit|sip some water|swipe left|up next/i);
  });
});
