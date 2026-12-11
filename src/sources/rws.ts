// Rijkswaterstaat latest measurements (design: "Source: Rijkswaterstaat measurements").
import { z } from "zod";
import type { RwsCode } from "../config.ts";
import { errorMessage, fetchWithTimeout, type FetchFn } from "../http.ts";
import { toIso } from "../time.ts";

export const RWS_URL =
  "https://ddapi20-waterwebservices.rijkswaterstaat.nl/ONLINEWAARNEMINGENSERVICES/OphalenLaatsteWaarnemingen";
export const STALE_AFTER_MINUTES = 90;
const NO_VALUE_THRESHOLD = 1e8; // the API sends 999999999 for "no value"

interface ParamDef {
  compartment: "OW" | "LT";
  param: string;
  unit: string;
  /** The unit RWS sends (Eenheid.Code); anything else is reported as an error, not converted. */
  rawUnit: string;
  /** Only series with this reference (Hoedanigheid.Code) count, when set. */
  reference?: string;
  convert: (v: number) => number | null;
}

export const PARAMS: Record<RwsCode, ParamDef> = {
  Hm0: { rawUnit: "cm", compartment: "OW", param: "wave_height", unit: "m", convert: (v) => v / 100 },
  Tm02: { rawUnit: "s", compartment: "OW", param: "wave_period_mean", unit: "s", convert: (v) => v },
  // Labelled Hz but sent in mHz (e.g. 130 → 7.7 s); the size of the value decides.
  Fp: { rawUnit: "Hz", compartment: "OW", param: "wave_period_peak", unit: "s", convert: (v) => (v <= 0 ? null : v > 1 ? 1000 / v : 1 / v) },
  Th0: { rawUnit: "graad", compartment: "OW", param: "wave_direction", unit: "deg", convert: (v) => v },
  Th3: { rawUnit: "graad", compartment: "OW", param: "swell_direction", unit: "deg", convert: (v) => v },
  WINDSHD: { rawUnit: "m/s", compartment: "LT", param: "wind_speed", unit: "m/s", convert: (v) => v },
  WINDRTG: { rawUnit: "graad", compartment: "LT", param: "wind_direction", unit: "deg", convert: (v) => v },
  WATHTE: { rawUnit: "cm", reference: "NAP", compartment: "OW", param: "water_level", unit: "m NAP", convert: (v) => v / 100 },
};

export interface ObservationResult {
  station: string;
  code: RwsCode;
  param: string;
  value: number | null;
  unit: string;
  rawValue: number | null;
  rawUnit: string | null;
  observedAt: string | null;
  stale: boolean;
  error: string | null;
}

const codeObj = z.object({ Code: z.string() }).loose();
const responseSchema = z
  .object({
    Succesvol: z.boolean().optional(),
    Foutmelding: z.string().optional(),
    WaarnemingenLijst: z
      .array(
        z
          .object({
            AquoMetadata: z
              .object({ Grootheid: codeObj, Eenheid: codeObj.optional(), Hoedanigheid: codeObj.optional(), ProcesType: z.string().optional() })
              .loose(),
            MetingenLijst: z.array(
              z
                .object({
                  Tijdstip: z.string(),
                  Meetwaarde: z.object({ Waarde_Numeriek: z.number().nullable().optional() }).loose(),
                })
                .loose(),
            ),
          })
          .loose(),
      )
      .optional(),
  })
  .loose();

export function buildRequest(station: string, codes: readonly RwsCode[]) {
  return {
    AquoPlusWaarnemingMetadataLijst: codes.map((code) => ({
      AquoMetadata: { Compartiment: { Code: PARAMS[code].compartment }, Grootheid: { Code: code } },
    })),
    LocatieLijst: [{ Code: station }],
  };
}

function errorRows(station: string, codes: readonly RwsCode[], error: string): ObservationResult[] {
  return codes.map((code) => ({
    station, code, param: PARAMS[code].param, value: null, unit: PARAMS[code].unit,
    rawValue: null, rawUnit: null, observedAt: null, stale: false, error,
  }));
}

/** Pick the newest usable measurement per requested code. Pure; `json` is the parsed response body. */
export function parseLatest(station: string, json: unknown, codes: readonly RwsCode[], now: Date): ObservationResult[] {
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) return errorRows(station, codes, `unexpected response shape: ${parsed.error.issues[0]?.message ?? ""}`);
  const body = parsed.data;
  if (body.Succesvol === false) return errorRows(station, codes, `API error: ${body.Foutmelding ?? "Succesvol=false"}`);

  return codes.map((code) => {
    const def = PARAMS[code];
    let best: { t: number; iso: string; raw: number; unit: string | null } | null = null;
    for (const series of body.WaarnemingenLijst ?? []) {
      const md = series.AquoMetadata;
      if (md.Grootheid.Code !== code) continue;
      if (md.ProcesType !== "meting") continue;
      if (def.reference && md.Hoedanigheid?.Code !== def.reference) continue;
      for (const m of series.MetingenLijst) {
        const raw = m.Meetwaarde.Waarde_Numeriek;
        if (raw === null || raw === undefined || !Number.isFinite(raw) || raw >= NO_VALUE_THRESHOLD) continue;
        const t = Date.parse(m.Tijdstip);
        if (Number.isNaN(t)) continue;
        if (!best || t > best.t) best = { t, iso: m.Tijdstip, raw, unit: md.Eenheid?.Code ?? null };
      }
    }
    if (!best) return errorRows(station, [code], `no data for ${code}`)[0]!;
    if (best.unit !== def.rawUnit) {
      return { ...errorRows(station, [code], `unexpected unit "${best.unit}" for ${code} (expected "${def.rawUnit}")`)[0]!, rawValue: best.raw, rawUnit: best.unit, observedAt: toIso(best.t) };
    }
    const value = def.convert(best.raw);
    if (value === null) return { ...errorRows(station, [code], `no usable value for ${code} (${best.raw})`)[0]!, rawValue: best.raw, rawUnit: best.unit, observedAt: toIso(best.t) };
    return {
      station, code, param: def.param, value: Math.round(value * 1000) / 1000, unit: def.unit,
      rawValue: best.raw, rawUnit: best.unit, observedAt: toIso(best.t),
      stale: now.getTime() - best.t > STALE_AFTER_MINUTES * 60_000, error: null,
    };
  });
}

export async function fetchLatest(station: string, codes: readonly RwsCode[], now: Date, fetchFn: FetchFn = fetch): Promise<ObservationResult[]> {
  let text: string;
  try {
    const res = await fetchWithTimeout(fetchFn, RWS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(buildRequest(station, codes)),
    });
    text = await res.text();
    if (!res.ok) return errorRows(station, codes, `HTTP ${res.status}: ${text.slice(0, 200)}`);
  } catch (err) {
    return errorRows(station, codes, errorMessage(err));
  }
  if (!text.trim()) return errorRows(station, codes, "empty response");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return errorRows(station, codes, `invalid JSON: ${text.slice(0, 120)}`);
  }
  return parseLatest(station, json, codes, now);
}
