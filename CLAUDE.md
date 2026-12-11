# Surf Archive — project brief

## The idea

I want a personal archive of surf conditions that builds itself over time. It runs on my Mac home server.

Several times a day during daylight, the system should capture a moment at one or more surf spots:

- **A snapshot** from a 24/7 YouTube surf cam livestream (the cams listed on goedegolven.nl).
- **The measured conditions** at that moment: waves, swell and wind.
- **The forecast for that same moment**, as it stood when the snapshot was taken. Old forecasts are hard to find later, so they need to be saved as we go.

All captures should be viewable on a simple web page that's easy to browse and filter by date (and by spot, once there's more than one).

The point is to look back later and compare what the forecast said, what the measurements showed and what the sea actually looked like.

## Requirements

- Runs unattended on the Mac and keeps working through restarts, sleep and temporary failures.
- Captures only during daylight, at a regular interval of a few hours. The interval should be easy to change.
- Spots and cams are configurable, and adding or removing one is easy. None are defined yet.
- The web page is reachable from my other devices, on the home network and remotely.
- Data is kept long-term and stored in a way that stays manageable as it grows.
- Low maintenance: if something breaks (a stream is offline, a data source changes), it should fail gracefully and be easy to notice.

## Out of scope for now

- Continuous video recording.
- Public hosting.

## How to approach this

- The specifics are up to you: data sources, tools, storage, scheduling, web stack and project layout. Research the options and propose an approach before building, with a short rationale and any trade-offs.
- Prefer open and free data sources, and respect their terms of use.
- Ask me before installing system-wide software or making decisions that are hard to reverse.
- Build in small steps and check that each part works on its own before connecting them.
- Once the approach is agreed, record the chosen design and decisions in this file.

## Chosen design

The full design is in [docs/designs/surf-archive.md](docs/designs/surf-archive.md)
(index: [docs/designs/SITEMAP.md](docs/designs/SITEMAP.md)). Keep it in step with the code.

Decisions made with the owner (2026-12-10/11):

- **Server:** the Mac mini on the tailnet runs the archive. This MacBook Pro is only for development.
- **Stack:** TypeScript on Node 24 LTS, with no build step. The owner chose one language for the collector, server and any future browser code over Python or Go.
- **Snapshots:** YouTube's public live preview image (`i.ytimg.com/vi/<id>/maxresdefault_live.jpg`), not frames grabbed from the stream. The owner accepted the trade-off: lower quality and up to a few minutes old, but no stream download and no yt-dlp upkeep.
- **Sources:** Open-Meteo `best_match` (forecast) and Rijkswaterstaat WaterWebservices (measurements); both are free and open.
- **First spot:** Scheveningen with its 4 goedegolven.nl cams. More spots are config edits.
  On 2026-12-11 Hartbeach and Aloha De Noord were removed because YouTube's preview image for them
  was frozen, then re-added the same day: a frozen preview (same hash as last time) is now skipped,
  not stored, and doesn't raise the banner. Frame grabs (yt-dlp) were declined for now.
- **Scheduling:** a launchd tick every 10 minutes. Slots are whole hours, daylight only, default every 3 hours.
- **Remote access:** `tailscale serve`, private to the tailnet. Tailscale is already installed on both Macs.

The design was reviewed with the Elephant-Goldfish Model (EGM, google/elephant-goldfish-model): fresh-context
reviewer agents check the design document, and their reports are kept in the folder named below.

EGM artifact directory: .dev/docs
