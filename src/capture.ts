// One capture for one spot and slot (design: "Capture").
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config, Spot } from "./config.ts";
import type { CaptureResults, CaptureStatus, Db, SnapshotRow } from "./db.ts";
import { errorMessage, type FetchFn } from "./http.ts";
import { fetchForecast, MODEL, type ForecastResult } from "./sources/openmeteo.ts";
import { fetchLatest, PARAMS, type ObservationResult } from "./sources/rws.ts";
import { fetchPreview, type PreviewResult } from "./sources/youtube.ts";
import { localDate, toIso } from "./time.ts";

export type CaptureOutcome = Exclude<CaptureStatus, "running" | "missed"> | "skipped";

/**
 * A `stale` (frozen) cam is skipped, not a failure: it neither counts as an image
 * nor turns the capture `partial`.
 */
export function computeStatus(r: Pick<CaptureResults, "snapshots" | "observations" | "forecast">): Exclude<CaptureStatus, "running" | "missed"> {
  const anyImage = r.snapshots.some((s) => s.status === "ok");
  const anyValue = r.observations.some((o) => o.value !== null);
  if (!anyImage && !anyValue && r.forecast.status === "error") return "failed";
  const allGood =
    r.snapshots.every((s) => s.status === "ok" || s.status === "stale") &&
    r.observations.every((o) => o.value !== null && !o.stale) &&
    r.forecast.status === "ok";
  return allGood ? "ok" : "partial";
}

/** Relative image path: images/<spot>/<YYYY>/<MM>/<DD>/<cam>_<YYYYMMDD>T<HHMM>Z.jpg (local-date folders, UTC name). */
export function imagePath(spotId: string, camId: string, at: Date, tz: string): string {
  const [y, m, d] = localDate(at, tz).split("-");
  const stamp = toIso(at).replace(/[-:]/g, "").slice(0, 13); // 20261211T1100
  return join("images", spotId, y!, m!, d!, `${camId}_${stamp}Z.jpg`);
}

function settled<T>(r: PromiseSettledResult<T>, fallback: (error: string) => T): T {
  return r.status === "fulfilled" ? r.value : fallback(errorMessage(r.reason));
}

export async function runCapture(args: {
  config: Config;
  db: Db;
  spot: Spot;
  slot: Date;
  manual: boolean;
  now: Date;
  fetchFn?: FetchFn;
  retryId?: number;
}): Promise<CaptureOutcome> {
  const { config, db, spot, slot, manual, now, retryId } = args;
  const fetchFn = args.fetchFn ?? fetch;
  const nowIso = toIso(now);
  const slotIso = toIso(slot);

  const id = retryId !== undefined ? (db.claimRetry(retryId, nowIso) ? retryId : null) : db.claimSlot(spot.id, spot.name, slotIso, nowIso, manual);
  if (id === null) return "skipped";

  try {
    const [previews, observationSets, forecastSet] = await Promise.all([
      Promise.allSettled(spot.cams.map((cam) => fetchPreview(cam.youtube_id, fetchFn))),
      Promise.allSettled(spot.observations.map((o) => fetchLatest(o.station, o.params, now, fetchFn))),
      Promise.allSettled([fetchForecast(spot.lat, spot.lon, fetchFn)]),
    ]);

    const snapshots: SnapshotRow[] = spot.cams.map((cam, i) => {
      const r = settled<PreviewResult>(previews[i]!, (error) => ({ status: "error", error }));
      const base = { camId: cam.id, camName: cam.name, youtubeId: cam.youtube_id, creditUrl: cam.credit_url ?? null };
      if (r.status !== "ok") return { ...base, status: r.status, variant: null, path: null, bytes: null, sha256: null, error: r.error };
      const sha256 = createHash("sha256").update(r.bytes).digest("hex");
      if (db.lastImageSha(cam.id) === sha256) {
        // Frozen preview: YouTube keeps serving an old frame. Record it, but don't store the picture.
        const since = db.firstSeenSha(cam.id, sha256);
        return {
          ...base, status: "stale", variant: r.variant, path: null, bytes: null, sha256,
          error: `preview frozen${since ? ` since ${since}` : ""}: not saved`,
        };
      }
      const rel = imagePath(spot.id, cam.id, now, config.timezone);
      try {
        const abs = join(config.data_dir, rel);
        mkdirSync(join(abs, ".."), { recursive: true });
        writeFileSync(abs, r.bytes);
      } catch (err) {
        return { ...base, status: "error", variant: r.variant, path: null, bytes: null, sha256: null, error: `saving image: ${errorMessage(err)}` };
      }
      return { ...base, status: "ok", variant: r.variant, path: rel, bytes: r.bytes.length, sha256, error: null };
    });

    const observations: ObservationResult[] = spot.observations.flatMap((o, i) =>
      settled<ObservationResult[]>(observationSets[i]!, (error) =>
        o.params.map((code) => ({
          station: o.station, code, param: PARAMS[code].param, value: null, unit: PARAMS[code].unit,
          rawValue: null, rawUnit: null, observedAt: null, stale: false, error,
        })),
      ),
    );

    const forecast = settled<ForecastResult>(forecastSet[0]!, (error) => ({
      status: "error", hours: [], rawMarine: null, rawWeather: null, model: MODEL, marineGrid: null, weatherGrid: null, error,
    }));

    const results: CaptureResults = { snapshots, observations, forecast, fetchedAt: nowIso };
    const status = computeStatus(results);
    db.finishCapture(id, status, results);

    for (const s of snapshots) if (s.status === "offline" || s.status === "error") db.addEvent("warn", spot.id, `youtube:${s.camId}`, `${s.status}: ${s.error}`, nowIso);
    for (const o of observations) {
      if (o.error) db.addEvent("warn", spot.id, `rws:${o.station}`, `${o.code}: ${o.error}`, nowIso);
      else if (o.stale) db.addEvent("warn", spot.id, `rws:${o.station}`, `${o.code}: value from ${o.observedAt} is stale`, nowIso);
    }
    if (forecast.error) db.addEvent("warn", spot.id, "openmeteo", forecast.error, nowIso);
    return status;
  } catch (err) {
    db.setStatus(id, "failed");
    db.addEvent("error", spot.id, "capture", `capture ${slotIso} crashed: ${errorMessage(err)}`, nowIso);
    throw err;
  }
}
