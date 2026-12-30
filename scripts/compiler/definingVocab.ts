import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import lemmatize from 'wink-lemmatizer';

interface CorpusData {
  vocab: Set<string>;
  inflections: Map<string, string>;
  greExcluded: Set<string>;
}

let cachedCorpus: CorpusData | null = null;

function loadCorpus(): CorpusData {
  if (cachedCorpus) return cachedCorpus;
  const dataDir = join(process.cwd(), 'scripts', 'compiler', 'data');

  const vocab = new Set<string>();
  for (const line of readFileSync(join(dataDir, 'defining-vocab.txt'), 'utf-8').split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (w) vocab.add(w);
  }

  const inflections = new Map<string, string>();
  for (const line of readFileSync(join(dataDir, 'defining-inflections.txt'), 'utf-8').split(/\r?\n/)) {
    const tab = line.indexOf('\t');
    if (tab > 0) {
      inflections.set(line.slice(0, tab).trim().toLowerCase(), line.slice(tab + 1).trim().toLowerCase());
    }
  }

  const greExcluded = new Set<string>();
  for (const line of readFileSync(join(dataDir, 'defining-gre-excluded.txt'), 'utf-8').split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (w) greExcluded.add(w);
  }

  cachedCorpus = { vocab, inflections, greExcluded };
  return cachedCorpus;
}

export function loadDefiningVocab(): Set<string> {
  return loadCorpus().vocab;
}

/**
 * Checks if a single normalized word form resolves to our ECDICT + SUBTLEX-US
 * everyday defining vocabulary via:
 *   1. Direct base lemma match (`defining-vocab.txt`, ~7k B2/TOEFL/IELTS lemmas)
 *   2. Official ECDICT `exchange` inflection table (`defining-inflections.txt`)
 *   3. `wink-lemmatizer` (Princeton WordNet Morphy adaptation: verb/noun/adjective)
 */
function lemmatizeCandidates(word: string, corpus: CorpusData): string[] {
  const out = new Set<string>([word]);
  const exchangeBase = corpus.inflections.get(word);
  if (exchangeBase) out.add(exchangeBase);
  out.add(lemmatize.verb(word));
  out.add(lemmatize.noun(word));
  out.add(lemmatize.adjective(word));
  return [...out];
}

function resolvesDirectly(word: string, corpus: CorpusData): boolean {
  return lemmatizeCandidates(word, corpus).some((c) => corpus.vocab.has(c));
}

/**
 * Transparent B2 word-family check (Paul Nation Level-3/4 affixes):
 * runs AFTER inflectional lemmatization (`wink-lemmatizer` + ECDICT `exchange`)
 * and AFTER excluding low-frequency ECDICT GRE headwords so words like
 * `fleeting` or `deceit` can never sneak through morphological stripping.
 */
function resolvesWordFamily(word: string, corpus: CorpusData): boolean {
  const lemmas = lemmatizeCandidates(word, corpus);
  if (lemmas.some((c) => corpus.vocab.has(c))) return true;

  for (const base of lemmas) {
    // Transparent productive prefixes (e.g. unclear -> clear, unbothered -> bothered, nonstop -> stop, overflowing -> flow)
    for (const prefix of ['un', 'non', 'over', 're', 'dis', 'mis', 'out']) {
      if (base.startsWith(prefix) && base.length > prefix.length + 2) {
        if (resolvesDirectly(base.slice(prefix.length), corpus)) return true;
      }
    }

    // Transparent productive derivational suffixes not handled by inflectional lemmatizers (-ly, -ness, -less, -ful, -en, -al, -y, -ed)
    const candidates: string[] = [];
    if (base.endsWith('ly') && base.length > 4) {
      candidates.push(base.slice(0, -2), base.slice(0, -2) + 'e');
      if (base.endsWith('ily')) candidates.push(base.slice(0, -3) + 'y');
    }
    if (base.endsWith('ness') && base.length > 5) {
      const s = base.slice(0, -4);
      candidates.push(s, s.endsWith('i') ? s.slice(0, -1) + 'y' : s);
    }
    if (base.endsWith('less') && base.length > 5) candidates.push(base.slice(0, -4));
    if (base.endsWith('ful') && base.length > 4) candidates.push(base.slice(0, -3));
    if (base.endsWith('en') && base.length > 4) candidates.push(base.slice(0, -2));
    if (base.endsWith('al') && base.length > 4) candidates.push(base.slice(0, -2));
    if (base.endsWith('ed') && base.length > 4) candidates.push(base.slice(0, -2));
    if (base.endsWith('y') && base.length > 3) {
      const s = base.slice(0, -1);
      candidates.push(s, s + 'e');
      if (s.length >= 3 && s[s.length - 1] === s[s.length - 2]) candidates.push(s.slice(0, -1));
    }

    if (candidates.some((c) => resolvesDirectly(c, corpus))) return true;
  }

  return false;
}

export function isDefiningWord(token: string, vocab?: Set<string>): boolean {
  const corpus = loadCorpus();
  const activeCorpus = vocab ? { ...corpus, vocab } : corpus;
  const clean = token
    .toLowerCase()
    .replace(/['’](s|t|re|ve|ll|d|m)$/i, '')
    .replace(/[^a-z]/g, '');
  if (!clean || clean.length <= 2) return true;
  if (activeCorpus.greExcluded.has(clean)) return false;
  return resolvesWordFamily(clean, activeCorpus);
}

/**
 * Returns every token in `text` that falls outside the ECDICT + SUBTLEX-US
 * everyday defining vocabulary (using ECDICT `exchange` + `wink-lemmatizer`).
 */
export function findNonDefiningWords(
  text: string,
  extraAllowed?: Set<string>
): string[] {
  const tokens = text
    .replace(/[“”".,!?;:()—–]/g, ' ')
    .split(/[\s/-]+/)
    .filter(Boolean);

  const outOfVocab: string[] = [];
  for (const raw of tokens) {
    if (/^\d+$/.test(raw)) continue;
    const normalized = raw.toLowerCase().replace(/[^a-z'’]/g, '');
    if (!normalized) continue;
    if (extraAllowed?.has(normalized)) continue;
    if (!isDefiningWord(normalized)) {
      outOfVocab.push(raw);
    }
  }
  return outOfVocab;
}
