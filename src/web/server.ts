// Web server (design: "Web pages").
import { readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { ConfigError, loadConfig, projectRoot, type Config } from "../config.ts";
import type { Db } from "../db.ts";
import { log } from "../log.ts";
import { addDays, isIsoDate, localDate, localDayBoundsUtc } from "../time.ts";
import { bannerState, capturesForDay, spotsInDb, statusSummary } from "./queries.ts";
import { dayView } from "./views/day.ts";
import { layout } from "./views/layout.ts";
import { statusView } from "./views/status.ts";

export interface ConfigState { get(): { config: Config; error: string | null } }

/** Re-reads the config when its modification time changes; keeps the last valid one on error. Throws if the first load fails. */
export function createConfigState(path: string): ConfigState {
  let config = loadConfig(path);
  let error: string | null = null;
  let mtime = statSync(path).mtimeMs;
  return {
    get() {
      try {
        const m = statSync(path).mtimeMs;
        if (m !== mtime) {
          mtime = m;
          try {
            config = loadConfig(path);
            error = null;
          } catch (err) {
            error = err instanceof ConfigError ? err.message : String(err);
            log.warn(`config reload failed: ${error}`);
          }
        }
      } catch (err) {
        error = `cannot read ${path}: ${String(err)}`;
      }
      return { config, error };
    },
  };
}

const STATIC: Record<string, string> = { "style.css": "text/css; charset=utf-8", "app.js": "text/javascript; charset=utf-8" };

export function createApp(opts: { configState: ConfigState; db: Db; dataDir: string; now?: () => Date }) {
  const { configState, db } = opts;
  const now = opts.now ?? (() => new Date());
  const imagesRoot = resolve(opts.dataDir, "images");
  const staticFiles = new Map(Object.keys(STATIC).map((f) => [f, readFileSync(join(projectRoot(), "src", "web", "static", f))]));
  const app = new Hono();

  const page = (title: string, body: Parameters<typeof layout>[0]["body"]) => {
    const { config, error } = configState.get();
    return layout({ title, body, banner: bannerState(db, config, now()), configError: error });
  };

  app.get("/", (c) => c.redirect(`/day/${localDate(now(), configState.get().config.timezone)}`));

  app.get("/day/:date", (c) => {
    const date = c.req.param("date");
    if (!isIsoDate(date)) return c.text("Bad date: use YYYY-MM-DD", 400);
    const { config } = configState.get();
    const tz = config.timezone;
    const spot = c.req.query("spot") || undefined;
    const [start, end] = localDayBoundsUtc(date, tz);
    const known = new Map<string, string>();
    for (const s of config.spots) known.set(s.id, s.name);
    for (const s of spotsInDb(db)) if (!known.has(s.id)) known.set(s.id, s.name);
    const body = dayView({
      date, prev: addDays(date, -1), next: addDays(date, 1), today: localDate(now(), tz), tz,
      spots: [...known].map(([id, name]) => ({ id, name })), spot,
      captures: capturesForDay(db, start.toISOString().replace(/\.\d{3}Z$/, "Z"), end.toISOString().replace(/\.\d{3}Z$/, "Z"), spot),
    });
    return c.html(page(date, body));
  });

  app.get("/status", (c) => {
    const { config, error } = configState.get();
    return c.html(page("Status", statusView(statusSummary(db, config, now()), { now: now(), tz: config.timezone, configError: error })));
  });

  app.get("/images/*", (c) => {
    const notFound = () => c.text("Not found", 404);
    const rawPath = new URL(c.req.url).pathname.slice("/images/".length);
    let rel: string;
    try {
      rel = decodeURIComponent(rawPath);
    } catch {
      return notFound();
    }
    if (!rel.endsWith(".jpg") || rel.includes("\0") || rel.includes("\\") || rel.split("/").some((p) => p === ".." || p === "." || p === "")) return notFound();
    const file = resolve(imagesRoot, rel);
    if (!file.startsWith(imagesRoot + sep)) return notFound();
    let body: Buffer;
    try {
      if (!statSync(file).isFile()) return notFound();
      body = readFileSync(file);
    } catch {
      return notFound();
    }
    return c.body(new Uint8Array(body), 200, { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" });
  });

  app.get("/static/:file", (c) => {
    const name = c.req.param("file");
    const body = staticFiles.get(name);
    if (!body) return c.text("Not found", 404);
    return c.body(new Uint8Array(body), 200, { "Content-Type": STATIC[name]!, "Cache-Control": "public, max-age=3600" });
  });

  app.notFound((c) => c.text("Not found", 404));
  app.onError((err, c) => {
    log.error(`${c.req.method} ${c.req.path}: ${err.stack ?? String(err)}`);
    return c.text("Internal error", 500);
  });
  return app;
}

export function startServer(configPath: string, db: Db): void {
  const configState = createConfigState(configPath);
  const { config } = configState.get();
  const app = createApp({ configState, db, dataDir: config.data_dir });
  serve({ fetch: app.fetch, hostname: config.web.host, port: config.web.port }, (info) => {
    log.info(`listening on http://${config.web.host}:${info.port} (data in ${config.data_dir})`);
  });
}
