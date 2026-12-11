import { html } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

export function layout(opts: { title: string; banner: string[]; configError: string | null; body: Html }): Html {
  return html`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${opts.title} · Surf Archive</title>
<link rel="stylesheet" href="/static/style.css">
<script src="/static/app.js" defer></script>
</head>
<body>
<header class="top"><a class="brand" href="/">Surf Archive</a><nav><a href="/">Today</a> <a href="/status">Status</a></nav></header>
${opts.banner.length || opts.configError
    ? html`<div class="banner" role="alert"><strong>Something needs attention.</strong> ${opts.configError ? html`<span>config.toml has an error (the last valid config is in use).</span> ` : ""}${opts.banner.map((r) => html`<span>${r}</span> `)}<a href="/status">See status</a></div>`
    : ""}
<main>${opts.body}</main>
<footer>Forecast: <a href="https://open-meteo.com/">Open-Meteo.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), using the wave and weather models its best_match option selects (for this coast: Météo-France MFWAM, DWD EWAM and ICON, ECMWF). Measurements: <a href="https://rijkswaterstaatdata.nl/waterdata/">Rijkswaterstaat</a>. Cam images: their owners (linked per image), via YouTube.</footer>
</body>
</html>`;
}
