interface PronunciationGuideProps {
  guide: string;
}

/**
 * Renders syllable stress cleanly using typographic weight and gentle spacing
 * (e.g. `ob` **see** `kwee` `us`) — zero middle dots, zero hyphens, zero ALL-CAPS.
 */
export function PronunciationGuide({ guide }: PronunciationGuideProps) {
  const syllables = guide
    .split(/[·-]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const ariaSpoken = syllables.map((s) => s.toLowerCase()).join(' ');

  return (
    <span
      aria-label={`Pronunciation: ${ariaSpoken}`}
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: '0.28em',
        fontFamily: 'var(--font-sans)',
        fontSize: '12.5px',
        letterSpacing: '0.015em',
        lineHeight: 1.2,
      }}
    >
      {syllables.map((syl, idx) => {
        const isStressed =
          syllables.length > 1 &&
          syl === syl.toUpperCase() &&
          syl !== syl.toLowerCase();
        return (
          <span
            key={`${syl}-${idx}`}
            style={{
              fontWeight: isStressed ? 700 : 400,
              color: isStressed ? 'var(--text-primary)' : 'var(--text-muted)',
              textDecoration: isStressed ? 'underline' : 'none',
              textDecorationColor: isStressed ? 'var(--accent)' : 'transparent',
              textUnderlineOffset: '3px',
              textDecorationThickness: '1.5px',
            }}
          >
            {syl.toLowerCase()}
          </span>
        );
      })}
    </span>
  );
}
