const VERDICT_EMOJI = {
  TRUE: "✅",
  FALSE: "❌",
  MISLEADING: "⚠️",
  UNVERIFIED: "🔍",
};

const VERDICT_COLOR = {
  TRUE: "green",
  FALSE: "red",
  MISLEADING: "orange",
  UNVERIFIED: "grey",
};

function formatResult(inputType, originalInput, language, claims, verdicts) {
  const priority = ["FALSE", "MISLEADING", "UNVERIFIED", "TRUE"];
  verdicts = verdicts || [];

  // no verdicts (or unknown ones) must never read as TRUE
  const overallVerdict = verdicts.length === 0
    ? "UNVERIFIED"
    : verdicts.reduce((worst, v) => {
        const rank = priority.includes(v.verdict) ? priority.indexOf(v.verdict) : priority.indexOf("UNVERIFIED");
        return rank < priority.indexOf(worst) ? priority[rank] : worst;
      }, "TRUE");

  // combine all explanations into one paragraph
  const overallExplanation = verdicts
    .map((v) => v.explanation)
    .join(" ");

  // extra information is kept apart from the verdict explanation so it can never contradict it
  const additionalContext = verdicts
    .map((v) => v.contextLocal ?? v.context)
    .filter((c) => typeof c === "string" && c.trim())
    .join(" ");

  // collect all unique sources
  const allSources = [...new Set(
    verdicts.flatMap((v) => v.sources || [])
  )].filter((url) => typeof url === "string" && url.startsWith("http"));

  return {
    overallVerdict,
    emoji: VERDICT_EMOJI[overallVerdict],
    color: VERDICT_COLOR[overallVerdict],
    language,
    inputType,
    overallExplanation,
    additionalContext,
    sources: allSources,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = { formatResult };