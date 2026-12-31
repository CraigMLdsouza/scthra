import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
import { normaliseCardInput, qualityFlags } from "../lib/community.js";

const getDb = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
async function ensureProfile(db, userId) {
  const fallback = "Explorer " + userId.slice(0, 4).toUpperCase();
  await db`INSERT INTO profiles (player_id, display_name) VALUES (${userId}, ${fallback})
    ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()`;
}
const cleanNote = value => String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500);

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
      if (req.query?.mine === "1") {
        const user = await requireUser(req, res);
        if (!user) return authRequired(res);
        const rows = await db`SELECT id, title, category, summary, body, key_takeaway, sources, status,
          moderation_flags, moderation_note, submitted_at, reviewed_at, published_at
          FROM community_cards WHERE author_id = ${user.id}
          ORDER BY created_at DESC LIMIT 30`;
        return res.status(200).json({ cards: rows });
      }
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      const limit = Math.max(1, Math.min(24, Number.parseInt(req.query?.limit || "12", 10) || 12));
      const offset = Math.max(0, Math.min(1000, Number.parseInt(req.query?.offset || "0", 10) || 0));
      const category = String(req.query?.category || "").toUpperCase();
      const rows = category
        ? await db`SELECT c.id, c.title, c.category, c.summary, c.body, c.key_takeaway, c.sources, c.image_url,
            c.published_at, p.display_name AS author_name, p.username AS author_username, p.avatar_url AS author_avatar
            FROM community_cards c JOIN profiles p ON p.player_id = c.author_id
            WHERE c.status = 'approved' AND c.category = ${category}
            ORDER BY c.published_at DESC, c.id ASC LIMIT ${limit} OFFSET ${offset}`
        : await db`SELECT c.id, c.title, c.category, c.summary, c.body, c.key_takeaway, c.sources, c.image_url,
            c.published_at, p.display_name AS author_name, p.username AS author_username, p.avatar_url AS author_avatar
            FROM community_cards c JOIN profiles p ON p.player_id = c.author_id
            WHERE c.status = 'approved'
            ORDER BY c.published_at DESC, c.id ASC LIMIT ${limit} OFFSET ${offset}`;
      return res.status(200).json({ cards: rows });
    }

    const user = await requireUser(req, res);
    if (!user) return authRequired(res);
    await ensureProfile(db, user.id);
    const body = req.body || {};
    const action = String(body.action || "submit");

    if (action === "report") {
      const cardId = String(body.cardId || "");
      const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const reason = String(body.reason || "other");
      const allowed = ["misinformation", "no_sources", "spam", "plagiarism", "abuse", "other"];
      if (!UUID.test(cardId) || !allowed.includes(reason)) return res.status(400).json({ error: "Choose a valid report reason." });
      const card = await db`SELECT id, author_id, status FROM community_cards WHERE id = ${cardId} LIMIT 1`;
      if (!card.length || !["approved", "under_review"].includes(card[0].status)) return res.status(404).json({ error: "This published card is no longer available." });
      if (card[0].author_id === user.id) return res.status(400).json({ error: "You cannot report your own card." });
      const reportDaily = await db`SELECT COUNT(*)::int AS total FROM community_card_reports WHERE reporter_id = ${user.id} AND created_at > NOW() - INTERVAL '1 day'`;
      if (Number(reportDaily[0]?.total || 0) >= 10) return res.status(429).json({ error: "You have reached the daily reporting limit." });
      const inserted = await db`INSERT INTO community_card_reports (card_id, reporter_id, reason, details)
        VALUES (${cardId}, ${user.id}, ${reason}, ${cleanNote(body.details)})
        ON CONFLICT (card_id, reporter_id) DO NOTHING RETURNING id`;
      if (!inserted.length) return res.status(409).json({ error: "You have already reported this card." });
      const counts = await db`SELECT COUNT(*)::int AS total FROM community_card_reports
        WHERE card_id = ${cardId} AND status = 'pending'`;
      if (Number(counts[0]?.total || 0) >= 3) {
        await db`UPDATE community_cards SET status = 'under_review', updated_at = NOW()
          WHERE id = ${cardId} AND status = 'approved'`;
      }
      return res.status(201).json({ reported: true, heldForReview: Number(counts[0]?.total || 0) >= 3 });
    }

    if (!["submit", "revise"].includes(action)) return res.status(400).json({ error: "Unknown action." });
    if (body.acceptedRules !== true) return res.status(400).json({ error: "Confirm the community standards before submitting." });
    if (body.acceptedPolicies !== true) return res.status(400).json({ error: "Confirm the Terms of Service, Privacy Notice and 18+ requirement before submitting." });
    const card = normaliseCardInput(body);
    if (card.errors.length) return res.status(400).json({ error: card.errors[0], errors: card.errors });
    const daily = await db`SELECT COUNT(*)::int AS total FROM community_cards
      WHERE author_id = ${user.id} AND submitted_at >= date_trunc('day', NOW())`;
    if (Number(daily[0]?.total || 0) >= 3) return res.status(429).json({ error: "You have reached the limit of three submissions today. Please refine your drafts and return tomorrow." });

    const currentId = action === "revise" ? String(body.cardId || "") : "00000000-0000-0000-0000-000000000000";
    const duplicate = await db`SELECT id FROM community_cards
      WHERE lower(title) = lower(${card.title}) AND status <> 'rejected' AND id <> ${currentId}::uuid
        AND created_at > NOW() - INTERVAL '180 days'
      LIMIT 1`;
    const flags = qualityFlags(card);
    if (duplicate.length) flags.push("Possible duplicate title — compare with existing knowledge cards.");

    let result;
    if (action === "revise") {
      const cardId = String(body.cardId || "");
      const existing = await db`SELECT id, status FROM community_cards WHERE id = ${cardId} AND author_id = ${user.id} LIMIT 1`;
      if (!existing.length || existing[0].status !== "revision_requested") return res.status(404).json({ error: "This submission is not available for revision." });
      result = await db`UPDATE community_cards SET title = ${card.title}, category = ${card.category}, summary = ${card.summary},
        body = ${card.body}, key_takeaway = ${card.keyTakeaway}, sources = ${JSON.stringify(card.sources)}::jsonb, image_url = ${card.imageUrl},
        status = 'pending', moderation_flags = ${JSON.stringify(flags)}::jsonb, moderation_note = NULL,
        moderator_id = NULL, submitted_at = NOW(), reviewed_at = NULL, published_at = NULL, updated_at = NOW()
        WHERE id = ${cardId} AND author_id = ${user.id}
        RETURNING id, status, moderation_flags, submitted_at`;
    } else {
      result = await db`INSERT INTO community_cards
        (author_id, title, category, summary, body, key_takeaway, sources, image_url, moderation_flags)
        VALUES (${user.id}, ${card.title}, ${card.category}, ${card.summary}, ${card.body}, ${card.keyTakeaway},
          ${JSON.stringify(card.sources)}::jsonb, ${card.imageUrl}, ${JSON.stringify(flags)}::jsonb)
        RETURNING id, status, moderation_flags, submitted_at`;
    }
    const assignment = await db`WITH candidate AS (
      SELECT m.user_id FROM moderators m
      WHERE m.active = true AND m.availability IN ('available','limited')
        AND (SELECT COUNT(*) FROM community_cards c WHERE c.assigned_moderator_id = m.user_id AND c.status IN ('pending','under_review')) < m.max_active_assignments
      ORDER BY (SELECT COUNT(*) FROM community_cards c WHERE c.assigned_moderator_id = m.user_id AND c.status IN ('pending','under_review')) ASC,
        m.last_assigned_at NULLS FIRST
      LIMIT 1 FOR UPDATE SKIP LOCKED
    ), updated AS (
      UPDATE community_cards SET assigned_moderator_id = (SELECT user_id FROM candidate),
        assigned_at = CASE WHEN EXISTS(SELECT 1 FROM candidate) THEN NOW() ELSE NULL END,
        assignment_state = CASE WHEN EXISTS(SELECT 1 FROM candidate) THEN 'assigned' ELSE 'unassigned' END
      WHERE id = ${result[0].id} RETURNING assigned_moderator_id
    )
    UPDATE moderators SET last_assigned_at = NOW() WHERE user_id = (SELECT assigned_moderator_id FROM updated) RETURNING user_id`;
    return res.status(201).json({ card: result[0], assigned: assignment.length > 0, message: "Your card is in the editorial review queue." });
  } catch (error) {
    console.error("SCTHRA community cards API error:", error);
    return res.status(503).json({ error: "The knowledge publishing service is temporarily unavailable." });
  }
}
