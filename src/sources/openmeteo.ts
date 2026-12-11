// Open-Meteo marine + weather forecast (design: "Source: Open-Meteo forecast").
import { z } from "zod";
import { errorMessage, fetchWithTimeout, type FetchFn } from "../http.ts";

export const MODEL = "best_match";

/** Open-Meteo variable → forecast_hours column. */
export const MARINE_VARS = {
  wave_height: "wave_height",
  wave_direction: "wave_direction",
  wave_period: "wave_period",
  wind_wave_height: "wind_wave_height",
  wind_wave_direction: "wind_wave_direction",
  wind_wave_period: "wind_wave_period",
  swell_wave_height: "swell_height",
  swell_wave_direction: "swell_direction",
  swell_wave_period: "swell_period",
  swell_wave_peak_period: "swell_peak_period",
  secondary_swell_wave_height: "swell2_height",
  secondary_swell_wave_direction: "swell2_direction",
  secondary_swell_wave_period: "swell2_period",
  sea_level_height_msl: "sea_level",
} as const;

export const WEATHER_VARS = {
  wind_speed_10m: "wind_speed",
  wind_direction_10m: "wind_direction",
  wind_gusts_10m: "wind_gusts",
} as const;

export const FORECAST_COLUMNS = [...Object.values(MARINE_VARS), ...Object.values(WEATHER_VARS)] as const;
export type ForecastColumn = (typeof FORECAST_COLUMNS)[number];
export type ForecastHour = { valid_time: string } & Record<ForecastColumn, number | null>;

export interface ForecastResult {
  status: "ok" | "partial" | "error";
  hours: ForecastHour[];
  rawMarine: string | null;
  rawWeather: string | null;
  model: string;
  marineGrid: string | null;
  weatherGrid: string | null;
  error: string | null;
}

const responseSchema = z
  .object({
    latitude: z.number(),
    longitude: z.number(),
    hourly: z.object({ time: z.array(z.string()) }).catchall(z.array(z.number().nullable())),
  })
  .loose();
type Response_ = z.infer<typeof responseSchema>;

function common(lat: number, lon: number): string {
  return `latitude=${lat}&longitude=${lon}&models=${MODEL}&timezone=UTC&forecast_days=7`;
}

export function marineUrl(lat: number, lon: number): string {
  return `https://marine-api.open-meteo.com/v1/marine?${common(lat, lon)}&hourly=${Object.keys(MARINE_VARS).join(",")}`;
}

export function weatherUrl(lat: number, lon: number): string {
  return `https://api.open-meteo.com/v1/forecast?${common(lat, lon)}&wind_speed_unit=ms&hourly=${Object.keys(WEATHER_VARS).join(",")}`;
}

function emptyHour(validTime: string): ForecastHour {
  const h = { valid_time: validTime } as ForecastHour;
  for (const c of FORECAST_COLUMNS) h[c] = null;
  return h;
}

/** Merge the two hourly responses into rows keyed by UTC hour ("…T11:00:00Z"). */
export function mergeHours(marine: Response_ | null, weather: Response_ | null): ForecastHour[] {
  const rows = new Map<string, ForecastHour>();
  const add = (resp: Response_ | null, vars: Record<string, ForecastColumn>) => {
    if (!resp) return;
    resp.hourly.time.forEach((t, i) => {
      const key = `${t}:00Z`;
      const row = rows.get(key) ?? emptyHour(key);
      for (const [name, column] of Object.entries(vars)) {
        const series = resp.hourly[name] as (number | null)[] | undefined;
        const v = series?.[i];
        row[column] = typeof v === "number" ? v : null;
      }
      rows.set(key, row);
    });
  };
  add(marine, MARINE_VARS);
  add(weather, WEATHER_VARS);
  return [...rows.values()].sort((a, b) => a.valid_time.localeCompare(b.valid_time));
}

async function getJson(fetchFn: FetchFn, url: string, vars: readonly string[]): Promise<{ raw: string; data: Response_; missing: string[] } | { error: string }> {
  try {
    const res = await fetchWithTimeout(fetchFn, url);
    const raw = await res.text();
    if (!res.ok) return { error: `HTTP ${res.status}: ${raw.slice(0, 200)}` };
    const parsed = responseSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { error: `unexpected response shape: ${parsed.error.issues[0]?.message ?? ""}` };
    const missing = vars.filter((v) => !Array.isArray(parsed.data.hourly[v]));
    return { raw, data: parsed.data, missing };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function fetchForecast(lat: number, lon: number, fetchFn: FetchFn = fetch): Promise<ForecastResult> {
  const [m, w] = await Promise.all([
    getJson(fetchFn, marineUrl(lat, lon), Object.keys(MARINE_VARS)),
    getJson(fetchFn, weatherUrl(lat, lon), Object.keys(WEATHER_VARS)),
  ]);
  const marine = "data" in m ? m : null;
  const weather = "data" in w ? w : null;
  const describe = (name: string, r: typeof m) =>
    "error" in r ? `${name}: ${r.error}` : r.missing.length ? `${name}: response lacks ${r.missing.join(", ")}` : null;
  const errors = [describe("marine", m), describe("weather", w)].filter(Boolean);
  const complete = marine !== null && weather !== null && marine.missing.length === 0 && weather.missing.length === 0;
  const grid = (r: typeof marine) => (r ? `${r.data.latitude},${r.data.longitude}` : null);
  return {
    status: complete ? "ok" : marine || weather ? "partial" : "error",
    hours: mergeHours(marine?.data ?? null, weather?.data ?? null),
    rawMarine: marine?.raw ?? null,
    rawWeather: weather?.raw ?? null,
    model: MODEL,
    marineGrid: grid(marine),
    weatherGrid: grid(weather),
    error: errors.length ? errors.join("; ") : null,
  };
}

/** The forecast row for an instant: the hour nearest to it. */
export function hourFor(hours: ForecastHour[], at: Date): ForecastHour | undefined {
  const rounded = new Date(Math.round(at.getTime() / 3_600_000) * 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return hours.find((h) => h.valid_time === rounded);
}
