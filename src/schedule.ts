// Which slots exist, and what a tick should do about them (design: "Schedule").
import { getTimes } from "suncalc";
import type { Schedule, Spot } from "./config.ts";
import { addDays, localDate, toIso, zonedToUtc } from "./time.ts";

const MIN = 60_000;
export const MAX_LOOKBACK_DAYS = 14;

export interface DaySlots { slots: Date[]; sunrise: Date | null; sunset: Date | null }

/** Whole-hour slots (00:00 + n × interval, local time) between sunrise and sunset. */
export function slotsForDay(date: string, spot: Pick<Spot, "lat" | "lon">, schedule: Schedule, tz: string): DaySlots {
  const noon = zonedToUtc(date, "12:00", tz)!;
  const times = getTimes(noon, spot.lat, spot.lon);
  const sunrise = times.sunrise;
  const sunset = times.sunset;
  if (!sunrise || !sunset || Number.isNaN(sunrise.getTime()) || Number.isNaN(sunset.getTime())) {
    return { slots: [], sunrise: null, sunset: null };
  }
  const lo = sunrise.getTime() + schedule.daylight_margin_minutes * MIN;
  const hi = sunset.getTime() - schedule.daylight_margin_minutes * MIN;
  const slots: Date[] = [];
  for (let m = 0; m < 24 * 60; m += schedule.interval_minutes) {
    const hhmm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const t = zonedToUtc(date, hhmm, tz);
    if (t && t.getTime() >= lo && t.getTime() <= hi) slots.push(t);
  }
  return { slots, sunrise, sunset };
}

/** All slots in the half-open interval (from, to]. */
export function slotsBetween(from: Date, to: Date, spot: Pick<Spot, "lat" | "lon">, schedule: Schedule, tz: string): Date[] {
  const out: Date[] = [];
  const last = localDate(to, tz);
  for (let d = localDate(from, tz); d <= last; d = addDays(d, 1)) {
    for (const s of slotsForDay(d, spot, schedule, tz).slots) {
      if (s.getTime() > from.getTime() && s.getTime() <= to.getTime()) out.push(s);
    }
  }
  return out;
}

export interface CaptureInfo { status: string; manual: boolean }

export interface TickPlan {
  /** The slot to capture now, if any. */
  due: Date | null;
  /** Slots that passed without a capture and are too late to capture. */
  missed: Date[];
  /** Slots whose capture failed completely and that are still within grace. */
  retry: Date[];
}

export function planTick(args: {
  now: Date;
  lastTickAt: Date | null;
  spot: Pick<Spot, "lat" | "lon">;
  schedule: Schedule;
  tz: string;
  capture: (slotIso: string) => CaptureInfo | null;
}): TickPlan {
  const { now, lastTickAt, spot, schedule, tz, capture } = args;
  const grace = schedule.grace_minutes * MIN;
  const earliest = now.getTime() - MAX_LOOKBACK_DAYS * 24 * 60 * MIN;
  let start = lastTickAt ? lastTickAt.getTime() : now.getTime() - grace;
  start = Math.max(start, earliest);
  if (start > now.getTime()) start = now.getTime() - grace; // clock moved backwards

  const open = slotsBetween(new Date(start), now, spot, schedule, tz).filter((s) => capture(toIso(s)) === null);
  let due: Date | null = null;
  const latest = open.at(-1);
  if (latest && now.getTime() - latest.getTime() <= grace) due = latest;
  const missed = open.filter((s) => s !== due);

  const retry = slotsBetween(new Date(now.getTime() - grace - 1), now, spot, schedule, tz).filter((s) => {
    const info = capture(toIso(s));
    return info !== null && info.status === "failed" && !info.manual && now.getTime() - s.getTime() <= grace;
  });
  return { due, missed, retry };
}
