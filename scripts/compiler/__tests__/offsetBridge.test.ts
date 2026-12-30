import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ActPackSchema } from '../../../src/domain/schema';
import {
  extractCandidateSpans,
  validateNonOverlappingSlots,
} from '../offsetBridge';

describe('Deterministic [[plain -> GRE]] Offset Bridge', () => {
  it('extracts clean baseText and exact startOffset..endOffset spans matching rawPhrase', () => {
    const tagged =
      'Danglars offered an [[overly eager to please -> obsequious]] bow, though his [[calm smile -> serene facade]] [[disguised -> belied]] a sharp calculation.';

    const extracted = extractCandidateSpans(tagged);
    expect(extracted.baseText).toBe(
      'Danglars offered an overly eager to please bow, though his calm smile disguised a sharp calculation.'
    );
    expect(extracted.baseText).not.toContain('[[');
    expect(extracted.baseText).not.toContain(']]');
    expect(extracted.spans).toHaveLength(3);

    for (const span of extracted.spans) {
      expect(extracted.baseText.slice(span.startOffset, span.endOffset)).toBe(
        span.rawPhrase
      );
    }

    expect(extracted.spans[0].escalatedPhrase).toBe('obsequious');
    expect(extracted.spans[2].escalatedPhrase).toBe('belied');
    expect(validateNonOverlappingSlots(extracted.baseText, extracted.spans)).toBe(true);
  });

  it('handles unicode arrows and trims whitespace inside markers cleanly', () => {
    const tagged = 'He gave a [[ reluctant → grudging ]] nod and walked away.';
    const extracted = extractCandidateSpans(tagged);
    expect(extracted.baseText).toBe('He gave a reluctant nod and walked away.');
    expect(extracted.spans).toHaveLength(1);
    expect(extracted.spans[0].rawPhrase).toBe('reluctant');
    expect(extracted.spans[0].escalatedPhrase).toBe('grudging');
    expect(
      extracted.baseText.slice(
        extracted.spans[0].startOffset,
        extracted.spans[0].endOffset
      )
    ).toBe('reluctant');
  });

  it('strips malformed or empty markers safely back to clean baseText', () => {
    const tagged =
      'Edmond spoke [[without -> ]] pause and kept [[broken marker]] going [[frankly -> candidly]].';
    const extracted = extractCandidateSpans(tagged);
    expect(extracted.baseText).not.toContain('[[');
    expect(extracted.baseText).not.toContain(']]');
    expect(extracted.spans).toHaveLength(1);
    expect(extracted.spans[0].rawPhrase).toBe('frankly');
    expect(extracted.spans[0].escalatedPhrase).toBe('candidly');
    expect(
      extracted.baseText.slice(
        extracted.spans[0].startOffset,
        extracted.spans[0].endOffset
      )
    ).toBe('frankly');
  });

  it('validates real compiled public/packs/acts/act-01.json against ActPackSchema', () => {
    const act1Path = join(process.cwd(), 'public', 'packs', 'acts', 'act-01.json');
    const raw = JSON.parse(readFileSync(act1Path, 'utf-8'));
    const parsed = ActPackSchema.parse(raw);

    expect(parsed.scenes).toHaveLength(4);
    for (const scene of parsed.scenes) {
      const slotCount = scene.paragraphs.reduce((sum, p) => sum + p.slots.length, 0);
      expect(slotCount).toBeGreaterThanOrEqual(35);
      for (const para of scene.paragraphs) {
        expect(para.baseText).not.toContain('[[');
        expect(para.baseText).not.toContain(']]');
      }
    }
  });
});
