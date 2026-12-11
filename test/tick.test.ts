import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { runTick } from "../src/tick.ts";
import { fakeNet, tempConfig } from "./helpers.ts";

function setup() {
  const config = tempConfig();
  const db = openDb(join(config.data_dir, "archive.db"));
  let now = new Date();
  const net = fakeNet(() => now);
  const logDir = mkdtempSync(join(tmpdir(), "surf-archive-logs-"));
  const tick = (iso: string) => {
    now = new Date(iso);
    return runTick(config, db, now, net, logDir);
  };
  const statuses = () => db.sql.prepare("SELECT slot_time, status FROM captures ORDER BY slot_time").all().map((r) => ({ ...r }));
  return { db, net, tick, statuses, logDir };
}

test("a tick captures the due slot; the next tick does not duplicate it", async () => {
  const { tick, statuses } = setup();
  await tick("2026-12-11T11:00:20Z");
  await tick("2026-12-11T11:10:20Z");
  assert.deepEqual(statuses(), [{ slot_time: "2026-12-11T11:00:00Z", status: "ok" }]);
});

test("a tick after a 2-day gap writes missed rows and captures the due slot", async () => {
  const { tick, statuses, db } = setup();
  await tick("2026-12-09T14:00:10Z");
  await tick("2026-12-11T14:10:10Z");
  assert.deepEqual(statuses(), [
    { slot_time: "2026-12-09T14:00:00Z", status: "ok" },
    { slot_time: "2026-12-10T08:00:00Z", status: "missed" },
    { slot_time: "2026-12-10T11:00:00Z", status: "missed" },
    { slot_time: "2026-12-10T14:00:00Z", status: "missed" },
    { slot_time: "2026-12-11T08:00:00Z", status: "missed" },
    { slot_time: "2026-12-11T11:00:00Z", status: "missed" },
    { slot_time: "2026-12-11T14:00:00Z", status: "ok" },
  ]);
  assert.equal((db.sql.prepare("SELECT count(*) n FROM events WHERE message LIKE '%missed'").get() as { n: number }).n, 5);
});

test("a failed capture is retried by a later tick within grace and becomes ok", async () => {
  const { tick, statuses, net, db } = setup();
  net.down.add("all");
  await tick("2026-12-11T11:00:10Z");
  assert.deepEqual(statuses(), [{ slot_time: "2026-12-11T11:00:00Z", status: "failed" }]);
  net.down.clear();
  await tick("2026-12-11T11:10:10Z");
  assert.deepEqual(statuses(), [{ slot_time: "2026-12-11T11:00:00Z", status: "ok" }]);
  const row = db.sql.prepare("SELECT captured_at FROM captures").get() as { captured_at: string };
  assert.equal(row.captured_at, "2026-12-11T11:10:10Z");
});

test("an interrupted capture is failed by the next tick, then retried", async () => {
  const { tick, statuses, db } = setup();
  db.claimSlot("scheveningen", "Scheveningen", "2026-12-11T11:00:00Z", "2026-12-11T11:00:10Z", false);
  db.setMeta("last_tick_at", "2026-12-11T11:00:10Z");
  await tick("2026-12-11T11:40:10Z");
  assert.deepEqual(statuses(), [{ slot_time: "2026-12-11T11:00:00Z", status: "ok" }]);
});

test("the tick rotates a log over 5 MB", async () => {
  const { tick, logDir } = setup();
  writeFileSync(join(logDir, "tick.log"), Buffer.alloc(5 * 1024 * 1024 + 1));
  await tick("2026-12-11T02:00:00Z");
  assert.equal(statSync(join(logDir, "tick.log")).size, 0);
  assert.equal(statSync(join(logDir, "tick.log.1")).size, 5 * 1024 * 1024 + 1);
});
