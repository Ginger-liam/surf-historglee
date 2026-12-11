import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchForecast, hourFor, marineUrl, MARINE_VARS, weatherUrl, WEATHER_VARS } from "../src/sources/openmeteo.ts";
import type { FetchFn } from "../src/http.ts";

const raw = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const serve = (marine: Response | null, weather: Response | null): FetchFn => async (url) =>
  (url.includes("marine-api") ? marine : weather) ?? new Response("down", { status: 503 });
const ok = (name: string) => new Response(raw(name), { status: 200 });

test("merges 168 hours with marine and wind columns", async () => {
  const r = await fetchForecast(52.108, 4.24, serve(ok("openmeteo_marine.json"), ok("openmeteo_weather.json")));
  assert.equal(r.status, "ok");
  assert.equal(r.hours.length, 168);
  assert.equal(r.model, "best_match");
  const first = r.hours[0]!;
  assert.equal(first.valid_time, "2026-12-11T00:00:00Z");
  assert.equal(typeof first.wave_height, "number");
  assert.equal(typeof first.wind_speed, "number");
  assert.equal(typeof first.swell2_height, "number");
  assert.equal(r.hours.at(-1)!.swell_peak_period, null); // only covered for the first ~67 hours
  assert.ok(r.hours.every((h) => h.wave_height !== null && h.wind_speed !== null));
  assert.equal(r.marineGrid, "52.125008,4.1250153");
});

test("marine only → partial with null wind", async () => {
  const r = await fetchForecast(52.108, 4.24, serve(ok("openmeteo_marine.json"), null));
  assert.equal(r.status, "partial");
  assert.ok(r.hours.every((h) => h.wind_speed === null));
  assert.match(r.error!, /weather: HTTP 503/);
});

test("both down → error", async () => {
  const r = await fetchForecast(52.108, 4.24, serve(null, null));
  assert.equal(r.status, "error");
  assert.equal(r.hours.length, 0);
});

test("URLs request every variable with best_match", () => {
  for (const v of Object.keys(MARINE_VARS)) assert.ok(marineUrl(1, 2).includes(v));
  for (const v of Object.keys(WEATHER_VARS)) assert.ok(weatherUrl(1, 2).includes(v));
  assert.ok(marineUrl(1, 2).includes("models=best_match") && weatherUrl(1, 2).includes("wind_speed_unit=ms"));
});

test("hourFor picks the nearest whole hour", async () => {
  const r = await fetchForecast(52.108, 4.24, serve(ok("openmeteo_marine.json"), ok("openmeteo_weather.json")));
  assert.equal(hourFor(r.hours, new Date("2026-12-11T11:00:00Z"))!.valid_time, "2026-12-11T11:00:00Z");
  assert.equal(hourFor(r.hours, new Date("2026-12-11T11:31:00Z"))!.valid_time, "2026-12-11T12:00:00Z");
});

test("a requested variable missing from the response → partial, naming it", async () => {
  const json = JSON.parse(raw("openmeteo_weather.json"));
  delete json.hourly.wind_gusts_10m;
  const r = await fetchForecast(52.108, 4.24, serve(ok("openmeteo_marine.json"), new Response(JSON.stringify(json))));
  assert.equal(r.status, "partial");
  assert.match(r.error!, /weather: response lacks wind_gusts_10m/);
  assert.ok(r.hours.every((h) => h.wind_gusts === null && h.wind_speed !== null));
});
