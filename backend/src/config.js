require("dotenv").config();
const path = require("path");
const fs = require("fs");

const required = ["MONGODB_URI", "GROQ_API_KEY", "TAVILY_API_KEY"];

required.forEach((key) => {
  if (!process.env[key]) {
    console.error(`Missing required env variable: ${key}`);
    process.exit(1);
  }
});

const SUPPORTED_LANGUAGES = ["english", "hindi", "bengali", "tamil", "telugu", "marathi"];

// absolute, independent of the directory the server was started from
const uploadDir = path.resolve(__dirname, "..", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const config = {
  port: process.env.PORT || 5000,
  mongoUri: process.env.MONGODB_URI,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  groqKey: process.env.GROQ_API_KEY,
  tavilyKey: process.env.TAVILY_API_KEY,
  googleTtsKey: process.env.GOOGLE_TTS_API_KEY || null,
  corsOrigin: process.env.CORS_ORIGIN || "*",
  isProduction: process.env.NODE_ENV === "production",
  retryDelayMs: Number(process.env.GROQ_RETRY_DELAY_MS || 20000),
  maxTextChars: 5000,
  maxTranscriptChars: 3000,
  maxClaims: 5,
  uploadDir,
  supportedLanguages: SUPPORTED_LANGUAGES,
};

module.exports = { config };