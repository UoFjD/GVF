# GVF

A local-first, silent, all-English mobile PWA for building Shorter GRE Verbal (TC/SE) vocabulary precision by reading a modernized cut of *The Count of Monte Cristo*—without ever staring at a word list or flashcard deck.

Built for fluent readers (TOEFL 100+ / IELTS 6.5+) targeting **150–163** on GRE Verbal.

---

## How It Works

GVF weaves high-yield GRE vocabulary directly into serialized ~800-word scenes and escalates each word from passive recognition to real exam recall using **FSRS** (`ts-fsrs`):

- **Prime** — Unobtrusive interlinear glosses tucked above first-encounter words so reading flow never breaks.
- **Ignition (Recognition → Cloze Recall)** — 3–4 short in-story stops per scene. First contact checks meaning in context; after at least two scenes, words graduate to blanked-out **Cloze Recall** with three grammatically matched GRE candidates. Every check includes honest `Just peel` and `Lucky guess` controls.
- **Echo** — Previously learned words recur silently in later scenes with subtle tap-to-peek whispers.
- **Breathing Landing** — Every scene ends on a calm, study-free rest screen with a bottom touch-inert zone so OS home swipes never accidentally advance the page.
- **Ledger** — Grouped 32-territory vertical arc map, cover-first **Cold Proof** academic register checks, **X-Ray** GRE passages linked back to story scenes, and compact serialized recovery code backup.
- **1% Mode** — Collapses all stops into pure interlinear reading when energy is low.

---

## Design Principles

- **100% Silent & All-English** — Zero `<audio>` or Web Speech APIs (never ducks background music), zero spelling inputs, zero Chinese glosses.
- **Zero Chain-Lookup Defining Vocabulary** — All interlinear glosses, territory labels, and distractors are gated offline against a ~7,000-lemma everyday corpus built from **ECDICT** + **SUBTLEX-US** (`wink-lemmatizer` + ECDICT `exchange`).
- **Editorial Typography & Astigmatism-Safe Themes** — Offline-bundled `Literata` and `Inter` variable fonts, warm archival paper (Light) and charcoal (Dark) palettes following system preference, and restrained `prefers-reduced-motion`-aware transitions.
- **Zero Runtime Backend** — Static Vite PWA with IndexedDB (`Dexie.js`), `<4 KB` LZ-compressed `localStorage` mirror, and Brotli (`-q 11`) precompressed assets ready for GitHub Pages or Cloudflare Pages.

---

## Current Status

- **Playable MVP (Act I):** 4 modernized scenes (3,147 words, 168 verified candidate slots, 16 Cold Proofs, 4 Cash-Outs, 3 X-Ray passages) compiled and bundled in `public/packs/`.
- **Offline Compiler:** 3-stage pipeline in `scripts/compiler/` ready to compile additional acts (`--max-acts N`).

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
