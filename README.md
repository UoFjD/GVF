# GVF

A local-first, silent, all-English mobile PWA for building Shorter GRE Verbal (TC/SE) vocabulary precision by reading a modernized cut of *The Count of Monte Cristo*—without ever staring at a word list or flashcard deck.

Built for fluent readers (TOEFL 100+ / IELTS 6.5+) targeting **150–163** on GRE Verbal.

---

## How It Works

GVF weaves high-yield GRE vocabulary directly into serialized ~800-word scenes and escalates each word from passive recognition to real exam recall using **FSRS** (`ts-fsrs`):

- **Prime** — Unobtrusive interlinear glosses tucked above first-encounter words so reading flow never breaks.
- **Inline Semantic Recall** — 6–8 non-blocking in-story recall moments per scene: tap any subtly underlined target word to reveal its plain-English gloss in place and self-rate (`Got it` / `Missed it` / `Already known`) without interrupting prose flow.
- **Objective Cloze Ignition** — Focused in-story stops reserved for blanked-out **Cloze Recall** (using grammatically matched same-pool GRE decoys) and stubborn misses, backed by honest `Just peel` and `Lucky guess` controls and a 100-word acquisition WIP cap.
- **Echo** — Previously learned words recur silently in later scenes with subtle tap-to-peek whispers.
- **Breathing Landing** — Every scene ends on a calm, study-free rest screen with a bottom touch-inert zone so OS home swipes never accidentally advance the page.
- **Ledger** — Grouped 32-territory vertical arc map, cover-first **Cold Proof** academic register checks (unlocked only via objective Cloze proof, never self-rating alone), **X-Ray** GRE passages linked back to story scenes, and compact serialized recovery code backup.
- **1% Mode** — Collapses all stops and inline recall prompts into pure interlinear reading when energy is low.

---

## Design Principles

- **100% Silent & All-English** — Zero `<audio>` or Web Speech APIs (never ducks background music), zero spelling inputs, zero Chinese glosses.
- **Zero Chain-Lookup Defining Vocabulary** — All interlinear glosses, territory labels, and distractors are gated offline against a ~7,000-lemma everyday corpus built from **ECDICT** + **SUBTLEX-US** (`wink-lemmatizer` + ECDICT `exchange`).
- **Editorial Typography & Astigmatism-Safe Themes** — Offline-bundled `Literata` and `Inter` variable fonts, warm archival paper (Light) and charcoal (Dark) palettes following system preference, and restrained `prefers-reduced-motion`-aware transitions.
- **Zero Runtime Backend** — Static Vite PWA with IndexedDB (`Dexie.js`), `<4 KB` LZ-compressed `localStorage` mirror, and Brotli (`-q 11`) precompressed assets ready for GitHub Pages or Cloudflare Pages.

---

## Current Status

- **Complete Showrunner Cut (40 Acts / 158 Scenes):** All 117 chapters of *The Count of Monte Cristo* modernized and planned across an 884-word high-yield GRE Verbal TC/SE pool with cross-Act recurrence, same-pool Cloze decoys, and academic Cold Proof / Cash-Out / X-Ray transfer packs bundled in `public/packs/`.
- **Offline Compiler:** 3-stage pipeline in `scripts/compiler/` with deterministic greedy full-book planning, Flex-tier resume/retry, and decoupled incremental Extras generation (`npm run compile:book`, `npm run compile:extras`).

---

## Development

```bash
npm install
npm run dev
```

### Build & Verify

```bash
npm test
npm run compile:validate
npm run build
npm run preview
```

### Offline Content Compiler

Requires a Gemini API key in `.env` (`GOOGLE_API_KEY=...`, never committed):

```bash
npm run compile:act1
```

---

## Credits & Data Sources

- Novel source: *The Count of Monte Cristo* by Alexandre Dumas (public domain, Standard Ebooks).
- Defining-vocabulary corpus: [ECDICT](https://github.com/skywind3000/ECDICT) + [SUBTLEX-US](https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus) + [wink-lemmatizer](https://github.com/winkjs/wink-lemmatizer).
- Spaced repetition: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
