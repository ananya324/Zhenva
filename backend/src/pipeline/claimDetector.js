const { extractClaims, classifySentences } = require("../services/groqService");
const { config } = require("../config");

// split text into individual sentences / lines
function splitIntoSentences(text) {
  return text
    .split(/(?<=[।.!?])\s+|\n+/) // Hindi danda, period, !, ?, or line break
    .map((s) => s.trim())
    .filter((s) => s.length > 10)
    .slice(0, 40);
}

function tokens(s) {
  return new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function similar(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.includes(y) || y.includes(x)) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const w of ta) if (tb.has(w)) shared++;
  return shared / (ta.size + tb.size - shared) >= 0.8; // Jaccard
}

// merge arrays, remove duplicates and near-duplicates
function mergeClaims(claims1, claims2, max = config.maxClaims) {
  const unique = [];
  for (const claim of [...claims1, ...claims2]) {
    if (typeof claim !== "string" || !claim.trim()) continue;
    if (!unique.some((existing) => similar(existing, claim))) unique.push(claim.trim());
  }
  return unique.slice(0, max);
}

async function detectClaims(text) {
  if (!text || text.trim().length < 10) return [];

  const sentences = splitIntoSentences(text);

  // run both passes in parallel; one failing must not lose the other
  const [pass1, pass2] = await Promise.allSettled([
    extractClaims(text),
    sentences.length ? classifySentences(sentences) : Promise.resolve([]),
  ]);

  if (pass1.status === "rejected" && pass2.status === "rejected") throw pass1.reason;
  if (pass1.status === "rejected") console.error("claim pass 1 failed:", pass1.reason?.message);
  if (pass2.status === "rejected") console.error("claim pass 2 failed:", pass2.reason?.message);

  return mergeClaims(
    pass1.status === "fulfilled" ? pass1.value : [],
    pass2.status === "fulfilled" ? pass2.value : [],
  );
}

module.exports = { detectClaims, splitIntoSentences, mergeClaims };