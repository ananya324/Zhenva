const YTDlpWrap = require("yt-dlp-wrap").default;
const { YoutubeTranscript } = require("youtube-transcript");
const path = require("path");
const fs = require("fs");
const { config } = require("../config");
const { removeFile } = require("../utils");

const ytDlp = new YTDlpWrap();

const PLATFORM_HOSTS = {
  youtube: ["youtube.com", "youtu.be", "youtube-nocookie.com"],
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.watch", "fb.com"],
};

// exact host match (so https://evil.com/?x=youtube.com is rejected)
function detectPlatform(url) {
  let host;
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "unknown";
    host = u.hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS)) {
    if (hosts.some((h) => host === h || host.endsWith(`.${h}`))) return platform;
  }
  return "unknown";
}

function extractVideoId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?(?:[^#]*&)?v=)([\w-]{6,})/,
    /(?:youtu\.be\/)([\w-]{6,})/,
    /(?:youtube(?:-nocookie)?\.com\/embed\/)([\w-]{6,})/,
    /(?:youtube\.com\/shorts\/)([\w-]{6,})/,
    /(?:youtube\.com\/live\/)([\w-]{6,})/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function getYouTubeTranscript(url) {
  const videoId = extractVideoId(url);
  if (!videoId) throw new Error("Could not extract video ID from URL.");

  try {
    const items = await YoutubeTranscript.fetchTranscript(videoId);
    return decodeEntities(items.map((t) => t.text).join(" "));
  } catch (err) {
    console.error("YouTube transcript error:", err.message);
    throw new Error("Could not fetch transcript for this video. It may not have captions enabled.");
  }
}

async function getReelTranscript(url) {
  const base = `reel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const outputPath = path.join(config.uploadDir, `${base}.mp3`);
  try {
    await ytDlp.execPromise([
      "--no-playlist",
      "--socket-timeout", "30",
      "--max-filesize", "24M", // Whisper's upload limit is 25MB
      "--extract-audio",
      "--audio-format", "mp3",
      "--output", path.join(config.uploadDir, `${base}.%(ext)s`),
      "--",
      url,
    ]);

    if (!fs.existsSync(outputPath)) throw new Error("No audio was downloaded.");

    const base64Audio = (await fs.promises.readFile(outputPath)).toString("base64");
    const { transcribeAudio } = require("../services/groqService");
    return await transcribeAudio(base64Audio);
  } catch (err) {
    console.error("Reel transcript error:", err.message);
    throw new Error("Could not process this video. Please try a different link.");
  } finally {
    removeFile(outputPath);
  }
}

async function extractTextFromVideo(url) {
  switch (detectPlatform(url)) {
    case "youtube":
      return getYouTubeTranscript(url);
    case "instagram":
    case "facebook":
      return getReelTranscript(url);
    default:
      throw new Error("Unsupported platform. Please use YouTube, Instagram, or Facebook links.");
  }
}

module.exports = { extractTextFromVideo, detectPlatform, extractVideoId };