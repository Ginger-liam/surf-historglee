// One scheduler run, called by launchd every 10 minutes (design: "Schedule", "Capture").
import { join } from "node:path";
import { projectRoot, type Config } from "./config.ts";
import { runCapture, type CaptureOutcome } from "./capture.ts";
import type { Db } from "./db.ts";
import type { FetchFn } from "./http.ts";
import { log, rotateIfLarge } from "./log.ts";
import { planTick } from "./schedule.ts";
import { localTime, toIso } from "./time.ts";

export const INTERRUPTED_AFTER_MINUTES = 30;

export interface TickReport { spot: string; slot: string; outcome: CaptureOutcome | "missed"; retry: boolean }

export async function runTick(config: Config, db: Db, now: Date, fetchFn?: FetchFn, logDir = join(projectRoot(), "logs")): Promise<TickReport[]> {
  for (const f of ["tick.log", "web.log"]) {
    try {
      rotateIfLarge(join(logDir, f));
    } catch (err) {
      log.warn(`log rotation of ${f} failed: ${String(err)}`);
    }
  }

  const interrupted = db.failInterrupted(toIso(now.getTime() - INTERRUPTED_AFTER_MINUTES * 60_000));
  if (interrupted) db.addEvent("warn", null, "tick", `${interrupted} interrupted capture(s) marked failed`, toIso(now));

  const last = db.getMeta("last_tick_at");
  const lastTickAt = last ? new Date(last) : null;
  const report: TickReport[] = [];
  const hhmm = (d: Date) => localTime(d, config.timezone);

  for (const spot of config.spots) {
    const plan = planTick({
      now, lastTickAt, spot, schedule: config.schedule, tz: config.timezone,
      capture: (slotIso) => db.captureInfo(spot.id, slotIso),
    });
    for (const slot of plan.missed) {
      if (db.insertMissed(spot.id, spot.name, toIso(slot))) {
        db.addEvent("warn", spot.id, "tick", `slot ${toIso(slot)} (${hhmm(slot)}) missed`, toIso(now));
        report.push({ spot: spot.id, slot: toIso(slot), outcome: "missed", retry: false });
      }
    }
    const jobs: { slot: Date; retryId?: number }[] = [];
    for (const slot of plan.retry) {
      const info = db.captureInfo(spot.id, toIso(slot));
      if (info) jobs.push({ slot, retryId: info.id });
    }
    if (plan.due) jobs.push({ slot: plan.due });
    for (const job of jobs) {
      try {
        const outcome = await runCapture({ config, db, spot, slot: job.slot, manual: false, now, fetchFn, retryId: job.retryId });
        report.push({ spot: spot.id, slot: toIso(job.slot), outcome, retry: job.retryId !== undefined });
      } catch (err) {
        log.error(`capture ${spot.id} ${toIso(job.slot)} crashed: ${String(err)}`);
        report.push({ spot: spot.id, slot: toIso(job.slot), outcome: "failed", retry: job.retryId !== undefined });
      }
    }
  }
  db.setMeta("last_tick_at", toIso(now));
  return report;
}
