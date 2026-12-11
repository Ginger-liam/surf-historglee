# Stage 7: Critic Review

Target: `docs/designs/surf-archive.md` FeatureRange 1-687. GoldfishContext: `CLAUDE.md`.
Reviewers (fresh context, parallel, uninterrupted single pass): `egm-design` and `egm-structural` (feature-spec-standard), and `egm-style`.

## egm-design: REVISE (0 Blocker, 9 Major, 8 Nit)
- **M1: No Risks & Mitigations section.** Unnamed risks: undocumented endpoints (i.ytimg, RWS already moved once), `best_match` model churn, a single disk with no backups, disk full, experimental Node features, and no way to notice when the whole machine is down.
- **M2:** Alternative A's rejection rests on an unlinked owner decision. Weigh Go's single binary against Node's runtime install on technical grounds.
- **M3:** Missed slots are evaluated only for today. Overnight or multi-day outages leave no rows, which contradicts the gap-visibility goal. Backfill across dates.
- **M4:** False "missed" rows after adding a spot, changing the interval, or a mid-day first install. Only mark slots after the spot's first-seen time.
- **M5:** The banner will be on almost permanently (one dead sensor makes every capture partial). Tier it: system faults vs source degradation. Base `/healthz` on system faults.
- **M6:** LaunchAgents need a login session, and FileVault blocks auto-login, so the system is down after a power cut. LaunchDaemon vs LaunchAgent is not evaluated, and there is no remote-access alternatives entry.
- **M7:** The thumbnail fetch is not analysed against YouTube's automated-access clause, and the endpoint is undocumented.
- **M8:** Experimental Node features plus Homebrew `node` (which follows the current release) can silently upgrade. Pin `node@24`; show the Node version on the status page.
- **M9:** A removed spot's history loses its name and cannot be selected. Copy `spot_name` into captures; build the selector from the DB.
- Nits:
  - The whole-hour forecast claim is false for non-hourly anchors.
  - Storage numbers disagree.
  - The model and run-time source under `best_match` is unbacked.
  - Streaks and stale-hash checks are keyed on `cam_id` without `spot_id`.
  - The config-reload contradiction, and the invalid config on reload/startup could crash-loop the server.
  - `StartInterval` wake behaviour is unverified.
  - The forecast point is not at the buoy.
  - `Fp=0` divides by zero; a manual capture can take over a slot; input validation is unstated; Tailscale is not in Open Questions; orphan H3s.

## egm-structural: REVISE (1 Blocker, 4 Major, 6 Nit)
- **Blocker:** Alternative A's "the owner chose TypeScript" is an unlinked attribution (Alternatives Rule).
- **Major:**
  - The Risks & Mitigations H2 is missing.
  - The "Additional Resources" and "Future Improvements" H3s nest under the NFR section.
  - The table inside a list ends the list, and the following indented paragraph renders as a code block (Web pages; also the RWS table).
  - Storage figures disagree.
  - Terms and API resources are not linked.
- **Nits:**
  - The "Rejected by author:" label is redundant.
  - A solution paragraph sits inside The Problem.
  - The config-reload contradiction.
  - Table padding.
  - Inconsistent horizontal rules.

## egm-style: Revise (0 Blocker, 10 Major, 14 Nit)
- **Major:**
  - Storage figures disagree in 4 places.
  - The "~6,000 runs" figure.
  - The Configuration paragraph contradicts itself.
  - The Problem overclaims ("only shown live", "nobody keeps", "memory is poor").
  - "At most ~5 min old" is unproven (the cache max-age is not the regeneration rate).
  - "Retries never duplicate" describes non-existent retries.
  - "A few seconds" is unmeasured; the worst case is about 40 s and 13 requests.
  - The YouTube terms are implied, not checked.
  - Experimental Node features are presented as stable.
  - The code-block formatting bug.
- **Nits:**
  - "self-building" is vague.
  - The "Solution in one paragraph" label.
  - Goals that cannot be measured.
  - The 60 should be written as `grace_minutes`.
  - The streak wording is inconsistent.
  - The `scheveningen` row has no distance.
  - "Never crosses midnight" is too absolute.
  - Filler wording ("where possible", "nonsense").
  - The missed-slot cause is guessed.
  - The footer's model credit is static.
  - The rejection wording is subjective and Alternative E's "cover everything" overclaims.
  - The `..` path claim is not tested, and the "never deleted" claim is too broad.
  - Mixed voice ("you" vs "the owner").
