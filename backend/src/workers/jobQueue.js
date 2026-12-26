const Bull = require("bull");
const Redis = require("ioredis");
const { config } = require("../config");
const { extractTextFromVideo } = require("../adapters/videoAdapter");
const { runCheck } = require("../pipeline/runCheck");
const Job = require("../models/Job.model");

// TLS only for rediss:// URLs (Upstash); plain redis://localhost must not use it,
// and certificates are verified
const redisOptions = {
  ...(config.redisUrl.startsWith("rediss://") ? { tls: {} } : {}),
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

const videoQueue = new Bull("video-jobs", {
  createClient: () => new Redis(config.redisUrl, redisOptions),
});

async function processVideoJob(job) {
  const { jobId, url, language } = job.data;

  try {
    await Job.findByIdAndUpdate(jobId, { status: "processing" });

    const transcript = (await extractTextFromVideo(url)) || "";
    const truncated = transcript.slice(0, config.maxTranscriptChars);

    if (truncated.trim().length < 10) {
      throw new Error("Could not extract any text from this video.");
    }

    // same cache + pipeline as text/image
    const result = await runCheck("video", truncated, language, "No verifiable claims found in this video.");
    await Job.findByIdAndUpdate(jobId, { status: "done", result });
  } catch (err) {
    console.error("Job failed:", err.message);
    await Job.findByIdAndUpdate(jobId, { status: "failed", error: err.message || "Processing failed." });
  }
}

videoQueue.process(processVideoJob);

videoQueue.on("completed", (job) => console.log(`Job ${job.data.jobId} completed`));
videoQueue.on("failed", (job, err) => console.error(`Job ${job.data.jobId} failed:`, err.message));
videoQueue.on("error", (err) => console.error("Queue error:", err.message));

module.exports = { videoQueue, processVideoJob };