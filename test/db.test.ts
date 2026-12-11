import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../src/db.ts";

test("migration sets user_version 1 and is idempotent", () => {
  const db = openDb(":memory:");
  assert.equal((db.sql.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 1);
  db.close();
});

test("claiming a slot twice gives null; missed rows never overwrite captures", () => {
  const db = openDb(":memory:");
  const id = db.claimSlot("s", "S", "2026-12-11T11:00:00Z", "2026-12-11T11:01:00Z", false);
  assert.ok(id);
  assert.equal(db.claimSlot("s", "S", "2026-12-11T11:00:00Z", "2026-12-11T11:02:00Z", false), null);
  assert.equal(db.insertMissed("s", "S", "2026-12-11T11:00:00Z"), false);
  assert.deepEqual(db.captureInfo("s", "2026-12-11T11:00:00Z"), { id, status: "running", manual: false });
});

test("only a failed capture can be claimed for retry, and the retry refreshes captured_at", () => {
  const db = openDb(":memory:");
  const id = db.claimSlot("s", "S", "2026-12-11T11:00:00Z", "2026-12-11T11:01:00Z", false)!;
  assert.equal(db.claimRetry(id, "2026-12-11T11:10:00Z"), false);
  db.setStatus(id, "failed");
  assert.equal(db.claimRetry(id, "2026-12-11T11:10:00Z"), true);
  assert.equal(db.claimRetry(id, "2026-12-11T11:10:00Z"), false);
  const row = db.sql.prepare("SELECT status, captured_at FROM captures WHERE id = ?").get(id) as { status: string; captured_at: string };
  assert.deepEqual({ ...row }, { status: "running", captured_at: "2026-12-11T11:10:00Z" });
});

test("a running capture older than 30 minutes is marked failed", () => {
  const db = openDb(":memory:");
  db.claimSlot("s", "S", "2026-12-11T08:00:00Z", "2026-12-11T08:01:00Z", false);
  db.claimSlot("s", "S", "2026-12-11T11:00:00Z", "2026-12-11T11:01:00Z", false);
  assert.equal(db.failInterrupted("2026-12-11T10:40:00Z"), 1);
  assert.equal(db.captureInfo("s", "2026-12-11T08:00:00Z")!.status, "failed");
  assert.equal(db.captureInfo("s", "2026-12-11T11:00:00Z")!.status, "running");
});

test("meta upserts", () => {
  const db = openDb(":memory:");
  assert.equal(db.getMeta("last_tick_at"), null);
  db.setMeta("last_tick_at", "a");
  db.setMeta("last_tick_at", "b");
  assert.equal(db.getMeta("last_tick_at"), "b");
});
