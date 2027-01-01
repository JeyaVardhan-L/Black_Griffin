# BlackGriffin

Synthetic traffic for testing and demonstrating live dashboards. BlackGriffin generates simulated website visitors and shows them live: how many are here now, how many visits today, pins dropping on a world map, and a session list. It runs on your computer and makes everything up from a traffic model. It sends no requests to any website or analytics service.

Try it in your browser: https://jeyavardhan-l.github.io/Black_Griffin/

## Run it

You need Node 20 or newer.

```
npm start
```

Then open http://localhost:3000 for the landing page, or http://localhost:3000/console for the live map, sessions and settings. The first start installs the dependencies, which needs an internet connection; after that it works offline. Stop it with Ctrl+C.

| Environment variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | Address to listen on. The default accepts this computer only |
| `DATA_DIR` | `data/` | Where state and sessions are saved |

The settings panel has no login. If you set `HOST=0.0.0.0`, anyone who can reach the port can change the settings.

`npm test` runs the tests.

## Change how the traffic looks

The settings panel covers visitors at once, speed, length of visit and the mix of regions. Changes apply as you make them and are saved.

Everything else is in [`realism.js`](realism.js): places and IP prefixes, browsers, referrers, pages, returning visitors, how much the count wanders, the hour-of-day curve and the size of the log. Edit it and restart. Browser versions age, so update those lists from time to time.

The panel's defaults are also in `realism.js`. Once you have changed a setting in the panel, the saved value is used until you press "Reset to defaults".

## How the simulation works

Visitors arrive at random and each stays for a random time. The arrival rate is the target divided by the average stay, which keeps the count near the target while people come and go. A gentle correction pulls it back when it wanders, and a ceiling on the rate makes a raised target ramp up over a minute or so. Nobody is removed early: when you lower the target, arrivals slow and the count drains.

The level also moves with the hour of day, by up to 20%, and drifts slowly, so the count is often a little above or below the number you set. Visits today goes up by one per arrival and restarts at midnight. On the first run it starts at what this traffic level would have produced since midnight.

At 80 visitors staying about 87 seconds on average, that is roughly 80,000 visits a day. For a smaller total at the same count, raise the length of visit.

The "here now" figure is the average count over the last 10 seconds, so it glides and trails the exact count slightly. Change `countAverageSec` in `realism.js` to adjust it.

Each pin sits on the real latitude and longitude of the visitor's city. Visitors in the same city share a point, so their pins overlap.

## Saved data

- `data/state.json`: settings, today's total and everyone here now, saved every 5 seconds and when you stop with Ctrl+C.
- `data/sessions.jsonl`: finished sessions, one JSON object per line, with IP, place, user agent, referrer, pages and times. The newest 5,000 are kept; the file is trimmed when it reaches twice that.

To start over, stop the simulator and delete the `data` folder.

## Using the data elsewhere

- `ws://localhost:3000/live` sends a `snapshot` on connecting, a `beat` every 2 seconds with the total, the exact `count` and the averaged `shown`, and `events` as visitors arrive, change page, scroll and leave.
- `GET /api/sessions?limit=100` returns finished sessions, newest first.
- `GET /api/config` and `PUT /api/config` read and change the settings.

Messages and session records carry `"simulated": true`, and the console and the landing page preview show a "Simulated data" label. Keep both. This suits demos, design work and testing a live dashboard. Showing these numbers to real visitors as if they were real people is misleading, and consumer-protection rules in many countries prohibit it. For a public site, feed the same display from real analytics.

## The website version

`npm run build` writes the site to `dist/` as plain files. There is no server in that version: the same simulation runs inside each visitor's browser and is saved in that browser's storage, so everyone sees their own crowd. It has no WebSocket, HTTP interface or session file.

`npm run deploy` builds it and publishes it on the `gh-pages` branch, which GitHub Pages serves.

## About the IP addresses

They are random numbers behind rough country prefixes. Some will match addresses that real people use, by chance. They say nothing about those people, and nothing is sent to them. The prefixes are approximations, so a lookup service may place one in a different country.

## Files

| File | What it holds |
|---|---|
| `realism.js` | All the tunable parameters |
| `server/simulator.js` | Arrivals, departures and counts |
| `server/visitor.js` | Builds a visitor and plans their visit |
| `server/index.js` | Web server, WebSocket and timers |
| `server/messages.js`, `server/assets.js` | Message format, and files taken from npm packages |
| `browser/connection.js` | Runs the simulation in the page for the website version |
| `scripts/build.js`, `scripts/deploy.js` | Build and publish the website version |
| `server/config.js`, `server/store.js` | Settings checks, saving to disk |
| `public/index.html`, `home.css`, `home.js` | Landing page |
| `public/console.html`, `console.css`, `console.js` | Console: counts and session list |
| `public/map.js`, `public/settings.js` | The console's map and settings panel |
| `public/tokens.css`, `public/base.css` | Colours, fonts and shared styles |
| `public/art/` | Character texture, water image, lake photograph and icon |

The design is dark only. Its intended typefaces, Cambon and Sohne, are commercial; install them and they are used, otherwise Cormorant Garamond, Inter and IBM Plex Mono stand in. The water images are computer-generated, not photographs; replace `public/art/water-dusk.jpg` and `water-morning.jpg` to use your own.

Map outlines are Natural Earth data from the `world-atlas` package, drawn with Leaflet.

## Licence

MIT. See [LICENSE](LICENSE).
