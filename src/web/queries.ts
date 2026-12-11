// Read-only queries for the web pages. Bound parameters only.
import type { Config } from "../config.ts";
import type { CaptureStatus, Db, SnapshotStatus } from "../db.ts";
import { slotsForDay } from "../schedule.ts";
import type { ForecastColumn } from "../sources/openmeteo.ts";
import { addDays, localDate, toIso } from "../time.ts";

export interface SnapshotView {
  cam_id: string; cam_name: string; credit_url: string | null; status: SnapshotStatus;
  variant: string | null; path: string | null; error: string | null;
}
export interface ObservationView {
  station: string; code: string; param: string; value: number | null; unit: string | null;
  observed_at: string | null; stale: number; error: string | null;
}
export interface ForecastView {
  fetched_at: string; model: string; marine_grid: string | null; weather_grid: string | null;
  status: string; error: string | null; hour: (Record<ForecastColumn, number | null> & { valid_time: string }) | null;
}
export interface CaptureView {
  id: number; spot_id: string; spot_name: string; slot_time: string; captured_at: string | null;
  status: CaptureStatus; manual: number;
  snapshots: SnapshotView[]; observations: ObservationView[]; forecast: ForecastView | null;
}

const rows = <T>(db: Db, sql: string, ...params: (string | number | null)[]) => db.sql.prepare(sql).all(...params) as unknown as T[];
const one = <T>(db: Db, sql: string, ...params: (string | number | null)[]) => db.sql.prepare(sql).get(...params) as unknown as T | undefined;

const roundHour = (iso: string) => toIso(Math.round(Date.parse(iso) / 3_600_000) * 3_600_000);

export function capturesForDay(db: Db, startIso: string, endIso: string, spotId?: string): CaptureView[] {
  const caps = spotId
    ? rows<CaptureView>(db, "SELECT * FROM captures WHERE slot_time >= ? AND slot_time < ? AND spot_id = ? ORDER BY slot_time, spot_id", startIso, endIso, spotId)
    : rows<CaptureView>(db, "SELECT * FROM captures WHERE slot_time >= ? AND slot_time < ? ORDER BY slot_time, spot_id", startIso, endIso);
  return caps.map((c) => {
    const snapshots = rows<SnapshotView>(db, "SELECT cam_id, cam_name, credit_url, status, variant, path, error FROM snapshots WHERE capture_id = ? ORDER BY id", c.id);
    const observations = rows<ObservationView>(db, "SELECT station, code, param, value, unit, observed_at, stale, error FROM observations WHERE capture_id = ? ORDER BY id", c.id);
    const run = one<Omit<ForecastView, "hour"> & { id: number }>(
      db, "SELECT id, fetched_at, model, marine_grid, weather_grid, status, error FROM forecast_runs WHERE capture_id = ?", c.id,
    );
    let forecast: ForecastView | null = null;
    if (run) {
      const hour = one<ForecastView["hour"]>(db, "SELECT * FROM forecast_hours WHERE run_id = ? AND valid_time = ?", run.id, roundHour(c.slot_time)) ?? null;
      const { id: _id, ...rest } = run;
      forecast = { ...rest, hour };
    }
    return { ...c, snapshots, observations, forecast };
  });
}

export function spotsInDb(db: Db): { id: string; name: string }[] {
  return rows(db, "SELECT spot_id AS id, max(spot_name) AS name FROM captures GROUP BY spot_id ORDER BY spot_id");
}

/**
 * Consecutive captures (newest first) in which this cam failed (`offline` or `error`).
 * A frozen (`stale`) preview ends the streak: the stream ID works, YouTube just isn't
 * updating the picture, and those captures are skipped on purpose.
 */
export function camStreak(db: Db, camId: string): number {
  const statuses = rows<{ status: string }>(db, "SELECT status FROM snapshots WHERE cam_id = ? ORDER BY id DESC LIMIT 50", camId);
  let n = 0;
  for (const s of statuses) {
    if (s.status !== "offline" && s.status !== "error") break;
    n++;
  }
  return n;
}

export const STREAK_FLAG = 3;
export const TICK_LATE_MINUTES = 30;

/** Reasons to show the warning banner; empty when all is well. Only configured cams count. */
export function bannerState(db: Db, config: Config, now: Date): string[] {
  const reasons: string[] = [];
  const last = db.getMeta("last_tick_at");
  if (!last) reasons.push("The scheduler has not run yet.");
  else if (now.getTime() - Date.parse(last) > TICK_LATE_MINUTES * 60_000) reasons.push(`The last scheduler run was at ${last}, more than ${TICK_LATE_MINUTES} minutes ago.`);
  const since = toIso(now.getTime() - 24 * 3_600_000);
  const bad = one<{ n: number }>(db, "SELECT count(*) AS n FROM captures WHERE status IN ('failed','missed') AND slot_time >= ?", since)!.n;
  if (bad) reasons.push(`${bad} capture(s) failed or were missed in the last 24 hours.`);
  for (const spot of config.spots) {
    for (const cam of spot.cams) {
      const n = camStreak(db, cam.id);
      if (n >= STREAK_FLAG) reasons.push(`Cam ${cam.name} (${spot.name}) has failed for ${n} captures in a row.`);
    }
  }
  return reasons;
}

function lastSnapshot(db: Db, camId: string): { frozen: boolean; lastError: string | null } {
  const last = one<{ status: string; error: string | null }>(db, "SELECT status, error FROM snapshots WHERE cam_id = ? ORDER BY id DESC LIMIT 1", camId);
  return { frozen: last?.status === "stale", lastError: last?.error ?? null };
}

export interface StatusSummary {
  lastTick: string | null;
  spots: { id: string; name: string; nextSlot: string | null; lastCapture: { slot_time: string; status: string } | null }[];
  cams: { spot: string; id: string; name: string; youtube_id: string; lastImage: string | null; streak: number; frozen: boolean; lastError: string | null }[];
  params: { station: string; code: string; value: number | null; unit: string | null; observed_at: string | null; lastError: string | null }[];
  lastForecast: string | null;
  missed: { spot_name: string; slot_time: string }[];
  events: { at: string; level: string; spot_id: string | null; source: string; message: string }[];
}

export function statusSummary(db: Db, config: Config, now: Date): StatusSummary {
  const today = localDate(now, config.timezone);
  const spots = config.spots.map((s) => {
    const upcoming = [today, addDays(today, 1), addDays(today, 2)]
      .flatMap((d) => slotsForDay(d, s, config.schedule, config.timezone).slots)
      .find((t) => t.getTime() > now.getTime());
    const lastCapture = one<{ slot_time: string; status: string }>(
      db, "SELECT slot_time, status FROM captures WHERE spot_id = ? AND status != 'missed' ORDER BY slot_time DESC LIMIT 1", s.id,
    ) ?? null;
    return { id: s.id, name: s.name, nextSlot: upcoming ? toIso(upcoming) : null, lastCapture };
  });
  const cams = config.spots.flatMap((s) =>
    s.cams.map((c) => ({
      spot: s.name, id: c.id, name: c.name, youtube_id: c.youtube_id,
      lastImage: one<{ t: string | null }>(db, "SELECT max(cp.captured_at) AS t FROM snapshots sn JOIN captures cp ON cp.id = sn.capture_id WHERE sn.cam_id = ? AND sn.path IS NOT NULL", c.id)!.t,
      ...lastSnapshot(db, c.id),
      streak: camStreak(db, c.id),
    })),
  );
  const params = config.spots.flatMap((s) =>
    s.observations.flatMap((o) =>
      o.params.map((code) => {
        const last = one<{ value: number; unit: string; observed_at: string }>(
          db, "SELECT value, unit, observed_at FROM observations WHERE station = ? AND code = ? AND value IS NOT NULL ORDER BY id DESC LIMIT 1", o.station, code,
        );
        const latest = one<{ error: string | null }>(db, "SELECT error FROM observations WHERE station = ? AND code = ? ORDER BY id DESC LIMIT 1", o.station, code);
        return { station: o.station, code, value: last?.value ?? null, unit: last?.unit ?? null, observed_at: last?.observed_at ?? null, lastError: latest?.error ?? null };
      }),
    ),
  );
  return {
    lastTick: db.getMeta("last_tick_at"),
    spots,
    cams,
    params,
    lastForecast: one<{ t: string | null }>(db, "SELECT max(fetched_at) AS t FROM forecast_runs WHERE status != 'error'")!.t,
    missed: rows(db, "SELECT spot_name, slot_time FROM captures WHERE status = 'missed' AND slot_time >= ? ORDER BY slot_time DESC", toIso(now.getTime() - 7 * 86_400_000)),
    events: rows(db, "SELECT at, level, spot_id, source, message FROM events ORDER BY id DESC LIMIT 50"),
  };
}
