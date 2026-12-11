import { test } from "node:test";
import assert from "node:assert/strict";
import { planTick, slotsForDay, type CaptureInfo } from "../src/schedule.ts";
import { localTime, toIso, tzOffsetMinutes } from "../src/time.ts";

const TZ = "Europe/Amsterdam";
const spot = { lat: 52.108, lon: 4.24 };
const schedule = { interval_minutes: 180, daylight_margin_minutes: 0, grace_minutes: 60 };
const local = (ds: Date[]) => ds.map((d) => localTime(d, TZ));

test("December slots in Scheveningen are 09:00, 12:00, 15:00", () => {
  assert.deepEqual(local(slotsForDay("2026-12-11", spot, schedule, TZ).slots), ["09:00", "12:00", "15:00"]);
});

test("June slots run from 06:00 to 21:00", () => {
  assert.deepEqual(local(slotsForDay("2027-06-21", spot, schedule, TZ).slots), ["06:00", "09:00", "12:00", "15:00", "18:00", "21:00"]);
});

test("slots on clock-change days are whole local hours with the right offset", () => {
  for (const [date, offset] of [["2027-03-28", 120], ["2027-10-31", 60]] as const) {
    const { slots } = slotsForDay(date, spot, schedule, TZ);
    assert.ok(slots.length >= 3);
    for (const s of slots) {
      assert.match(localTime(s, TZ), /^\d\d:00$/);
      assert.equal(tzOffsetMinutes(s, TZ), offset);
    }
  }
});

test("hourly interval and margin are respected", () => {
  const { slots, sunrise, sunset } = slotsForDay("2026-12-11", spot, { ...schedule, interval_minutes: 60, daylight_margin_minutes: 30 }, TZ);
  for (const s of slots) {
    assert.ok(s.getTime() >= sunrise!.getTime() + 30 * 60000);
    assert.ok(s.getTime() <= sunset!.getTime() - 30 * 60000);
  }
  assert.equal(local(slots)[0], "10:00"); // sunrise ~08:44, so 09:00 is inside the 30-minute margin
});

function plan(now: string, lastTick: string | null, captures: Record<string, CaptureInfo> = {}) {
  return planTick({
    now: new Date(now),
    lastTickAt: lastTick ? new Date(lastTick) : null,
    spot,
    schedule,
    tz: TZ,
    capture: (iso) => captures[iso] ?? null,
  });
}

test("an uncaptured slot 30 minutes ago is due", () => {
  const p = plan("2026-12-11T11:30:00Z", "2026-12-11T10:50:00Z");
  assert.equal(toIso(p.due!), "2026-12-11T11:00:00Z");
  assert.deepEqual(p.missed, []);
});

test("an uncaptured slot 90 minutes ago is missed", () => {
  const p = plan("2026-12-11T12:30:00Z", "2026-12-11T10:50:00Z");
  assert.equal(p.due, null);
  assert.deepEqual(p.missed.map(toIso), ["2026-12-11T11:00:00Z"]);
});

test("an already captured slot needs nothing", () => {
  const p = plan("2026-12-11T11:30:00Z", "2026-12-11T10:50:00Z", { "2026-12-11T11:00:00Z": { status: "ok", manual: false } });
  assert.equal(p.due, null);
  assert.deepEqual(p.missed, []);
  assert.deepEqual(p.retry, []);
});

test("a multi-day gap marks every daylight slot missed except the due one", () => {
  // last tick 10 Dec 13:50 local; now 12 Dec 09:20 local
  const p = plan("2026-12-12T08:20:00Z", "2026-12-10T12:50:00Z");
  assert.equal(toIso(p.due!), "2026-12-12T08:00:00Z");
  assert.deepEqual(p.missed.map(toIso), ["2026-12-10T14:00:00Z", "2026-12-11T08:00:00Z", "2026-12-11T11:00:00Z", "2026-12-11T14:00:00Z"]);
});

test("without a previous tick nothing before now − grace is missed", () => {
  const p = plan("2026-12-11T14:10:00Z", null);
  assert.equal(toIso(p.due!), "2026-12-11T14:00:00Z");
  assert.deepEqual(p.missed, []);
});

test("a failed capture within grace is retried, but not a manual or partial one", () => {
  const slot = "2026-12-11T11:00:00Z";
  assert.deepEqual(plan("2026-12-11T11:20:00Z", "2026-12-11T11:10:00Z", { [slot]: { status: "failed", manual: false } }).retry.map(toIso), [slot]);
  assert.deepEqual(plan("2026-12-11T11:20:00Z", "2026-12-11T11:10:00Z", { [slot]: { status: "failed", manual: true } }).retry, []);
  assert.deepEqual(plan("2026-12-11T11:20:00Z", "2026-12-11T11:10:00Z", { [slot]: { status: "partial", manual: false } }).retry, []);
  assert.deepEqual(plan("2026-12-11T12:10:00Z", "2026-12-11T12:00:00Z", { [slot]: { status: "failed", manual: false } }).retry, []);
});
