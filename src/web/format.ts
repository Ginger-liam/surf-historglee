// Display formatting for the web pages.
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

/** "NW 318°" — the direction waves or wind come from. */
export function compass(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return "–";
  const d = ((deg % 360) + 360) % 360;
  return `${POINTS[Math.round(d / 22.5) % 16]} ${Math.round(d)}°`;
}

export const toKnots = (ms: number) => ms * 1.943844;

export function num(v: number | null | undefined, digits = 1, unit = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  return `${v.toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

/** "8.2 m/s (16 kn)" */
export function wind(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "–";
  return `${ms.toFixed(1)} m/s (${Math.round(toKnots(ms))} kn)`;
}

/** Human age of a duration in milliseconds: "45 s", "12 min", "3 h", "2 d". */
export function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 120) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}
