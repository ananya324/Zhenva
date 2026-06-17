const { extractTextFromImage } = require("../services/groqService");
const fs = require("fs");
const path = require("path");

async function extractTextFromImageFile(filePath) {
    const absolutePath = path.resolve(filePath);

    try {
        // read the uploaded file and convert to base64
        const fileBuffer = fs.readFileSync(absolutePath);
        const base64Image = fileBuffer.toString("base64");

        // detect media type from file extension
        const ext = path.extname(filePath).toLowerCase();

        const mediaTypeMap = {
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
        };

        const mediaType = mediaTypeMap[ext] || "image/jpeg";

        const extractedText = await extractTextFromImage(
            base64Image,
            mediaType
        );

        return extractedText;
    } finally {
       
        fs.unlinkSync(absolutePath);
    }
}

module.exports = { extractTextFromImageFile };