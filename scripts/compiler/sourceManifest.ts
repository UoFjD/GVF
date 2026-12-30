import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MONTE_CRISTO_CHARACTERS } from './lexiconSeed';

export type NarrativeArcId =
  | 'marseille'
  | 'chateau-dif'
  | 'italy'
  | 'paris-arrival'
  | 'paris-society'
  | 'revenge-unraveling'
  | 'reckoning';

export interface SceneSourceSpec {
  sceneId: string;
  actId: string;
  actNumber: number;
  sceneNumber: number;
  globalIndex: number;
  title: string;
  chapterNumber: number;
  chapterSource: string;
  partIndex: number;
  partCount: number;
  arcId: NarrativeArcId;
  nextSceneTitle: string | null;
  wellnessCue: string;
  focusCharacters: string[];
}

export interface ActSourceSpec {
  actId: string;
  actNumber: number;
  title: string;
  subtitle: string;
  arcId: NarrativeArcId;
  scenes: SceneSourceSpec[];
}

const STANDARD_EBOOKS_BASE =
  'https://raw.githubusercontent.com/standardebooks/alexandre-dumas_the-count-of-monte-cristo_chapman-and-hall/master/src/epub/text';

export const CHAPTER_SPLIT_2_CHARS = 25_000;
export const CHAPTER_SPLIT_3_CHARS = 44_000;
export const TOTAL_CHAPTERS = 117;

const WELLNESS_CUES = [
  'Unclench your jaw and drop your shoulders. Take a sip of water. Stopping here counts as a full scene.',
  'Look past your phone at the farthest wall for ten seconds. Your eyes did real work—stopping here is a clean exit.',
  'Exhale slowly and loosen your grip on the phone. You do not owe the book another paragraph tonight.',
  'Rest your thumbs. Let the chapter fade out for a moment—closing the app here keeps everything right where you left it.',
];

export function getNarrativeArc(chapterNumber: number): NarrativeArcId {
  if (chapterNumber <= 12) return 'marseille';
  if (chapterNumber <= 24) return 'chateau-dif';
  if (chapterNumber <= 39) return 'italy';
  if (chapterNumber <= 58) return 'paris-arrival';
  if (chapterNumber <= 80) return 'paris-society';
  if (chapterNumber <= 102) return 'revenge-unraveling';
  return 'reckoning';
}

const ARC_LABELS: Record<NarrativeArcId, string> = {
  marseille: 'Marseille, 1815',
  'chateau-dif': 'The Château d’If',
  italy: 'Rome & the Carnival',
  'paris-arrival': 'The Count in Paris',
  'paris-society': 'Gilded Paris',
  'revenge-unraveling': 'The Trap Closes',
  reckoning: 'The Reckoning',
};

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&#8216;|&lsquo;/g, '‘')
    .replace(/&#8220;|&ldquo;/g, '“')
    .replace(/&#8221;|&rdquo;/g, '”')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

export function extractParagraphsFromXhtml(xhtml: string): string[] {
  const matches = xhtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
  const paragraphs: string[] = [];
  for (const m of matches) {
    const stripped = decodeHtmlEntities(
      m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    );
    if (stripped.length > 0) {
      paragraphs.push(stripped);
    }
  }
  return paragraphs;
}

export function extractTitleFromXhtml(xhtml: string, chapterNumber: number): string {
  const titleMatch = xhtml.match(/<title>([^<]+)<\/title>/i);
  const raw = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';
  // Strip leading Roman numeral prefix like "XVII: The Abbé’s Chamber"
  const cleaned = raw.replace(/^[IVXLCDM]+\s*[:.—-]\s*/i, '').trim();
  return cleaned || `Chapter ${chapterNumber}`;
}

/**
 * Splits a chapter's raw paragraphs deterministically at paragraph boundaries
 * so no chapter is ever truncated before Pass 1.
 * - <= 25,000 chars: 1 part
 * - 25,001..44,000 chars: 2 balanced parts
 * - > 44,000 chars: 3 balanced parts
 */
export function splitChapterParagraphs(paragraphs: string[]): string[][] {
  if (paragraphs.length === 0) return [[]];
  const totalChars = paragraphs.reduce((acc, p) => acc + p.length + 2, 0);
  const desiredParts =
    totalChars > CHAPTER_SPLIT_3_CHARS
      ? 3
      : totalChars > CHAPTER_SPLIT_2_CHARS
        ? 2
        : 1;

  if (desiredParts === 1 || paragraphs.length < desiredParts) {
    return [paragraphs];
  }

  const parts: string[][] = [];
  let cursor = 0;
  let remainingChars = totalChars;

  for (let p = 0; p < desiredParts; p += 1) {
    const partsLeft = desiredParts - p;
    if (partsLeft === 1) {
      parts.push(paragraphs.slice(cursor));
      break;
    }
    const targetChars = remainingChars / partsLeft;
    const chunk: string[] = [];
    let chunkChars = 0;
    const maxCursor = paragraphs.length - (partsLeft - 1);

    while (cursor < maxCursor) {
      const nextPara = paragraphs[cursor];
      const nextLen = nextPara.length + 2;
      if (chunk.length > 0 && chunkChars + nextLen * 0.5 > targetChars) {
        break;
      }
      chunk.push(nextPara);
      chunkChars += nextLen;
      cursor += 1;
    }

    if (chunk.length === 0 && cursor < paragraphs.length) {
      chunk.push(paragraphs[cursor]);
      chunkChars += paragraphs[cursor].length + 2;
      cursor += 1;
    }

    parts.push(chunk);
    remainingChars = Math.max(0, remainingChars - chunkChars);
  }

  return parts.filter((c) => c.length > 0);
}

export function detectCharactersInParagraphs(paragraphs: string[]): string[] {
  const joined = paragraphs.join(' ');
  const found: Array<{ id: string; count: number }> = [];
  for (const ch of MONTE_CRISTO_CHARACTERS) {
    let count = 0;
    for (const alias of ch.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matches = joined.match(new RegExp(`\\b${escaped}\\b`, 'g'));
      if (matches) count += matches.length;
    }
    if (count > 0) {
      found.push({ id: ch.id, count });
    }
  }
  found.sort((a, b) => b.count - a.count);
  const top = found.slice(0, 6).map((x) => x.id);
  return top.length > 0 ? top : ['dantes'];
}

export async function fetchStandardEbooksChapter(
  chapterNumber: number,
  cacheDir = join(process.cwd(), '.cache', 'source')
): Promise<string[]> {
  if (!existsSync(cacheDir)) {
    mkdirSync(cacheDir, { recursive: true });
  }
  const cachePath = join(cacheDir, `chapter-${chapterNumber}.xhtml`);
  let xhtml: string;

  if (existsSync(cachePath)) {
    xhtml = readFileSync(cachePath, 'utf-8');
  } else {
    const url = `${STANDARD_EBOOKS_BASE}/chapter-${chapterNumber}.xhtml`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    }
    xhtml = await res.text();
    writeFileSync(cachePath, xhtml, 'utf-8');
  }

  return extractParagraphsFromXhtml(xhtml);
}

export async function fetchChapterPart(
  chapterNumber: number,
  partIndex: number,
  partCount: number,
  cacheDir = join(process.cwd(), '.cache', 'source')
): Promise<string[]> {
  const allParagraphs = await fetchStandardEbooksChapter(chapterNumber, cacheDir);
  if (partCount <= 1) return allParagraphs;
  const parts = splitChapterParagraphs(allParagraphs);
  return parts[Math.min(partIndex, parts.length - 1)] ?? allParagraphs;
}

const PART_ROMAN = ['I', 'II', 'III'];

/**
 * Builds the deterministic Showrunner Cut book plan covering all 117 chapters.
 * When cached Standard Ebooks XHTML files exist in `.cache/source/`, uses real
 * chapter titles, paragraph-boundary long-chapter splits (~156 scenes across ~39 Acts),
 * and detected scene characters. Falls back cleanly to 1:1 chapter mapping when offline.
 */
export function buildBookPlan(
  cacheDir = join(process.cwd(), '.cache', 'source')
): ActSourceSpec[] {
  interface RawSceneStub {
    title: string;
    chapterNumber: number;
    chapterSource: string;
    partIndex: number;
    partCount: number;
    arcId: NarrativeArcId;
    focusCharacters: string[];
  }

  const stubs: RawSceneStub[] = [];

  for (let ch = 1; ch <= TOTAL_CHAPTERS; ch += 1) {
    const cachePath = join(cacheDir, `chapter-${ch}.xhtml`);
    const arcId = getNarrativeArc(ch);

    if (existsSync(cachePath)) {
      const xhtml = readFileSync(cachePath, 'utf-8');
      const baseTitle = extractTitleFromXhtml(xhtml, ch);
      const paragraphs = extractParagraphsFromXhtml(xhtml);
      const parts = splitChapterParagraphs(paragraphs);

      for (let pIdx = 0; pIdx < parts.length; pIdx += 1) {
        const suffix = parts.length > 1 ? ` (Part ${PART_ROMAN[pIdx] ?? pIdx + 1})` : '';
        stubs.push({
          title: `${baseTitle}${suffix}`,
          chapterNumber: ch,
          chapterSource: `Chapter ${ch} — ${baseTitle}${suffix}`,
          partIndex: pIdx,
          partCount: parts.length,
          arcId,
          focusCharacters: detectCharactersInParagraphs(parts[pIdx]),
        });
      }
    } else {
      stubs.push({
        title: `Chapter ${ch}`,
        chapterNumber: ch,
        chapterSource: `Chapter ${ch}`,
        partIndex: 0,
        partCount: 1,
        arcId,
        focusCharacters: ['dantes', 'villefort', 'danglars', 'fernand'],
      });
    }
  }

  // Group into 4-scene Acts (except tail Act if <4 remaining)
  const acts: ActSourceSpec[] = [];
  let actNumber = 1;
  for (let i = 0; i < stubs.length; i += 4) {
    const chunk = stubs.slice(i, i + 4);
    const actId = `act-${String(actNumber).padStart(2, '0')}`;
    const firstCh = chunk[0].chapterNumber;
    const lastCh = chunk[chunk.length - 1].chapterNumber;
    const arcId = chunk[0].arcId;
    const arcLabel = ARC_LABELS[arcId];

    const scenes: SceneSourceSpec[] = chunk.map((stub, idx) => {
      const globalIndex = i + idx;
      const nextStub = stubs[globalIndex + 1] ?? null;
      return {
        sceneId: `${actId}-s${String(idx + 1).padStart(2, '0')}`,
        actId,
        actNumber,
        sceneNumber: idx + 1,
        globalIndex,
        title: stub.title,
        chapterNumber: stub.chapterNumber,
        chapterSource: stub.chapterSource,
        partIndex: stub.partIndex,
        partCount: stub.partCount,
        arcId: stub.arcId,
        nextSceneTitle: nextStub ? nextStub.title : null,
        wellnessCue: WELLNESS_CUES[globalIndex % WELLNESS_CUES.length],
        focusCharacters: stub.focusCharacters,
      };
    });

    const chapterSpan = firstCh === lastCh ? `Chapter ${firstCh}` : `Chapters ${firstCh}–${lastCh}`;
    acts.push({
      actId,
      actNumber,
      title: `Act ${actNumber}: ${arcLabel}`,
      subtitle: `${chapterSpan} — ${chunk[0].title}`,
      arcId,
      scenes,
    });
    actNumber += 1;
  }

  return acts;
}
