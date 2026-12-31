import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const clean = (value, limit) => Array.from(String(value || ""))
  .filter(character => { const code = character.charCodeAt(0); return code >= 32 && code !== 127; })
  .join("").trim().slice(0, limit);
const allowed = ["AI","TECH","SCIENCE","BUSINESS","COSMOS","EARTH","ART","HISTORY","CULTURE","ARCHIVE","BOOKS","WRITING","FACT_CHECKING"];

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const user = await requireUser(req);
    if (!user) return authRequired(res);
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Application service is not configured." });
    const sql = neon(process.env.DATABASE_URL);
    const body = req.body || {};
    const motivation = clean(body.motivation, 1600);
    const experience = clean(body.experience, 1600);
    const availability = String(body.availability || "flexible");
    const expertise = Array.isArray(body.expertise)
      ? [...new Set(body.expertise.filter(value => allowed.includes(value)))].slice(0, 8)
      : [];
    if (body.acceptedStandards !== true || body.acceptedPolicies !== true) {
      return res.status(400).json({ error: "Confirm the community standards, age requirement and Terms/Privacy notices before applying." });
    }
    if (motivation.length < 100) return res.status(400).json({ error: "Please explain your motivation in at least 100 characters." });
    if (!["flexible", "1-3h", "3-6h", "6-10h", "10h-plus"].includes(availability)) {
      return res.status(400).json({ error: "Choose a valid availability range." });
    }

    await sql`INSERT INTO profiles(player_id, display_name)
      VALUES(${user.id}, ${"Explorer " + user.id.slice(0, 4).toUpperCase()})
      ON CONFLICT(player_id) DO NOTHING`;
    const profiles = await sql`SELECT display_name, username FROM profiles WHERE player_id = ${user.id} LIMIT 1`;
    const rows = await sql`INSERT INTO moderator_applications
      (user_id, email, motivation, experience, expertise, availability, status, updated_at)
      VALUES (${user.id}, ${user.email || ""}, ${motivation}, ${experience}, ${expertise}, ${availability}, 'pending', NOW())
      ON CONFLICT(user_id) DO UPDATE SET
        email = EXCLUDED.email, motivation = EXCLUDED.motivation, experience = EXCLUDED.experience,
        expertise = EXCLUDED.expertise, availability = EXCLUDED.availability,
        status = CASE WHEN moderator_applications.status IN ('approved','declined') THEN moderator_applications.status ELSE 'pending' END,
        updated_at = NOW()
      RETURNING id, status, created_at`;

    return res.status(201).json({
      application: rows[0],
      applicant: {
        displayName: profiles[0]?.display_name || "",
        username: profiles[0]?.username || "",
        email: user.email || ""
      },
      emailMethod: "mailto"
    });
  } catch (error) {
    console.error("SCTHRA moderator application failed:", error);
    return res.status(503).json({ error: "Could not save the application. Please try again." });
  }
}
