// GET /api/events[?date=YYYY-MM-DD]  ->  { from, days, events: [...], hidden: {count, channels} }
// Reads the same feed that sport24.gr/tvprogram/ uses (7 days starting at `date`, default
// today in Athens) and drops everything shown on paid channels (Novasports, Magenta Sport, ...).
// Vercel's CDN caches the answer for an hour, so the week's schedule refreshes on its own.

const FEED = "https://tv.24media.gr/service/events";
const DAYS = 7;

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

export default async function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get("date") || "") ? q.get("date") : athensToday();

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
  let hiddenCount = 0;

  for (const e of raw) {
    const channel = e.channel && e.channel.name;
    if (!channel) continue;
    if (PAID.test(channel)) { hiddenCount++; hiddenChannels.add(channel); continue; }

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
    });
  }

  events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.channel.localeCompare(b.channel));

  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).json({
    from: date,
    days: DAYS,
    fetchedAt: new Date().toISOString(),
    events,
    hidden: { count: hiddenCount, channels: [...hiddenChannels].sort() },
  });
}
