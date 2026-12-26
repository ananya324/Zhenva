const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const { config } = require("./config");
const textRoutes = require("./routes/text.routes");
const imageRoutes = require("./routes/image.routes");
const videoRoutes = require("./routes/video.routes");

const app = express();

if (config.isProduction) app.set("trust proxy", 1); // Render/Heroku sit behind a proxy

app.use(helmet());
app.use(cors({ origin: config.corsOrigin === "*" ? true : config.corsOrigin.split(",") }));
app.use(morgan(config.isProduction ? "combined" : "dev"));
app.use(express.json({ limit: "100kb" }));

// protect the paid Groq/Tavily quota: limit submissions (not the 3s job polling)
const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX || 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again in a few minutes." },
});
app.use("/api/check", (req, res, next) => (req.method === "POST" ? submitLimiter(req, res, next) : next()));

app.use("/api/check/text", textRoutes);
app.use("/api/check/image", imageRoutes);
app.use("/api/check/video", videoRoutes);

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mongo: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

app.use((req, res) => res.status(404).json({ error: "Not found." }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  if (err.name === "MulterError") status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
  const message =
    err.code === "LIMIT_FILE_SIZE"
      ? "Image must be under 5MB."
      : status >= 500
        ? "Something went wrong"
        : err.message;
  if (status >= 500) console.error(err.stack);
  res.status(status).json({ error: message });
});

async function start() {
  try {
    await mongoose.connect(config.mongoUri);
  } catch (err) {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  }
  console.log("MongoDB connected");
  require("./workers/jobQueue"); // start the Redis queue only when actually serving
  app.listen(config.port, () => console.log(`Server running on port ${config.port}`));
}

if (require.main === module) start();

module.exports = { app };