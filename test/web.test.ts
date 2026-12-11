import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCapture } from "../src/capture.ts";
import { openDb } from "../src/db.ts";
import { compass, wind } from "../src/web/format.ts";
import { createApp, createConfigState } from "../src/web/server.ts";
import { fakeNet, fixtureConfigText } from "./helpers.ts";

const NOW = new Date("2026-12-11T14:20:00Z"); // 15:20 local

async function setup(opts: { lastTick?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "surf-archive-web-"));
  const configPath = join(dir, "config.toml");
  writeFileSync(configPath, fixtureConfigText());
  const configState = createConfigState(configPath);
  const { config } = configState.get();
  const db = openDb(join(config.data_dir, "archive.db"));
  const net = fakeNet(() => NOW);
  const spot = config.spots[0]!;
  const cap = (iso: string) => runCapture({ config, db, spot, slot: new Date(iso), manual: false, now: new Date(new Date(iso).getTime() + 20_000), fetchFn: net });
  db.setMeta("last_tick_at", opts.lastTick ?? "2026-12-11T14:10:00Z");
  const app = createApp({ configState, db, dataDir: config.data_dir, now: () => NOW });
  const get = async (path: string) => {
    const res = await app.request(path);
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  return { dir, configPath, configState, config, db, net, cap, app, get };
}

test("/ redirects to today's page in the configured timezone", async () => {
  const { app } = await setup();
  const res = await app.request("/");
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/day/2026-12-11");
});

test("day page lists captures in slot order with forecast, measured values and a missed line", async () => {
  const { cap, db, get } = await setup();
  await cap("2026-12-11T14:00:00Z");
  db.insertMissed("scheveningen", "Scheveningen", "2026-12-11T11:00:00Z");
  await cap("2026-12-11T08:00:00Z");
  const { status, text } = await get("/day/2026-12-11");
  assert.equal(status, 200);
  const i09 = text.indexOf("<h2>09:00"), i12 = text.indexOf("12:00 · missed"), i15 = text.indexOf("<h2>15:00");
  assert.ok(i09 > 0 && i12 > i09 && i15 > i12, "ascending slot order");
  assert.match(text, /\(no capture was made\)/);
  assert.match(text, /2\.29 m <small>maasgeul\.2/); // measured wave height with station
  assert.match(text, /N 359° <small>hoekvanholland/); // wind direction as compass point
  assert.match(text, /scheveningen-hartbeach_20261211T0800Z\.jpg" loading="lazy"/);
  assert.match(text, /Forecast fetched/);
  assert.equal((text.match(/class="badge ok"/g) ?? []).length, 2);
});

test("an empty day shows the empty message; bad and impossible dates are 400", async () => {
  const { get } = await setup();
  assert.match((await get("/day/2026-12-01")).text, /No captures for this day\./);
  assert.equal((await get("/day/bad")).status, 400);
  assert.equal((await get("/day/2026-02-30")).status, 400);
});

test("banner: none when healthy; shown for a 31-minute-old tick and a failed capture, not for partial", async () => {
  const healthy = await setup();
  healthy.net.down.add("youtube:pa7g8EaPwt8");
  assert.equal(await healthy.cap("2026-12-11T14:00:00Z"), "partial");
  assert.doesNotMatch((await healthy.get("/day/2026-12-11")).text, /class="banner"/);

  const late = await setup({ lastTick: "2026-12-11T13:49:00Z" });
  assert.match((await late.get("/day/2026-12-11")).text, /class="banner"[\s\S]*more than 30 minutes ago/);

  const failed = await setup();
  failed.net.down.add("all");
  assert.equal(await failed.cap("2026-12-11T14:00:00Z"), "failed");
  assert.match((await failed.get("/status")).text, /class="banner"[\s\S]*failed or were missed/);
});

test("status flags a cam with 3 bad captures in a row, but not one removed from the config", async () => {
  const { cap, net, get, configPath, configState } = await setup();
  net.down.add("youtube:pa7g8EaPwt8");
  for (const iso of ["2026-12-10T08:00:00Z", "2026-12-10T11:00:00Z", "2026-12-10T14:00:00Z"]) await cap(iso);
  let text = (await get("/status")).text;
  assert.match(text, /Aloha<\/td><td><code>pa7g8EaPwt8<\/code>[\s\S]*?3 <strong class="err">check the stream ID/);
  assert.match(text, /class="banner"[\s\S]*Cam Aloha/);
  assert.match(text, /check the stream ID<\/strong><\/td><td class="err">preview image not found/);

  // Remove the Aloha cam from the config: the flag and banner reason disappear.
  const cfg = readFileSync(configPath, "utf8").replace(/  \[\[spots\.cams\]\]\n  id = "scheveningen-aloha"[\s\S]*?credit_url = "[^"]*"\n/, "");
  writeFileSync(configPath, cfg);
  utimesSync(configPath, new Date(), new Date(Date.now() + 5000));
  assert.equal(configState.get().config.spots[0]!.cams.length, 3);
  text = (await get("/status")).text;
  assert.doesNotMatch(text, /Cam Aloha/);
  assert.doesNotMatch(text, /check the stream ID/);
});

test("frozen previews are hidden on the day page and do not trigger the banner", async () => {
  const { cap, net, get } = await setup();
  net.sameImage = true;
  for (const iso of ["2026-12-11T08:00:00Z", "2026-12-11T11:00:00Z", "2026-12-11T14:00:00Z"]) await cap(iso);
  const day = (await get("/day/2026-12-11")).text;
  assert.doesNotMatch(day, /class="banner"/);
  assert.equal(day.match(/<figure class="cam">/g)!.length, 4); // only the first capture has images
  assert.doesNotMatch(day, /badge stale/);
  const status = (await get("/status")).text;
  assert.doesNotMatch(status, /check the stream ID/);
  assert.match(status, /<td class="muted">preview frozen since/);
});

test("image route serves files with an immutable cache header and refuses traversal", async () => {
  const { cap, get, db, dir } = await setup();
  writeFileSync(join(dir, "data", "secret.jpg"), "x");
  await cap("2026-12-11T14:00:00Z");
  const { path } = db.sql.prepare("SELECT path FROM snapshots LIMIT 1").get() as { path: string };
  const ok = await get(`/${path}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "public, max-age=31536000, immutable");
  for (const bad of ["/images/..%2farchive.db", "/images/%2e%2e%2fsecret.jpg", "/images/..%2f..%2fconfig.toml", "/images/scheveningen/%2e%2e/%2e%2e/secret.jpg", "/images/%2fetc%2fpasswd", "/images/x%00.jpg", "/images/nope.jpg"]) {
    const r = await get(bad);
    assert.equal(r.status, 404, bad);
    assert.equal(r.text, "Not found", bad);
  }
});

test("an invalid config edit keeps the old config and shows the error", async () => {
  const { configPath, configState, get } = await setup();
  writeFileSync(configPath, readFileSync(configPath, "utf8").replace("interval_minutes = 180", "interval_minutes = 90"));
  utimesSync(configPath, new Date(), new Date(Date.now() + 10_000));
  const state = configState.get();
  assert.equal(state.config.schedule.interval_minutes, 180);
  assert.match(state.error!, /schedule\.interval_minutes: must be a multiple of 60/);
  const text = (await get("/status")).text;
  assert.match(text, /config\.toml error[\s\S]*interval_minutes/);
});

test("format helpers", () => {
  assert.equal(compass(318), "NW 318°");
  assert.equal(compass(359), "N 359°");
  assert.equal(compass(null), "–");
  assert.equal(wind(10.33), "10.3 m/s (20 kn)");
});
