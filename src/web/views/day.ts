import { html } from "hono/html";
import type { CaptureView, ObservationView } from "../queries.ts";
import { age, compass, num, wind } from "../format.ts";
import { localTime } from "../../time.ts";

const badge = (status: string) => html`<span class="badge ${status}">${status}</span>`;

function measured(obs: ObservationView[], param: string, fmt: (v: number) => string, tz: string, at: string) {
  const o = obs.find((x) => x.param === param);
  if (!o) return html`<span class="muted">–</span>`;
  if (o.value === null) return html`<span class="muted" title="${o.error ?? ""}">– <small>${o.station}: ${o.error ?? "no value"}</small></span>`;
  const when = o.observed_at ? localTime(new Date(o.observed_at), tz) : "";
  const stale = o.stale === 1 && o.observed_at;
  return html`<span class="${stale ? "stale" : ""}">${fmt(o.value)} <small>${o.station} ${when}${stale ? html` · ${age(Date.parse(at) - Date.parse(o.observed_at!))} old` : ""}</small></span>`;
}

function table(c: CaptureView, tz: string) {
  const h = c.forecast?.hour ?? null;
  const o = c.observations;
  const at = c.captured_at ?? c.slot_time;
  const m = (param: string, fmt: (v: number) => string) => measured(o, param, fmt, tz, at);
  const f = <T>(v: T | null | undefined, fmt: (v: T) => string) => (h && v !== null && v !== undefined ? fmt(v) : "–");
  const swell = h && h.swell_height !== null ? `${num(h.swell_height, 1, "m")}, ${num(h.swell_period, 1, "s")}, ${compass(h.swell_direction)}` : "–";
  const swell2 = h && h.swell2_height !== null ? `${num(h.swell2_height, 1, "m")}, ${num(h.swell2_period, 1, "s")}, ${compass(h.swell2_direction)}` : "–";
  const windWaves = h && h.wind_wave_height !== null ? `${num(h.wind_wave_height, 1, "m")}, ${num(h.wind_wave_period, 1, "s")}, ${compass(h.wind_wave_direction)}` : "–";
  const fWind = h && h.wind_speed !== null ? `${wind(h.wind_speed)}, gusts ${wind(h.wind_gusts)}, ${compass(h.wind_direction)}` : "–";
  return html`<table class="fvm">
<thead><tr><th></th><th>Forecast <small>(Open-Meteo${h ? `, ${localTime(new Date(h.valid_time), tz)}` : ""})</small></th><th>Measured <small>(Rijkswaterstaat)</small></th></tr></thead>
<tbody>
<tr><th>Wave height</th><td>${f(h?.wave_height, (v) => num(v, 2, "m"))}</td><td>${m("wave_height", (v) => num(v, 2, "m"))}</td></tr>
<tr><th>Mean period</th><td>${f(h?.wave_period, (v) => num(v, 1, "s"))}</td><td>${m("wave_period_mean", (v) => num(v, 1, "s"))}</td></tr>
<tr><th>Peak period</th><td>${f(h?.swell_peak_period, (v) => num(v, 1, "s"))}</td><td>${m("wave_period_peak", (v) => num(v, 1, "s"))}</td></tr>
<tr><th>Wave direction</th><td>${f(h?.wave_direction, compass)}</td><td>${m("wave_direction", compass)}</td></tr>
<tr><th>Swell</th><td>${swell}</td><td>${m("swell_direction", compass)}</td></tr>
<tr><th>Secondary swell</th><td>${swell2}</td><td class="muted">not measured</td></tr>
<tr><th>Wind waves</th><td>${windWaves}</td><td class="muted">not measured</td></tr>
<tr><th>Wind</th><td>${fWind}</td><td>${m("wind_speed", wind)}${o.some((x) => x.param === "wind_direction") ? html`, ${m("wind_direction", compass)}` : ""}</td></tr>
<tr><th>Water level</th><td>${f(h?.sea_level, (v) => num(v, 2, "m MSL"))}</td><td>${m("water_level", (v) => num(v, 2, "m NAP"))}</td></tr>
</tbody></table>
${c.forecast
    ? html`<p class="meta">Forecast fetched ${localTime(new Date(c.forecast.fetched_at), tz)} · model ${c.forecast.model} · grid marine ${c.forecast.marine_grid ?? "–"}, wind ${c.forecast.weather_grid ?? "–"}${c.forecast.error ? html` · <span class="err">${c.forecast.error}</span>` : ""}</p>`
    : ""}`;
}

function capture(c: CaptureView, tz: string, showSpot: boolean) {
  const slot = localTime(new Date(c.slot_time), tz);
  if (c.status === "missed") return html`<section class="capture missed"><h2>${slot}${showSpot ? ` · ${c.spot_name}` : ""} · missed <small>(no capture was made)</small></h2></section>`;
  return html`<section class="capture" id="c${c.id}">
<h2>${slot}${showSpot ? ` · ${c.spot_name}` : ""} ${badge(c.status)} <small>captured ${c.captured_at ? localTime(new Date(c.captured_at), tz) : "–"}${c.manual ? " · manual" : ""}</small></h2>
<div class="cams">${c.snapshots.filter((s) => s.status !== "stale").map(
    (s) => html`<figure class="cam">
${s.path ? html`<a href="/images/${s.path.replace(/^images\//, "")}"><img src="/images/${s.path.replace(/^images\//, "")}" loading="lazy" alt="${s.cam_name} at ${slot}" width="1280" height="720"></a>` : html`<div class="noimg">no image</div>`}
<figcaption>${s.credit_url ? html`<a href="${s.credit_url}" rel="noopener">${s.cam_name}</a>` : s.cam_name}${s.status !== "ok" ? html` ${badge(s.status)} <small class="err">${s.error ?? ""}</small>` : ""}</figcaption>
</figure>`,
  )}</div>
${table(c, tz)}
</section>`;
}

export function dayView(opts: {
  date: string; prev: string; next: string; today: string; tz: string;
  spots: { id: string; name: string }[]; spot: string | undefined; captures: CaptureView[];
}) {
  const q = opts.spot ? `?spot=${encodeURIComponent(opts.spot)}` : "";
  const showSpot = opts.spots.length > 1 && !opts.spot;
  return html`<nav class="day">
<a href="/day/${opts.prev}${q}" rel="prev">← ${opts.prev}</a>
<input type="date" id="date" value="${opts.date}" aria-label="Date">
<a href="/day/${opts.next}${q}" rel="next">${opts.next} →</a>
${opts.date !== opts.today ? html`<a href="/day/${opts.today}${q}">Today</a>` : ""}
${opts.spots.length > 1
    ? html`<select id="spot" aria-label="Spot"><option value="">All spots</option>${opts.spots.map((s) => html`<option value="${s.id}"${s.id === opts.spot ? " selected" : ""}>${s.name}</option>`)}</select>`
    : ""}
</nav>
<h1>${opts.date}</h1>
${opts.captures.length ? opts.captures.map((c) => capture(c, opts.tz, showSpot)) : html`<p class="empty">No captures for this day.</p>`}`;
}
