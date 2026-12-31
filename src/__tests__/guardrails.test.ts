import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findNonDefiningWords, loadDefiningVocab } from '../../scripts/compiler/definingVocab';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;
const FORBIDDEN_AUDIO_PATTERNS = [
  /<audio\b/i,
  /\bAudioContext\b/,
  /\bwebkitAudioContext\b/,
  /\bspeechSynthesis\b/,
  /\bSpeechSynthesisUtterance\b/,
  /\bnew\s+Audio\s*\(/,
];

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === '__tests__') continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe('GVF Architectural & Emotional-Safety Guardrails', () => {
  it('contains zero Unicode emojis and zero audio/TTS APIs across all production src/ files', () => {
    const srcFiles = collectSourceFiles(join(process.cwd(), 'src'));
    expect(srcFiles.length).toBeGreaterThan(5);

    for (const filePath of srcFiles) {
      const content = readFileSync(filePath, 'utf-8');
      expect(content, `Emoji found in ${filePath}`).not.toMatch(EMOJI_REGEX);
      if (filePath.includes('/components/') || filePath.endsWith('/App.tsx')) {
        // Strip syllable-split regex literal before asserting zero middle-dot UI separators
        const withoutSplitRegex = content.replace(/\/\[·-\]\+\//g, '');
        expect(
          withoutSplitRegex,
          `Middle-dot separator found in UI file ${filePath}`
        ).not.toContain('·');
        // Pink-elephant & preachy exit-judging rule: never mention word lists, flashcards, Anki, defensive decay, or exit-justifying lectures
        expect(
          content,
          `Pink-elephant or preachy copy found in ${filePath}`
        ).not.toMatch(/\b(word\s*lists?|flashcards?|anki|never decays|clean exit|owe the book|counts as a full scene|closing the app)\b/i);
        // No one-sided colored stripes on rounded cards/pills (borderLeft / borderBottom on rounded spans)
        expect(
          content,
          `Colored borderLeft stripe found in ${filePath}`
        ).not.toContain('borderLeft:');
        expect(
          content,
          `Colored borderBottom stripe found in ${filePath}`
        ).not.toContain('borderBottom:');
        // No glossy 3D orb radialGradient or neon blur glow slop in editorial SVGs
        expect(
          content,
          `3D orb radialGradient found in ${filePath}`
        ).not.toContain('<radialGradient');
        expect(
          content,
          `Neon blur glow filter found in ${filePath}`
        ).not.toContain('feGaussianBlur');
      }
      for (const pattern of FORBIDDEN_AUDIO_PATTERNS) {
        expect(content, `Audio pattern ${pattern} found in ${filePath}`).not.toMatch(
          pattern
        );
      }
    }
  });

  it('uses static Vite PWA stack with zero Next.js and relative base ./', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf-8'));
    expect(pkg.dependencies?.next).toBeUndefined();
    expect(pkg.devDependencies?.next).toBeUndefined();

    const viteCfg = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain("base: './'");
    expect(viteCfg).toContain('brotliCompress');
  });

  it('enforces Zero Chain-Lookup Defining Vocabulary via the ~7,000-word ECDICT + SUBTLEX-US corpus', () => {
    const vocab = loadDefiningVocab();
    expect(vocab.size).toBeGreaterThanOrEqual(6000);
    expect(vocab.size).toBeLessThanOrEqual(8000);

    // Data-driven verification: low-frequency C1/C2 / GRE chain-lookup words must fail
    const chainLookupTraps = [
      'deceit',
      'evince',
      'servile',
      'malice',
      'caustic',
      'candor',
      'duplicity',
      'reticence',
      'loquacity',
      'parsimony',
      'scorn',
      'rebuke',
      'fleeting',
    ];
    expect(findNonDefiningWords(chainLookupTraps.join(' '))).toEqual(chainLookupTraps);
    // Inflected everyday forms resolve cleanly via ECDICT exchange + wink-lemmatizer
    expect(findNonDefiningWords('went taught children worse softening overflowing')).toEqual([]);

    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), 'public', 'packs', 'manifest.json'), 'utf-8')
    );
    for (const cluster of manifest.clusters) {
      expect(
        findNonDefiningWords(cluster.name),
        `Out-of-frequency word in cluster name "${cluster.name}"`
      ).toEqual([]);
      expect(
        findNonDefiningWords(cluster.subtitle),
        `Out-of-frequency word in cluster subtitle "${cluster.subtitle}"`
      ).toEqual([]);
    }

    let totalChipTokens = 0;
    let oovChipTokens = 0;

    for (const actMeta of manifest.acts) {
      const act = JSON.parse(
        readFileSync(join(process.cwd(), 'public', 'packs', actMeta.file), 'utf-8')
      );
      for (const scene of act.scenes) {
        for (const para of scene.paragraphs) {
          for (const slot of para.slots) {
            expect(
              slot.primeGloss.length,
              `primeGloss too wide (${slot.primeGloss.length} chars) for ${slot.lemma} in ${scene.sceneId}: "${slot.primeGloss}"`
            ).toBeLessThanOrEqual(18);

            const glossOov = findNonDefiningWords(slot.primeGloss);
            expect(
              glossOov,
              `Out-of-frequency words in primeGloss for ${slot.lemma} in ${scene.sceneId} ("${slot.primeGloss}")`
            ).toEqual([]);

            for (const chip of slot.chips) {
              const tokens = chip.text
                .replace(/[“”".,!?;:()—–]/g, ' ')
                .split(/[\s/-]+/)
                .filter(Boolean);
              totalChipTokens += tokens.length;
              oovChipTokens += findNonDefiningWords(chip.text).length;
            }
          }
        }
      }
    }

    // Corpus coverage across all Ignition chips must stay >= 90% within the ~7k frequency list
    const coverage = 1 - oovChipTokens / Math.max(1, totalChipTokens);
    expect(coverage).toBeGreaterThanOrEqual(0.9);
  });
});
