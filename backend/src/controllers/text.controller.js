const { runCheck } = require("../pipeline/runCheck");
const { HttpError } = require("../utils");
const { config } = require("../config");

function validateLanguage(language = "english") {
  if (typeof language !== "string" || !config.supportedLanguages.includes(language)) {
    throw new HttpError(400, `Unsupported language. Use one of: ${config.supportedLanguages.join(", ")}.`);
  }
  return language;
}

async function checkText(req, res, next) {
  try {
    const { text } = req.body || {};
    const language = validateLanguage(req.body?.language);

    if (typeof text !== "string" || text.trim().length < 10) {
      throw new HttpError(400, "Text is too short to fact-check.");
    }
    if (text.length > config.maxTextChars) {
      throw new HttpError(400, `Text is too long. Please keep it under ${config.maxTextChars} characters.`);
    }

    res.json(await runCheck("text", text, language, "No verifiable claims found in this text."));
  } catch (err) {
    next(err);
  }
}

module.exports = { checkText, validateLanguage };