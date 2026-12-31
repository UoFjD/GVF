import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';
import { defaultDb } from '../engine/storage';

function mockStaticPacksFetch() {
  const packsRoot = join(process.cwd(), 'public');
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const rawUrl = typeof input === 'string' ? input : input.toString();
    const cleaned = rawUrl.replace(/^\.\//, '').replace(/^\//, '');
    const filePath = join(packsRoot, cleaned);
    const body = readFileSync(filePath, 'utf-8');
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

describe('GVF End-to-End Flow on Real Compiled Act 1', () => {
  beforeEach(async () => {
    localStorage.clear();
    await defaultDb.prefs.clear();
    await defaultDb.wordStates.clear();
    await defaultDb.sceneHistory.clear();
    mockStaticPacksFetch();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('walks Onboarding -> Scene 1 Ignitions -> Breathing Landing -> Scene 2 -> Ledger', async () => {
    render(<App />);

    // 1. Onboarding appears with Target Score slider
    const slider = await screen.findByRole('slider', { name: /Target Verbal Score/i });
    fireEvent.change(slider, { target: { value: '158' } });
    fireEvent.click(screen.getByRole('button', { name: /Enter Marseille, 1815/i }));

    // 2. Real compiled Scene 1 loads
    expect(
      await screen.findByText(/Arrival of the Pharaon/i)
    ).toBeInTheDocument();

    // 3. Resolve every Ignition in Scene 1 cleanly until Breathing Landing unlocks
    for (let step = 0; step < 6; step += 1) {
      if (screen.queryByTestId('breathing-landing')) break;
      const peelButtons = screen.queryAllByRole('button', { name: /Just peel/i });
      if (peelButtons.length === 0) break;
      fireEvent.click(peelButtons[0]);
    }

    expect(await screen.findByTestId('breathing-landing')).toBeInTheDocument();

    // 4. Advance orthogonally via stationary tap (<8px) on next scene button
    const nextBtn = screen.getByRole('button', { name: /Father and Son/i });
    fireEvent.pointerDown(nextBtn, { clientX: 200, clientY: 280, pointerId: 1 });
    fireEvent.pointerUp(nextBtn, { clientX: 201, clientY: 281, pointerId: 1 });

    // 5. Real compiled Scene 2 loads
    expect(
      await screen.findByRole('heading', { name: /Father and Son/i })
    ).toBeInTheDocument();

    // 5b. Horizontal right swipe anywhere in chapter flips cleanly back to Scene 1
    const scene2Article = screen.getByRole('article');
    fireEvent.pointerDown(scene2Article, { clientX: 80, clientY: 260, pointerId: 2 });
    fireEvent.pointerUp(scene2Article, { clientX: 220, clientY: 266, pointerId: 2 });
    expect(
      await screen.findByRole('heading', { name: /Marseilles—The Arrival/i })
    ).toBeInTheDocument();

    // 5c. Horizontal left swipe returns cleanly to unlocked Scene 2 (within frontier pointer)
    const scene1Article = screen.getByRole('article');
    fireEvent.pointerDown(scene1Article, { clientX: 240, clientY: 260, pointerId: 3 });
    fireEvent.pointerUp(scene1Article, { clientX: 90, clientY: 265, pointerId: 3 });
    expect(
      await screen.findByRole('heading', { name: /Father and Son/i })
    ).toBeInTheDocument();

    // 5d. Multi-Act switcher jumps cleanly to Act 2 (updates frontier pointer)
    fireEvent.click(screen.getByRole('button', { name: /Act 1, Scene 2/i }));
    fireEvent.click(screen.getByRole('button', { name: /All Acts/i }));
    fireEvent.click(screen.getByRole('button', { name: /Act 2:/i }));
    expect(
      await screen.findByRole('button', { name: /Act 2, Scene 1/i })
    ).toBeInTheDocument();

    // 6. Open Ledger and verify 32 clusters and encountered words
    fireEvent.click(screen.getByRole('button', { name: /Ledger/i }));
    await waitFor(() => {
      expect(screen.getAllByTestId('cluster-tile')).toHaveLength(32);
    });
    expect(screen.getByRole('heading', { name: 'Ledger' })).toBeInTheDocument();
  });
});
