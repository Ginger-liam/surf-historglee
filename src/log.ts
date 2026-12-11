// Logging to stdout/stderr; launchd redirects both into logs/ (design: "Logging").
import { copyFileSync, existsSync, statSync, truncateSync } from "node:fs";

export const MAX_LOG_BYTES = 5 * 1024 * 1024;

const line = (level: string, msg: string) => `${new Date().toISOString()} ${level} ${msg}\n`;

export const log = {
  info: (msg: string) => void process.stdout.write(line("INFO", msg)),
  warn: (msg: string) => void process.stderr.write(line("WARN", msg)),
  error: (msg: string) => void process.stderr.write(line("ERROR", msg)),
};

/** Copy a log over `maxBytes` to `<file>.1` and truncate it in place (safe while launchd holds it open in append mode). */
export function rotateIfLarge(file: string, maxBytes = MAX_LOG_BYTES): boolean {
  if (!existsSync(file) || statSync(file).size <= maxBytes) return false;
  copyFileSync(file, `${file}.1`);
  truncateSync(file, 0);
  return true;
}
