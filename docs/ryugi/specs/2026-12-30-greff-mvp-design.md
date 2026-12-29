# GREFF — Zero-Wordlist GRE Verbal (TC/SE) Immersion Reader Design Spec

- **Date:** 2026-12-30
- **Size:** Project (Local-First Static Mobile PWA + Offline Multi-Tier Overlay Compiler)
- **Status:** Ready for Human Partner Approval (Builder Check Passed)

---

## 1. Intent and The Why

GREFF is built for a specific learner whom traditional GRE prep systematically breaks:

1. **Solid English & Logical Foundation:** They already have **TOEFL 100+ or IELTS 6.5+** reading fluency and strong logical reasoning ("讲道理" — once vocabulary fog is lifted, TC/SE deduction is intuitive and trainable).
2. **Maximally Fragile, Burned-Out ("Cooked") Mental State:** Their frustration tolerance and willpower for mechanical memorization are near zero. Opening a vocab list (*3000 Words*), an Anki review queue, or a raw ETS problem set full of 5 unknown options triggers instant shame, cognitive overload, and avoidance.
3. **Real Score Contract & Demand for Trust:** They do **not** need a 168–170 perfectionist Verbal score, nor will they tolerate a patronizing placebo game that "betrays" them when facing real GRE questions. Aiming for **320–330+ total** (with strong Quant, needing **Shorter GRE Verbal 150–163**), they need an honest, high-throughput system they can pick up on their phone at 1 AM while listening to music—one that feels like Effortless Web-Novel Binging yet mathematically delivers real GRE TC/SE mastery.

**Core Solution:** Turn a **complete Modernized, Showrunner-Cut *The Count of Monte Cristo*** (all 117 original chapters trimmed of sluggish subplots into **~240,000–260,000 words across ~270 brisk `800–1,000`-word cliffhanger scenes**, delivered via lazy-loaded per-Act JSON packs `<1.1 MB` total Brotli-compressed) into a dynamic, 100% all-English continuous mobile reading stream. Using a pre-compiled lexical overlay lattice controlled by a continuous Target Score Slider (`150`–`163`) and backstage FSRS, weave **~25–30 GRE word exposures per scene** (`~0.8%` truly new tokens keeping unknown coverage >99%, plus `~2.2%` familiar `Echo` reinforcements — **~7,800 exposures across the book, enough to conquer ~1,100 core GRE words / Verbal `160`**) across a **Three-Tier Exposure Pyramid** (`Prime` → `Ignition` → `Echo`) so the reader only pauses **3–4 times per scene for 1 second**, rests at a **100% GRE-free `Breathing Landing`** with orthogonal Home-Swipe-safe navigation at the end of every scene, and proves real exam transfer through backstage-managed Cold ETS-Grade sentences, Time-Capsule GRE X-Ray passages, and familiar-only TC/SE Cash-Out cards.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Air-Light Narrative Momentum + Full-Book Exam Sufficiency:** Keep novel unknown-word density strictly under `1%–1.5%` (well inside Paul Nation's 98% pleasure-reading comfort zone) while layering familiar `Echo` recurrences to reach **~25–30 total GRE exposures per ~900-word scene (~30 exposures per 1,000 words)** with only 3–4 one-second `Ignition` pauses—delivering **~7,500–8,000 total exposures** across the complete ~250k-word novel (~900 net new GRE words mastered + ~200 TOEFL overlaps = full Verbal `160` coverage from a single book).
2. **Polymorphic GRE Semantic Precision (All-English, Zero Spelling/Chinese):** Train the exact discrimination levers ETS tests across four distinct word classes—attitude/posture, scalar intensity, directional logic operators, and familiar polysemy traps—using plain-English subtext slices, raw baseline peel-backs ("Mask Off"), conversational contrast blurbs, and plain-letter syllable stress guides.
3. **Optional Foreground, Automatic Backstage Fallback:** Allow an exhausted user to simply read (ignoring menus, progress tabs, and optional pills) while backstage FSRS + capped silent `Echo` tracking + auto fast-tracking quietly manage retention and re-scaffolding.
4. **Dignified Exit & Zero Touch Landmines:** End every 800–1,000-word scene with a GRE-free `Breathing Landing` whose vertical dead-stop and bottom safe zone never collide with iOS/Android bottom-up Home gestures.
5. **Zero-Betrayal Long-Term Trust & \$0 Static Hosting:** Prove authentic exam transfer via Graduated Register Cooling (`Cold-Proofed` ETS-style sentences), Familiar-Only TC/SE Cash-Out cards, and Time-Capsule GRE X-Ray passages, packaged as a pure client-side offline PWA (`Vite + React + TypeScript`, **no Next.js**) deployable free to Cloudflare Pages (`pages.dev`) or GitHub Pages.

### Non-Goals (MVP)
- **Reading Comprehension (RC) strategy/question drills:** MVP targets the **GRE Verbal vocabulary barrier + TC/SE transfer** exclusively.
- **165–170 Perfectionist Tail Words:** Low-ROI obscure words beyond the top ~1,300 high-yield TC/SE pool are excluded.
- **User-Imported `.epub` / Custom Novel Pipeline:** Saved as a post-MVP direction; MVP ships with a deeply crafted, pre-compiled Modernized Showrunner-Cut *The Count of Monte Cristo*.
- **Server Accounts or Social Features:** 100% local-first on-device storage with 1-tap portable recovery code / JSON backup.

### Anti-Goals (Hard Taboos)
- **NEVER use Emojis as UI icons or decorative chrome (`User Decided`):** Zero emojis anywhere in buttons, badges, headers, reveals, or copy—use a unified open-source stroke SVG icon set (`lucide-react`) with consistent optical weight so the product feels crafted and trustworthy rather than hastily thrown together.
- **ZERO Audio / Sound Effects / TTS Anywhere (`User Decided`):** Never play sound, include audio buttons, or touch mobile `AudioContext` / Web Speech APIs—the app must never duck, pause, or interfere with the user's background music.
- **NEVER resemble a wordlist or Anki:** No browseable list of unlearned words, no flashcard deck, no due-count badges, no red notification dots on any UI icon.
- **NEVER shame or confiscate progress:** No red `❌ Wrong`, no accuracy grades, no streaks, **strictly zero mention of how many days the user was away**, and no backward-draining mastery meters.
- **NEVER trigger Praise Backlash or False Graduation:** Never declare a word "Mastered" from a single warm-context guess or uncapped silent `Echo` skips alone; require explicit contrastive verification before stamping `Cold-Proofed`.

---

## 3. Constraints

- **Target Device:** Mobile-first (`360px–430px` portrait primary; centered mobile reader column on wider screens), installable as a standalone iOS/Android Home-Screen PWA and offline-functional after first load.
- **Tech Stack:** **Vite + React + TypeScript + `vite-plugin-pwa` + `ts-fsrs` + `Dexie.js` (IndexedDB)**. Explicitly **no Next.js**, no backend server, no mandatory user API key, relative asset base (`base: './'`) compatible with GitHub Pages subpaths, Cloudflare `pages.dev`, and future Capacitor `.apk` wrapping.
- **100% All-English & 100% Silent:** Every screen, story sentence, hint, syllable respelling (`ob·SEE·kwee·us`), and diagnostic note is in clean English with zero audio hooks.

---

## 4. Settled Product Mechanics & Subsystem Integration

### 4.1 10-Second Initialization & Continuous Target Score Slider (`User Decided`)
- First launch renders **one calm dark screen** (no signup, no placement test):
  - **Continuous Verbal Target Slider: `150` ↔ `163`** (step `1`, default `156`).
  - Live honest Shorter-GRE (27-question) triage readout:
    - Approximate questions needed out of 27 (`V150` ≈ `14/27` … `V156` ≈ `17/27` … `V160` ≈ `19–20/27` … `V163` ≈ `21–22/27`) and how many monster questions can be legally skipped.
    - Active Pareto high-yield word pool cutoff:
      $$K(\text{score}) = \text{round}\!\left(400 + \frac{\text{score} - 150}{13} \times 900\right)$$
      (`150 → 400 words` up to `163 → 1,300 words`), explicitly noting the ~2,000+ low-ROI V170 words trimmed away.
  - One primary button: **`Enter Marseille, 1815 →`**.
- **Dynamic Novel Overlay Filtering:** Changing the slider anytime in `Ledger` takes effect seamlessly on the very next scene—candidate slots with `roiRank > K` simply render their smooth TOEFL-100 baseline phrase, never breaking story continuity or deleting earned history.

### 4.2 Narrative Carrier: Modernized Showrunner-Cut *The Count of Monte Cristo* (`User Decided`)
- Organized into consecutive **Acts** (3–4 scenes per Act) and **Scenes** (**`800–1,000` words per scene**, ~3–3.5 minutes on mobile, preventing mid-chapter fatigue), sourced from the clean public-domain Standard Ebooks 1846 Chapman & Hall edition (117 chapters).
- **Showrunner Cut & Bidirectional Baseline Normalization Rules (`User Decided`):**
  1. **Trim Pacing Sags, Keep Dialogue Bite:** Retain Dumas' high-voltage betrayal, imprisonment, mentorship, escape, and Parisian revenge arc (preserving ~80% of already-snappy dialogue nearly intact) while trimming sluggish mid-book tangents down to ~240,000–260,000 words.
  2. **Permanently De-Escalate Zero-ROI Archaic & Domain Noise:** Smooth non-GRE 19th-century nautical/technical jargon (e.g., `anchor a-cockbill`, `clewlines and buntlines`, `supercargo`), Victorian glue (`methinks`, `'tis`, `from thence`, `Suffer me, madame`), and untranslated French verse/phrases into natural modern English so zero-exam-value noise never triggers reading friction.
  3. **Reverse-Baseline & Harvest Native GRE Words (100% TOEFL-100 `baseText` Ceiling):** Never leave wild GRE-level words already present in the 1846 text (e.g., `obsequious`, `recrimination`, `fealty`, `entreaty`, `partisans`, `frivolous`, `coveted`, `compacts`, political-sense `molest`) unmanaged inside `baseText`, where they would breach the 98% comfort threshold or ambush lower-slider users without tap support. Instead, harvest Dumas' authentic GRE word as `escalatedPhrase` and author a clean TOEFL-100 plain-English equivalent (`bitter finger-pointing`, `breaking those agreements`) into `baseText` alongside newly woven GRE slots (`[[plain baseline -> GRE span]]`).
- **Character Semantic Anchoring & Tap-to-Recall Identity Pills:** Major recurring figures (*Edmond Dantès, Danglars, Fernand Mondego, Gérard de Villefort, Mercédès, Mr. Morrel, Caderousse, Abbé Faria*) naturally anchor recurring GRE semantic clusters and support a gentle tap-to-peek 1-line character reminder so returning readers never feel lost.
- **Post-Break Plot Continuity (Zero Guilt):**
  - Exact **paragraph-level scroll bookmark** (`sceneId + paragraphIdx`) saved locally on scroll settle.
  - If `now - lastActiveAt > 48 hours`, display a quiet, dismissible 2-line **"Previously..."** story recap banner at the top of the current scene—**strictly forbidden from mentioning elapsed time or days missed**.

### 4.3 Three-Tier Exposure Pyramid (>98% Novel-Word Comfort, ~30 Exposures / 1k Words) (`Jointly Settled`)
Within each `800–1,000`-word scene, the client-side **Stream Director** separates **truly unfamiliar token density (`<= 0.8%–1.0%`, preserving >98.5% unassisted comprehension comfort)** from **partially-known `Echo` reinforcement density (`~2.0%–2.2%`)**, yielding **~25–30 active GRE tokens per scene** across three distinct tiers:

1. **`Prime` (Pre-Priming Inline Whisper — ~5–6 per scene, 0s interruption):**
   - First-time exposure to a word queued for an upcoming scene's `Ignition`.
   - Renders inline without pausing scroll: bolded/tinted word followed immediately by muted plain-letter stress respelling + 2–3 word plain-English gloss, e.g.:
     `an ingenuous (in·JEN·yoo·us · unguardedly innocent) wave`.
   - Eliminates orthographic and subvocalization shock ahead of time.

2. **`Ignition` (1-Second Subtext Scratch-Off — 3–4 per scene, spaced ~220–280 words apart):**
   - The narrative text pauses cleanly directly below the sentence containing the target word (`1% Mode`—rendered with a crisp SVG battery-low icon, zero emojis—collapses all `Ignition` points into zero-stop `Prime` whispers).
   - Optional pre-commit thumb hold / SVG help-whisper button on the target word shows a zero-penalty 1-line contextual/root nudge (`assisted = true`).
   - Displays a class-tailored micro-prompt and **3 compact plain-English chips (`3–7 words` each)** governed by the word's **Polymorphic Psychometric Class**:
     - **`attitude_posture` (~40%):** 1 exact referent + posture match; 1 referent/domain-shift distractor; 1 same-referent neighboring-posture distractor bound to `contrastWord` (e.g., `perfunctory` autopilot vs `grudging` resentful reluctance).
     - **`scalar_degree` (~20%):** 3 ordered intensity steps along the same scale (e.g., `skeptical` mild vs `tepid` lukewarm vs `vitriolic` venomous).
     - **`logical_operator` (~25%):** 3 directional causal arrows with zero forced emotion (e.g., `belie`: *created a false surface masking it* vs *backed it up* vs *exposed it*).
     - **`polysemy_trap` (~15%):** 1 GRE secondary contextual meaning; 1 everyday TOEFL primary-meaning trap (`qualify` = meet job bar); 1 scalar overshoot (`flatly retracted`).
   - **Zero-Forced-Guessing Escape Hatch (`Just peel →` — Pre-Commit Honest Unmask):** Directly beneath the 3 chips (or by tapping the highlighted word's unmask action directly), the user can tap **`Just peel →`** whenever they genuinely do not know the word and refuse to blind-guess. This immediately unlocks the scene downward and opens the full `"Mask Off"` reveal with zero penalty UI, while logging an honest `Again` (re-queued ~1–2 scenes later) so 33% lucky blind-guessing never corrupts trust.
   - **Tapping ANY chip immediately unlocks and flows the rest of the scene downward** while expanding a compact inline **Scratch-Off Card** (which the user can skim or scroll right past):
     - **Hit ("Clean Read"):** Subtle warm accent + `Raw line: "<rawPhrase>"` + `ob·SEE·kwee·us` stress guide + 1-sentence conversational blurb + symmetric optional override pills with crisp Lucide SVG icons: **`Lucky guess`** (`RotateCcw` SVG icon — one-tap undo that converts an accidental/fluke hit into `Again` for near-term re-ignition) and **`Know it`** (`Check` SVG icon — fast-retire to `Cold-Proofed`, `stability = 30d`).
     - **Miss ("Mask Off") or `Just peel →`:** Zero red cross; `"Mask Off"` twist label + `Raw line: "<rawPhrase>"` + stress guide + surgical 1-line contrast naming the exact neighbor GRE word or TOEFL double-agent trap.
   - **Stage-2 In-Story Upgrade (`warm_2`):** When a previously ignited word is scheduled for a second `Ignition` (especially look-alike/false-friend words), the sentence highlights the **raw plain-English phrase** and offers **3 GRE word pills** (including orthographic/semantic twins like `ingenuous` vs `ingenious` or `disinterested` vs `uninterested`) to sharpen the line—tapping a mismatch shows a dry 1-line comedic tonal mismatch note before snapping the right word into place.

3. **`Echo` (Input-Enhanced Silent Flood — ~16–20 per scene, 0s interruption):**
   - Previously ignited active words recur naturally across subsequent scenes with a subtle dotted/breathing underline.
   - **Backstage Fallback Rule ("Don't tap = smooth pass, Tap = gentle catch"):**
     - Tapping an `Echo` opens a non-modal inline whisper (`stress guide + raw phrase + Know it` with SVG check icon) with zero scolding, while backstage FSRS logs `echoPeeked = true` and prioritizes the word for a future refresher.
     - Gliding past an `Echo` untouched logs an implicit recognition hit when crossing the scene's `Breathing Landing`—**strictly capped (`stability <= 4.5 days` max from silent passes alone)** so false-friend misreads (`ingenuous` mistaken for `ingenious`) can never silently graduate without passing a contrastive `warm_2` / `Cold Proof` check.

### 4.4 Sacred `Breathing Landing` & Orthogonal Home-Swipe Isolation (`User Decided`)
At the bottom of every `800–1,000`-word scene:
1. **100% GRE-Free Calm Oasis:** Full viewport height of restful spacing with **zero GRE words, zero scores, zero review counts**—only a quiet human wellness cue (e.g., *"Unclench your jaw and drop your shoulders. Sip some water. Stopping here counts as a full scene."*).
2. **Three-Layer Touch Landmine Prevention:**
   - **Vertical Dead-Stop:** Scroll reaches hard physical end (`overscroll-behavior-y: none`); **vertical upward swipes NEVER advance to the next scene**.
   - **Bottom `80px + env(safe-area-inset-bottom)` Inert Cushion:** Completely non-interactive empty margin along the bottom edge so sloppy late-night upward Home-Bar swipes cleanly hand off to iOS/Android system navigation.
   - **Orthogonal Next-Scene Trigger:** Advancing to Scene $N+1$ occurs **only** via:
     1. A **stationary single tap** (`pointer travel < 8px`) on the centered mid-screen threshold pill (**`Scene 2 · The Harbor Tavern →`** positioned in the upper-middle zone, `>260px` clear of the bottom bezel), **OR**
     2. A deliberate **horizontal book-page swipe** (`Δx < -56px` and `|Δx| > 2.5 × |Δy|`).

### 4.5 Post-Act `Cash-Out` & Zero-Badge `Ledger` Drawer (`Jointly Settled`)
1. **Post-Act Optional `Cash-Out` Branch (Every 3–4 Scenes, *After* Crossing Threshold):**
   - Never shown on the `Breathing Landing` itself. Only *after* the user deliberately taps/swipes horizontally into a new Act (proving they are staying, not exiting to sleep!) and once `encounteredWords >= 12`, a calm interstitial card offers:
     - Primary frictionless bypass: **`Continue straight to Act II →`**
     - 30-second verification: **`Cash out 2 GRE blanks from Act I`** — real ETS-structured **Sentence Equivalence (pick 2 of 6)** or **1-Blank TC (pick 1 of 5)** using **100% words already encountered in *Monte Cristo*** (+ TOEFL-100 baseline). Any miss shows a **Scene Flashback** quoting the exact *Monte Cristo* sentence where they met the word.
2. **Top-Bar Quiet `Ledger` Drawer (`156 · Ledger` — Never Shows Red Dots or Counts):**
   - **Target Score Slider (`150 ↔ 163`)** with live Shorter-GRE allowance & pool math.
   - **Ratcheted 32-Cluster Semantic Territory Map:** Shows progress across the 32 core GRE synonym/logic clusters within the user's slider cutoff (`Warm Encountered` vs `Cold-Proofed`). **Never decays backward visually** after breaks.
   - **Cold ETS-Grade Proof Cards & On-Demand Cash-Out:** Words with FSRS `stability >= 5 days` and `>= 2` unassisted hits unlock a 2-sentence dry, academic/historical **Cold Proof** sentence stripped of novel emotion; clearing it stamps the permanent **`Cold-Proofed`** receipt.
   - **Time-Capsule GRE X-Ray:** Benchmark real-GRE-register dense paragraphs where unlocked words glow clear and tappable (linking back to the *Monte Cristo* scene where each was first met), visibly turning dense academic prose transparent over weeks.
   - **iOS 7-Day Safari Storage Defense & Backup:** Calm 1-line tip explaining how *Add to Home Screen* locks local storage permanently on iOS, alongside a **1-Tap Copy/Paste Compact Recovery Code** (LZ-compressed state string) + `.json` file export/import.

---

## 5. System Architecture & Data Model

```
[Offline Build Pipeline: scripts/compiler/]                 [Pure Client PWA: src/ -> dist/]
  Full 117-Ch Public-Domain Monte Cristo (460k w)             Vite + React + TypeScript + vite-plugin-pwa
  + Tiered 1,300 GRE Lexicon (32 Clusters, 4 Classes)             │
         │                                                        ├─ Lazy-Loaded Act JSON Packs (public/packs/acts/act-XX.json)
         ▼                                                        ├─ Persistence: Dexie.js (IndexedDB) + Recovery Code
  Showrunner Scene Modernization (~250k w / ~270 scenes)          │    ├─ prefs (targetScore, battery1Pct, bookmark, lastActiveAt)
  + Dense Candidate Lattice Compiler & Verifier                   │    ├─ wordStates (FSRS Card, tier, echoCount, coldProofed, firstSceneId)
  (Syllable Stress + Raw Phrase + Polymorphic Chips)              │    └─ sceneHistory (completed scenes, flashback index)
         │                                                        └─ Client Stream Director (<5ms at Scene Transition)
         ▼                                                             ├─ Filters scene lattice by roiRank <= K(targetScore)
  Full-Book Static Act Packs in public/packs/ (<1.1MB Brotli)          └─ Assigns 3-4 Ignitions + 5-6 Primes + 16-20 Echoes
```

### 5.1 Dense Overlay Lattice Invariant (How One Fixed Novel Adapts Dynamically)
Each `ScenePack` contains an array of `paragraphs[]`, where each paragraph has a 100% natural TOEFL-100 `baseText` and zero or more **non-overlapping character-span `CandidateSlot` entries** (`startOffset..endOffset`):
- **Mutual Independence Invariant:** Every `CandidateSlot` is authored and verified so that whether it renders `baseText[start..end]` (dormant), `primeRender` (`escalatedPhrase (stress · 2-word gloss)`), `echoRender` (`<ins>escalatedPhrase</ins>`), or `ignitionRender` (`escalatedPhrase` + inline pause below paragraph), surrounding syntax remains 100% grammatical and idiomatic independent of neighboring slots.
- **Density Guard:** Each 850–1,000-word scene carries **35–48 pre-verified `CandidateSlot` anchors** spanning broad `roiRank` tiers and recurring character traits. At scene load, the client **Stream Director** activates at most:
  - `3–4` **`Ignition`** slots (minimum `180` words apart; `0` if `1% Mode` is on),
  - `5–6` **`Prime`** slots (for words slated for `Ignition` in Scenes $N+1$ or $N+2$),
  - `16–20` **`Echo`** slots (for previously ignited active cohort words),
  keeping brand-new word exposure strictly under `1%` while driving `~25–30` total exposures per scene, and leaving all remaining candidate slots seamlessly in `baseText`!

### 5.2 Full-Book Content Compilation & Chunked Delivery (`User Decided`)
- **Complete Book Target (`All 117 Original Chapters → ~240,000–260,000-Word Showrunner Cut`):**
  - Covers the entire arc from Marseille arrival, betrayal, Château d'If & Abbé Faria, the Treasure of Monte Cristo, Rome setup, and the complete Parisian Revenge Finale (~270–285 consecutive `800–1,000`-word scenes).
  - Delivers **~7,500–8,000 layered GRE exposures** across all 32 semantic clusters and all 4 psychometric word classes, paired with the full **1,300-word Pareto-ranked lexicon**, **Cold ETS-Grade Proof sentences** (`600+`), **Familiar-Only SE & 1-Blank TC Cash-Out items** (`200+`), and **Time-Capsule GRE X-Ray benchmark passages** (`20+`).
- **Chunked Per-Act Static Delivery (Brotli):** Story packs are partitioned into lazy-loaded Act JSON files (`public/packs/acts/act-01.json` … `act-68.json`, ~4 scenes / ~3,600 words / `~18–32 KB` Brotli-compressed per Act, `<1.1 MB` total Brotli across the entire book; build emits pre-compressed `.br` assets alongside raw `.json` for Cloudflare `pages.dev` / GitHub Pages native Brotli serving) with background prefetching of `currentAct + 1` so initial mobile load takes `<100 ms` while offline PWA precaching stores the whole novel seamlessly.
- **Resumable Parallel Batch Compiler (`scripts/compiler/`, `User Decided` Model Routing):** Pulls the public-domain Standard Ebooks *The Count of Monte Cristo* XHTML source, applies a deterministic 117-chapter Showrunner Cut & scene-splitting manifest, and runs a 3-stage split-specialty pipeline into `public/packs/` (estimated one-time full-book API cost ~\$16–\$22; enforces an **Act 1 Safety Valve `--max-acts 1` [`<$0.25`, 4 scenes]** for human prose/chip sign-off before running the full book):
  1. **Literary Modernization & Bidirectional Tagging Pass (`gpt-5.6-sol` in pure text mode, avoiding JSON-schema prose degradation):** Outputs full cleaned modern prose per scene—de-escalating nautical/Victorian/French noise, reverse-baselining native Dumas GRE words, and weaving additional high-ROI GRE spans using lightweight inline `[[plain baseline -> GRE span]]` markers while preserving character subtext.
  2. **Deterministic Offset Bridge (Local TypeScript):** Extracts pure TOEFL-100 `baseText` and exact `startOffset..endOffset` `CandidateSlot` coordinates deterministically with zero LLM offset counting.
  3. **Psychometric Payload & Judge Pass (`gemini-4-hydrogen` at `high` thinking via Flex/Batch or standard JSON Schema API; `deepseek-flash` v4.1f reserved strictly for `--dry-run` pipeline debugging; `gemini-3.6-flash` excluded):** Generates 4-class orthogonal 3-chip distractors, plain-letter syllable stress guides, Cold Proof / Cash-Out items, and rejects any slot with unnatural collocation or reversed argument polarity back to `baseText`.

---

## 6. What Is Left to the Builder (Builder Calls)

1. **Visual, Theme & Iconography Craft (`User Refined`):**
   - **Follow System Theme by Default (`prefers-color-scheme`):** Automatically match OS Light/Dark preference out of the box (with manual `System / Light / Dark` selector in settings), using astigmatism-safe anti-halation contrast in both modes (warm low-glare paper light palette; soft charcoal-slate dark palette avoiding pure `#000000`/`#FFFFFF` halation blur).
   - **Zero Emojis — Pure Open-Source SVG Iconography:** Use `lucide-react` (`1.5px–1.75px` consistent stroke SVG icons) across all controls; zero Unicode emojis or dingbats anywhere in the UI.
   - **Typography:** High-legibility editorial serif narrative body (`18px–19px`, `1.72` line height, generous mobile margins) paired with clean geometric sans UI labels.
2. **FSRS, Anti-False-Pass & Promotion Thresholds:** `ts-fsrs` v5 (`request_retention = 0.88`); `Ignition Hit (unassisted, normal read latency 450ms..9000ms)` → `Good`; `Ignition Hit (whisper used OR response latency <450ms thumb-mash OR >9000ms wild hesitation)` → discounted to `Hard` (shorter verification interval); `Lucky guess` / `Just peel` / `Ignition Miss ("Mask Off")` → `Again` (re-queued for a future scene's `Ignition` with at least 1 scene cooldown); `Echo` untouched at scene completion → micro-fluency bump capped at `stability <= 4.5d`; `Echo` tapped → sets `needsRefresher = true`; no single hit can graduate a word—multi-gate progression (`warm_1` × `warm_2` × `Cold Proof` / `SE 2-of-6`, `<0.7%` compound lucky-guess rate) is required before `Cold-Proofed` eligibility.
3. **Resilient Dual Local Persistence:** Primary state in `Dexie.js` (IndexedDB) + `navigator.storage.persist()`, mirrored synchronously as an ultra-compact (<4 KB) LZ-compressed snapshot in `localStorage` and exportable as a 1-tap copyable Recovery Code string or `.json` file.
4. **Static PWA Deployment & Brotli Compression:** `vite-plugin-pwa` offline precaching of all app assets and `public/packs/*.json`, build-time Brotli (`.br`, quality 11) asset generation (automatically negotiated over HTTPS by Cloudflare `pages.dev` and GitHub Pages), relative base path (`base: './'`), zero network calls required at runtime.

---

## 7. Conversation Artifacts Record

- None (per explicit human partner preference, all product discovery, cognitive-science synthesis, specimen prototyping, and UX landmine checks were completed in plain-text chat).
