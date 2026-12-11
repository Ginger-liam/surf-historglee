import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, isIsoDate, localDate, localTime, toIso, tzOffsetMinutes, zonedToUtc } from "../src/time.ts";

const TZ = "Europe/Amsterdam";

test("winter and summer local times convert to the right UTC instant", () => {
  assert.equal(toIso(zonedToUtc("2026-12-11", "12:00", TZ)!), "2026-12-11T11:00:00Z");
  assert.equal(toIso(zonedToUtc("2027-06-21", "12:00", TZ)!), "2027-06-21T10:00:00Z");
  assert.equal(tzOffsetMinutes(new Date("2026-12-11T11:00:00Z"), TZ), 60);
  assert.equal(tzOffsetMinutes(new Date("2027-06-21T10:00:00Z"), TZ), 120);
});

test("a local time inside the spring-forward gap does not exist", () => {
  assert.equal(zonedToUtc("2027-03-28", "02:30", TZ), null);
  assert.equal(toIso(zonedToUtc("2027-03-28", "03:00", TZ)!), "2027-03-28T01:00:00Z");
});

test("a repeated autumn local time resolves to the earlier instant", () => {
  assert.equal(toIso(zonedToUtc("2027-10-31", "02:30", TZ)!), "2027-10-31T00:30:00Z");
});

test("local date/time formatting and date helpers", () => {
  const t = new Date("2026-12-31T23:30:00Z");
  assert.equal(localDate(t, TZ), "2027-01-01");
  assert.equal(localTime(t, TZ), "00:30");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.ok(isIsoDate("2026-12-11"));
  assert.ok(!isIsoDate("2026-02-30"));
  assert.ok(!isIsoDate("bad"));
});
