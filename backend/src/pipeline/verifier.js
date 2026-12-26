const { searchTrustedSources } = require("../services/searchService");
const { generateVerdict } = require("../services/groqService");

async function verifyClaims(claims, language = "english") {
  if (!claims || claims.length === 0) return [];

  // one failing claim must not fail the whole check
  const settled = await Promise.allSettled(
    claims.map(async (claim) => {
      const searchResults = await searchTrustedSources(claim);
      if (searchResults === null) {
        return { verdict: "UNVERIFIED", reason: "Search is unavailable right now.", explanation: "Search is unavailable right now.", confidence: "LOW", sources: [], error: true };
      }
      return generateVerdict(claim, searchResults, language);
    }),
  );

  return settled.map((s, i) => {
    const v =
      s.status === "fulfilled"
        ? s.value
        : (console.error("verify error:", s.reason?.message),
          { verdict: "UNVERIFIED", reason: "Could not analyze this claim at the moment.", explanation: "Could not analyze this claim at the moment.", confidence: "LOW", sources: [], error: true });
    return {
      claim: claims[i],
      verdict: v.verdict,
      reason: v.reason,
      explanation: v.explanation,
      context: v.context || "",
      contextLocal: v.contextLocal ?? v.context ?? "",
      confidence: v.confidence,
      sources: v.sources || [],
      error: Boolean(v.error),
    };
  });
}

module.exports = { verifyClaims };