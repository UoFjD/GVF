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

    // 5b. Accidental advance recovery: return to previous scene in one tap
    fireEvent.click(
      screen.getByRole('button', { name: /Back to Marseilles—The Arrival/i })
    );
    expect(
      await screen.findByRole('heading', { name: /Marseilles—The Arrival/i })
    ).toBeInTheDocument();

    // 5c. TopBar scene switcher jumps cleanly back to Scene 2
    fireEvent.click(screen.getByRole('button', { name: /Scene 1/i }));
    fireEvent.click(screen.getByRole('button', { name: /Father and Son/i }));
    expect(
      await screen.findByRole('heading', { name: /Father and Son/i })
    ).toBeInTheDocument();

    // 5d. Multi-Act switcher jumps cleanly to Act 2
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
