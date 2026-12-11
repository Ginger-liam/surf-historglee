# Stage 8: Intermediate Zoom Out Review

Target: `docs/designs/surf-archive.md` (full file). Context: `CLAUDE.md` and the Stage 5-7 reports. Reviewer: `egm-zoom-out` (zoom-out-standard), fresh context, auditing what the Comprehension and Critic stages added.

**Verdict: REVISE (0 Blocker, 7 Major, 7 Nit).** The core shape is sound. The roughly 60 earlier findings come down to four root causes: the wake trigger, a capture closed on its first attempt, missed slots computed for today only, and an always-on banner. Adopting every finding would over-engineer the design. The minimal set removes more than it adds.

## New finding
- **Z1 Major: `StartInterval` does NOT run a missed job on wake.** `man launchd.plist`: "If the system is asleep during the time of the next scheduled interval firing, that interval will be missed." Only `StartCalendarInterval` runs on the next wake. Fix: `StartCalendarInterval` with Minute 0,10,20,30,40,50. (The Elephant verified the man page text.)

## Adopt or merge
- **Z2 Major:** Retry captures whose status is `failed` within grace, using a conditional UPDATE as the race guard. `partial` stays final. Reject per-source retry state machines.
- **Z3 Major:** Evaluate slots in (`last_tick_at`, `now`] across dates. This covers multi-day gaps, the first install, and config changes mid-day. Reject the spot first-seen tracking.
- **Z4 Major:** The banner shows only for tick age > 30 min, a failed or missed capture in 24 h, or a cam streak ≥ 3. Partial and stale stay visible on the pages only.
- **Z5 Major:** Pin one Node LTS line everywhere, via a Homebrew versioned keg.
- **Z6 Major:** Drop the `sips` thumbnail pipeline and the `thumbs/` tree; serve originals lazily.
- **Z7 Major:** Add a short Risks list and the Open Questions approvals: the YouTube terms call for the owner, Tailscale, deployment steps, FileVault. No new mechanisms.

## Smaller adopts (Nits)
- Z8: cam IDs unique across all spots.
- Z9: drop `anchor`; interval in whole hours; "nearest hour" for manual captures.
- Z10: config reload: keep the last valid config and show the error.
- Z11: copy `spot_name` into captures; build the selector from the DB.
- Z12: fix the numbers, `Fp=0`, the IMMEDIATE migration, markdown bugs, honest wording, definitions of OW/LT/NAP.
- Z13: drop `/healthz`.
- Z14: drop version pins, tsconfig flags and helper inventories; keep boundary contracts and the data-source quirks.

## Reject or downgrade
- Catalyst M2 (backfill the slot-time measurement): v1 keeps it as a future improvement.
- Catalyst Nit 3 (channel resolver): reject.
- The structural Blocker on Alternative A: downgrade to Nit, and record the decision in CLAUDE.md.
- Design M2 (re-argue Go): reject.
- Design M6 (LaunchDaemon): reject the switch, keep the note.
- Design M4: covered by Z3.
- Zoom-out Nit 1 (DST): reject.
- Zoom-out Nit 9: soften the wording only.
- Stage 6 M9 (EGM undefined): Nit.
- Manual capture taking an hh:00 slot: state it.
- The forecast point is not at the buoy: state it.
- Style polish: optional.
