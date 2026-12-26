const Result = require("../models/Result.model");
const { detectClaims } = require("./claimDetector");
const { verifyClaims } = require("./verifier");
const { formatResult } = require("./formatter");
const { translateMany } = require("../services/groqService");
const { hashInput, HttpError } = require("../utils");

const plain = (d) => (typeof d?.toObject === "function" ? d.toObject() : d);

async function save(doc) {
  try {
    await Result.create(doc);
  } catch (err) {
    console.error("Could not cache result:", err.message); // caching is best-effort
  }
}

// Same text already checked in ANOTHER language: reuse claims, verdicts, reasons and sources,
// and only translate the short explanations (1 Groq call instead of the whole pipeline).
async function reuseInOtherLanguage(inputHash, language) {
  const base = plain(await Result.findOne({ inputHash }));
  if (!base) return null;

  let verdicts = (base.verdicts || []).map((v) => ({ ...plain(v) }));
  let translated = language === "english";

  if (language === "english") {
    verdicts = verdicts.map((v) => ({ ...v, explanation: v.reason, contextLocal: v.context || "" }));
  } else {
    try {
      const t = await translateMany(verdicts.map((v) => ({ reason: v.reason, context: v.context })), language);
      if (t) {
        verdicts = verdicts.map((v, i) => ({ ...v, explanation: t[i].reason, contextLocal: t[i].context }));
        translated = true;
      }
    } catch (err) {
      console.error("translate error:", err.message);
    }
    if (!translated) {
      // show English rather than fail; don't cache it as if it were the requested language
      verdicts = verdicts.map((v) => ({ ...v, explanation: v.reason, contextLocal: v.context || "" }));
    }
  }

  console.log(`[cache] HIT ${inputHash.slice(0, 8)} (other language → ${language}, ${translated ? "translated" : "English fallback"})`);
  if (translated) {
    await save({ inputHash, inputType: base.inputType, language, originalInput: base.originalInput, claims: base.claims, verdicts });
  }
  return {
    source: "cache-translated",
    ...formatResult(base.inputType, base.originalInput, language, base.claims, verdicts),
  };
}

// shared by text, image and video: cache lookup → claims → verdicts → cache save
async function runCheck(inputType, text, language, emptyMessage) {
  const inputHash = hashInput(text);

  const cached = await Result.findOne({ inputHash, language });
  if (cached) {
    console.log(`[cache] HIT ${inputType} ${inputHash.slice(0, 8)}`);
    return {
      source: "cache",
      ...formatResult(cached.inputType, cached.originalInput, cached.language, cached.claims, cached.verdicts),
    };
  }

  const reused = await reuseInOtherLanguage(inputHash, language);
  if (reused) return reused;

  console.log(`[cache] MISS ${inputType} ${inputHash.slice(0, 8)} — running pipeline`);
  const t0 = Date.now();
  const claims = await detectClaims(text);
  if (!claims || claims.length === 0) {
    throw new HttpError(422, emptyMessage);
  }

  const verdicts = await verifyClaims(claims, language);
  const result = formatResult(inputType, text, language, claims, verdicts);

  // never cache a degraded answer (search/LLM failure) or an all-UNVERIFIED one,
  // otherwise a temporary outage is served to everyone for 24 hours
  const degraded = verdicts.some((v) => v.error) || result.overallVerdict === "UNVERIFIED";
  console.log(`[check] ${result.overallVerdict} in ${Date.now() - t0}ms, ${degraded ? "NOT cached (degraded/unverified)" : "cached"}`);
  if (!degraded) {
    await save({ inputHash, inputType, language, originalInput: text, claims, verdicts });
  }

  return { source: "fresh", ...result };
}

module.exports = { runCheck };