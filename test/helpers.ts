// Shared test helpers (not a test file: only *.test.ts files run).
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig, type Config } from "../src/config.ts";
import type { FetchFn } from "../src/http.ts";

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/** The 4-cam test config (a fixed copy, independent of the live config.toml). */
export const fixtureConfigText = () => fixture("config.toml");

export function tempConfig(): Config {
  const dir = mkdtempSync(join(tmpdir(), "surf-archive-test-"));
  const text = fixtureConfigText().replace('data_dir = "data"', `data_dir = "${join(dir, "data")}"`);
  return parseConfig(text, dir);
}

/** 5,000 bytes starting FF D8 FF; `seed` varies the content so images differ. */
export function fakeJpeg(seed: number): Uint8Array {
  const b = new Uint8Array(5000);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  b[10] = seed & 0xff;
  b[11] = (seed >> 8) & 0xff;
  return b;
}

export interface FakeNet extends FetchFn {
  down: Set<string>; // "youtube:<id>", "rws:<station>", "marine", "weather", or "all"
  sameImage: boolean;
}

/** A fake network serving the recorded fixtures. Recorded RWS times are made fresh relative to `now()`. */
export function fakeNet(now: () => Date): FakeNet {
  let counter = 0;
  const rwsFile: Record<string, string> = {
    "maasgeul.2": "rws_maasgeul2.json",
    hoekvanholland: "rws_hoekvanholland.json",
    scheveningen: "rws_scheveningen.json",
  };
  const fn = (async (url: string, init?: RequestInit) => {
    const down = fn.down;
    if (down.has("all")) throw new TypeError("fetch failed");
    if (url.includes("i.ytimg.com")) {
      const id = url.split("/")[4]!;
      if (down.has(`youtube:${id}`)) return new Response("", { status: 404 });
      return new Response(fakeJpeg(fn.sameImage ? 0 : ++counter), { status: 200, headers: { "content-type": "image/jpeg" } });
    }
    if (url.includes("rijkswaterstaat")) {
      const station = JSON.parse(String(init?.body)).LocatieLijst[0].Code as string;
      if (down.has(`rws:${station}`)) return new Response("", { status: 503 });
      // Shift every timestamp so the newest recorded value is 10 minutes old.
      const json = JSON.parse(fixture(rwsFile[station]!));
      const shift = now().getTime() - 10 * 60_000 - Date.parse("2026-12-10T23:30:00Z");
      for (const w of json.WaarnemingenLijst) for (const m of w.MetingenLijst) m.Tijdstip = new Date(Date.parse(m.Tijdstip) + shift).toISOString();
      return new Response(JSON.stringify(json), { status: 200 });
    }
    if (url.includes("marine-api")) return down.has("marine") ? new Response("", { status: 503 }) : new Response(fixture("openmeteo_marine.json"));
    if (url.includes("api.open-meteo.com")) return down.has("weather") ? new Response("", { status: 503 }) : new Response(fixture("openmeteo_weather.json"));
    return new Response("", { status: 404 });
  }) as FakeNet;
  fn.down = new Set();
  fn.sameImage = false;
  return fn;
}
