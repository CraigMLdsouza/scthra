import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
import { getDailyGamePrompts } from "../lib/daily-games.js";
import { utcDateKey } from "../lib/challenge.js";

const db = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
const cleanGuess = value => String(value ?? "").normalize("NFKD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 40);
const boundedInt = (value, min, max, fallback = 0) => {
  const number = Number(value);
  return Number.isInteger(number) ? Math.max(min, Math.min(max, number)) : fallback;
};
const reveal = (gameId, prompt, row) => gameId === "invention"
  ? { answerYear: prompt.year, explanation: prompt.explanation, sourceUrl: prompt.sourceUrl, sourceLabel: prompt.sourceLabel, guess: row.guess, score: Number(row.score), correct: row.correct }
  : { answer: prompt.answer, explanation: prompt.explanation, guess: row.guess, score: Number(row.score), correct: row.correct, elapsedSeconds: Number(row.elapsed_seconds), hintsUsed: Number(row.hints_used) };
async function leaderboard(sql, gameId, dateKey, playerId) {
  const rows = await sql`SELECT p.display_name, s.score, s.elapsed_seconds, (s.player_id = ${playerId}::uuid) AS is_me
    FROM daily_game_scores s
    JOIN profiles p ON p.player_id = s.player_id
    WHERE s.game_id = ${gameId} AND s.challenge_date = ${dateKey} AND s.score > 0
    ORDER BY s.score DESC, s.elapsed_seconds ASC, s.created_at ASC
    LIMIT 10`;
  return rows.map(row => ({ displayName: row.display_name, score: Number(row.score), elapsedSeconds: Number(row.elapsed_seconds), isMe: Boolean(row.is_me) }));
}
async function ensureProfile(sql, user) {
  const fallback = "Explorer " + user.id.slice(0, 4).toUpperCase();
  await sql`INSERT INTO profiles (player_id, display_name) VALUES (${user.id}, ${fallback}) ON CONFLICT (player_id) DO NOTHING`;
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const user = await requireUser(req);
    if (!user) return authRequired(res);
    const sql = db(), dateKey = utcDateKey();
    await ensureProfile(sql, user);
    const prompts = getDailyGamePrompts(dateKey);

    if (req.method === "GET") {
      const [scores, sessions, inventionBoard, crypticBoard] = await Promise.all([
        sql`SELECT game_id, guess, score, correct, hints_used, elapsed_seconds
          FROM daily_game_scores WHERE player_id = ${user.id} AND challenge_date = ${dateKey}`,
        sql`SELECT started_at, hints_used FROM daily_game_sessions WHERE player_id = ${user.id} AND challenge_date = ${dateKey} AND game_id = 'cryptic' LIMIT 1`,
        leaderboard(sql, "invention", dateKey, user.id),
        leaderboard(sql, "cryptic", dateKey, user.id)
      ]);
      const byId = Object.fromEntries(scores.map(row => [row.game_id, row]));
      const inventionAttempt = byId.invention || null;
      const crypticAttempt = byId.cryptic || null;
      return res.status(200).json({
        date: dateKey,
        invention: {
          id: prompts.invention.id,
          title: prompts.invention.title,
          question: prompts.invention.question,
          subtitle: prompts.invention.subtitle,
          minimumYear: 1700,
          maximumYear: 2026,
          sourceLabel: prompts.invention.sourceLabel,
          attempt: inventionAttempt ? reveal("invention", prompts.invention, inventionAttempt) : null
        },
        cryptic: {
          id: prompts.cryptic.id,
          left: prompts.cryptic.left,
          leftLabel: prompts.cryptic.leftLabel,
          right: prompts.cryptic.right,
          rightLabel: prompts.cryptic.rightLabel,
          prompt: prompts.cryptic.prompt,
          hintsUsed: Number(sessions[0]?.hints_used || 0),
          revealedHints: prompts.cryptic.hints.slice(0, Number(sessions[0]?.hints_used || 0)),
          startedAt: sessions[0]?.started_at || null,
          attempt: crypticAttempt ? reveal("cryptic", prompts.cryptic, crypticAttempt) : null
        },
        leaderboards: { invention: inventionBoard, cryptic: crypticBoard }
      });
    }

    const body = req.body || {};
    const gameId = body.gameId;
    if (!["invention", "cryptic"].includes(gameId)) return res.status(400).json({ error: "Unknown daily game." });

    if (body.action === "start" && gameId === "cryptic") {
      const prior = await sql`SELECT guess, score, correct, hints_used, elapsed_seconds
        FROM daily_game_scores WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey} LIMIT 1`;
      if (prior.length) return res.status(200).json({ alreadyPlayed: true, reveal: reveal("cryptic", prompts.cryptic, prior[0]) });
      const inserted = await sql`INSERT INTO daily_game_sessions (player_id, game_id, challenge_date)
        VALUES (${user.id}, 'cryptic', ${dateKey}) ON CONFLICT (player_id, game_id, challenge_date) DO NOTHING RETURNING started_at`;
      const session = inserted[0] || (await sql`SELECT started_at FROM daily_game_sessions WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey} LIMIT 1`)[0];
      const current = (await sql`SELECT hints_used FROM daily_game_sessions WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey} LIMIT 1`)[0];
      return res.status(200).json({ startedAt: session?.started_at || null, hintsUsed: Number(current?.hints_used || 0), alreadyStarted: !inserted.length });
    }

    if (body.action === "hint" && gameId === "cryptic") {
      const session = (await sql`SELECT hints_used FROM daily_game_sessions WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey} LIMIT 1`)[0];
      if (!session) return res.status(409).json({ error: "Start today's minute cryptic before requesting a hint." });
      const used = Number(session.hints_used || 0);
      if (used >= 3) return res.status(409).json({ error: "All three hints have already been revealed." });
      const updated = await sql`UPDATE daily_game_sessions SET hints_used = LEAST(hints_used + 1, 3)
        WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey}
        RETURNING hints_used`;
      const hintsUsed = Number(updated[0]?.hints_used || 0);
      return res.status(200).json({ hintNumber: hintsUsed, hint: prompts.cryptic.hints[hintsUsed - 1], hintsUsed });
    }

    if (body.action !== "submit") return res.status(400).json({ error: "Unknown action." });
    const prior = await sql`SELECT guess, score, correct, hints_used, elapsed_seconds
      FROM daily_game_scores WHERE player_id = ${user.id} AND game_id = ${gameId} AND challenge_date = ${dateKey} LIMIT 1`;
    if (prior.length) return res.status(200).json({ alreadyPlayed: true, reveal: reveal(gameId, prompts[gameId], prior[0]), leaderboards: { invention: await leaderboard(sql, "invention", dateKey, user.id), cryptic: await leaderboard(sql, "cryptic", dateKey, user.id) } });

    let guess = "", correct = false, score = 0, hintsUsed = 0, elapsedSeconds = 0;
    if (gameId === "invention") {
      const year = Number(body.guess);
      if (!Number.isInteger(year) || year < 1700 || year > 2026) return res.status(400).json({ error: "Choose a year between 1700 and 2026." });
      guess = String(year);
      correct = year === prompts.invention.year;
      score = Math.max(0, Math.min(1000, Math.round(1000 * Math.exp(-Math.abs(year - prompts.invention.year) / 18))));
    } else {
      const session = (await sql`SELECT started_at, hints_used FROM daily_game_sessions WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey} LIMIT 1`)[0];
      if (!session) return res.status(409).json({ error: "Start today's minute cryptic before submitting an answer." });
      hintsUsed = boundedInt(session.hints_used, 0, 3, 0);
      elapsedSeconds = Math.max(0, Math.min(60, Math.floor((Date.now() - new Date(session.started_at).getTime()) / 1000)));
      guess = cleanGuess(body.guess);
      correct = elapsedSeconds <= 60 && guess === prompts.cryptic.answer;
      score = correct ? Math.max(100, 1000 - hintsUsed * 150 - elapsedSeconds * 3) : 0;
    }

    const inserted = await sql`INSERT INTO daily_game_scores
      (player_id, game_id, challenge_date, guess, score, correct, hints_used, elapsed_seconds)
      VALUES (${user.id}, ${gameId}, ${dateKey}, ${guess}, ${score}, ${correct}, ${hintsUsed}, ${elapsedSeconds})
      ON CONFLICT (player_id, game_id, challenge_date) DO NOTHING
      RETURNING game_id, guess, score, correct, hints_used, elapsed_seconds`;
    const row = inserted[0] || (await sql`SELECT game_id, guess, score, correct, hints_used, elapsed_seconds
      FROM daily_game_scores WHERE player_id = ${user.id} AND game_id = ${gameId} AND challenge_date = ${dateKey} LIMIT 1`)[0];
    if (gameId === "cryptic") await sql`DELETE FROM daily_game_sessions WHERE player_id = ${user.id} AND game_id = 'cryptic' AND challenge_date = ${dateKey}`;
    const finalReveal = reveal(gameId, prompts[gameId], row);
    const [inventionBoard, crypticBoard] = await Promise.all([
      leaderboard(sql, "invention", dateKey, user.id),
      leaderboard(sql, "cryptic", dateKey, user.id)
    ]);
    return res.status(200).json({ alreadyPlayed: !inserted.length, reveal: finalReveal, leaderboards: { invention: inventionBoard, cryptic: crypticBoard } });
  } catch (error) {
    console.error("SCTHRA daily games API error:", error);
    return res.status(503).json({ error: "Today's mini-games are temporarily unavailable. Please try again shortly." });
  }
}
