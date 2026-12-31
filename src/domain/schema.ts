import { z } from 'zod';

export const WordClassSchema = z.enum([
  'attitude_posture',
  'scalar_degree',
  'logical_operator',
  'polysemy_trap',
]);
export type WordClass = z.infer<typeof WordClassSchema>;

export const ThemePreferenceSchema = z.enum(['system', 'light', 'dark']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const IgnitionChipSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  isCorrect: z.boolean(),
});
export type IgnitionChip = z.infer<typeof IgnitionChipSchema>;

export const Warm2PillSchema = z.object({
  word: z.string().min(1),
  isCorrect: z.boolean(),
  mismatchNote: z.string(),
});
export type Warm2Pill = z.infer<typeof Warm2PillSchema>;

export const CandidateSlotSchema = z.object({
  slotId: z.string().min(1),
  wordId: z.string().min(1),
  lemma: z.string().min(1),
  roiRank: z.number().int().min(1).max(1300),
  clusterId: z.string().min(1),
  wordClass: WordClassSchema,
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(1),
  rawPhrase: z.string().min(1),
  escalatedPhrase: z.string().min(1),
  stressGuide: z.string().min(1),
  primeGloss: z.string().min(1),
  whisperNudge: z.string().min(1),
  promptText: z.string().min(1),
  chips: z.array(IgnitionChipSchema).length(3),
  correctChipId: z.string().min(1),
  contrastWord: z.string().min(1),
  blurbHit: z.string().min(1),
  blurbMiss: z.string().min(1),
  warm2Pills: z.array(Warm2PillSchema).length(3),
});
export type CandidateSlot = z.infer<typeof CandidateSlotSchema>;

export const ParagraphSchema = z
  .object({
    paragraphIdx: z.number().int().min(0),
    baseText: z.string().min(1),
    slots: z.array(CandidateSlotSchema),
  })
  .superRefine((para, ctx) => {
    const sorted = [...para.slots].sort((a, b) => a.startOffset - b.startOffset);
    for (let i = 0; i < sorted.length; i += 1) {
      const slot = sorted[i];
      if (slot.startOffset >= slot.endOffset || slot.endOffset > para.baseText.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Slot ${slot.slotId} offsets [${slot.startOffset}, ${slot.endOffset}) out of bounds for baseText length ${para.baseText.length}`,
          path: ['slots', i],
        });
        continue;
      }
      const slice = para.baseText.slice(slot.startOffset, slot.endOffset);
      if (slice !== slot.rawPhrase) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Slot ${slot.slotId} slice "${slice}" does not match rawPhrase "${slot.rawPhrase}"`,
          path: ['slots', i],
        });
      }
      if (i > 0 && slot.startOffset < sorted[i - 1].endOffset) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Slot ${slot.slotId} overlaps previous slot ${sorted[i - 1].slotId}`,
          path: ['slots', i],
        });
      }
    }
  });
export type Paragraph = z.infer<typeof ParagraphSchema>;

export const CharacterInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  role: z.string().min(1),
  oneLineReminder: z.string().min(1),
});
export type CharacterInfo = z.infer<typeof CharacterInfoSchema>;

export const ScenePackSchema = z.object({
  sceneId: z.string().min(1),
  actId: z.string().min(1),
  actNumber: z.number().int().min(1),
  sceneNumber: z.number().int().min(1),
  globalIndex: z.number().int().min(0),
  title: z.string().min(1),
  chapterSource: z.string().min(1),
  wordCount: z.number().int().min(1),
  recapBlurb: z.string().min(1),
  wellnessCue: z.string().min(1),
  nextSceneTitle: z.string().nullable(),
  paragraphs: z.array(ParagraphSchema).min(1),
  charactersInScene: z.array(z.string()),
});
export type ScenePack = z.infer<typeof ScenePackSchema>;

export const ActPackSchema = z.object({
  actId: z.string().min(1),
  actNumber: z.number().int().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  scenes: z.array(ScenePackSchema).min(1),
});
export type ActPack = z.infer<typeof ActPackSchema>;

export const ClusterMetaSchema = z.object({
  clusterId: z.string().min(1),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  targetDomain: WordClassSchema,
});
export type ClusterMeta = z.infer<typeof ClusterMetaSchema>;

export const LexiconEntrySchema = z.object({
  wordId: z.string().min(1),
  lemma: z.string().min(1),
  roiRank: z.number().int().min(1).max(1300),
  clusterId: z.string().min(1),
  wordClass: WordClassSchema,
  stressGuide: z.string().min(1),
  primeGloss: z.string().min(1),
  contrastWord: z.string().min(1),
});
export type LexiconEntry = z.infer<typeof LexiconEntrySchema>;

export const BookManifestSchema = z.object({
  version: z.string().min(1),
  title: z.string().min(1),
  totalActs: z.number().int().min(1),
  totalScenes: z.number().int().min(1),
  totalWords: z.number().int().min(1),
  clusters: z.array(ClusterMetaSchema).length(32),
  characters: z.array(CharacterInfoSchema).min(1),
  acts: z.array(
    z.object({
      actId: z.string().min(1),
      actNumber: z.number().int().min(1),
      title: z.string().min(1),
      subtitle: z.string().min(1),
      file: z.string().min(1),
      sceneIds: z.array(z.string().min(1)).min(1),
      wordCount: z.number().int().min(1),
    })
  ),
});
export type BookManifest = z.infer<typeof BookManifestSchema>;

export const ColdProofItemSchema = z.object({
  id: z.string().min(1),
  wordId: z.string().min(1),
  lemma: z.string().min(1),
  clusterId: z.string().min(1),
  stressGuide: z.string().min(1),
  sentence: z.string().min(1),
  targetPhrase: z.string().min(1),
  promptText: z.string().min(1),
  chips: z.array(IgnitionChipSchema).length(3),
  correctChipId: z.string().min(1),
  explanation: z.string().min(1),
});
export type ColdProofItem = z.infer<typeof ColdProofItemSchema>;

export const CashOutOptionSchema = z.object({
  id: z.string().min(1),
  word: z.string().min(1),
  wordId: z.string().optional(),
});

export const CashOutItemSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['se', 'tc']),
  actId: z.string().min(1),
  wordIds: z.array(z.string().min(1)).min(1),
  stem: z.string().min(1),
  options: z.array(CashOutOptionSchema).min(5).max(6),
  correctOptionIds: z.array(z.string().min(1)).min(1).max(2),
  explanation: z.string().min(1),
});
export type CashOutItem = z.infer<typeof CashOutItemSchema>;

export const XRayHighlightSchema = z.object({
  wordId: z.string().min(1),
  lemma: z.string().min(1),
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(1),
  plainGloss: z.string().min(1),
});

export const XRayPassageSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  registerLabel: z.string().min(1),
  text: z.string().min(1),
  highlights: z.array(XRayHighlightSchema).min(1),
});
export type XRayPassage = z.infer<typeof XRayPassageSchema>;

export const ExtrasPackSchema = z.object({
  coldProofs: z.array(ColdProofItemSchema),
  cashOuts: z.array(CashOutItemSchema),
  xRayPassages: z.array(XRayPassageSchema),
});
export type ExtrasPack = z.infer<typeof ExtrasPackSchema>;

export const FsrsCardSnapshotSchema = z.object({
  due: z.number(),
  stability: z.number(),
  difficulty: z.number(),
  elapsed_days: z.number(),
  scheduled_days: z.number(),
  learning_steps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.number(),
  last_review: z.number().nullable(),
});
export type FsrsCardSnapshot = z.infer<typeof FsrsCardSnapshotSchema>;

export const WordTierSchema = z.enum([
  'unseen',
  'primed',
  'warm_1',
  'warm_2',
  'cold_proofed',
]);
export type WordTier = z.infer<typeof WordTierSchema>;

export const WordStateSchema = z.object({
  wordId: z.string().min(1),
  clusterId: z.string().min(1),
  card: FsrsCardSnapshotSchema,
  tier: WordTierSchema,
  unassistedHits: z.number().int().min(0),
  recallHits: z.number().int().min(0),
  echoCount: z.number().int().min(0),
  echoPeeked: z.boolean(),
  needsRefresher: z.boolean(),
  lastIgnitedSceneIndex: z.number().int().nullable(),
  firstSceneId: z.string().nullable(),
  firstSceneSentence: z.string().nullable(),
  coldProofed: z.boolean(),
});
export type WordState = z.infer<typeof WordStateSchema>;

export const UserPrefsSchema = z.object({
  id: z.literal('singleton'),
  onboarded: z.boolean(),
  targetScore: z.number().int().min(150).max(163),
  battery1Pct: z.boolean(),
  theme: ThemePreferenceSchema,
  currentActNumber: z.number().int().min(1),
  currentSceneId: z.string().min(1),
  bookmarkParagraphIdx: z.number().int().min(0),
  maxReachedGlobalIndex: z.number().int().min(0).default(0),
  lastActiveAt: z.number(),
});
export type UserPrefs = z.infer<typeof UserPrefsSchema>;

export const SceneHistoryEntrySchema = z.object({
  sceneId: z.string().min(1),
  actId: z.string().min(1),
  globalIndex: z.number().int().min(0),
  completedAt: z.number(),
  ignitedWordIds: z.array(z.string()),
  echoedWordIds: z.array(z.string()),
});
export type SceneHistoryEntry = z.infer<typeof SceneHistoryEntrySchema>;

export const RecoverySnapshotSchema = z.object({
  v: z.literal(2),
  prefs: UserPrefsSchema,
  words: z.array(WordStateSchema),
  scenes: z.array(SceneHistoryEntrySchema),
});
export type RecoverySnapshot = z.infer<typeof RecoverySnapshotSchema>;
