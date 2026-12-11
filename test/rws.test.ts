import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRequest, fetchLatest, PARAMS, parseLatest } from "../src/sources/rws.ts";
import type { RwsCode } from "../src/config.ts";
import type { FetchFn } from "../src/http.ts";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const NOW = new Date("2026-12-11T00:00:00Z"); // fixtures were recorded around 2026-12-10T23:30Z

test("picks the newest Hm0 series and converts cm to m; Fp mHz → seconds", () => {
  const rows = parseLatest("maasgeul.2", fixture("rws_maasgeul2.json"), ["Hm0", "Tm02", "Fp", "Th0", "Th3"], NOW);
  const by = Object.fromEntries(rows.map((r) => [r.code, r]));
  assert.equal(by.Hm0!.value, 2.29);
  assert.equal(by.Hm0!.observedAt, "2026-12-10T23:30:00Z");
  assert.equal(by.Fp!.rawValue, 130);
  assert.equal(by.Fp!.value, 7.692);
  assert.equal(by.Tm02!.value, 5.5);
  assert.ok(rows.every((r) => r.error === null && !r.stale));
});

test("picks the newest wind among decades of historical series; water level in m", () => {
  const wind = parseLatest("hoekvanholland", fixture("rws_hoekvanholland.json"), ["WINDSHD", "WINDRTG"], NOW);
  assert.equal(wind[0]!.value, 10.33);
  assert.equal(wind[1]!.value, 358.9);
  const tide = parseLatest("scheveningen", fixture("rws_scheveningen.json"), ["WATHTE"], NOW);
  assert.equal(tide[0]!.value, 0.18);
  assert.equal(tide[0]!.unit, "m NAP");
});

const synthetic = (values: [string, string, number][]) => ({
  Succesvol: true,
  WaarnemingenLijst: values.map(([code, t, v]) => ({
    AquoMetadata: { Grootheid: { Code: code }, Eenheid: { Code: PARAMS[code as RwsCode].rawUnit }, ProcesType: "meting" },
    MetingenLijst: [{ Tijdstip: t, Meetwaarde: { Waarde_Numeriek: v } }],
  })),
});

test("ignores the 999999999 sentinel, treats Fp 0 as no value, flags stale values", () => {
  const rows = parseLatest("x", synthetic([
    ["Hm0", "2026-12-11T00:50:00.000+01:00", 999999999],
    ["Hm0", "2026-12-11T00:40:00.000+01:00", 120],
    ["Fp", "2026-12-11T00:40:00.000+01:00", 0],
    ["Tm02", "2026-12-10T21:30:00.000+01:00", 6],
  ]), ["Hm0", "Fp", "Tm02"], NOW);
  assert.equal(rows[0]!.value, 1.2);
  assert.equal(rows[1]!.value, null);
  assert.match(rows[1]!.error!, /no usable value/);
  assert.equal(rows[2]!.stale, true);
});

test("a code missing from the response becomes an error row; Succesvol false fails all", () => {
  const rows = parseLatest("x", synthetic([["Hm0", "2026-12-11T00:40:00.000+01:00", 120]]), ["Hm0", "Th3"], NOW);
  assert.equal(rows[1]!.error, "no data for Th3");
  const failed = parseLatest("x", { Succesvol: false, Foutmelding: "Locatie niet gevonden" }, ["Hm0", "Tm02"], NOW);
  assert.ok(failed.every((r) => r.error === "API error: Locatie niet gevonden"));
});

test("request body lists every parameter with its compartment; empty body is an error", async () => {
  const body = buildRequest("hoekvanholland", ["WINDSHD", "WATHTE"]);
  assert.deepEqual(body.AquoPlusWaarnemingMetadataLijst.map((m) => m.AquoMetadata.Compartiment.Code), ["LT", "OW"]);
  const empty: FetchFn = async () => new Response("", { status: 200 });
  const rows = await fetchLatest("x", ["Hm0"], NOW, empty);
  assert.equal(rows[0]!.error, "empty response");
});

test("an unexpected unit is an error, not a silently wrong value", () => {
  const body = synthetic([["Hm0", "2026-12-11T00:40:00.000+01:00", 1.2]]);
  body.WaarnemingenLijst[0]!.AquoMetadata.Eenheid.Code = "m";
  const [row] = parseLatest("x", body, ["Hm0"], NOW);
  assert.equal(row!.value, null);
  assert.match(row!.error!, /unexpected unit "m"/);
});
