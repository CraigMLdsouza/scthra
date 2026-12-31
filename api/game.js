import { neon } from "@neondatabase/serverless";
import { dailyCity, utcDateKey } from "../lib/challenge.js";
import { requireUser, authRequired } from "../lib/auth.js";

const sql = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
const cleanName = value => String(value || "").trim().replace(/[<>\u0000-\u001f]/g, "").slice(0, 24);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const parseJson = value => {
  if (!value) return null;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return null; }
};

function getRetryAfterSeconds(headers, fallbackSeconds = 60) {
  const raw = headers?.get?.("retry-after");
  if (raw) {
    const numeric = Number(raw);
    const seconds = Number.isFinite(numeric) ? numeric : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
    if (Number.isFinite(seconds) && seconds > 0) return Math.max(1, Math.min(86400, Math.ceil(seconds)));
  }
  const reset = Number(headers?.get?.("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) {
    return Math.max(1, Math.min(86400, Math.ceil(reset - Date.now() / 1000)));
  }
  return fallbackSeconds;
}

async function fetchOpenMeteo(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(9000)
      });
      const rateLimited = response.status === 429 ||
        (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
      if (rateLimited) {
        const error = new Error("The weather provider is rate-limited.");
        error.status = 429;
        error.retryAfterSeconds = getRetryAfterSeconds(response, 60);
        throw error;
      }
      if (!response.ok) {
        const error = new Error("Weather provider returned " + response.status);
        error.status = response.status;
        const rawRetry = response.headers.get("retry-after");
        if (rawRetry) error.retryAfterSeconds = getRetryAfterSeconds(response, 60);
        const transient = [408, 425, 500, 502, 503, 504].includes(response.status);
        if (transient && attempt === 0 && (!error.retryAfterSeconds || error.retryAfterSeconds <= 1)) {
          await sleep(250 + Math.floor(Math.random() * 200));
          continue;
        }
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (error.status || attempt === 1) {
        if (!error.retryAfterSeconds && !error.status) {
          error.status = 503;
          error.retryAfterSeconds = 30;
        }
        throw error;
      }
      await sleep(200 + Math.floor(Math.random() * 250));
    }
  }
  const error = new Error("The weather provider did not respond.");
  error.status = 503;
  error.retryAfterSeconds = 30;
  throw error;
}

async function persistChallenge(db, dateKey, payload) {
  await db.query(
    "INSERT INTO daily_challenges (challenge_date, city_slug, city_name, country, latitude, longitude, target_high_c) " +
    "VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (challenge_date) DO NOTHING",
    [dateKey, payload.city_slug, payload.city_name, payload.country, payload.latitude, payload.longitude, payload.target_high_c]
  );
  const rows = await db`SELECT challenge_date, city_slug, city_name, country, target_high_c
    FROM daily_challenges WHERE challenge_date = ${dateKey} LIMIT 1`;
  if (!rows.length) throw new Error("Could not initialise today's challenge");
  return rows[0];
}

async function ensureChallenge(db, dateKey) {
  const existing = await db`SELECT challenge_date, city_slug, city_name, country, target_high_c
    FROM daily_challenges WHERE challenge_date = ${dateKey} LIMIT 1`;
  if (existing.length) return existing[0];

  let rows = await db.query(
    "SELECT status, payload, updated_at FROM daily_game_content " +
    "WHERE challenge_date = $1 AND game_id = 'temperature' LIMIT 1",
    [dateKey]
  );
  if (rows[0]?.status === "ready" && rows[0]?.payload) {
    const cached = parseJson(rows[0].payload);
    if (cached) return persistChallenge(db, dateKey, cached);
    await db.query(
      "UPDATE daily_game_content SET status = 'pending', payload = NULL, updated_at = NOW() - INTERVAL '121 seconds' " +
      "WHERE challenge_date = $1 AND game_id = 'temperature' AND status = 'ready'",
      [dateKey]
    );
    rows = await db.query(
      "SELECT status, payload, updated_at FROM daily_game_content " +
      "WHERE challenge_date = $1 AND game_id = 'temperature' LIMIT 1",
      [dateKey]
    );
  }

  let claimed = false;
  if (!rows.length) {
    const inserted = await db.query(
      "INSERT INTO daily_game_content (challenge_date, game_id, status) " +
      "VALUES ($1, 'temperature', 'pending') ON CONFLICT (challenge_date, game_id) DO NOTHING " +
      "RETURNING challenge_date",
      [dateKey]
    );
    claimed = inserted.length > 0;
  } else if (!rows[0].updated_at || new Date(rows[0].updated_at).getTime() < Date.now() - 120000) {
    const updated = await db.query(
      "UPDATE daily_game_content SET status = 'pending', payload = NULL, updated_at = NOW() " +
      "WHERE challenge_date = $1 AND game_id = 'temperature' AND status = 'pending' " +
      "AND updated_at < NOW() - INTERVAL '120 seconds' RETURNING challenge_date",
      [dateKey]
    );
    claimed = updated.length > 0;
  }

  if (claimed) {
    try {
      const city = dailyCity(dateKey);
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: String(city.latitude),
        longitude: String(city.longitude),
        daily: "temperature_2m_max",
        timezone: "UTC",
        forecast_days: "1"
      }).toString();
      const weather = await fetchOpenMeteo(url);
      const target = weather.daily?.temperature_2m_max?.[0];
      if (!Number.isFinite(target)) {
        const error = new Error("Weather provider returned no forecast.");
        error.status = 503;
        error.retryAfterSeconds = 60;
        throw error;
      }
      const payload = {
        city_slug: city.slug,
        city_name: city.name,
        country: city.country,
        latitude: city.latitude,
        longitude: city.longitude,
        target_high_c: Math.round(target * 10) / 10
      };
      const challenge = await persistChallenge(db, dateKey, payload);
      await db.query(
        "UPDATE daily_game_content SET status = 'ready', payload = $2::jsonb, updated_at = NOW() " +
        "WHERE challenge_date = $1 AND game_id = 'temperature'",
        [dateKey, JSON.stringify(payload)]
      );
      return challenge;
    } catch (error) {
      const retryAfter = Number(error?.retryAfterSeconds || 0) || 60;
      const retryOffset = Math.max(0, Math.min(86280, retryAfter - 120));
      await db.query(
        "UPDATE daily_game_content SET updated_at = NOW() + ($2::int * INTERVAL '1 second') " +
        "WHERE challenge_date = $1 AND game_id = 'temperature' AND status = 'pending'",
        [dateKey, retryOffset]
      );
      throw error;
    }
  }

  for (let attempt = 0; attempt < 12; attempt++) {
    await sleep(350);
    rows = await db.query(
      "SELECT status, payload, updated_at FROM daily_game_content " +
      "WHERE challenge_date = $1 AND game_id = 'temperature' LIMIT 1",
      [dateKey]
    );
    if (rows[0]?.status === "ready" && rows[0]?.payload) {
      const cached = parseJson(rows[0].payload);
      if (cached) return persistChallenge(db, dateKey, cached);
    }
  }

  const updatedAt = rows[0]?.updated_at ? new Date(rows[0].updated_at).getTime() : 0;
  const reclaimAt = updatedAt ? updatedAt + 120000 : Date.now() + 15000;
  const retryAfterSeconds = Math.max(5, Math.min(86400, Math.ceil((reclaimAt - Date.now()) / 1000)));
  const error = new Error("Today's weather challenge is being prepared or is waiting for the provider's rate limit to reset.");
  error.status = 503;
  error.retryAfterSeconds = retryAfterSeconds;
  throw error;
}

async function ensureProfile(db, playerId) {
  const fallback = "Explorer " + playerId.slice(0,4).toUpperCase();
  await db`INSERT INTO profiles (player_id, display_name) VALUES (${playerId}, ${fallback}) ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()`;
}
async function leaderboard(db, dateKey, playerId = null) {
  return db`SELECT p.display_name, s.points, s.guess_c, s.actual_c, s.created_at, (s.player_id = ${playerId}::uuid) AS is_me
    FROM daily_scores s JOIN profiles p ON p.player_id = s.player_id WHERE s.challenge_date = ${dateKey}
    ORDER BY s.points DESC, ABS(s.guess_c-s.actual_c) ASC, s.created_at ASC LIMIT 10`;
}

function sendUnavailable(res, error) {
  const retryAfterSeconds = Math.max(1, Math.min(86400, Number(error?.retryAfterSeconds || 0) || 30));
  res.setHeader("Retry-After", String(retryAfterSeconds));
  return res.status(503).json({
    error: "The daily challenge is temporarily unavailable. Please retry in about " + retryAfterSeconds + " seconds.",
    retryAfterSeconds
  });
}

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  if (!["GET","POST"].includes(req.method)) {
    res.setHeader("Allow","GET, POST");
    return res.status(405).json({error:"Method not allowed"});
  }
  try {
    const user = await requireUser(req, res);
    if (!user) return authRequired(res);
    const db = sql(), dateKey = utcDateKey(), challenge = await ensureChallenge(db,dateKey);
    if (req.method === "GET") {
      const myRows = await db`SELECT guess_c, actual_c, points FROM daily_scores WHERE player_id = ${user.id} AND challenge_date = ${dateKey} LIMIT 1`;
      return res.status(200).json({date:dateKey,city:{name:challenge.city_name,country:challenge.country},alreadyPlayed:Boolean(myRows.length),myScore:myRows[0]||null,leaderboard:await leaderboard(db,dateKey,user.id)});
    }
    const body=req.body||{}, guess=Number(body.guessC);
    if (!Number.isFinite(guess)||guess < -60||guess>60) return res.status(400).json({error:"Enter a temperature between -60°C and 60°C"});
    await ensureProfile(db,user.id);
    const name=cleanName(body.displayName);
    if (name.length>=2) await db`UPDATE profiles SET display_name=${name}, updated_at=NOW() WHERE player_id=${user.id}`;
    const existing=await db`SELECT guess_c,actual_c,points FROM daily_scores WHERE player_id=${user.id} AND challenge_date=${dateKey} LIMIT 1`;
    if (existing.length) return res.status(200).json({...existing[0],alreadyPlayed:true,leaderboard:await leaderboard(db,dateKey,user.id)});
    const actual=Number(challenge.target_high_c), points=Math.max(0,Math.round(1000*Math.exp(-Math.abs(guess-actual)/8)));
    const inserted=await db`INSERT INTO daily_scores (player_id,challenge_date,city_slug,guess_c,actual_c,points)
      VALUES (${user.id},${dateKey},${challenge.city_slug},${Math.round(guess*10)/10},${actual},${points})
      ON CONFLICT (player_id,challenge_date) DO NOTHING RETURNING guess_c,actual_c,points`;
    const result=inserted[0]||(await db`SELECT guess_c,actual_c,points FROM daily_scores WHERE player_id=${user.id} AND challenge_date=${dateKey} LIMIT 1`)[0];
    return res.status(200).json({...result,alreadyPlayed:!inserted.length,leaderboard:await leaderboard(db,dateKey,user.id)});
  } catch(error) {
    console.error("SCTHRA game API error:",error);
    return sendUnavailable(res,error);
  }
}
