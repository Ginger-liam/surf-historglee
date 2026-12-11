// Loads and validates config.toml (see docs/designs/surf-archive.md, "Configuration").
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseToml } from "smol-toml";
import { z } from "zod";

export const SUPPORTED_CODES = ["Hm0", "Tm02", "Fp", "Th0", "Th3", "WINDSHD", "WINDRTG", "WATHTE"] as const;
export type RwsCode = (typeof SUPPORTED_CODES)[number];

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const camSchema = z.strictObject({
  id: z.string().regex(idPattern, "lowercase letters, digits and dashes only"),
  name: z.string().min(1),
  youtube_id: z.string().length(11, "must be 11 characters"),
  credit_url: z.url().optional(),
});

const observationSchema = z.strictObject({
  station: z.string().min(1),
  params: z.array(z.enum(SUPPORTED_CODES)).min(1),
});

const spotSchema = z.strictObject({
  id: z.string().regex(idPattern, "lowercase letters, digits and dashes only"),
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  cams: z.array(camSchema).default([]),
  observations: z.array(observationSchema).default([]),
});

const configSchema = z
  .strictObject({
    timezone: z.string().refine(isValidTimezone, "not a valid IANA timezone"),
    data_dir: z.string().min(1).default("data"),
    schedule: z.strictObject({
      interval_minutes: z
        .number()
        .int()
        .min(60)
        .max(720)
        .refine((n) => n % 60 === 0, "must be a multiple of 60"),
      daylight_margin_minutes: z.number().int().min(0).max(120).default(0),
      grace_minutes: z.number().int().min(0).default(60),
    }),
    web: z
      .strictObject({
        host: z.string().default("0.0.0.0"),
        port: z.number().int().min(1).max(65535).default(8787),
      })
      .default({ host: "0.0.0.0", port: 8787 }),
    spots: z.array(spotSchema).min(1),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.schedule.grace_minutes > cfg.schedule.interval_minutes) {
      ctx.addIssue({ code: "custom", path: ["schedule", "grace_minutes"], message: "must not exceed interval_minutes" });
    }
    const spotIds = new Set<string>();
    const camIds = new Set<string>();
    cfg.spots.forEach((spot, i) => {
      if (spotIds.has(spot.id)) ctx.addIssue({ code: "custom", path: ["spots", i, "id"], message: `duplicate spot id "${spot.id}"` });
      spotIds.add(spot.id);
      spot.cams.forEach((cam, j) => {
        if (camIds.has(cam.id)) {
          ctx.addIssue({ code: "custom", path: ["spots", i, "cams", j, "id"], message: `duplicate cam id "${cam.id}" (cam ids must be unique across all spots)` });
        }
        camIds.add(cam.id);
      });
    });
  });

export type Config = z.infer<typeof configSchema>;
export type Spot = Config["spots"][number];
export type Cam = Spot["cams"][number];
export type ObservationSpec = Spot["observations"][number];
export type Schedule = Config["schedule"];

export class ConfigError extends Error {}

function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The project folder (the one containing src/ and config.toml). */
export function projectRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}

export function defaultConfigPath(): string {
  return join(projectRoot(), "config.toml");
}

/** Parse and validate config text. `root` is the folder relative paths resolve against. */
export function parseConfig(text: string, root: string): Config {
  let raw: unknown;
  try {
    raw = parseToml(text);
  } catch (err) {
    throw new ConfigError(`config.toml: invalid TOML: ${(err as Error).message}`);
  }
  const result = configSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `${formatPath(issue.path)}: ${issue.message}`);
    throw new ConfigError(`config.toml is invalid:\n  ${lines.join("\n  ")}`);
  }
  const cfg = result.data;
  cfg.data_dir = isAbsolute(cfg.data_dir) ? cfg.data_dir : resolve(root, cfg.data_dir);
  return cfg;
}

export function loadConfig(path: string = defaultConfigPath()): Config {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    throw new ConfigError(`cannot read ${path}: ${(err as Error).message}`);
  }
  return parseConfig(text, dirname(path));
}

function formatPath(path: PropertyKey[]): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else out += out ? `.${String(part)}` : String(part);
  }
  return out || "(root)";
}
