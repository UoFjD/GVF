import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CashOutCard } from '../CashOutCard';
import { LedgerDrawer } from '../LedgerDrawer';
import { CLUSTERS_32 } from '../../../scripts/compiler/lexiconSeed';
import { createInitialWordState, recordIgnitionOutcome } from '../../engine/fsrsEngine';
import { encodeRecoveryCode } from '../../engine/storage';
import type {
  CashOutItem,
  ColdProofItem,
  LexiconEntry,
  WordState,
  XRayPassage,
} from '../../domain/schema';

const NOW = new Date('2026-12-30T10:00:00Z').getTime();

const SAMPLE_CASHOUTS: CashOutItem[] = [
  {
    id: 'co-1',
    type: 'tc',
    actId: 'act-01',
    wordIds: ['obsequious'],
    stem: 'Far from speaking candidly, the clerk adopted an ____ tone whenever the director entered.',
    options: [
      { id: 'a', word: 'obsequious', wordId: 'obsequious' },
      { id: 'b', word: 'impartial' },
      { id: 'c', word: 'blunt' },
      { id: 'd', word: 'relaxed' },
      { id: 'e', word: 'distant' },
    ],
    correctOptionIds: ['a'],
    explanation: 'Contrast with speaking candidly points to obsequious.',
  },
];

const SAMPLE_LEXICON: LexiconEntry[] = [
  {
    wordId: 'obsequious',
    lemma: 'obsequious',
    roiRank: 18,
    clusterId: 'flattery-servility',
    wordClass: 'attitude_posture',
    stressGuide: 'ob·SEE·kwee·us',
    primeGloss: 'fawningly servile',
    contrastWord: 'deferential',
  },
  {
    wordId: 'belie',
    lemma: 'belie',
    roiRank: 12,
    clusterId: 'contradiction-masking',
    wordClass: 'logical_operator',
    stressGuide: 'bi·LY',
    primeGloss: 'mask or contradict',
    contrastWord: 'betray',
  },
];

const SAMPLE_COLD_PROOFS: ColdProofItem[] = [
  {
    id: 'cp-1',
    wordId: 'obsequious',
    lemma: 'obsequious',
    clusterId: 'flattery-servility',
    stressGuide: 'ob·SEE·kwee·us',
    sentence: 'Archivists noted the ambassador’s obsequious dispatches to the court.',
    targetPhrase: 'obsequious',
    promptText: 'What posture does "obsequious" signal in this dry historical sentence?',
    chips: [
      { id: 'a', text: 'fawningly eager to please', isCorrect: true },
      { id: 'b', text: 'strictly neutral reporting', isCorrect: false },
      { id: 'c', text: 'bluntly confrontational', isCorrect: false },
    ],
    correctChipId: 'a',
    explanation: 'Obsequious marks calculated flattery in any register.',
  },
];

const SAMPLE_XRAYS: XRayPassage[] = [
  {
    id: 'xr-1',
    title: 'Maritime Rhetoric',
    registerLabel: 'GRE Academic History',
    text: 'Court records note an obsequious clerk whose polish belied sharp ambition.',
    highlights: [
      {
        wordId: 'obsequious',
        lemma: 'obsequious',
        startOffset: 22,
        endOffset: 32,
        plainGloss: 'fawningly servile',
      },
      {
        wordId: 'belie',
        lemma: 'belie',
        startOffset: 52,
        endOffset: 58,
        plainGloss: 'masked or contradicted',
      },
    ],
  },
];

describe('Post-Act CashOutCard', () => {
  it('offers frictionless bypass and shows Monte Cristo Scene Flashback on miss', () => {
    const onContinue = vi.fn();
    const wordStates = new Map<string, WordState>();
    const w = recordIgnitionOutcome(
      createInitialWordState('obsequious', 'flattery-servility', NOW),
      {
        outcome: 'hit',
        latencyMs: 1800,
        assisted: false,
        sceneId: 'act-01-s01',
        sceneIndex: 0,
        sentence: 'At twenty-six, Danglars was obsequious toward superiors.',
        now: NOW,
      }
    ).state;
    wordStates.set('obsequious', w);

    render(
      <CashOutCard
        nextActLabel="Act II"
        items={SAMPLE_CASHOUTS}
        wordStates={wordStates}
        onContinue={onContinue}
      />
    );

    // Primary frictionless bypass present
    expect(
      screen.getByRole('button', { name: /Continue straight to Act II/i })
    ).toBeInTheDocument();

    // Choose to cash out 2 GRE blanks
    fireEvent.click(screen.getByRole('button', { name: /Cash out/i }));

    // Pick wrong option -> verify Scene Flashback appears without red cross shame
    fireEvent.click(screen.getByRole('button', { name: 'impartial' }));
    fireEvent.click(screen.getByRole('button', { name: /Check/i }));

    expect(screen.getByText(/Scene Flashback/i)).toBeInTheDocument();
    expect(
      screen.getByText(/At twenty-six, Danglars was obsequious toward superiors\./i)
    ).toBeInTheDocument();
  });

  it('pairs 1 TC and 1 SE item when both exist instead of dropping SE items', () => {
    const wordStates = new Map<string, WordState>();
    for (const wid of ['obsequious', 'belie']) {
      wordStates.set(
        wid,
        recordIgnitionOutcome(createInitialWordState(wid, 'cluster-1', NOW), {
          outcome: 'hit',
          latencyMs: 1800,
          assisted: false,
          sceneId: 'act-01-s01',
          sceneIndex: 0,
          sentence: `Sample ${wid} line.`,
          now: NOW,
        }).state
      );
    }

    const mixed: CashOutItem[] = [
      ...SAMPLE_CASHOUTS,
      { ...SAMPLE_CASHOUTS[0], id: 'co-2' },
      {
        id: 'co-se-1',
        type: 'se',
        actId: 'act-01',
        wordIds: ['belie'],
        stem: 'His calm expression ____ his growing alarm.',
        options: [
          { id: 'a', word: 'belied', wordId: 'belie' },
          { id: 'b', word: 'masked' },
          { id: 'c', word: 'confirmed' },
          { id: 'd', word: 'echoed' },
          { id: 'e', word: 'aided' },
          { id: 'f', word: 'funded' },
        ],
        correctOptionIds: ['a', 'b'],
        explanation: 'Both belied and masked mean contradicted the outward surface.',
      },
    ];

    render(
      <CashOutCard
        nextActLabel="Act II"
        items={mixed}
        wordStates={wordStates}
        onContinue={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Cash out/i }));
    // Answer item 1 (TC)
    fireEvent.click(screen.getByRole('button', { name: 'obsequious' }));
    fireEvent.click(screen.getByRole('button', { name: /Check/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next blank/i }));

    // Item 2 MUST be the Sentence Equivalence (Pick 2) item
    expect(screen.getByText(/Sentence Equivalence/i)).toBeInTheDocument();
  });

  it('prioritizes Cash-Out items from preferredActId when multiple Acts exist', () => {
    const wordStates = new Map<string, WordState>();
    for (const wid of ['obsequious', 'belie']) {
      wordStates.set(
        wid,
        recordIgnitionOutcome(createInitialWordState(wid, 'cluster-1', NOW), {
          outcome: 'hit',
          latencyMs: 1800,
          assisted: false,
          sceneId: 'act-02-s01',
          sceneIndex: 4,
          sentence: `Sample ${wid} line.`,
          now: NOW,
        }).state
      );
    }

    const multiAct: CashOutItem[] = [
      ...SAMPLE_CASHOUTS,
      {
        ...SAMPLE_CASHOUTS[0],
        id: 'co-act2-tc',
        actId: 'act-02',
        wordIds: ['belie'],
        stem: 'Act Two stem: His calm face ____ his alarm.',
        options: [
          { id: 'a', word: 'belied', wordId: 'belie' },
          { id: 'b', word: 'echoed' },
          { id: 'c', word: 'funded' },
          { id: 'd', word: 'aided' },
          { id: 'e', word: 'cured' },
        ],
        correctOptionIds: ['a'],
      },
    ];

    render(
      <CashOutCard
        nextActLabel="Act III"
        preferredActId="act-02"
        items={multiAct}
        wordStates={wordStates}
        onContinue={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Cash out/i }));
    expect(screen.getByText(/Act Two stem/i)).toBeInTheDocument();
  });
});

describe('Zero-Badge LedgerDrawer', () => {
  it('renders 32 clusters, unlocks eligible Cold Proof, jumps from X-Ray, and restores Recovery Code', async () => {
    const wordStates = new Map<string, WordState>();
    // Make obsequious eligible for Cold Proof (stability >= 5d, unassistedHits >= 2)
    let st = createInitialWordState('obsequious', 'flattery-servility', NOW);
    st = recordIgnitionOutcome(st, {
      outcome: 'hit',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s01',
      sceneIndex: 0,
      sentence: 'Danglars was obsequious toward superiors.',
      now: NOW,
    }).state;
    st = recordIgnitionOutcome(st, {
      outcome: 'hit',
      mode: 'recall',
      latencyMs: 1800,
      assisted: false,
      sceneId: 'act-01-s04',
      sceneIndex: 3,
      sentence: 'His obsequious tone returned.',
      now: NOW + 4 * 86_400_000,
    }).state;
    wordStates.set('obsequious', st);

    const onColdProofPass = vi.fn();
    const onColdProofMiss = vi.fn();
    const onJumpToScene = vi.fn();
    const onImportSnapshot = vi.fn(async () => {});

    const recoveryCode = encodeRecoveryCode({
      v: 2,
      prefs: {
        id: 'singleton',
        onboarded: true,
        targetScore: 161,
        battery1Pct: false,
        theme: 'system',
        currentActNumber: 1,
        currentSceneId: 'act-01-s02',
        bookmarkParagraphIdx: 2,
        maxReachedGlobalIndex: 1,
        lastActiveAt: NOW,
      },
      words: [st],
      scenes: [],
    });

    render(
      <LedgerDrawer
        open={true}
        onClose={vi.fn()}
        targetScore={156}
        onChangeTargetScore={vi.fn()}
        theme="system"
        onChangeTheme={vi.fn()}
        clusters={CLUSTERS_32}
        lexicon={SAMPLE_LEXICON}
        wordStates={wordStates}
        coldProofs={SAMPLE_COLD_PROOFS}
        xRayPassages={SAMPLE_XRAYS}
        recoveryCode={recoveryCode}
        onColdProofPass={onColdProofPass}
        onColdProofMiss={onColdProofMiss}
        onJumpToScene={onJumpToScene}
        onImportSnapshot={onImportSnapshot}
        onLaunchCashOut={vi.fn()}
        canLaunchCashOut={true}
      />
    );

    // 32 semantic clusters rendered on the grouped vertical arc diagram
    expect(screen.getAllByTestId('cluster-tile')).toHaveLength(32);

    // Clicking a cluster opens its sticky inspector with encountered word & connected neighbors
    fireEvent.click(screen.getByRole('button', { name: /Sweet Talk: 1 encountered/i }));
    expect(screen.getByText('obsequious')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Betrayal\s+near/i }));
    expect(screen.getByText(/Two-faced tricks and lying/i)).toBeInTheDocument();

    // Cold Proof tab starts with choices veiled (Cover-First Passive Recall Gate),
    // unveils choices on tap, and keeps confirmation visible after passing
    fireEvent.click(screen.getByRole('tab', { name: /Cold Proof/i }));
    expect(screen.queryByRole('button', { name: 'fawningly eager to please' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show choices/i }));
    fireEvent.click(screen.getByRole('button', { name: 'fawningly eager to please' }));
    expect(onColdProofPass).toHaveBeenCalledWith('obsequious');
    expect(screen.getByText(/Cold-Proofed stamped/i)).toBeInTheDocument();

    // Time-Capsule GRE X-Ray tab allows tapping unlocked word back to Monte Cristo scene
    fireEvent.click(screen.getByRole('tab', { name: /X-Ray/i }));
    fireEvent.click(screen.getByRole('button', { name: 'obsequious' }));
    fireEvent.click(screen.getByRole('button', { name: /Revisit scene/i }));
    expect(onJumpToScene).toHaveBeenCalledWith('act-01-s01');

    // Backup tab shows iOS Home Screen note & imports Recovery Code
    fireEvent.click(screen.getByRole('tab', { name: /Backup/i }));
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/Paste recovery code/i);
    fireEvent.change(textarea, { target: { value: recoveryCode } });
    fireEvent.click(screen.getByRole('button', { name: /Restore code/i }));
    await waitFor(() => {
      expect(onImportSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({
          prefs: expect.objectContaining({ targetScore: 161 }),
        })
      );
    });
    expect(await screen.findByText(/Restored\./i)).toBeInTheDocument();
  });
});
