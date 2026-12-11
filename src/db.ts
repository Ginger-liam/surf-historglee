// SQLite storage (design: "Storage"). node:sqlite is synchronous; all SQL uses bound parameters.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import type { ForecastResult } from "./sources/openmeteo.ts";
import { FORECAST_COLUMNS } from "./sources/openmeteo.ts";
import type { ObservationResult } from "./sources/rws.ts";

export const SCHEMA_VERSION = 1;

const SCHEMA_V1 = `
CREATE TABLE captures (
  id          INTEGER PRIMARY KEY,
  spot_id     TEXT NOT NULL,
  spot_name   TEXT NOT NULL,
  slot_time   TEXT NOT NULL,
  captured_at TEXT,
  status      TEXT NOT NULL CHECK (status IN ('running','ok','partial','failed','missed')),
  manual      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (spot_id, slot_time)
);
CREATE INDEX captures_slot ON captures(slot_time);
CREATE TABLE snapshots (
  id          INTEGER PRIMARY KEY,
  capture_id  INTEGER NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
  cam_id      TEXT NOT NULL,
  cam_name    TEXT NOT NULL,
  youtube_id  TEXT NOT NULL,
  credit_url  TEXT,
  status      TEXT NOT NULL CHECK (status IN ('ok','stale','offline','error')),
  variant     TEXT,
  path        TEXT,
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
  code        TEXT NOT NULL,
  param       TEXT NOT NULL,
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
  model         TEXT NOT NULL,
  marine_grid   TEXT, weather_grid TEXT,
  raw_marine    BLOB, raw_weather BLOB,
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
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export type CaptureStatus = "running" | "ok" | "partial" | "failed" | "missed";
export type SnapshotStatus = "ok" | "stale" | "offline" | "error";
export type EventLevel = "info" | "warn" | "error";

export interface SnapshotRow {
  camId: string;
  camName: string;
  youtubeId: string;
  creditUrl: string | null;
  status: SnapshotStatus;
  variant: string | null;
  path: string | null;
  bytes: number | null;
  sha256: string | null;
  error: string | null;
}

export interface CaptureResults {
  snapshots: SnapshotRow[];
  observations: ObservationResult[];
  forecast: ForecastResult;
  fetchedAt: string;
}

export interface CaptureInfo { id: number; status: CaptureStatus; manual: boolean }

export class Db {
  readonly sql: DatabaseSync;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.sql = new DatabaseSync(file);
    this.sql.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  private migrate(): void {
    this.sql.exec("BEGIN IMMEDIATE");
    try {
      const { user_version } = this.sql.prepare("PRAGMA user_version").get() as { user_version: number };
      if (user_version > SCHEMA_VERSION) throw new Error(`database schema ${user_version} is newer than this code (${SCHEMA_VERSION})`);
      if (user_version < 1) this.sql.exec(SCHEMA_V1);
      this.sql.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      this.sql.exec("COMMIT");
    } catch (err) {
      this.sql.exec("ROLLBACK");
      throw err;
    }
  }

  close(): void {
    this.sql.close();
  }

  private transaction<T>(fn: () => T): T {
    this.sql.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.sql.exec("COMMIT");
      return out;
    } catch (err) {
      this.sql.exec("ROLLBACK");
      throw err;
    }
  }

  /** Insert a `running` capture; null if the slot already has a row. */
  claimSlot(spotId: string, spotName: string, slotIso: string, nowIso: string, manual: boolean): number | null {
    const r = this.sql
      .prepare("INSERT OR IGNORE INTO captures (spot_id, spot_name, slot_time, captured_at, status, manual) VALUES (?, ?, ?, ?, 'running', ?)")
      .run(spotId, spotName, slotIso, nowIso, manual ? 1 : 0);
    return r.changes === 1 ? Number(r.lastInsertRowid) : null;
  }

  /** Take over a `failed` capture for a retry; false if another process got there first. */
  claimRetry(id: number, nowIso: string): boolean {
    return this.transaction(() => {
      const r = this.sql.prepare("UPDATE captures SET status = 'running', captured_at = ? WHERE id = ? AND status = 'failed'").run(nowIso, id);
      if (r.changes !== 1) return false;
      for (const t of ["snapshots", "observations", "forecast_runs"]) this.sql.prepare(`DELETE FROM ${t} WHERE capture_id = ?`).run(id);
      return true;
    });
  }

  insertMissed(spotId: string, spotName: string, slotIso: string): boolean {
    const r = this.sql
      .prepare("INSERT OR IGNORE INTO captures (spot_id, spot_name, slot_time, captured_at, status, manual) VALUES (?, ?, ?, NULL, 'missed', 0)")
      .run(spotId, spotName, slotIso);
    return r.changes === 1;
  }

  setStatus(id: number, status: CaptureStatus): void {
    this.sql.prepare("UPDATE captures SET status = ? WHERE id = ?").run(status, id);
  }

  finishCapture(id: number, status: CaptureStatus, results: CaptureResults): void {
    this.transaction(() => {
      const snap = this.sql.prepare(
        "INSERT INTO snapshots (capture_id, cam_id, cam_name, youtube_id, credit_url, status, variant, path, bytes, sha256, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const s of results.snapshots) {
        snap.run(id, s.camId, s.camName, s.youtubeId, s.creditUrl, s.status, s.variant, s.path, s.bytes, s.sha256, s.error);
      }
      const obs = this.sql.prepare(
        "INSERT INTO observations (capture_id, station, code, param, value, unit, raw_value, raw_unit, observed_at, stale, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const o of results.observations) {
        obs.run(id, o.station, o.code, o.param, o.value, o.unit, o.rawValue, o.rawUnit, o.observedAt, o.stale ? 1 : 0, o.error);
      }
      const f = results.forecast;
      const gz = (s: string | null) => (s === null ? null : gzipSync(s));
      const run = this.sql
        .prepare(
          "INSERT INTO forecast_runs (capture_id, fetched_at, model, marine_grid, weather_grid, raw_marine, raw_weather, status, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(id, results.fetchedAt, f.model, f.marineGrid, f.weatherGrid, gz(f.rawMarine), gz(f.rawWeather), f.status, f.error);
      const runId = Number(run.lastInsertRowid);
      const hour = this.sql.prepare(
        `INSERT INTO forecast_hours (run_id, valid_time, ${FORECAST_COLUMNS.join(", ")}) VALUES (?, ?, ${FORECAST_COLUMNS.map(() => "?").join(", ")})`,
      );
      for (const h of f.hours) hour.run(runId, h.valid_time, ...FORECAST_COLUMNS.map((c) => h[c]));
      this.sql.prepare("UPDATE captures SET status = ? WHERE id = ?").run(status, id);
    });
  }

  /** Mark captures stuck in `running` since before `olderThanIso` as failed. Returns how many. */
  failInterrupted(olderThanIso: string): number {
    return Number(this.sql.prepare("UPDATE captures SET status = 'failed' WHERE status = 'running' AND captured_at < ?").run(olderThanIso).changes);
  }

  addEvent(level: EventLevel, spotId: string | null, source: string, message: string, atIso = new Date().toISOString()): void {
    this.sql.prepare("INSERT INTO events (at, level, spot_id, source, message) VALUES (?, ?, ?, ?, ?)").run(atIso.replace(/\.\d{3}Z$/, "Z"), level, spotId, source, message);
  }

  getMeta(key: string): string | null {
    const row = this.sql.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.sql.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  captureInfo(spotId: string, slotIso: string): CaptureInfo | null {
    const row = this.sql.prepare("SELECT id, status, manual FROM captures WHERE spot_id = ? AND slot_time = ?").get(spotId, slotIso) as
      | { id: number; status: CaptureStatus; manual: number }
      | undefined;
    return row ? { id: row.id, status: row.status, manual: row.manual === 1 } : null;
  }

  lastImageSha(camId: string): string | null {
    const row = this.sql.prepare("SELECT sha256 FROM snapshots WHERE cam_id = ? AND sha256 IS NOT NULL ORDER BY id DESC LIMIT 1").get(camId) as
      | { sha256: string }
      | undefined;
    return row?.sha256 ?? null;
  }

  /** When this cam first returned this image (`captured_at` of the earliest snapshot with that hash). */
  firstSeenSha(camId: string, sha256: string): string | null {
    const row = this.sql
      .prepare("SELECT min(c.captured_at) AS t FROM snapshots s JOIN captures c ON c.id = s.capture_id WHERE s.cam_id = ? AND s.sha256 = ?")
      .get(camId, sha256) as { t: string | null } | undefined;
    return row?.t ?? null;
  }
}

export function openDb(file: string): Db {
  return new Db(file);
}
