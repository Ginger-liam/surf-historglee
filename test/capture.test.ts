import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { imagePath, runCapture } from "../src/capture.ts";
import { openDb } from "../src/db.ts";
import { fakeNet, tempConfig } from "./helpers.ts";

const NOW = new Date("2026-12-11T11:00:30Z");
const SLOT = new Date("2026-12-11T11:00:00Z");

function setup() {
  const config = tempConfig();
  const db = openDb(join(config.data_dir, "archive.db"));
  const net = fakeNet(() => NOW);
  const spot = config.spots[0]!;
  const capture = (slot = SLOT, now = NOW) => runCapture({ config, db, spot, slot, manual: false, now, fetchFn: net });
  const count = (sql: string) => (db.sql.prepare(sql).get() as { n: number }).n;
  return { config, db, net, spot, capture, count };
}

test("all sources OK → ok, with every row and file stored", async () => {
  const { config, db, capture, count } = setup();
  assert.equal(await capture(), "ok");
  assert.equal(count("SELECT count(*) n FROM snapshots WHERE status = 'ok'"), 4);
  assert.equal(count("SELECT count(*) n FROM observations WHERE value IS NOT NULL AND stale = 0"), 8);
  assert.equal(count("SELECT count(*) n FROM forecast_hours"), 168);
  const paths = db.sql.prepare("SELECT path FROM snapshots").all() as { path: string }[];
  for (const { path } of paths) assert.equal(statSync(join(config.data_dir, path)).size, 5000);
  assert.equal(paths[0]!.path, "images/scheveningen/2026/12/11/scheveningen-hartbeach_20261211T1100Z.jpg");
  const raw = db.sql.prepare("SELECT raw_marine FROM forecast_runs").get() as { raw_marine: Uint8Array };
  assert.ok(gunzipSync(raw.raw_marine).toString().includes('"hourly"'));
  assert.equal(count("SELECT count(*) n FROM events"), 0);
});

test("one cam offline → partial plus an event naming the cam", async () => {
  const { net, capture, db } = setup();
  net.down.add("youtube:pa7g8EaPwt8");
  assert.equal(await capture(), "partial");
  const ev = db.sql.prepare("SELECT source, message FROM events").all() as { source: string; message: string }[];
  assert.deepEqual(ev.map((e) => e.source), ["youtube:scheveningen-aloha"]);
  assert.match(ev[0]!.message, /^offline/);
});

test("every source failing → failed, with no files", async () => {
  const { net, capture, config, count } = setup();
  net.down.add("all");
  assert.equal(await capture(), "failed");
  assert.equal(count("SELECT count(*) n FROM snapshots WHERE path IS NOT NULL"), 0);
  assert.ok(!existsSync(join(config.data_dir, "images")));
  assert.ok(count("SELECT count(*) n FROM events") >= 4 + 8 + 1);
});

test("the same image as last time → stale (frozen preview): recorded, not saved, capture still ok", async () => {
  const { net, capture, count, db } = setup();
  net.sameImage = true;
  assert.equal(await capture(), "ok");
  assert.equal(await capture(new Date("2026-12-11T14:00:00Z"), new Date("2026-12-11T11:01:00Z")), "ok");
  assert.equal(count("SELECT count(*) n FROM snapshots WHERE status = 'stale' AND path IS NULL AND sha256 IS NOT NULL"), 4);
  assert.equal(count("SELECT count(*) n FROM snapshots WHERE path IS NOT NULL"), 4);
  const err = (db.sql.prepare("SELECT error FROM snapshots WHERE status = 'stale' LIMIT 1").get() as { error: string }).error;
  assert.match(err, /^preview frozen since 2026-12-11T\d\d:\d\d:\d\dZ: not saved$/);
  assert.equal(count("SELECT count(*) n FROM events WHERE source LIKE 'youtube:%'"), 0);
});

test("a frozen preview that starts updating again is saved as ok", async () => {
  const { net, capture, count } = setup();
  net.sameImage = true;
  await capture();
  await capture(new Date("2026-12-11T14:00:00Z"), new Date("2026-12-11T11:01:00Z"));
  net.sameImage = false;
  assert.equal(await capture(new Date("2026-12-11T15:00:00Z"), new Date("2026-12-11T11:01:30Z")), "ok");
  assert.equal(count("SELECT count(*) n FROM snapshots WHERE status = 'ok' AND path IS NOT NULL"), 8);
});

test("a second capture of the same slot is skipped", async () => {
  const { capture } = setup();
  assert.equal(await capture(), "ok");
  assert.equal(await capture(), "skipped");
});

test("image path uses the local date for folders and UTC in the name", () => {
  // 00:30 local on 1 Jan is 23:30 UTC on 31 Dec
  assert.equal(imagePath("s", "c", new Date("2026-12-31T23:30:00Z"), "Europe/Amsterdam"), "images/s/2027/01/01/c_20261231T2330Z.jpg");
});
