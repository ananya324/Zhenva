const fs = require("fs");
const { extractTextFromImage } = require("../services/groqService");
const { removeFile } = require("../utils");

const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function extractTextFromImageFile(filePath, mimeType = "image/jpeg") {
  try {
    const base64Image = (await fs.promises.readFile(filePath)).toString("base64");
    const mediaType = MEDIA_TYPES.includes(mimeType) ? mimeType : "image/jpeg";
    return await extractTextFromImage(base64Image, mediaType);
  } finally {
    removeFile(filePath);
  }
}

module.exports = { extractTextFromImageFile };