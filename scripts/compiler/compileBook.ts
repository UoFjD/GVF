import 'dotenv/config';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  createDynamicRankAllocator,
  GRE_TARGET_POOL,
  TARGET_POOL_BY_LEMMA,
} from './greTargetPool';
import {
  auditBookCoverage,
  buildGreedyVocabPlan,
  type BookVocabPlan,
  type SceneVocabBudget,
} from './planBookVocab';
import {
  buildBookPlan,
  fetchChapterPart,
  type ActSourceSpec,
  type SceneSourceSpec,
} from './sourceManifest';

export interface CliOptions {
  actsSpec: string | null;
  maxActs: number;
  literaryModel: string;
  judgeModel: string;
  literaryThinking: 'low' | 'medium' | 'high';
  judgeThinking: 'low' | 'medium' | 'high';
  serviceTier: 'standard' | 'flex';
  concurrency: number;
  dryRun: boolean;
  validateOnly: boolean;
  planOnly: boolean;
  skipExtras: boolean;
  extrasOnly: boolean;
  retryFailed: boolean;
  force: boolean;
  strictDefiningVocab: boolean;
}

interface FailedSceneRecord {
  sceneId: string;
  actNumber: number;
  stage: string;
  error: string;
  timestamp: string;
}

interface UsageLogEntry {
  ts: string;
  stage: string;
  sceneId: string;
  model: string;
  serviceTier: 'standard' | 'flex';
  thinkingLevel: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  costUsd: number;
  latencyMs: number;
}

const COMPILER_CACHE_DIR = join(process.cwd(), '.cache', 'compiler');
const EXTRAS_CACHE_DIR = join(COMPILER_CACHE_DIR, 'extras');
const FAILED_SCENES_PATH = join(COMPILER_CACHE_DIR, 'failed-scenes.json');
const USAGE_LOG_PATH = join(COMPILER_CACHE_DIR, 'usage-log.jsonl');
const BOOK_PLAN_PATH = join(COMPILER_CACHE_DIR, 'book-vocab-plan.json');

let sessionCostUsd = 0;
let sessionCalls = 0;

export function parseActRangeSpec(spec: string, totalActs: number): Set<number> {
  const result = new Set<number>();
  const trimmed = spec.trim().toLowerCase();
  if (trimmed === 'all') {
    for (let i = 1; i <= totalActs; i += 1) result.add(i);
    return result;
  }
  for (const part of trimmed.split(',')) {
    const p = part.trim();
    if (!p) continue;
    if (p.includes('-')) {
      const [sRaw, eRaw] = p.split('-');
      const start = Math.max(1, Number(sRaw));
      const end = Math.min(totalActs, Number(eRaw));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let i = start; i <= end; i += 1) result.add(i);
      }
    } else {
      const n = Number(p);
      if (!Number.isNaN(n) && n >= 1 && n <= totalActs) result.add(n);
    }
  }
  return result;
}

export function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    actsSpec: null,
    maxActs: 1,
    literaryModel: 'gemini-4-hydrogen',
    judgeModel: 'gemini-4-hydrogen',
    literaryThinking: 'medium',
    judgeThinking: 'low',
    serviceTier: 'flex',
    concurrency: 2,
    dryRun: false,
    validateOnly: false,
    planOnly: false,
    skipExtras: false,
    extrasOnly: false,
    retryFailed: false,
    force: false,
    strictDefiningVocab: false,
  };

  let explicitConcurrency = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--acts' && argv[i + 1]) {
      opts.actsSpec = argv[++i];
    } else if (arg === '--max-acts' && argv[i + 1]) {
      opts.maxActs = Math.max(1, Number(argv[++i]));
    } else if (arg === '--literary-model' && argv[i + 1]) {
      opts.literaryModel = argv[++i];
    } else if (arg === '--judge-model' && argv[i + 1]) {
      opts.judgeModel = argv[++i];
    } else if (arg === '--literary-thinking' && argv[i + 1]) {
      opts.literaryThinking = argv[++i] as CliOptions['literaryThinking'];
    } else if (arg === '--judge-thinking' && argv[i + 1]) {
      opts.judgeThinking = argv[++i] as CliOptions['judgeThinking'];
    } else if (arg === '--thinking-level' && argv[i + 1]) {
      const lvl = argv[++i] as CliOptions['literaryThinking'];
      opts.literaryThinking = lvl;
      opts.judgeThinking = lvl;
    } else if (arg === '--service-tier' && argv[i + 1]) {
      opts.serviceTier = argv[++i] as CliOptions['serviceTier'];
    } else if (arg === '--concurrency' && argv[i + 1]) {
      opts.concurrency = Math.max(1, Number(argv[++i]));
      explicitConcurrency = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--validate-only') {
      opts.validateOnly = true;
    } else if (arg === '--plan-only') {
      opts.planOnly = true;
    } else if (arg === '--skip-extras') {
      opts.skipExtras = true;
    } else if (arg === '--extras-only') {
      opts.extrasOnly = true;
    } else if (arg === '--retry-failed') {
      opts.retryFailed = true;
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--strict-defining') {
      opts.strictDefiningVocab = true;
    }
  }

  if (!explicitConcurrency && opts.serviceTier === 'standard') {
    opts.concurrency = 4;
  }

  return opts;
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => worker())
  );
  return results;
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
    .replace(/^(a|an|the)\s+/i, '')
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

function calcGemini4HydrogenCostUsd(
  inputTokens: number,
  cachedTokens: number,
  outputTokens: number,
  thoughtTokens: number,
  serviceTier: 'standard' | 'flex'
): number {
  const mult = serviceTier === 'flex' ? 0.5 : 1.0;
  const uncachedIn = Math.max(0, inputTokens - cachedTokens);
  const billedOut = outputTokens + thoughtTokens;
  return (
    (uncachedIn * 1.5 * mult +
      cachedTokens * 0.075 * mult +
      billedOut * 7.5 * mult) /
    1_000_000
  );
}

function recordUsage(
  stage: string,
  sceneId: string,
  model: string,
  serviceTier: 'standard' | 'flex',
  thinkingLevel: string,
  rawUsage: Record<string, unknown> | undefined,
  latencyMs: number
): UsageLogEntry {
  const inputTokens = Number(rawUsage?.total_input_tokens ?? 0);
  const cachedTokens = Number(rawUsage?.total_cached_tokens ?? 0);
  const outputTokens = Number(rawUsage?.total_output_tokens ?? 0);
  const thoughtTokens = Number(rawUsage?.total_thought_tokens ?? 0);
  const costUsd = calcGemini4HydrogenCostUsd(
    inputTokens,
    cachedTokens,
    outputTokens,
    thoughtTokens,
    serviceTier
  );

  sessionCostUsd += costUsd;
  sessionCalls += 1;

  const entry: UsageLogEntry = {
    ts: new Date().toISOString(),
    stage,
    sceneId,
    model,
    serviceTier,
    thinkingLevel,
    inputTokens,
    cachedTokens,
    outputTokens,
    thoughtTokens,
    costUsd: +costUsd.toFixed(6),
    latencyMs,
  };

  ensureDir(COMPILER_CACHE_DIR);
  appendFileSync(USAGE_LOG_PATH, `${JSON.stringify(entry)}\n`, 'utf-8');
  return entry;
}

interface ModelInteractionParams {
  model: string;
  system_instruction?: string;
  input: string;
  store?: boolean;
  generation_config?: {
    thinking_level?: 'low' | 'medium' | 'high';
    temperature?: number;
  };
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}

async function callInteractionsWithRetry(
  ai: GoogleGenAI,
  opts: CliOptions,
  stage: string,
  sceneId: string,
  thinkingLevel: string,
  params: ModelInteractionParams
) {
  const maxAttempts = opts.serviceTier === 'flex' ? 8 : 5;
  const timeoutMs = opts.serviceTier === 'flex' ? 600_000 : 180_000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const t0 = Date.now();
    try {
      const interaction = await ai.interactions.create(
        {
          ...params,
          service_tier: opts.serviceTier,
        },
        {
          timeout: timeoutMs,
          retries: { strategy: 'none' },
        }
      );
      const latencyMs = Date.now() - t0;
      const usage = recordUsage(
        stage,
        sceneId,
        String(params.model),
        opts.serviceTier,
        thinkingLevel,
        interaction.usage as Record<string, unknown> | undefined,
        latencyMs
      );
      console.log(
        `    [${stage} ok] ${sceneId} (${(latencyMs / 1000).toFixed(1)}s | in=${usage.inputTokens} out=${usage.outputTokens} thought=${usage.thoughtTokens} | $${usage.costUsd.toFixed(4)} | total=$${sessionCostUsd.toFixed(4)})`
      );
      return interaction;
    } catch (err: unknown) {
      const e = err as {
        status?: number;
        statusCode?: number;
        headers?: Headers | Record<string, string>;
        message?: string;
      };
      const status = e?.status ?? e?.statusCode;
      const retryable =
        status === 503 ||
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 504 ||
        !status;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }

      let retryAfterSec = 0;
      if (e?.headers && typeof (e.headers as Headers).get === 'function') {
        retryAfterSec = Number((e.headers as Headers).get('retry-after') ?? 0) || 0;
      }
      const baseWait =
        retryAfterSec > 0
          ? retryAfterSec * 1000
          : Math.min(120_000, 12_000 * Math.pow(1.6, attempt - 1));
      const waitMs = baseWait + Math.floor(Math.random() * 4_000);
      console.log(
        `    [${stage} retry ${attempt}/${maxAttempts}] ${sceneId} status=${status ?? 'net'} waiting ${(waitMs / 1000).toFixed(1)}s...`
      );
      await sleep(waitMs);
    }
  }

  throw new Error(`Exceeded retries for ${stage} ${sceneId}`);
}

function loadFailedScenes(): FailedSceneRecord[] {
  if (!existsSync(FAILED_SCENES_PATH)) return [];
  try {
    return JSON.parse(readFileSync(FAILED_SCENES_PATH, 'utf-8')) as FailedSceneRecord[];
  } catch {
    return [];
  }
}

function saveFailedScenes(records: FailedSceneRecord[]): void {
  ensureDir(COMPILER_CACHE_DIR);
  writeFileSync(FAILED_SCENES_PATH, JSON.stringify(records, null, 2), 'utf-8');
}

function markSceneFailed(sceneId: string, actNumber: number, stage: string, err: unknown): void {
  const existing = loadFailedScenes().filter((r) => r.sceneId !== sceneId);
  existing.push({
    sceneId,
    actNumber,
    stage,
    error: err instanceof Error ? err.message : String(err),
    timestamp: new Date().toISOString(),
  });
  saveFailedScenes(existing);
}

function clearSceneFailed(sceneId: string): void {
  const existing = loadFailedScenes();
  const next = existing.filter((r) => r.sceneId !== sceneId);
  if (next.length !== existing.length) {
    saveFailedScenes(next);
  }
}

async function runLiteraryPass(
  ai: GoogleGenAI,
  opts: CliOptions,
  sceneSpec: SceneSourceSpec,
  rawParagraphs: string[],
  budget: SceneVocabBudget,
  carryOverWords: string[]
): Promise<{ recapBlurb: string; taggedParagraphs: string[] }> {
  ensureDir(COMPILER_CACHE_DIR);
  const cachePath = join(COMPILER_CACHE_DIR, `pass1-${sceneSpec.sceneId}.txt`);

  let rawOutput: string;
  if (!opts.force && existsSync(cachePath)) {
    console.log(`  [Pass 1 cache hit] ${sceneSpec.sceneId}`);
    rawOutput = readFileSync(cachePath, 'utf-8');
  } else {
    const newWordsList = [...new Set([...carryOverWords.slice(0, 4), ...budget.newWords])];
    const shortReviewList = budget.shortReviewWords;
    const crossReviewList = budget.crossActReviewWords;

    const formatWithClass = (words: string[]) =>
      words
        .map((w) => {
          const entry = TARGET_POOL_BY_LEMMA.get(w);
          return entry ? `${w} (${entry.wordClass})` : w;
        })
        .join(', ');

    // Pass full chapter part text with ZERO 16k silent truncation
    const sourceText = rawParagraphs.join('\n\n');
    const partLabel =
      sceneSpec.partCount > 1
        ? ` [Part ${sceneSpec.partIndex + 1} of ${sceneSpec.partCount} — adapt ONLY this section faithfully, maintaining smooth continuity]`
        : '';

    const systemInstruction = `You are a master prestige-TV showrunner and literary line editor adapting Alexandre Dumas's 1846 novel "The Count of Monte Cristo" into a gripping, effortless modern English mobile reading stream for TOEFL-100 readers learning GRE Verbal vocabulary.

STRICT RULES:
1. PURE PROSE ONLY — NO markdown headers, NO markdown italics (*word*) or bold (**word**), NO bullet lists, NO JSON, NO commentary, NO emojis.
2. First line MUST be: RECAP: <1-2 crisp sentences summarizing where the story stands right before or at the start of this scene, strictly never mentioning time away or reading habits>.
3. Followed by a blank line and 12-18 brisk, dramatic paragraphs totaling 820-960 words of clean narrative prose (preserving ~80% of Dumas's sharp dialogue bite, trimming Victorian drag and nautical bloat).
4. BIDIRECTIONAL BASETEXT PURITY RULE:
   - Permanently replace zero-ROI 19th-century nautical/period jargon ("anchor a-cockbill", "clewlines", "supercargo", "methinks", "'tis", untranslated French snippets) with crisp modern TOEFL-100 English.
   - NEVER leave unmanaged GRE-level words in plain prose! Every GRE-level word MUST be wrapped in an inline bilingual-register marker:
     [[plain TOEFL-100 phrase -> GRE word or short GRE phrase]]
   - Both sides MUST be 100% grammatical and idiomatic in the sentence independently! Watch articles ("a" vs "an"): include the article inside both sides when needed, e.g., [[an overly eager -> an obsequious]].
   - NEVER place two [[...]] markers directly adjacent to each other; keep at least a few words of prose between markers.
   - Include 30-42 [[plain -> GRE]] markers spread evenly across the scene (2-4 per paragraph, never nested).
   - VOCABULARY PLAN PRIORITY: Prioritize weaving in ALL listed PRIORITY NEW WORDS, as many SHORT-DISTANCE REVIEW WORDS as fit cleanly, and CROSS-ACT REVIEW WORDS where plot context supports them—never force an unnatural collocation. Inflect target words naturally (past tense, plural, adverb, etc.).
   - DO NOT pad with ordinary everyday/B2 words (e.g., summon, secure, dispute, comply, abruptly, cordially, graciously, betrothed, mournful, dismal, elated). Stick strictly to the listed target words plus genuine GRE-level words from Dumas.
   - Prefer single-word GRE inflections on the right side (e.g., [[masked -> belied]], [[quietly hold back -> check]], [[softened with limits -> qualified]]).`;

    const userPrompt = `SCENE: ${sceneSpec.title} (${sceneSpec.chapterSource})${partLabel}
NARRATIVE ARC: ${sceneSpec.arcId}

PRIORITY NEW WORDS TO INTRODUCE IN THIS SCENE (${newWordsList.length} words — weave in naturally):
${formatWithClass(newWordsList) || '(none)'}

SHORT-DISTANCE REVIEW WORDS FROM RECENT SCENES (${shortReviewList.length} words — reinforce naturally):
${formatWithClass(shortReviewList) || '(none)'}

CROSS-ACT REVIEW WORDS (${crossReviewList.length} words — weave in 12-18 that fit the scene's mood and dialogue):
${formatWithClass(crossReviewList) || '(none)'}

SOURCE 1846 CHAPTER TEXT:
${sourceText}

Write the modernized Showrunner Cut scene now (820-960 words, 30-42 high-value inline [[plain -> GRE]] markers, zero markdown formatting):`;

    console.log(
      `  [Pass 1 LLM] ${sceneSpec.sceneId} (${sourceText.length} src chars) via ${opts.literaryModel} (thinking=${opts.literaryThinking}, tier=${opts.serviceTier})...`
    );

    const interaction = await callInteractionsWithRetry(
      ai,
      opts,
      'Pass1',
      sceneSpec.sceneId,
      opts.literaryThinking,
      {
        model: opts.literaryModel,
        system_instruction: systemInstruction,
        input: userPrompt,
        store: false,
        generation_config: {
          thinking_level: opts.literaryThinking,
          temperature: 0.7,
        },
      }
    );

    rawOutput = (interaction.output_text ?? '').trim();
    if (!rawOutput) {
      throw new Error(`Pass 1 returned empty text for ${sceneSpec.sceneId}`);
    }
    // Strip accidental markdown emphasis around single words if model slipped
    rawOutput = rawOutput.replace(/(?<!\*)\*([A-Za-zÀ-ÿ][^*\n]{1,40})\*(?!\*)/g, '$1');
    writeFileSync(cachePath, rawOutput, 'utf-8');
  }

  const lines = rawOutput.split(/\r?\n/);
  let recapBlurb = `${sceneSpec.title}.`;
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

const REPAIR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    repairs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          idx: { type: 'integer' },
          primeGloss: { type: 'string' },
          correctChip: { type: 'string' },
          distractor1: { type: 'string' },
          distractor2: { type: 'string' },
        },
        required: ['idx', 'primeGloss', 'correctChip', 'distractor1', 'distractor2'],
      },
    },
  },
  required: ['repairs'],
};

interface IndexedRawSpan {
  idx: number;
  paragraphIdx: number;
  span: ExtractedSpan;
  sentenceContext: string;
}

function checkSlotDefiningViolations(slot: JudgeSlotPayload): {
  glossOov: string[];
  glossTooLong: boolean;
  chipOov: string[];
} {
  const glossTrim = slot.primeGloss.trim();
  const glossOov = findNonDefiningWords(glossTrim);
  const glossTooLong =
    glossTrim.length > 18 || glossTrim.split(/\s+/).filter(Boolean).length > 2;
  const chipOov = [
    ...findNonDefiningWords(slot.correctChip),
    ...findNonDefiningWords(slot.distractor1),
    ...findNonDefiningWords(slot.distractor2),
  ];
  return { glossOov, glossTooLong, chipOov: [...new Set(chipOov)] };
}

async function repairDefiningVocabViolations(
  ai: GoogleGenAI,
  opts: CliOptions,
  sceneId: string,
  slots: JudgeSlotPayload[]
): Promise<JudgeSlotPayload[]> {
  const offending: Array<{
    slot: JudgeSlotPayload;
    issues: ReturnType<typeof checkSlotDefiningViolations>;
  }> = [];

  for (const s of slots) {
    if (!s.accept) continue;
    const issues = checkSlotDefiningViolations(s);
    if (issues.glossOov.length > 0 || issues.glossTooLong || issues.chipOov.length > 0) {
      offending.push({ slot: s, issues });
    }
  }

  if (offending.length === 0) return slots;

  const lines = offending.map(({ slot, issues }) => {
    const problems: string[] = [];
    if (issues.glossOov.length > 0) problems.push(`primeGloss OOV=[${issues.glossOov.join(', ')}]`);
    if (issues.glossTooLong) problems.push(`primeGloss too long ("${slot.primeGloss}" must be 1-2 words, <=18 chars)`);
    if (issues.chipOov.length > 0) problems.push(`chips OOV=[${issues.chipOov.join(', ')}]`);
    return `[${slot.idx}] lemma="${slot.lemma}" | primeGloss="${slot.primeGloss}" | c="${slot.correctChip}" | d1="${slot.distractor1}" | d2="${slot.distractor2}" | FIX: ${problems.join('; ')}`;
  });

  console.log(
    `  [Pass 3 Repair] ${sceneId}: fixing ${offending.length} slot(s) with OOV/long defining vocab...`
  );

  const interaction = await callInteractionsWithRetry(
    ai,
    opts,
    'Pass3Repair',
    sceneId,
    'low',
    {
      model: opts.judgeModel,
      system_instruction: `Rewrite ONLY the flagged primeGloss and 3 chips using simple everyday A1-B1 English words (e.g. "cheap", "secret", "hide", "calm", "angry", "proud", "kind", "short", "clear", "fake", "quiet", "weak", "strong", "careful", "rushed").
STRICT RULES:
1. Replace EVERY listed OOV word with a simpler common English word.
2. primeGloss MUST be strictly 1-2 everyday words AND <= 18 characters total.
3. Preserve the exact meaning contrast among correctChip, distractor1, and distractor2 (3-6 everyday words each).`,
      input: `Fix these ${offending.length} slots:\n\n${lines.join('\n')}`,
      store: false,
      generation_config: {
        thinking_level: 'low',
        temperature: 0.2,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: REPAIR_RESPONSE_SCHEMA,
      },
    }
  );

  try {
    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      repairs?: Array<{
        idx: number;
        primeGloss: string;
        correctChip: string;
        distractor1: string;
        distractor2: string;
      }>;
    };
    const repairMap = new Map((parsed.repairs ?? []).map((r) => [r.idx, r]));
    return slots.map((s) => {
      const r = repairMap.get(s.idx);
      if (!r) return s;
      return {
        ...s,
        primeGloss: r.primeGloss.trim(),
        correctChip: r.correctChip.trim(),
        distractor1: r.distractor1.trim(),
        distractor2: r.distractor2.trim(),
      };
    });
  } catch {
    return slots;
  }
}

async function runPsychometricJudgePass(
  ai: GoogleGenAI,
  opts: CliOptions,
  sceneSpec: SceneSourceSpec,
  items: IndexedRawSpan[],
  samePoolDecoyBank: string[]
): Promise<Map<number, JudgeSlotPayload>> {
  ensureDir(COMPILER_CACHE_DIR);
  const cachePath = join(COMPILER_CACHE_DIR, `pass3-${sceneSpec.sceneId}.json`);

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

    const decoyBankFormatted = samePoolDecoyBank
      .slice(0, 120)
      .map((w) => {
        const meta = TARGET_POOL_BY_LEMMA.get(w);
        return meta ? `${w}(${meta.wordClass.slice(0, 3)})` : w;
      })
      .join(', ');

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
   - ALL THREE CHIPS (correctChip, distractor1, distractor2) and primeGloss MUST use ONLY effortless everyday A2/B1 English (e.g., "lying", "fake", "very cheap", "bossy", "calm down", "hold back", "make worse", "short-lived", "hide truth", "very quiet", "very careful", "hard to read").
   - NEVER use C1/C2 or uncommon words like "deceit", "servile", "fawning", "stingy", "sly", "blunt", "dodge", "soothe", "talkative", "snobby", "smug", "gloomy", "budge", "caustic", "vindictive", "appease", "brazen", "malice", "scornful", "terse", "treacherous", "guile", "fickle" inside primeGloss or chips!
   - Chips must be concise (3-6 everyday words, matched length, NO dictionary-ese, NO double-correct ambiguity).
5. stressGuide MUST use plain-letter capitalized stressed syllable with middle dots (e.g., "ob·SEE·kwee·us", "bi·LY"), ZERO IPA symbols.
6. primeGloss MUST be strictly 1-2 ultra-simple everyday words (<= 16 characters total, e.g., "two-faced", "fake-nice", "hold back", "short-lived", "calm down") so it floats cleanly above the word.
7. blurbHit & blurbMiss: crisp 1-sentence conversational English (zero emojis, zero scolding). blurbMiss MUST name the exact contrastWord or TOEFL trap.
8. SAME-POOL CLOZE DISTRACTORS (CRITICAL — warm2Decoy1 & warm2Decoy2):
   - Choose warm2Decoy1 and warm2Decoy2 from the provided SAME-POOL DECOY BANK (inflected to match the EXACT part of speech, tense, and number of escalatedPhrase, e.g. past tense "-ed" if escalatedPhrase is past tense) so learners cannot beat Cloze by spotting a familiar word against obscure unseen words.
   - Both decoys MUST be grammatically valid in the blank yet semantically wrong in context so the answer is strictly unique.
   - Each decoy gets a crisp 1-line tonal mismatch note (warm2Decoy1Note / warm2Decoy2Note).

VALID CLUSTERS:
${clusterList}`;

    console.log(
      `  [Pass 3 Judge LLM] ${sceneSpec.sceneId} (${items.length} spans) via ${opts.judgeModel} (thinking=${opts.judgeThinking}, tier=${opts.serviceTier})...`
    );

    const interaction = await callInteractionsWithRetry(
      ai,
      opts,
      'Pass3',
      sceneSpec.sceneId,
      opts.judgeThinking,
      {
        model: opts.judgeModel,
        system_instruction: systemInstruction,
        input: `SAME-POOL DECOY BANK (draw warm2Decoy1 and warm2Decoy2 from here, inflected to match POS/tense):\n${decoyBankFormatted}\n\nEvaluate and build psychometric payloads for these ${items.length} candidate slots:\n\n${payloadLines.join('\n')}`,
        store: false,
        generation_config: {
          thinking_level: opts.judgeThinking,
          temperature: 0.25,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: JUDGE_RESPONSE_SCHEMA,
        },
      }
    );

    const text = interaction.output_text ?? '';
    const parsed = JSON.parse(text) as { slots: JudgeSlotPayload[] };
    judgedList = parsed.slots ?? [];
    judgedList = await repairDefiningVocabViolations(ai, opts, sceneSpec.sceneId, judgedList);
    writeFileSync(cachePath, JSON.stringify(judgedList, null, 2), 'utf-8');
  }

  const map = new Map<number, JudgeSlotPayload>();
  for (const item of judgedList) {
    map.set(item.idx, item);
  }
  return map;
}

function buildDryRunJudge(
  items: IndexedRawSpan[],
  samePoolDecoyBank: string[]
): Map<number, JudgeSlotPayload> {
  const map = new Map<number, JudgeSlotPayload>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const cleanToken = normalizeWordId(item.span.escalatedPhrase.split(/\s+/)[0] ?? '');
    const seed = LEXICON_BY_LEMMA.get(cleanToken);
    const poolMeta = TARGET_POOL_BY_LEMMA.get(cleanToken);
    const lemma = seed?.lemma ?? poolMeta?.lemma ?? cleanToken;

    const decoyCandidates = samePoolDecoyBank.filter((w) => w !== lemma);
    const decoy1 = decoyCandidates[i % Math.max(1, decoyCandidates.length)] ?? 'laconic';
    const decoy2 =
      decoyCandidates[(i + 7) % Math.max(1, decoyCandidates.length)] ?? 'ephemeral';

    map.set(item.idx, {
      idx: item.idx,
      accept: true,
      lemma,
      wordClass: seed?.wordClass ?? poolMeta?.wordClass ?? 'attitude_posture',
      clusterId: seed?.clusterId ?? poolMeta?.clusterId ?? 'deceit-betrayal',
      stressGuide: seed?.stressGuide ?? lemma.toUpperCase(),
      primeGloss: seed?.primeGloss ?? 'hidden sign',
      whisperNudge: 'Read the surrounding line for the character’s real aim.',
      promptText: `What does "${item.span.escalatedPhrase}" signal here?`,
      correctChip: 'acting fake and hiding motive',
      distractor1: 'genuinely warm and open',
      distractor2: 'casually bored by events',
      contrastWord: seed?.contrastWord ?? 'candid',
      blurbHit: `Clean read—"${item.span.escalatedPhrase}" sharpens "${item.span.rawPhrase}" without softening the moment.`,
      blurbMiss: `Not "${seed?.contrastWord ?? 'candid'}"—here "${item.span.escalatedPhrase}" carries "${item.span.rawPhrase}".`,
      warm2Decoy1: decoy1,
      warm2Decoy1Note: 'Different tone—does not fit what happens in this line.',
      warm2Decoy2: decoy2 !== decoy1 ? decoy2 : 'ephemeral',
      warm2Decoy2Note: 'Wrong sense for this beat.',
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

function stripLeadingArticle(phrase: string): string {
  return phrase.replace(/^(a|an|the)\s+/i, '').trim();
}

function withIndefiniteArticle(word: string): string {
  const clean = stripLeadingArticle(word);
  if (!clean) return clean;
  const article = /^[aeiou]/i.test(clean) && !/^(uni|use|eu)/i.test(clean) ? 'an' : 'a';
  return `${article} ${clean}`;
}

export function sanitizeWarm2Pills(
  targetPhrase: string,
  lemma: string,
  judged: Pick<
    JudgeSlotPayload,
    'warm2Decoy1' | 'warm2Decoy1Note' | 'warm2Decoy2' | 'warm2Decoy2Note' | 'contrastWord'
  >,
  samePoolDecoyBank: string[],
  slotId: string
): Array<{ word: string; isCorrect: boolean; mismatchNote: string }> {
  const trimmedTarget = targetPhrase.trim();
  const hasIndefiniteArticle = /^(a|an)\s+/i.test(trimmedTarget);
  const hasDefiniteArticle = /^the\s+/i.test(trimmedTarget);

  const alignArticle = (raw: string): string => {
    const bare = stripLeadingArticle(raw);
    if (!bare) return bare;
    if (hasIndefiniteArticle) return withIndefiniteArticle(bare);
    if (hasDefiniteArticle) return `the ${bare}`;
    return bare;
  };

  const targetWord = alignArticle(trimmedTarget || lemma) || lemma;
  const targetNorm = normalizeWordId(targetWord);

  const pickFallback = (exclude: Set<string>, offset: number): string => {
    const pool = samePoolDecoyBank.length > 0 ? samePoolDecoyBank : GRE_TARGET_POOL.map((w) => w.lemma);
    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[(offset + i) % pool.length];
      if (!exclude.has(normalizeWordId(candidate))) return candidate;
    }
    return 'laconic';
  };

  const used = new Set<string>([targetNorm, normalizeWordId(lemma)]);
  let d1 = alignArticle(judged.warm2Decoy1.trim());
  if (!d1 || used.has(normalizeWordId(d1))) {
    d1 = alignArticle(pickFallback(used, hashString(slotId)));
  }
  used.add(normalizeWordId(d1));

  let d2 = alignArticle(judged.warm2Decoy2.trim());
  if (!d2 || used.has(normalizeWordId(d2))) {
    d2 = alignArticle(pickFallback(used, hashString(slotId) + 17));
  }

  return deterministicShuffle(
    [
      { word: targetWord, isCorrect: true, mismatchNote: '' },
      {
        word: d1,
        isCorrect: false,
        mismatchNote:
          judged.warm2Decoy1Note.trim() || 'Wrong tone for this line.',
      },
      {
        word: d2,
        isCorrect: false,
        mismatchNote:
          judged.warm2Decoy2Note.trim() || 'Doesn’t fit what is happening here.',
      },
    ],
    `${slotId}-w2`
  );
}

const COLD_PROOF_BATCH_SCHEMA = {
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
  },
  required: ['coldProofs'],
};

const ACT_EXTRAS_SCHEMA = {
  type: 'object',
  properties: {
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
  required: ['cashOuts', 'xRayPassages'],
};

/**
 * Decoupled, incremental ExtrasPack builder.
 * Generates & caches academic Cold Proofs in 25-word batches and Cash-Out + X-Ray items per Act,
 * allowing incremental top-ups without ever regenerating novel prose.
 */
async function buildExtrasPackIncremental(
  ai: GoogleGenAI | null,
  opts: CliOptions,
  actPacks: ActPack[],
  lexiconMap: Map<string, LexiconEntry>
): Promise<ExtrasPack> {
  ensureDir(EXTRAS_CACHE_DIR);

  const compiledWords = new Map<string, LexiconEntry>();
  const actWordsMap = new Map<string, LexiconEntry[]>();

  for (const act of actPacks) {
    const inAct = new Map<string, LexiconEntry>();
    for (const scene of act.scenes) {
      for (const para of scene.paragraphs) {
        for (const slot of para.slots) {
          const entry = lexiconMap.get(slot.wordId);
          if (!entry) continue;
          compiledWords.set(slot.wordId, entry);
          inAct.set(slot.wordId, entry);
        }
      }
    }
    actWordsMap.set(
      act.actId,
      [...inAct.values()].sort((a, b) => a.roiRank - b.roiRank)
    );
  }

  const allRankedWords = [...compiledWords.values()].sort((a, b) => a.roiRank - b.roiRank);

  // 1. Academic Cold Proofs in incremental batches of 25 words
  const existingColdProofsByWord = new Map<string, ColdProofItem>();
  const coldProofFiles = existsSync(EXTRAS_CACHE_DIR)
    ? readdirSync(EXTRAS_CACHE_DIR).filter((f) => f.startsWith('coldproofs-') && f.endsWith('.json'))
    : [];
  if (!opts.force) {
    for (const file of coldProofFiles) {
      try {
        const items = JSON.parse(
          readFileSync(join(EXTRAS_CACHE_DIR, file), 'utf-8')
        ) as ColdProofItem[];
        for (const item of items) {
          existingColdProofsByWord.set(item.wordId, item);
        }
      } catch {
        // Ignore corrupt batch cache; missing words will regenerate cleanly
      }
    }
  }

  const missingColdProofWords = allRankedWords.filter(
    (w) => !existingColdProofsByWord.has(w.wordId)
  );

  const BATCH_SIZE = 25;
  const coldProofBatches: Array<{ batch: LexiconEntry[]; batchTag: string; batchFile: string }> = [];
  for (let i = 0; i < missingColdProofWords.length; i += BATCH_SIZE) {
    const batch = missingColdProofWords.slice(i, i + BATCH_SIZE);
    const batchTag = `batch-${String(Math.floor(i / BATCH_SIZE) + 1).padStart(3, '0')}-${hashString(
      batch.map((w) => w.wordId).join(',')
    )
      .toString(16)
      .slice(0, 6)}`;
    const batchFile = join(EXTRAS_CACHE_DIR, `coldproofs-${batchTag}.json`);
    coldProofBatches.push({ batch, batchTag, batchFile });
  }

  const batchResults = await mapConcurrent(
    coldProofBatches,
    opts.concurrency,
    async ({ batch, batchTag, batchFile }) => {
      let batchItems: ColdProofItem[];
      if (opts.dryRun || !ai) {
        batchItems = batch.map((w, idx) => ({
          id: `cp-${w.wordId}-${idx}`,
          wordId: w.wordId,
          lemma: w.lemma,
          clusterId: w.clusterId,
          stressGuide: w.stressGuide,
          sentence: `Policy analysts noted that the committee's ${w.lemma} stance complicated later municipal audits.`,
          targetPhrase: w.lemma,
          promptText: `In this dry academic sentence, what does "${w.lemma}" convey?`,
          chips: [
            { id: 'c1', text: w.primeGloss, isCorrect: true },
            { id: 'c2', text: 'strict neutral routine', isCorrect: false },
            { id: 'c3', text: 'sudden public support', isCorrect: false },
          ],
          correctChipId: 'c1',
          explanation: `In formal academic writing, "${w.lemma}" signals ${w.primeGloss}.`,
        }));
      } else {
        const inv = batch
          .map(
            (w) =>
              `- wordId="${w.wordId}", lemma="${w.lemma}", gloss="${w.primeGloss}", class="${w.wordClass}"`
          )
          .join('\n');
        console.log(
          `  [Extras ColdProof LLM] ${batchTag} (${batch.length} words) via ${opts.judgeModel} (${opts.judgeThinking})...`
        );
        const interaction = await callInteractionsWithRetry(
          ai,
          opts,
          'ExtrasColdProof',
          batchTag,
          opts.judgeThinking,
          {
            model: opts.judgeModel,
            system_instruction: `You are an ETS GRE Verbal item writer.
For EVERY word in the inventory, write ONE dry academic/historical/economic/scientific Cold Proof sentence (1-2 sentences, completely stripped of Monte Cristo fiction) that tests true cross-domain transfer.
RULES:
1. sentence MUST contain targetPhrase verbatim (exact inflection of lemma).
2. All 3 chips (correctChip, distractor1, distractor2) MUST be 3-6 everyday A2/B1 English words (NO C1/C2 chain-lookup vocabulary).
3. Pay special attention to polysemy_trap words—test the GRE secondary academic sense, with the everyday meaning as one distractor.
4. ZERO emojis. 100% crisp all-English.`,
            input: `Generate ${batch.length} academic Cold Proof items for:\n${inv}`,
            store: false,
            generation_config: {
              thinking_level: opts.judgeThinking,
              temperature: 0.3,
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: COLD_PROOF_BATCH_SCHEMA,
            },
          }
        );

        const raw = JSON.parse(interaction.output_text ?? '{}') as {
          coldProofs?: Array<{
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
        };

        batchItems = [];
        for (let idx = 0; idx < (raw.coldProofs ?? []).length; idx += 1) {
          const item = raw.coldProofs![idx];
          const wid = normalizeWordId(item.wordId || item.lemma);
          const lex = lexiconMap.get(wid);
          if (!lex) continue;
          const shuffled = deterministicShuffle(
            [
              { id: 'c1', text: item.correctChip.trim(), isCorrect: true },
              { id: 'c2', text: item.distractor1.trim(), isCorrect: false },
              { id: 'c3', text: item.distractor2.trim(), isCorrect: false },
            ],
            `cp-${wid}-${idx}`
          );
          const correctId = shuffled.find((c) => c.isCorrect)?.id ?? 'c1';
          batchItems.push({
            id: `cp-${wid}`,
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
      }

      writeFileSync(batchFile, JSON.stringify(batchItems, null, 2), 'utf-8');
      return batchItems;
    }
  );

  for (const batchItems of batchResults) {
    for (const cp of batchItems) {
      existingColdProofsByWord.set(cp.wordId, cp);
    }
  }

  // 2. Per-Act Cash-Out (TC/SE) + Academic X-Ray passages (incremental per Act)
  const actExtraResults = await mapConcurrent(
    actPacks,
    opts.concurrency,
    async (act) => {
      const actCachePath = join(EXTRAS_CACHE_DIR, `act-extras-${act.actId}.json`);
      const actWords = (actWordsMap.get(act.actId) ?? []).slice(0, 28);
      if (actWords.length < 2) return null;

    let cached: { cashOuts: CashOutItem[]; xRayPassages: XRayPassage[] } | null = null;
    if (!opts.force && existsSync(actCachePath)) {
      cached = JSON.parse(readFileSync(actCachePath, 'utf-8'));
    } else if (opts.dryRun || !ai) {
      const w0 = actWords[0];
      const w1 = actWords[1] ?? w0;
      const w2 = actWords[2] ?? w0;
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

      cached = {
        cashOuts: [
          {
            id: `co-${act.actId}-1`,
            type: 'tc',
            actId: act.actId,
            wordIds: [w0.wordId],
            stem: `Far from offering impartial counsel, the clerk's ____ tone revealed he was angling for a promotion.`,
            options: [
              { id: 'a', word: w0.lemma, wordId: w0.wordId },
              { id: 'b', word: 'impartial' },
              { id: 'c', word: 'detached' },
              { id: 'd', word: 'skeptical' },
              { id: 'e', word: 'modest' },
            ],
            correctOptionIds: ['a'],
            explanation: `The contrast points straight to "${w0.lemma}" (${w0.primeGloss}).`,
          },
          {
            id: `co-${act.actId}-2`,
            type: 'se',
            actId: act.actId,
            wordIds: [w1.wordId],
            stem: `Although witnesses praised the treaty's surface optimism, later dispatches ____ its promise of lasting calm.`,
            options: [
              { id: 'a', word: w1.lemma, wordId: w1.wordId },
              { id: 'b', word: 'contradicted' },
              { id: 'c', word: 'bolstered' },
              { id: 'd', word: 'echoed' },
              { id: 'e', word: 'simplified' },
              { id: 'f', word: 'financed' },
            ],
            correctOptionIds: ['a', 'b'],
            explanation: `The pivot "Although" requires two equivalent words.`,
          },
        ],
        xRayPassages:
          highlights.length >= 2
            ? [
                {
                  id: `xray-${act.actId}-1`,
                  title: `${act.title} — Academic Transfer`,
                  registerLabel: 'GRE Academic History Register',
                  text: pText,
                  highlights,
                },
              ]
            : [],
      };
      writeFileSync(actCachePath, JSON.stringify(cached, null, 2), 'utf-8');
    } else {
      const inv = actWords
        .map(
          (w) =>
            `- wordId="${w.wordId}", lemma="${w.lemma}", gloss="${w.primeGloss}", class="${w.wordClass}"`
        )
        .join('\n');
      console.log(`  [Extras Act LLM] ${act.actId} Cash-Out + X-Ray via ${opts.judgeModel}...`);
      const interaction = await callInteractionsWithRetry(
        ai,
        opts,
        'ExtrasAct',
        act.actId,
        opts.judgeThinking,
        {
          model: opts.judgeModel,
          system_instruction: `You are an official ETS GRE Verbal item writer.
Generate academic exam-transfer items for ${act.actId} using ONLY the provided word inventory (plus everyday TOEFL-100 distractors):
1. cashOuts (4 items: 2 'tc' with 5 options & 1 correctOptionId; 2 'se' with 6 options & 2 equivalent correctOptionIds): At least one correct answer MUST come from the inventory (with wordId set). Distractors must be from the inventory or everyday TOEFL-100 words (never obscure unseen GRE words).
2. xRayPassages (2 passages, ~65-85 words each): Authentic GRE academic/history/criticism paragraphs weaving 5-7 inventory words naturally. Each targetWords entry MUST provide exact verbatim surfaceForm in text and a 1-2 word everyday plainGloss.
ZERO emojis. 100% crisp all-English.`,
          input: `WORD INVENTORY FOR ${act.actId}:\n${inv}`,
          store: false,
          generation_config: {
            thinking_level: opts.judgeThinking,
            temperature: 0.3,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ACT_EXTRAS_SCHEMA,
          },
        }
      );

      const raw = JSON.parse(interaction.output_text ?? '{}') as {
        cashOuts?: Array<{
          id: string;
          type: 'se' | 'tc';
          stem: string;
          options: Array<{ id: string; word: string; wordId?: string }>;
          correctOptionIds: string[];
          explanation: string;
        }>;
        xRayPassages?: Array<{
          id: string;
          title: string;
          registerLabel: string;
          text: string;
          targetWords: Array<{ wordId: string; surfaceForm: string; plainGloss: string }>;
        }>;
      };

      const actCashOuts: CashOutItem[] = [];
      for (let i = 0; i < (raw.cashOuts ?? []).length; i += 1) {
        const co = raw.cashOuts![i];
        const expectedOptions = co.type === 'se' ? 6 : 5;
        const expectedCorrect = co.type === 'se' ? 2 : 1;
        if (!co.options || co.options.length !== expectedOptions) continue;
        if (co.correctOptionIds.length !== expectedCorrect) continue;

        const matchedWordIds = co.options
          .map((o) => normalizeWordId(o.wordId || o.word))
          .filter((wid) => lexiconMap.has(wid));
        if (matchedWordIds.length === 0) continue;

        actCashOuts.push({
          id: `co-${act.actId}-${i + 1}`,
          type: co.type,
          actId: act.actId,
          wordIds: [...new Set(matchedWordIds)],
          stem: co.stem.trim(),
          options: co.options.map((o, idx) => {
            const wid = normalizeWordId(o.wordId || o.word);
            return {
              id: o.id || String.fromCharCode(97 + idx),
              word: o.word.trim(),
              wordId: lexiconMap.has(wid) ? wid : undefined,
            };
          }),
          correctOptionIds: co.correctOptionIds,
          explanation: co.explanation.trim(),
        });
      }

      const actXrays: XRayPassage[] = [];
      for (let i = 0; i < (raw.xRayPassages ?? []).length; i += 1) {
        const p = raw.xRayPassages![i];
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
          if (usedRanges.some(([s, e]) => start < e && end > s)) continue;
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
          actXrays.push({
            id: `xray-${act.actId}-${i + 1}`,
            title: p.title.trim(),
            registerLabel: p.registerLabel.trim(),
            text,
            highlights,
          });
        }
      }

      cached = { cashOuts: actCashOuts, xRayPassages: actXrays };
      writeFileSync(actCachePath, JSON.stringify(cached, null, 2), 'utf-8');
    }

      return cached;
    }
  );

  const cashOuts: CashOutItem[] = [];
  const xRayPassages: XRayPassage[] = [];
  for (const cached of actExtraResults) {
    if (cached) {
      cashOuts.push(...cached.cashOuts);
      xRayPassages.push(...cached.xRayPassages);
    }
  }

  const coldProofs = allRankedWords
    .map((w) => existingColdProofsByWord.get(w.wordId))
    .filter((x): x is ColdProofItem => Boolean(x));

  return { coldProofs, cashOuts, xRayPassages };
}

function loadExistingCompiledActs(packsDir: string): ActPack[] {
  const actsDir = join(packsDir, 'acts');
  if (!existsSync(actsDir)) return [];
  const files = readdirSync(actsDir)
    .filter((f) => /^act-\d+\.json$/.test(f))
    .sort();
  const acts: ActPack[] = [];
  for (const f of files) {
    const raw = JSON.parse(readFileSync(join(actsDir, f), 'utf-8'));
    acts.push(ActPackSchema.parse(raw));
  }
  acts.sort((a, b) => a.actNumber - b.actNumber);
  return acts;
}

function rebuildLexiconAndManifest(
  packsDir: string,
  allActs: ActPack[],
  lexiconMap: Map<string, LexiconEntry>
): BookManifest {
  // Ensure every slot word in compiled acts is represented in lexiconMap
  const rankAllocator = createDynamicRankAllocator(lexiconMap);
  for (const act of allActs) {
    for (const scene of act.scenes) {
      for (const para of scene.paragraphs) {
        for (const slot of para.slots) {
          if (!lexiconMap.has(slot.wordId)) {
            lexiconMap.set(slot.wordId, {
              wordId: slot.wordId,
              lemma: slot.lemma,
              roiRank: slot.roiRank || rankAllocator.allocate(slot.lemma),
              clusterId: slot.clusterId,
              wordClass: slot.wordClass,
              stressGuide: slot.stressGuide,
              primeGloss: slot.primeGloss,
              contrastWord: slot.contrastWord,
            });
          }
        }
      }
    }
  }

  const lexiconList = [...lexiconMap.values()].sort((a, b) => a.roiRank - b.roiRank);
  writeFileSync(
    join(packsDir, 'lexicon.json'),
    JSON.stringify(lexiconList, null, 2),
    'utf-8'
  );

  const manifest: BookManifest = BookManifestSchema.parse({
    version: '2.0.0',
    title: 'The Count of Monte Cristo — Showrunner Cut',
    totalActs: allActs.length,
    totalScenes: allActs.reduce((acc, a) => acc + a.scenes.length, 0),
    totalWords: allActs.reduce(
      (acc, a) => acc + a.scenes.reduce((sAcc, s) => sAcc + s.wordCount, 0),
      0
    ),
    clusters: CLUSTERS_32,
    characters: MONTE_CRISTO_CHARACTERS,
    acts: allActs.map((act) => ({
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

  return manifest;
}

export function validateCompiledPacks(
  strictDefiningVocab = false,
  plan?: BookVocabPlan | null
): void {
  const packsDir = join(process.cwd(), 'public', 'packs');
  const manifestRaw = JSON.parse(readFileSync(join(packsDir, 'manifest.json'), 'utf-8'));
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

  const lexiconRaw = JSON.parse(readFileSync(join(packsDir, 'lexicon.json'), 'utf-8')) as unknown[];
  const lexicon = lexiconRaw.map((e) => LexiconEntrySchema.parse(e));

  const extrasPath = join(packsDir, 'extras.json');
  const extras = existsSync(extrasPath)
    ? ExtrasPackSchema.parse(JSON.parse(readFileSync(extrasPath, 'utf-8')))
    : { coldProofs: [], cashOuts: [], xRayPassages: [] };

  const loadedActs: ActPack[] = [];
  let totalSlots = 0;
  let totalWords = 0;
  let chipOovCount = 0;
  let glossLenWarnCount = 0;

  for (const actMeta of manifest.acts) {
    const actPath = join(packsDir, actMeta.file);
    const actRaw = JSON.parse(readFileSync(actPath, 'utf-8'));
    const act = ActPackSchema.parse(actRaw);
    loadedActs.push(act);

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
          if (sl.primeGloss.length > 18 || sl.primeGloss.split(/\s+/).length > 2) {
            glossLenWarnCount += 1;
            if (strictDefiningVocab) {
              throw new Error(
                `primeGloss too long ("${sl.primeGloss}") in ${scene.sceneId} ${sl.lemma}`
              );
            }
          }
          for (const chip of sl.chips) {
            const cOov = findNonDefiningWords(chip.text);
            if (cOov.length > 0) {
              chipOovCount += 1;
              if (strictDefiningVocab) {
                throw new Error(
                  `Out-of-frequency chip word(s) [${cOov.join(', ')}] in ${scene.sceneId} ${sl.lemma} chip "${chip.text}"`
                );
              }
            }
          }
        }
      }
      console.log(
        `  [OK] ${scene.sceneId}: ${scene.wordCount} words, ${slotCount} verified CandidateSlots`
      );
    }
  }

  let loadedPlan = plan ?? null;
  if (!loadedPlan && existsSync(BOOK_PLAN_PATH)) {
    try {
      loadedPlan = JSON.parse(readFileSync(BOOK_PLAN_PATH, 'utf-8')) as BookVocabPlan;
    } catch {
      loadedPlan = null;
    }
  }

  const audit = auditBookCoverage(loadedActs, loadedPlan);
  console.log('\n--- Full-Book Coverage & Quality Audit ---');
  console.log(
    `  Acts: ${audit.compiledActs} | Scenes: ${audit.compiledScenes} | Words: ${totalWords} | Slots: ${totalSlots} | Unique GRE words: ${audit.totalUniqueWords}`
  );
  if (audit.plannedWordsInScope > 0) {
    console.log(
      `  Planned landing: ${audit.landedPlannedWords}/${audit.plannedWordsInScope} (${(
        (audit.landedPlannedWords / audit.plannedWordsInScope) *
        100
      ).toFixed(1)}%) | Missing planned: ${audit.missingPlannedWords.length}`
    );
  }
  console.log(
    `  Occurrences: 1x(orphans)=${audit.occurrenceHistogram.once}, 2x=${audit.occurrenceHistogram.twice}, 3x=${audit.occurrenceHistogram.thrice}, 4x+=${audit.occurrenceHistogram.fourPlus} | Cross-Act: ${audit.crossActWords} (${audit.crossActPct}%)`
  );
  console.log(
    `  1st->2nd scene gap: median=${audit.firstToSecondGapMedian ?? 'n/a'}, p90=${audit.firstToSecondGapP90 ?? 'n/a'} | Warm2 same-pool decoys: ${audit.warm2DecoyInPool}/${audit.warm2DecoyTotal} (${audit.warm2DecoyInPoolPct}%)`
  );
  if (chipOovCount > 0 || glossLenWarnCount > 0) {
    console.log(
      `  Defining-vocab notes: chipOov=${chipOovCount}, glossLenWarn=${glossLenWarnCount}`
    );
  }
  if (audit.lowLandingScenes.length > 0) {
    console.log(
      `  Low planned-new landing scenes (<50%): ${audit.lowLandingScenes
        .map((s) => `${s.sceneId}(${s.landedNew}/${s.plannedNew})`)
        .join(', ')}`
    );
  }

  console.log(
    `\nValidation PASSED: ${manifest.acts.length} act(s), ${manifest.totalScenes} scene(s), ${totalWords} words, ${totalSlots} verified slots, ${lexicon.length} lexicon entries, ${extras.coldProofs.length} Cold Proofs, ${extras.cashOuts.length} Cash-Outs, ${extras.xRayPassages.length} X-Ray passages.`
  );
}

async function compileActs(opts: CliOptions): Promise<void> {
  const fullBookActs = buildBookPlan();
  const vocabPlan = buildGreedyVocabPlan(fullBookActs, GRE_TARGET_POOL);
  ensureDir(COMPILER_CACHE_DIR);
  writeFileSync(BOOK_PLAN_PATH, JSON.stringify(vocabPlan, null, 2), 'utf-8');

  if (opts.planOnly) {
    console.log(
      `Greedy Book Plan generated: ${vocabPlan.totalActs} acts, ${vocabPlan.totalScenes} scenes, ${vocabPlan.targetPoolSize} target words.`
    );
    console.log('Planned occurrence stats:', vocabPlan.plannedOccurrenceStats);
    console.log(`Saved plan to ${BOOK_PLAN_PATH}`);
    return;
  }

  const packsDir = join(process.cwd(), 'public', 'packs');
  const actsDir = join(packsDir, 'acts');
  ensureDir(actsDir);

  const ai = opts.dryRun ? null : getGenAiClient();
  const lexiconMap = new Map<string, LexiconEntry>(
    CORE_LEXICON_SEED.map((w) => [w.wordId, w])
  );

  // Merge existing lexicon entries from disk so partial runs preserve ranks
  const existingLexPath = join(packsDir, 'lexicon.json');
  if (!opts.force && existsSync(existingLexPath)) {
    try {
      const existingLex = JSON.parse(readFileSync(existingLexPath, 'utf-8')) as LexiconEntry[];
      for (const entry of existingLex) {
        if (!lexiconMap.has(entry.wordId)) {
          lexiconMap.set(entry.wordId, entry);
        }
      }
    } catch {
      // Ignore corrupt lexicon file
    }
  }

  if (opts.extrasOnly) {
    const existingActs = loadExistingCompiledActs(packsDir);
    if (existingActs.length === 0) {
      throw new Error('No compiled acts found in public/packs/acts/ for --extras-only');
    }
    rebuildLexiconAndManifest(packsDir, existingActs, lexiconMap);
    const extras = ExtrasPackSchema.parse(
      await buildExtrasPackIncremental(ai, opts, existingActs, lexiconMap)
    );
    writeFileSync(join(packsDir, 'extras.json'), JSON.stringify(extras, null, 2), 'utf-8');
    console.log(
      `ExtrasPack updated (${extras.coldProofs.length} Cold Proofs, ${extras.cashOuts.length} Cash-Outs, ${extras.xRayPassages.length} X-Rays). Session cost: $${sessionCostUsd.toFixed(4)}`
    );
    validateCompiledPacks(opts.strictDefiningVocab, vocabPlan);
    return;
  }

  const rankAllocator = createDynamicRankAllocator(lexiconMap);
  const budgetBySceneId = new Map<string, SceneVocabBudget>(
    vocabPlan.scenes.map((s) => [s.sceneId, s])
  );

  // Determine which acts / scenes to compile
  let targetActNumbers: Set<number>;
  let retrySceneFilter: Set<string> | null = null;

  if (opts.retryFailed) {
    const failed = loadFailedScenes();
    if (failed.length === 0) {
      console.log('No failed scenes recorded in .cache/compiler/failed-scenes.json.');
      return;
    }
    retrySceneFilter = new Set(failed.map((f) => f.sceneId));
    targetActNumbers = new Set(failed.map((f) => f.actNumber));
    console.log(
      `Retrying ${failed.length} failed scene(s) across ${targetActNumbers.size} act(s)...`
    );
  } else if (opts.actsSpec) {
    targetActNumbers = parseActRangeSpec(opts.actsSpec, fullBookActs.length);
  } else {
    targetActNumbers = new Set(
      fullBookActs.slice(0, opts.maxActs).map((a) => a.actNumber)
    );
  }

  const targetActs: ActSourceSpec[] = fullBookActs.filter((a) =>
    targetActNumbers.has(a.actNumber)
  );

  console.log(
    `GVF Compiler starting: ${targetActs.length} act(s) (of ${fullBookActs.length}), literary=${opts.literaryModel}[${opts.literaryThinking}], judge=${opts.judgeModel}[${opts.judgeThinking}], tier=${opts.serviceTier}, dryRun=${opts.dryRun}`
  );

  let carryOverWords: string[] = [];

  for (const actSpec of targetActs) {
    console.log(`\nCompiling ${actSpec.title} (${actSpec.scenes.length} scenes)...`);
    const actFilePath = join(actsDir, `${actSpec.actId}.json`);
    const existingAct =
      !opts.force && existsSync(actFilePath)
        ? ActPackSchema.parse(JSON.parse(readFileSync(actFilePath, 'utf-8')))
        : null;
    const existingScenesById = new Map(
      (existingAct?.scenes ?? []).map((s) => [s.sceneId, s])
    );

    const compiledScenes: ScenePack[] = [];
    let actHadFailure = false;

    const sceneResults = await mapConcurrent(
      actSpec.scenes,
      opts.concurrency,
      async (sceneSpec) => {
        const budget = budgetBySceneId.get(sceneSpec.sceneId)!;
        if (retrySceneFilter && !retrySceneFilter.has(sceneSpec.sceneId)) {
          const prev = existingScenesById.get(sceneSpec.sceneId);
          if (prev) {
            return { ok: true as const, scene: prev, missedNew: [] as string[] };
          }
        }

        try {
          const rawChapterParagraphs = await fetchChapterPart(
            sceneSpec.chapterNumber,
            sceneSpec.partIndex,
            sceneSpec.partCount
          );

          let recapBlurb: string;
          let taggedParagraphs: string[];

          if (opts.dryRun || !ai) {
            const sampleWords = [
              ...budget.newWords,
              ...budget.shortReviewWords,
              ...budget.crossActReviewWords,
            ].slice(0, 12);
            recapBlurb = `${sceneSpec.title} continues the story cleanly.`;
            taggedParagraphs = rawChapterParagraphs.slice(0, 10).map((p, idx) => {
              const w = sampleWords[idx % Math.max(1, sampleWords.length)] ?? 'belie';
              return `${p} He paused with [[a quiet sign -> ${w}]] in his tone.`;
            });
          } else {
            const res = await runLiteraryPass(
              ai,
              opts,
              sceneSpec,
              rawChapterParagraphs,
              budget,
              carryOverWords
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

          // Pass 3: Psychometric & Judge Pass (with same-pool decoy bank + defining-vocab repair)
          const judgeMap =
            opts.dryRun || !ai
              ? buildDryRunJudge(flatSpans, budget.samePoolDecoyBank)
              : await runPsychometricJudgePass(
                  ai,
                  opts,
                  sceneSpec,
                  flatSpans,
                  budget.samePoolDecoyBank
                );

          const paragraphs: Paragraph[] = [];
          const landedInScene = new Set<string>();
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

              // Final defining-vocab safety fallback on primeGloss
              let finalGloss = judged.primeGloss.trim();
              if (
                findNonDefiningWords(finalGloss).length > 0 ||
                finalGloss.length > 18 ||
                finalGloss.split(/\s+/).length > 2
              ) {
                const seedFallback = LEXICON_BY_LEMMA.get(lemma)?.primeGloss;
                if (seedFallback && findNonDefiningWords(seedFallback).length === 0) {
                  finalGloss = seedFallback;
                } else {
                  continue;
                }
              }

              const existingLex = lexiconMap.get(lemma);
              const poolMeta = TARGET_POOL_BY_LEMMA.get(lemma);
              const clusterId = VALID_CLUSTER_IDS.has(judged.clusterId)
                ? judged.clusterId
                : existingLex?.clusterId ?? poolMeta?.clusterId ?? 'deceit-betrayal';

              const roiRank = existingLex?.roiRank ?? rankAllocator.allocate(lemma);

              if (!existingLex) {
                lexiconMap.set(lemma, {
                  wordId: lemma,
                  lemma,
                  roiRank,
                  clusterId,
                  wordClass: judged.wordClass,
                  stressGuide: judged.stressGuide.trim(),
                  primeGloss: finalGloss,
                  contrastWord: judged.contrastWord.trim(),
                });
              }

              const slotId = `${sceneSpec.sceneId}-p${pIdx}-${verifiedSlots.length}`;
              const shuffledChips = deterministicShuffle(
                [
                  { id: 'c1', text: judged.correctChip.trim(), isCorrect: true },
                  { id: 'c2', text: judged.distractor1.trim(), isCorrect: false },
                  { id: 'c3', text: judged.distractor2.trim(), isCorrect: false },
                ],
                slotId
              );
              const correctChipId = shuffledChips.find((c) => c.isCorrect)?.id ?? 'c1';

              const shuffledWarm2 = sanitizeWarm2Pills(
                item.span.escalatedPhrase,
                lemma,
                judged,
                budget.samePoolDecoyBank,
                slotId
              );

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
                primeGloss: finalGloss,
                whisperNudge: judged.whisperNudge.trim(),
                promptText: judged.promptText.trim(),
                chips: shuffledChips,
                correctChipId,
                contrastWord: judged.contrastWord.trim(),
                blurbHit: judged.blurbHit.trim(),
                blurbMiss: judged.blurbMiss.trim(),
                warm2Pills: shuffledWarm2,
              });

              landedInScene.add(lemma);
              acceptedCount += 1;
            }

            paragraphs.push(
              ParagraphSchema.parse({
                paragraphIdx: pIdx,
                baseText: ep.baseText,
                slots: verifiedSlots,
              })
            );
          }

          const missedNew = budget.newWords.filter((w) => !landedInScene.has(w));
          const sceneWordCount = paragraphs.reduce((acc, p) => acc + countWords(p.baseText), 0);
          const scenePack: ScenePack = {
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
          };

          clearSceneFailed(sceneSpec.sceneId);
          console.log(
            `  [Compiled] ${sceneSpec.sceneId}: ${sceneWordCount} words, ${acceptedCount}/${flatSpans.length} slots accepted (new landed ${budget.newWords.length - missedNew.length}/${budget.newWords.length})`
          );
          return { ok: true as const, scene: scenePack, missedNew };
        } catch (err) {
          markSceneFailed(sceneSpec.sceneId, actSpec.actNumber, 'compile', err);
          console.error(
            `  [FAILED] ${sceneSpec.sceneId}:`,
            err instanceof Error ? err.message : err
          );
          return { ok: false as const, scene: null, missedNew: [] as string[] };
        }
      }
    );

    const actMissedNew: string[] = [];
    for (const r of sceneResults) {
      if (r.ok && r.scene) {
        compiledScenes.push(r.scene);
        actMissedNew.push(...r.missedNew);
      } else {
        actHadFailure = true;
      }
    }
    carryOverWords = [...new Set(actMissedNew)].slice(0, 6);

    if (!actHadFailure && compiledScenes.length === actSpec.scenes.length) {
      const validatedAct = ActPackSchema.parse({
        actId: actSpec.actId,
        actNumber: actSpec.actNumber,
        title: actSpec.title,
        subtitle: actSpec.subtitle,
        scenes: compiledScenes,
      });
      writeFileSync(actFilePath, JSON.stringify(validatedAct, null, 2), 'utf-8');
      console.log(
        `  [Saved] ${actSpec.actId}.json | Session API calls=${sessionCalls}, cost=$${sessionCostUsd.toFixed(4)}`
      );
    } else {
      console.warn(
        `  [Incomplete Act] ${actSpec.actId} had failed scene(s); run --retry-failed to resume cleanly.`
      );
    }
  }

  // Merge all compiled acts currently on disk into manifest.json & lexicon.json
  const allCompiledActs = loadExistingCompiledActs(packsDir);
  if (allCompiledActs.length > 0) {
    rebuildLexiconAndManifest(packsDir, allCompiledActs, lexiconMap);

    if (!opts.skipExtras) {
      const extras = ExtrasPackSchema.parse(
        await buildExtrasPackIncremental(ai, opts, allCompiledActs, lexiconMap)
      );
      writeFileSync(join(packsDir, 'extras.json'), JSON.stringify(extras, null, 2), 'utf-8');
    } else if (!existsSync(join(packsDir, 'extras.json'))) {
      writeFileSync(
        join(packsDir, 'extras.json'),
        JSON.stringify({ coldProofs: [], cashOuts: [], xRayPassages: [] }, null, 2),
        'utf-8'
      );
    }

    console.log('\nRunning strict validation & coverage audit on emitted packs...');
    validateCompiledPacks(opts.strictDefiningVocab, vocabPlan);
  }

  const remainingFailed = loadFailedScenes();
  if (remainingFailed.length > 0) {
    console.warn(
      `\nWARNING: ${remainingFailed.length} scene(s) recorded as failed in ${FAILED_SCENES_PATH}. Re-run with --retry-failed.`
    );
  }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.validateOnly) {
    validateCompiledPacks(opts.strictDefiningVocab);
    return;
  }
  await compileActs(opts);
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('compileBook.ts');

if (isMainModule) {
  main().catch((err) => {
    console.error('Compiler error:', err);
    process.exit(1);
  });
}
