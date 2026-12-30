import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SceneSourceSpec {
  sceneId: string;
  actId: string;
  actNumber: number;
  sceneNumber: number;
  globalIndex: number;
  title: string;
  chapterNumber: number;
  chapterSource: string;
  nextSceneTitle: string | null;
  wellnessCue: string;
  focusCharacters: string[];
}

export interface ActSourceSpec {
  actId: string;
  actNumber: number;
  title: string;
  subtitle: string;
  scenes: SceneSourceSpec[];
}

const STANDARD_EBOOKS_BASE =
  'https://raw.githubusercontent.com/standardebooks/alexandre-dumas_the-count-of-monte-cristo_chapman-and-hall/master/src/epub/text';

const WELLNESS_CUES = [
  'Unclench your jaw and drop your shoulders. Take a sip of water. Stopping here counts as a full scene.',
  'Look past your phone at the farthest wall for ten seconds. Your eyes did real work—stopping here is a clean exit.',
  'Exhale slowly and loosen your grip on the phone. You do not owe the book another paragraph tonight.',
  'Rest your thumbs. Let Marseille fade out for a moment—closing the app here keeps everything right where you left it.',
];

/**
 * Deterministic Showrunner Cut manifest covering the full 117-chapter book.
 * Act 1 (Chapters 1-4) maps 1:1 to 4 brisk 850-950 word scenes for the Act 1 Safety Valve.
 * Remaining chapters map into consecutive 4-scene Acts across the full novel.
 */
export function buildBookPlan(): ActSourceSpec[] {
  const acts: ActSourceSpec[] = [
    {
      actId: 'act-01',
      actNumber: 1,
      title: 'Act I · Marseille, 1815',
      subtitle: 'Arrival, Envy, and the Anonymous Letter',
      scenes: [
        {
          sceneId: 'act-01-s01',
          actId: 'act-01',
          actNumber: 1,
          sceneNumber: 1,
          globalIndex: 0,
          title: 'Scene 1 · Arrival of the Pharaon',
          chapterNumber: 1,
          chapterSource: 'Chapter 1 — Marseilles—The Arrival',
          nextSceneTitle: 'Scene 2 · Father and Son',
          wellnessCue: WELLNESS_CUES[0],
          focusCharacters: ['dantes', 'morrel', 'danglars'],
        },
        {
          sceneId: 'act-01-s02',
          actId: 'act-01',
          actNumber: 1,
          sceneNumber: 2,
          globalIndex: 1,
          title: 'Scene 2 · Father and Son',
          chapterNumber: 2,
          chapterSource: 'Chapter 2 — Father and Son',
          nextSceneTitle: 'Scene 3 · The Catalans',
          wellnessCue: WELLNESS_CUES[1],
          focusCharacters: ['dantes', 'louis-dantes', 'caderousse', 'danglars'],
        },
        {
          sceneId: 'act-01-s03',
          actId: 'act-01',
          actNumber: 1,
          sceneNumber: 3,
          globalIndex: 2,
          title: 'Scene 3 · The Catalans',
          chapterNumber: 3,
          chapterSource: 'Chapter 3 — The Catalans',
          nextSceneTitle: 'Scene 4 · The Conspiracy',
          wellnessCue: WELLNESS_CUES[2],
          focusCharacters: ['mercedes', 'fernand', 'dantes', 'danglars', 'caderousse'],
        },
        {
          sceneId: 'act-01-s04',
          actId: 'act-01',
          actNumber: 1,
          sceneNumber: 4,
          globalIndex: 3,
          title: 'Scene 4 · The Conspiracy',
          chapterNumber: 4,
          chapterSource: 'Chapter 4 — Conspiracy',
          nextSceneTitle: 'Act II · The Betrothal Feast',
          wellnessCue: WELLNESS_CUES[3],
          focusCharacters: ['danglars', 'fernand', 'caderousse', 'dantes'],
        },
      ],
    },
  ];

  // Expand remaining chapters (5..117) deterministically into Acts 2..30+
  let globalIdx = 4;
  let actNum = 2;
  for (let ch = 5; ch <= 117; ch += 4) {
    const endCh = Math.min(117, ch + 3);
    const actId = `act-${String(actNum).padStart(2, '0')}`;
    const scenes: SceneSourceSpec[] = [];
    for (let c = ch; c <= endCh; c += 1) {
      const sceneNum = c - ch + 1;
      scenes.push({
        sceneId: `${actId}-s${String(sceneNum).padStart(2, '0')}`,
        actId,
        actNumber: actNum,
        sceneNumber: sceneNum,
        globalIndex: globalIdx,
        title: `Scene ${sceneNum} · Chapter ${c}`,
        chapterNumber: c,
        chapterSource: `Chapter ${c}`,
        nextSceneTitle: c < 117 ? `Chapter ${c + 1}` : null,
        wellnessCue: WELLNESS_CUES[globalIdx % WELLNESS_CUES.length],
        focusCharacters: ['dantes', 'villefort', 'danglars', 'fernand'],
      });
      globalIdx += 1;
    }
    acts.push({
      actId,
      actNumber: actNum,
      title: `Act ${actNum} · Chapters ${ch}–${endCh}`,
      subtitle: `Showrunner Cut Chapters ${ch}–${endCh}`,
      scenes,
    });
    actNum += 1;
  }

  return acts;
}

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
