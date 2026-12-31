export const CATEGORIES = ["AI","TECH","SCIENCE","BUSINESS","COSMOS","EARTH","ART","HISTORY","CULTURE","ARCHIVE","BOOKS"];

export function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

export function safeSource(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return null;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
    url.hash = "";
    return url.href.slice(0, 2048);
  } catch { return null; }
}

export function normaliseCardInput(body = {}) {
  const title = cleanText(body.title, 120);
  const category = String(body.category || "").toUpperCase();
  const summary = cleanText(body.summary, 280);
  const content = cleanText(body.body, 3200);
  const takeaway = cleanText(body.keyTakeaway || summary, 500);
  const imageUrl = safeSource(body.imageUrl);
  const sourceInput = Array.isArray(body.sources) ? body.sources.slice(0, 5) : [];
  const sources = sourceInput.map((item) => {
    const url = safeSource(item?.url);
    if (!url) return null;
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch {}
    return { label: cleanText(item?.label, 120) || host, url };
  }).filter(Boolean);
  const errors = [];
  if (title.length < 10) errors.push("The title must be at least 10 characters.");
  if (!CATEGORIES.includes(category)) errors.push("Choose a valid subject.");
  if (summary.length < 80) errors.push("The summary must be at least 80 characters.");
  if (content.length < 400) errors.push("The explanation must be at least 400 characters.");
  if (takeaway.length < 60) errors.push("The key takeaway must be at least 60 characters.");
  if (!sources.length) errors.push("Add at least one working HTTPS source.");
  if (Array.isArray(body.sources) && body.sources.length > 5) errors.push("Use no more than five sources.");
  return { title, category, summary, body: content, keyTakeaway: takeaway, sources, imageUrl, errors };
}

export function qualityFlags(card) {
  const flags = [];
  const text = [card.title, card.summary, card.body, card.keyTakeaway].join(" ");
  const letters = text.replace(/[^a-z]/gi, "");
  const uppercase = letters.replace(/[^A-Z]/g, "").length / Math.max(1, letters.length);
  if (uppercase > 0.58) flags.push("Excessive capitalisation — check for shouting or promotional styling.");
  if (/\b(buy now|limited time|discount code|promo code|subscribe now|dm me|follow me|my course|my product|use my link)\b/i.test(text)) {
    flags.push("Possible promotion or self-advertising.");
  }
  if (/\b(shocking truth|secret they don't want|you won't believe|mind-blowing revelation|guaranteed result)\b/i.test(text)) {
    flags.push("Sensational or clickbait language.");
  }
  if (/\b(cures? cancer|guaranteed returns|risk[- ]free investment|diagnose yourself|stop taking medication)\b/i.test(text)) {
    flags.push("High-stakes medical or financial claim — require specialist-quality evidence and careful framing.");
  }
  if (/\b(vote for|vote against|join our campaign|support this party|donate to our campaign)\b/i.test(text)) {
    flags.push("Possible political persuasion rather than educational context.");
  }
  const socialHosts = card.sources.map(s => { try { return new URL(s.url).hostname.toLowerCase(); } catch { return ""; } });
  if (socialHosts.length && socialHosts.every(h => /(tiktok\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|threads\.net)/.test(h))) {
    flags.push("Sources are social platforms only — ask for primary or established references.");
  }
  if (/https?:\/\//i.test(card.body)) flags.push("Inline URLs detected — check attribution and source formatting.");
  return flags;
}
