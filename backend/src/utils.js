const crypto = require("crypto");
const fs = require("fs");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// same viral forward with different spacing/case → same cache key
function hashInput(text) {
  const normalized = String(text).normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function removeFile(p) {
  try {
    if (p) fs.rmSync(p, { force: true });
  } catch (err) {
    console.error("Could not remove file:", err.message);
  }
}

module.exports = { HttpError, hashInput, removeFile };