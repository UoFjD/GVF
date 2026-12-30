import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let cachedVocab: Set<string> | null = null;

// Irregular English inflections whose base lemma is in Oxford 3000 / Longman 3000
const IRREGULAR_TO_BASE: Record<string, string> = {
  am: 'be',
  are: 'be',
  is: 'be',
  was: 'be',
  were: 'be',
  been: 'be',
  being: 'be',
  has: 'have',
  had: 'have',
  having: 'have',
  does: 'do',
  did: 'do',
  done: 'do',
  went: 'go',
  gone: 'go',
  came: 'come',
  gave: 'give',
  given: 'give',
  took: 'take',
  taken: 'take',
  made: 'make',
  said: 'say',
  saw: 'see',
  seen: 'see',
  knew: 'know',
  known: 'know',
  thought: 'think',
  told: 'tell',
  found: 'find',
  felt: 'feel',
  left: 'leave',
  kept: 'keep',
  held: 'hold',
  brought: 'bring',
  wrote: 'write',
  written: 'write',
  spoke: 'speak',
  spoken: 'speak',
  broke: 'break',
  broken: 'break',
  chose: 'choose',
  chosen: 'choose',
  hid: 'hide',
  hidden: 'hide',
  hiding: 'hide',
  won: 'win',
  lost: 'lose',
  paid: 'pay',
  met: 'meet',
  sat: 'sit',
  stood: 'stand',
  led: 'lead',
  fed: 'feed',
  fled: 'flee',
  caught: 'catch',
  taught: 'teach',
  bought: 'buy',
  fought: 'fight',
  sought: 'seek',
  sent: 'send',
  spent: 'spend',
  built: 'build',
  bent: 'bend',
  lent: 'lend',
  meant: 'mean',
  dealt: 'deal',
  heard: 'hear',
  grown: 'grow',
  grew: 'grow',
  drawn: 'draw',
  drew: 'draw',
  shown: 'show',
  thrown: 'throw',
  threw: 'throw',
  blown: 'blow',
  blew: 'blow',
  driven: 'drive',
  drove: 'drive',
  risen: 'rise',
  rose: 'rise',
  fallen: 'fall',
  fell: 'fall',
  forgotten: 'forget',
  forgot: 'forget',
  forgiven: 'forgive',
  forgave: 'forgive',
  began: 'begin',
  begun: 'begin',
  sworn: 'swear',
  swore: 'swear',
  worn: 'wear',
  wore: 'wear',
  torn: 'tear',
  tore: 'tear',
  men: 'man',
  women: 'woman',
  children: 'child',
  people: 'person',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  less: 'little',
  least: 'little',
  more: 'much',
  most: 'much',
  older: 'old',
  oldest: 'old',
  further: 'far',
  furthest: 'far',
  won_t: 'will',
  don_t: 'do',
  doesn_t: 'do',
  didn_t: 'do',
  can_t: 'can',
  isn_t: 'be',
  aren_t: 'be',
  wasn_t: 'be',
  weren_t: 'be',
  haven_t: 'have',
  hasn_t: 'have',
  hadn_t: 'have',
  couldn_t: 'could',
  wouldn_t: 'would',
  shouldn_t: 'should',
};

export function loadDefiningVocab(): Set<string> {
  if (cachedVocab) return cachedVocab;
  const filePath = join(
    process.cwd(),
    'scripts',
    'compiler',
    'data',
    'defining-vocab.txt'
  );
  const raw = readFileSync(filePath, 'utf-8');
  const set = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (w) set.add(w);
  }
  cachedVocab = set;
  return set;
}

function candidateStems(word: string): string[] {
  const out = new Set<string>([word]);
  if (IRREGULAR_TO_BASE[word]) out.add(IRREGULAR_TO_BASE[word]);

  // Strip regular English prefixes (un-, re-, dis-, over-, non-, self-, mis-)
  for (const prefix of ['un', 're', 'dis', 'over', 'non', 'mis', 'out', 'sub']) {
    if (word.startsWith(prefix) && word.length > prefix.length + 2) {
      out.add(word.slice(prefix.length));
    }
  }

  const expandSuffixes = (w: string) => {
    const local: string[] = [];
    if (w.endsWith('ies') && w.length > 4) local.push(w.slice(0, -3) + 'y');
    if (w.endsWith('es') && w.length > 3) {
      local.push(w.slice(0, -2));
      local.push(w.slice(0, -1));
    }
    if (w.endsWith('s') && w.length > 2) local.push(w.slice(0, -1));
    if (w.endsWith('ied') && w.length > 4) local.push(w.slice(0, -3) + 'y');
    if (w.endsWith('ed') && w.length > 3) {
      const stem = w.slice(0, -2);
      local.push(stem);
      local.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        local.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('ing') && w.length > 4) {
      const stem = w.slice(0, -3);
      local.push(stem);
      local.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        local.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('ily') && w.length > 4) local.push(w.slice(0, -3) + 'y');
    if (w.endsWith('ly') && w.length > 3) {
      local.push(w.slice(0, -2));
      local.push(w.slice(0, -2) + 'e');
      if (w.endsWith('ally')) local.push(w.slice(0, -4));
    }
    if (w.endsWith('ier') && w.length > 4) local.push(w.slice(0, -3) + 'y');
    if (w.endsWith('er') && w.length > 3) {
      const stem = w.slice(0, -2);
      local.push(stem);
      local.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        local.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('iest') && w.length > 5) local.push(w.slice(0, -4) + 'y');
    if (w.endsWith('est') && w.length > 4) {
      local.push(w.slice(0, -3));
      local.push(w.slice(0, -3) + 'e');
    }
    if (w.endsWith('ness') && w.length > 5) {
      const stem = w.slice(0, -4);
      local.push(stem);
      if (stem.endsWith('i')) local.push(stem.slice(0, -1) + 'y');
    }
    if (w.endsWith('less') && w.length > 5) local.push(w.slice(0, -4));
    if (w.endsWith('ful') && w.length > 4) local.push(w.slice(0, -3));
    if (w.endsWith('able') && w.length > 5) {
      local.push(w.slice(0, -4));
      local.push(w.slice(0, -4) + 'e');
    }
    if (w.endsWith('en') && w.length > 4) {
      const stem = w.slice(0, -2);
      local.push(stem);
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        local.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('al') && w.length > 4) local.push(w.slice(0, -2));
    if (w.endsWith('ance') && w.length > 6) local.push(w.slice(0, -4));
    if (w.endsWith('ity') && w.length > 5) {
      local.push(w.slice(0, -3));
      local.push(w.slice(0, -3) + 'e');
    }
    if (w.endsWith('y') && w.length > 3) {
      const stem = w.slice(0, -1);
      local.push(stem);
      local.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        local.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('ish') && w.length > 5) {
      local.push(w.slice(0, -3));
      local.push(w.slice(0, -3) + 'e');
    }
    return local;
  };

  // Two-pass suffix expansion handles stacked inflections like softened -> soften -> soft
  for (let pass = 0; pass < 2; pass += 1) {
    for (const w of [...out]) {
      for (const s of expandSuffixes(w)) out.add(s);
    }
  }
  return [...out];
}

export function isDefiningWord(token: string, vocab = loadDefiningVocab()): boolean {
  const clean = token
    .toLowerCase()
    .replace(/['’]s$/i, '')
    .replace(/['’]t$/i, '_t')
    .replace(/[^a-z_]/g, '');
  if (!clean || clean.length <= 2) return true;
  if (vocab.has(clean)) return true;

  for (const stem of candidateStems(clean)) {
    if (vocab.has(stem)) return true;
  }
  return false;
}

/**
 * Returns every token in `text` that falls outside the Oxford 3000 + Longman 3000
 * everyday defining vocabulary (after regular English inflection/prefix stripping).
 */
export function findNonDefiningWords(
  text: string,
  extraAllowed?: Set<string>
): string[] {
  const vocab = loadDefiningVocab();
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
    if (!isDefiningWord(normalized, vocab)) {
      outOfVocab.push(raw);
    }
  }
  return outOfVocab;
}
