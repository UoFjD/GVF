export interface ExtractedSpan {
  startOffset: number;
  endOffset: number;
  rawPhrase: string;
  escalatedPhrase: string;
}

export interface ExtractedParagraph {
  baseText: string;
  spans: ExtractedSpan[];
}

/**
 * Deterministically parses inline `[[plain baseline -> GRE span]]` (or `→`)
 * markers from pure-text literary output into clean TOEFL-100 `baseText` and
 * exact character offsets. Malformed/empty markers gracefully degrade to plain text
 * without ever leaving raw `[[` or `]]` brackets behind.
 */
export function extractCandidateSpans(taggedText: string): ExtractedParagraph {
  let baseText = '';
  const spans: ExtractedSpan[] = [];

  let cursor = 0;
  const len = taggedText.length;

  while (cursor < len) {
    const openIdx = taggedText.indexOf('[[', cursor);
    if (openIdx === -1) {
      baseText += taggedText.slice(cursor);
      break;
    }

    baseText += taggedText.slice(cursor, openIdx);
    const closeIdx = taggedText.indexOf(']]', openIdx + 2);
    if (closeIdx === -1) {
      // Unclosed marker: strip `[[` and keep remainder as plain text
      baseText += taggedText.slice(openIdx + 2);
      break;
    }

    const inner = taggedText.slice(openIdx + 2, closeIdx);
    // Reject nested `[[` cleanly by stripping brackets
    if (inner.includes('[[')) {
      const cleaned = inner.replace(/\[\[|\]\]/g, '').trim();
      baseText += cleaned;
      cursor = closeIdx + 2;
      continue;
    }

    const arrowMatch = inner.match(/^(.*?)(?:->|→)(.*)$/s);
    if (!arrowMatch) {
      baseText += inner.trim();
      cursor = closeIdx + 2;
      continue;
    }

    const rawPhrase = arrowMatch[1].trim();
    const escalatedPhrase = arrowMatch[2].trim();

    if (!rawPhrase) {
      cursor = closeIdx + 2;
      continue;
    }

    if (!escalatedPhrase || escalatedPhrase.toLowerCase() === rawPhrase.toLowerCase()) {
      baseText += rawPhrase;
      cursor = closeIdx + 2;
      continue;
    }

    const startOffset = baseText.length;
    baseText += rawPhrase;
    const endOffset = baseText.length;

    spans.push({
      startOffset,
      endOffset,
      rawPhrase,
      escalatedPhrase,
    });

    cursor = closeIdx + 2;
  }

  // Final safety pass in case stray `]]` remained outside pairs
  if (baseText.includes('[[') || baseText.includes(']]')) {
    const cleanText = baseText.replace(/\[\[|\]\]/g, '');
    return { baseText: cleanText, spans: [] };
  }

  return { baseText, spans };
}

export function validateNonOverlappingSlots(
  baseText: string,
  spans: Array<{ startOffset: number; endOffset: number; rawPhrase: string }>
): boolean {
  const sorted = [...spans].sort((a, b) => a.startOffset - b.startOffset);
  for (let i = 0; i < sorted.length; i += 1) {
    const s = sorted[i];
    if (s.startOffset < 0 || s.endOffset > baseText.length || s.startOffset >= s.endOffset) {
      return false;
    }
    if (baseText.slice(s.startOffset, s.endOffset) !== s.rawPhrase) {
      return false;
    }
    if (i > 0 && s.startOffset < sorted[i - 1].endOffset) {
      return false;
    }
  }
  return true;
}
