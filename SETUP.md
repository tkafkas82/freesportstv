# Free Sports TV

Shows the week's sports broadcasts from https://www.sport24.gr/tvprogram/ but **only on free-to-air channels**
(ΕΡΤ1, ΕΡΤ2 ΣΠΟΡ, ΣΚΑΪ, Action 24, ...) plus every EuroLeague game (EuroLeague TV). Novasports, Magenta Sport
and other paid channels are filtered out.

## How it works
- sport24.gr's TV page loads its data from `https://tv.24media.gr/service/events?accept=json&date=YYYY-MM-DD&days=7&pId=3`.
- That feed has no CORS headers, so `api/events.js` (Vercel function, no dependencies) fetches it server-side,
  always for the 7 days starting today (Athens time), drops paid channels, and returns JSON.
- Vercel's CDN caches the response for 1 hour (`s-maxage=3600`), so the schedule refreshes automatically
  every week — and every day — with no cron job needed.
- EuroLeague games (all of them, from `api-live.euroleague.net`, the API behind euroleaguebasketball.net) are added
  with channel "EuroLeague TV", times converted to Athens time. Change `EL_CHANNEL` / `euroleagueGames()` in `api/events.js`.
- Paid-channel broadcasts are sent too (`paid: true`); the page shows them only when the
  "Συνδρομητικά" filter chip (left of the sport filters) is on; it is off on every load.
- ▶ Live button (from 10 min before kick-off to 2 h after): free channels open in the Greek TV app
  (github.com/tkafkas82/greektv) — `http://localhost:3000/c/<slug>` when its local server is running,
  else `https://tkafkas82.github.io/greektv/app/#ch=<slug>`; never a Vercel copy. EuroLeague TV opens
  euroleague.tv. Channel → slug map: `GREEKTV_SLUGS` in `index.html`.
- Paid-channel rule: the `PAID` regex at the top of `api/events.js`. Add a name there if a new paid channel shows up.
- `index.html` is the whole UI (day tabs, sport filter, tap an event for its description). Last data is kept in
  localStorage so it opens offline.

## Run locally
    start.bat              # or: node dev-server.js  ->  http://localhost:4760

## Deploy (Vercel)
Push to a GitHub repo and import it in Vercel (no build settings, no env vars).
Bump `CACHE` in `sw.js` on every deploy so installed copies refresh.
