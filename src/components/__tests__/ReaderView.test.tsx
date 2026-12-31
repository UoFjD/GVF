import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Onboarding } from '../Onboarding';
import { TopBar } from '../TopBar';
import { ReaderView } from '../ReaderView';
import type { ResolvedScene } from '../../engine/streamDirector';
import type { CharacterInfo, CandidateSlot, ScenePack } from '../../domain/schema';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function makeTestSlot(overrides: Partial<CandidateSlot> = {}): CandidateSlot {
  return {
    slotId: 's1-p0-0',
    wordId: 'obsequious',
    lemma: 'obsequious',
    roiRank: 18,
    clusterId: 'flattery-servility',
    wordClass: 'attitude_posture',
    startOffset: 19,
    endOffset: 26,
    rawPhrase: 'fawning',
    escalatedPhrase: 'obsequious',
    stressGuide: 'ob·SEE·kwee·us',
    primeGloss: 'fawningly servile',
    whisperNudge: 'Watch how Danglars bows only to people with power.',
    promptText: 'What posture does "obsequious" capture here?',
    chips: [
      { id: 'c1', text: 'fawningly eager to please', isCorrect: true },
      { id: 'c2', text: 'genuinely warm and loyal', isCorrect: false },
      { id: 'c3', text: 'coldly dismissive of rank', isCorrect: false },
    ],
    correctChipId: 'c1',
    contrastWord: 'deferential',
    blurbHit: 'Clean read: calculated flattery aimed at power, not real warmth.',
    blurbMiss: 'Not genuine respect ("deferential")—it is theatrical, self-serving flattery.',
    warm2Pills: [
      { word: 'obsequious', isCorrect: true, mismatchNote: '' },
      { word: 'imperious', isCorrect: false, mismatchNote: 'Too commanding—he is bowing, not ordering.' },
      { word: 'laconic', isCorrect: false, mismatchNote: 'That describes terse speech, not flattery.' },
    ],
    ...overrides,
  };
}

const CHARACTERS: CharacterInfo[] = [
  {
    id: 'danglars',
    name: 'Danglars',
    aliases: ['Danglars'],
    role: 'Ship purser',
    oneLineReminder: 'Envious accountant who resents Edmond getting the captaincy.',
  },
];

function makeResolvedScene(): ResolvedScene {
  const primeSlot = makeTestSlot({
    slotId: 's1-p0-prime',
    wordId: 'ingenuous',
    lemma: 'ingenuous',
    startOffset: 9,
    endOffset: 17,
    rawPhrase: 'innocent',
    escalatedPhrase: 'ingenuous',
    stressGuide: 'in·JEN·yoo·us',
    primeGloss: 'unguardedly innocent',
  });
  const ignitionSlot = makeTestSlot({
    slotId: 's1-p0-ign',
    wordId: 'obsequious',
    startOffset: 37,
    endOffset: 44,
    rawPhrase: 'fawning',
    escalatedPhrase: 'obsequious',
  });
  const echoSlot = makeTestSlot({
    slotId: 's1-p1-echo',
    wordId: 'belie',
    lemma: 'belie',
    wordClass: 'logical_operator',
    startOffset: 10,
    endOffset: 16,
    rawPhrase: 'masked',
    escalatedPhrase: 'belied',
    stressGuide: 'bi·LY',
    primeGloss: 'masked or contradicted',
  });

  const scene: ScenePack = {
    sceneId: 'act-01-s01',
    actId: 'act-01',
    actNumber: 1,
    sceneNumber: 1,
    globalIndex: 0,
    title: 'Arrival of the Pharaon',
    chapterSource: 'Chapter 1',
    wordCount: 820,
    recapBlurb: 'The Pharaon glides into Marseille harbor without her captain.',
    wellnessCue: 'Drop your shoulders and sip water.',
    nextSceneTitle: 'Father and Son',
    charactersInScene: ['danglars'],
    paragraphs: [
      {
        paragraphIdx: 0,
        baseText: 'With his innocent grin, Danglars hid fawning envy.',
        slots: [primeSlot, ignitionSlot],
      },
      {
        paragraphIdx: 1,
        baseText: 'His smile masked a quiet plot below the deck.',
        slots: [echoSlot],
      },
    ],
  };

  return {
    scene,
    poolCutoff: 815,
    acquisitionWipCount: 0,
    paragraphs: [
      {
        paragraph: scene.paragraphs[0],
        slots: [
          { paragraphIdx: 0, wordOffsetInScene: 2, slot: primeSlot, mode: 'prime' },
          {
            paragraphIdx: 0,
            wordOffsetInScene: 6,
            slot: ignitionSlot,
            mode: 'ignition_warm1',
          },
        ],
      },
      {
        paragraph: scene.paragraphs[1],
        slots: [
          { paragraphIdx: 1, wordOffsetInScene: 12, slot: echoSlot, mode: 'echo' },
        ],
      },
    ],
    allSlots: [
      { paragraphIdx: 0, wordOffsetInScene: 2, slot: primeSlot, mode: 'prime' },
      {
        paragraphIdx: 0,
        wordOffsetInScene: 6,
        slot: ignitionSlot,
        mode: 'ignition_warm1',
      },
      { paragraphIdx: 1, wordOffsetInScene: 12, slot: echoSlot, mode: 'echo' },
    ],
    ignitionSlots: [
      {
        paragraphIdx: 0,
        wordOffsetInScene: 6,
        slot: ignitionSlot,
        mode: 'ignition_warm1',
      },
    ],
    inlineRecallSlots: [],
    primeSlots: [
      { paragraphIdx: 0, wordOffsetInScene: 2, slot: primeSlot, mode: 'prime' },
    ],
    echoSlots: [
      { paragraphIdx: 1, wordOffsetInScene: 12, slot: echoSlot, mode: 'echo' },
    ],
  };
}

describe('Onboarding & TopBar', () => {
  it('renders clean target slider without exam-math or word-pool clutter and enters Marseille', () => {
    const onChangeScore = vi.fn();
    const onEnter = vi.fn();

    const { container } = render(
      <Onboarding
        targetScore={156}
        onChangeTargetScore={onChangeScore}
        onEnter={onEnter}
      />
    );

    expect(screen.getByText('156')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/of 27|monster questions|high-yield pool|trimmed away/i);
    const slider = screen.getByRole('slider', { name: /target verbal score/i });
    fireEvent.change(slider, { target: { value: '160' } });
    expect(onChangeScore).toHaveBeenCalledWith(160);

    fireEvent.click(screen.getByRole('button', { name: /Enter Marseille, 1815/i }));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('renders quiet TopBar with zero emojis and toggles 1% Mode and Ledger', () => {
    const onOpenLedger = vi.fn();
    const onToggleBattery = vi.fn();
    const onCycleTheme = vi.fn();

    const { container } = render(
      <TopBar
        targetScore={156}
        sceneLabel="Scene 1"
        battery1Pct={false}
        theme="system"
        onOpenLedger={onOpenLedger}
        onToggleBattery1Pct={onToggleBattery}
        onCycleTheme={onCycleTheme}
      />
    );

    expect(container.textContent).not.toMatch(EMOJI_REGEX);
    expect(container.textContent).not.toContain('·');
    fireEvent.click(screen.getByRole('button', { name: /Ledger/i }));
    expect(onOpenLedger).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /1% mode/i }));
    expect(onToggleBattery).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /theme/i }));
    expect(onCycleTheme).toHaveBeenCalledTimes(1);
  });
});

describe('ReaderView Three-Tier Exposure & Emotional Safety', () => {
  it('pauses downstream paragraphs at Ignition, unlocks on chip hit, and supports Lucky guess & Know it', () => {
    const onResolved = vi.fn();
    const onLuckyGuess = vi.fn();
    const onKnowIt = vi.fn();
    const onEchoPeek = vi.fn();

    const { container } = render(
      <ReaderView
        resolvedScene={makeResolvedScene()}
        characters={CHARACTERS}
        showRecapBanner={true}
        onDismissRecap={vi.fn()}
        onIgnitionResolved={onResolved}
        onLuckyGuessUndo={onLuckyGuess}
        onKnowIt={onKnowIt}
        onEchoPeek={onEchoPeek}
        onBookmarkParagraph={vi.fn()}
        breathingSlot={<div data-testid="breathing-slot">Breathing</div>}
      />
    );

    // 48h recap appears cleanly without mentioning days/hours away
    expect(screen.getByText(/Previously/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b\d+\s*(days?|hours?)\b/i);

    // Prime renders zero-stretch floating interlinear gloss (zero inline dots or hyphens)
    const gloss = container.querySelector('.slot-prime-gloss');
    expect(gloss).toBeInTheDocument();
    expect(gloss?.textContent).toMatch(/unguardedly innocent/i);
    expect(container.textContent).not.toContain('·');
    expect(container.textContent).not.toContain('in-JEN-yoo-us');

    // Paragraph 1 is paused behind Paragraph 0's Ignition
    expect(screen.queryByText(/quiet plot below the deck/i)).not.toBeInTheDocument();

    // Tap the correct chip
    fireEvent.click(screen.getByRole('button', { name: 'fawningly eager to please' }));

    // Immediately unlocks paragraph 1 & breathing slot downward
    expect(screen.getByText(/quiet plot below the deck/i)).toBeInTheDocument();
    expect(screen.getByTestId('breathing-slot')).toBeInTheDocument();
    expect(screen.getByText('Clean Read')).toBeInTheDocument();
    expect(screen.getByText(/“fawning”/)).toBeInTheDocument();
    expect(container.textContent).not.toContain('Raw line:');
    // Clean spaced typographic pronunciation (zero dots, zero hyphens)
    const pron = screen.getByLabelText(/Pronunciation: ob see kwee us/i);
    expect(pron).toBeInTheDocument();
    expect(pron.textContent).not.toContain('·');
    expect(pron.textContent).not.toContain('-');
    expect(onResolved).toHaveBeenCalledWith(
      expect.objectContaining({ wordId: 'obsequious', outcome: 'hit' })
    );

    // Lucky guess & Know it overrides
    fireEvent.click(screen.getByRole('button', { name: /Lucky guess/i }));
    expect(onLuckyGuess).toHaveBeenCalledWith('obsequious');

    // Echo tap opens inline whisper with clean typographic pronunciation
    fireEvent.click(screen.getByRole('button', { name: 'belied' }));
    expect(onEchoPeek).toHaveBeenCalledWith('belie');
    expect(screen.getByLabelText(/Pronunciation: bi ly/i)).toBeInTheDocument();

    // Zero emojis & zero audio tags
    expect(container.textContent).not.toMatch(EMOJI_REGEX);
    expect(container.querySelectorAll('audio')).toHaveLength(0);
  });

  it('supports pre-commit Just peel escape hatch opening Mask Off without shame', () => {
    const onResolved = vi.fn();

    render(
      <ReaderView
        resolvedScene={makeResolvedScene()}
        characters={CHARACTERS}
        showRecapBanner={false}
        onDismissRecap={vi.fn()}
        onIgnitionResolved={onResolved}
        onLuckyGuessUndo={vi.fn()}
        onKnowIt={vi.fn()}
        onEchoPeek={vi.fn()}
        onBookmarkParagraph={vi.fn()}
        breathingSlot={<div data-testid="breathing-slot">Breathing</div>}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Just peel/i }));

    expect(screen.getByText(/Mask Off/i)).toBeInTheDocument();
    expect(screen.getByText(/quiet plot below the deck/i)).toBeInTheDocument();
    expect(onResolved).toHaveBeenCalledWith(
      expect.objectContaining({ wordId: 'obsequious', outcome: 'peel' })
    );
  });

  it('shows 1-line character reminder when tapping Character Identity Pill and auto-dismisses after 5s', () => {
    vi.useFakeTimers();
    try {
      render(
        <ReaderView
          resolvedScene={makeResolvedScene()}
          characters={CHARACTERS}
          showRecapBanner={false}
          onDismissRecap={vi.fn()}
          onIgnitionResolved={vi.fn()}
          onLuckyGuessUndo={vi.fn()}
          onKnowIt={vi.fn()}
          onEchoPeek={vi.fn()}
          onBookmarkParagraph={vi.fn()}
          breathingSlot={null}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Danglars' }));
      expect(
        screen.getByText(/Envious accountant who resents Edmond getting the captaincy/i)
      ).toBeInTheDocument();

      // Auto-fade starts at 5000ms (.card-exit), then unmounts after 170ms exit transition
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByLabelText(/Character reminder: Danglars/i)).toHaveClass('card-exit');
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(
        screen.queryByText(/Envious accountant who resents Edmond getting the captaincy/i)
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders a true blank without leaking rawPhrase or duplicate underscores on ignition_warm2 Cloze Recall', () => {
    const base = makeResolvedScene();
    const warm2Slot = {
      ...base.ignitionSlots[0].slot,
      warm2Pills: [
        { word: 'obsequious', isCorrect: true, mismatchNote: '' },
        { word: 'imperious', isCorrect: false, mismatchNote: 'Imperious means bossy.' },
        { word: 'candid', isCorrect: false, mismatchNote: 'Candid means blunt.' },
      ],
    };
    const warm2Scene: ResolvedScene = {
      ...base,
      paragraphs: base.paragraphs.map((rp, idx) =>
        idx === 0
          ? {
              ...rp,
              slots: rp.slots.map((s) =>
                s.mode === 'ignition_warm1'
                  ? { ...s, slot: warm2Slot, mode: 'ignition_warm2' as const }
                  : s
              ),
            }
          : rp
      ),
      ignitionSlots: [{ ...base.ignitionSlots[0], slot: warm2Slot, mode: 'ignition_warm2' }],
    };

    const onResolved = vi.fn();
    render(
      <ReaderView
        resolvedScene={warm2Scene}
        characters={CHARACTERS}
        showRecapBanner={false}
        onDismissRecap={vi.fn()}
        onIgnitionResolved={onResolved}
        onLuckyGuessUndo={vi.fn()}
        onKnowIt={vi.fn()}
        onEchoPeek={vi.fn()}
        onBookmarkParagraph={vi.fn()}
        breathingSlot={null}
      />
    );

    // Must render a clean typographic blank (no duplicate underscores) and NOT leak rawPhrase up front
    const blank = screen.getByLabelText(/Blank to complete/i);
    expect(blank).toBeInTheDocument();
    expect(blank.textContent).not.toContain('_');
    expect(screen.queryByText(/fawning/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Which word completes this moment\?/i)).toBeInTheDocument();

    // Tapping the correct GRE pill resolves into the GRE word in prose with mode: 'recall'
    fireEvent.click(screen.getByRole('button', { name: 'obsequious' }));
    expect(onResolved).toHaveBeenCalledWith(
      expect.objectContaining({
        wordId: 'obsequious',
        mode: 'recall',
        outcome: 'hit',
      })
    );
    expect(screen.queryByLabelText(/Blank to complete/i)).not.toBeInTheDocument();
  });

  it('supports non-blocking inline semantic recall with plain gloss reveal and Got it / Missed it / Already known', () => {
    const base = makeResolvedScene();
    const inlineSlot = makeTestSlot({
      slotId: 's1-p0-inline',
      wordId: 'obsequious',
      startOffset: 37,
      endOffset: 44,
      rawPhrase: 'fawning',
      escalatedPhrase: 'obsequious',
      primeGloss: 'too eager',
    });

    const inlineScene: ResolvedScene = {
      ...base,
      paragraphs: [
        {
          paragraph: base.scene.paragraphs[0],
          slots: [
            {
              paragraphIdx: 0,
              wordOffsetInScene: 6,
              slot: inlineSlot,
              mode: 'inline_recall',
            },
          ],
        },
        base.paragraphs[1],
      ],
      allSlots: [
        { paragraphIdx: 0, wordOffsetInScene: 6, slot: inlineSlot, mode: 'inline_recall' },
        ...base.paragraphs[1].slots,
      ],
      ignitionSlots: [],
      inlineRecallSlots: [
        { paragraphIdx: 0, wordOffsetInScene: 6, slot: inlineSlot, mode: 'inline_recall' },
      ],
    };

    const onInlineRecallResolved = vi.fn();
    render(
      <ReaderView
        resolvedScene={inlineScene}
        characters={CHARACTERS}
        showRecapBanner={false}
        onDismissRecap={vi.fn()}
        onIgnitionResolved={vi.fn()}
        onInlineRecallResolved={onInlineRecallResolved}
        onLuckyGuessUndo={vi.fn()}
        onKnowIt={vi.fn()}
        onEchoPeek={vi.fn()}
        onBookmarkParagraph={vi.fn()}
        breathingSlot={<div data-testid="breathing-slot">Take a breath</div>}
      />
    );

    // Non-blocking: paragraph 2 and breathing landing are visible immediately before tapping
    expect(screen.getByText(/quiet plot below the deck/i)).toBeInTheDocument();
    expect(screen.getByTestId('breathing-slot')).toBeInTheDocument();

    // Tap inline recall word -> reveals plain gloss + Got it / Missed it / Already known
    fireEvent.click(screen.getByRole('button', { name: /Reveal meaning of obsequious/i }));
    expect(screen.getByLabelText(/Revealed gloss: too eager/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Missed it' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Already known' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onInlineRecallResolved).toHaveBeenCalledWith(
      expect.objectContaining({
        slotId: 's1-p0-inline',
        wordId: 'obsequious',
        outcome: 'got_it',
      })
    );
    expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument();
  });

  it('scrolls to IgnitionCard when tapping highlighted word in a long paragraph and gates horizontal left swipe by frontier', () => {
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;

    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(
      <ReaderView
        resolvedScene={makeResolvedScene()}
        characters={CHARACTERS}
        showRecapBanner={false}
        canSwipeNextScene={false}
        onSwipePreviousScene={onPrev}
        onSwipeNextScene={onNext}
        onDismissRecap={vi.fn()}
        onIgnitionResolved={vi.fn()}
        onLuckyGuessUndo={vi.fn()}
        onKnowIt={vi.fn()}
        onEchoPeek={vi.fn()}
        onBookmarkParagraph={vi.fn()}
        breathingSlot={null}
      />
    );

    // Tapping highlighted unresolved Ignition word smoothly scrolls down to its IgnitionCard
    fireEvent.click(screen.getByRole('button', { name: /Jump to check for obsequious/i }));
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });

    const article = screen.getByRole('article');
    // Left swipe blocked while next chapter is beyond frontier
    fireEvent.pointerDown(article, { clientX: 260, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(article, { clientX: 100, clientY: 205, pointerId: 1 });
    expect(onNext).not.toHaveBeenCalled();

    // Curved thumb scroll: initial vertical motion (>=20px slop) locks permanently to vertical (hysteresis)
    fireEvent.pointerDown(article, { clientX: 100, clientY: 200, pointerId: 3 });
    fireEvent.pointerMove(article, { clientX: 106, clientY: 224, pointerId: 3 });
    fireEvent.pointerUp(article, { clientX: 260, clientY: 228, pointerId: 3 });
    expect(onPrev).not.toHaveBeenCalled();

    // Natural one-handed horizontal thumb arc (small vertical wobble ~24px over 160px) succeeds cleanly
    fireEvent.pointerDown(article, { clientX: 100, clientY: 200, pointerId: 2 });
    fireEvent.pointerMove(article, { clientX: 136, clientY: 212, pointerId: 2 });
    fireEvent.pointerUp(article, { clientX: 260, clientY: 224, pointerId: 2 });
    expect(onPrev).toHaveBeenCalledTimes(1);
  });
});
