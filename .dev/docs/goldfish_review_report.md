# Goldfish Annotated Review Report

Status: resolved

**Target:** `docs/designs/surf-archive.md` (full file). Sources: `zoom_out_report.md`, `comprehension_report.md`, `critic_report.md` and `intermediate_zoom_out_report.md`. Findings that several reviewers raised are merged under the Stage 8 IDs.

**Resolution mode.** The owner asked for the work to run in auto mode. That is taken as the "Auto accept" response: every PROPOSE FIX is applied in one batch, and CONTEST, ESCALATE and DECLINE items are not applied. ESCALATE items are reported to the owner at the end.

## Prioritized Findings & AI Suggestions

### [1] [`egm-zoom-out` Stage 8 Z1] - Severity: Major
*   **Scope:** Running on the Mac; CUJ 4; Alternative C.
*   **Discrepancy:** `StartInterval` skips firings that fall during sleep.
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Justification:*** Verified in `man launchd.plist`. The design's premise was wrong.
*   ***Proposed Edit:*** Use `StartCalendarInterval` with Minute 0/10/20/30/40/50, and correct CUJ 4 and Alternative C.

### [2] [`egm-inventive-catalyst` M1, Stage 8 Z2] - Severity: Major
*   **Discrepancy:** A tick that runs on wake before the network is back makes the slot `failed` for good.
*   ***AI Suggestion:*** PROPOSE FIX (the narrow version).
*   ***Proposed Edit:*** A later tick retries a `failed`, non-manual capture whose slot is still within grace, after a conditional `UPDATE … WHERE status='failed'`. `partial` captures are final.

### [3] [Stage 6 M2, `egm-design` M3/M4, zoom-out Nit 5 → Z3] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** Evaluate slots in the window (`last_tick_at`, `now`], across dates and capped at 14 days. With no `last_tick_at` (first run) the window starts at `now − grace`.

### [4] [zoom-out Nit 6, `egm-design` M5 → Z4] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** The banner shows only when the last tick is more than 30 min old, a capture in the last 24 h is `failed` or `missed`, or a cam has 3 or more non-ok results in a row.

### [5] [zoom-out M1, `egm-design` M8, Stage 6 Nit 17 → Z5] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Justification:*** Node 22 leaves maintenance in April 2027. Homebrew `node` is at 26 and moves with each new major release, while `node@24` is a fixed keg.
*   ***Proposed Edit:*** Node 24 LTS everywhere (`.nvmrc`, `engines`); `node@24` on the Mac mini, called via the keg path.

### [6] [zoom-out M3 → Z6] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** Remove `sips`, `images.ts`, the `thumbs/` tree and the width/height/thumb_path columns. The day page serves the originals with `loading="lazy"`; the size is implied by the variant.

### [7] [zoom-out M2] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Justification:*** With `StartCalendarInterval`, launchd skips a firing while the job is still running. The unique key and the conditional retry UPDATE cover a manual capture racing a tick.
*   ***Proposed Edit:*** Drop `lock.ts`.

### [8] [`egm-design` M1, structural Major, style M8, `egm-design` M7, Stage 6 M7 → Z7] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX for the Risks section and the deployment paragraph; ESCALATE for the YouTube terms question.
*   ***Justification:*** The owner chose the thumbnail method after being told the trade-off. That decision was made in conversation, which the reviewers could not read, so it is recorded in CLAUDE.md. Tailscale is already installed and logged in on both Macs (seen with `tailscale status`), so no new install is needed.
*   ***Proposed Edit:*** Add a Risks & Mitigations H2, a Deployment subsection, and the decisions in CLAUDE.md.

### [9] [`egm-structural` Blocker, `egm-design` M2] - Severity: Blocker
*   ***AI Suggestion:*** PROPOSE FIX (record the decision; keep the technical rationale) and CONTEST the request to re-argue Go.
*   ***Justification:*** The owner's choice is now written in CLAUDE.md "Chosen design", which the document links. Alternative A leads with the technical trade-off.

### [10] [`egm-design` M6] - Severity: Major
*   ***AI Suggestion:*** CONTEST the switch to a LaunchDaemon; PROPOSE FIX for the risk note.
*   ***Justification:*** With FileVault, the user data volume stays locked until someone logs in, so a LaunchDaemon gains nothing and needs root to install. The design records the FileVault/auto-login dependency as a risk and an owner decision.

### [11] [`egm-inventive-catalyst` M2] - Severity: Major
*   ***AI Suggestion:*** DECLINE for v1.
*   ***Justification:*** `observed_at` is stored and shown, so the time offset is visible. The backfill stays under Future Improvements (Stage 8 concurs).

### [12] [`egm-inventive-catalyst` Nit 3] - Severity: Nit
*   ***AI Suggestion:*** DECLINE.
*   ***Justification:*** Scraping youtube.com raises a terms problem, and the Non-Goals already choose a manual fix.

### [13] [Stage 6 M3 → Z8] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** Cam IDs must be unique across all spots (zod check).

### [14] [Stage 6 M1, zoom-out Nit 4 → Z9] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** Remove `anchor` (slots on whole hours from 00:00). `interval_minutes` is a multiple of 60 between 60 and 720. `daylight_margin_minutes` is bounded 0..120. Manual captures use the nearest forecast hour.

### [15] [Stage 6 M6, structural/style/design → Z10] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX.
*   ***Proposed Edit:*** The web server re-reads `config.toml` when its mtime changes. On an invalid file it keeps the last valid config and shows the error on `/status`. An invalid config at startup prints the error and exits 1, and launchd retries every 30 s.

### [16] [`egm-design` M9, zoom-out Nit 8 → Z11] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: add `captures.spot_name`; the selector lists the spots present in the DB plus those in the config.

### [17] [Stage 6 M8, style M1/M2, structural, design → Z12 numbers] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: recompute the figures once in Storage. The other sections refer to it.

### [18] [Stage 6 M4, design Nit, style N11] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: store the requested model (`best_match`) and the grid. The footer credits Open-Meteo and the providers of the models it combines.

### [19] [Stage 6 M5] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: removing `sips` and the JPEG fixture resolves the phase-order problem. Each phase lists its own check.

### [20] [Stage 6 M9] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: define EGM in one clause where CLAUDE.md is modified.

### [21] [structural Majors: H3 nesting, table-in-list code block, unlinked terms] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX: change to H2 headings, take tables out of list items, and link the terms and API pages.

### [22] [style M4, M5, M6, M7, M9] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX:
    *   narrow The Problem;
    *   replace "at most ~5 min" with the observed header and say the regeneration rate is unverified;
    *   rewrite the retries wording to match [2];
    *   give the worst-case request count and duration;
    *   state that the Node features are experimental and why the warning flag exists.

### [23] [zoom-out M4, Z14] - Severity: Major
*   ***AI Suggestion:*** PROPOSE FIX (partial): drop version pins, the tsconfig flag list and helper inventories. Keep module responsibilities, boundary contracts, schema, data-source quirks and tests.

### [24] [zoom-out Nit 2 → Z13] - Severity: Nit
*   ***AI Suggestion:*** PROPOSE FIX: drop `/healthz`.

### [25] [Stage 6 Nits 10-16, 18; design Nits; style Nits] - Severity: Nit
*   ***AI Suggestion:*** PROPOSE FIX where cheap:
    *   define the `failed` test precisely;
    *   state that a manual capture can occupy an hh:00 slot;
    *   migration in a `BEGIN IMMEDIATE`;
    *   define OW/LT/NAP/best_match;
    *   "following the format of";
    *   CUJ image size with the hq fallback;
    *   `/day/bad` → 400 in the spec;
    *   the `.local` host as the Mac mini's Bonjour name;
    *   `Fp ≤ 0` treated as no value;
    *   the forecast point is not at the buoy;
    *   parameterised queries.
*   DECLINE: the remaining wording polish.

## Counts
Applied fixes: 23 groups. Contested: 2 (re-argue Go, LaunchDaemon). Escalated: 1 (YouTube thumbnail terms, decided by the owner, recorded in CLAUDE.md). Declined: 3 (measurement backfill, channel resolver, style polish).

---

# Stage 9 resolution (2026-12-11)

Source: `implementation_readiness_report.md`. Mode: auto-accept (the owner asked for auto mode). Resolution was applied to `docs/designs/surf-archive.md`: the implementation plan was rewritten, and the *Source: YouTube preview image* (file path) and *Running on the Mac* (install, logs) sections were aligned.

### [S9-1] planTick / retry contract - Blocker - PROPOSE FIX (applied)
*   `capture(slotIso) → {status, manual} | null`.
*   An explicit retry scan over [now − grace, now], independent of the tick window. A test covers a retry on a later tick, outside the window.
*   The tick resolves ids with `db.captureInfo → {id, status, manual}` and calls `runCapture({…, retryId})`.
*   `claimRetry(id, nowIso)` refreshes `captured_at`.
*   `'skipped'` means the claim returned null or false.

### [S9-2] Versions and tsconfig - Blocker - PROPOSE FIX (applied)
*   The plan lists major ranges and every behaviour-relevant compiler option, including `verbatimModuleSyntax`.
*   **Reversal note:** Stage 8 item [23] had removed version pins and flags as over-specification. Stage 9's Zero-Decision Rule shows that the majors matter (suncalc 2 ESM and nullable types, zod 4 error API). Major ranges are the compromise; exact versions stay in `package-lock.json`.
*   **CONTEST:** IR asked for `@types/suncalc`. suncalc 2 ships its own types, which the codebase-details goldfish verified, so it is not added.

### [S9-3] cli.ts phase order - Major - PROPOSE FIX (applied)
`cli.ts` is now created in Phase 2, with Modify items in Phases 3–7.

### [S9-4] Paths and working directory - Major - PROPOSE FIX (applied)
Everything resolves from `projectRoot()` (via `import.meta.url`). The plists also set `WorkingDirectory`.

### [S9-5] Logging - Major - PROPOSE FIX (applied)
*   stdout/stderr only, redirected by launchd.
*   Copy-and-truncate rotation of both logs at the start of each tick.

### [S9-6] Capture/db contract - Major - PROPOSE FIX (applied)
*   `CaptureResults` defined.
*   `addEvent(level, spotId, source, message)` with fixed `source` names.
*   `failInterrupted` compares `captured_at`.

### [S9-7] Config reload - Major - PROPOSE FIX (applied)
*   `createConfigState(path)` stats the file on each `get()` and is testable directly.
*   Changes to `data_dir`, `[web]` and `timezone` need a restart.

### [S9-8] Removed cams in banner - Major - PROPOSE FIX (applied)
*   `bannerState(db, config, now)` counts only configured cams.
*   The counting rule is stated, and a test covers it.

### [S9-9] Fixtures and RWS shape - Major - PROPOSE FIX (applied)
*   The recordings are unmodified (2026-12-10 23:30 UTC), and edge cases are synthetic responses built inside the tests.
*   The response shape is written down.
*   Added an unexpected-unit check, and a `Hoedanigheid = NAP` filter for WATHTE.
*   Both are implemented and tested (32 tests passing).

### [S9-10] Static files and traversal test - Major - PROPOSE FIX (applied, with an alternative)
*   A small `/images/*` handler with an explicit containment check and the immutable header replaces `serveStatic`, so the protection is ours and testable.
*   The tests use encoded traversal forms that survive URL parsing.

### [S9-11] install.sh robustness - Major - PROPOSE FIX (applied)
*   `bootout … || true`.
*   Node lookup order: `$NODE`, then the `node@24` keg, then PATH.
*   Uses the `npm` next to that node.
*   `npm ci --omit=dev`.
*   Validates the config before loading the jobs.

### [S9-12] Missing files and done items - Major - PROPOSE FIX (applied)
*   `package-lock.json` is listed and committed.
*   `git init` was done.
*   No placeholder test: Phase 1's check is typecheck only, and Phase 2 brings real tests.
*   The CLAUDE.md and SITEMAP items were removed as already done.

### [S9-13] Subjective checks (style M2–M4) - Major - PROPOSE FIX (applied)
Every phase check is now measurable: file counts and byte sizes, row counts, the exact slot lists, and "last row null" in place of "~67 h".

### [S9-14] Nits - PROPOSE FIX where cheap (applied)
*   Image naming uses `captured_at`.
*   Config defaults and ranges are listed.
*   `time.ts` signatures are given.
*   `isIsoDate` rejects impossible dates, plus a `/day/2026-02-30` test.
*   The test glob is `test/**/*.test.ts`.
*   The Phase 6 check accepts `partial`.
*   Exact breakpoints, "ascending slot time", a byte-level fake JPEG, the 30-min threshold.
*   One provenance line, with EGM spelled out.

### [S9-15] Nits - DECLINE
*   CD N4 (the warning differs by patch version): the flag is harmless and stays.
*   IR N5 extra tests for `log.ts`, `http.ts` and the CLI: covered indirectly (the youtube tests check the User-Agent and timeout; the tick tests exercise logging). A `format.ts` test will be added with Phase 7.

## Stage 9 counts
*   Applied: 14 groups.
*   Contested: 1 (`@types/suncalc`).
*   Declined: 2 Nit groups.
*   Escalated: 0.
