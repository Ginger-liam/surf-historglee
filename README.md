# Surf Archive

A self-building personal archive of surf conditions. Several times a day during daylight it captures, per spot:

- a snapshot from each configured YouTube surf-cam livestream (the public live preview image),
- the measured waves, swell, wind and water level ([Rijkswaterstaat](https://rijkswaterstaatdata.nl/waterdata/) open data),
- the [Open-Meteo](https://open-meteo.com/) forecast as it stood at that moment (the full 7-day run is kept).

A small web page shows each day's captures with a Forecast vs Measured table, plus a status page that flags dead cams and data sources. It runs unattended on a Mac with two launchd user agents.

## Requirements

- macOS, Node 24 (`brew install node@24`, or nvm with the included `.nvmrc`)
- No other system software; npm dependencies are pure JavaScript

## Quick start

```sh
npm install
npm test                                   # unit tests, recorded API fixtures
npm run cli -- slots                       # today's capture slots per spot
npm run cli -- check cams                  # fetch the cam images once (saved to data/check/)
npm run cli -- check obs                   # latest measurements
npm run cli -- check forecast              # forecast summary
npm run cli -- capture --spot scheveningen # one manual capture into the archive
npm run serve                              # web page on http://localhost:8787
```

Install as background jobs (a tick every 10 minutes, plus the web server):

```sh
deploy/install.sh     # NODE=/path/to/node24 to choose a binary
deploy/uninstall.sh   # removes the jobs; data is kept
```

## Configuration

Spots, cams, measurement stations and the capture interval live in [`config.toml`](config.toml). Changes apply at the next tick without a restart.

## Design

The design, its decisions and alternatives are in [`docs/designs/surf-archive.md`](docs/designs/surf-archive.md). It was reviewed with the [Elephant-Goldfish Model](https://github.com/google/elephant-goldfish-model) (fresh-context reviewer agents). Their reports are in [`.dev/docs/`](.dev/docs/).

## Data and attribution

- Forecast: Open-Meteo.com, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Free for non-commercial use.
- Measurements: Rijkswaterstaat (open data).
- Cam images: their owners, via YouTube. The archive is personal and not public; captured images are not part of this repository.
