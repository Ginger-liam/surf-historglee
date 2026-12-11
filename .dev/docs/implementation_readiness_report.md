# Implementation Readiness Report (EGM Stage 9)

*   **Target:** `docs/designs/surf-archive.md`, Detailed Implementation Plan (lines 867–1148 of the version under review).
*   **GoldfishContext:** `CLAUDE.md`.
*   **Date:** 2026-12-11.
*   **Goldfish:** three fresh-context reviewers, run in parallel (opus, high effort, read-only):

| Persona | Standard | Verdict | Findings |
| :-- | :-- | :-- | :-- |
| implementation_readiness | implementation-readiness-standard | NOT READY | 1 Blocker, 9 Major, 8 Nit |
| codebase_details | implementation-readiness-standard | FAIL | 1 Blocker, 11 Major, 5 Nit |
| style | (persona audit vectors only) | n/a | 0 Blocker, 4 Major, 14 Nit |

Implementation of Phases 1–5 ran while the reviewers worked. Many findings were confirmed by what the code needed. Several were already handled in the code before the reports arrived, and the plan text has now caught up.

## Consolidated findings

IR = implementation_readiness, CD = codebase_details, ST = style.

| # | Finding | Raised by | Severity |
| :-- | :-- | :-- | :-- |
| 1 | `planTick`'s `captureStatus → status` gives no `manual` flag, so the "manual → no retry" test is impossible. Retry scope is undefined: a window-only scan never retries a 09:00 failure on later ticks. `retry` returns dates, while `claimRetry` needs an id. `captured_at` is never refreshed on retry. `'skipped'` is undefined. | IR B1, CD M10, CD N1 | Blocker |
| 2 | Versions and compiler settings are delegated to files the plan itself creates. suncalc 2 has no default export and types `Date \| null`. zod 3 and 4 format errors differently. | IR M2, CD B1 | Blocker |
| 3 | `verbatimModuleSyntax` is missing, so a type-only value import typechecks but crashes under type stripping (reproduced on Node 24.9). | CD M1, IR M2 | Major |
| 4 | The Phase 2 check needs `cli.ts`, which is created only in Phase 3. Phases 4 and 5 modify `cli.ts` without listing it. | IR M1, CD M2 | Major |
| 5 | Working directory and path resolution are undecided. launchd starts jobs in `/`. | IR M3, CD M5 | Major |
| 6 | Log destination is ambiguous (stdout vs file). Rotating a file launchd holds open is a problem, and `web.log` is never rotated. | IR M4, CD M8 | Major |
| 7 | `CaptureResults`, `addEvent` and `failInterrupted` semantics are undefined. | IR M5 | Major |
| 8 | The config reload mechanism is unspecified and untestable through `createApp`. Changes to `data_dir`, host or port are unhandled. | IR M6, CD N2 | Major |
| 9 | The banner ignores removed cams, so a cam deleted while failing keeps the banner on for ever. | IR M7 | Major |
| 10 | Fixtures are described as existing recordings with content the plan cannot guarantee. The RWS response shape and the unit check are unspecified. | IR M8, CD M11 | Major |
| 11 | The traversal test `/images/../archive.db` is vacuous, because URL parsing normalises it before routing. `serveStatic` needs a prefix rewrite and an `onFound` cache header. | IR M9, CD M6, CD M7 | Major |
| 12 | `install.sh`: `bootout` fails on first install under `set -e`; keg-only `node@24` is not on PATH; npm must be the one next to `$NODE`; the dev Mac's default node is 22. | CD M9, IR N7 | Major |
| 13 | Missing files: placeholder test, `package-lock.json`, git init. | IR M9, CD M3 | Major |
| 14 | Items 6 and 7 (`CLAUDE.md`, `SITEMAP.md`) describe work already done. | CD M4, IR N1, ST M1 | Major |
| 15 | Subjective checks: "viewable", "correctly", "works", "~67 h". | ST M2–M4 | Major |
| 16 | Image file name instant (slot vs `captured_at`) is undecided. | IR N3, CD N3 | Nit |
| 17 | Config defaults and ranges; `time.ts` signatures; impossible dates; test glob picking up helpers. | IR N2, IR N4, IR N6, CD N5 | Nit |
| 18 | The Phase 6 check depends on live data, so `partial` must be accepted. | IR N8 | Nit |
| 19 | Wording: contractions, "real", "small JPEG-like", "old", "phones/wide screens", "in order", "3-in-a-row", duplicate provenance marker. | ST N1–N14 | Nit |
| 20 | `node:sqlite` warning: printed on 24.9 but not on 24.24. | CD N4 | Nit |
| 21 | Missing tests: log rotation, CLI usage, `http.ts`, `format.ts`. | IR N5 | Nit |
