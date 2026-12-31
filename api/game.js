import { neon } from "@neondatabase/serverless";
import { dailyCity, utcDateKey } from "../lib/challenge.js";

const sql = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const cleanName = value => String(value || "").trim().replace(/[<>\u0000-\u001f]/g, "").slice(0, 24);

async function ensureChallenge(db, dateKey) {
  const city = dailyCity(dateKey);
  const cached = await db`SELECT challenge_date, city_slug, city_name, country, target_high_c
    FROM daily_challenges WHERE challenge_date = ${dateKey} LIMIT 1`;
  if (cached.length) return cached[0];

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    daily: "temperature_2m_max",
    timezone: "UTC",
    forecast_days: "1"
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error("Weather provider is temporarily unavailable");
  const weather = await response.json();
  const target = weather.daily?.temperature_2m_max?.[0];
  if (!Number.isFinite(target)) throw new Error("Weather provider returned no forecast");

  await db`INSERT INTO daily_challenges
    (challenge_date, city_slug, city_name, country, latitude, longitude, target_high_c)
    VALUES (${dateKey}, ${city.slug}, ${city.name}, ${city.country}, ${city.latitude}, ${city.longitude}, ${Math.round(target * 10) / 10})
    ON CONFLICT (challenge_date) DO NOTHING`;
  const rows = await db`SELECT challenge_date, city_slug, city_name, country, target_high_c
    FROM daily_challenges WHERE challenge_date = ${dateKey} LIMIT 1`;
  if (!rows.length) throw new Error("Could not initialise today's challenge");
  return rows[0];
}

async function ensureProfile(db, playerId, displayName) {
  const fallback = "Explorer " + playerId.slice(0, 4).toUpperCase();
  const candidate = cleanName(displayName);
  const name = candidate.length >= 2 ? candidate : fallback;
  await db`INSERT INTO profiles (player_id, display_name) VALUES (${playerId}, ${name})
    ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()`;
  return name;
}

async function leaderboard(db, dateKey, playerId = null) {
  return db`SELECT p.display_name, s.points, s.guess_c, s.actual_c, s.created_at, (s.player_id = ${playerId}::uuid) AS is_me
    FROM daily_scores s JOIN profiles p ON p.player_id = s.player_id
    WHERE s.challenge_date = ${dateKey}
    ORDER BY s.points DESC, ABS(s.guess_c - s.actual_c) ASC, s.created_at ASC
    LIMIT 10`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const db = sql();
    const dateKey = utcDateKey();
    const challenge = await ensureChallenge(db, dateKey);
    if (req.method === "GET") {
      const playerId = String(req.query?.playerId || "");
      const myRows = UUID.test(playerId)
        ? await db`SELECT guess_c, actual_c, points FROM daily_scores WHERE player_id = ${playerId} AND challenge_date = ${dateKey} LIMIT 1`
        : [];
      return res.status(200).json({
        date: dateKey,
        city: { name: challenge.city_name, country: challenge.country },
        alreadyPlayed: Boolean(myRows.length),
        myScore: myRows[0] || null,
        leaderboard: await leaderboard(db, dateKey, UUID.test(playerId) ? playerId : null)
      });
    }

    const body = req.body || {};
    const playerId = String(body.playerId || "");
    const guess = Number(body.guessC);
    if (!UUID.test(playerId)) return res.status(400).json({ error: "A valid player ID is required" });
    if (!Number.isFinite(guess) || guess < -60 || guess > 60) return res.status(400).json({ error: "Enter a temperature between -60°C and 60°C" });
    await ensureProfile(db, playerId, body.displayName);
    const existing = await db`SELECT guess_c, actual_c, points FROM daily_scores WHERE player_id = ${playerId} AND challenge_date = ${dateKey} LIMIT 1`;
    if (existing.length) return res.status(200).json({ ...existing[0], alreadyPlayed: true, leaderboard: await leaderboard(db, dateKey, playerId) });

    const actual = Number(challenge.target_high_c);
    const points = Math.max(0, Math.round(1000 * Math.exp(-Math.abs(guess - actual) / 8)));
    const inserted = await db`INSERT INTO daily_scores (player_id, challenge_date, city_slug, guess_c, actual_c, points)
      VALUES (${playerId}, ${dateKey}, ${challenge.city_slug}, ${Math.round(guess * 10) / 10}, ${actual}, ${points})
      ON CONFLICT (player_id, challenge_date) DO NOTHING
      RETURNING guess_c, actual_c, points`;
    const result = inserted[0] || (await db`SELECT guess_c, actual_c, points FROM daily_scores WHERE player_id = ${playerId} AND challenge_date = ${dateKey} LIMIT 1`)[0];
    return res.status(200).json({ ...result, alreadyPlayed: !inserted.length, leaderboard: await leaderboard(db, dateKey, playerId) });
  } catch (error) {
    console.error("SCTHRA game API error:", error);
    return res.status(503).json({ error: "The daily challenge is temporarily unavailable. Please try again shortly." });
  }
}
