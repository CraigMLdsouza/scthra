import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";

const getDb = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
const isModerator = user => {
  const allow = String(process.env.SCTHRA_MODERATOR_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email && allow.includes(user.email.toLowerCase()));
};
const cleanNote = value => String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 1000);

async function ensureProfile(db, user) {
  const fallback = "Editor " + user.id.slice(0, 4).toUpperCase();
  await db`INSERT INTO profiles (player_id, display_name) VALUES (${user.id}, ${fallback})
    ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()`;
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const user = await requireUser(req);
    if (!user) return authRequired(res);
    if (!isModerator(user)) return res.status(403).json({
      error: process.env.SCTHRA_MODERATOR_EMAILS ? "This Google account is not authorised to moderate SCTHRA." : "Moderator access has not been configured yet."
    });
    const db = getDb();
    if (req.method === "GET") {
      const rows = await db`SELECT c.id, c.author_id, c.title, c.category, c.summary, c.body, c.key_takeaway,
        c.sources, c.status, c.moderation_flags, c.moderation_note, c.submitted_at, c.published_at,
        p.display_name AS author_name,
        COUNT(r.id)::int AS report_count,
        COALESCE(json_agg(json_build_object('reason', r.reason, 'details', r.details, 'created_at', r.created_at))
          FILTER (WHERE r.id IS NOT NULL AND r.status = 'pending'), '[]'::json) AS reports
        FROM community_cards c
        JOIN profiles p ON p.player_id = c.author_id
        LEFT JOIN community_card_reports r ON r.card_id = c.id
        WHERE c.status IN ('pending','under_review')
        GROUP BY c.id, p.display_name
        ORDER BY CASE WHEN c.status = 'under_review' THEN 0 ELSE 1 END, c.submitted_at ASC
        LIMIT 100`;
      return res.status(200).json({ cards: rows, moderator: true });
    }
    const body = req.body || {}, action = String(body.action || ""), cardId = String(body.cardId || ""), note = cleanNote(body.note);
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const statusByAction = { approve: "approved", reject: "rejected", request_revision: "revision_requested", remove: "removed", restore: "approved", hold: "under_review" };
    if (!UUID.test(cardId) || !Object.prototype.hasOwnProperty.call(statusByAction, action)) return res.status(400).json({ error: "Choose a valid moderation action." });
    if (["reject","request_revision","remove","hold"].includes(action) && note.length < 8) return res.status(400).json({ error: "Add a clear moderation note (at least 8 characters)." });
    await ensureProfile(db, user);
    const status = statusByAction[action];
    const changed = await db`UPDATE community_cards SET status = ${status}, moderation_note = ${note || null},
      moderator_id = ${user.id}, reviewed_at = NOW(),
      published_at = CASE WHEN ${status} = 'approved' THEN COALESCE(published_at, NOW()) ELSE NULL END,
      updated_at = NOW()
      WHERE id = ${cardId} RETURNING id, status, title`;
    if (!changed.length) return res.status(404).json({ error: "Knowledge card not found." });
    await db`INSERT INTO community_moderation_actions (card_id, moderator_id, action, note)
      VALUES (${cardId}, ${user.id}, ${action}, ${note})`;
    if (["approve","reject","request_revision","remove","restore"].includes(action)) {
      await db`UPDATE community_card_reports SET status = 'resolved' WHERE card_id = ${cardId} AND status = 'pending'`;
    }
    return res.status(200).json({ card: changed[0], message: "Moderation decision saved." });
  } catch (error) {
    console.error("SCTHRA moderation API error:", error);
    return res.status(503).json({ error: "The moderation service is temporarily unavailable." });
  }
}
