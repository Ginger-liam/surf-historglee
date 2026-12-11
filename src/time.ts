// Time-zone helpers built on Intl (no time-zone library needed).
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

interface WallParts { year: number; month: number; day: number; hour: number; minute: number; second: number }

function wallParts(instant: Date | number, tz: string): WallParts {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(instant)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out as unknown as WallParts;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Offset of `tz` from UTC at `instant`, in minutes (e.g. 60 for CET, 120 for CEST). */
export function tzOffsetMinutes(instant: Date | number, tz: string): number {
  const t = typeof instant === "number" ? instant : instant.getTime();
  const p = wallParts(t, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60000);
}

/** Local calendar date (YYYY-MM-DD) of an instant in `tz`. */
export function localDate(instant: Date | number, tz: string): string {
  const p = wallParts(instant, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Local wall-clock time (HH:MM) of an instant in `tz`. */
export function localTime(instant: Date | number, tz: string): string {
  const p = wallParts(instant, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * The UTC instant of local wall time `date` + `hhmm` in `tz`.
 * Returns null for a time that does not exist (spring-forward gap) and the
 * earlier instant for a time that occurs twice (autumn fall-back).
 */
export function zonedToUtc(date: string, hhmm: string, tz: string): Date | null {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, h!, mi!);
  const halfDay = 12 * 3600 * 1000;
  const offsets = new Set([guess - halfDay, guess, guess + halfDay].map((t) => tzOffsetMinutes(t, tz)));
  const candidates = [...offsets]
    .map((off) => guess - off * 60000)
    .filter((t) => localDate(t, tz) === date && localTime(t, tz) === hhmm)
    .sort((a, b) => a - b);
  return candidates.length ? new Date(candidates[0]!) : null;
}

/** Add `n` calendar days to a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** [start, end) of a local day, as UTC instants. */
export function localDayBoundsUtc(date: string, tz: string): [Date, Date] {
  return [zonedToUtc(date, "00:00", tz)!, zonedToUtc(addDays(date, 1), "00:00", tz)!];
}

/** UTC ISO string with second precision, e.g. 2026-12-11T11:00:00Z. */
export function toIso(d: Date | number): string {
  return new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return addDays(s, 0) === s;
}
