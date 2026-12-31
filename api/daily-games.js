import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
import { utcDateKey } from "../lib/challenge.js";

const inventions = [
  {
    id: "daguerreotype",
    title: "The daguerreotype",
    year: 1839,
    question: "In what year was Daguerre's photographic process publicly announced?",
    subtitle: "Use the year the daguerreotype was announced in France; earlier photographic experiments came before it.",
    explanation: "Louis Daguerre's daguerreotype process was announced in France in 1839. The process fixed an image on a polished, light-sensitive silver-coated plate. This question counts the public announcement milestone.",
    sourceUrl: "https://www.rct.uk/group/381/content/explore/themes/photographic-technologies/daguerreotype",
    sourceLabel: "Royal Collection Trust"
  },
  {
    id: "telephone",
    title: "The telephone",
    year: 1876,
    question: "In what year did the telephone reach its first defining patent milestone?",
    subtitle: "Count Alexander Graham Bell's first telephone patent—not the later spread of telephone networks.",
    explanation: "Alexander Graham Bell received the first telephone patent on 7 March 1876. Three days later, he and Thomas Watson made the first successfully transmitted telephone message. SCTHRA uses the patent year as the answer.",
    sourceUrl: "https://www.si.edu/collections/snapshot/alexander-graham-bells-large-box-telephone",
    sourceLabel: "Smithsonian"
  },
  {
    id: "automobile",
    title: "The first practical petrol automobile",
    year: 1886,
    question: "In what year did Carl Benz patent his pioneering petrol-powered motor car?",
    subtitle: "Use the patent year for the first practical automobile with an internal-combustion engine.",
    explanation: "Carl Benz filed the patent for his gas-engine vehicle on 29 January 1886. The Benz Patent-Motorwagen is widely treated as the first practical automobile powered by an internal-combustion engine.",
    sourceUrl: "https://group.mercedes-benz.com/company/tradition/company-history/1885-1886.html",
    sourceLabel: "Mercedes-Benz Group"
  },
  {
    id: "world-wide-web",
    title: "The World Wide Web",
    year: 1989,
    question: "In what year was the idea for the World Wide Web proposed at CERN?",
    subtitle: "Count Tim Berners-Lee's first proposal, not the later launch of the first website or the public release of the software.",
    explanation: "Tim Berners-Lee proposed the World Wide Web at CERN in 1989 as a way to share information across research institutions. The first browser and server followed in 1990; the software entered the public domain in 1993.",
    sourceUrl: "https://home.cern/science/computing/the-birth-of-the-web",
    sourceLabel: "CERN"
  },
  {
    id: "integrated-circuit",
    title: "The integrated circuit",
    year: 1958,
    question: "In what year was the first integrated circuit demonstrated?",
    subtitle: "Think of the early semiconductor circuit that helped make modern electronics possible.",
    explanation: "In 1958, Texas Instruments engineer Jack Kilby demonstrated an integrated circuit, combining multiple circuit elements on a single piece of semiconductor material.",
    sourceUrl: "https://www.si.edu/object/jack-kilbys-integrated-circuit%3Anmah_689592",
    sourceLabel: "Smithsonian"
  },
  {
    id: "phonograph",
    title: "The phonograph",
    year: 1877,
    question: "In what year did Edison invent the first machine that could record and play back sound?",
    subtitle: "Use the year of Edison's first working phonograph, not later improvements to recorded sound.",
    explanation: "In 1877, Thomas Edison invented the phonograph, the first device able to record sound and play it back. Earlier devices could trace sound waves, but could not reproduce them as sound.",
    sourceUrl: "https://www.si.edu/object/nmah_855475",
    sourceLabel: "Smithsonian"
  },
  {
    id: "airplane",
    title: "The first successful powered airplane",
    year: 1903,
    question: "In what year did the Wright brothers make the first successful powered airplane flights?",
    subtitle: "Count the first successful powered, controlled flights at Kitty Hawk.",
    explanation: "Wilbur and Orville Wright's first powered aircraft flew at Kitty Hawk on 17 December 1903. Their work established the first successful powered, heavier-than-air flight.",
    sourceUrl: "https://www.si.edu/collections/snapshot/wright-brothers-flight",
    sourceLabel: "Smithsonian National Air and Space Museum"
  },
  {
    id: "transistor",
    title: "The point-contact transistor",
    year: 1947,
    question: "In what year did Bardeen and Brattain achieve the first successful transistor action?",
    subtitle: "Use the Bell Labs laboratory breakthrough, not the public announcement the following year.",
    explanation: "On 16 December 1947, John Bardeen and Walter Brattain achieved transistor action in a germanium point-contact device at Bell Labs. The transistor was publicly announced in 1948.",
    sourceUrl: "https://www.computerhistory.org/siliconengine/invention-of-the-point-contact-transistor/",
    sourceLabel: "Computer History Museum"
  },
  {
    id: "laser",
    title: "The first operating laser",
    year: 1960,
    question: "In what year did Theodore Maiman build the first operating laser?",
    subtitle: "Count the first working ruby laser at Hughes Research Laboratories.",
    explanation: "In May 1960, Theodore Maiman and Irnee D'Haenens built an operating ruby laser at Hughes Aircraft Company. The Smithsonian identifies the apparatus as possibly the first laser.",
    sourceUrl: "https://www.americanhistory.si.edu/collections/object/nmah_712855",
    sourceLabel: "Smithsonian National Museum of American History"
  },
  {
    id: "microprocessor",
    title: "The Intel 4004 microprocessor",
    year: 1971,
    question: "In what year was Intel's 4004 microprocessor released?",
    subtitle: "Use the release year of the first general-purpose microprocessor.",
    explanation: "Intel released the 4004 in 1971. It grew out of a calculator-chip project and became the first general-purpose microprocessor.",
    sourceUrl: "https://www.intel.com/content/www/us/en/history/virtual-vault/articles/the-intel-4004.html",
    sourceLabel: "Intel"
  }
];

const puzzles = [
  {
    id: "clock",
    left: "C",
    leftLabel: "100 IN ROMAN NUMERALS",
    right: "🔒",
    rightLabel: "LOCK · TO SECURE",
    prompt: "Timepiece: a century secures it (5)",
    answer: "CLOCK",
    hints: ["The wordplay is C + a four-letter word meaning “secure”.", "C is 100 in Roman numerals; the second part is LOCK.", "C + LOCK gives CLOCK. The definition is “timepiece”."],
    explanation: "C is 100 in Roman numerals. LOCK means to secure. Put them together: C + LOCK = CLOCK, a timepiece."
  },
  {
    id: "keyboard",
    left: "🔑",
    leftLabel: "KEY · IMPORTANT",
    right: "🪵",
    rightLabel: "BOARD · PLANK",
    prompt: "Input device: an important plank (8)",
    answer: "KEYBOARD",
    hints: ["The clue is a charade: two synonyms join together.", "KEY can mean important; BOARD can mean a plank.", "KEY + BOARD gives KEYBOARD."],
    explanation: "KEY can mean important, and a BOARD can be a plank. Join the two parts to get KEYBOARD, an input device."
  },
  {
    id: "notebook",
    left: "♫",
    leftLabel: "NOTE · MUSICAL SOUND",
    right: "📖",
    rightLabel: "BOOK · A VOLUME",
    prompt: "A place to record ideas: a musical sound and a volume (8)",
    answer: "NOTEBOOK",
    hints: ["Look for two words that can each mean something on their own.", "A NOTE is a musical sound; a BOOK is a volume.", "NOTE + BOOK gives NOTEBOOK."],
    explanation: "A NOTE is a musical sound or written mark. A BOOK is a volume. Together they form NOTEBOOK, a place to record ideas."
  },
  {
    id: "sunflower",
    left: "☀",
    leftLabel: "SUN · OUR STAR",
    right: "🌼",
    rightLabel: "FLOWER · A BLOOM",
    prompt: "Tall garden plant: our star and a bloom (9)",
    answer: "SUNFLOWER",
    hints: ["The wordplay joins two things shown in the tiles.", "The first is the star at the centre of our solar system.", "SUN + FLOWER gives SUNFLOWER."],
    explanation: "SUN is our star, and a FLOWER is a bloom. Join them to make SUNFLOWER, the tall garden plant."
  },
  {
    id: "starfish",
    left: "⭐",
    leftLabel: "STAR · CELEBRITY",
    right: "🐟",
    rightLabel: "FISH · SEA CREATURE",
    prompt: "Sea creature: a celebrity and a swimmer (8)",
    answer: "STARFISH",
    hints: ["The first part is another word for a celebrity.", "The second is an aquatic animal.", "STAR + FISH gives STARFISH."],
    explanation: "A STAR is a celebrity, and a FISH is a sea creature. Joined together, they make STARFISH."
  },
  {
    id: "nightmare",
    left: "🌙",
    leftLabel: "NIGHT · DARKNESS",
    right: "🐴",
    rightLabel: "MARE · FEMALE HORSE",
    prompt: "A frightening dream: darkness and a female horse (8)",
    answer: "NIGHTMARE",
    hints: ["The definition is “a frightening dream”.", "NIGHT means darkness; a MARE is a female horse.", "NIGHT + MARE gives NIGHTMARE."],
    explanation: "NIGHT means darkness, and a MARE is a female horse. Combine them to form NIGHTMARE, a frightening dream."
  },
  {
    id: "raincoat",
    left: "🌧",
    leftLabel: "RAIN · WET WEATHER",
    right: "🧥",
    rightLabel: "COAT · OUTER GARMENT",
    prompt: "Wet-weather protection: showers and an outer garment (8)",
    answer: "RAINCOAT",
    hints: ["The definition is something worn in wet weather.", "RAIN is the weather; COAT is the garment.", "RAIN + COAT gives RAINCOAT."],
    explanation: "RAIN is wet weather, and a COAT is an outer garment. Put them together to get RAINCOAT, worn for protection from rain."
  }
];

function daySeed(dateKey) {
  return Number(String(dateKey).replaceAll("-", ""));
}
function getDailyGamePrompts(dateKey) {
  const seed = daySeed(dateKey);
  const invention = inventions[seed % inventions.length];
  const cryptic = puzzles[seed % puzzles.length];
  return { invention, cryptic };
}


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
