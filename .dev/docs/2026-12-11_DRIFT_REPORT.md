# Drift Report, 2026-12-11

*   **Skill:** EGM `egm-drift-report`, run by a fresh-context Goldfish reviewer.
*   **Design directory:** `docs/designs/` (`SITEMAP.md`, `surf-archive.md`).
*   **Code compared:** `src/`, `test/`, `deploy/`, `config.toml`, `package.json`,
    `tsconfig.json`, `.gitignore`, `.nvmrc`.
*   **Baseline:** the git repository has no commits, so the design text was
    compared with the current files directly. No commit or issue can record an
    intentional deviation. Only code comments can.
*   **Build state:** `npm run typecheck` passes. `npm test` passes 56 of 56.
*   **Summary:** 0 High, 2 Medium, 17 Low (15 unexplained or missing, 2
    intentional).
*   **Links:** the design names every source file in its *Detailed
    Implementation Plan*, and each source file's header comment names its
    design section. No links are missing.

## surf-archive.md

*   **[Medium] Unexplained deviation**: The Open-Meteo response check does not
    require the requested variables, so a source change is stored as silent
    nulls with forecast status `ok`, not reported as an error.
    *   Design: `docs/designs/surf-archive.md:221-223` says zod "validates the
        config and every external API response, so a changed data source
        produces a clear error instead of storing invalid values". Lines
        434-436 say every variable has 168 values, and lines 446-447 say
        status is `ok` if both requests succeed.
    *   Code: `src/sources/openmeteo.ts:46-52` checks only `latitude`,
        `longitude`, `hourly.time` and that any other `hourly` keys are number
        arrays. `mergeHours` (`src/sources/openmeteo.ts:81-84`) turns a
        missing series into `null`. `fetchForecast`
        (`src/sources/openmeteo.ts:114`) reports `ok` whenever both HTTP calls
        parse. Nothing checks that every `MARINE_VARS` and `WEATHER_VARS` key
        is present, or the row count.
    *   Priority: if Open-Meteo renames or drops a variable, the archive
        quietly records empty forecast columns marked `ok`. The design relies
        on this check to make data-source changes visible.
    *   Proposed action: Code change (require each requested series in the
        schema, or treat a missing one as `partial` with an error).

*   **[Medium] Missing implementation**: The status page does not show a
    cam's last error. CUJ 3 promises "Last error: preview image not found
    (stream ended or ID changed)" next to the flagged cam.
    *   Design: `docs/designs/surf-archive.md:131-135` (CUJ 3: the status page
        says "Hartbeach: 3 failed images in a row. Last error: …").
        Lines 605-607 list the per-cam fields as last image time and streak.
    *   Code: `src/web/queries.ts:108-114` builds per-cam rows with
        `lastImage` and `streak` only. `src/web/views/status.ts:17-18` renders
        only the YouTube ID, last image, streak and "check the stream ID". The
        error text appears only in the generic "Recent events" list
        (`src/web/views/status.ts:26-28`), where 50 entries from all sources
        can push it out.
    *   Priority: a CUJ acceptance criterion is unmet, and diagnosing a broken
        cam (the main maintenance task) depends on it. The design is also
        inconsistent with itself (CUJ 3 against the `/status` list).
    *   Proposed action: Code change (add the latest snapshot `error` per cam
        to `statusSummary` and the cam table). Also align lines 605-607 with
        CUJ 3.

*   **[Low] Missing implementation**: The event sources `config` and `web` are
    never written. A config error found by the tick, or a web server error,
    goes only to the log files and never to the `events` table.
    *   Design: `docs/designs/surf-archive.md:1079-1081` (`source` is `tick`,
        `capture`, `youtube:<cam id>`, `rws:<station>`, `openmeteo`, `config`
        or `web`). Lines 160-163 (CUJ 5: the tick logs the config error).
    *   Code: the only `addEvent` sources are `tick` (`src/tick.ts:25,39`),
        `capture` (`src/capture.ts:108`), `youtube:`, `rws:` and `openmeteo`
        (`src/capture.ts:99-104`). A `ConfigError` is printed to stderr in
        `src/cli.ts:158`. Config reload and request errors go only to
        `log.warn` and `log.error` (`src/web/server.ts:33,114`). A grep for
        `"config"` and `"web"` event sources found none.
    *   Priority: CUJ 5 is still met through `/status` (config error) and the
        late-tick banner. Only the event history is missing.
    *   Proposed action: Design correction (drop `config` and `web` from the
        source list), or Code change if an event history of config errors is
        wanted.

*   **[Low] Unexplained deviation**: Capture events cover more than failures,
    and their timestamps come from the wall clock, not the tick's `now`.
    *   Design: `docs/designs/surf-archive.md:359-360` ("Every failed source
        also writes an `events` row (level `warn`)"). The `addEvent`
        signature at line 1079 has no time argument.
    *   Code: `src/capture.ts:99` logs every non-`ok` snapshot, including
        `stale`. `src/capture.ts:102` also logs stale observations. Those
        sources did not fail. `src/capture.ts:99-108` uses the default
        `atIso = new Date()` (`src/db.ts:213`), while `src/tick.ts:25,39`
        passes `toIso(now)`. The web server also logs config-reload warnings
        (`src/web/server.ts:33`), though lines 660-661 say it logs only
        start-up and errors.
    *   Priority: harmless at run time. It adds noise to the 50-event status
        list (a frozen cam or dead sensor writes an event at every capture),
        and timestamps in tests with a fixed `now` are inconsistent.
    *   Proposed action: Design correction (document stale events and the
        `atIso` parameter), or Code change to pass `now` through `runCapture`.

*   **[Low] Unexplained deviation**: The day page makes 3–4 queries per
    capture (N+1), not one indexed query per table for the day.
    *   Design: `docs/designs/surf-archive.md:833` ("The day page runs one
        indexed query per table for the day").
    *   Code: `src/web/queries.ts:31-48` runs one captures query, then per
        capture a snapshots query, an observations query, a forecast_runs
        query and a forecast_hours query.
    *   Priority: with about 3–6 captures per day per spot, the cost is
        negligible. Only the performance claim is wrong.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: The warning banner has two triggers the
    design does not list: "the scheduler has not run yet" and a current
    config error.
    *   Design: `docs/designs/surf-archive.md:613-616` (exactly three
        conditions: tick over 30 minutes old, a `failed` or `missed` capture
        in 24 hours, a cam streak of 3 or more).
    *   Code: `src/web/queries.ts:73` (no `last_tick_at` → reason).
        `src/web/views/layout.ts:18-19` (banner also shown when `configError`
        is set).
    *   Priority: both are sensible, but the banner shows right after a fresh
        install, before the first tick. Someone checking against the design
        would read that as a bug.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: `app.js` also makes the spot selector
    navigate. The design says the only browser script handles the date
    picker.
    *   Design: `docs/designs/surf-archive.md:555-556` ("The only browser
        script makes the date picker navigate"). Line 1155 says it keeps
        `?spot`.
    *   Code: `src/web/static/app.js:4-12` handles `#spot` changes.
        `src/web/views/day.ts:71-73` renders a bare `<select>` with no form,
        so the spot filter works only with JavaScript.
    *   Priority: wording only. The design names no other way the selector
        could work.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: A `timezone` change takes effect in the
    web server without a restart, though the design says it needs one.
    *   Design: `docs/designs/surf-archive.md:1143-1144` ("Changes to
        `data_dir`, `[web]` or `timezone` take effect after a restart").
    *   Code: `src/web/server.ts:29` replaces the whole config on reload.
        `src/web/server.ts:58,63-64,80` read `config.timezone` from
        `configState.get()` on every request. `data_dir` and `[web]` do stay
        fixed (`src/web/server.ts:122-124`).
    *   Priority: the behaviour is arguably better, but it contradicts the
        documented contract.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: The capture header leaves out the spot
    name when there is only one spot or a spot filter is active.
    *   Design: `docs/designs/surf-archive.md:572-573` (header: slot time, spot
        name, status badge, capture time, "manual").
    *   Code: `src/web/views/day.ts:65` (`showSpot = spots.length > 1 &&
        !spot`). Lines 47-49 add the spot name only when `showSpot` is true.
    *   Priority: cosmetic, and a reasonable choice.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: Rijkswaterstaat series with no
    `ProcesType` are accepted as measurements.
    *   Design: `docs/designs/surf-archive.md:414-415` ("consider all series
        with that `Grootheid.Code` and `ProcesType` `meting`"). Line 1018 says
        "all `meting` series".
    *   Code: `src/sources/rws.ts:104` skips a series only when `ProcesType`
        is present and not `meting`. A missing `ProcesType` passes. All 26
        series in the three recorded fixtures carry `"ProcesType":"meting"`.
    *   Priority: no effect today. If the API ever omits the field on
        astronomical (`astronomisch`) or forecast (`verwachting`) water-level
        series, a future-dated prediction could be stored as the "newest"
        measurement.
    *   Proposed action: Code change (require `ProcesType === "meting"`), or
        Design correction if leniency is wanted.

*   **[Low] Unexplained deviation**: Converted Rijkswaterstaat values are
    rounded to 3 decimals, and the water-level unit is stored as `m NAP`.
    *   Design: `docs/designs/surf-archive.md:401-410` (conversion table:
        "Unit stored" for `WATHTE` is "m above NAP". No rounding is
        mentioned).
    *   Code: `src/sources/rws.ts:121` (`Math.round(value * 1000) / 1000`).
        `src/sources/rws.ts:32` (`unit: "m NAP"`).
    *   Priority: `raw_value` keeps full precision, and the unit string
        differs only in wording.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: A cam's no-`ok`-image streak is capped
    at 50.
    *   Design: `docs/designs/surf-archive.md:1134-1136` (per cam, count the
        newest snapshots until one is `ok`).
    *   Code: `src/web/queries.ts:57` (`ORDER BY id DESC LIMIT 50`).
    *   Priority: the flag threshold is 3, so only the displayed count is
        affected, after about 2 weeks of a dead cam.
    *   Proposed action: Design correction (or Accept deviation).

*   **[Low] Unexplained deviation**: "Last successful forecast" on the status
    page includes `partial` forecast runs.
    *   Design: `docs/designs/surf-archive.md:609` ("the last successful
        forecast"). Line 446 defines `ok`, `partial` and `error`.
    *   Code: `src/web/queries.ts:131` (`WHERE status != 'error'`).
    *   Priority: if the marine API stays down while the weather API works,
        the status page keeps looking healthy.
    *   Proposed action: Design correction (define "successful"), or Code
        change to `status = 'ok'`.

*   **[Low] Unexplained deviation**: The CLI's error handling differs from
    the design. Unknown flags are ignored. With no command, usage goes to
    stdout. There are undocumented extras.
    *   Design: `docs/designs/surf-archive.md:968-969` ("Unknown command or bad
        flag → message plus usage on stderr, exit 1"). The CLI table at lines
        679-685 lists `slots [--date]` and no `help`.
    *   Code: `src/cli.ts:22-28` checks only flags that are asked for, so an
        unknown `--foo` is silently ignored. `src/cli.ts:122-124` prints usage
        to stdout (exit 1 with no command, exit 0 for `help`/`--help`).
        `src/cli.ts:42` accepts `slots --spot`. `src/cli.ts:141-142` reads
        `check`'s subcommand from `args[0]`, so `check --spot x cams` fails.
    *   Priority: affects only interactive use. launchd always calls
        `tick`/`serve` correctly.
    *   Proposed action: Design correction for the extras. Code change if
        unknown flags should be rejected.

*   **[Low] Unexplained deviation**: When a capture crashes after claiming
    its slot, the code sets it to `failed` and writes an `error` event. The
    design does not describe this path.
    *   Design: `docs/designs/surf-archive.md:332-363` (*Capture*). Only the
        "interrupted capture" cleanup (lines 361-363) covers a capture that
        does not finish.
    *   Code: `src/capture.ts:106-110` (`db.setStatus(id, "failed")`, an
        `addEvent("error", …, "capture", …)`, then a rethrow).
        `src/tick.ts:53-56` catches the error and reports `failed`.
    *   Priority: good behaviour, but undocumented. A crashed capture becomes
        retryable at once, not after 30 minutes.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: Some module signatures differ from the
    Implementation Plan.
    *   Design: `docs/designs/surf-archive.md:1152` (`startServer(config)`).
        Lines 1065-1084 describe `openDb(file)` and a list of functions.
        Lines 1085-1086 give `CaptureResults = {snapshots, observations,
        forecast}`. Line 1098 gives `runTick(config, db, now, fetchFn)`.
    *   Code: `src/web/server.ts:120` (`startServer(configPath, db)`).
        `src/db.ts:109-243` is a `Db` class, with an extra `setStatus`
        (`src/db.ts:174`) and a thin `openDb` wrapper (`src/db.ts:241`).
        `src/db.ts:100-105` adds `fetchedAt` to `CaptureResults`.
        `src/tick.ts:15` adds a `logDir` parameter.
    *   Priority: naming and shape only. Behaviour is unaffected.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: `install.sh` runs `plutil -lint` on each
    rendered plist and prints the web URL with port 8787 hardcoded. Neither
    is in the design.
    *   Design: `docs/designs/surf-archive.md:648-656` and 1186-1194 (the
        `install.sh` steps).
    *   Code: `deploy/install.sh:41` (`plutil -lint -s`).
        `deploy/install.sh:46` prints `…local:8787` whatever `[web].port` is
        in `config.toml`.
    *   Priority: the lint is harmless. The printed URL is wrong only when the
        port is changed.
    *   Proposed action: Design correction for the lint. Code change (or
        accept) for the hardcoded port.

*   **[Low] Intentional deviation**: `planTick` resets the window when the
    stored `last_tick_at` is in the future (the clock moved backwards).
    *   Design: `docs/designs/surf-archive.md:316-318` and 962 (window =
        (`max(lastTickAt ?? now − grace, now − 14 days)`, `now`]).
    *   Code: `src/schedule.ts:67` (`if (start > now) start = now − grace`).
    *   Record: code comment `// clock moved backwards` at
        `src/schedule.ts:67`.
    *   Priority: an edge-case guard that the design does not mention.
    *   Proposed action: Accept deviation (and mention it in *Schedule*).

*   **[Low] Intentional deviation**: `install.sh` honours `SKIP_NPM=1` to
    skip `npm ci --omit=dev`.
    *   Design: `docs/designs/surf-archive.md:654` and 1190 (`npm ci
        --omit=dev` always runs).
    *   Code: `deploy/install.sh:30-32`.
    *   Record: header comment at `deploy/install.sh:3` ("SKIP_NPM=1 to keep
        node_modules as they are (development Mac)").
    *   Priority: needed on the development Mac, where `--omit=dev` would
        remove `typescript`. Harmless on the Mac mini.
    *   Proposed action: Accept deviation (and add it to the `install.sh`
        steps).

## SITEMAP.md

No drift detected. It indexes the one design document, and its one-line
summary (captures, SQLite, web pages, launchd on the Mac mini) matches the
code.

## Appendix: design statements verified as matching

The caller asked for these. The skill's own format lists only differences.

*   **Project skeleton** (`surf-archive.md:900-929`): `.gitignore`, `.nvmrc`
    `24`, `package.json` (module type, engines `>=24 <25`, dependency majors,
    scripts with `--disable-warning=ExperimentalWarning`, `test` glob) and
    every `tsconfig.json` option match. `config.toml` holds the 4 cams (IDs,
    YouTube IDs, credit URLs) and the 3 station blocks from the tables.
*   **Config** (`225-300`, `941-950`): strict objects, the defaults, the
    11-character `youtube_id`, the ID pattern, interval a multiple of 60 in
    60..720, margin 0..120, grace ≤ interval, the timezone check through
    `Intl.DateTimeFormat`, duplicate spot and cam IDs across spots, the 8
    supported codes, field-path error lines, `projectRoot()`, and relative
    `data_dir` resolved against the root (`src/config.ts`).
*   **Time and schedule** (`302-330`, `951-966`): `zonedToUtc` returns null
    in the gap and the earlier instant in the repeat; suncalc runs at local
    noon; the margin bounds; the 14-day window; latest-due/rest-missed; the
    retry scan over [now − grace, now] for `failed`, non-manual captures; a
    manual capture uses the floored minute as its slot and stands in through
    the unique key (`src/time.ts`, `src/schedule.ts`, `src/cli.ts:109`).
*   **Capture** (`332-363`, `1089-1095`): claims through `INSERT OR IGNORE`
    or a conditional `UPDATE` plus child deletes; `Promise.allSettled` over
    all sources; a 20 s timeout per request; `failed`/`ok`/`partial` rules;
    images written before one transaction; the interrupted-after-30-minutes
    cleanup; the image path (local-date folders, UTC file name, from `now`).
*   **YouTube** (`365-387`): maxres, then hq on 404 only; `ok` needs 200,
    `image/*` and ≥ 2,000 bytes; `offline` message text; SHA-256 `stale`
    detection with the file still saved; the User-Agent string.
*   **Rijkswaterstaat** (`389-425`): endpoint, request body, compartments,
    conversions including the mHz/Hz rule for `Fp`, the 1e8 sentinel, newest
    `Tijdstip`, the NAP reference for `WATHTE`, the expected raw units, the
    90-minute staleness, and errors for HTTP failure, empty body, invalid
    JSON and `Succesvol: false`.
*   **Open-Meteo** (`427-447`): both URLs with every variable,
    `best_match`, `timezone=UTC`, `forecast_days=7`, `wind_speed_unit=ms`;
    merge by hour; gzip of raw responses; grid cells; nearest-hour lookup;
    the `ok`/`partial`/`error` rules.
*   **Storage** (`449-536`): the WAL, `foreign_keys` and `busy_timeout`
    pragmas; migration in `BEGIN IMMEDIATE` with `user_version`; the schema
    is identical column for column, including indexes, CHECKs and `WITHOUT
    ROWID`.
*   **Web** (`553-631`, `1130-1168`): `/` redirect; 400 for a bad or
    impossible date; unknown spot → empty list; spot selector when the
    config or database has more than one spot; the Forecast vs Measured
    table rows; compass "NW 318°"; m/s with knots; station and time per
    measured value; stale greyed out with age; forecast fetch time, model and
    grid; the missed line and empty-day text; the `/status` sections; the
    three banner conditions with configured-cams-only streaks and `partial`
    excluded; `/images/*` traversal defence and immutable cache header;
    `/static` serving the two files read at startup; footer text; grid
    breakpoints 600/1100 px; light and dark themes; `createConfigState`
    keeping the last valid config.
*   **launchd and deploy** (`633-661`, `1170-1196`): both plist templates
    match key for key (calendar minutes 0–50, no `RunAtLoad` on the tick;
    `RunAtLoad`, `KeepAlive` and `ThrottleInterval` 30 on the web job; shared
    stdout/stderr logs; `WorkingDirectory`). `install.sh` follows the Node
    resolution order, the version-24 check, `npm` next to `node`, config
    validation through `slots`, `sed` rendering, and bootout `|| true` then
    bootstrap. `uninstall.sh` keeps data and logs. Log rotation over 5 MB is
    copy-then-truncate at the start of each tick.
*   **Tests** (`970-984`, `998-1000`, `1025-1035`, `1049-1056`,
    `1109-1121`, `1158-1168`): every listed case has a matching test, and
    all 56 pass.

## Appendix: observation outside drift scope

*   `src/db.ts:115` sets `journal_mode = WAL` before `busy_timeout = 5000`, in
    the order the design gives (`surf-archive.md:1066-1067`). On the very
    first open, if the tick and the web server start at the same moment,
    switching to WAL can return `SQLITE_BUSY` at once, because the busy
    timeout is not set yet. This matches the design, so it is not drift. Setting
    `busy_timeout` first in both places would remove the race.

---

## Elephant follow-up (2026-12-11)

The drift report above was written by a fresh-context Goldfish and left the code and design untouched. The Elephant (main agent) then resolved it:

*   **Fixed in code** (with tests; the suite is now 57 tests):
    *   **Medium 1:** an Open-Meteo response that lacks a requested variable now makes the run `partial`, and the error names the variable.
    *   **Medium 2:** the status page shows each cam's latest error, matching CUJ 3.
    *   `busy_timeout` is now set before WAL mode, so two processes creating the database at once wait instead of one failing.
    *   Rijkswaterstaat series must have `ProcesType = meting`.
    *   Capture events are timestamped with the capture time.
    *   `install.sh` prints the configured port.
*   **Design aligned to the code** (intentional behaviour):
    *   Stale values write events, and a crash sets the capture to `failed` with an error event.
    *   Config errors go to the log and the status page, not to events.
    *   The banner also shows when the tick has never run and when the config has an error.
    *   A timezone change applies without a restart.
    *   The day page's query pattern is described as it is.
    *   `app.js` also drives the spot selector, and the streak is counted over the last 50 snapshots.
    *   "Last forecast" includes `partial` runs.
    *   Unrecognised CLI flags are ignored.
    *   The clock-moved-backwards rule and `SKIP_NPM=1` are documented.
    *   Signatures updated: the `Db` class, `startServer(configPath, db)`, `CaptureResults.fetchedAt`, and `addEvent`'s optional time.
*   **Added to the risk table:** an ended stream can keep serving an old preview image with HTTP 200. This was observed live for Hartbeach.
