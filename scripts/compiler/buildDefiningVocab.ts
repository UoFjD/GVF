import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

/**
 * Offline corpus builder for GREFF's Zero Chain-Lookup Defining Vocabulary.
 *
 * Combines two peer-reviewed / open-source lexical datasets:
 *   1. ECDICT (skywind3000/ECDICT): oxford, collins (1-5), bnc, frq, tag, exchange
 *   2. SUBTLEX-US (Brysbaert & New, Ghent University): Zipf frequency & Contextual Diversity (CD)
 *
 * Output (written to scripts/compiler/data/):
 *   - defining-vocab.txt       (~7,000 everyday B2/TOEFL/IELTS base lemmas, 0% Chinese)
 *   - defining-inflections.txt (official ECDICT `exchange` inflection -> base pairs)
 *
 * Usage:
 *   npx tsx scripts/compiler/buildDefiningVocab.ts \
 *     --ecdict /path/to/ecdict.csv \
 *     --subtlex /path/to/SUBTLEXus74286wordstextversion.txt
 */

interface SubtlexStats {
  zipf: number;
  cdPct: number;
}

interface EcdictRow {
  word: string;
  collins: number;
  oxford: number;
  tags: Set<string>;
  bnc: number;
  frq: number;
  exchange: string;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

async function loadSubtlex(filePath: string): Promise<Map<string, SubtlexStats>> {
  const map = new Map<string, SubtlexStats>();
  const rl = createInterface({
    input: createReadStream(filePath, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });
  let isHeader = true;
  for await (const line of rl) {
    if (isHeader) {
      isHeader = false;
      continue;
    }
    const parts = line.split('\t');
    if (parts.length < 8) continue;
    const word = parts[0].trim().toLowerCase();
    const freqCount = Number(parts[1]);
    const cdPct = Number(parts[7]);
    if (!word || Number.isNaN(freqCount)) continue;
    // Brysbaert official Zipf scale: log10((FREQcount + 1) / 51.4) + 3
    const zipf = Math.log10((freqCount + 1) / 51.4) + 3.0;
    map.set(word, { zipf, cdPct: Number.isNaN(cdPct) ? 0 : cdPct });
  }
  return map;
}

async function loadEcdict(filePath: string): Promise<Map<string, EcdictRow>> {
  const map = new Map<string, EcdictRow>();
  const rl = createInterface({
    input: createReadStream(filePath, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });
  let isHeader = true;
  for await (const line of rl) {
    if (isHeader) {
      isHeader = false;
      continue;
    }
    // Fast pre-filter: skip non-lowercase or multi-word entries before full CSV parse
    const firstComma = line.indexOf(',');
    if (firstComma <= 1) continue;
    const rawWord = line.slice(0, firstComma);
    if (!/^[a-z]{2,}$/.test(rawWord)) continue;

    const cols = parseCsvLine(line);
    if (cols.length < 11) continue;
    const word = cols[0].trim();
    const collins = Number(cols[5]) || 0;
    const oxford = Number(cols[6]) || 0;
    const tags = new Set((cols[7] || '').trim().split(/\s+/).filter(Boolean));
    const bnc = Number(cols[8]) || 0;
    const frq = Number(cols[9]) || 0;
    const exchange = (cols[10] || '').trim();
    map.set(word, { word, collins, oxford, tags, bnc, frq, exchange });
  }
  return map;
}

function isLowFreqGreHeadword(row: EcdictRow, stats?: SubtlexStats): boolean {
  const zipf = stats?.zipf ?? 0;
  return row.tags.has('gre') && row.collins <= 1 && row.oxford === 0 && zipf < 3.6;
}

function loadNonPolysemyGreTargets(): Set<string> {
  const lexPath = join(process.cwd(), 'public', 'packs', 'lexicon.json');
  const raw = JSON.parse(readFileSync(lexPath, 'utf-8')) as Array<{
    lemma: string;
    wordClass: string;
  }>;
  return new Set(
    raw
      .filter((entry) => entry.wordClass !== 'polysemy_trap')
      .map((entry) => entry.lemma.toLowerCase())
  );
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const ecdictPath = getArg('--ecdict');
  const subtlexPath = getArg('--subtlex');

  if (!ecdictPath || !subtlexPath) {
    console.error(
      'Usage: npx tsx scripts/compiler/buildDefiningVocab.ts --ecdict <ecdict.csv> --subtlex <SUBTLEXus74286wordstextversion.txt>'
    );
    process.exit(1);
  }

  console.log('Loading SUBTLEX-US...');
  const subtlex = await loadSubtlex(subtlexPath);
  console.log(`Loaded ${subtlex.size} SUBTLEX-US entries.`);

  console.log('Loading ECDICT...');
  const ecdict = await loadEcdict(ecdictPath);
  console.log(`Loaded ${ecdict.size} lowercase single-word ECDICT entries.`);

  const greNonPoly = loadNonPolysemyGreTargets();
  const definingVocab = new Set<string>();
  const inflections = new Map<string, string>();
  const greExcluded = new Set<string>();

  for (const [word, row] of ecdict.entries()) {
    const stats = subtlex.get(word);
    const zipf = stats?.zipf ?? 0;
    const cdPct = stats?.cdPct ?? 0;

    if (greNonPoly.has(word) || isLowFreqGreHeadword(row, stats)) {
      greExcluded.add(word);
      continue;
    }

    const inCore =
      row.oxford === 1 ||
      row.collins >= 3 ||
      (row.bnc > 0 && row.bnc <= 5500 && row.frq > 0 && row.frq <= 5500) ||
      (zipf >= 3.85 && cdPct >= 3.0) ||
      ((row.tags.has('zk') || row.tags.has('gk')) &&
        (zipf >= 3.5 || (row.bnc > 0 && row.bnc <= 8000))) ||
      (row.tags.has('cet4') &&
        (zipf >= 3.7 || (row.bnc > 0 && row.bnc <= 6000 && row.frq > 0 && row.frq <= 6000)));

    if (!inCore) continue;
    definingVocab.add(word);

    if (row.exchange) {
      for (const part of row.exchange.split('/')) {
        const sep = part.indexOf(':');
        if (sep < 0) continue;
        const code = part.slice(0, sep);
        const form = part.slice(sep + 1).trim().toLowerCase();
        if (!/^[a-z]{2,}$/.test(form) || form === word) continue;
        // Official ECDICT inflection codes: p=past, d=past part, i=ing, 3=3rd sing, r=comp, t=super, s=plural
        if (['p', 'd', 'i', '3', 'r', 't', 's'].includes(code)) {
          const formRow = ecdict.get(form);
          if (formRow && isLowFreqGreHeadword(formRow, subtlex.get(form))) continue;
          if (greNonPoly.has(form)) continue;
          inflections.set(form, word);
        }
      }
    }
  }

  const outDir = join(process.cwd(), 'scripts', 'compiler', 'data');
  const sortedVocab = [...definingVocab].sort();
  const sortedInflections = [...inflections.entries()]
    .filter(([form]) => !definingVocab.has(form) && !greExcluded.has(form))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([form, base]) => `${form}\t${base}`);
  const sortedGreExcluded = [...greExcluded].sort();

  writeFileSync(join(outDir, 'defining-vocab.txt'), sortedVocab.join('\n') + '\n', 'utf-8');
  writeFileSync(
    join(outDir, 'defining-inflections.txt'),
    sortedInflections.join('\n') + '\n',
    'utf-8'
  );
  writeFileSync(
    join(outDir, 'defining-gre-excluded.txt'),
    sortedGreExcluded.join('\n') + '\n',
    'utf-8'
  );

  console.log(
    `Wrote defining-vocab.txt (${sortedVocab.length} lemmas), defining-inflections.txt (${sortedInflections.length} ECDICT exchange pairs), and defining-gre-excluded.txt (${sortedGreExcluded.length} low-freq GRE headwords).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
