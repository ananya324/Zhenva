const mongoose = require("mongoose");
const Job = require("../models/Job.model");
const { detectPlatform } = require("../adapters/videoAdapter");
const { HttpError } = require("../utils");
const { validateLanguage } = require("./text.controller");

async function checkVideo(req, res, next) {
  try {
    const { url } = req.body || {};
    const language = validateLanguage(req.body?.language);

    if (typeof url !== "string" || !/^https?:\/\//i.test(url.trim())) {
      throw new HttpError(400, "Invalid URL.");
    }
    const cleanUrl = url.trim();

    if (detectPlatform(cleanUrl) === "unknown") {
      throw new HttpError(400, "Only YouTube, Instagram, and Facebook links are supported.");
    }

    const job = await Job.create({ inputType: "video", input: cleanUrl, language });

    try {
      const { videoQueue } = require("../workers/jobQueue");
      await videoQueue.add({ jobId: job._id.toString(), url: cleanUrl, language }, { removeOnComplete: true, removeOnFail: true });
    } catch (err) {
      await Job.findByIdAndUpdate(job._id, { status: "failed", error: "Video queue unavailable." });
      throw new HttpError(503, "Video processing is unavailable right now. Please try again later.");
    }

    // return jobId immediately — frontend will poll for result
    return res.json({
      jobId: job._id.toString(),
      status: "pending",
      message: "Video is being processed. Poll /api/check/video/job/:jobId for result.",
    });
  } catch (err) {
    next(err);
  }
}

async function getJobStatus(req, res, next) {
  try {
    const { jobId } = req.params;
    if (!mongoose.isValidObjectId(jobId)) throw new HttpError(404, "Job not found.");

    const job = await Job.findById(jobId);
    if (!job) throw new HttpError(404, "Job not found.");

    if (job.status === "done") return res.json({ status: "done", result: job.result });
    if (job.status === "failed") return res.json({ status: "failed", error: job.error });
    return res.json({ status: job.status });
  } catch (err) {
    next(err);
  }
}

module.exports = { checkVideo, getJobStatus };