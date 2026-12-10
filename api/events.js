// GET /api/events[?date=YYYY-MM-DD]  ->  { from, days, events: [...], hidden: {count, channels} }
// Paid-channel broadcasts are included with `paid: true` (the page hides them unless asked).
// Reads the same feed that sport24.gr/tvprogram/ uses (7 days starting at `date`, default
// today in Athens) and drops everything shown on paid channels (Novasports, Magenta Sport, ...).
// Adds every EuroLeague game of those days (euroleaguebasketball.net's API) as "EuroLeague TV".
// Vercel's CDN caches the answer for an hour, so the week's schedule refreshes on its own.

const FEED = "https://tv.24media.gr/service/events";
const DAYS = 7;
const EUROLEAGUE = "https://api-live.euroleague.net/v2/competitions/E/seasons/E{year}/games";
const EL_CHANNEL = "EuroLeague TV";

// Channel names matching this are paid TV and get filtered out.
const PAID = /nova\s*sports?|magenta|cosmote|eurosport|vodafone|dazn|mega\s*sport|sport\s*tv|onsports|cyta|sky\s*sports?|bein|eleven|ote\s*sport/i;

// Tag slugs the feed uses for the kind of sport.
const SPORTS = {
  podosfairo: "Ποδόσφαιρο", basket: "Μπάσκετ", tenis: "Τένις", volley: "Βόλεϊ",
  handball: "Χάντμπολ", "mixanokinitos-athlitismos": "Μηχανοκίνητα", "polemikes-texnes": "Πολεμικές Τέχνες",
  stibos: "Στίβος", kolymvisi: "Κολύμβηση", "polo": "Πόλο", golf: "Γκολφ", podilasia: "Ποδηλασία",
  "Εκπομπή": "Εκπομπή",
};

function athensToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
}

// UTC timestamp -> Athens local { date: "YYYY-MM-DD", time: "HH:MM" }
function athensDateTime(utc) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", year: "numeric",
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(utc)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

function addDays(iso, n) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// euroleaguebasketball.net game-page slug from a club name ("FC Barcelona" -> "fc-barcelona").
function slug(name) {
  return String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
}

// EuroLeague games between `from` and `from + DAYS` (Athens dates). Never throws: on any
// problem the schedule is shown without them.
async function euroleagueGames(from) {
  const [y, m] = from.split("-").map(Number);
  const seasonYear = m >= 7 ? y : y - 1;  // season E2026 = 2026-27
  const to = addDays(from, DAYS);
  try {
    const r = await fetch(EUROLEAGUE.replace("{year}", seasonYear), {
      headers: { "User-Agent": "Mozilla/5.0 (FreeSportsTV)", Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`EuroLeague API answered ${r.status}`);
    const games = (await r.json()).data || [];
    return games.flatMap(g => {
      if (!g.utcDate || /postpon|cancel/i.test(g.gameStatus || "")) return [];
      const { date, time } = athensDateTime(g.utcDate);
      if (date < from || date >= to) return [];
      const home = g.local.club, away = g.road.club;
      // Direct match page (live score, stats, Watch link). euroleague.net now redirects here.
      const url = `https://www.euroleaguebasketball.net/en/euroleague/game-center/${g.season.alias}/${slug(home.name)}-${slug(away.name)}/${g.season.code}/${g.gameCode}/`;
      return [{
        id: `el-${g.identifier}`,
        url,
        date, time,
        title: `${home.abbreviatedName || home.name} - ${away.abbreviatedName || away.name}`,
        desc: [g.phaseType && g.phaseType.name, g.venue && g.venue.name].filter(Boolean).join(" · "),
        channel: EL_CHANNEL,
        sport: "Μπάσκετ",
        league: `EuroLeague ${g.season.alias || ""} · ${g.roundName || "Round " + g.round}`.replace("  ", " "),
        live: false,
      }];
    });
  } catch (e) {
    console.error("EuroLeague:", e.message);
    return [];
  }
}

export default async function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get("date") || "") ? q.get("date") : athensToday();

  const elPromise = euroleagueGames(date);  // runs while the TV feed loads
  let raw;
  try {
    const r = await fetch(`${FEED}?accept=json&date=${date}&days=${DAYS}&pId=3`, {
      headers: { "User-Agent": "Mozilla/5.0 (FreeSportsTV)", Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`feed answered ${r.status}`);
    raw = await r.json();
    if (!Array.isArray(raw)) throw new Error("unexpected feed format");
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: `Δεν ήταν δυνατή η ανάγνωση του προγράμματος (${e.message})` });
  }

  const events = [];
  const hiddenChannels = new Set();

  for (const e of raw) {
    const channel = e.channel && e.channel.name;
    if (!channel) continue;
    const paid = PAID.test(channel);
    if (paid) hiddenChannels.add(channel);

    const tags = e.tags || [];
    const sportTag = tags.find(t => SPORTS[t.name]);
    const league = tags.find(t => t !== sportTag && !/agonistiki|epeisodio/i.test(t.name) && (t.displayName || "").length <= 60);
    const [d, t] = (e.scheduleDate || "").split(" ");
    events.push({
      id: e.id,
      date: e.dateView || d,
      time: e.timeView || (t || "").slice(0, 5),
      title: (e.title || "").trim(),
      desc: (e.description || "").trim(),
      channel,
      sport: sportTag ? SPORTS[sportTag.name] : "Άλλο",
      league: league ? league.displayName : "",
      live: !!e.isLive,
      paid,
    });
  }

  // "Novasports 1HD", "Magenta Sport 3 League" -> "Novasports", "Magenta Sport"
  const provider = ch => ch.replace(/\s*\d.*$|\s+(HD|League|Prime|Start|News|Extra.*|Premier League)$/gi, "").replace(/\d+$/, "");

  // EuroLeague games, unless a free channel already shows a EuroLeague game at that time.
  // Paid-channel airings of the same games are folded into the EuroLeague TV entry ("also on").
  const elGames = await elPromise;
  const isELGame = e => /euroleague/i.test(e.league) && e.sport === "Μπάσκετ";
  const freeEL = new Set(events.filter(e => isELGame(e) && !e.paid).map(e => e.date + e.time));
  const elSlots = new Set(elGames.map(g => g.date + g.time));
  const paidEL = {};
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i], slot = e.date + e.time;
    if (e.paid && isELGame(e) && elSlots.has(slot)) {
      (paidEL[slot] ||= new Set()).add(provider(e.channel));
      events.splice(i, 1);
    }
  }
  for (const g of elGames) {
    if (freeEL.has(g.date + g.time)) continue;
    if (paidEL[g.date + g.time]) g.alsoOn = [...paidEL[g.date + g.time]];
    events.push(g);
  }

  events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.channel.localeCompare(b.channel));

  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).json({
    from: date,
    days: DAYS,
    fetchedAt: new Date().toISOString(),
    events,
    hidden: { count: events.filter(e => e.paid).length, channels: [...hiddenChannels].sort() },
  });
}
