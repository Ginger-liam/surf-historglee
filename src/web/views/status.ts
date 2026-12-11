import { html } from "hono/html";
import type { StatusSummary } from "../queries.ts";
import { STREAK_FLAG } from "../queries.ts";
import { age, num } from "../format.ts";
import { localDate, localTime } from "../../time.ts";

export function statusView(s: StatusSummary, opts: { now: Date; tz: string; configError: string | null }) {
  const when = (iso: string | null) => (iso ? html`${localDate(new Date(iso), opts.tz)} ${localTime(new Date(iso), opts.tz)} <small>(${age(opts.now.getTime() - Date.parse(iso))} ago)</small>` : html`<span class="muted">never</span>`);
  return html`<h1>Status</h1>
${opts.configError ? html`<div class="banner"><strong>config.toml error</strong> (the last valid config is in use):<pre>${opts.configError}</pre></div>` : ""}
<p>Last scheduler run: ${when(s.lastTick)}. Last successful forecast: ${when(s.lastForecast)}.</p>
<h2>Spots</h2>
<table><thead><tr><th>Spot</th><th>Next slot</th><th>Last capture</th></tr></thead><tbody>
${s.spots.map((p) => html`<tr><td>${p.name}</td><td>${p.nextSlot ? `${localDate(new Date(p.nextSlot), opts.tz)} ${localTime(new Date(p.nextSlot), opts.tz)}` : "–"}</td><td>${p.lastCapture ? html`${localTime(new Date(p.lastCapture.slot_time), opts.tz)} <span class="badge ${p.lastCapture.status}">${p.lastCapture.status}</span>` : "–"}</td></tr>`)}
</tbody></table>
<h2>Cams</h2>
<table><thead><tr><th>Cam</th><th>YouTube ID</th><th>Last image</th><th>Failed captures in a row</th><th>Last problem</th></tr></thead><tbody>
${s.cams.map((c) => html`<tr class="${c.streak >= STREAK_FLAG ? "flag" : ""}"><td>${c.spot} · ${c.name}</td><td><code>${c.youtube_id}</code></td><td>${when(c.lastImage)}</td><td>${c.streak}${c.streak >= STREAK_FLAG ? html` <strong class="err">check the stream ID</strong>` : ""}</td><td class="${c.frozen ? "muted" : "err"}">${c.lastError ?? ""}</td></tr>`)}
</tbody></table>
<h2>Measurements</h2>
<table><thead><tr><th>Station</th><th>Parameter</th><th>Last value</th><th>Measured</th><th>Latest error</th></tr></thead><tbody>
${s.params.map((p) => html`<tr><td>${p.station}</td><td>${p.code}</td><td>${num(p.value, 2, p.unit ?? "")}</td><td>${when(p.observed_at)}</td><td class="err">${p.lastError ?? ""}</td></tr>`)}
</tbody></table>
<h2>Missed slots (last 7 days)</h2>
${s.missed.length ? html`<ul>${s.missed.map((m) => html`<li>${m.spot_name} · ${localDate(new Date(m.slot_time), opts.tz)} ${localTime(new Date(m.slot_time), opts.tz)}</li>`)}</ul>` : html`<p class="muted">None.</p>`}
<h2>Recent events</h2>
${s.events.length
    ? html`<table class="events"><tbody>${s.events.map((e) => html`<tr class="${e.level}"><td>${localDate(new Date(e.at), opts.tz)} ${localTime(new Date(e.at), opts.tz)}</td><td>${e.level}</td><td>${e.source}</td><td>${e.message}</td></tr>`)}</tbody></table>`
    : html`<p class="muted">None.</p>`}`;
}
