# Stage 6: Comprehension Test

Target: `docs/designs/surf-archive.md`, FeatureRange 1-687 and DetailedRange 688-1071. Reviewer: `egm-comprehension`, fresh context, reading the document alone with no standard.

**What this proposes**

Surf Archive runs unattended on a home Mac mini. launchd starts a short-lived "tick" every 10 minutes. The tick reads `config.toml`, computes each spot's fixed clock-time slots (default every 180 minutes from 00:00, kept between sunrise and sunset), and decides for today whether a slot is due. A slot up to 60 minutes late is still captured; older slots get a `missed` row.

When a slot is due, the tick fetches in parallel:
- the YouTube live thumbnail for each cam;
- the latest Rijkswaterstaat readings from 3 stations (8 values);
- a 7-day hourly Open-Meteo forecast (marine and weather).

Images go to date folders on disk; everything else goes into one SQLite database in WAL mode. A separate, always-running Hono web server renders day pages (forecast vs measured), a status page, a warning banner and a health endpoint, on the home network and over Tailscale. The code is TypeScript run directly by Node ≥ 22.18, built in 8 tested phases.

**How the existing system works, per this document**

Nothing is built yet; the only existing artefact is the CLAUDE.md brief. The outside systems the design depends on:
- YouTube live thumbnails, cached for about 5 minutes.
- Rijkswaterstaat's new `ddapi20` endpoint: many series per parameter including historical ones, a 999999999 sentinel, about 30-40 minutes of delay, and `Fp` sent in mHz while labelled Hz.
- Open-Meteo `best_match`: 168 hours, with `swell_wave_peak_period` for about 67 hours only.
- The goedegolven.nl JavaScript bundle as the source of the cam IDs.

Node installation and the Mac mini's power settings are still open.

## Findings (0 Blocker, 9 Major, 9 Nit)

1. **Major: The forecast-hour match is "exact" only for whole-hour slots.** The config allows any interval from 15 to 720 and any anchor, and manual captures use the current minute. (Source: Open-Meteo forecast; Configuration)
2. **Major: Missed slots only for "today's local date only".** Overnight or multi-day outages leave no rows, which contradicts the goal of making gaps visible. (Goals vs Schedule)
3. **Major: Cam IDs are unique only within a spot**, yet `lastSnapshotSha(camId)`, the `snapshots(cam_id, id)` index and the per-cam streaks look up by `cam_id` alone. (Configuration vs Storage, item 20)
4. **Major: Model name missing.** `forecast_runs.marine_model`/`weather_model` and the day page show a model, but `ForecastResult` has no model field, and the source of the model name under `best_match` is undefined. The footer names providers without justification.
5. **Major: The phase order breaks per-phase checks.** There are no per-phase manual checks; `sample.jpg` is saved by `check cams` in Phase 3, but `cli.ts` only arrives in Phase 6; the `images.ts` test comes in Phase 6.
6. **Major: Config reload contradiction.** "Uses the version loaded at process start" vs "reads `config.toml` again when mtime changes"; the web server's behaviour on an invalid config is undefined.
7. **Major: Deployment unstated.** How code gets to the Mac mini, where `<project>` lives, and how updates are deployed are not described. Tailscale and Homebrew are assumed, not listed as approvals.
8. **Major: Storage figures disagree.** 0.4 vs 0.5 GB/year; "~6,000 runs" vs about 1,460/year.
9. **Major: EGM undefined.** The `EGM artifact directory` line and "Drafted with EGM" are never explained.
10. Nit: For the `failed` test, it is unclear whether stale or partial results count as present.
11. Nit: NFR mentions "retries", which don't exist. A manual capture at hh:00 blocks that scheduled slot.
12. Nit: `serve` runs migrations, so who creates the database first? Possible race with the first tick.
13. Nit: Undefined terms `OW`, `LT`, `NAP`, `Tijdstip`, `Foutmelding`.
14. Nit: `best_match` is not explained.
15. Nit: "exactly the example under Configuration" should be "following the format of".
16. Nit: CUJ 2 promises 1280×720, but hq is 480×360; whether missed/failed captures count toward streaks is unclear; `/day/bad → 400` is tested but not specified.
17. Nit: Node versions: `.nvmrc` 22 vs Homebrew current.
18. Nit: The `.local` hostname is assumed.
