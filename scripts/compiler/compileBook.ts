import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  ActPackSchema,
  BookManifestSchema,
  ExtrasPackSchema,
  LexiconEntrySchema,
  ParagraphSchema,
  type ActPack,
  type BookManifest,
  type CandidateSlot,
  type CashOutItem,
  type ColdProofItem,
  type ExtrasPack,
  type LexiconEntry,
  type Paragraph,
  type ScenePack,
  type WordClass,
  type XRayPassage,
} from '../../src/domain/schema';
import { extractCandidateSpans, type ExtractedSpan } from './offsetBridge';
import { findNonDefiningWords } from './definingVocab';
import {
  CLUSTERS_32,
  CORE_LEXICON_SEED,
  LEXICON_BY_LEMMA,
  MONTE_CRISTO_CHARACTERS,
  VALID_CLUSTER_IDS,
} from './lexiconSeed';
import {
  buildBookPlan,
  fetchStandardEbooksChapter,
  type ActSourceSpec,
  type SceneSourceSpec,
} from './sourceManifest';

interface CliOptions {
  maxActs: number;
  literaryModel: string;
  judgeModel: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  serviceTier: 'standard' | 'flex';
  dryRun: boolean;
  validateOnly: boolean;
  force: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    maxActs: 1,
    literaryModel: 'gemini-4-hydrogen',
    judgeModel: 'gemini-4-hydrogen',
    thinkingLevel: 'high',
    serviceTier: 'standard',
    dryRun: false,
    validateOnly: false,
    force: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--max-acts' && argv[i + 1]) {
      opts.maxActs = Math.max(1, Number(argv[++i]));
    } else if (arg === '--literary-model' && argv[i + 1]) {
      opts.literaryModel = argv[++i];
    } else if (arg === '--judge-model' && argv[i + 1]) {
      opts.judgeModel = argv[++i];
    } else if (arg === '--thinking-level' && argv[i + 1]) {
      opts.thinkingLevel = argv[++i] as CliOptions['thinkingLevel'];
    } else if (arg === '--service-tier' && argv[i + 1]) {
      opts.serviceTier = argv[++i] as CliOptions['serviceTier'];
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--validate-only') {
      opts.validateOnly = true;
    } else if (arg === '--force') {
      opts.force = true;
    }
  }

  return opts;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedKey: string): T[] {
  const arr = [...items];
  let seed = hashString(seedKey);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeWordId(lemma: string): string {
  return lemma
    .toLowerCase()
    .replace(/[^a-z-]/g, '')
    .trim();
}

function getGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GOOGLE_API_KEY or GEMINI_API_KEY in .env');
  }
  return new GoogleGenAI({ apiKey });
}

async function runLiteraryPass(
  ai: GoogleGenAI,
  opts: CliOptions,
  sceneSpec: SceneSourceSpec,
  rawParagraphs: string[],
  priorWords: string[]
): Promise<{ recapBlurb: string; taggedParagraphs: string[] }> {
  const cacheDir = join(process.cwd(), '.cache', 'compiler');
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  const cachePath = join(cacheDir, `pass1-${sceneSpec.sceneId}.txt`);

  let rawOutput: string;
  if (!opts.force && existsSync(cachePath)) {
    console.log(`  [Pass 1 cache hit] ${sceneSpec.sceneId}`);
    rawOutput = readFileSync(cachePath, 'utf-8');
  } else {
    const targetPalette = CORE_LEXICON_SEED.slice(0, 75)
      .map((w) => `${w.lemma} (${w.wordClass})`)
      .join(', ');
    const reuseNote =
      priorWords.length > 0
        ? `\nRECURRING ECHO WORDS FROM EARLIER SCENES (naturally weave 15-20 of these where they fit the plot so readers get organic repetition): ${priorWords.slice(0, 40).join(', ')}\n`
        : '';

    const sourceText = rawParagraphs.join('\n\n').slice(0, 16000);

    const systemInstruction = `You are a master prestige-TV showrunner and literary line editor adapting Alexandre Dumas's 1846 novel "The Count of Monte Cristo" into a gripping, effortless modern English mobile reading stream for TOEFL-100 readers learning GRE Verbal vocabulary.

STRICT RULES:
1. PURE PROSE ONLY — NO markdown headers, NO bullet lists, NO JSON, NO commentary, NO emojis.
2. First line MUST be: RECAP: <1-2 crisp sentences summarizing where the story stands right before or at the start of this scene, strictly never mentioning time away or reading habits>.
3. Followed by a blank line and 12-18 brisk, dramatic paragraphs totaling 820-960 words of clean narrative prose (preserving ~80% of Dumas's sharp dialogue bite, trimming Victorian drag and nautical bloat).
4. BIDIRECTIONAL BASETEXT PURITY RULE:
   - Permanently replace zero-ROI 19th-century nautical/period jargon ("anchor a-cockbill", "clewlines", "supercargo", "methinks", "'tis", untranslated French snippets) with crisp modern TOEFL-100 English.
   - NEVER leave unmanaged GRE-level words (like obsequious, insolent, recrimination, fealty, entreaty, covetous, frivolous, perfidious, etc.) in plain prose! Every GRE-level word MUST be wrapped in an inline bilingual-register marker:
     [[plain TOEFL-100 phrase -> GRE word or short GRE phrase]]
   - Both sides MUST be 100% grammatical and idiomatic in the sentence independently! Watch articles ("a" vs "an"): if needed include the article inside both sides, e.g., [[a fawning -> an obsequious]] or [[an overly eager -> an obsequious]].
   - Include 38-46 [[plain -> GRE]] markers spread evenly across the scene (2-4 per paragraph, never adjacent/nested), covering all four GRE word classes: attitude_posture, scalar_degree, logical_operator (belie, corroborate, forestall, assuage, exacerbate, etc.), and polysemy_trap (qualify, check, temper, husband, disinterested, harbor, etc.).
   - Prefer single-word GRE inflections on the right side (e.g., [[masked -> belied]], [[fawning -> obsequious]], [[quietly hold back -> check]], [[softened with limits -> qualified]]).`;

    const userPrompt = `SCENE: ${sceneSpec.title} (${sceneSpec.chapterSource})
TARGET HIGH-YIELD GRE PALETTE (draw heavily from these + any native Dumas GRE words you harvest):
${targetPalette}
${reuseNote}
SOURCE 1846 CHAPTER TEXT:
${sourceText}

Write the modernized Showrunner Cut scene now (820-960 words, 38-46 inline [[plain -> GRE]] markers):`;

    console.log(
      `  [Pass 1 LLM] ${sceneSpec.sceneId} via ${opts.literaryModel} (thinking=${opts.thinkingLevel})...`
    );

    const interaction = await ai.interactions.create({
      model: opts.literaryModel,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      generation_config: {
        thinking_level: opts.thinkingLevel,
        temperature: 0.7,
      },
    });

    rawOutput = (interaction.output_text ?? '').trim();
    if (!rawOutput) {
      throw new Error(`Pass 1 returned empty text for ${sceneSpec.sceneId}`);
    }
    writeFileSync(cachePath, rawOutput, 'utf-8');
  }

  const lines = rawOutput.split(/\r?\n/);
  let recapBlurb = `${sceneSpec.title} in Marseille.`;
  let bodyStartIdx = 0;

  for (let i = 0; i < Math.min(lines.length, 5); i += 1) {
    const line = lines[i].trim();
    if (/^RECAP:/i.test(line)) {
      recapBlurb = line.replace(/^RECAP:\s*/i, '').trim();
      bodyStartIdx = i + 1;
      break;
    }
  }

  const bodyText = lines.slice(bodyStartIdx).join('\n').trim();
  const taggedParagraphs = bodyText
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0 && !p.startsWith('#'));

  return { recapBlurb, taggedParagraphs };
}

interface JudgeSlotPayload {
  idx: number;
  accept: boolean;
  lemma: string;
  wordClass: WordClass;
  clusterId: string;
  stressGuide: string;
  primeGloss: string;
  whisperNudge: string;
  promptText: string;
  correctChip: string;
  distractor1: string;
  distractor2: string;
  contrastWord: string;
  blurbHit: string;
  blurbMiss: string;
  warm2Decoy1: string;
  warm2Decoy1Note: string;
  warm2Decoy2: string;
  warm2Decoy2Note: string;
}

const JUDGE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    slots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          idx: { type: 'integer' },
          accept: { type: 'boolean' },
          lemma: { type: 'string' },
          wordClass: {
            type: 'string',
            enum: [
              'attitude_posture',
              'scalar_degree',
              'logical_operator',
              'polysemy_trap',
            ],
          },
          clusterId: {
            type: 'string',
            enum: CLUSTERS_32.map((c) => c.clusterId),
          },
          stressGuide: { type: 'string' },
          primeGloss: { type: 'string' },
          whisperNudge: { type: 'string' },
          promptText: { type: 'string' },
          correctChip: { type: 'string' },
          distractor1: { type: 'string' },
          distractor2: { type: 'string' },
          contrastWord: { type: 'string' },
          blurbHit: { type: 'string' },
          blurbMiss: { type: 'string' },
          warm2Decoy1: { type: 'string' },
          warm2Decoy1Note: { type: 'string' },
          warm2Decoy2: { type: 'string' },
          warm2Decoy2Note: { type: 'string' },
        },
        required: [
          'idx',
          'accept',
          'lemma',
          'wordClass',
          'clusterId',
          'stressGuide',
          'primeGloss',
          'whisperNudge',
          'promptText',
          'correctChip',
          'distractor1',
          'distractor2',
          'contrastWord',
          'blurbHit',
          'blurbMiss',
          'warm2Decoy1',
          'warm2Decoy1Note',
          'warm2Decoy2',
          'warm2Decoy2Note',
        ],
      },
    },
  },
  required: ['slots'],
};

interface IndexedRawSpan {
  idx: number;
  paragraphIdx: number;
  span: ExtractedSpan;
  sentenceContext: string;
}

async function runPsychometricJudgePass(
  ai: GoogleGenAI,
  opts: CliOptions,
  sceneSpec: SceneSourceSpec,
  items: IndexedRawSpan[]
): Promise<Map<number, JudgeSlotPayload>> {
  const cacheDir = join(process.cwd(), '.cache', 'compiler');
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  const cachePath = join(cacheDir, `pass3-${sceneSpec.sceneId}.json`);

  let judgedList: JudgeSlotPayload[];

  if (!opts.force && existsSync(cachePath)) {
    console.log(`  [Pass 3 cache hit] ${sceneSpec.sceneId}`);
    judgedList = JSON.parse(readFileSync(cachePath, 'utf-8')) as JudgeSlotPayload[];
  } else {
    const clusterList = CLUSTERS_32.map(
      (c) => `${c.clusterId} (${c.targetDomain}: ${c.name})`
    ).join('\n');

    const payloadLines = items.map(
      (item) =>
        `[${item.idx}] raw="${item.span.rawPhrase}" -> gre="${item.span.escalatedPhrase}" | context: "${item.sentenceContext}"`
    );

    const systemInstruction = `You are an ETS GRE Verbal psychometrician and lexical editor.
For each candidate lexical upgrade in a modernized Monte Cristo scene:
1. Judge grammatical, collocational, and register fit in context (accept=false ONLY if the replacement is ungrammatical, unnatural, or flips meaning awkwardly).
2. Extract the dictionary base lemma (lowercase single word whenever possible, stripping articles like "a/an/the").
3. Classify into one of 4 psychometric classes:
   - attitude_posture: 1 exact referent+posture chip; 1 referent/domain-shift distractor; 1 neighboring-posture distractor tied to contrastWord.
   - scalar_degree: 3 ordered intensity steps on the same scale.
   - logical_operator: 3 directional logic arrows (zero forced emotion).
   - polysemy_trap: 1 GRE secondary sense; 1 everyday TOEFL primary-sense trap; 1 scalar overshoot.
4. ZERO CHAIN-LOOKUP DEFINING VOCABULARY RULE (CRITICAL):
   - ALL THREE CHIPS (correctChip, distractor1, distractor2) and primeGloss MUST use ONLY effortless everyday A2/B1 English (Longman 2000 Defining Vocabulary: "lying", "fake", "stingy", "bossy", "calm down", "hold back", "make worse", "short-lived", "hide truth").
   - NEVER use C1/C2 or literary words like "deceit", "servile", "fawning", "caustic", "vindictive", "appease", "brazen", "malice", "contemptuous", "scornful", "terse", "treacherous", "condescending", "unadorned", "domineering", "guile", "pretense", "fickle" inside primeGloss or chips! Defining a GRE word with another hard word is strictly forbidden.
   - Chips must be concise (3-6 words, matched length, NO dictionary-ese, NO double-correct ambiguity).
5. stressGuide MUST use plain-letter capitalized stressed syllable with middle dots (e.g., "ob·SEE·kwee·us", "bi·LY"), ZERO IPA symbols.
6. primeGloss MUST be strictly 1-2 ultra-simple everyday words (<= 16 characters, e.g., "two-faced", "fake-nice", "hold back", "short-lived") so it floats cleanly above the word without crowding neighbors.
7. blurbHit & blurbMiss: crisp 1-sentence conversational English (zero emojis, zero scolding). blurbMiss MUST name the exact contrastWord or TOEFL trap.
8. warm2Decoy1 & warm2Decoy2: two real GRE words (orthographic or semantic twins) matched in part of speech to escalatedPhrase, each with a dry 1-line comedic tonal mismatch note.

VALID CLUSTERS:
${clusterList}`;

    console.log(
      `  [Pass 3 Judge LLM] ${sceneSpec.sceneId} (${items.length} spans) via ${opts.judgeModel}...`
    );

    const interaction = await ai.interactions.create({
      model: opts.judgeModel,
      system_instruction: systemInstruction,
      input: `Evaluate and build psychometric payloads for these ${items.length} candidate slots:\n\n${payloadLines.join('\n')}`,
      store: false,
      generation_config: {
        thinking_level: opts.thinkingLevel,
        temperature: 0.25,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: JUDGE_RESPONSE_SCHEMA,
      },
    });

    const text = interaction.output_text ?? '';
    const parsed = JSON.parse(text) as { slots: JudgeSlotPayload[] };
    judgedList = parsed.slots ?? [];
    writeFileSync(cachePath, JSON.stringify(judgedList, null, 2), 'utf-8');
  }

  const map = new Map<number, JudgeSlotPayload>();
  for (const item of judgedList) {
    map.set(item.idx, item);
  }
  return map;
}

function buildDryRunJudge(items: IndexedRawSpan[]): Map<number, JudgeSlotPayload> {
  const map = new Map<number, JudgeSlotPayload>();
  for (const item of items) {
    const cleanToken = item.span.escalatedPhrase
      .replace(/^(a|an|the)\s+/i, '')
      .split(/\s+/)[0]
      .toLowerCase();
    const seed = LEXICON_BY_LEMMA.get(cleanToken);
    map.set(item.idx, {
      idx: item.idx,
      accept: true,
      lemma: seed?.lemma ?? cleanToken,
      wordClass: seed?.wordClass ?? 'attitude_posture',
      clusterId: seed?.clusterId ?? 'deceit-betrayal',
      stressGuide: seed?.stressGuide ?? cleanToken.toUpperCase(),
      primeGloss: seed?.primeGloss ?? item.span.rawPhrase.slice(0, 24),
      whisperNudge: 'Read the surrounding beat for the character’s hidden motive.',
      promptText: `What does "${item.span.escalatedPhrase}" signal here?`,
      correctChip: item.span.rawPhrase,
      distractor1: 'genuinely warm and open',
      distractor2: 'casually indifferent to outcomes',
      contrastWord: seed?.contrastWord ?? 'candid',
      blurbHit: `Clean read—"${item.span.escalatedPhrase}" sharpens "${item.span.rawPhrase}" without softening the bite.`,
      blurbMiss: `Not "${seed?.contrastWord ?? 'candid'}"—here "${item.span.escalatedPhrase}" carries the sharper subtext "${item.span.rawPhrase}".`,
      warm2Decoy1: 'laconic',
      warm2Decoy1Note: 'Too terse—this beat is about posture, not saving syllables.',
      warm2Decoy2: 'ephemeral',
      warm2Decoy2Note: 'That measures duration, not what happens in this line.',
    });
  }
  return map;
}

function extractSentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const sentStart = Math.max(
    before.lastIndexOf('. ') + 2,
    before.lastIndexOf('! ') + 2,
    before.lastIndexOf('? ') + 2,
    0
  );
  const nextPeriod = after.search(/[.!?](\s|$)/);
  const sentEnd = nextPeriod === -1 ? text.length : end + nextPeriod + 1;
  return text.slice(sentStart, sentEnd).trim();
}

const EXTRAS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    coldProofs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          wordId: { type: 'string' },
          lemma: { type: 'string' },
          sentence: { type: 'string' },
          targetPhrase: { type: 'string' },
          promptText: { type: 'string' },
          correctChip: { type: 'string' },
          distractor1: { type: 'string' },
          distractor2: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: [
          'wordId',
          'lemma',
          'sentence',
          'targetPhrase',
          'promptText',
          'correctChip',
          'distractor1',
          'distractor2',
          'explanation',
        ],
      },
    },
    cashOuts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: ['se', 'tc'] },
          stem: { type: 'string' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                word: { type: 'string' },
                wordId: { type: 'string' },
              },
              required: ['id', 'word'],
            },
          },
          correctOptionIds: {
            type: 'array',
            items: { type: 'string' },
          },
          explanation: { type: 'string' },
        },
        required: ['id', 'type', 'stem', 'options', 'correctOptionIds', 'explanation'],
      },
    },
    xRayPassages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          registerLabel: { type: 'string' },
          text: { type: 'string' },
          targetWords: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                wordId: { type: 'string' },
                surfaceForm: { type: 'string' },
                plainGloss: { type: 'string' },
              },
              required: ['wordId', 'surfaceForm', 'plainGloss'],
            },
          },
        },
        required: ['id', 'title', 'registerLabel', 'text', 'targetWords'],
      },
    },
  },
  required: ['coldProofs', 'cashOuts', 'xRayPassages'],
};

async function buildExtrasPack(
  ai: GoogleGenAI | null,
  opts: CliOptions,
  actPacks: ActPack[],
  lexiconMap: Map<string, LexiconEntry>
): Promise<ExtrasPack> {
  const cacheDir = join(process.cwd(), '.cache', 'compiler');
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  const cachePath = join(cacheDir, `extras-acts-${actPacks.length}.json`);

  // Collect all unique words appearing in compiled acts
  const compiledWordCounts = new Map<string, { entry: LexiconEntry; count: number }>();
  for (const act of actPacks) {
    for (const scene of act.scenes) {
      for (const para of scene.paragraphs) {
        for (const slot of para.slots) {
          const existing = compiledWordCounts.get(slot.wordId);
          const entry = lexiconMap.get(slot.wordId);
          if (!entry) continue;
          if (existing) {
            existing.count += 1;
          } else {
            compiledWordCounts.set(slot.wordId, { entry, count: 1 });
          }
        }
      }
    }
  }

  const rankedWords = [...compiledWordCounts.values()]
    .sort((a, b) => a.entry.roiRank - b.entry.roiRank)
    .slice(0, 28)
    .map((x) => x.entry);

  if (opts.dryRun || !ai) {
    const coldProofs: ColdProofItem[] = rankedWords.slice(0, 12).map((w, idx) => ({
      id: `cp-${w.wordId}-${idx}`,
      wordId: w.wordId,
      lemma: w.lemma,
      clusterId: w.clusterId,
      stressGuide: w.stressGuide,
      sentence: `Archival reviewers noted that the committee's ${w.lemma} stance complicated later municipal audits.`,
      targetPhrase: w.lemma,
      promptText: `In this dry archival sentence, what does "${w.lemma}" convey?`,
      chips: [
        { id: 'a', text: w.primeGloss, isCorrect: true },
        { id: 'b', text: 'strictly procedural neutrality', isCorrect: false },
        { id: 'c', text: 'unexpected technical precision', isCorrect: false },
      ],
      correctChipId: 'a',
      explanation: `In formal register, "${w.lemma}" signals ${w.primeGloss}.`,
    }));

    const firstWord = rankedWords[0];
    const secondWord = rankedWords[1] ?? firstWord;
    const cashOuts: CashOutItem[] = [
      {
        id: 'co-act-01-1',
        type: 'tc',
        actId: 'act-01',
        wordIds: [firstWord.wordId],
        stem: `Far from offering impartial counsel, the clerk's ____ tone revealed he was angling for a promotion.`,
        options: [
          { id: 'a', word: firstWord.lemma, wordId: firstWord.wordId },
          { id: 'b', word: 'impartial' },
          { id: 'c', word: 'detached' },
          { id: 'd', word: 'skeptical' },
          { id: 'e', word: 'modest' },
        ],
        correctOptionIds: ['a'],
        explanation: `The contrast "Far from offering impartial counsel" points straight to "${firstWord.lemma}" (${firstWord.primeGloss}).`,
      },
      {
        id: 'co-act-01-2',
        type: 'se',
        actId: 'act-01',
        wordIds: [secondWord.wordId],
        stem: `Although witnesses praised the treaty's surface optimism, later dispatches ____ its promise of lasting calm.`,
        options: [
          { id: 'a', word: secondWord.lemma, wordId: secondWord.wordId },
          { id: 'b', word: 'contradicted' },
          { id: 'c', word: 'bolstered' },
          { id: 'd', word: 'echoed' },
          { id: 'e', word: 'simplified' },
          { id: 'f', word: 'financed' },
        ],
        correctOptionIds: ['a', 'b'],
        explanation: `The pivot "Although" requires two equivalent words meaning undercut or contradicted.`,
      },
    ];

    const w0 = rankedWords[0];
    const w1 = rankedWords[1] ?? w0;
    const w2 = rankedWords[2] ?? w0;
    const pText = `Historians reviewing nineteenth-century maritime trade often note how ${w0.lemma} officials could ${w1.lemma} municipal records while projecting a ${w2.lemma} public posture.`;
    const highlights = [w0, w1, w2]
      .map((w) => {
        const idx = pText.indexOf(w.lemma);
        return idx >= 0
          ? {
              wordId: w.wordId,
              lemma: w.lemma,
              startOffset: idx,
              endOffset: idx + w.lemma.length,
              plainGloss: w.primeGloss,
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const xRayPassages: XRayPassage[] = [
      {
        id: 'xray-1',
        title: 'Maritime Commerce & Civic Rhetoric',
        registerLabel: 'GRE Academic History Register',
        text: pText,
        highlights,
      },
    ];

    return { coldProofs, cashOuts, xRayPassages };
  }

  let rawExtras: {
    coldProofs: Array<{
      wordId: string;
      lemma: string;
      sentence: string;
      targetPhrase: string;
      promptText: string;
      correctChip: string;
      distractor1: string;
      distractor2: string;
      explanation: string;
    }>;
    cashOuts: Array<{
      id: string;
      type: 'se' | 'tc';
      stem: string;
      options: Array<{ id: string; word: string; wordId?: string }>;
      correctOptionIds: string[];
      explanation: string;
    }>;
    xRayPassages: Array<{
      id: string;
      title: string;
      registerLabel: string;
      text: string;
      targetWords: Array<{
        wordId: string;
        surfaceForm: string;
        plainGloss: string;
      }>;
    }>;
  };

  if (!opts.force && existsSync(cachePath)) {
    console.log('  [Extras cache hit]');
    rawExtras = JSON.parse(readFileSync(cachePath, 'utf-8'));
  } else {
    const wordInventory = rankedWords
      .map((w) => `- wordId="${w.wordId}", lemma="${w.lemma}", gloss="${w.primeGloss}", class="${w.wordClass}"`)
      .join('\n');

    console.log(`  [Extras LLM] Generating Cold Proofs, Cash-Out SE/TC, and GRE X-Ray passages...`);
    const interaction = await ai.interactions.create({
      model: opts.judgeModel,
      system_instruction: `You are an official ETS GRE Verbal item writer.
Generate three authentic exam-transfer datasets using ONLY the provided compiled word inventory (plus TOEFL-100 baseline words for non-target distractors):
1. coldProofs (16 items): Dry, academic/historical/scientific 1-2 sentence Cold ETS-Grade sentences completely stripped of Monte Cristo emotion. Each MUST contain the exact targetPhrase from the word inventory and 3 crisp plain-English chips (3-6 words, 1 correct).
2. cashOuts (4 items for act-01: 2 'tc' items with 5 options and 1 correctOptionId; 2 'se' items with 6 options and 2 equivalent correctOptionIds): Every correct answer MUST come from the compiled word inventory (set wordId to match the inventory wordId) or be a clean TOEFL-100 synonym pair where at least one answer is from the inventory! All distractors must be clean TOEFL-100 words or other words from the inventory (NEVER obscure unseen GRE words!).
3. xRayPassages (3 passages, ~65-85 words each): Dense authentic GRE academic/criticism/history paragraphs weaving 5-7 words from the compiled inventory naturally. Each targetWords entry MUST specify the exact surfaceForm substring present verbatim in text.

ZERO emojis. 100% crisp all-English.`,
      input: `COMPILED WORD INVENTORY FROM ACT 1:\n${wordInventory}\n\nGenerate the JSON extras pack now.`,
      store: false,
      generation_config: {
        thinking_level: opts.thinkingLevel,
        temperature: 0.3,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRAS_RESPONSE_SCHEMA,
      },
    });

    rawExtras = JSON.parse(interaction.output_text ?? '{}');
    writeFileSync(cachePath, JSON.stringify(rawExtras, null, 2), 'utf-8');
  }

  const coldProofs: ColdProofItem[] = [];
  for (let i = 0; i < (rawExtras.coldProofs ?? []).length; i += 1) {
    const item = rawExtras.coldProofs[i];
    const wid = normalizeWordId(item.wordId || item.lemma);
    const lex = lexiconMap.get(wid);
    if (!lex) continue;
    const rawChips = [
      { id: 'c1', text: item.correctChip.trim(), isCorrect: true },
      { id: 'c2', text: item.distractor1.trim(), isCorrect: false },
      { id: 'c3', text: item.distractor2.trim(), isCorrect: false },
    ];
    const shuffled = deterministicShuffle(rawChips, `cp-${wid}-${i}`);
    const correctId = shuffled.find((c) => c.isCorrect)?.id ?? 'c1';
    coldProofs.push({
      id: `cp-${wid}-${i}`,
      wordId: wid,
      lemma: lex.lemma,
      clusterId: lex.clusterId,
      stressGuide: lex.stressGuide,
      sentence: item.sentence.trim(),
      targetPhrase: item.targetPhrase.trim(),
      promptText: item.promptText.trim(),
      chips: shuffled,
      correctChipId: correctId,
      explanation: item.explanation.trim(),
    });
  }

  const cashOuts: CashOutItem[] = [];
  for (let i = 0; i < (rawExtras.cashOuts ?? []).length; i += 1) {
    const co = rawExtras.cashOuts[i];
    const expectedOptions = co.type === 'se' ? 6 : 5;
    const expectedCorrect = co.type === 'se' ? 2 : 1;
    if (!co.options || co.options.length < 5 || co.options.length > 6) continue;
    if (co.correctOptionIds.length !== expectedCorrect) continue;
    if (co.options.length !== expectedOptions) continue;

    const matchedWordIds = co.options
      .map((o) => (o.wordId ? normalizeWordId(o.wordId) : normalizeWordId(o.word)))
      .filter((wid) => lexiconMap.has(wid));

    if (matchedWordIds.length === 0) continue;

    cashOuts.push({
      id: co.id || `co-act-01-${i + 1}`,
      type: co.type,
      actId: 'act-01',
      wordIds: [...new Set(matchedWordIds)],
      stem: co.stem.trim(),
      options: co.options.map((o, idx) => ({
        id: o.id || String.fromCharCode(97 + idx),
        word: o.word.trim(),
        wordId: o.wordId && lexiconMap.has(normalizeWordId(o.wordId))
          ? normalizeWordId(o.wordId)
          : lexiconMap.has(normalizeWordId(o.word))
            ? normalizeWordId(o.word)
            : undefined,
      })),
      correctOptionIds: co.correctOptionIds,
      explanation: co.explanation.trim(),
    });
  }

  const xRayPassages: XRayPassage[] = [];
  for (let i = 0; i < (rawExtras.xRayPassages ?? []).length; i += 1) {
    const p = rawExtras.xRayPassages[i];
    const text = p.text.trim();
    const highlights: XRayPassage['highlights'] = [];
    const usedRanges: Array<[number, number]> = [];

    for (const tw of p.targetWords ?? []) {
      const wid = normalizeWordId(tw.wordId);
      const lex = lexiconMap.get(wid);
      if (!lex) continue;
      const surface = tw.surfaceForm.trim();
      if (!surface) continue;
      const regex = new RegExp(`\\b${surface.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const match = regex.exec(text);
      if (!match) continue;
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = usedRanges.some(([s, e]) => start < e && end > s);
      if (overlaps) continue;
      usedRanges.push([start, end]);
      highlights.push({
        wordId: wid,
        lemma: lex.lemma,
        startOffset: start,
        endOffset: end,
        plainGloss: tw.plainGloss.trim() || lex.primeGloss,
      });
    }

    if (highlights.length >= 2) {
      highlights.sort((a, b) => a.startOffset - b.startOffset);
      xRayPassages.push({
        id: p.id || `xray-${i + 1}`,
        title: p.title.trim(),
        registerLabel: p.registerLabel.trim(),
        text,
        highlights,
      });
    }
  }

  return { coldProofs, cashOuts, xRayPassages };
}

function validateCompiledPacks(): void {
  const packsDir = join(process.cwd(), 'public', 'packs');
  const manifestRaw = JSON.parse(
    readFileSync(join(packsDir, 'manifest.json'), 'utf-8')
  );
  const manifest = BookManifestSchema.parse(manifestRaw);
  for (const cluster of manifest.clusters) {
    const oov = [
      ...findNonDefiningWords(cluster.name),
      ...findNonDefiningWords(cluster.subtitle),
    ];
    if (oov.length > 0) {
      throw new Error(
        `Out-of-frequency word(s) [${oov.join(', ')}] in cluster ${cluster.clusterId}`
      );
    }
  }

  const lexiconRaw = JSON.parse(
    readFileSync(join(packsDir, 'lexicon.json'), 'utf-8')
  ) as unknown[];
  const lexicon = lexiconRaw.map((e) => LexiconEntrySchema.parse(e));

  const extrasRaw = JSON.parse(
    readFileSync(join(packsDir, 'extras.json'), 'utf-8')
  );
  const extras = ExtrasPackSchema.parse(extrasRaw);

  let totalSlots = 0;
  let totalWords = 0;
  for (const actMeta of manifest.acts) {
    const actPath = join(packsDir, actMeta.file);
    const actRaw = JSON.parse(readFileSync(actPath, 'utf-8'));
    const act = ActPackSchema.parse(actRaw);
    for (const scene of act.scenes) {
      const slotCount = scene.paragraphs.reduce((acc, p) => acc + p.slots.length, 0);
      totalSlots += slotCount;
      totalWords += scene.wordCount;
      for (const para of scene.paragraphs) {
        if (para.baseText.includes('[[') || para.baseText.includes(']]')) {
          throw new Error(`Unclean bracket left in ${scene.sceneId} p${para.paragraphIdx}`);
        }
        for (const sl of para.slots) {
          const glossOov = findNonDefiningWords(sl.primeGloss);
          if (glossOov.length > 0) {
            throw new Error(
              `Out-of-frequency defining word(s) [${glossOov.join(', ')}] in ${scene.sceneId} ${sl.lemma} primeGloss "${sl.primeGloss}"`
            );
          }
        }
      }
      console.log(
        `  [OK] ${scene.sceneId}: ${scene.wordCount} words, ${slotCount} verified CandidateSlots`
      );
    }
  }

  console.log(
    `Validation PASSED: ${manifest.acts.length} act(s), ${manifest.totalScenes} scene(s), ${totalWords} words, ${totalSlots} verified slots, ${lexicon.length} lexicon entries, ${extras.coldProofs.length} Cold Proofs, ${extras.cashOuts.length} Cash-Outs, ${extras.xRayPassages.length} X-Ray passages.`
  );
}

async function compileActs(opts: CliOptions): Promise<void> {
  const fullPlan = buildBookPlan();
  const targetActs: ActSourceSpec[] = fullPlan.slice(0, opts.maxActs);

  console.log(
    `GREFF Compiler starting: ${targetActs.length} act(s) (--max-acts ${opts.maxActs}), literary=${opts.literaryModel}, judge=${opts.judgeModel}, dryRun=${opts.dryRun}`
  );

  const ai = opts.dryRun ? null : getGenAiClient();
  const lexiconMap = new Map<string, LexiconEntry>(
    CORE_LEXICON_SEED.map((w) => [w.wordId, w])
  );
  let nextDynamicRank = 360;

  const compiledActs: ActPack[] = [];
  const seenWordsAcrossScenes: string[] = [];

  for (const actSpec of targetActs) {
    console.log(`\nCompiling ${actSpec.title} (${actSpec.scenes.length} scenes)...`);
    const compiledScenes: ScenePack[] = [];

    for (const sceneSpec of actSpec.scenes) {
      const rawChapterParagraphs = await fetchStandardEbooksChapter(sceneSpec.chapterNumber);

      let recapBlurb: string;
      let taggedParagraphs: string[];

      if (opts.dryRun || !ai) {
        recapBlurb = `${sceneSpec.title} opens in Marseille as Edmond Dantès steps ashore.`;
        taggedParagraphs = rawChapterParagraphs.slice(0, 10).map((p, idx) =>
          idx === 0
            ? `${p} He gave [[an overly eager -> an obsequious]] smile that [[masked -> belied]] his envy.`
            : p
        );
      } else {
        const res = await runLiteraryPass(
          ai,
          opts,
          sceneSpec,
          rawChapterParagraphs,
          seenWordsAcrossScenes
        );
        recapBlurb = res.recapBlurb;
        taggedParagraphs = res.taggedParagraphs;
      }

      // Pass 2: Deterministic Offset Bridge
      const extractedParagraphs = taggedParagraphs.map((tp) => extractCandidateSpans(tp));
      const flatSpans: IndexedRawSpan[] = [];
      extractedParagraphs.forEach((ep, pIdx) => {
        for (const span of ep.spans) {
          flatSpans.push({
            idx: flatSpans.length,
            paragraphIdx: pIdx,
            span,
            sentenceContext: extractSentenceAround(
              ep.baseText,
              span.startOffset,
              span.endOffset
            ),
          });
        }
      });

      // Pass 3: Psychometric & Judge Pass
      const judgeMap =
        opts.dryRun || !ai
          ? buildDryRunJudge(flatSpans)
          : await runPsychometricJudgePass(ai, opts, sceneSpec, flatSpans);

      // Assemble verified Paragraphs
      const paragraphs: Paragraph[] = [];
      let acceptedCount = 0;

      for (let pIdx = 0; pIdx < extractedParagraphs.length; pIdx += 1) {
        const ep = extractedParagraphs[pIdx];
        const paraSpans = flatSpans.filter((s) => s.paragraphIdx === pIdx);
        const verifiedSlots: CandidateSlot[] = [];

        for (const item of paraSpans) {
          const judged = judgeMap.get(item.idx);
          if (!judged || !judged.accept) continue;

          const lemma = normalizeWordId(judged.lemma || item.span.escalatedPhrase);
          if (!lemma || lemma.length < 3) continue;

          const existingLex = lexiconMap.get(lemma);
          const clusterId = VALID_CLUSTER_IDS.has(judged.clusterId)
            ? judged.clusterId
            : existingLex?.clusterId ?? 'deceit-betrayal';

          const roiRank =
            existingLex?.roiRank ?? Math.min(1250, (nextDynamicRank += 7));

          if (!existingLex) {
            lexiconMap.set(lemma, {
              wordId: lemma,
              lemma,
              roiRank,
              clusterId,
              wordClass: judged.wordClass,
              stressGuide: judged.stressGuide,
              primeGloss: judged.primeGloss,
              contrastWord: judged.contrastWord,
            });
          }

          const slotId = `${sceneSpec.sceneId}-p${pIdx}-${verifiedSlots.length}`;
          const rawChips = [
            { id: 'c1', text: judged.correctChip.trim(), isCorrect: true },
            { id: 'c2', text: judged.distractor1.trim(), isCorrect: false },
            { id: 'c3', text: judged.distractor2.trim(), isCorrect: false },
          ];
          const shuffledChips = deterministicShuffle(rawChips, slotId);
          const correctChipId = shuffledChips.find((c) => c.isCorrect)?.id ?? 'c1';

          const targetWordForWarm2 = item.span.escalatedPhrase
            .replace(/^(a|an|the)\s+/i, '')
            .trim();
          const warm2Raw = [
            {
              word: targetWordForWarm2 || lemma,
              isCorrect: true,
              mismatchNote: '',
            },
            {
              word: judged.warm2Decoy1.trim() || judged.contrastWord,
              isCorrect: false,
              mismatchNote:
                judged.warm2Decoy1Note.trim() ||
                'Close in shape, wrong tone for this line.',
            },
            {
              word: judged.warm2Decoy2.trim() || 'laconic',
              isCorrect: false,
              mismatchNote:
                judged.warm2Decoy2Note.trim() ||
                'Doesn’t match what the character is actually doing here.',
            },
          ];
          const shuffledWarm2 = deterministicShuffle(warm2Raw, `${slotId}-w2`);

          verifiedSlots.push({
            slotId,
            wordId: lemma,
            lemma,
            roiRank,
            clusterId,
            wordClass: judged.wordClass,
            startOffset: item.span.startOffset,
            endOffset: item.span.endOffset,
            rawPhrase: item.span.rawPhrase,
            escalatedPhrase: item.span.escalatedPhrase,
            stressGuide: judged.stressGuide.trim(),
            primeGloss: judged.primeGloss.trim(),
            whisperNudge: judged.whisperNudge.trim(),
            promptText: judged.promptText.trim(),
            chips: shuffledChips,
            correctChipId,
            contrastWord: judged.contrastWord.trim(),
            blurbHit: judged.blurbHit.trim(),
            blurbMiss: judged.blurbMiss.trim(),
            warm2Pills: shuffledWarm2,
          });

          if (!seenWordsAcrossScenes.includes(lemma)) {
            seenWordsAcrossScenes.push(lemma);
          }
          acceptedCount += 1;
        }

        const validatedPara = ParagraphSchema.parse({
          paragraphIdx: pIdx,
          baseText: ep.baseText,
          slots: verifiedSlots,
        });
        paragraphs.push(validatedPara);
      }

      const sceneWordCount = paragraphs.reduce(
        (acc, p) => acc + countWords(p.baseText),
        0
      );

      compiledScenes.push({
        sceneId: sceneSpec.sceneId,
        actId: sceneSpec.actId,
        actNumber: sceneSpec.actNumber,
        sceneNumber: sceneSpec.sceneNumber,
        globalIndex: sceneSpec.globalIndex,
        title: sceneSpec.title,
        chapterSource: sceneSpec.chapterSource,
        wordCount: sceneWordCount,
        recapBlurb,
        wellnessCue: sceneSpec.wellnessCue,
        nextSceneTitle: sceneSpec.nextSceneTitle,
        paragraphs,
        charactersInScene: sceneSpec.focusCharacters,
      });

      console.log(
        `  [Compiled] ${sceneSpec.sceneId}: ${sceneWordCount} words, ${acceptedCount}/${flatSpans.length} slots accepted`
      );
    }

    const validatedAct = ActPackSchema.parse({
      actId: actSpec.actId,
      actNumber: actSpec.actNumber,
      title: actSpec.title,
      subtitle: actSpec.subtitle,
      scenes: compiledScenes,
    });
    compiledActs.push(validatedAct);
  }

  // Write static packs to public/packs/
  const packsDir = join(process.cwd(), 'public', 'packs');
  const actsDir = join(packsDir, 'acts');
  if (!existsSync(actsDir)) mkdirSync(actsDir, { recursive: true });

  for (const act of compiledActs) {
    writeFileSync(
      join(actsDir, `${act.actId}.json`),
      JSON.stringify(act, null, 2),
      'utf-8'
    );
  }

  const lexiconList = [...lexiconMap.values()].sort((a, b) => a.roiRank - b.roiRank);
  writeFileSync(
    join(packsDir, 'lexicon.json'),
    JSON.stringify(lexiconList, null, 2),
    'utf-8'
  );

  const manifest: BookManifest = BookManifestSchema.parse({
    version: '1.0.0',
    title: 'The Count of Monte Cristo — Showrunner Cut',
    totalActs: compiledActs.length,
    totalScenes: compiledActs.reduce((acc, a) => acc + a.scenes.length, 0),
    totalWords: compiledActs.reduce(
      (acc, a) => acc + a.scenes.reduce((sAcc, s) => sAcc + s.wordCount, 0),
      0
    ),
    clusters: CLUSTERS_32,
    characters: MONTE_CRISTO_CHARACTERS,
    acts: compiledActs.map((act) => ({
      actId: act.actId,
      actNumber: act.actNumber,
      title: act.title,
      subtitle: act.subtitle,
      file: `acts/${act.actId}.json`,
      sceneIds: act.scenes.map((s) => s.sceneId),
      wordCount: act.scenes.reduce((acc, s) => acc + s.wordCount, 0),
    })),
  });
  writeFileSync(
    join(packsDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  const extras = ExtrasPackSchema.parse(
    await buildExtrasPack(ai, opts, compiledActs, lexiconMap)
  );
  writeFileSync(
    join(packsDir, 'extras.json'),
    JSON.stringify(extras, null, 2),
    'utf-8'
  );

  console.log('\nRunning strict validation on emitted packs...');
  validateCompiledPacks();
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.validateOnly) {
    validateCompiledPacks();
    return;
  }
  await compileActs(opts);
}

main().catch((err) => {
  console.error('Compiler error:', err);
  process.exit(1);
});
