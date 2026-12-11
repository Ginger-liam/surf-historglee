import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ConfigError, defaultConfigPath, loadConfig, parseConfig } from "../src/config.ts";

const base = readFileSync(defaultConfigPath(), "utf8");

test("the committed config.toml parses", () => {
  const cfg = loadConfig();
  assert.equal(cfg.spots[0]!.id, "scheveningen");
  assert.equal(cfg.spots[0]!.cams.length, 4);
  assert.equal(cfg.spots[0]!.observations.flatMap((o) => o.params).length, 8);
  assert.ok(cfg.data_dir.startsWith("/"));
});

function rejects(text: string, fieldPattern: RegExp) {
  assert.throws(() => parseConfig(text, "/tmp"), (err: unknown) => err instanceof ConfigError && fieldPattern.test(err.message));
}

test("invalid configs name the bad field", () => {
  rejects(base.replace('id = "scheveningen-aloha"', 'id = "scheveningen-hartbeach"'), /spots\[0\]\.cams\[1\]\.id: duplicate cam id/);
  rejects(base.replace('"WATHTE"', '"WAVES"'), /spots\[0\]\.observations\[2\]\.params\[0\]/);
  rejects(base.replace("interval_minutes = 180", "interval_minutes = 90"), /schedule\.interval_minutes: must be a multiple of 60/);
  rejects(base.replace("daylight_margin_minutes = 0", "daylight_margin_minutes = 200"), /schedule\.daylight_margin_minutes/);
  rejects(base.replace('"Europe/Amsterdam"', '"Mars/Olympus"'), /timezone: not a valid IANA timezone/);
  rejects(base.replace('youtube_id = "8nn9fAr9LCE"', 'youtube_id = "short"'), /youtube_id: must be 11 characters/);
});

test("cam ids must be unique across spots", () => {
  const second = `
[[spots]]
id = "noordwijk"
name = "Noordwijk"
lat = 52.24
lon = 4.42
  [[spots.cams]]
  id = "scheveningen-aloha"
  name = "Dup"
  youtube_id = "L76VKII_Z7k"
`;
  rejects(base + second, /spots\[1\]\.cams\[0\]\.id: duplicate cam id/);
});
