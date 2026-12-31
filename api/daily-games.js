import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
import { utcDateKey } from "../lib/challenge.js";

const makeDb = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured");
  return neon(process.env.DATABASE_URL);
};
const ua = "SCTHRA/1.0 (https://scthra.vercel.app/contact.html)";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const parseJson = value => {
  if (!value) return null;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return null; }
};
const boundedInt = (value, min, max, fallback = 0) => {
  const number = Number(value);
  return Number.isInteger(number) ? Math.max(min, Math.min(max, number)) : fallback;
};

async function fetchJson(url, timeoutMs = 10000) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": ua },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after");
    const error = new Error("Upstream returned " + response.status + (retryAfter ? " (retry after " + retryAfter + ")" : ""));
    error.status = response.status;
    if (retryAfter) {
      const seconds = Number(retryAfter);
      error.retryAfterSeconds = Number.isFinite(seconds)
        ? Math.max(1, Math.min(3600, seconds))
        : Math.max(1, Math.min(3600, Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000)));
    }
    throw error;
  }
  return response.json();
}

function seededRandom(seedText) {
  let seed = 2166136261;
  for (const character of String(seedText)) {
    seed ^= character.charCodeAt(0);
    seed = Math.imul(seed, 16777619);
  }
  return () => {
    seed += 0x6D2B79F5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(items, random) {
  const output = [...items];
  for (let index = output.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [output[index], output[swap]] = [output[swap], output[index]];
  }
  return output;
}

async function ensureCountryCatalog(sql) {
  const stats = await sql.query(
    "SELECT COUNT(*)::int AS total, MAX(updated_at) AS refreshed FROM country_flag_catalog"
  );
  const total = Number(stats[0]?.total || 0);
  const refreshed = stats[0]?.refreshed ? new Date(stats[0].refreshed).getTime() : 0;
  const fresh = total >= 170 && refreshed > Date.now() - 180 * 24 * 60 * 60 * 1000;

  if (!fresh) {
    const sources = [
      { url: "https://restcountries.conventus.de/v3.1/all?fields=name,cca2,region,independent,unMember", timeout: 3500 },
      { url: "https://raw.githubusercontent.com/mledoze/countries/master/countries.json", timeout: 4000 }
    ];
    let raw = null;
    let lastError = null;

    for (const source of sources) {
      try {
        raw = await fetchJson(source.url, source.timeout);
        if (Array.isArray(raw) && raw.length >= 170) break;
        lastError = new Error("Country source returned an incomplete catalogue");
        raw = null;
      } catch (error) {
        lastError = error;
        if (error.status === 429 && source.url.includes("restcountries.conventus.de")) {
          raw = null;
          continue;
        }
      }
    }

    const countries = (Array.isArray(raw) ? raw : []).map(item => ({
      cca2: String(item.cca2 || "").toUpperCase(),
      commonName: String(item.name?.common || item.name?.commonName || item.name || "").trim(),
      region: String(item.region || "Unknown").trim() || "Unknown",
      independent: item.independent,
      unMember: item.unMember
    })).filter(item =>
      /^[A-Z]{2}$/.test(item.cca2) &&
      item.cca2 !== "AQ" &&
      item.commonName.length > 1 &&
      item.commonName.length <= 100 &&
      (item.independent !== false || item.unMember === true)
    );

    if (countries.length >= 150) {
      const payload = countries.map(({ cca2, commonName, region }) => ({
        cca2,
        common_name: commonName,
        region
      }));
      await sql.query(
        "INSERT INTO country_flag_catalog (cca2, common_name, region, flag_url, updated_at) " +
        "SELECT item.cca2, item.common_name, item.region, " +
        "'https://flags.restcountries.com/v5/w640/' || lower(item.cca2) || '.png', NOW() " +
        "FROM jsonb_to_recordset($1::jsonb) AS item(cca2 text, common_name text, region text) " +
        "ON CONFLICT (cca2) DO UPDATE SET common_name = EXCLUDED.common_name, " +
        "region = EXCLUDED.region, flag_url = EXCLUDED.flag_url, updated_at = NOW()",
        [JSON.stringify(payload)]
      );
    } else if (total < 150) {
      throw new Error("Country reference data is unavailable: " + (lastError?.message || "no usable records returned"));
    }
  }

  const rows = await sql.query(
    "SELECT cca2, common_name, region, flag_url FROM country_flag_catalog ORDER BY common_name ASC"
  );
  if (rows.length < 150) throw new Error("Country reference catalogue is incomplete");
  return rows.map(row => ({
    code: String(row.cca2).trim().toUpperCase(),
    name: row.common_name,
    region: row.region,
    flagUrl: row.flag_url
  }));
}

async function buildFlagChallenge(sql, dateKey) {
  const countries = await ensureCountryCatalog(sql);
  const random = seededRandom(dateKey + ":scthra:flag");
  const weekday = new Date(dateKey + "T00:00:00Z").getUTCDay();
  const difficultyLevel = weekday === 0 ? 7 : weekday;
  const difficultyLabel = difficultyLevel <= 2
    ? "Warm-up"
    : difficultyLevel <= 4
      ? "Standard"
      : "Expert";
  const chosen = shuffle(countries, random).slice(0, 5);

  const items = chosen.map((answer, index) => {
    const sameRegion = countries.filter(country =>
      country.code !== answer.code && country.region === answer.region
    );
    const otherRegions = countries.filter(country =>
      country.code !== answer.code && country.region !== answer.region
    );
    let distractors;
    if (difficultyLevel <= 2) {
      distractors = shuffle(otherRegions, random).slice(0, 3);
    } else if (difficultyLevel <= 4) {
      distractors = [
        ...shuffle(sameRegion, random).slice(0, 1),
        ...shuffle(otherRegions, random).slice(0, 2)
      ];
    } else if (sameRegion.length >= 3) {
      distractors = shuffle(sameRegion, random).slice(0, 3);
    } else {
      distractors = shuffle(countries.filter(country => country.code !== answer.code), random).slice(0, 3);
    }
    if (distractors.length < 3) {
      const used = new Set([answer.code, ...distractors.map(country => country.code)]);
      const reserve = shuffle(countries.filter(country => !used.has(country.code)), random)
        .slice(0, 3 - distractors.length);
      distractors = [...distractors, ...reserve];
    }
    const options = shuffle([answer, ...distractors], random).map(country => ({
      code: country.code,
      name: country.name
    }));
    return {
      id: index + 1,
      answerCode: answer.code,
      answerName: answer.name,
      flagUrl: answer.flagUrl,
      options
    };
  });

  return {
    date: dateKey,
    title: "Name the Flag",
    instructions: "Identify all five flags. Choose one country for each flag, then submit your set.",
    difficultyLevel,
    difficultyLabel,
    items,
    catalogSource: "REST Countries open dataset · FlagCDN"
  };
}

function safeWikipediaPage(page) {
  const title = String(page?.titles?.normalized || page?.title || page?.displaytitle || "")
    .replace(/<[^>]*>/g, "")
    .trim();
  let pageUrl = page?.content_urls?.desktop?.page;
  if (!pageUrl && title) {
    pageUrl = "https://en.wikipedia.org/wiki/" + encodeURIComponent(title).replace(/%20/g, "_");
  }
  try {
    const parsed = new URL(pageUrl);
    if (parsed.protocol !== "https:" || parsed.hostname !== "en.wikipedia.org") return null;
    const description = String(page?.description || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 180);
    const extract = String(page?.extract || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 520);
    return { title: title || "Wikipedia reading", url: parsed.href, description, extract };
  } catch {
    return null;
  }
}

async function buildOpenBookChallenge(dateKey) {
  const parts = dateKey.split("-");
  const month = parts[1], day = parts[2];
  const sources = [
    { url: "https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/all/" + month + "/" + day, timeout: 5000 },
    { url: "https://en.wikipedia.org/api/rest_v1/feed/onthisday/all/" + month + "/" + day, timeout: 3000 }
  ];
  let feed = null;
  let lastError = null;

  for (const source of sources) {
    try {
      feed = await fetchJson(source.url, source.timeout);
      if (feed && (Array.isArray(feed.events) || Array.isArray(feed.selected))) break;
    } catch (error) {
      lastError = error;
      if (error.status === 429) break;
    }
  }
  if (!feed) {
    throw new Error("Wikipedia's daily history feed is temporarily unavailable: " +
      (lastError?.message || "no feed returned"));
  }

  const pool = [...(feed.selected || []), ...(feed.events || []), ...(feed.births || []), ...(feed.holidays || [])]
    .map(event => {
      const year = Number(event.year);
      const text = String(event.text || "").replace(/\s+/g, " ").trim();
      const pages = (Array.isArray(event.pages) ? event.pages : [])
        .map(safeWikipediaPage)
        .filter(Boolean)
        .filter((page, index, all) => all.findIndex(other => other.url === page.url) === index)
        .slice(0, 3);
      return { year, text, pages };
    })
    .filter(event => Number.isInteger(event.year) && event.year > 0 && event.text.length >= 35 && event.pages.length > 0)
    .filter((event, index, all) =>
      all.findIndex(other => other.year === event.year && other.text === event.text) === index
    );

  if (pool.length < 3) {
    throw new Error("The history feed did not provide enough usable entries for today's research trail.");
  }

  const candidates = pool.filter(event =>
    !/\b(genocide|massacre|terrorist|terrorism|suicide bombing|school shooting|mass shooting|bomb(?:ing|ed)?|assassinat(?:ion|ed)|murder(?:ed)?|killed|injured|hostage|airstrike|invasion|warfare|battle|coup|riot|attack|shooting|slaughter|casualt(?:y|ies)|execution|executed)\b/i.test(event.text)
  );
  if (candidates.length < 3) {
    throw new Error("Today's history feed did not contain three suitable research readings. Please retry later.");
  }
  const random = seededRandom(dateKey + ":scthra:open-book");
  const selected = shuffle(candidates, random).slice(0, 3);
  const monthDayUrl = "https://en.wikipedia.org/wiki/" +
    encodeURIComponent(new Date(dateKey + "T00:00:00Z").toLocaleDateString("en-US", {
      timeZone: "UTC", month: "long", day: "numeric"
    }).replace(/ /g, "_"));

  const researchEvents = selected.map((event, index) => ({
    id: index + 1,
    year: event.year,
    text: event.text.slice(0, 520),
    pages: event.pages.length ? event.pages : [{ title: "This day in history", url: monthDayUrl, description: "", extract: "" }]
  }));

  const inventionTerms = /\b(invent|invention|invented|patent|first flight|first powered|discovered|demonstrated|launched|opened|published|prototype|telephone|computer|engine|radio|laser|microprocessor)\b/i;
  const yearEvent = shuffle(candidates.filter(event => inventionTerms.test(event.text)), random)[0] || selected[0];
  const yearSource = yearEvent.pages[0] || { title: "This day in history", url: monthDayUrl };

  return {
    date: dateKey,
    whenWasIt: {
      event: yearEvent.text.slice(0, 520),
      year: yearEvent.year,
      sourceTitle: yearSource.title,
      sourceUrl: yearSource.url,
      sourceLabel: "Wikipedia · On this day"
    },
    openBook: {
      title: "Open Book",
      subtitle: "Three moments from this date in history. Open the readings, follow the connections and build your own interpretation.",
      theme: "A day in history · " + month + "/" + day,
      events: researchEvents,
      prompts: [
        "Read all three moments. Identify one person, place, invention, institution or idea that shaped each story.",
        "Find a meaningful connection between at least two stories. It could be a shared idea, a cause-and-effect relationship or a revealing contrast.",
        "Write a short synthesis explaining what connects the stories and why that connection matters. Support it with details from at least two readings."
      ],
      sourceLabel: "Wikimedia On this day feed · Wikipedia content under CC BY-SA 4.0"
    }
  };
}

async function getDailyContent(sql, dateKey, gameId, builder) {
  let rows = await sql.query(
    "SELECT status, payload, updated_at FROM daily_game_content " +
    "WHERE challenge_date = $1 AND game_id = $2 LIMIT 1",
    [dateKey, gameId]
  );
  if (rows[0]?.status === "ready" && rows[0]?.payload) return parseJson(rows[0].payload);

  let claimed = false;
  if (!rows.length) {
    const inserted = await sql.query(
      "INSERT INTO daily_game_content (challenge_date, game_id, status) " +
      "VALUES ($1, $2, 'pending') ON CONFLICT (challenge_date, game_id) DO NOTHING " +
      "RETURNING challenge_date",
      [dateKey, gameId]
    );
    claimed = inserted.length > 0;
  } else {
    const stale = !rows[0].updated_at ||
      new Date(rows[0].updated_at).getTime() < Date.now() - 120000;
    if (stale) {
      const updated = await sql.query(
        "UPDATE daily_game_content SET updated_at = NOW() " +
        "WHERE challenge_date = $1 AND game_id = $2 AND status = 'pending' " +
        "AND updated_at < NOW() - INTERVAL '120 seconds' RETURNING challenge_date",
        [dateKey, gameId]
      );
      claimed = updated.length > 0;
    }
  }

  if (claimed) {
    try {
      const payload = await builder();
      await sql.query(
        "UPDATE daily_game_content SET status = 'ready', payload = $3::jsonb, updated_at = NOW() " +
        "WHERE challenge_date = $1 AND game_id = $2",
        [dateKey, gameId, JSON.stringify(payload)]
      );
      return payload;
    } catch (error) {
      const retryAfter = error.retryAfterSeconds || 0;
      const retryOffset = Math.max(0, Math.min(3480, retryAfter - 120));
      await sql.query(
        "UPDATE daily_game_content SET updated_at = NOW() + ($3::int * INTERVAL '1 second') " +
        "WHERE challenge_date = $1 AND game_id = $2 AND status = 'pending'",
        [dateKey, gameId, retryOffset]
      );
      throw error;
    }
  }

  for (let attempt = 0; attempt < 12; attempt++) {
    await sleep(350);
    rows = await sql.query(
      "SELECT status, payload FROM daily_game_content " +
      "WHERE challenge_date = $1 AND game_id = $2 LIMIT 1",
      [dateKey, gameId]
    );
    if (rows[0]?.status === "ready" && rows[0]?.payload) return parseJson(rows[0].payload);
  }
  throw new Error("Today's challenge is being prepared. Please retry in a moment.");
}

async function leaderboard(sql, gameId, dateKey, playerId) {
  const rows = await sql.query(
    "SELECT p.display_name, s.score, s.elapsed_seconds, (s.player_id = $3::uuid) AS is_me " +
    "FROM daily_game_scores s JOIN profiles p ON p.player_id = s.player_id " +
    "WHERE s.game_id = $1 AND s.challenge_date = $2 AND s.score > 0 " +
    "ORDER BY s.score DESC, s.elapsed_seconds ASC, s.created_at ASC LIMIT 10",
    [gameId, dateKey, playerId]
  );
  return rows.map(row => ({
    displayName: row.display_name,
    score: Number(row.score),
    elapsedSeconds: Number(row.elapsed_seconds),
    isMe: Boolean(row.is_me)
  }));
}

async function ensureProfile(sql, user) {
  const fallback = "Explorer " + user.id.slice(0, 4).toUpperCase();
  await sql.query(
    "INSERT INTO profiles (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
    [user.id, fallback]
  );
}

function revealWhenWasIt(row, challenge) {
  return {
    answerYear: challenge.whenWasIt.year,
    explanation: challenge.whenWasIt.event,
    sourceUrl: challenge.whenWasIt.sourceUrl,
    sourceLabel: challenge.whenWasIt.sourceLabel,
    guess: Number(row.guess),
    score: Number(row.score),
    correct: Boolean(row.correct)
  };
}
function revealFlags(row, challenge) {
  const guesses = parseJson(row.guess) || [];
  const correctCount = challenge.items.filter((item, index) =>
    String(guesses[index] || "").toUpperCase() === item.answerCode
  ).length;
  return {
    score: Number(row.score),
    correctCount,
    total: challenge.items.length,
    results: challenge.items.map((item, index) => {
      const selected = item.options.find(option =>
        option.code === String(guesses[index] || "").toUpperCase()
      );
      return {
        flagUrl: item.flagUrl,
        answerName: item.answerName,
        selectedName: selected?.name || "No answer",
        correct: Boolean(selected && selected.code === item.answerCode)
      };
    })
  };
}
function revealOpenBook(row) {
  const data = parseJson(row.guess) || {};
  return {
    reflection: String(data.reflection || ""),
    sources: Array.isArray(data.sources) ? data.sources : [],
    score: Number(row.score),
    submittedAt: row.created_at || null
  };
}
async function completedResearchCount(sql, dateKey) {
  const rows = await sql.query(
    "SELECT COUNT(*)::int AS total FROM daily_game_scores " +
    "WHERE game_id = 'open_book' AND challenge_date = $1 AND score > 0",
    [dateKey]
  );
  return Number(rows[0]?.total || 0);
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

    const sql = makeDb();
    const dateKey = utcDateKey();
    await ensureProfile(sql, user);

    const results = await Promise.all([
      getDailyContent(sql, dateKey, "flag", () => buildFlagChallenge(sql, dateKey)),
      getDailyContent(sql, dateKey, "open_book", () => buildOpenBookChallenge(dateKey)),
      sql.query(
        "SELECT game_id, guess, score, correct, hints_used, elapsed_seconds, created_at " +
        "FROM daily_game_scores WHERE player_id = $1 AND challenge_date = $2",
        [user.id, dateKey]
      )
    ]);
    const flagChallenge = results[0];
    const historyChallenge = results[1];
    const scoreRows = results[2];
    const byId = Object.fromEntries(scoreRows.map(row => [row.game_id, row]));
    const whenAttempt = byId.invention || null;
    const flagAttempt = byId.flag || null;
    const researchAttempt = byId.open_book || null;

    if (req.method === "GET") {
      const boards = await Promise.all([
        leaderboard(sql, "invention", dateKey, user.id),
        leaderboard(sql, "flag", dateKey, user.id),
        completedResearchCount(sql, dateKey)
      ]);
      return res.status(200).json({
        date: dateKey,
        whenWasIt: {
          question: "What year did this historical milestone take place?",
          event: historyChallenge.whenWasIt.event,
          minimumYear: Math.min(1000, historyChallenge.whenWasIt.year),
          maximumYear: new Date(dateKey + "T00:00:00Z").getUTCFullYear(),
          sourceTitle: historyChallenge.whenWasIt.sourceTitle,
          sourceUrl: historyChallenge.whenWasIt.sourceUrl,
          sourceLabel: historyChallenge.whenWasIt.sourceLabel,
          attempt: whenAttempt ? revealWhenWasIt(whenAttempt, historyChallenge) : null
        },
        flag: {
          title: flagChallenge.title,
          instructions: flagChallenge.instructions,
          items: flagChallenge.items.map(item => ({
            id: item.id,
            flagUrl: item.flagUrl,
            options: item.options
          })),
          attempt: flagAttempt ? revealFlags(flagAttempt, flagChallenge) : null
        },
        openBook: {
          ...historyChallenge.openBook,
          completionCount: boards[2],
          attempt: researchAttempt ? revealOpenBook(researchAttempt) : null
        },
        leaderboards: { invention: boards[0], flag: boards[1] }
      });
    }

    const body = req.body || {};
    const gameId = String(body.gameId || "");
    if (!["invention", "flag", "open_book"].includes(gameId)) {
      return res.status(400).json({ error: "Unknown daily game." });
    }
    if (body.action !== "submit") {
      return res.status(400).json({ error: "Unknown action." });
    }

    const prior = await sql.query(
      "SELECT game_id, guess, score, correct, hints_used, elapsed_seconds, created_at " +
      "FROM daily_game_scores WHERE player_id = $1 AND game_id = $2 AND challenge_date = $3 LIMIT 1",
      [user.id, gameId, dateKey]
    );
    if (prior.length) {
      const row = prior[0];
      const reveal = gameId === "invention"
        ? revealWhenWasIt(row, historyChallenge)
        : gameId === "flag"
          ? revealFlags(row, flagChallenge)
          : revealOpenBook(row);
      return res.status(200).json({
        alreadyPlayed: true,
        reveal,
        leaderboards: gameId === "invention" || gameId === "flag"
          ? {
              invention: await leaderboard(sql, "invention", dateKey, user.id),
              flag: await leaderboard(sql, "flag", dateKey, user.id)
            }
          : undefined,
        completionCount: gameId === "open_book"
          ? await completedResearchCount(sql, dateKey)
          : undefined
      });
    }

    let guess = "";
    let score = 0;
    let correct = false;

    if (gameId === "invention") {
      const year = Number(body.guess);
      const minimumYear = Math.min(1000, historyChallenge.whenWasIt.year);
      const maximumYear = new Date(dateKey + "T00:00:00Z").getUTCFullYear();
      if (!Number.isInteger(year) || year < minimumYear || year > maximumYear) {
        return res.status(400).json({ error: "Choose a valid year within the available range." });
      }
      guess = String(year);
      correct = year === historyChallenge.whenWasIt.year;
      score = Math.max(0, Math.min(1000,
        Math.round(1000 * Math.exp(-Math.abs(year - historyChallenge.whenWasIt.year) / 18))
      ));
    } else if (gameId === "flag") {
      const answers = Array.isArray(body.answers) ? body.answers : [];
      if (answers.length !== flagChallenge.items.length) {
        return res.status(400).json({ error: "Answer all five flags before submitting." });
      }
      const guesses = answers.map(value => String(value || "").toUpperCase());
      const valid = flagChallenge.items.every((item, index) =>
        item.options.some(option => option.code === guesses[index])
      );
      if (!valid) return res.status(400).json({ error: "One or more flag selections are invalid." });
      const correctCount = flagChallenge.items.filter((item, index) =>
        guesses[index] === item.answerCode
      ).length;
      guess = JSON.stringify(guesses);
      score = correctCount * 200;
      correct = correctCount === flagChallenge.items.length;
    } else {
      const reflection = String(body.reflection || "")
        .replace(/[\u0000-\u001f]/g, " ")
        .trim();
      const sourceCandidates = Array.isArray(body.sources) ? body.sources : [];
      const conceptGroups = historyChallenge.openBook.events.map(event =>
        event.pages.map(page => page.url)
      );
      const allowedSources = conceptGroups.flat();
      const sources = [...new Set(
        sourceCandidates.map(value => String(value || ""))
          .filter(value => allowedSources.includes(value))
      )].slice(0, 6);
      const conceptsCited = conceptGroups.filter(group =>
        group.some(url => sources.includes(url))
      ).length;

      if (reflection.length < 120 || reflection.length > 1800) {
        return res.status(400).json({ error: "Write a research note of 120–1,800 characters." });
      }
      if (sources.length < 2 || conceptsCited < 2) {
        return res.status(400).json({ error: "Cite readings from at least two different concepts." });
      }
      guess = JSON.stringify({ reflection, sources });
      score = 1000;
      correct = true;
    }

    const inserted = await sql.query(
      "INSERT INTO daily_game_scores " +
      "(player_id, game_id, challenge_date, guess, score, correct, hints_used, elapsed_seconds) " +
      "VALUES ($1, $2, $3, $4, $5, $6, 0, 0) " +
      "ON CONFLICT (player_id, game_id, challenge_date) DO NOTHING " +
      "RETURNING game_id, guess, score, correct, hints_used, elapsed_seconds, created_at",
      [user.id, gameId, dateKey, guess, score, correct]
    );
    const row = inserted[0] || (await sql.query(
      "SELECT game_id, guess, score, correct, hints_used, elapsed_seconds, created_at " +
      "FROM daily_game_scores WHERE player_id = $1 AND game_id = $2 AND challenge_date = $3 LIMIT 1",
      [user.id, gameId, dateKey]
    ))[0];

    const reveal = gameId === "invention"
      ? revealWhenWasIt(row, historyChallenge)
      : gameId === "flag"
        ? revealFlags(row, flagChallenge)
        : revealOpenBook(row);

    if (gameId === "open_book") {
      return res.status(200).json({
        alreadyPlayed: !inserted.length,
        reveal,
        completionCount: await completedResearchCount(sql, dateKey)
      });
    }
    return res.status(200).json({
      alreadyPlayed: !inserted.length,
      reveal,
      leaderboards: {
        invention: await leaderboard(sql, "invention", dateKey, user.id),
        flag: await leaderboard(sql, "flag", dateKey, user.id)
      }
    });
  } catch (error) {
    console.error("SCTHRA daily games API error:", error);
    return res.status(503).json({
      error: "Today's daily games are temporarily unavailable. Please retry shortly."
    });
  }
}
