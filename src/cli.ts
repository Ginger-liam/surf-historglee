// Command-line entry point (design: "Command-line interface").
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ConfigError, defaultConfigPath, loadConfig, type Config, type Spot } from "./config.ts";
import { runCapture } from "./capture.ts";
import { openDb } from "./db.ts";
import { slotsForDay } from "./schedule.ts";
import { runTick } from "./tick.ts";
import { fetchForecast, hourFor } from "./sources/openmeteo.ts";
import { fetchLatest } from "./sources/rws.ts";
import { fetchPreview } from "./sources/youtube.ts";
import { startServer } from "./web/server.ts";
import { isIsoDate, localDate, localTime, toIso } from "./time.ts";

const USAGE = `Usage: node src/cli.ts <command>
  tick                                one scheduler run (what launchd calls)
  capture --spot <id>                 a manual capture now
  slots [--date YYYY-MM-DD]           each spot's slots for a date
  check cams|obs|forecast [--spot <id>]  fetch from a source and print, without saving
  serve                               start the web server`;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) throw new UsageError(`--${name} needs a value`);
  return v;
}

class UsageError extends Error {}

function pickSpots(cfg: Config, id: string | undefined): Spot[] {
  if (!id) return cfg.spots;
  const spot = cfg.spots.find((s) => s.id === id);
  if (!spot) throw new UsageError(`unknown spot "${id}" (configured: ${cfg.spots.map((s) => s.id).join(", ")})`);
  return [spot];
}

function cmdSlots(cfg: Config, args: string[]): void {
  const date = flag(args, "date") ?? localDate(new Date(), cfg.timezone);
  if (!isIsoDate(date)) throw new UsageError(`--date must be YYYY-MM-DD, got "${date}"`);
  for (const spot of pickSpots(cfg, flag(args, "spot"))) {
    const { slots, sunrise, sunset } = slotsForDay(date, spot, cfg.schedule, cfg.timezone);
    const sun = sunrise && sunset ? `sunrise ${localTime(sunrise, cfg.timezone)}, sunset ${localTime(sunset, cfg.timezone)}` : "no sunrise/sunset";
    console.log(`${spot.name} on ${date} (${sun}, ${cfg.timezone}):`);
    console.log(`  ${slots.map((s) => localTime(s, cfg.timezone)).join("  ") || "(no daylight slots)"}`);
  }
}

async function cmdCheckCams(cfg: Config, spots: Spot[]): Promise<void> {
  const dir = join(cfg.data_dir, "check");
  mkdirSync(dir, { recursive: true });
  for (const spot of spots) {
    const results = await Promise.all(spot.cams.map(async (cam) => [cam, await fetchPreview(cam.youtube_id)] as const));
    for (const [cam, r] of results) {
      if (r.status === "ok") {
        const file = join(dir, `${cam.id}.jpg`);
        writeFileSync(file, r.bytes);
        console.log(`ok       ${cam.id.padEnd(32)} ${r.variant.padEnd(6)} ${String(r.bytes.length).padStart(7)} bytes → ${file}`);
      } else {
        console.log(`${r.status.padEnd(8)} ${cam.id.padEnd(32)} ${r.error}`);
      }
    }
  }
}

async function cmdCheckObs(cfg: Config, spots: Spot[]): Promise<void> {
  const now = new Date();
  for (const spot of spots) {
    const results = (await Promise.all(spot.observations.map((o) => fetchLatest(o.station, o.params, now)))).flat();
    for (const r of results) {
      const when = r.observedAt ? `${localTime(new Date(r.observedAt), cfg.timezone)} (${Math.round((now.getTime() - Date.parse(r.observedAt)) / 60000)} min ago)` : "";
      const value = r.value === null ? "–" : `${r.value} ${r.unit}`;
      console.log(`${(r.error ? "error" : r.stale ? "stale" : "ok").padEnd(6)} ${r.station.padEnd(16)} ${r.code.padEnd(8)} ${r.param.padEnd(18)} ${value.padEnd(14)} ${r.error ?? when}`);
    }
  }
}

async function cmdCheckForecast(cfg: Config, spots: Spot[]): Promise<void> {
  for (const spot of spots) {
    const r = await fetchForecast(spot.lat, spot.lon);
    console.log(`${spot.name}: ${r.status}, ${r.hours.length} hourly rows, model ${r.model}, marine grid ${r.marineGrid}, weather grid ${r.weatherGrid}${r.error ? `, error: ${r.error}` : ""}`);
    const next = hourFor(r.hours, new Date(Date.now() + 30 * 60000));
    if (next) console.log(`  next whole hour (${localTime(new Date(next.valid_time), cfg.timezone)}):`, next);
  }
}

function dbFor(cfg: Config) {
  return openDb(join(cfg.data_dir, "archive.db"));
}

async function cmdTick(cfg: Config): Promise<void> {
  const db = dbFor(cfg);
  try {
    const report = await runTick(cfg, db, new Date());
    console.log(`${new Date().toISOString()} INFO tick done: ${report.length ? `${report.length} slot(s) handled` : "nothing due"}`);
    for (const r of report) {
      console.log(`${new Date().toISOString()} INFO ${r.spot} ${localTime(new Date(r.slot), cfg.timezone)} ${r.retry ? "retry " : ""}${r.outcome}`);
    }
  } finally {
    db.close();
  }
}

async function cmdCapture(cfg: Config, args: string[]): Promise<void> {
  const id = flag(args, "spot");
  if (!id) throw new UsageError("capture needs --spot <id>");
  const [spot] = pickSpots(cfg, id);
  const now = new Date();
  const slot = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const db = dbFor(cfg);
  try {
    const outcome = await runCapture({ config: cfg, db, spot: spot!, slot, manual: true, now });
    const note = outcome === "skipped" ? " (this minute already has a capture)" : "";
    console.log(`${spot!.id} ${toIso(slot)} (${localTime(slot, cfg.timezone)}): ${outcome}${note}`);
  } finally {
    db.close();
  }
}

async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help") {
    console.log(USAGE);
    return command ? 0 : 1;
  }
  const cfg = loadConfig();
  switch (command) {
    case "tick":
      await cmdTick(cfg);
      return 0;
    case "capture":
      await cmdCapture(cfg, args);
      return 0;
    case "serve":
      startServer(defaultConfigPath(), dbFor(cfg));
      return new Promise<number>(() => {}); // runs until stopped
    case "slots":
      cmdSlots(cfg, args);
      return 0;
    case "check": {
      const what = args[0];
      const spots = pickSpots(cfg, flag(args, "spot"));
      if (what === "cams") await cmdCheckCams(cfg, spots);
      else if (what === "obs") await cmdCheckObs(cfg, spots);
      else if (what === "forecast") await cmdCheckForecast(cfg, spots);
      else throw new UsageError(`check needs one of: cams, obs, forecast`);
      return 0;
    }
    default:
      throw new UsageError(`unknown command "${command}"`);
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    if (err instanceof UsageError) console.error(`${err.message}\n\n${USAGE}`);
    else if (err instanceof ConfigError) console.error(err.message);
    else console.error(err);
    process.exit(1);
  },
);
