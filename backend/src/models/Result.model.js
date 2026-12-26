const mongoose = require("mongoose");

const verdictSchema = new mongoose.Schema({
  claim: String,
  verdict: {
    type: String,
    enum: ["TRUE", "FALSE", "MISLEADING", "UNVERIFIED"],
  },
  reason: String,           // always English
  explanation: String,      // in user's preferred language
  context: String,          // optional extra info, always English (source for translations)
  contextLocal: String,     // extra info in the user's language
  confidence: {
    type: String,
    enum: ["HIGH", "MEDIUM", "LOW"],
  },
  sources: [String],
});

const resultSchema = new mongoose.Schema({
  inputHash: { type: String, required: true },
  inputType: {
    type: String,
    enum: ["text", "image", "video"],
    required: true,
  },
  language: String,
  originalInput: String,
  claims: [String],
  verdicts: [verdictSchema],
  createdAt: { type: Date, default: Date.now, expires: 86400 },
});

// cache lookups are always by (hash, language)
resultSchema.index({ inputHash: 1, language: 1 });

module.exports = mongoose.model("Result", resultSchema);