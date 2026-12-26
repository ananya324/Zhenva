const { extractTextFromImageFile } = require("../adapters/imageAdapter");
const { runCheck } = require("../pipeline/runCheck");
const { HttpError, removeFile } = require("../utils");
const { validateLanguage } = require("./text.controller");

async function checkImage(req, res, next) {
  const filePath = req.file?.path;
  try {
    if (!req.file) throw new HttpError(400, "No image uploaded.");
    const language = validateLanguage(req.body?.language);

    const extractedText = await extractTextFromImageFile(filePath, req.file.mimetype);
    if (!extractedText || extractedText.trim().length < 10) {
      throw new HttpError(422, "Could not extract any text from this image.");
    }

    res.json(await runCheck("image", extractedText, language, "No verifiable claims found in this image."));
  } catch (err) {
    next(err);
  } finally {
    removeFile(filePath); // always delete the upload, whatever happened
  }
}

module.exports = { checkImage };