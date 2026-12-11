# Surf Archive

*   **Author:** Liam Willis
*   **Status:** Approved (revised after the EGM Goldfish review, reports in `.dev/docs/`)
*   **Date:** 2026-12-11

--------------------------------------------------------------------------------

## Overview

Surf Archive is a personal archive of surf conditions that records itself on a
schedule. It runs unattended on a Mac mini at home. Several times per daylight
day, for each configured surf spot, it records one **capture** made of:

1.  a still image from each of the spot's 24/7 YouTube surf cams,
2.  the latest measured waves, wind and water level from nearby Rijkswaterstaat
    (the Dutch national water authority) measuring stations,
3.  the Open-Meteo forecast as published at capture time: the value for that
    moment, plus the full 7-day hourly forecast, so later analysis can see what
    was predicted days in advance.

A web page, reachable on the home network and through Tailscale (a private
network between the owner's devices), lets the owner browse captures by date
and spot and compare forecast, measurement and image side by side.

The project brief and the owner's recorded decisions are in
[CLAUDE.md](../../CLAUDE.md).

## The Problem

To compare a forecast against reality for a spot, three things are needed for
the same moment: what the forecast said, what the instruments measured, and what
the sea looked like. Measurement history can be downloaded later from
Rijkswaterstaat, but the other two cannot:

*   Marine forecasts as they were issued are not kept by any free source the
    owner can query later. Open-Meteo's "Previous Runs" service documents only
    weather variables, not waves.
*   Cam streams are live only; nothing keeps stills.

So forecasts and images must be collected as they happen, aligned per spot and
moment, and stored for years.

## Goals

*   Capture each configured spot at whole-hour slots every `interval_minutes`
    (default 180, counted from midnight local time) between sunrise and sunset,
    unattended.
*   Each capture stores:
    *   one image per cam;
    *   the latest measured wave height, mean and peak wave period, wave
        direction, swell direction, wind speed and direction, and water level;
    *   the full hourly 7-day forecast (waves, swell, wind waves, wind, gusts,
        sea level).
*   Keep working through sleep, restarts and network failures:
    *   a slot is still captured up to `grace_minutes` (default 60) late;
    *   a capture where every source failed is retried within that window;
    *   any slot that ends up with no capture is recorded as `missed`, across
        any length of downtime, so gaps are visible.
*   A failing source (one cam, one station, the forecast) never prevents the
    others from being saved.
*   Changing the interval, or adding or removing a spot or cam, is an edit to
    `config.toml`. No code change or service reload is needed.
*   A day page with previous/next/date navigation and a spot filter. A status
    page and a warning banner make failures visible. Both are reachable on the
    home network and over Tailscale.
*   Storage stays small enough to keep everything for many years on the Mac
    mini's internal disk (estimate under *Storage*).

## Non-Goals

*   Continuous video, or frames grabbed from the video stream.
*   Public hosting, user accounts, authentication.
*   Push notifications or an external watchdog. Failures show on the web page
    only. If the whole Mac mini is down, nothing announces it (see *Risks*).
*   Automatically discovering new cam IDs when a stream restarts. The status
    page flags the cam; the fix is a one-line config edit.
*   Platforms other than macOS (the design uses launchd).
*   Backups. These are decided with the owner at deployment (see *Open
    Questions*).
*   Charts and forecast lead-time analysis in v1. The data for them is stored.

## Open Questions

These are decisions for the owner at deployment. They are not design unknowns.

*   **Installing Node 24 on the Mac mini.** The proposal was Homebrew's
    `node@24` formula, at the fixed path `/opt/homebrew/opt/node@24/bin/node`.
    *Outcome (2026-12-11):* Homebrew has no prebuilt `node@24` for the mini's
    macOS 14, and its source build failed. The mini instead runs the official
    nodejs.org arm64 tarball (checksum-verified, signed), unpacked in the
    owner's home folder with a fixed symlink `~/.local/node24`, passed to
    `install.sh` as `NODE`.
*   **Mac mini power and login settings**: prevent system sleep, restart after a
    power failure, and log in automatically. Automatic login is impossible if
    FileVault is on (see *Risks*). Until these are set, captures pause while the
    Mac sleeps and the gaps show as `missed`.
*   **Remote access**: `tailscale serve --bg 8787` on the Mac mini. Tailscale is
    already installed and logged in on both Macs.
*   **Backups**: use Time Machine if the Mac mini has it; otherwise copy `data/`
    regularly.

## Critical User Journeys (CUJs)

### CUJ 1: Unattended daily capture

*   **Given**: The Mac mini is on and logged in. The tick job runs every 10
    minutes. `config.toml` defines Scheveningen with 4 cams and
    `interval_minutes = 180`.
*   **When**: On 11 December the clock passes 09:00, 12:00 and 15:00 local
    time, which are between sunrise (~08:42) and sunset (~16:27).
*   **Then**: Within 10 minutes of each slot there is one capture with:
    *   4 images,
    *   8 measured values,
    *   one forecast run of 168 hourly rows.

    No capture is made at 06:00, 18:00 or 21:00 (dark).

### CUJ 2: Browse and compare a past day

*   **Given**: Captures exist for several days.
*   **When**: The owner opens `http://<server-name>.local:8787/` on a phone
    (the Mac mini's Bonjour name on the home network), taps "previous day"
    twice, then taps a cam image.
*   **Then**: That day's captures appear in time order. Each shows the cam
    images and a table with a forecast and a measured column per quantity,
    including when and where each value was measured. Tapping an image opens
    it at full size (1280×720, or 480×360 when only YouTube's smaller preview
    was available).

### CUJ 3: Notice and fix a broken cam

*   **Given**: The Hartbeach stream restarted under a new YouTube ID, so its
    preview image returns 404.
*   **When**: That cam fails in 3 captures in a row.
*   **Then**: Every page shows the warning banner. The status page says
    "Hartbeach: 3 failed images in a row. Last error: preview image not found
    (stream ended or ID changed)". The owner edits `youtube_id` in
    `config.toml`, and the next capture succeeds without any restart.

### CUJ 4: Survive sleep or an outage

*   **Given**: The Mac mini sleeps from 08:30 to 09:40, and again from 14:30
    until 09:20 the next day. On both wakes, Wi-Fi takes a minute to reconnect.
*   **When**: launchd runs the tick on each wake (with `StartCalendarInterval`,
    launchd runs a job missed during sleep once on wake).
*   **Then**:
    *   09:40 wake: the first tick finds no network, so all sources fail and the
        09:00 capture is `failed`. The tick 10 minutes later (still within
        grace) retries it and it becomes `ok`, recorded with its real capture
        time.
    *   Next-day wake: the 15:00 slot and the next day's 09:00 slot are
        recorded as `missed` (both more than 60 minutes late) and shown on the
        day pages and the status page.

### CUJ 5: Add a spot or change the interval

*   **Given**: The archive is running.
*   **When**: At 14:00 the owner adds a Noordwijk `[[spots]]` block, or changes
    `interval_minutes` to 120.
*   **Then**: The next tick uses the new configuration. Slots from before the
    change are not marked missed: only slots after the previous tick are
    evaluated.
    *   If the file is invalid, the tick logs an error naming the field and
        exits.
    *   The web server keeps showing pages with the last valid config, and
        `/status` shows the config error.

### CUJ 6: View remotely

*   **Given**: The Mac mini runs `tailscale serve` for port 8787, and the
    phone is on the same tailnet.
*   **When**: The owner opens the Tailscale HTTPS address on mobile data.
*   **Then**: The same pages load. Nothing is exposed to the public internet.

## Technical Plan (Architecture)

### Components and data flow

```text
                 launchd (user LaunchAgents on the Mac mini)
       ┌───────────────────────────┴────────────────────────────┐
 at :00 :10 … :50 → node src/cli.ts tick          always → node src/cli.ts serve
       │                                                        │
 config.toml → schedule: due / retry / missed slots              │
       │                                                        │
 capture: sources in parallel, each request with a timeout       │
   ├─ youtube   → data/images/<spot>/YYYY/MM/DD/*.jpg            │
   ├─ rws       → latest station measurements                    │
   └─ openmeteo → marine + weather forecast                      │
       └────────────→ data/archive.db (SQLite, WAL) ←────────────┘ read by pages
                                     home network :8787 · tailscale serve (tailnet only)
```

*   There is no long-running collector. launchd starts a short-lived **tick**
    process every 10 minutes. The tick reads the config, decides which slots to
    capture, retry or mark missed, does that, and exits.
*   The **web server** is a separate, always-running process that reads the
    database and image files.
*   The two processes share only the data directory. SQLite's WAL
    (write-ahead log) mode lets the web server read while a tick writes.

### Technology choices

*   **TypeScript on Node 24 LTS, without a build step.**
    *   Node runs `.ts` files directly by stripping the types. That allows only
        "erasable" syntax (no `enum` or `namespace`) and requires `.ts`
        extensions in imports.
    *   `tsc --noEmit` checks types.
    *   Node 24 is supported until April 2028.
*   **Node built-ins:**
    *   `fetch` for HTTP;
    *   `node:sqlite` for the database, so there is no native npm module to
        rebuild after a Node upgrade;
    *   `node:test` for tests.

    `node:sqlite` is still marked experimental in Node 24. It prints a warning,
    which the launchd jobs hide with `--disable-warning=ExperimentalWarning`
    (see *Risks*).
*   **npm packages, all pure JavaScript:**
    *   `hono` + `@hono/node-server`: HTTP routing, static files, and the `html`
        tagged template, which escapes inserted values;
    *   `suncalc`: sunrise and sunset;
    *   `smol-toml`: config parsing;
    *   `zod`: validates the config and every external API response, so a
        changed data source produces a clear error instead of storing invalid
        values.

### Configuration (`config.toml`)

The file sits in the project root.

*   **Tick:** a new process each time, so it always reads the current file.
*   **Web server:** re-reads the file when its modification time changes.
    *   If the new content is invalid, the server keeps using the last valid
        config and `/status` shows the error.
    *   If the config is invalid at startup, the server prints the error and
        exits with code 1. launchd restarts it every 30 seconds until the
        file is fixed.

```toml
timezone = "Europe/Amsterdam"
data_dir = "data"                 # relative to the project root, or absolute

[schedule]
interval_minutes = 180            # multiple of 60, from 60 to 720; slots at 00:00 + n × interval, local time
daylight_margin_minutes = 0       # 0..120; keep slots in [sunrise + margin, sunset − margin]
grace_minutes = 60                # 0..interval_minutes

[web]
host = "0.0.0.0"
port = 8787

[[spots]]
id = "scheveningen"               # lowercase letters, digits, dashes; unique
name = "Scheveningen"
lat = 52.108
lon = 4.24

  [[spots.cams]]
  id = "scheveningen-hartbeach"   # unique across all spots
  name = "Hartbeach"
  youtube_id = "8nn9fAr9LCE"      # 11 characters
  credit_url = "https://www.hartbeach.nl/"

  [[spots.observations]]
  station = "maasgeul.2"          # Rijkswaterstaat location code
  params = ["Hm0", "Tm02", "Fp", "Th0", "Th3"]
```

**First spot: Scheveningen.** Its cams, taken from goedegolven.nl:

| Cam             | YouTube ID    | In `config.toml` |
| :-------------- | :------------ | :--------------- |
| Hartbeach       | `8nn9fAr9LCE` | yes (preview frozen on 2026-12-11) |
| Aloha De Noord  | `pa7g8EaPwt8` | yes (preview frozen on 2026-12-11) |
| Hotel Marina (Aloha's "De Zuid" webcam) | `XB2T9RjIM-g` | yes |
| Boulevard Hotel | `A5kXiKzbBFs` | yes |

On 2026-12-11 the first two streams were live, but YouTube's preview image for
them was frozen (Hartbeach at a 2024 frame, Aloha De Noord at 2026-12-10 13:05;
every preview size had the same ETag). The owner first removed them, then the
same day re-added them once frozen previews were skipped instead of stored:
their images appear automatically whenever YouTube updates the preview again.
Frame grabs (Alternative B) remain declined. The test
suite uses its own 4-cam copy, `test/fixtures/config.toml`.

Stations, chosen on 2026-12-11 as the nearest with fresh data (about 30 minutes
old):

| Station code     | Location                                   | Parameters              |
| :--------------- | :----------------------------------------- | :---------------------- |
| `maasgeul.2`     | wave buoy off Hoek van Holland, ~19 km SW  | Hm0, Tm02, Fp, Th0, Th3 |
| `hoekvanholland` | Hoek van Holland, ~17 km SSW               | WINDSHD, WINDRTG        |
| `scheveningen`   | Scheveningen harbour, ~2 km                | WATHTE                  |

Closer stations were rejected because their newest data is months or years old:
`scheveningen.munitiestortplaats`, `zandmotor.boei.zuid` and
`scheveningen.noorderstrand`. `hollandsekust.zuid.alpha` (~14 km) has fresh
heights but no directions. The forecast point is the spot's own coordinates, so
the forecast and measured columns describe places up to ~20 km apart. The day
page names the station next to each measured value.

**Validation** (zod) rejects:
*   unknown keys;
*   duplicate spot IDs, or cam IDs repeated anywhere;
*   a `params` entry other than the eight supported codes;
*   out-of-range numbers;
*   a timezone that `Intl.DateTimeFormat` rejects.

Each error names the field path, for example
`spots[0].cams[2].youtube_id: must be 11 characters`.

### Schedule

*   **Slots for a local date D**: times 00:00 + n × `interval_minutes` before
    24:00, converted from local wall time to UTC in the configured timezone.
    Keep the slots with `sunrise + margin ≤ slot ≤ sunset − margin`, using
    `suncalc.getTimes(local noon of D, lat, lon)`.
    *   In Scheveningen that gives 09:00, 12:00 and 15:00 in December (the
        latest sunrise is ~08:48) and 06:00–21:00 (6 slots) in June.
    *   Clock changes in the Netherlands happen between 02:00 and 03:00. That
        is always dark there, so the margin bound (0..120) keeps
        non-existent or repeated local times out of the slot list. The
        conversion still handles them correctly, and the tests cover the
        clock-change days.
*   **Tick decision at time `now`, per spot:**
    1.  **Window.** The window starts at `last_tick_at` (stored in the database
        by every tick). If there is no previous tick, it starts at
        `now − grace`. It is limited to the last 14 days.
    2.  **Slots in the window.** Take every slot of every date in
        (window start, `now`] that has no capture row.
        *   The latest such slot is **due** if `now − slot ≤ grace`.
        *   All other slots get a `missed` row.

        This covers outages of any length up to 14 days. It does not mark slots
        before a config change or before the first install as missed.
    3.  **Retry.** Any capture with status `failed`, not manual, whose slot is
        still within grace, is **retried**.
*   A manual capture records the current minute as its slot. If that minute is
    exactly a scheduled slot (for example 12:00:30 → 12:00), the manual capture
    stands in for the scheduled one.

### Capture

For one spot and one slot:

1.  **Claim the slot.**
    *   New slot: insert a `captures` row with status `running`. The unique
        key `(spot_id, slot_time)` makes a concurrent second attempt fail
        immediately.
    *   Retry: run `UPDATE … SET status='running' WHERE id=? AND
        status='failed'`. It only proceeds if it changed one row, then deletes
        the old child rows.
2.  **Fetch.** Run every source at once with `Promise.allSettled`, each HTTP
    request with a 20-second timeout:
    *   one preview-image fetch per cam (a second, sequential fetch if the
        first returns 404);
    *   one Rijkswaterstaat request per station;
    *   two Open-Meteo requests.

    For Scheveningen that is 9 requests normally and 13 at most. Worst case,
    about 40 seconds.
3.  **Save.** Write the image files. Then, in one transaction, insert snapshot,
    observation and forecast rows and set the final status:
    *   `failed`: no snapshot is `ok`, no observation has a value, and the
        forecast is `error`.
    *   `ok`: every snapshot is `ok` or `stale` (a frozen preview is skipped,
        not a failure), every observation has a value and is not stale, and
        the forecast is `ok`.
    *   `partial`: everything in between.
4.  **Log failures.** Every failed source, and every stale measurement or
    image, also writes an `events` row (level `warn`, timestamped with the
    capture time) naming the source and the error. If the capture code itself
    crashes, the capture is set to `failed` and an `error` event is written.
5.  **Clean up interrupted captures.** A capture still `running` after 30
    minutes (process killed mid-capture) is set to `failed` by the next tick.
    It may then be retried if it is still within grace.

### Source: YouTube preview image

*   **Fetch:** `https://i.ytimg.com/vi/<youtube_id>/maxresdefault_live.jpg`
    (1280×720). If that returns 404, fetch `hqdefault_live.jpg` (480×360).
    *   These are the preview images YouTube itself shows for live streams.
    *   Observed on 2026-12-10: `Cache-Control: public, max-age=300`. How often
        YouTube renews the image itself is not documented and was not
        measured, so an image may be a few minutes older than its capture time.
*   **Result:**
    *   `ok`: HTTP 200, content type `image/…`, at least 2,000 bytes;
    *   `offline`: both URLs return 404 ("preview image not found: stream
        ended or ID changed");
    *   `error`: anything else (timeout, 5xx, wrong content type).
*   **Frozen preview:** if the SHA-256 hash equals that of the same cam's
    previous image, the status is `stale` and the file is **not** saved
    (`path` is null; the hash is kept so the next capture can compare). The
    error text says since when: `preview frozen since <captured_at of the first
    snapshot with that hash>: not saved`. A frozen cam is skipped, not a
    failure: it does not make the capture `partial`, logs no event, does not
    count towards the 3-in-a-row flag, and is hidden on the day page. It is
    shown on the status page. When the preview starts updating again, the next
    capture saves it as `ok`. Limitation: the first capture of a frame that is
    already frozen cannot tell, so it is saved as `ok`.
*   **File path:**
    `data/images/<spot>/<YYYY>/<MM>/<DD>/<cam>_<YYYYMMDD>T<HHMM>Z.jpg`. The
    folders use the local date and the file name the UTC time, both of the
    moment the image was fetched (`captured_at`), so a retry or manual capture
    is filed under when the picture was actually taken. UTC keeps the name
    unique around clock changes.
*   **User-Agent:** all requests send
    `surf-archive/1.0 (personal, non-commercial)`.

### Source: Rijkswaterstaat measurements

*   **Endpoint:**
    `POST https://ddapi20-waterwebservices.rijkswaterstaat.nl/ONLINEWAARNEMINGENSERVICES/OphalenLaatsteWaarnemingen`.
    *   This is the API that replaced `waterwebservices.rijkswaterstaat.nl`,
        which now redirects to a switch-over notice.
    *   One request per station lists all its parameters:
        `{"AquoPlusWaarnemingMetadataLijst":[{"AquoMetadata":{"Compartiment":{"Code":"OW"},"Grootheid":{"Code":"Hm0"}}}, …],"LocatieLijst":[{"Code":"maasgeul.2"}]}`.
    *   "Compartiment" is the medium measured: `OW` = surface water, `LT` =
        air. "Grootheid" is the quantity.
*   **Supported parameters:**

| Code      | Compartment | Stored as          | Unit stored | Conversion |
| :-------- | :---------- | :----------------- | :---------- | :--------- |
| `Hm0`     | OW          | `wave_height`      | m           | cm ÷ 100 |
| `Tm02`    | OW          | `wave_period_mean` | s           | none |
| `Fp`      | OW          | `wave_period_peak` | s           | sent in mHz although labelled Hz (e.g. 130): period = 1000 ÷ value if value > 1, else 1 ÷ value; ≤ 0 means no value |
| `Th0`     | OW          | `wave_direction`   | deg         | none |
| `Th3`     | OW          | `swell_direction`  | deg         | none |
| `WINDSHD` | LT          | `wind_speed`       | m/s         | none |
| `WINDRTG` | LT          | `wind_direction`   | deg         | none |
| `WATHTE`  | OW          | `water_level`      | m above NAP | cm ÷ 100 (NAP is the Dutch reference level, close to mean sea level) |

*   **Parsing:** the response holds several series per parameter, including
    historical ones from decades ago.
    *   For each requested code, consider all series with that `Grootheid.Code`
        and `ProcesType` `meting` ("measurement").
    *   Pick the value with the newest `Tijdstip` (timestamp).
    *   Ignore missing values and values ≥ 1e8 (the API's 999999999 means "no
        value").
    *   A code with no usable value is stored as an observation with an
        `error` ("no data for Fp").
*   **Staleness:** a value older than 90 minutes at capture time is stored with
    `stale = 1`. The normal delay is 30–40 minutes.
*   **Errors:** an HTTP error, an empty body, invalid JSON, or `"Succesvol":
    false` is an error for every code of that station. The API's `Foutmelding`
    (error message) is included when present.

### Source: Open-Meteo forecast

*   **Two GET requests, in parallel.** Both use `models=best_match` (Open-Meteo
    picks and blends the best available models for the location),
    `timezone=UTC` and `forecast_days=7`.
    *   Marine: `https://marine-api.open-meteo.com/v1/marine?latitude=…&longitude=…&models=best_match&timezone=UTC&forecast_days=7&hourly=wave_height,wave_direction,wave_period,wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,swell_wave_peak_period,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,sea_level_height_msl`
    *   Weather: `https://api.open-meteo.com/v1/forecast?latitude=…&longitude=…&models=best_match&timezone=UTC&forecast_days=7&wind_speed_unit=ms&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m`
*   **Checked on 2026-12-11 for Scheveningen:** every variable has 168 hourly
    values, except `swell_wave_peak_period`, which covers only the first ~67
    hours (null after that).
*   **Storage:**
    *   The two responses are merged by hour into 168 `forecast_hours` rows.
    *   Both raw responses are stored gzip-compressed, so they can be re-parsed
        later.
    *   The stored model is the requested value (`best_match`), plus the grid
        cell each response reports.
*   **Forecast for the capture moment:** the run's `forecast_hours` row at the
    slot time rounded to the nearest hour. Scheduled slots are whole hours, so
    for them this is exact.
*   **Status:** `ok` if both requests succeed and every requested variable is
    present, `partial` if one succeeds or a variable is missing (the error
    names it, e.g. `weather: response lacks wind_gusts_10m`), `error` if
    neither succeeds.

### Storage

**Database:** SQLite at `<data_dir>/archive.db`.
*   Settings: `busy_timeout = 5000` (set first, so two processes opening a
    new database at once wait instead of failing), WAL mode,
    `foreign_keys = ON`.
*   Times are stored as UTC ISO strings (`2026-12-11T11:00:00Z`) and shown in
    the configured timezone.
*   Migrations run inside `BEGIN IMMEDIATE` and are tracked with
    `PRAGMA user_version`. Whichever process opens the database first (tick or
    web server) creates it, and the other waits.

Schema version 1:

```sql
CREATE TABLE captures (
  id          INTEGER PRIMARY KEY,
  spot_id     TEXT NOT NULL,
  spot_name   TEXT NOT NULL,             -- copied so history survives config edits
  slot_time   TEXT NOT NULL,
  captured_at TEXT,                      -- NULL for missed
  status      TEXT NOT NULL CHECK (status IN ('running','ok','partial','failed','missed')),
  manual      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (spot_id, slot_time)
);
CREATE INDEX captures_slot ON captures(slot_time);

CREATE TABLE snapshots (
  id          INTEGER PRIMARY KEY,
  capture_id  INTEGER NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
  cam_id      TEXT NOT NULL,             -- unique across spots (config rule)
  cam_name    TEXT NOT NULL,
  youtube_id  TEXT NOT NULL,
  credit_url  TEXT,
  status      TEXT NOT NULL CHECK (status IN ('ok','stale','offline','error')),
  variant     TEXT,                      -- 'maxres' (1280×720) | 'hq' (480×360)
  path        TEXT,                      -- relative to data_dir
  bytes       INTEGER,
  sha256      TEXT,
  error       TEXT
);
CREATE INDEX snapshots_capture ON snapshots(capture_id);
CREATE INDEX snapshots_cam ON snapshots(cam_id, id);

CREATE TABLE observations (
  id          INTEGER PRIMARY KEY,
  capture_id  INTEGER NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
  station     TEXT NOT NULL,
  code        TEXT NOT NULL,             -- e.g. 'Hm0'
  param       TEXT NOT NULL,             -- e.g. 'wave_height'
  value REAL, unit TEXT, raw_value REAL, raw_unit TEXT,
  observed_at TEXT,
  stale       INTEGER NOT NULL DEFAULT 0,
  error       TEXT
);
CREATE INDEX observations_capture ON observations(capture_id);

CREATE TABLE forecast_runs (
  id            INTEGER PRIMARY KEY,
  capture_id    INTEGER NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
  fetched_at    TEXT NOT NULL,
  model         TEXT NOT NULL,           -- requested model, 'best_match'
  marine_grid   TEXT, weather_grid TEXT, -- 'lat,lon' of the grid cell used
  raw_marine    BLOB, raw_weather BLOB,  -- gzip-compressed JSON
  status        TEXT NOT NULL CHECK (status IN ('ok','partial','error')),
  error         TEXT
);
CREATE INDEX forecast_runs_capture ON forecast_runs(capture_id);

CREATE TABLE forecast_hours (
  run_id INTEGER NOT NULL REFERENCES forecast_runs(id) ON DELETE CASCADE,
  valid_time TEXT NOT NULL,
  wave_height REAL, wave_direction REAL, wave_period REAL,
  wind_wave_height REAL, wind_wave_direction REAL, wind_wave_period REAL,
  swell_height REAL, swell_direction REAL, swell_period REAL, swell_peak_period REAL,
  swell2_height REAL, swell2_direction REAL, swell2_period REAL,
  sea_level REAL,
  wind_speed REAL, wind_direction REAL, wind_gusts REAL,
  PRIMARY KEY (run_id, valid_time)
) WITHOUT ROWID;

CREATE TABLE events (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('info','warn','error')),
  spot_id TEXT, source TEXT NOT NULL, message TEXT NOT NULL
);
CREATE INDEX events_at ON events(at);

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- 'last_tick_at'
```

Spots and cams are defined only in `config.toml`. Capture and snapshot rows copy
the names they need, so old pages still work after a spot or cam is removed.

**Growth estimate**, per spot with 4 cams, at 3–6 slots per day (about 4.5 on
average, so ~1,650 captures per year):

| Item                       | Calculation                    | Per year |
| :------------------------- | :----------------------------- | -------: |
| Images                     | 1,650 × 4 × ~70 KB             | ~0.46 GB |
| `forecast_hours`           | 1,650 × 168 rows × ~100 bytes  | ~28 MB   |
| Raw forecast JSON (gzip)   | 1,650 × ~10 KB                 | ~16 MB   |
| **Total**                  |                                | **~0.5 GB** |

The ~70 KB is the size of preview images observed on 2026-12-10.

### Web pages

A Hono server on `[web].host:[web].port` (default `0.0.0.0:8787`) renders HTML
on the server. The only browser script makes the date picker and the spot
selector navigate. All
queries use bound parameters, and route inputs are validated:
*   a date that isn't `YYYY-MM-DD` returns 400;
*   an unknown spot gives an empty list.

**`GET /`** redirects to `/day/<today in the configured timezone>`.

**`GET /day/:date`** (optional `?spot=<id>`) shows that local day's captures in
time order.

Navigation:
*   previous and next day links, a "today" link and a date input;
*   a spot selector, shown when the database or the config holds more than one
    spot.

Each capture shows:
*   **A header:** slot time (local), spot name, status badge, actual capture
    time, and "manual" when applicable.
*   **Cam images:** each image is served at full size with
    `loading="lazy"`, links to itself, and shows the cam name and a credit link.
    A badge marks `offline` or `error`, with the error text. `stale`
    (frozen) snapshots have no image and are left out.
*   **A Forecast vs Measured table:**

| Row             | Forecast (Open-Meteo)                                   | Measured (Rijkswaterstaat) |
| :-------------- | :------------------------------------------------------ | :------------------------- |
| Wave height     | `wave_height` m                                          | `wave_height` m |
| Mean period     | `wave_period` s                                          | `wave_period_mean` s |
| Peak period     | `swell_peak_period` s (when present)                     | `wave_period_peak` s |
| Wave direction  | `wave_direction`                                         | `wave_direction` |
| Swell           | `swell_height` m, `swell_period` s, `swell_direction`    | `swell_direction` only |
| Secondary swell | `swell2_*`                                               | not measured |
| Wind waves      | `wind_wave_*`                                            | not measured |
| Wind            | `wind_speed` m/s and knots, `wind_gusts`, `wind_direction` | `wind_speed` m/s and knots, `wind_direction` |
| Water level     | `sea_level` m (relative to mean sea level)               | `water_level` m (relative to NAP) |

How the table is displayed:
*   Directions show where the waves or wind come from, as a compass point plus
    degrees ("NW 318°").
*   Each measured value shows its station and measurement time.
*   Stale values are greyed out with their age.
*   Below the table: forecast fetch time, model and grid cell.

Other states on the day page:
*   A missed slot is one line: "09:00 · missed (no capture was made)".
*   A day with no captures shows "No captures for this day."

**`GET /status`** shows:
*   the last tick time and its age;
*   any current config error;
*   per spot, the next slot and the last capture status;
*   per cam, the last saved image time, its latest problem (a frozen
    preview is shown muted, not as an error), and how many captures in a row
    were `offline` or `error`, counted over its last 50 snapshots (3 or more
    is flagged "check the stream ID");
*   per station parameter, the last value and its age;
*   the last forecast that was not an `error` (`ok` or `partial`);
*   missed slots in the last 7 days;
*   the 50 most recent events.

**Warning banner**, shown on every page when any of these is true:
*   the scheduler has never run, or the last tick is more than 30 minutes
    old;
*   `config.toml` currently has an error (the last valid config is in use);
*   a capture in the last 24 hours is `failed` or `missed`;
*   a cam has 3 or more captures in a row that are `offline` or `error`
    (a frozen, `stale` preview ends the run).

`partial` captures and stale values appear on the day and status pages but do
not trigger the banner, because one dead sensor would otherwise keep it on
permanently.

**File routes:**
*   `GET /images/*` serves files from `<data_dir>/images`, with
    `Cache-Control: public, max-age=31536000, immutable`. A request path that
    would leave that folder returns 404, and a test covers this.
*   `GET /static/*` serves `src/web/static/`.

**Footer:** "Forecast: Open-Meteo.com (CC BY 4.0), using the wave and weather
models its best_match option selects (for this coast: Météo-France MFWAM, DWD
EWAM and ICON, ECMWF). Measurements: Rijkswaterstaat. Cam images: their owners
(linked per image), via YouTube."

### Running on the Mac (launchd)

Two user LaunchAgents in `~/Library/LaunchAgents`, generated by
`deploy/install.sh`. Output goes to `logs/` in the project folder.

*   **`nl.surfarchive.tick`** runs
    `<node> --disable-warning=ExperimentalWarning <project>/src/cli.ts tick`
    with `StartCalendarInterval` at minutes 0, 10, 20, 30, 40 and 50.
    *   launchd runs a missed firing once when the Mac wakes. It also never
        starts the job while it is still running, so no extra lock is needed.
    *   `StartInterval` is not used, because launchd skips its firings during
        sleep (`man launchd.plist`).
    *   Log: `logs/tick.log`.
*   **`nl.surfarchive.web`** runs `… src/cli.ts serve` with `KeepAlive`,
    `RunAtLoad` and `ThrottleInterval` 30. Log: `logs/web.log`.
*   **`install.sh`:**
    1.  Takes the Node binary from `$NODE`, else Homebrew's keg-only
        `/opt/homebrew/opt/node@24/bin/node`, else `node` on the `PATH`, and
        checks that it is version 24. It uses the `npm` next to that binary.
    2.  Writes that absolute path into the plists. launchd does not read shell
        `PATH` settings.
    3.  Runs `npm ci --omit=dev`, creates `logs/` and validates the config.
    4.  Reloads both jobs with `launchctl bootout` (its error is ignored when
        a job is not loaded yet) and `launchctl bootstrap gui/$UID`.
*   **`uninstall.sh`:** unloads the jobs and deletes the plists. Data is kept.
*   **Logs:** both programs write to stdout/stderr, and launchd sends them to
    `logs/tick.log` and `logs/web.log`. Each tick copies a log larger than
    5 MB to `<name>.1` and truncates it in place. The web server logs only
    start-up and errors.

### Deployment and updates

1.  Develop and test on the development Mac.
2.  The project is a git repository. The Mac mini gets its copy over SSH on the
    tailnet (`git clone`, later `git pull`) in a folder in the owner's home
    directory, for example `~/surf-archive`.
3.  After each update, run `NODE=$HOME/.local/node24/bin/node
    deploy/install.sh` on the Mac mini. It reinstalls dependencies and reloads
    both jobs, so the web server runs the new code.
4.  To upgrade Node within version 24, unpack the newer tarball next to the old
    one, repoint the `~/.local/node24` symlink, and rerun `install.sh`.

The data directory is outside git (`.gitignore`) and is never touched by
updates.

### Command-line interface

`node src/cli.ts <command>`, also available as npm scripts:

| Command | What it does |
| :------ | :----------- |
| `tick` | One scheduler run. This is what launchd calls. |
| `capture --spot <id>` | A manual capture now. |
| `slots [--date YYYY-MM-DD]` | Each spot's slots for a date, with sunrise and sunset. |
| `check cams\|obs\|forecast [--spot <id>]` | Fetches from a source and prints the result without writing to the database. `check cams` saves the images in `<data_dir>/check/` so they can be inspected. |
| `serve` | Starts the web server. |

**Exit codes:**
*   `0` on success, including captures where some sources failed (those
    failures are recorded);
*   `1` on an invalid config or an unexpected crash, with the error printed.

## Alternatives Considered

### Alternative A: Python (FastAPI + Jinja) or Go instead of TypeScript

*   **Pros**:
    *   Python has convenient collector libraries (`astral`, Pillow).
    *   Go compiles to one binary that needs no runtime on the Mac mini.
*   **Cons**:
    *   Python needs a virtualenv tied to a Python installation on the server.
    *   Go needs its toolchain on the development Mac.
    *   Neither shares a language with browser code if the UI later gains
        charts.
*   **Reason for Rejection**:
    *   The owner chose TypeScript so that collector, server and any future
        browser code share one language. The decision is recorded in
        [CLAUDE.md](../../CLAUDE.md).
    *   Technically, Node 24's type stripping and built-in SQLite remove the
        build step and native modules, which narrows Go's deployment advantage
        to one install: `node@24`.
    *   The cost is relying on experimental Node features (see *Risks*).

### Alternative B: Grab a real frame from the stream (yt-dlp + ffmpeg)

*   **Pros**:
    *   A sharper image (up to 1080p) from the exact moment.
    *   It reports whether the stream is live.
*   **Cons**:
    *   It downloads stream content, which
        [YouTube's terms](https://www.youtube.com/static?template=terms) do not
        allow without permission.
    *   yt-dlp needs frequent updates and, since late 2025, an external
        JavaScript runtime (Deno) plus `yt-dlp-ejs` for YouTube.
*   **Reason for Rejection**:
    *   The preview image (1280×720) is enough to judge sea state.
    *   It avoids downloading the stream and has no tooling to maintain.
    *   The owner chose this method knowing the trade-off.
    *   The preview images also come from YouTube, so the terms question is not
        fully gone; it is listed under *Risks*.

### Alternative C: Long-running daemon with an in-process scheduler

*   **Pros**:
    *   One process.
    *   It could react faster than every 10 minutes.
*   **Cons**:
    *   Timers stall across sleep.
    *   A hung or crashed process stops all captures until it is restarted.
    *   The schedule state lives in memory.
*   **Reason for Rejection**: A short-lived tick started by launchd's
    `StartCalendarInterval` copes with sleep (a missed firing runs on wake),
    restarts and crashes without extra code. The database is the only state.

### Alternative D: Images inside SQLite, or Postgres in Docker

*   **Pros**:
    *   SQLite BLOBs: one file to back up.
    *   Postgres: a server database.
*   **Cons**:
    *   BLOBs grow the database by ~0.46 GB per year per spot, and every
        backup copies all of it.
    *   Docker on macOS runs a Linux virtual machine permanently, which adds
        maintenance.
*   **Reason for Rejection**: Image files in date folders plus a small SQLite
    file are easy to browse, back up and prune.

### Alternative E: Other forecast and measurement sources

*   **Pros**:
    *   Windguru and Surfline forecasts are what surfers usually read.
    *   The KNMI Data Platform has 10-minute wind observations.
    *   Open-Meteo's Previous Runs API keeps old forecasts.
*   **Cons**:
    *   Windguru and Surfline have no free open API, and scraping them breaks
        their terms.
    *   Stormglass's free tier allows 10 requests per day.
    *   KNMI needs an API key.
    *   Previous Runs documents weather variables only, not marine ones, and
        only from 2024.
*   **Reason for Rejection**: Open-Meteo (free, no key, CC BY 4.0) and
    Rijkswaterstaat (open government data) cover every quantity in the
    comparison table, except separately measured swell height and wind waves,
    which no free source measures for this coast. Forecasts are saved as they
    are issued, as the brief requires.

### Alternative F: Single-page app frontend (React or similar)

*   **Pros**: Richer interaction later (charts, instant filtering).
*   **Cons**: A build pipeline and a JSON API, for pages that are tables and
    images.
*   **Reason for Rejection**: Server-rendered HTML is enough for browsing by
    date. Browser TypeScript can be bundled with esbuild if charts are added.

### Alternative G: LaunchDaemon instead of LaunchAgent, or another remote-access method

*   **Pros**:
    *   A LaunchDaemon starts at boot without a login session.
    *   A Cloudflare Tunnel or a router VPN also give remote access.
*   **Cons**:
    *   With FileVault, the home folder (project and data) stays encrypted
        until someone logs in, so a LaunchDaemon gains nothing. It also needs
        root to install.
    *   A Cloudflare Tunnel exposes the site through a third party, and a
        router VPN needs router support.
*   **Reason for Rejection**: User LaunchAgents need no root. Tailscale is
    already installed on the owner's devices and keeps the site private to the
    tailnet.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Risk | Impact | Mitigation / how it shows |
| :--- | :----- | :------------------------ |
| YouTube changes or removes the undocumented `*_live.jpg` preview URLs, or a stream restarts under a new ID | No images for affected cams | Cams turn `offline`; the banner and status page flag 3 failures in a row; the fix is a config edit or a new image source. |
| YouTube stops updating a stream's preview image while the stream stays live (seen 2026-12-11: Hartbeach frozen at a 2024 frame, Aloha De Noord at the previous afternoon) | An old picture is stored as if current | The first capture cannot tell; from the second capture the identical hash marks it `stale` and the image is no longer saved. No banner: it fixes itself when YouTube updates the preview. The status page shows "preview frozen since …". |
| YouTube's terms are read as forbidding automated fetching of preview images | The method must change | Accepted by the owner (recorded in CLAUDE.md). Load is 4 small requests per slot, with a descriptive User-Agent. |
| Rijkswaterstaat changes its API again (it moved once in 2025), or a station stops reporting | Missing measurements | zod validation turns changes into recorded errors; stale values are flagged; stations are a config edit. |
| Rijkswaterstaat fixes the mHz/Hz `Fp` labelling | Wrong peak period | The conversion uses the value's size (> 1 means mHz), which is right either way. |
| Open-Meteo `best_match` changes its underlying models | Forecast quality changes without notice | The raw responses (with grid cells) are kept; the model is recorded as `best_match`. Accepted. |
| `node:sqlite` or type stripping change behaviour in a later Node release | Tick or server breaks after a Node upgrade | Pinned to Node 24 through a fixed Homebrew keg, so upgrades happen only when chosen; tests run first. |
| Mac mini loses power with FileVault on, or automatic login off | Nothing runs until someone logs in | Owner decision (*Open Questions*); missed slots show the gap afterwards. |
| The whole Mac mini is off or offline | No captures, and no alert | Accepted (notifications are a non-goal); the status page shows the gap later. |
| The disk fills, or is lost without a backup | Captures fail, or the archive is lost | ~0.5 GB/year is small next to the disk; failures appear as `failed` captures; backups are an owner decision. |

## Non-Functional Requirements

*   **Security & Privacy**:
    *   There is no login. Anyone on the home Wi-Fi can view the pages, which
        is acceptable for surf images and conditions.
    *   All routes are read-only. The file routes are confined to
        `<data_dir>/images` and `src/web/static`.
    *   Remote access is only through Tailscale; no public port is opened.
    *   There are no secrets or API keys. Outgoing requests carry a generic
        User-Agent with no personal data.
*   **Reliability**:
    *   Each source has its own timeout and error record.
    *   Claiming the slot before any work, and claiming a retry with a
        conditional update, means a slot never gets two captures.
    *   Failures are visible through the banner and the status page.
*   **Performance & Storage**:
    *   A capture makes 9–13 requests and takes up to ~40 seconds in the worst
        case.
    *   The day page runs one indexed query for the day's captures, then a
        few primary-key or indexed lookups per capture (at most 6 captures a
        day per spot).
    *   Storage grows by about 0.5 GB per spot per year (see *Storage*).
*   **Rollout & Rollback**:
    *   `deploy/install.sh` and `deploy/uninstall.sh` add and remove the
        launchd jobs.
    *   Schema changes go through `user_version` migrations.
    *   The code never deletes images or capture rows.
*   **External terms**:
    *   [Open-Meteo](https://open-meteo.com/en/terms): free for non-commercial
        use, under 10,000 calls per day, CC BY 4.0 attribution (in the
        footer). Usage is 2 calls per capture.
    *   Rijkswaterstaat: open government data (credited in the footer).
    *   YouTube: see *Risks*.

## Additional Resources

*   Project brief and the owner's decisions: [CLAUDE.md](../../CLAUDE.md).
*   Cam list: goedegolven.nl spot pages, for example
    <https://goedegolven.nl/surfspots/scheveningen>. The cam IDs are in the
    site's JavaScript bundle.
*   [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api),
    [Forecast API](https://open-meteo.com/en/docs) and
    [terms](https://open-meteo.com/en/terms).
*   [Rijkswaterstaat water data](https://www.rijkswaterstaatdata.nl/waterdata).
*   `man launchd.plist` (`StartCalendarInterval` and `StartInterval`
    behaviour during sleep).

## Future Improvements

*   **Measurement at the exact slot time**: Rijkswaterstaat data arrives
    ~30–40 minutes late, so a capture stores the newest available value (its
    time is shown). A later tick could add the value measured at the slot time.
*   **Forecast lead-time view**: `forecast_hours` keeps every run, so a page
    could show what forecasts 1, 2 and 3 days earlier said for a capture.
*   **Notifications** when the banner condition starts.
*   **Charts**: forecast vs measured over time.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Each phase ends with `npm run typecheck`, `npm test` and the phase's own check
passing, so the project is buildable and testable after every phase. All
commands run with Node 24 (on the development Mac: `nvm use`, which reads
`.nvmrc`). Revised after the Stage 9 Goldfish review; see
`.dev/docs/implementation_readiness_report.md`.

**Paths.** Every path is resolved from the project root, computed in
`src/config.ts` as `projectRoot() = resolve(dirname(fileURLToPath(import.meta.url)), "..")`:
the default config file is `<root>/config.toml`, a relative `data_dir` is
`<root>/<data_dir>`, logs are `<root>/logs/`. Nothing depends on the working
directory (the plists also set `WorkingDirectory` to the root, as a second line
of defence).

**Logging.** `src/log.ts` writes `<ISO time> <LEVEL> <message>` lines to stdout
(`info`) and stderr (`warn`, `error`) only. launchd redirects both streams to
`logs/tick.log` or `logs/web.log` (`StandardOutPath` = `StandardErrorPath`).
At the start of each tick, `rotateIfLarge` copies any of the two files over
5 MB to `<file>.1` and truncates the original in place (launchd opens the files
in append mode, so truncation is safe while the web server runs).

### Target Files to Create/Modify

#### Phase 1: Skeleton

**Check:** `npm install` succeeds; `npm run typecheck` passes.

1.  **`.gitignore`** (Create). `node_modules/`, `data/`, `logs/`, `.DS_Store`.
2.  **`.nvmrc`** (Create). `24`.
3.  **`package.json`** (Create).
    *   `"type": "module"`, `engines.node` `>=24 <25`, `private`.
    *   Dependencies (major ranges): `hono` ^5, `@hono/node-server` ^2,
        `suncalc` ^2 (ESM, named exports, ships its own types; `sunrise` and
        `sunset` are `Date | null`), `smol-toml` ^1, `zod` ^4.
    *   Dev dependencies: `typescript` ^7, `@types/node` ^24.
    *   Scripts (each `node` call adds `--disable-warning=ExperimentalWarning`
        for `node:sqlite`):
        *   `cli`: `node … src/cli.ts`;
        *   `tick`: `node … src/cli.ts tick`;
        *   `serve`: `node … src/cli.ts serve`;
        *   `test`: `node … --test "test/**/*.test.ts"` (only `*.test.ts`
            files run, so helpers can live in `test/` too);
        *   `typecheck`: `tsc --noEmit`.
4.  **`package-lock.json`** (Create, by `npm install`; committed). `install.sh`
    runs `npm ci` against it.
5.  **`tsconfig.json`** (Create). `compilerOptions`: `target` and `lib`
    `ES2024`, `module` and `moduleResolution` `NodeNext`, `strict`, `noEmit`,
    `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`
    (so a type-only import written as a value import fails the typecheck
    instead of crashing at run time), `skipLibCheck`, `types: ["node"]`.
    `include`: `src`, `test`.
6.  **`config.toml`** (Create). Follows *Configuration*: the 4 Scheveningen
    cams (IDs `scheveningen-hartbeach`, `scheveningen-aloha`,
    `scheveningen-hotel-marina`, `scheveningen-boulevard-hotel`; YouTube IDs
    and credit URLs as in the cam table) and the 3 observation blocks from the
    station table.
7.  **Git.** `git init`. `.dev/docs/` and `docs/` are committed with the code.
    Committing is done only when the owner asks.

`CLAUDE.md` ("Chosen design" section) and `docs/designs/SITEMAP.md` were
written when the design was approved; this plan only keeps them current.

#### Phase 2: Config, time, schedule, CLI

**Check:** `npm run cli -- slots --date 2026-12-11` prints `09:00  12:00
15:00` for Scheveningen, and `--date 2027-06-21` prints `06:00  09:00  12:00
15:00  18:00  21:00` (local times, Europe/Amsterdam).

8.  **`src/config.ts`** (Create).
    *   The zod schema for *Configuration*. Unknown keys are errors. Defaults:
        `data_dir` `"data"`, `daylight_margin_minutes` 0, `grace_minutes` 60,
        `[web]` `0.0.0.0:8787`, `cams` and `observations` empty. `credit_url`
        is optional. `youtube_id` is exactly 11 characters. IDs are lowercase
        words joined by dashes. `grace_minutes` ≤ `interval_minutes`.
    *   `parseConfig(text, root) → Config`; `loadConfig(path = <root>/config.toml)`.
        Errors throw `ConfigError` with one line per issue, `<field path>:
        <message>`, e.g. `spots[0].cams[1].id: duplicate cam id`.
    *   `projectRoot()`, `SUPPORTED_CODES`.
9.  **`src/time.ts`** (Create). `zonedToUtc(date, "HH:MM", tz) → Date | null`
    (null in the spring-forward gap, the earlier instant in the autumn
    repeat), `localDate`, `localTime`, `tzOffsetMinutes`, `addDays`,
    `localDayBoundsUtc(date, tz) → [start, end)`, `toIso` (second precision,
    `Z`), `isIsoDate` (rejects impossible dates such as 2026-02-30).
10. **`src/schedule.ts`** (Create).
    *   `slotsForDay(date: "YYYY-MM-DD", spot, schedule, tz) → {slots, sunrise,
        sunset}`.
    *   `planTick({now, lastTickAt, spot, schedule, tz, capture(slotIso) →
        {status, manual} | null}) → {due: Date | null, missed: Date[], retry:
        Date[]}`:
        *   *window* = (`max(lastTickAt ?? now − grace, now − 14 days)`,
            `now`]; uncaptured slots in it → the latest is `due` if within
            grace, the rest are `missed`;
        *   *retry scan* = every slot in [`now − grace`, `now`], whatever the
            window, whose capture is `failed` and not manual;
        *   if `lastTickAt` is in the future (the clock moved backwards), the
            window starts at `now − grace`.
11. **`src/cli.ts`** (Create). Commands from the CLI table. Phase 2 adds
    `slots`; later phases add the rest. Unknown command, a flag without a
    value, or an unknown spot → message plus usage on stderr, exit 1
    (unrecognised extra flags are ignored). `ConfigError` → its message,
    exit 1.
12. **`test/time.test.ts`, `test/schedule.test.ts`, `test/config.test.ts`**
    (Create). Cases:
    *   UTC conversion in winter and summer; gap → null; repeat → earlier;
        date helpers across year ends; impossible dates rejected.
    *   Slots on 2026-12-11 and 2027-06-21; slots on 2027-03-28 and
        2027-10-31 are whole local hours at the new offset; a 30-minute
        margin is respected.
    *   `planTick`: 30 min ago → due; 90 min ago → missed; captured →
        nothing; 2-day gap → each daylight slot missed except the due one; no
        `lastTickAt` → nothing missed; `failed` within grace (a later tick,
        outside the window) → retry; `failed` manual, `partial`, or `failed`
        beyond grace → no retry.
    *   Config: the committed `config.toml` parses; each of these names its
        field: duplicate cam ID (also across spots), unknown param, interval
        not a multiple of 60, margin over 120, bad timezone, short YouTube ID.

#### Phase 3: Cam images

**Check:** `npm run cli -- check cams` writes 4 files
`data/check/<cam id>.jpg`, each a JPEG over 2,000 bytes.

13. **`src/http.ts`** (Create). `USER_AGENT`, `fetchWithTimeout(fetchFn, url,
    init, ms = 20000)` (sets the User-Agent and `AbortSignal.timeout`),
    `errorMessage(err)` (`"timed out"` for a timeout).
14. **`src/sources/youtube.ts`** (Create). `fetchPreview(youtubeId, fetchFn) →
    {status:'ok', variant:'maxres'|'hq', bytes} | {status:'offline'|'error',
    error}` per *Source: YouTube preview image*.
15. **`src/cli.ts`** (Modify). Add `check cams [--spot]`.
16. **`test/youtube.test.ts`** (Create). Fake fetch: maxres 200 → ok/maxres
    with our User-Agent; 404 then hq 200 → ok/hq; both 404 → offline; 500,
    `text/html`, a 500-byte body, and a timeout → error.

#### Phase 4: Measurements

**Check:** `npm run cli -- check obs` prints 8 rows with status `ok`, each with
a value, a unit and an age under 90 minutes.

17. **`src/sources/rws.ts`** (Create).
    *   The parameter table from *Source: Rijkswaterstaat measurements*, plus
        per code the expected raw unit (`Eenheid.Code`: Hm0 and WATHTE `cm`,
        Tm02 `s`, Fp `Hz`, directions `graad`, WINDSHD `m/s`) and, for WATHTE,
        the required reference `Hoedanigheid.Code = NAP`.
    *   Response shape (validated with zod, extra fields allowed):
        `{Succesvol?, Foutmelding?, WaarnemingenLijst?: [{AquoMetadata:
        {Grootheid:{Code}, Eenheid?:{Code}, Hoedanigheid?:{Code},
        ProcesType?}, MetingenLijst: [{Tijdstip, Meetwaarde:
        {Waarde_Numeriek}}]}]}`.
    *   `parseLatest(station, json, codes, now) → ObservationResult[]` (pure):
        newest `Tijdstip` over all `meting` series of the code; sentinel
        (≥ 1e8) and null values skipped; wrong unit → error row `unexpected
        unit "<u>"`; missing code → `no data for <code>`.
    *   `fetchLatest(station, codes, now, fetchFn)`; `buildRequest`.
    *   `ObservationResult`: `station`, `code`, `param`, `value`, `unit`,
        `rawValue`, `rawUnit`, `observedAt`, `stale`, `error`.
18. **`src/cli.ts`** (Modify). Add `check obs`.
19. **`test/rws.test.ts`** (Create), with fixtures
    **`test/fixtures/rws_maasgeul2.json`**, **`test/fixtures/rws_hoekvanholland.json`**,
    **`test/fixtures/rws_scheveningen.json`**: unmodified responses recorded
    2026-12-10 23:30 UTC with the request `buildRequest` produces. Edge cases
    use small synthetic responses built inside the test. Cases:
    *   recordings: Hm0 229 cm → 2.29 m at 23:30Z; Fp 130 → 7.692 s; newest
        wind among historical series (10.33 m/s, 358.9°); WATHTE 18 cm →
        0.18 m NAP;
    *   synthetic: 999999999 ignored; Fp 0 → no value; 2.5-hour-old value
        stale; missing code → error row; `Succesvol: false` → all rows error;
        wrong unit → error; empty body → error.

#### Phase 5: Forecast

**Check:** `npm run cli -- check forecast` prints `ok, 168 hourly rows`, the
two grid points, then the row for the next whole hour.

20. **`src/sources/openmeteo.ts`** (Create). `marineUrl`, `weatherUrl` (from
    *Source: Open-Meteo forecast*), `mergeHours(marine | null, weather | null)
    → ForecastHour[]` keyed by `valid_time` `YYYY-MM-DDTHH:00:00Z`,
    `fetchForecast(lat, lon, fetchFn) → {status, hours, rawMarine,
    rawWeather, model:'best_match', marineGrid, weatherGrid, error}`,
    `hourFor(hours, at)` (nearest whole hour).
21. **`src/cli.ts`** (Modify). Add `check forecast`.
22. **`test/openmeteo.test.ts`** (Create), with fixtures
    **`test/fixtures/openmeteo_marine.json`**, **`test/fixtures/openmeteo_weather.json`**
    (unmodified, recorded 2026-12-11). Cases: 168 rows starting
    2026-12-11T00:00Z; no null wave height or wind speed in any row; the last
    row's `swell_peak_period` is null; marine only → `partial`, wind null;
    both down → `error`, no rows; URLs contain every variable,
    `models=best_match`, `wind_speed_unit=ms`; `hourFor` rounds to the nearest
    hour.

#### Phase 6: Database, capture, tick

**Check:** `npm run cli -- capture --spot scheveningen` prints status `ok` or
`partial` (live data may legitimately be incomplete) and the database then
holds 4 snapshot rows, 8 observation rows and 168 forecast hours for it.
Running `npm run tick` twice in a row adds no capture rows.

23. **`src/db.ts`** (Create).
    *   `openDb(file) → Db` (a class whose methods are the functions below):
        sets `busy_timeout=5000`, `journal_mode=WAL`, `foreign_keys=ON`, then
        migrates to version 1 inside `BEGIN
        IMMEDIATE`.
    *   Writes:
        *   `claimSlot(spotId, spotName, slotIso, nowIso, manual) → id | null`;
        *   `claimRetry(id, nowIso) → boolean` (`UPDATE … SET
            status='running', captured_at=? WHERE id=? AND status='failed'`,
            then deletes the old child rows);
        *   `insertMissed(spotId, spotName, slotIso)` (`INSERT OR IGNORE`);
        *   `finishCapture(id, status, results: CaptureResults)` in one
            transaction; raw forecast JSON gzipped with `zlib`;
        *   `failInterrupted(olderThanIso)` (`running` rows whose
            `captured_at` is older → `failed`), returns the count;
        *   `addEvent(level, spotId | null, source, message, atIso?)`;
            `source` is `tick`, `capture`, `youtube:<cam id>`,
            `rws:<station>` or `openmeteo`. Config errors are not events:
            they go to the log and the status page (the tick cannot open the
            database without a valid config);
        *   `setStatus(id, status)` (used when a capture crashes);
        *   `getMeta(key)`, `setMeta(key, value)`.
    *   Reads: `captureInfo(spotId, slotIso) → {id, status, manual} | null`,
        `lastImageSha(camId)`.
    *   `CaptureResults = {snapshots: SnapshotRow[], observations:
        ObservationResult[], forecast: ForecastResult, fetchedAt}`;
        `SnapshotRow` = cam
        fields + `status`, `variant`, `path` (relative to `data_dir`),
        `bytes`, `sha256`, `error`.
24. **`src/capture.ts`** (Create). `runCapture({config, db, spot, slot,
    manual, now, fetchFn, retryId?}) → 'ok'|'partial'|'failed'|'skipped'`
    following *Capture*. It claims the slot (`claimRetry(retryId, now)` when
    given, else `claimSlot`); `skipped` means the claim returned null/false.
    It computes the status, writes image files (folder from the local date of
    `now`, file name `<cam>_<YYYYMMDD>T<HHMM>Z.jpg` from `now` in UTC), then
    calls `finishCapture`, and adds one `warn` event per failed source.
25. **`src/log.ts`** (Create). `log.info/warn/error`, `rotateIfLarge(file,
    maxBytes = 5 MB)` (copy to `.1`, truncate).
26. **`src/tick.ts`** (Create). `runTick(config, db, now, fetchFn)`:
    1.  rotate `logs/tick.log` and `logs/web.log`;
    2.  `failInterrupted(now − 30 min)`;
    3.  read `last_tick_at`;
    4.  for each spot in turn: `planTick` (with `captureInfo`); insert missed
        rows, each with a `warn` event; `runCapture` with `retryId` for each
        retry slot; `runCapture` for the due slot;
    5.  `setMeta('last_tick_at', now)`.
27. **`src/cli.ts`** (Modify). Add `tick` and `capture --spot`. Both print one
    line per capture and exit 0 even for a `failed` capture (failures are
    recorded, not crashes).
28. **`test/db.test.ts`, `test/capture.test.ts`, `test/tick.test.ts`**
    (Create). A temporary data folder and a fake fetch serving the fixtures and,
    for images, 5,000 bytes starting `FF D8 FF` with a per-call counter byte
    (so images differ unless a test wants them equal). Cases:
    *   `user_version = 1`; claiming twice → null;
    *   all sources OK → `ok`, 4 + 8 + 168 rows, 4 files on disk;
    *   one cam 404 → `partial` plus a `youtube:<cam>` event;
    *   every source failing → `failed`;
    *   the same image twice → `stale`, not saved, capture still `ok`;
    *   a `running` row older than 30 min → `failed`;
    *   a tick after a simulated 2-day gap writes `missed` rows;
    *   a tick within grace retries a `failed` capture, which becomes `ok`
        with the new `captured_at`.

#### Phase 7: Web

**Check:** `npm run serve`, then in a browser (screenshot kept):
`/day/<today>` shows the Phase 6 capture with 4 images, the Forecast vs
Measured table with 8 measured values, and the status badge; the previous- and
next-day links open the adjacent dates; `/status` shows the last tick time.

29. **`src/web/queries.ts`** (Create). Read-only SQL, bound parameters:
    `capturesForDay(db, startIso, endIso, spotId?)` (ascending `slot_time`,
    each with snapshots, observations and the forecast row for the slot hour
    from its own run), `spotsInDb(db)`, `statusSummary(db, config, now)`,
    `bannerState(db, config, now)`. Cam streaks count only cams in the
    current config: per cam, its newest snapshots (newest first) while they are
    `offline` or `error`; a `stale` snapshot ends the run, missed
    captures do not count.
30. **`src/web/format.ts`** (Create). Compass points, knots, rounding, ages.
31. **`src/web/views/layout.ts`, `day.ts`, `status.ts`** (Create). Pages as
    under *Web pages*, with Hono's `html` template (escapes by default).
32. **`src/web/server.ts`** (Create).
    *   `createConfigState(path) → {get(): {config, error}}`: stats the file
        on each `get()`, re-parses when the mtime changes, keeps the last
        valid config on error. Spots, cams, schedule and `timezone` changes
        apply on the next request; `data_dir` and `[web]` changes need a
        restart.
    *   `createApp({configState, db, dataDir, now = () => new Date()})` with
        the routes from *Web pages*. `/images/*`: a small handler that decodes
        the path, rejects `..`, backslashes and NUL, resolves it under
        `<data_dir>/images`, checks the result is still inside, and serves
        the JPEG with `Cache-Control: public, max-age=31536000, immutable`;
        anything else → 404. `/static/style.css` and `/static/app.js` are
        read from `src/web/static/` at startup.
    *   `startServer(configPath, db)` listens on `[web].host:port`.
33. **`src/web/static/style.css`, `src/web/static/app.js`** (Create). Image
    grid: 1 column under 600 px, 2 up to 1100 px, 4 above. Badges; light and
    dark themes. `app.js` navigates to `/day/<date>` when the date input
    changes (keeping `?spot`) and when the spot selector changes.
34. **`src/cli.ts`** (Modify). Add `serve`.
35. **`test/web.test.ts`** (Create). `app.request()` on a seeded temporary
    database with a fixed `now`. Cases: `/` redirects to today; the day page
    lists captures in ascending slot time with forecast and measured values
    and a missed line; an empty day shows the empty message; `/day/bad` and
    `/day/2026-02-30` → 400; status page flags a cam with 3 non-`ok`
    snapshots in a row, but not a cam removed from the config; the banner
    shows for a 31-minute-old tick and for a `failed` capture, not for a
    `partial` one; `/images/..%2farchive.db` and `/images/%2e%2e%2farchive.db`
    → 404; an existing image → 200 with the immutable header;
    `createConfigState` keeps the old config and reports the error after an
    invalid edit.

#### Phase 8: launchd

**Check:** `deploy/install.sh` loads both jobs (`launchctl print
gui/$UID/nl.surfarchive.tick` shows them), a tick runs at the next 10-minute
mark and writes to `logs/tick.log`, and `deploy/uninstall.sh` removes them.

36. **`deploy/launchd/nl.surfarchive.tick.plist.template`** (Create). `Label`
    `nl.surfarchive.tick`; `ProgramArguments` `@NODE@`,
    `--disable-warning=ExperimentalWarning`, `@PROJECT@/src/cli.ts`, `tick`;
    `WorkingDirectory` `@PROJECT@`; `StartCalendarInterval`: six dicts,
    `Minute` 0, 10, 20, 30, 40, 50; `StandardOutPath` and `StandardErrorPath`
    `@PROJECT@/logs/tick.log`; no `RunAtLoad`.
37. **`deploy/launchd/nl.surfarchive.web.plist.template`** (Create). `Label`
    `nl.surfarchive.web`; `ProgramArguments` as above with `serve`;
    `WorkingDirectory`; `RunAtLoad` and `KeepAlive` true; `ThrottleInterval`
    30; both output paths `@PROJECT@/logs/web.log`.
38. **`deploy/install.sh`** (Create). Bash, `set -euo pipefail`.
    1.  Node: `$NODE` if set, else `/opt/homebrew/opt/node@24/bin/node` if
        present, else `node` on PATH; abort unless it reports major version
        24. `npm` is the one next to that node.
    2.  `npm ci --omit=dev` (skipped with `SKIP_NPM=1`, for the development
        Mac, where dev dependencies must stay); `mkdir -p logs`; validate the
        config by running `cli.ts slots` (abort on exit 1).
    3.  Render both templates (`sed` on `@NODE@` and `@PROJECT@`) into
        `~/Library/LaunchAgents/`; for each, `launchctl bootout gui/$UID/<label>
        2>/dev/null || true`, then `launchctl bootstrap gui/$UID <plist>`.
39. **`deploy/uninstall.sh`** (Create). `bootout … || true` and removes the two
    plists. Data and logs are kept.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck`. There is no build output.
*   **Unit Tests**: `npm test` (every `test/**/*.test.ts`).
*   **Static Analysis & Linting**: the type checker in strict mode with
    `erasableSyntaxOnly` and `verbatimModuleSyntax`. There is no separate
    linter.
*   **Test Coverage Requirement**: every case listed above. No numeric target.
*   **E2E/Integration** (development Mac): the per-phase checks, plus: with the
    network off, a manual capture is `failed` and the banner appears; with the
    network back, a second manual capture is `ok` or `partial`.
*   **Deployment** (Mac mini, with the owner): captures appear at every slot
    `npm run cli -- slots --date <day>` prints for a full day; both jobs come
    back after a reboot; the page loads from a phone on home Wi-Fi and over
    mobile data through Tailscale.

--------------------------------------------------------------------------------

*Drafted with the Elephant-Goldfish Model (EGM) design-review method.*
