# Stage 5: Initial Zoom Out Review

Target: `docs/designs/surf-archive.md` (full file, 1-1071). GoldfishContext: `CLAUDE.md`.
Reviewers (fresh context, run in parallel): `egm-zoom-out` (zoom-out-standard) and `egm-inventive-catalyst` (Mode: REVIEW).

## egm-zoom-out: verdict REVISE (0 Blocker, 4 Major, 9 Nit)

Context is sufficient. The architecture is minimal and matches the brief. Greenfield, so there is nothing in the repo to reuse.

- **Major 1: The runtime is a short-lived Node line installed through a channel that does not track it.**
  - Node 22 leaves maintenance on 2027-04-30.
  - Homebrew `node` follows the newest major release, and its symlinked path means `brew upgrade` silently moves the launchd jobs to a new version.
  - The `.nvmrc` 22, `engines >=22.18` and Homebrew Current pins disagree.
  - Fix: pin one LTS line (for example Node 24 via `node@24` with its keg path) everywhere.
- **Major 2: The tick lock file is a third concurrency guard that is not needed.** launchd never runs two instances of a job, the `UNIQUE(spot_id, slot_time)` key blocks duplicates, and the `running`→`failed` sweep covers killed processes. Fix: drop `lock.ts`.
- **Major 3: The `sips` thumbnail and image-size pipeline can go.** The variant already gives the size (1280×720 or 480×360). Thumbnails aren't needed at 12-24 images of about 70 KB per day; serve the originals with `loading="lazy"`, or fetch `mqdefault_live.jpg`. Fix: remove the `thumbs/` tree, the width/height/thumb_path columns and the `sips` test.
- **Major 4: The implementation plan is at function-signature level**, with helper inventories, version pins and tsconfig flags. Combined with the rule "keep the design in step with the code", that becomes a maintenance burden. Fix: keep modules, responsibilities, boundary contracts and tests; drop helper signatures, pins and flags.
- **Nit 1:** The DST gap and fold handling covers impossible cases, because the daylight filter always removes 02:00-03:00. Bound the margin and keep the conversion minimal.
- **Nit 2:** `/healthz` has no consumer (notifications are a non-goal).
- **Nit 3:** The web server's config reload uses mtime plus a throttle; parsing on each request is simpler. The behaviour on an invalid config is undefined.
- **Nit 4:** `anchor` and `daylight_margin_minutes` go beyond what the brief asks.
- **Nit 5:** Missed slots are recorded only for today, so outages of several days leave unexplained gaps.
- **Nit 6:** The banner may be on nearly all the time: a single stale or partial capture triggers it for 24 hours. Limit it to tick age, failed/missed captures and failure streaks.
- **Nit 7:** The numbers disagree: 0.4 vs 0.5 GB/year, and "~6,000 runs" should be about 1,500.
- **Nit 8:** Removing a spot leaves old captures without a display name.
- **Nit 9:** The Problem implies reliability analysis, but v1 shows only the zero-lead forecast. Tailscale and Homebrew installs are not listed among the approvals.

False compromise: none detected.

## egm-inventive-catalyst

Areas checked and found balanced: the 10-minute polling tick, the stateless tick with the database as the only state, images on disk, per-source isolation, and storing identical forecast runs.

- **Major 1: A passing failure becomes a permanent gap.** A capture is closed once. On wake, the tick often runs before Wi-Fi is back, every request fails, and the slot is final as `failed` while up to 50 minutes of grace remain unused. Fix: on later ticks within grace, retry components that are not `ok`, and finalise when everything is ok or grace has expired. Optionally skip the tick if a connectivity check fails.
- **Major 2: The measurement is tied to the one-time capture.** The value stored is the newest available, about 30-40 minutes before the slot, which works against the brief's "same moment" goal. Rijkswaterstaat keeps its series, so a later tick could backfill the value measured at the slot via `OphalenWaarnemingen` with a time window. This also removes the artificial `stale`→`partial` banners.
- **Nit 3:** For stream restarts, add an optional per-cam `channel` and resolve its `/live` ID when the cam is offline. This fetches youtube.com pages, which is grey under YouTube's terms and needs the owner's decision.

Result: false compromise detected (Major 1 and 2 share a root cause: the capture is closed at capture time for sources whose data stays available for different lengths of time).
