import { neon } from "@neondatabase/serverless";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NAME = value => String(value || "").trim().replace(/[<>\u0000-\u001f]/g, "").slice(0, 24);
const safeUrl = value => {
  try { const url = new URL(String(value || "")); return ["http:", "https:"].includes(url.protocol) ? url.href.slice(0, 2048) : ""; }
  catch { return ""; }
};
const getDb = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
async function ensureProfile(db, playerId, displayName) {
  const fallback = "Explorer " + playerId.slice(0, 4).toUpperCase();
  const name = NAME(displayName) || fallback;
  await db`INSERT INTO profiles (player_id, display_name) VALUES (${playerId}, ${name})
    ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()`;
}
function cleanPreferences(value) {
  const allowed = ["AI","TECH","SCIENCE","BUSINESS","COSMOS","EARTH","ART","HISTORY","CULTURE","ARCHIVE","BOOKS","VERSE"];
  const source = value && typeof value === "object" ? value : {};
  const weights = {};
  for (const key of allowed) {
    const n = Number(source.weights?.[key]);
    if (Number.isFinite(n)) weights[key] = Math.max(0.15, Math.min(3.2, n));
  }
  return { weights, disabled: Array.isArray(source.disabled) ? source.disabled.filter(x => allowed.includes(x)).slice(0, allowed.length) : [] };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const db = getDb();
    if (req.method === "GET") {
      const playerId = String(req.query?.playerId || "");
      if (!UUID.test(playerId)) return res.status(400).json({ error: "A valid player ID is required" });
      const profiles = await db`SELECT player_id, display_name, created_at FROM profiles WHERE player_id = ${playerId} LIMIT 1`;
      if (!profiles.length) return res.status(200).json({ profile: null, saved: [], preferences: null });
      const [saved, prefs, scores] = await Promise.all([
        db`SELECT item_id, title, source_url, domain, accent, saved_at FROM saved_items WHERE player_id = ${playerId} ORDER BY saved_at DESC LIMIT 200`,
        db`SELECT preferences FROM user_preferences WHERE player_id = ${playerId} LIMIT 1`,
        db`SELECT challenge_date, points, guess_c, actual_c FROM daily_scores WHERE player_id = ${playerId} ORDER BY challenge_date DESC LIMIT 365`
      ]);
      return res.status(200).json({ profile: profiles[0], saved, preferences: prefs[0]?.preferences || null, scores });
    }

    const body = req.body || {};
    const playerId = String(body.playerId || "");
    if (!UUID.test(playerId)) return res.status(400).json({ error: "A valid player ID is required" });
    const action = String(body.action || "profile");
    await ensureProfile(db, playerId, body.displayName);

    if (action === "profile") {
      const name = NAME(body.displayName);
      if (name.length < 2) return res.status(400).json({ error: "Display name must be 2–24 characters" });
      const rows = await db`UPDATE profiles SET display_name = ${name}, updated_at = NOW() WHERE player_id = ${playerId} RETURNING player_id, display_name, created_at`;
      return res.status(200).json({ profile: rows[0] });
    }
    if (action === "save") {
      const item = body.item || {};
      const itemId = String(item.id || "").slice(0, 256);
      const title = String(item.title || "").trim().slice(0, 500);
      const url = safeUrl(item.sourceUrl);
      const domain = String(item.domain || "ARCHIVE").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
      const accent = /^#[0-9a-f]{6}$/i.test(String(item.accent || "")) ? item.accent : null;
      if (!itemId || !title || !url) return res.status(400).json({ error: "A valid saved item is required" });
      await db`INSERT INTO saved_items (player_id, item_id, title, source_url, domain, accent)
        VALUES (${playerId}, ${itemId}, ${title}, ${url}, ${domain}, ${accent})
        ON CONFLICT (player_id, item_id) DO UPDATE SET title = EXCLUDED.title, source_url = EXCLUDED.source_url, domain = EXCLUDED.domain, accent = EXCLUDED.accent, saved_at = NOW()`;
      return res.status(200).json({ saved: true });
    }
    if (action === "unsave") {
      const itemId = String(body.itemId || "").slice(0, 256);
      await db`DELETE FROM saved_items WHERE player_id = ${playerId} AND item_id = ${itemId}`;
      return res.status(200).json({ saved: false });
    }
    if (action === "preferences") {
      const preferences = cleanPreferences(body.preferences);
      await db`INSERT INTO user_preferences (player_id, preferences) VALUES (${playerId}, ${JSON.stringify(preferences)}::jsonb)
        ON CONFLICT (player_id) DO UPDATE SET preferences = EXCLUDED.preferences, updated_at = NOW()`;
      return res.status(200).json({ preferences });
    }
    return res.status(400).json({ error: "Unknown action" });
  } catch (error) {
    console.error("SCTHRA profile API error:", error);
    return res.status(503).json({ error: "Cloud sync is temporarily unavailable." });
  }
}
