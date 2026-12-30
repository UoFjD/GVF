import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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

describe('GREFF Architectural & Emotional-Safety Guardrails', () => {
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
        // Pink-elephant rule: never mention word lists, flashcards, Anki, or defensive decay copy
        expect(
          content,
          `Pink-elephant wordlist/flashcard copy found in ${filePath}`
        ).not.toMatch(/\b(word\s*lists?|flashcards?|anki|never decays)\b/i);
        // No colored left accent stripe on rounded cards
        expect(
          content,
          `Colored borderLeft stripe found in ${filePath}`
        ).not.toContain('borderLeft:');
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
});
