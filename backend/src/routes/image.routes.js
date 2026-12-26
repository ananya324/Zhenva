const { Router } = require("express");
const multer = require("multer");
const crypto = require("crypto");
const { checkImage } = require("../controllers/image.controller");
const { HttpError } = require("../utils");
const { config } = require("../config");

const EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

const storage = multer.diskStorage({
  destination: config.uploadDir,
  // never trust the client's filename
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID()}${EXT[file.mimetype] || ".bin"}`),
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5mb max
  fileFilter: (req, file, cb) => {
    if (EXT[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, "Only JPG, PNG, and WEBP images are allowed."));
  },
});

const router = Router();

router.post("/", upload.single("image"), checkImage);

module.exports = router;