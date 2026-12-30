# GVF — Agent Instructions

GVF is a **100% all-English, zero-wordlist, local-first mobile PWA** designed so maximally fragile / burned-out ("cooked") learners with TOEFL 100+ / IELTS 6.5+ reading baselines can conquer **Shorter GRE Verbal TC/SE (target slider `150`–`163`)** by reading a modernized, showrunner-cut ***The Count of Monte Cristo***.

Before making architectural or product decisions, read the authoritative specs:
- Full engineering specification: `docs/ryugi/specs/2026-12-30-gvf-mvp-design.md`
- Chinese quick-reference summary: `docs/ryugi/specs/2026-12-30-gvf-mvp-design.tldr.md`

---

## Non-Negotiable Architecture & UX Rules

1. **Tech Stack (No Next.js, Zero Runtime Backend):**
   - Build as a pure static client-side PWA using **Vite + React + TypeScript + `vite-plugin-pwa` + `ts-fsrs` + `Dexie.js` (IndexedDB)**.
   - Use relative asset paths (`base: './'`) and build-time **Brotli (`br -q 11`)** compression for zero-cost static hosting on Cloudflare Pages (`*.pages.dev`) or GitHub Pages (and future Capacitor `.apk` wrapping).
   - Persist state dual-layer (IndexedDB + compact `<4 KB` LZ-compressed `localStorage` mirror + 1-tap copy/paste recovery code) to defend against iOS Safari 7-day tab eviction.

2. **100% All-English, 100% Silent, Zero Emojis, Editorial Book Typography:**
   - **All-English:** Zero Chinese glosses, zero spelling input boxes.
   - **Zero Audio:** Never include `<audio>`, Web Speech / TTS, `AudioContext`, or sound effects anywhere—the app must never steal or duck the user's background music. Assist subvocalization visually via spaced, weighted-syllable typography (`<PronunciationGuide />`, e.g., `ob` **see** `kwee` `us`), **never** IPA, **never** middle-dot chains (`ob·SEE·kwee·us`), and **never** hyphenated ALL-CAPS strings (`ob-SEE-kwee-us`).
   - **Zero Emojis:** Never use Unicode emojis or dingbats as UI icons or decorative chrome. Use **`lucide-react`** (`1.5px` consistent stroke SVG icons) exclusively.
   - **Editorial Book Craft (Readest / Apple Books / Kindle Word Wise standards):**
     - **Never join non-parallel UI concepts with middle dots (`·`)** (e.g., never `156 · Ledger`, `Act 1 · Scene 1`, `Scene 2 · Title`, `3 encountered · 0 cold-proofed`). Use real typographic hierarchy: eyebrows, stacked labels, aligned metric columns, and whitespace.
     - Bundle **`@fontsource-variable/literata`** (book prose) and **`@fontsource-variable/inter`** (UI chrome) locally so the PWA stays 100% offline with authentic book typography.
     - Render `Prime` inline glosses as **Kindle Word Wise `<ruby>` interlinear glosses** tucked cleanly above the word—never inject parenthetical stress/definition clutter into the middle of narrative sentences.
     - Keep reading chrome whisper-quiet (borderless top actions, flat tonal surface stepping inspired by Readest, hairline scene progress bar).
     - **Zero AI-slop decorative flourishes or manual walls:** Never put colored left accent stripes (`borderLeft`) on rounded cards, never stack dozens of empty progress-bar boxes, never write explanatory tutorial paragraphs inside tabs (make affordances self-evident; show real warming words instead of empty manual copy), never print defensive reassurance copy like "Progress never decays", and use substantial tactile controls (e.g., thick pill-tube `TubeSlider`) when a minimal screen anchors on one slider.

3. **Astigmatism-Safe Theme:**
   - Follow OS `prefers-color-scheme` by default (`System`), with manual `System / Light / Dark` selection.
   - Avoid harsh pure `#000000` + `#FFFFFF` halation contrast in Dark mode; use soft charcoal/warm-grey in Dark and low-glare warm paper in Light.

4. **Emotional Safety, Anti-Betrayal & Touch Ergonomics:**
   - **Never resemble a word list or Anki (and never trigger the pink-elephant effect):** No browseable unlearned word lists, no red notification dots, no overdue review counters, no streaks, **never mention elapsed days away**, no backward-draining mastery meters, **never mention "word lists" / "flashcards" / "Anki" in user-facing UI**, and **never dump internal exam-triage math, total word-pool sizes ("1,300 words"), or explanatory feature fine print onto the user**—keep controls calm and self-evident.
   - **Sacred `Breathing Landing`:** Every 800–1,000-word scene ends on a 100% GRE-free calm rest screen with **Vertical Dead-Stop (`overscroll-behavior-y: none`)** and a **`80px + env(safe-area-inset-bottom)` touch-inert bottom zone** so bottom-up OS Home swipes never trigger the next scene. Advance only via stationary mid-screen tap (`<8px` pointer travel) or deliberate horizontal page-turn swipe (`|Δx| > 2.5 × |Δy|`).
   - **Anti-False-Pass:** Every `Ignition` must offer **`Just peel`** (pre-commit honest unmask), **`Lucky guess`** (post-hit undo) alongside **`Know it`**, response-latency discounting (`<450ms` or `>9000ms` → `Hard`), and capped silent `Echo` boosts (`stability <= 4.5d`).

---

## Content & Compiler Pipeline Rules

- **Source & Scope:** Full 117-chapter public-domain Standard Ebooks *The Count of Monte Cristo* trimmed into a ~240k–260k-word Showrunner Cut (~270 scenes, `800–1,000` words/scene, lazy-loaded per-Act JSON chunks `<1.1 MB` total Brotli).
- **Zero Chain-Lookup Defining Vocabulary Rule:** Never explain a GRE word using out-of-frequency C1/C2 words (`deceit`, `evince`, `servile`, etc.)—and never rely on hardcoded word blacklists or hand-rolled irregular verb tables. Gate all `primeGloss` (1–2 words, `<= 18` chars, 100% in corpus), cluster labels, and `Ignition` chips against our ~7,000-lemma **ECDICT + SUBTLEX-US** corpus (`scripts/compiler/data/defining-vocab.txt`, `defining-inflections.txt`, `defining-gre-excluded.txt`, rebuilt via `scripts/compiler/buildDefiningVocab.ts`) using ECDICT's official `exchange` table + `wink-lemmatizer` (Princeton WordNet Morphy) in `scripts/compiler/definingVocab.ts`, enforced in `src/__tests__/guardrails.test.ts`.
- **Bidirectional `baseText` Purity Rule:**
  1. Permanently de-escalate zero-ROI 19th-century nautical/period jargon, archaic Victorian glue (`methinks`, `'tis`, `from thence`), and untranslated French snippets.
  2. Never leave wild GRE words already in the 1846 text (`obsequious`, `recrimination`, `compacts`, etc.) unmanaged in `baseText`—harvest them as `CandidateSlot` entries and author smooth TOEFL-100 plain-English substitutes into `baseText` (`[[plain baseline -> GRE span]]`).
- **Split-Specialty Compilation Pipeline (`scripts/compiler/`):**
  1. **Literary Pass (Pure Text Mode — No JSON-Schema Prose Lobotomy):** Line-level modernization + inline `[[plain -> GRE]]` span tagging (test Act 1 first with `gemini-4-hydrogen` at `high`/`xhigh` thinking; swap/upgrade to `gpt-5.6-sol` seamlessly via CLI flag if desired).
  2. **Deterministic Offset Bridge (Local TypeScript):** Extract `baseText` and exact `startOffset..endOffset` spans with zero LLM offset counting.
  3. **Psychometric & Judge Pass (`gemini-4-hydrogen` strict JSON Schema / Flex Batch; `deepseek-flash` v4.1f for `--dry-run` only):** Generate 4-class orthogonal 3-chip distractors, stress guides, Cold Proof / Cash-Out items, and reject flawed collocations back to `baseText`.
  4. **Safety Valve:** Always support `--max-acts 1` (`<$0.25`) verification before full-book batch runs.

---

## Working Conventions

- **Traceable Git History:** Keep commits clean, atomic, and focused, with descriptive multi-line commit bodies recording *what* broke or was corrected, *why* the previous approach failed, and *which guardrail/test* prevents regression. Before changing existing architecture or UI patterns, check `git log` so past corrections are never silently reverted.
- **Node 24 Outbound Network / Proxy Rule:** Node 24's built-in `fetch` (undici) ignores `HTTP_PROXY`/`HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set. Always prefix compiler or script invocations that call external APIs (Gemini API, Standard Ebooks fetches, etc.) with `NODE_USE_ENV_PROXY=1` when a local proxy is configured.
- Run build/typecheck/tests and inspect actual output before claiming anything passes.
